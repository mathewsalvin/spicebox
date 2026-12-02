import { useEffect, useState } from 'react';
import { Search, Clock, Plus, Minus, ShoppingBag } from 'lucide-react';
import { FoodCategory, FoodItem } from '../types';
import { apiFetch, formatINR } from '../lib/api';
import { useCart } from '../context/CartContext';
import { useSocket } from '../context/SocketContext';
import { useToast } from '../context/ToastContext';

const CATEGORIES: Array<{ label: string; value: 'ALL' | FoodCategory }> = [
  { label: 'All', value: 'ALL' },
  { label: 'Snacks', value: 'SNACKS' },
  { label: 'Meals', value: 'MEALS' },
  { label: 'Beverages', value: 'BEVERAGES' },
  { label: 'Desserts', value: 'DESSERTS' },
];

export function MenuPage() {
  const [items, setItems] = useState<FoodItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [category, setCategory] = useState<'ALL' | FoodCategory>('ALL');
  const [search, setSearch] = useState('');

  const { items: cartItems, addItem, updateQuantity, syncStock } = useCart();
  const socket = useSocket();
  const { showToast } = useToast();

  useEffect(() => {
    let active = true;
    const loadMenu = async () => {
      try {
        const data = await apiFetch<{ items: FoodItem[] }>('/api/menu');
        if (active) {
          setItems(data.items);
        }
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Failed to load menu', 'error');
      } finally {
        if (active) setLoading(false);
      }
    };
    loadMenu();
    return () => {
      active = false;
    };
  }, [showToast]);

  useEffect(() => {
    if (!socket) return;
    const handleInventoryUpdate = (updated: FoodItem[]) => {
      setItems((prev) => {
        const map = new Map(updated.map((u) => [u.id, u]));
        const next = prev.map((item) => map.get(item.id) ?? item);
        for (const u of updated) {
          if (!prev.some((p) => p.id === u.id) && u.isActive) {
            next.push(u);
          }
        }
        return next.filter((i) => i.isActive);
      });
      syncStock(updated);
    };

    socket.on('inventory:updated', handleInventoryUpdate);
    return () => {
      socket.off('inventory:updated', handleInventoryUpdate);
    };
  }, [socket, syncStock]);

  const filtered = items.filter((item) => {
    const matchesCategory = category === 'ALL' || item.category === category;
    const q = search.trim().toLowerCase();
    const matchesSearch =
      !q ||
      item.name.toLowerCase().includes(q) ||
      item.description.toLowerCase().includes(q);
    return matchesCategory && matchesSearch;
  });

  const getCartQty = (id: string) =>
    cartItems.find((e) => e.foodItem.id === id)?.quantity ?? 0;

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-8">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-slate-900">
            Fresh Indian Cafe & Kitchen
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Order directly using your SpiceBox digital wallet with instant live tracking.
          </p>
        </div>

        <div className="relative w-full md:w-80">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search samosa, biryani, chai..."
            className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-white border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-amber-500"
          />
        </div>
      </div>

      <div className="flex items-center gap-2 overflow-x-auto pb-2 mb-6">
        {CATEGORIES.map((c) => (
          <button
            key={c.value}
            onClick={() => setCategory(c.value)}
            className={`px-4 py-2 rounded-full text-sm font-semibold whitespace-nowrap transition ${
              category === c.value
                ? 'bg-slate-900 text-white shadow-xs'
                : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-100'
            }`}
          >
            {c.label}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
          {[1, 2, 3, 4, 5, 6].map((n) => (
            <div
              key={n}
              className="h-80 rounded-2xl bg-slate-200/70 animate-pulse"
            />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="text-center py-16 bg-white rounded-2xl border border-slate-200">
          <p className="text-slate-600 font-medium">No matching food items found.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
          {filtered.map((item) => {
            const qty = getCartQty(item.id);
            const isSoldOut = item.stockQuantity === 0;
            const isLowStock = item.stockQuantity > 0 && item.stockQuantity <= 5;

            return (
              <div
                key={item.id}
                className={`bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-xs flex flex-col transition hover:shadow-md ${
                  isSoldOut ? 'opacity-75' : ''
                }`}
              >
                <div className="relative h-48 bg-slate-100">
                  <img
                    src={item.imageUrl}
                    alt={item.name}
                    className={`w-full h-full object-cover ${isSoldOut ? 'grayscale' : ''}`}
                  />
                  <div className="absolute top-3 left-3">
                    {isSoldOut ? (
                      <span className="px-2.5 py-1 rounded-full text-xs font-bold bg-rose-600 text-white shadow-xs">
                        Sold Out
                      </span>
                    ) : isLowStock ? (
                      <span className="px-2.5 py-1 rounded-full text-xs font-bold bg-amber-500 text-white shadow-xs">
                        Low Stock ({item.stockQuantity} left)
                      </span>
                    ) : (
                      <span className="px-2.5 py-1 rounded-full text-xs font-bold bg-emerald-600 text-white shadow-xs">
                        In Stock ({item.stockQuantity})
                      </span>
                    )}
                  </div>
                  <div className="absolute bottom-3 right-3 px-2.5 py-1 rounded-lg bg-slate-900/80 backdrop-blur-xs text-white text-xs font-medium flex items-center gap-1">
                    <Clock className="w-3.5 h-3.5" />
                    {item.prepTimeMinutes}m
                  </div>
                </div>

                <div className="p-5 flex-1 flex flex-col">
                  <div className="flex items-start justify-between gap-2">
                    <h2 className="text-base font-bold text-slate-900">{item.name}</h2>
                    <span className="text-base font-extrabold text-slate-900 shrink-0">
                      {formatINR(item.price)}
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 mt-1.5 line-clamp-2 flex-1">
                    {item.description}
                  </p>

                  <div className="mt-4 pt-4 border-t border-slate-100 flex items-center justify-between">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                      {item.category}
                    </span>

                    {qty > 0 ? (
                      <div className="flex items-center gap-2 bg-amber-50 border border-amber-200 rounded-xl p-1">
                        <button
                          onClick={() => updateQuantity(item.id, qty - 1)}
                          className="p-1.5 rounded-lg bg-white text-slate-800 hover:bg-slate-100 shadow-xs"
                        >
                          <Minus className="w-3.5 h-3.5" />
                        </button>
                        <span className="w-6 text-center text-sm font-bold text-amber-900">
                          {qty}
                        </span>
                        <button
                          onClick={() => updateQuantity(item.id, qty + 1)}
                          disabled={qty >= item.stockQuantity}
                          className="p-1.5 rounded-lg bg-white text-slate-800 hover:bg-slate-100 disabled:opacity-40 shadow-xs"
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ) : (
                      <button
                        onClick={() => addItem(item)}
                        disabled={isSoldOut}
                        className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 disabled:bg-slate-200 disabled:text-slate-400 disabled:cursor-not-allowed text-white text-xs font-bold flex items-center gap-1.5 transition"
                      >
                        <ShoppingBag className="w-3.5 h-3.5" />
                        {isSoldOut ? 'Unavailable' : 'Add to Cart'}
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
