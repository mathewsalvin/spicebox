import React, { createContext, useCallback, useContext, useState } from 'react';
import { FoodItem } from '../types';

export interface CartEntry {
  foodItem: FoodItem;
  quantity: number;
}

interface CartContextValue {
  items: CartEntry[];
  isOpen: boolean;
  setIsOpen: (open: boolean) => void;
  addItem: (item: FoodItem) => void;
  updateQuantity: (foodItemId: string, quantity: number) => void;
  removeItem: (foodItemId: string) => void;
  clearCart: () => void;
  syncStock: (updatedItems: FoodItem[]) => void;
  totalCount: number;
  totalAmount: number;
}

const CartContext = createContext<CartContextValue | null>(null);

export function CartProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = useState<CartEntry[]>([]);
  const [isOpen, setIsOpen] = useState(false);

  const addItem = useCallback((foodItem: FoodItem) => {
    if (foodItem.stockQuantity <= 0 || !foodItem.isActive) return;
    setItems((prev) => {
      const existing = prev.find((e) => e.foodItem.id === foodItem.id);
      if (existing) {
        if (existing.quantity >= foodItem.stockQuantity) return prev;
        return prev.map((e) =>
          e.foodItem.id === foodItem.id
            ? { ...e, foodItem, quantity: Math.min(e.quantity + 1, foodItem.stockQuantity) }
            : e
        );
      }
      return [...prev, { foodItem, quantity: 1 }];
    });
  }, []);

  const updateQuantity = useCallback((foodItemId: string, quantity: number) => {
    if (quantity <= 0) {
      setItems((prev) => prev.filter((e) => e.foodItem.id !== foodItemId));
      return;
    }
    setItems((prev) =>
      prev.map((e) =>
        e.foodItem.id === foodItemId
          ? { ...e, quantity: Math.min(quantity, e.foodItem.stockQuantity) }
          : e
      )
    );
  }, []);

  const removeItem = useCallback((foodItemId: string) => {
    setItems((prev) => prev.filter((e) => e.foodItem.id !== foodItemId));
  }, []);

  const clearCart = useCallback(() => {
    setItems([]);
  }, []);

  const syncStock = useCallback((updatedItems: FoodItem[]) => {
    const map = new Map(updatedItems.map((i) => [i.id, i]));
    setItems((prev) =>
      prev
        .map((entry) => {
          const fresh = map.get(entry.foodItem.id);
          if (!fresh) return entry;
          if (!fresh.isActive || fresh.stockQuantity <= 0) return null;
          return {
            foodItem: fresh,
            quantity: Math.min(entry.quantity, fresh.stockQuantity),
          };
        })
        .filter((e): e is CartEntry => e !== null)
    );
  }, []);

  const totalCount = items.reduce((sum, e) => sum + e.quantity, 0);
  const totalAmount = items.reduce((sum, e) => sum + e.foodItem.price * e.quantity, 0);

  return (
    <CartContext.Provider
      value={{
        items,
        isOpen,
        setIsOpen,
        addItem,
        updateQuantity,
        removeItem,
        clearCart,
        syncStock,
        totalCount,
        totalAmount,
      }}
    >
      {children}
    </CartContext.Provider>
  );
}

export function useCart() {
  const ctx = useContext(CartContext);
  if (!ctx) throw new Error('useCart must be used within CartProvider');
  return ctx;
}
