import { toRupees } from './currency';

export function serializeFoodItem(item: {
  id: string;
  name: string;
  description: string;
  category: string;
  price: number;
  stockQuantity: number;
  prepTimeMinutes: number;
  imageUrl: string;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}) {
  return {
    ...item,
    price: toRupees(item.price),
  };
}

export function serializeWalletTransaction(tx: {
  id: string;
  walletId: string;
  orderId: string | null;
  type: string;
  reason: string;
  amount: number;
  balanceAfter: number;
  createdAt: Date;
  order?: { orderNumber: string } | null;
}) {
  return {
    id: tx.id,
    walletId: tx.walletId,
    orderId: tx.orderId,
    orderNumber: tx.order?.orderNumber ?? null,
    type: tx.type,
    reason: tx.reason,
    amount: toRupees(tx.amount),
    balanceAfter: toRupees(tx.balanceAfter),
    createdAt: tx.createdAt,
  };
}

export function serializeOrder(order: {
  id: string;
  orderNumber: string;
  customerId: string;
  status: string;
  totalAmount: number;
  discountAmount: number;
  adminNotes: string | null;
  createdAt: Date;
  updatedAt: Date;
  customer?: { id: string; name: string; email: string };
  items: Array<{
    id: string;
    orderId: string;
    foodItemId: string;
    quantity: number;
    unitPriceAtPurchase: number;
    subtotal: number;
    foodItem?: { id: string; name: string; imageUrl: string; category: string };
  }>;
}) {
  return {
    ...order,
    totalAmount: toRupees(order.totalAmount),
    discountAmount: toRupees(order.discountAmount),
    items: order.items.map((item) => ({
      ...item,
      unitPriceAtPurchase: toRupees(item.unitPriceAtPurchase),
      subtotal: toRupees(item.subtotal),
    })),
  };
}
