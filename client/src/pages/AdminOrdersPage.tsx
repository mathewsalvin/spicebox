import React, { useCallback, useEffect, useState } from 'react';
import {
  Search,
  Plus,
  Edit3,
  X,
  Trash2,
  CheckCircle2,
  ChefHat,
  PackageCheck,
  XCircle,
} from 'lucide-react';
import { CustomerSummary, FoodItem, Order, OrderStatus } from '../types';
import { apiFetch, formatINR } from '../lib/api';
import { useSocket } from '../context/SocketContext';
import { useToast } from '../context/ToastContext';

const STATUS_FILTERS: Array<{ label: string; value: 'ALL' | OrderStatus }> = [
  { label: 'All', value: 'ALL' },
  { label: 'Placed', value: 'PLACED' },
  { label: 'Preparing', value: 'PREPARING' },
  { label: 'Ready', value: 'READY' },
  { label: 'Completed', value: 'COMPLETED' },
  { label: 'Cancelled', value: 'CANCELLED' },
];

export function AdminOrdersPage() {
  const [orders, setOrders] = useState<Order[]>([]);
  const [menuItems, setMenuItems] = useState<FoodItem[]>([]);
  const [customers, setCustomers] = useState<CustomerSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<'ALL' | OrderStatus>('ALL');
  const [search, setSearch] = useState('');
  const [highlightedId, setHighlightedId] = useState<string | null>(null);

  const [editingOrder, setEditingOrder] = useState<Order | null>(null);
  const [creatingOrder, setCreatingOrder] = useState(false);

  const socket = useSocket();
  const { showToast } = useToast();

  const loadData = useCallback(async () => {
    try {
      const [ordersRes, menuRes, customersRes] = await Promise.all([
        apiFetch<{ orders: Order[] }>('/api/admin/orders'),
        apiFetch<{ items: FoodItem[] }>('/api/menu?includeInactive=true'),
        apiFetch<{ customers: CustomerSummary[] }>('/api/admin/customers'),
      ]);
      setOrders(ordersRes.orders);
      setMenuItems(menuRes.items);
      setCustomers(customersRes.customers);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to load orders', 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    if (!socket) return;

    const onCreated = (order: Order) => {
      setOrders((prev) => (prev.some((o) => o.id === order.id) ? prev : [order, ...prev]));
      setHighlightedId(order.id);
      showToast(`New order ${order.orderNumber} received!`, 'info');
      setTimeout(() => setHighlightedId(null), 5000);
    };

    const onUpdated = (order: Order) => {
      setOrders((prev) => prev.map((o) => (o.id === order.id ? order : o)));
    };

    socket.on('order:created', onCreated);
    socket.on('order:updated', onUpdated);
    return () => {
      socket.off('order:created', onCreated);
      socket.off('order:updated', onUpdated);
    };
  }, [socket, showToast]);

  const handleStatusChange = async (orderId: string, status: OrderStatus) => {
    try {
      const data = await apiFetch<{ order: Order }>(`/api/admin/orders/${orderId}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      setOrders((prev) => prev.map((o) => (o.id === orderId ? data.order : o)));
      showToast(`Order ${data.order.orderNumber} marked ${status}`, 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Status update failed', 'error');
    }
  };

  const filtered = orders.filter((o) => {
    const matchesStatus = statusFilter === 'ALL' || o.status === statusFilter;
    const q = search.trim().toLowerCase();
    const matchesSearch =
      !q ||
      o.orderNumber.toLowerCase().includes(q) ||
      o.customer?.name.toLowerCase().includes(q) ||
      o.customer?.email.toLowerCase().includes(q);
    return matchesStatus && matchesSearch;
  });

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Live Order Board</h1>
          <p className="text-xs text-slate-500 mt-1">
            Manage incoming orders, edit items with automatic wallet reconciliation, or create manual orders.
          </p>
        </div>
        <button
          onClick={() => setCreatingOrder(true)}
          className="px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-sm font-bold flex items-center gap-2 shadow-xs transition self-start"
        >
          <Plus className="w-4 h-4" />
          Create Manual Order
        </button>
      </div>

      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-2 overflow-x-auto pb-1">
          {STATUS_FILTERS.map((f) => (
            <button
              key={f.value}
              onClick={() => setStatusFilter(f.value)}
              className={`px-3.5 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition ${
                statusFilter === f.value
                  ? 'bg-slate-900 text-white'
                  : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-100'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        <div className="relative w-full md:w-72">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-2.5" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search order #, customer..."
            className="w-full pl-9 pr-4 py-2 rounded-xl bg-white border border-slate-200 text-xs focus:outline-none focus:ring-2 focus:ring-amber-500"
          />
        </div>
      </div>

      {loading ? (
        <div className="space-y-4">
          {[1, 2, 3].map((n) => (
            <div key={n} className="h-36 rounded-2xl bg-slate-200/70 animate-pulse" />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center text-sm text-slate-500">
          No orders match your filters.
        </div>
      ) : (
        <div className="space-y-4">
          {filtered.map((order) => {
            const isEditable = order.status !== 'COMPLETED' && order.status !== 'CANCELLED';
            const isHighlighted = highlightedId === order.id;

            return (
              <div
                key={order.id}
                className={`bg-white rounded-2xl border p-5 shadow-xs transition-all ${
                  isHighlighted
                    ? 'border-amber-400 ring-2 ring-amber-200'
                    : 'border-slate-200'
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-slate-100">
                  <div>
                    <div className="flex items-center gap-2.5">
                      <span className="font-mono font-bold text-slate-900">
                        {order.orderNumber}
                      </span>
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-xs font-bold ${
                          order.status === 'CANCELLED'
                            ? 'bg-rose-100 text-rose-800'
                            : order.status === 'COMPLETED'
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-amber-100 text-amber-800'
                        }`}
                      >
                        {order.status}
                      </span>
                    </div>
                    <p className="text-xs text-slate-600 mt-1">
                      <span className="font-semibold">{order.customer?.name}</span> (
                      {order.customer?.email}) •{' '}
                      {new Date(order.createdAt).toLocaleString()}
                    </p>
                  </div>

                  <div className="text-right">
                    <p className="text-lg font-extrabold text-slate-900">
                      {formatINR(order.totalAmount)}
                    </p>
                    {order.discountAmount > 0 && (
                      <p className="text-xs text-emerald-700 font-semibold">
                        Discount: -{formatINR(order.discountAmount)}
                      </p>
                    )}
                  </div>
                </div>

                <div className="py-3 space-y-1.5">
                  {order.items.map((item) => (
                    <div key={item.id} className="flex justify-between text-xs text-slate-700">
                      <span>
                        <strong className="text-slate-900">{item.quantity}x</strong>{' '}
                        {item.foodItem?.name ?? 'Item'} (@ {formatINR(item.unitPriceAtPurchase)})
                      </span>
                      <span className="font-semibold">{formatINR(item.subtotal)}</span>
                    </div>
                  ))}
                  {order.adminNotes && (
                    <p className="text-xs text-slate-500 bg-slate-50 px-2.5 py-1.5 rounded-lg mt-2">
                      Note: {order.adminNotes}
                    </p>
                  )}
                </div>

                {isEditable && (
                  <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      {order.status === 'PLACED' && (
                        <button
                          onClick={() => handleStatusChange(order.id, 'PREPARING')}
                          className="px-3 py-1.5 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-800 text-xs font-bold flex items-center gap-1.5"
                        >
                          <ChefHat className="w-3.5 h-3.5" />
                          Mark Preparing
                        </button>
                      )}
                      {(order.status === 'PLACED' || order.status === 'PREPARING') && (
                        <button
                          onClick={() => handleStatusChange(order.id, 'READY')}
                          className="px-3 py-1.5 rounded-lg bg-sky-50 hover:bg-sky-100 text-sky-800 text-xs font-bold flex items-center gap-1.5"
                        >
                          <PackageCheck className="w-3.5 h-3.5" />
                          Mark Ready
                        </button>
                      )}
                      <button
                        onClick={() => handleStatusChange(order.id, 'COMPLETED')}
                        className="px-3 py-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-xs font-bold flex items-center gap-1.5"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Complete
                      </button>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => setEditingOrder(order)}
                        className="px-3 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-bold flex items-center gap-1.5"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        Edit Order
                      </button>
                      <button
                        onClick={() => handleStatusChange(order.id, 'CANCELLED')}
                        className="px-3 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-bold flex items-center gap-1.5"
                      >
                        <XCircle className="w-3.5 h-3.5" />
                        Cancel & Refund
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {editingOrder && (
        <EditOrderModal
          order={editingOrder}
          menuItems={menuItems}
          onClose={() => setEditingOrder(null)}
          onSaved={(updated) => {
            setOrders((prev) => prev.map((o) => (o.id === updated.id ? updated : o)));
            setEditingOrder(null);
          }}
        />
      )}

      {creatingOrder && (
        <CreateManualOrderModal
          customers={customers}
          menuItems={menuItems}
          onClose={() => setCreatingOrder(false)}
          onCreated={(created) => {
            setOrders((prev) => (prev.some((o) => o.id === created.id) ? prev : [created, ...prev]));
            setCreatingOrder(false);
          }}
        />
      )}
    </div>
  );
}

function EditOrderModal({
  order,
  menuItems,
  onClose,
  onSaved,
}: {
  order: Order;
  menuItems: FoodItem[];
  onClose: () => void;
  onSaved: (order: Order) => void;
}) {
  const { showToast } = useToast();
  const [items, setItems] = useState(
    order.items.map((i) => ({
      foodItemId: i.foodItemId,
      name: i.foodItem?.name ?? 'Item',
      quantity: i.quantity,
      unitPriceAtPurchase: i.unitPriceAtPurchase,
    }))
  );
  const [discountAmount, setDiscountAmount] = useState(String(order.discountAmount));
  const [adminNotes, setAdminNotes] = useState(order.adminNotes ?? '');
  const [addItemId, setAddItemId] = useState('');
  const [saving, setSaving] = useState(false);

  const subtotal = items.reduce((s, i) => s + i.quantity * i.unitPriceAtPurchase, 0);
  const discount = Math.max(0, Number(discountAmount) || 0);
  const newTotal = Math.max(0, subtotal - discount);
  const diff = newTotal - order.totalAmount;

  const handleAddItem = () => {
    if (!addItemId) return;
    const food = menuItems.find((m) => m.id === addItemId);
    if (!food) return;
    setItems((prev) => {
      const existing = prev.find((p) => p.foodItemId === food.id);
      if (existing) {
        return prev.map((p) =>
          p.foodItemId === food.id ? { ...p, quantity: p.quantity + 1 } : p
        );
      }
      return [
        ...prev,
        {
          foodItemId: food.id,
          name: food.name,
          quantity: 1,
          unitPriceAtPurchase: food.price,
        },
      ];
    });
    setAddItemId('');
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (items.length === 0) {
      showToast('Order must have at least one item', 'error');
      return;
    }
    setSaving(true);
    try {
      const data = await apiFetch<{ order: Order }>(`/api/admin/orders/${order.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          items: items.map((i) => ({
            foodItemId: i.foodItemId,
            quantity: i.quantity,
            unitPriceAtPurchase: i.unitPriceAtPurchase,
          })),
          discountAmount: discount,
          adminNotes: adminNotes.trim() || null,
        }),
      });
      showToast('Order updated & wallet reconciled!', 'success');
      onSaved(data.order);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to update order', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
      <div className="bg-white rounded-2xl max-w-2xl w-full max-h-[90vh] flex flex-col shadow-2xl">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
          <h2 className="text-lg font-bold text-slate-900">
            Edit Order {order.orderNumber}
          </h2>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-slate-100">
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSave} className="flex-1 overflow-y-auto p-6 space-y-5">
          <div className="flex gap-2">
            <select
              value={addItemId}
              onChange={(e) => setAddItemId(e.target.value)}
              className="flex-1 px-3 py-2 rounded-xl border border-slate-200 text-sm"
            >
              <option value="">+ Add menu item to order...</option>
              {menuItems
                .filter((m) => m.isActive && m.stockQuantity > 0)
                .map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name} ({formatINR(m.price)} • {m.stockQuantity} in stock)
                  </option>
                ))}
            </select>
            <button
              type="button"
              onClick={handleAddItem}
              className="px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold"
            >
              Add
            </button>
          </div>

          <div className="space-y-3">
            {items.map((item, idx) => (
              <div
                key={item.foodItemId}
                className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-xl border border-slate-200 bg-slate-50"
              >
                <span className="text-sm font-semibold text-slate-900 flex-1 min-w-[140px]">
                  {item.name}
                </span>
                <div className="flex items-center gap-2">
                  <label className="text-xs text-slate-500">Qty</label>
                  <input
                    type="number"
                    min={1}
                    max={99}
                    value={item.quantity}
                    onChange={(e) => {
                      const val = Math.max(1, Number(e.target.value) || 1);
                      setItems((prev) =>
                        prev.map((p, i) => (i === idx ? { ...p, quantity: val } : p))
                      );
                    }}
                    className="w-16 px-2 py-1 rounded-lg border border-slate-200 text-xs font-bold text-center"
                  />
                  <label className="text-xs text-slate-500 ml-2">Price (₹)</label>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    value={item.unitPriceAtPurchase}
                    onChange={(e) => {
                      const val = Math.max(0, Number(e.target.value) || 0);
                      setItems((prev) =>
                        prev.map((p, i) =>
                          i === idx ? { ...p, unitPriceAtPurchase: val } : p
                        )
                      );
                    }}
                    className="w-20 px-2 py-1 rounded-lg border border-slate-200 text-xs font-bold text-right"
                  />
                  <button
                    type="button"
                    onClick={() => setItems((prev) => prev.filter((_, i) => i !== idx))}
                    className="p-1.5 text-rose-600 hover:bg-rose-50 rounded-lg"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Order Discount (₹)
              </label>
              <input
                type="number"
                min={0}
                step="0.01"
                value={discountAmount}
                onChange={(e) => setDiscountAmount(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Admin Notes
              </label>
              <input
                type="text"
                value={adminNotes}
                onChange={(e) => setAdminNotes(e.target.value)}
                placeholder="Reason for adjustment..."
                className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
              />
            </div>
          </div>

          <div
            className={`p-4 rounded-xl border text-sm font-semibold ${
              diff > 0
                ? 'bg-amber-50 border-amber-200 text-amber-900'
                : diff < 0
                ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                : 'bg-slate-50 border-slate-200 text-slate-700'
            }`}
          >
            <div className="flex justify-between text-xs mb-1">
              <span>Previous Total: {formatINR(order.totalAmount)}</span>
              <span>New Total: {formatINR(newTotal)}</span>
            </div>
            {diff > 0 ? (
              <p>Customer will be charged an extra {formatINR(diff)} from their wallet.</p>
            ) : diff < 0 ? (
              <p>Customer will be refunded {formatINR(Math.abs(diff))} to their wallet.</p>
            ) : (
              <p>No wallet balance change.</p>
            )}
          </div>

          <div className="flex justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl border border-slate-200 text-sm font-semibold text-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-sm font-bold disabled:opacity-60"
            >
              {saving ? 'Saving...' : 'Save & Reconcile'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function CreateManualOrderModal({
  customers,
  menuItems,
  onClose,
  onCreated,
}: {
  customers: CustomerSummary[];
  menuItems: FoodItem[];
  onClose: () => void;
  onCreated: (order: Order) => void;
}) {
  const { showToast } = useToast();
  const [customerId, setCustomerId] = useState(customers[0]?.id ?? '');
  const [selectedItems, setSelectedItems] = useState<Array<{ foodItemId: string; quantity: number }>>([]);
  const [discountAmount, setDiscountAmount] = useState('0');
  const [adminNotes, setAdminNotes] = useState('');
  const [addItemId, setAddItemId] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleAdd = () => {
    if (!addItemId) return;
    setSelectedItems((prev) => {
      const existing = prev.find((i) => i.foodItemId === addItemId);
      if (existing) {
        return prev.map((i) =>
          i.foodItemId === addItemId ? { ...i, quantity: i.quantity + 1 } : i
        );
      }
      return [...prev, { foodItemId: addItemId, quantity: 1 }];
    });
    setAddItemId('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!customerId || selectedItems.length === 0) {
      showToast('Select a customer and at least one item', 'error');
      return;
    }
    setSubmitting(true);
    try {
      const data = await apiFetch<{ order: Order }>('/api/admin/orders', {
        method: 'POST',
        body: JSON.stringify({
          customerId,
          items: selectedItems,
          discountAmount: Number(discountAmount) || 0,
          adminNotes: adminNotes.trim() || undefined,
        }),
      });
      showToast(`Manual order ${data.order.orderNumber} created!`, 'success');
      onCreated(data.order);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to create order', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
      <div className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-2xl space-y-4">
        <div className="flex items-center justify-between border-b border-slate-200 pb-3">
          <h2 className="text-lg font-bold text-slate-900">Create Manual Order</h2>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-slate-100">
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Customer</label>
            <select
              value={customerId}
              onChange={(e) => setCustomerId(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
            >
              {customers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.email}) — Wallet: {formatINR(c.walletBalance)}
                </option>
              ))}
            </select>
          </div>

          <div className="flex gap-2">
            <select
              value={addItemId}
              onChange={(e) => setAddItemId(e.target.value)}
              className="flex-1 px-3 py-2 rounded-xl border border-slate-200 text-sm"
            >
              <option value="">Select food item...</option>
              {menuItems
                .filter((m) => m.isActive && m.stockQuantity > 0)
                .map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name} ({formatINR(m.price)} • {m.stockQuantity} left)
                  </option>
                ))}
            </select>
            <button
              type="button"
              onClick={handleAdd}
              className="px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold"
            >
              Add
            </button>
          </div>

          {selectedItems.length > 0 && (
            <div className="space-y-2 max-h-40 overflow-y-auto">
              {selectedItems.map((si) => {
                const food = menuItems.find((m) => m.id === si.foodItemId);
                return (
                  <div
                    key={si.foodItemId}
                    className="flex items-center justify-between text-xs bg-slate-50 p-2.5 rounded-xl"
                  >
                    <span className="font-semibold">{food?.name}</span>
                    <div className="flex items-center gap-2">
                      <input
                        type="number"
                        min={1}
                        max={food?.stockQuantity ?? 99}
                        value={si.quantity}
                        onChange={(e) =>
                          setSelectedItems((prev) =>
                            prev.map((p) =>
                              p.foodItemId === si.foodItemId
                                ? { ...p, quantity: Math.max(1, Number(e.target.value) || 1) }
                                : p
                            )
                          )
                        }
                        className="w-14 px-2 py-1 rounded border border-slate-200 text-center font-bold"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setSelectedItems((prev) =>
                            prev.filter((p) => p.foodItemId !== si.foodItemId)
                          )
                        }
                        className="text-rose-600"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Discount (₹)
              </label>
              <input
                type="number"
                min={0}
                step="0.01"
                value={discountAmount}
                onChange={(e) => setDiscountAmount(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Notes</label>
              <input
                type="text"
                value={adminNotes}
                onChange={(e) => setAdminNotes(e.target.value)}
                placeholder="Optional note"
                className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
              />
            </div>
          </div>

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
              disabled={submitting}
              className="px-5 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-sm font-bold disabled:opacity-60"
            >
              {submitting ? 'Placing...' : 'Place Order'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
