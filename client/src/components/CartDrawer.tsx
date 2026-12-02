import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { X, Plus, Minus, Trash2, ShoppingBag, Wallet, ArrowRight, AlertTriangle } from 'lucide-react';
import { useCart } from '../context/CartContext';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { apiFetch, formatINR } from '../lib/api';
import { Order } from '../types';

export function CartDrawer() {
  const { items, isOpen, setIsOpen, updateQuantity, removeItem, clearCart, totalAmount } = useCart();
  const { user, updateWalletBalance } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const [submitting, setSubmitting] = useState(false);

  if (!isOpen) return null;

  const walletBalance = user?.walletBalance ?? 0;
  const insufficientFunds = user ? walletBalance < totalAmount : false;

  const handleCheckout = async () => {
    if (!user) {
      setIsOpen(false);
      navigate('/login');
      return;
    }
    if (items.length === 0) return;

    setSubmitting(true);
    try {
      const data = await apiFetch<{ order: Order; walletBalance: number }>('/api/orders', {
        method: 'POST',
        body: JSON.stringify({
          items: items.map((e) => ({
            foodItemId: e.foodItem.id,
            quantity: e.quantity,
          })),
        }),
      });
      updateWalletBalance(data.walletBalance);
      clearCart();
      setIsOpen(false);
      showToast(`Order ${data.order.orderNumber} placed!`, 'success');
      navigate('/orders');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Checkout failed', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-slate-900/40 backdrop-blur-xs">
      <div className="w-full max-w-md bg-white h-full shadow-2xl flex flex-col">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <ShoppingBag className="w-5 h-5 text-amber-500" />
            <h2 className="text-lg font-bold text-slate-900">Your Cart</h2>
          </div>
          <button
            onClick={() => setIsOpen(false)}
            className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {items.length === 0 ? (
            <div className="text-center py-16 text-slate-500">
              <ShoppingBag className="w-12 h-12 mx-auto text-slate-300 mb-3" />
              <p className="font-medium text-slate-700">Your cart is empty</p>
              <p className="text-sm mt-1">Add delicious items from the menu to get started.</p>
            </div>
          ) : (
            items.map(({ foodItem, quantity }) => (
              <div
                key={foodItem.id}
                className="flex gap-3 p-3 rounded-xl border border-slate-200 bg-slate-50/50"
              >
                <img
                  src={foodItem.imageUrl}
                  alt={foodItem.name}
                  className="w-16 h-16 rounded-lg object-cover shrink-0"
                />
                <div className="flex-1 min-w-0">
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="text-sm font-semibold text-slate-900 truncate">
                      {foodItem.name}
                    </h3>
                    <button
                      onClick={() => removeItem(foodItem.id)}
                      className="text-slate-400 hover:text-rose-600"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {formatINR(foodItem.price)} each • {foodItem.stockQuantity} in stock
                  </p>
                  <div className="flex items-center justify-between mt-2.5">
                    <div className="flex items-center gap-1.5 bg-white border border-slate-200 rounded-lg p-0.5">
                      <button
                        onClick={() => updateQuantity(foodItem.id, quantity - 1)}
                        className="p-1 rounded hover:bg-slate-100 text-slate-700"
                      >
                        <Minus className="w-3.5 h-3.5" />
                      </button>
                      <span className="w-6 text-center text-xs font-bold">{quantity}</span>
                      <button
                        onClick={() => updateQuantity(foodItem.id, quantity + 1)}
                        disabled={quantity >= foodItem.stockQuantity}
                        className="p-1 rounded hover:bg-slate-100 text-slate-700 disabled:opacity-40"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <span className="text-sm font-bold text-slate-900">
                      {formatINR(foodItem.price * quantity)}
                    </span>
                  </div>
                </div>
              </div>
            ))
          )}
        </div>

        {items.length > 0 && (
          <div className="p-5 border-t border-slate-200 bg-slate-50 space-y-4">
            <div className="space-y-2 text-sm">
              <div className="flex justify-between text-slate-600">
                <span>Order Total</span>
                <span className="font-bold text-slate-900 text-base">{formatINR(totalAmount)}</span>
              </div>
              {user && (
                <div className="flex justify-between items-center text-slate-600">
                  <span className="flex items-center gap-1.5">
                    <Wallet className="w-4 h-4 text-emerald-600" />
                    Wallet Balance
                  </span>
                  <span
                    className={`font-semibold ${
                      insufficientFunds ? 'text-rose-600' : 'text-emerald-700'
                    }`}
                  >
                    {formatINR(walletBalance)}
                  </span>
                </div>
              )}
            </div>

            {insufficientFunds && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs text-rose-800">
                  <AlertTriangle className="w-4 h-4 shrink-0 text-rose-600" />
                  <span>Insufficient wallet balance.</span>
                </div>
                <button
                  onClick={() => {
                    setIsOpen(false);
                    navigate('/wallet');
                  }}
                  className="text-xs font-bold text-rose-700 underline shrink-0"
                >
                  Top Up Wallet
                </button>
              </div>
            )}

            <button
              onClick={handleCheckout}
              disabled={submitting || insufficientFunds}
              className="w-full py-3 px-4 rounded-xl bg-amber-500 hover:bg-amber-600 disabled:bg-slate-300 disabled:cursor-not-allowed text-white font-bold text-sm flex items-center justify-center gap-2 transition shadow-sm"
            >
              {submitting ? (
                'Processing...'
              ) : !user ? (
                'Sign In to Checkout'
              ) : (
                <>
                  Pay {formatINR(totalAmount)} & Place Order
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
