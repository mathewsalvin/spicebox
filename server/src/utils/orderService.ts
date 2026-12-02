import { prisma } from '../prisma';
import { toPaise, toRupees } from './currency';
import { serializeFoodItem, serializeOrder } from './serializers';
import { getIO } from '../socket';

export interface OrderItemInput {
  foodItemId: string;
  quantity: number;
}

export class OrderError extends Error {
  statusCode: number;
  constructor(message: string, statusCode = 400) {
    super(message);
    this.statusCode = statusCode;
  }
}

async function generateOrderNumber(tx: Parameters<Parameters<typeof prisma.$transaction>[0]>[0]): Promise<string> {
  const count = await tx.order.count();
  let num = 1001 + count;
  let candidate = `ORD-${num}`;
  while (await tx.order.findUnique({ where: { orderNumber: candidate } })) {
    num++;
    candidate = `ORD-${num}`;
  }
  return candidate;
}

export async function createAtomicOrder(params: {
  customerId: string;
  items: OrderItemInput[];
  discountRupees?: number;
  adminNotes?: string;
}) {
  const { customerId, items, discountRupees = 0, adminNotes } = params;

  if (!items.length) {
    throw new OrderError('Order must contain at least one item', 400);
  }

  // Merge duplicate foodItemIds if any
  const mergedMap = new Map<string, number>();
  for (const item of items) {
    if (item.quantity <= 0 || !Number.isInteger(item.quantity)) {
      throw new OrderError('Item quantity must be a positive integer', 400);
    }
    mergedMap.set(item.foodItemId, (mergedMap.get(item.foodItemId) ?? 0) + item.quantity);
  }

  const discountPaise = toPaise(discountRupees);
  if (discountPaise < 0) {
    throw new OrderError('Discount cannot be negative', 400);
  }

  const result = await prisma.$transaction(async (tx) => {
    const foodIds = Array.from(mergedMap.keys());
    const dbItems = await tx.foodItem.findMany({
      where: { id: { in: foodIds } },
    });

    const dbItemMap = new Map(dbItems.map((i) => [i.id, i]));

    let subtotalSumPaise = 0;
    const orderItemsData: Array<{
      foodItemId: string;
      quantity: number;
      unitPriceAtPurchase: number;
      subtotal: number;
    }> = [];

    for (const [foodItemId, qty] of mergedMap.entries()) {
      const foodItem = dbItemMap.get(foodItemId);
      if (!foodItem) {
        throw new OrderError(`Food item not found`, 404);
      }
      if (!foodItem.isActive) {
        throw new OrderError(`"${foodItem.name}" is currently unavailable`, 400);
      }
      if (foodItem.stockQuantity < qty) {
        throw new OrderError(
          `Insufficient stock for "${foodItem.name}" (available: ${foodItem.stockQuantity}, requested: ${qty})`,
          400
        );
      }

      const subtotal = foodItem.price * qty;
      subtotalSumPaise += subtotal;
      orderItemsData.push({
        foodItemId,
        quantity: qty,
        unitPriceAtPurchase: foodItem.price,
        subtotal,
      });
    }

    const totalAmountPaise = Math.max(0, subtotalSumPaise - discountPaise);

    const wallet = await tx.wallet.findUnique({
      where: { userId: customerId },
    });

    if (!wallet) {
      throw new OrderError('Customer wallet not found', 404);
    }

    if (wallet.balance < totalAmountPaise) {
      throw new OrderError(
        `Insufficient Balance: need ₹${toRupees(totalAmountPaise).toFixed(2)}, available ₹${toRupees(wallet.balance).toFixed(2)}`,
        400
      );
    }

    // Deduct stock atomically
    const updatedFoodItems = [];
    for (const item of orderItemsData) {
      const updated = await tx.foodItem.update({
        where: { id: item.foodItemId },
        data: { stockQuantity: { decrement: item.quantity } },
      });
      updatedFoodItems.push(updated);
    }

    // Deduct wallet balance
    const updatedWallet = await tx.wallet.update({
      where: { id: wallet.id },
      data: { balance: { decrement: totalAmountPaise } },
    });

    const orderNumber = await generateOrderNumber(tx);

    // Create Order + OrderItems
    const order = await tx.order.create({
      data: {
        orderNumber,
        customerId,
        status: 'PLACED',
        totalAmount: totalAmountPaise,
        discountAmount: discountPaise,
        adminNotes: adminNotes ?? null,
        items: {
          create: orderItemsData,
        },
      },
      include: {
        customer: { select: { id: true, name: true, email: true } },
        items: {
          include: {
            foodItem: { select: { id: true, name: true, imageUrl: true, category: true } },
          },
        },
      },
    });

    // Record WalletTransaction
    await tx.walletTransaction.create({
      data: {
        walletId: wallet.id,
        orderId: order.id,
        type: 'DEBIT',
        reason: 'ORDER_PAYMENT',
        amount: totalAmountPaise,
        balanceAfter: updatedWallet.balance,
      },
    });

    return {
      order,
      updatedWalletBalance: toRupees(updatedWallet.balance),
      updatedFoodItems,
    };
  });

  const serializedOrder = serializeOrder(result.order);
  const serializedInventory = result.updatedFoodItems.map(serializeFoodItem);

  try {
    const io = getIO();
    io.to('admin').emit('order:created', serializedOrder);
    io.to(`user:${customerId}`).emit('order:created', serializedOrder);
    io.to(`user:${customerId}`).emit('wallet:updated', {
      balance: result.updatedWalletBalance,
    });
    io.emit('inventory:updated', serializedInventory);
  } catch {
    // Socket not initialized in tests
  }

  return {
    order: serializedOrder,
    walletBalance: result.updatedWalletBalance,
  };
}
