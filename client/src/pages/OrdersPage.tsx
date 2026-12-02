import { useEffect, useState } from 'react';
import { ClipboardList, CheckCircle2, Clock, ChefHat, PackageCheck, XCircle } from 'lucide-react';
import { Order, OrderStatus } from '../types';
import { apiFetch, formatINR } from '../lib/api';
import { useSocket } from '../context/SocketContext';
import { useToast } from '../context/ToastContext';

const STEPS: Array<{ status: OrderStatus; label: string; icon: typeof Clock }> = [
  { status: 'PLACED', label: 'Placed', icon: Clock },
  { status: 'PREPARING', label: 'Preparing', icon: ChefHat },
  { status: 'READY', label: 'Ready', icon: PackageCheck },
  { status: 'COMPLETED', label: 'Completed', icon: CheckCircle2 },
];

export function OrdersPage() {
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const socket = useSocket();
  const { showToast } = useToast();

  useEffect(() => {
    let active = true;
    const loadOrders = async () => {
      try {
        const data = await apiFetch<{ orders: Order[] }>('/api/orders');
        if (active) setOrders(data.orders);
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Failed to load orders', 'error');
      } finally {
        if (active) setLoading(false);
      }
    };
    loadOrders();
    return () => {
      active = false;
    };
  }, [showToast]);

  useEffect(() => {
    if (!socket) return;

    const onCreated = (order: Order) => {
      setOrders((prev) => (prev.some((o) => o.id === order.id) ? prev : [order, ...prev]));
    };

    const onUpdated = (order: Order) => {
      setOrders((prev) => prev.map((o) => (o.id === order.id ? order : o)));
      showToast(`Order ${order.orderNumber} updated: ${order.status}`, 'info');
    };

    socket.on('order:created', onCreated);
    socket.on('order:updated', onUpdated);

    return () => {
      socket.off('order:created', onCreated);
      socket.off('order:updated', onUpdated);
    };
  }, [socket, showToast]);

  const getStepIndex = (status: OrderStatus) => STEPS.findIndex((s) => s.status === status);

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 py-8">
      <div className="flex items-center gap-3 mb-6">
        <ClipboardList className="w-6 h-6 text-amber-500" />
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Live Order Tracker & History</h1>
          <p className="text-xs text-slate-500">
            Status updates and admin adjustments appear here in real time.
          </p>
        </div>
      </div>

      {loading ? (
        <div className="space-y-4">
          {[1, 2].map((n) => (
            <div key={n} className="h-44 rounded-2xl bg-slate-200/70 animate-pulse" />
          ))}
        </div>
      ) : orders.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center text-slate-500">
          You haven't placed any orders yet.
        </div>
      ) : (
        <div className="space-y-6">
          {orders.map((order) => {
            const isCancelled = order.status === 'CANCELLED';
            const currentIdx = getStepIndex(order.status);

            return (
              <div
                key={order.id}
                className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden"
              >
                <div className="px-6 py-4 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2.5">
                      <span className="font-mono font-bold text-slate-900">
                        {order.orderNumber}
                      </span>
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-xs font-bold ${
                          isCancelled
                            ? 'bg-rose-100 text-rose-800'
                            : order.status === 'COMPLETED'
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-amber-100 text-amber-800'
                        }`}
                      >
                        {order.status}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Placed on {new Date(order.createdAt).toLocaleString()}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="text-xs text-slate-500">Total Paid</p>
                    <p className="text-lg font-extrabold text-slate-900">
                      {formatINR(order.totalAmount)}
                    </p>
                  </div>
                </div>

                {/* Progress Bar */}
                <div className="px-6 py-5 border-b border-slate-100">
                  {isCancelled ? (
                    <div className="flex items-center gap-2 text-rose-700 text-sm font-semibold bg-rose-50 px-4 py-3 rounded-xl">
                      <XCircle className="w-5 h-5" />
                      Order was cancelled and {formatINR(order.totalAmount)} was refunded to your wallet.
                    </div>
                  ) : (
                    <div className="grid grid-cols-4 gap-2">
                      {STEPS.map((step, idx) => {
                        const Icon = step.icon;
                        const active = idx <= currentIdx;
                        return (
                          <div key={step.status} className="flex flex-col items-center text-center">
                            <div
                              className={`w-9 h-9 rounded-full flex items-center justify-center mb-1.5 transition ${
                                active
                                  ? 'bg-emerald-600 text-white shadow-xs'
                                  : 'bg-slate-100 text-slate-400'
                              }`}
                            >
                              <Icon className="w-4 h-4" />
                            </div>
                            <span
                              className={`text-xs font-semibold ${
                                active ? 'text-slate-900' : 'text-slate-400'
                              }`}
                            >
                              {step.label}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Items */}
                <div className="px-6 py-4 space-y-2">
                  {order.items.map((item) => (
                    <div
                      key={item.id}
                      className="flex items-center justify-between text-sm py-1"
                    >
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-slate-700">
                          {item.quantity}x
                        </span>
                        <span className="text-slate-900">
                          {item.foodItem?.name ?? 'Item'}
                        </span>
                        <span className="text-xs text-slate-400">
                          (@ {formatINR(item.unitPriceAtPurchase)})
                        </span>
                      </div>
                      <span className="font-semibold text-slate-900">
                        {formatINR(item.subtotal)}
                      </span>
                    </div>
                  ))}

                  {order.discountAmount > 0 && (
                    <div className="flex justify-between text-xs font-semibold text-emerald-700 pt-2 border-t border-slate-100">
                      <span>Admin Discount</span>
                      <span>-{formatINR(order.discountAmount)}</span>
                    </div>
                  )}

                  {order.adminNotes && (
                    <p className="text-xs text-slate-500 bg-slate-50 px-3 py-2 rounded-lg mt-2">
                      <span className="font-semibold">Note:</span> {order.adminNotes}
                    </p>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
