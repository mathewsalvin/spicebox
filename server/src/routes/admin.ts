import { Router, Response } from 'express';
import { z } from 'zod';
import { prisma } from '../prisma';
import { AuthRequest, requireAdmin, requireAuth } from '../middleware/auth';
import { toPaise, toRupees } from '../utils/currency';
import { serializeFoodItem, serializeOrder } from '../utils/serializers';
import { createAtomicOrder, OrderError } from '../utils/orderService';
import { getIO } from '../socket';

const router = Router();
router.use(requireAuth, requireAdmin);

// 1. Overview KPIs
router.get('/overview', async (_req: AuthRequest, res: Response) => {
  try {
    const [nonCancelledOrders, activeOrdersCount, lowStockCount, orderItems] = await Promise.all([
      prisma.order.findMany({
        where: { status: { not: 'CANCELLED' } },
        select: { totalAmount: true },
      }),
      prisma.order.count({
        where: { status: { in: ['PLACED', 'PREPARING', 'READY'] } },
      }),
      prisma.foodItem.count({
        where: { stockQuantity: { lte: 5 }, isActive: true },
      }),
      prisma.orderItem.findMany({
        where: { order: { status: { not: 'CANCELLED' } } },
        include: { foodItem: { select: { id: true, name: true, category: true } } },
      }),
    ]);

    const totalRevenuePaise = nonCancelledOrders.reduce((sum, o) => sum + o.totalAmount, 0);

    const salesMap = new Map<string, { id: string; name: string; category: string; quantitySold: number; revenuePaise: number }>();
    for (const oi of orderItems) {
      const existing = salesMap.get(oi.foodItemId);
      if (existing) {
        existing.quantitySold += oi.quantity;
        existing.revenuePaise += oi.subtotal;
      } else {
        salesMap.set(oi.foodItemId, {
          id: oi.foodItem.id,
          name: oi.foodItem.name,
          category: oi.foodItem.category,
          quantitySold: oi.quantity,
          revenuePaise: oi.subtotal,
        });
      }
    }

    const topSelling = Array.from(salesMap.values())
      .sort((a, b) => b.quantitySold - a.quantitySold)
      .slice(0, 5)
      .map((item) => ({
        id: item.id,
        name: item.name,
        category: item.category,
        quantitySold: item.quantitySold,
        revenue: toRupees(item.revenuePaise),
      }));

    res.json({
      totalRevenue: toRupees(totalRevenuePaise),
      activeOrdersCount,
      lowStockCount,
      topSelling,
    });
  } catch (err) {
    console.error('Admin overview error:', err);
    res.status(500).json({ error: 'Failed to load overview' });
  }
});

// 2. List Customers for Manual Order Creation
router.get('/customers', async (_req: AuthRequest, res: Response) => {
  try {
    const customers = await prisma.user.findMany({
      where: { role: 'CUSTOMER' },
      include: { wallet: true },
      orderBy: { name: 'asc' },
    });

    res.json({
      customers: customers.map((c) => ({
        id: c.id,
        name: c.name,
        email: c.email,
        walletBalance: toRupees(c.wallet?.balance ?? 0),
      })),
    });
  } catch (err) {
    console.error('Admin customers error:', err);
    res.status(500).json({ error: 'Failed to fetch customers' });
  }
});

