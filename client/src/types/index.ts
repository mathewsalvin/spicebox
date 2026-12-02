export type Role = 'CUSTOMER' | 'ADMIN';
export type FoodCategory = 'SNACKS' | 'MEALS' | 'BEVERAGES' | 'DESSERTS';
export type OrderStatus = 'PLACED' | 'PREPARING' | 'READY' | 'COMPLETED' | 'CANCELLED';
export type TxType = 'CREDIT' | 'DEBIT';
export type TxReason =
  | 'INITIAL_SEED'
  | 'SELF_TOPUP'
  | 'ORDER_PAYMENT'
  | 'ORDER_REFUND'
  | 'ADMIN_ADJUSTMENT';

export interface User {
  id: string;
  name: string;
  email: string;
  role: Role;
  walletBalance: number;
}

export interface FoodItem {
  id: string;
  name: string;
  description: string;
  category: FoodCategory;
  price: number;
  stockQuantity: number;
  prepTimeMinutes: number;
  imageUrl: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface OrderItem {
  id: string;
  orderId: string;
  foodItemId: string;
  quantity: number;
  unitPriceAtPurchase: number;
  subtotal: number;
  foodItem?: {
    id: string;
    name: string;
    imageUrl: string;
    category: FoodCategory;
  };
}

export interface Order {
  id: string;
  orderNumber: string;
  customerId: string;
  status: OrderStatus;
  totalAmount: number;
  discountAmount: number;
  adminNotes: string | null;
  createdAt: string;
  updatedAt: string;
  customer?: {
    id: string;
    name: string;
    email: string;
  };
  items: OrderItem[];
}

export interface WalletTransaction {
  id: string;
  walletId: string;
  orderId: string | null;
  orderNumber: string | null;
  type: TxType;
  reason: TxReason;
  amount: number;
  balanceAfter: number;
  createdAt: string;
}

export interface CustomerSummary {
  id: string;
  name: string;
  email: string;
  walletBalance: number;
}

export interface AdminOverview {
  totalRevenue: number;
  activeOrdersCount: number;
  lowStockCount: number;
  topSelling: Array<{
    id: string;
    name: string;
    category: FoodCategory;
    quantitySold: number;
    revenue: number;
  }>;
}
