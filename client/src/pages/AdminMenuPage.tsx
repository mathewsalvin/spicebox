import React, { useCallback, useEffect, useState } from 'react';
import { Plus, Minus, Edit2, X, Ban } from 'lucide-react';
import { FoodCategory, FoodItem } from '../types';
import { apiFetch, formatINR } from '../lib/api';
import { useToast } from '../context/ToastContext';

export function AdminMenuPage() {
  const [items, setItems] = useState<FoodItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [modalItem, setModalItem] = useState<FoodItem | null | 'new'>(null);
  const { showToast } = useToast();

  const loadMenu = useCallback(async () => {
    try {
      const data = await apiFetch<{ items: FoodItem[] }>('/api/menu?includeInactive=true');
      setItems(data.items);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to load menu', 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    loadMenu();
  }, [loadMenu]);

  const updateStock = async (item: FoodItem, newStock: number) => {
    const clamped = Math.max(0, newStock);
    try {
      const data = await apiFetch<{ item: FoodItem }>(`/api/admin/menu/${item.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ stockQuantity: clamped }),
      });
      setItems((prev) => prev.map((i) => (i.id === item.id ? data.item : i)));
      showToast(`Updated ${item.name} stock to ${clamped}`, 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to update stock', 'error');
    }
  };

  const toggleActive = async (item: FoodItem) => {
    try {
      const data = await apiFetch<{ item: FoodItem }>(`/api/admin/menu/${item.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ isActive: !item.isActive }),
      });
      setItems((prev) => prev.map((i) => (i.id === item.id ? data.item : i)));
      showToast(`${item.name} ${data.item.isActive ? 'activated' : 'deactivated'}`, 'info');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to toggle active', 'error');
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Menu & Inventory Manager</h1>
          <p className="text-xs text-slate-500 mt-1">
            Add, edit, or adjust stock levels in real time.
          </p>
        </div>
        <button
          onClick={() => setModalItem('new')}
          className="px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-sm font-bold flex items-center gap-2 shadow-xs"
        >
          <Plus className="w-4 h-4" />
          Add Food Item
        </button>
      </div>

      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        {loading ? (
          <div className="p-8 text-center text-sm text-slate-500">Loading menu...</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="px-5 py-3 font-semibold">Item</th>
                  <th className="px-5 py-3 font-semibold">Category</th>
                  <th className="px-5 py-3 font-semibold">Price</th>
                  <th className="px-5 py-3 font-semibold">Stock</th>
                  <th className="px-5 py-3 font-semibold">Status</th>
                  <th className="px-5 py-3 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {items.map((item) => (
                  <tr key={item.id} className="hover:bg-slate-50/60">
                    <td className="px-5 py-3.5">
                      <div className="flex items-center gap-3">
                        <img
                          src={item.imageUrl}
                          alt={item.name}
                          className="w-10 h-10 rounded-lg object-cover"
                        />
                        <div>
                          <p className="font-bold text-slate-900">{item.name}</p>
                          <p className="text-xs text-slate-500">{item.prepTimeMinutes}m prep</p>
                        </div>
                      </div>
                    </td>
                    <td className="px-5 py-3.5 text-xs font-semibold text-slate-600">
                      {item.category}
                    </td>
                    <td className="px-5 py-3.5 font-bold text-slate-900">
                      {formatINR(item.price)}
                    </td>
                    <td className="px-5 py-3.5">
                      <div className="flex items-center gap-1.5">
                        <button
                          onClick={() => updateStock(item, item.stockQuantity - 1)}
                          disabled={item.stockQuantity <= 0}
                          className="p-1 rounded border border-slate-200 hover:bg-slate-100 disabled:opacity-40"
                        >
                          <Minus className="w-3.5 h-3.5" />
                        </button>
                        <span
                          className={`w-8 text-center font-bold text-xs ${
                            item.stockQuantity === 0
                              ? 'text-rose-600'
                              : item.stockQuantity <= 5
                              ? 'text-amber-600'
                              : 'text-slate-900'
                          }`}
                        >
                          {item.stockQuantity}
                        </span>
                        <button
                          onClick={() => updateStock(item, item.stockQuantity + 1)}
                          className="p-1 rounded border border-slate-200 hover:bg-slate-100"
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                    <td className="px-5 py-3.5">
                      <button
                        onClick={() => toggleActive(item)}
                        className={`px-2.5 py-0.5 rounded-full text-xs font-bold ${
                          item.isActive
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-slate-200 text-slate-600'
                        }`}
                      >
                        {item.isActive ? 'Active' : 'Inactive'}
                      </button>
                    </td>
                    <td className="px-5 py-3.5 text-right space-x-2">
                      <button
                        onClick={() => updateStock(item, 0)}
                        disabled={item.stockQuantity === 0}
                        className="px-2.5 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-bold disabled:opacity-40 inline-flex items-center gap-1"
                      >
                        <Ban className="w-3 h-3" />
                        Sold Out
                      </button>
                      <button
                        onClick={() => setModalItem(item)}
                        className="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-100 text-slate-700 inline-flex"
                      >
                        <Edit2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {modalItem && (
        <FoodItemModal
          item={modalItem === 'new' ? null : modalItem}
          onClose={() => setModalItem(null)}
          onSaved={(saved) => {
            setItems((prev) => {
              const exists = prev.some((i) => i.id === saved.id);
              return exists ? prev.map((i) => (i.id === saved.id ? saved : i)) : [saved, ...prev];
            });
            setModalItem(null);
          }}
        />
      )}
    </div>
  );
}

function FoodItemModal({
  item,
  onClose,
  onSaved,
}: {
  item: FoodItem | null;
  onClose: () => void;
  onSaved: (item: FoodItem) => void;
}) {
  const { showToast } = useToast();
  const [name, setName] = useState(item?.name ?? '');
  const [description, setDescription] = useState(item?.description ?? '');
  const [category, setCategory] = useState<FoodCategory>(item?.category ?? 'SNACKS');
  const [price, setPrice] = useState(String(item?.price ?? 50));
  const [stockQuantity, setStockQuantity] = useState(String(item?.stockQuantity ?? 10));
  const [prepTimeMinutes, setPrepTimeMinutes] = useState(String(item?.prepTimeMinutes ?? 10));
  const [imageUrl, setImageUrl] = useState(
    item?.imageUrl ??
      'https://images.unsplash.com/photo-1601050690597-df0568f70950?auto=format&fit=crop&w=600&q=80'
  );
  const [isActive, setIsActive] = useState(item?.isActive ?? true);
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {
        name,
        description,
        category,
        price: Number(price),
        stockQuantity: Number(stockQuantity),
        prepTimeMinutes: Number(prepTimeMinutes),
        imageUrl,
        isActive,
      };
      const data = item
        ? await apiFetch<{ item: FoodItem }>(`/api/admin/menu/${item.id}`, {
            method: 'PATCH',
            body: JSON.stringify(payload),
          })
        : await apiFetch<{ item: FoodItem }>('/api/admin/menu', {
            method: 'POST',
            body: JSON.stringify(payload),
          });
      showToast(item ? 'Food item updated!' : 'Food item created!', 'success');
      onSaved(data.item);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to save item', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
      <div className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between border-b border-slate-200 pb-3">
          <h2 className="text-lg font-bold text-slate-900">
            {item ? `Edit ${item.name}` : 'Add New Food Item'}
          </h2>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-slate-100">
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3.5">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Name</label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Description</label>
            <textarea
              required
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Category</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as FoodCategory)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
              >
                <option value="SNACKS">SNACKS</option>
                <option value="MEALS">MEALS</option>
                <option value="BEVERAGES">BEVERAGES</option>
                <option value="DESSERTS">DESSERTS</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Price (₹)</label>
              <input
                type="number"
                min={1}
                step="0.01"
                required
                value={price}
                onChange={(e) => setPrice(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Stock Qty</label>
              <input
                type="number"
                min={0}
                required
                value={stockQuantity}
                onChange={(e) => setStockQuantity(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Prep Time (mins)
              </label>
              <input
                type="number"
                min={1}
                required
                value={prepTimeMinutes}
                onChange={(e) => setPrepTimeMinutes(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Image URL</label>
            <input
              type="url"
              required
              value={imageUrl}
              onChange={(e) => setImageUrl(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
            />
          </div>
          <label className="flex items-center gap-2 text-sm font-medium text-slate-700">
            <input
              type="checkbox"
              checked={isActive}
              onChange={(e) => setIsActive(e.target.checked)}
              className="rounded border-slate-300"
            />
            Active on Customer Menu
          </label>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl border border-slate-200 text-sm font-semibold"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-sm font-bold disabled:opacity-60"
            >
              {saving ? 'Saving...' : 'Save Item'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