// 3. List All Orders
router.get('/orders', async (req: AuthRequest, res: Response) => {
  try {
    const status = typeof req.query.status === 'string' ? req.query.status : undefined;
    const search = typeof req.query.search === 'string' ? req.query.search.trim() : undefined;

    const orders = await prisma.order.findMany({
      where: {
        ...(status && status !== 'ALL' ? { status } : {}),
        ...(search
          ? {
              OR: [
                { orderNumber: { contains: search } },
                { customer: { name: { contains: search } } },
                { customer: { email: { contains: search } } },
              ],
            }
          : {}),
      },
      include: {
        customer: { select: { id: true, name: true, email: true } },
        items: {
          include: {
            foodItem: { select: { id: true, name: true, imageUrl: true, category: true } },
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    res.json({ orders: orders.map(serializeOrder) });
  } catch (err) {
    console.error('Admin get orders error:', err);
    res.status(500).json({ error: 'Failed to fetch orders' });
  }
});

// 4. Admin Create Manual Order
const adminCreateOrderSchema = z.object({
  customerId: z.string().min(1),
  items: z
    .array(
      z.object({
        foodItemId: z.string().min(1),
        quantity: z.number().int().min(1).max(99),
      })
    )
    .min(1),
  discountAmount: z.number().min(0).default(0),
  adminNotes: z.string().max(500).optional(),
});

router.post('/orders', async (req: AuthRequest, res: Response) => {
  const parsed = adminCreateOrderSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0].message });
    return;
  }

  try {
    const result = await createAtomicOrder({
      customerId: parsed.data.customerId,
      items: parsed.data.items,
      discountRupees: parsed.data.discountAmount,
      adminNotes: parsed.data.adminNotes,
    });
    res.status(201).json(result);
  } catch (err) {
    if (err instanceof OrderError) {
      res.status(err.statusCode).json({ error: err.message });
      return;
    }
    console.error('Admin create order error:', err);
    res.status(500).json({ error: 'Failed to create order' });
  }
});

// 5. Admin Edit Order & Atomic Wallet Reconciliation
const adminEditOrderSchema = z.object({
  items: z
    .array(
      z.object({
        foodItemId: z.string().min(1),
        quantity: z.number().int().min(1).max(99),
        unitPriceAtPurchase: z.number().min(0).optional(),
      })
    )
    .min(1, 'Order must have at least one item'),
  discountAmount: z.number().min(0).default(0),
  adminNotes: z.string().max(500).nullable().optional(),
});

router.patch('/orders/:id', async (req: AuthRequest, res: Response) => {
  const parsed = adminEditOrderSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0].message });
    return;
  }

  const orderId = String(req.params.id);
  const { items: newItemsInput, discountAmount, adminNotes } = parsed.data;
  const newDiscountPaise = toPaise(discountAmount);

  try {
    const result = await prisma.$transaction(async (tx) => {
      const existingOrder = await tx.order.findUnique({
        where: { id: orderId },
        include: { items: true },
      });

      if (!existingOrder) {
        throw new OrderError('Order not found', 404);
      }
      if (existingOrder.status === 'COMPLETED' || existingOrder.status === 'CANCELLED') {
        throw new OrderError(`Cannot edit an order that is ${existingOrder.status}`, 400);
      }

      // Merge duplicate foodItemIds in input
      const newQtyMap = new Map<string, { quantity: number; customPricePaise?: number }>();
      for (const item of newItemsInput) {
        const prev = newQtyMap.get(item.foodItemId);
        newQtyMap.set(item.foodItemId, {
          quantity: (prev?.quantity ?? 0) + item.quantity,
          customPricePaise:
            item.unitPriceAtPurchase !== undefined
              ? toPaise(item.unitPriceAtPurchase)
              : prev?.customPricePaise,
        });
      }

      const oldQtyMap = new Map<string, { quantity: number; unitPriceAtPurchase: number }>();
      for (const item of existingOrder.items) {
        oldQtyMap.set(item.foodItemId, {
          quantity: item.quantity,
          unitPriceAtPurchase: item.unitPriceAtPurchase,
        });
      }

      const allFoodIds = Array.from(new Set([...newQtyMap.keys(), ...oldQtyMap.keys()]));
      const dbFoodItems = await tx.foodItem.findMany({
        where: { id: { in: allFoodIds } },
      });
      const dbFoodMap = new Map(dbFoodItems.map((f) => [f.id, f]));

      const updatedFoodItems = [];

      // Apply stock deltas
      for (const foodId of allFoodIds) {
        const oldQty = oldQtyMap.get(foodId)?.quantity ?? 0;
        const newQty = newQtyMap.get(foodId)?.quantity ?? 0;
        const delta = newQty - oldQty; // positive = need more stock; negative = return stock

        if (delta !== 0) {
          const food = dbFoodMap.get(foodId);
          if (!food) {
            throw new OrderError('Food item not found', 404);
          }
          if (delta > 0 && food.stockQuantity < delta) {
            throw new OrderError(
              `Insufficient stock for "${food.name}" (available: ${food.stockQuantity}, additional needed: ${delta})`,
              400
            );
          }
          const updatedFood = await tx.foodItem.update({
            where: { id: foodId },
            data: {
              stockQuantity: delta > 0 ? { decrement: delta } : { increment: Math.abs(delta) },
            },
          });
          updatedFoodItems.push(updatedFood);
        }
      }

      // Compute new order items & total
      let subtotalSumPaise = 0;
      const newOrderItemsData: Array<{
        foodItemId: string;
        quantity: number;
        unitPriceAtPurchase: number;
        subtotal: number;
      }> = [];

      for (const [foodId, info] of newQtyMap.entries()) {
        const food = dbFoodMap.get(foodId);
        if (!food) {
          throw new OrderError('Food item not found', 404);
        }
        const unitPricePaise =
          info.customPricePaise ?? oldQtyMap.get(foodId)?.unitPriceAtPurchase ?? food.price;
        const subtotal = unitPricePaise * info.quantity;
        subtotalSumPaise += subtotal;
        newOrderItemsData.push({
          foodItemId: foodId,
          quantity: info.quantity,
          unitPriceAtPurchase: unitPricePaise,
          subtotal,
        });
      }

      const newTotalPaise = Math.max(0, subtotalSumPaise - newDiscountPaise);
      const oldTotalPaise = existingOrder.totalAmount;
      const diffPaise = newTotalPaise - oldTotalPaise;

      let updatedWalletBalancePaise: number | null = null;

      if (diffPaise !== 0) {
        const wallet = await tx.wallet.findUnique({
          where: { userId: existingOrder.customerId },
        });
        if (!wallet) {
          throw new OrderError('Customer wallet not found', 404);
        }

        if (diffPaise > 0) {
          if (wallet.balance < diffPaise) {
            throw new OrderError(
              `Customer wallet has insufficient balance for extra charge of ₹${toRupees(diffPaise).toFixed(2)} (available: ₹${toRupees(wallet.balance).toFixed(2)})`,
              400
            );
          }
          const updatedWallet = await tx.wallet.update({
            where: { id: wallet.id },
            data: { balance: { decrement: diffPaise } },
          });
          updatedWalletBalancePaise = updatedWallet.balance;
          await tx.walletTransaction.create({
            data: {
              walletId: wallet.id,
              orderId: existingOrder.id,
              type: 'DEBIT',
              reason: 'ADMIN_ADJUSTMENT',
              amount: diffPaise,
              balanceAfter: updatedWallet.balance,
            },
          });
        } else {
          const refundPaise = Math.abs(diffPaise);
          const updatedWallet = await tx.wallet.update({
            where: { id: wallet.id },
            data: { balance: { increment: refundPaise } },
          });
          updatedWalletBalancePaise = updatedWallet.balance;
          await tx.walletTransaction.create({
            data: {
              walletId: wallet.id,
              orderId: existingOrder.id,
              type: 'CREDIT',
              reason: 'ADMIN_ADJUSTMENT',
              amount: refundPaise,
              balanceAfter: updatedWallet.balance,
            },
          });
        }
      }

      // Replace OrderItems and update Order
      await tx.orderItem.deleteMany({ where: { orderId: existingOrder.id } });
      const updatedOrder = await tx.order.update({
        where: { id: existingOrder.id },
        data: {
          totalAmount: newTotalPaise,
          discountAmount: newDiscountPaise,
          adminNotes: adminNotes !== undefined ? adminNotes : existingOrder.adminNotes,
          items: {
            create: newOrderItemsData,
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

      return { updatedOrder, updatedFoodItems, updatedWalletBalancePaise };
    });

    const serializedOrder = serializeOrder(result.updatedOrder);
    const serializedInventory = result.updatedFoodItems.map(serializeFoodItem);

    try {
      const io = getIO();
      io.to('admin').emit('order:updated', serializedOrder);
      io.to(`user:${result.updatedOrder.customerId}`).emit('order:updated', serializedOrder);
      if (serializedInventory.length > 0) {
        io.emit('inventory:updated', serializedInventory);
      }
      if (result.updatedWalletBalancePaise !== null) {
        io.to(`user:${result.updatedOrder.customerId}`).emit('wallet:updated', {
          balance: toRupees(result.updatedWalletBalancePaise),
        });
      }
    } catch {
      // Socket not initialized
    }

    res.json({ order: serializedOrder });
  } catch (err) {
    if (err instanceof OrderError) {
      res.status(err.statusCode).json({ error: err.message });
      return;
    }
    console.error('Admin edit order error:', err);
    res.status(500).json({ error: 'Failed to update order' });
  }
});

// 6. Admin Update Order Status (with Atomic Cancel & Refund)
const statusSchema = z.object({
  status: z.enum(['PLACED', 'PREPARING', 'READY', 'COMPLETED', 'CANCELLED']),
});

router.patch('/orders/:id/status', async (req: AuthRequest, res: Response) => {
  const parsed = statusSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid status' });
    return;
  }

  const orderId = String(req.params.id);
  const newStatus = parsed.data.status;

  try {
    const result = await prisma.$transaction(async (tx) => {
      const existingOrder = await tx.order.findUnique({
        where: { id: orderId },
        include: { items: true },
      });

      if (!existingOrder) {
        throw new OrderError('Order not found', 404);
      }

      if (existingOrder.status === 'CANCELLED') {
        throw new OrderError('Order is already cancelled', 400);
      }

      if (existingOrder.status === 'COMPLETED' && newStatus === 'CANCELLED') {
        throw new OrderError('Completed orders cannot be cancelled', 400);
      }

      const updatedFoodItems = [];
      let updatedWalletBalancePaise: number | null = null;

      if (newStatus === 'CANCELLED') {
        // Restore stock
        for (const item of existingOrder.items) {
          const updatedFood = await tx.foodItem.update({
            where: { id: item.foodItemId },
            data: { stockQuantity: { increment: item.quantity } },
          });
          updatedFoodItems.push(updatedFood);
        }

        // Refund wallet
        const wallet = await tx.wallet.findUnique({
          where: { userId: existingOrder.customerId },
        });
        if (wallet && existingOrder.totalAmount > 0) {
          const updatedWallet = await tx.wallet.update({
            where: { id: wallet.id },
            data: { balance: { increment: existingOrder.totalAmount } },
          });
          updatedWalletBalancePaise = updatedWallet.balance;

          await tx.walletTransaction.create({
            data: {
              walletId: wallet.id,
              orderId: existingOrder.id,
              type: 'CREDIT',
              reason: 'ORDER_REFUND',
              amount: existingOrder.totalAmount,
              balanceAfter: updatedWallet.balance,
            },
          });
        }
      }

      const updatedOrder = await tx.order.update({
        where: { id: orderId },
        data: { status: newStatus },
        include: {
          customer: { select: { id: true, name: true, email: true } },
          items: {
            include: {
              foodItem: { select: { id: true, name: true, imageUrl: true, category: true } },
            },
          },
        },
      });

      return { updatedOrder, updatedFoodItems, updatedWalletBalancePaise };
    });

    const serializedOrder = serializeOrder(result.updatedOrder);
    const serializedInventory = result.updatedFoodItems.map(serializeFoodItem);

    try {
      const io = getIO();
      io.to('admin').emit('order:updated', serializedOrder);
      io.to(`user:${result.updatedOrder.customerId}`).emit('order:updated', serializedOrder);
      if (serializedInventory.length > 0) {
        io.emit('inventory:updated', serializedInventory);
      }
      if (result.updatedWalletBalancePaise !== null) {
        io.to(`user:${result.updatedOrder.customerId}`).emit('wallet:updated', {
          balance: toRupees(result.updatedWalletBalancePaise),
        });
      }
    } catch {
      // Socket not initialized
    }

    res.json({ order: serializedOrder });
  } catch (err) {
    if (err instanceof OrderError) {
      res.status(err.statusCode).json({ error: err.message });
      return;
    }
    console.error('Update order status error:', err);
    res.status(500).json({ error: 'Failed to update order status' });
  }
});

// 7. Menu & Inventory CRUD
const foodItemSchema = z.object({
  name: z.string().trim().min(2).max(120),
  description: z.string().trim().min(2).max(500),
  category: z.enum(['SNACKS', 'MEALS', 'BEVERAGES', 'DESSERTS']),
  price: z.number().min(1),
  stockQuantity: z.number().int().min(0),
  prepTimeMinutes: z.number().int().min(1).max(180),
  imageUrl: z.string().url(),
  isActive: z.boolean().default(true),
});

router.post('/menu', async (req: AuthRequest, res: Response) => {
  const parsed = foodItemSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0].message });
    return;
  }

  try {
    const item = await prisma.foodItem.create({
      data: {
        ...parsed.data,
        price: toPaise(parsed.data.price),
      },
    });
    const serialized = serializeFoodItem(item);
    try {
      getIO().emit('inventory:updated', [serialized]);
    } catch {}
    res.status(201).json({ item: serialized });
  } catch (err) {
    console.error('Create menu item error:', err);
    res.status(500).json({ error: 'Failed to create food item' });
  }
});

router.patch('/menu/:id', async (req: AuthRequest, res: Response) => {
  const parsed = foodItemSchema.partial().safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0].message });
    return;
  }

  try {
    const data: Record<string, unknown> = { ...parsed.data };
    if (parsed.data.price !== undefined) {
      data.price = toPaise(parsed.data.price);
    }

    const item = await prisma.foodItem.update({
      where: { id: String(req.params.id) },
      data,
    });
    const serialized = serializeFoodItem(item);
    try {
      getIO().emit('inventory:updated', [serialized]);
    } catch {}
    res.json({ item: serialized });
  } catch (err) {
    console.error('Update menu item error:', err);
    res.status(500).json({ error: 'Failed to update food item' });
  }
});

router.delete('/menu/:id', async (req: AuthRequest, res: Response) => {
  try {
    await prisma.foodItem.delete({ where: { id: String(req.params.id) } });
    res.json({ ok: true });
  } catch (err) {
    console.error('Delete menu item error:', err);
    res.status(400).json({ error: 'Cannot delete item that is referenced by existing orders. Deactivate it instead.' });
  }
});

export default router;
