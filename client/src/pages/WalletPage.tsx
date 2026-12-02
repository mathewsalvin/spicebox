import React, { useCallback, useEffect, useState } from 'react';
import { Wallet, PlusCircle, ArrowDownLeft, ArrowUpRight, Filter } from 'lucide-react';
import { WalletTransaction } from '../types';
import { apiFetch, formatINR } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';

const PRESET_AMOUNTS = [100, 250, 500];

export function WalletPage() {
  const { user, updateWalletBalance } = useAuth();
  const { showToast } = useToast();

  const [balance, setBalance] = useState<number>(user?.walletBalance ?? 0);
  const [transactions, setTransactions] = useState<WalletTransaction[]>([]);
  const [loading, setLoading] = useState(true);
  const [amountInput, setAmountInput] = useState('250');
  const [submitting, setSubmitting] = useState(false);

  const [typeFilter, setTypeFilter] = useState('ALL');
  const [reasonFilter, setReasonFilter] = useState('ALL');

  const fetchWallet = useCallback(async () => {
    try {
      const params = new URLSearchParams();
      if (typeFilter !== 'ALL') params.set('type', typeFilter);
      if (reasonFilter !== 'ALL') params.set('reason', reasonFilter);

      const data = await apiFetch<{
        balance: number;
        transactions: WalletTransaction[];
      }>(`/api/wallet?${params.toString()}`);

      setBalance(data.balance);
      setTransactions(data.transactions);
      updateWalletBalance(data.balance);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to load wallet', 'error');
    } finally {
      setLoading(false);
    }
  }, [typeFilter, reasonFilter, showToast, updateWalletBalance]);

  useEffect(() => {
    fetchWallet();
  }, [fetchWallet]);

  const handleTopup = async (e: React.FormEvent) => {
    e.preventDefault();
    const num = Number(amountInput);
    if (!Number.isFinite(num) || num < 1 || num > 10000) {
      showToast('Please enter an amount between ₹1 and ₹10,000', 'error');
      return;
    }

    setSubmitting(true);
    try {
      const data = await apiFetch<{ balance: number; transaction: WalletTransaction }>(
        '/api/wallet/topup',
        {
          method: 'POST',
          body: JSON.stringify({ amount: num }),
        }
      );
      setBalance(data.balance);
      updateWalletBalance(data.balance);
      setTransactions((prev) => [data.transaction, ...prev]);
      showToast(`Added ${formatINR(num)} to your wallet!`, 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Top-up failed', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 py-8 space-y-8">
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* Balance Card */}
        <div className="rounded-2xl bg-gradient-to-br from-slate-900 to-slate-800 text-white p-6 sm:p-8 shadow-lg flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-300">
              SpiceBox Digital Wallet
            </span>
            <div className="w-10 h-10 rounded-xl bg-emerald-500/20 text-emerald-400 flex items-center justify-center">
              <Wallet className="w-5 h-5" />
            </div>
          </div>
          <div className="my-6">
            <p className="text-sm text-slate-300">Available Balance</p>
            <p className="text-4xl font-extrabold tracking-tight mt-1">
              {formatINR(balance)}
            </p>
          </div>
          <p className="text-xs text-slate-400">
            Instant zero-fee payments & automatic refunds on order cancellations.
          </p>
        </div>

        {/* Top-up Form */}
        <div className="rounded-2xl bg-white border border-slate-200 p-6 sm:p-8 shadow-xs">
          <h2 className="text-lg font-bold text-slate-900 mb-1">Add Money to Wallet</h2>
          <p className="text-xs text-slate-500 mb-5">
            Enter any amount between ₹1 and ₹10,000.
          </p>

          <form onSubmit={handleTopup} className="space-y-4">
            <div className="flex gap-2">
              {PRESET_AMOUNTS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setAmountInput(String(preset))}
                  className={`flex-1 py-2 rounded-xl text-xs font-bold border transition ${
                    Number(amountInput) === preset
                      ? 'bg-amber-50 border-amber-400 text-amber-800'
                      : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  +₹{preset}
                </button>
              ))}
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Custom Amount (₹)
              </label>
              <input
                type="number"
                min={1}
                max={10000}
                step="0.01"
                required
                value={amountInput}
                onChange={(e) => setAmountInput(e.target.value)}
                className="w-full px-4 py-2.5 rounded-xl border border-slate-200 text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-amber-500"
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white font-bold text-sm flex items-center justify-center gap-2 transition"
            >
              <PlusCircle className="w-4 h-4" />
              {submitting ? 'Adding Funds...' : 'Top Up Wallet'}
            </button>
          </form>
        </div>
      </div>

      {/* Ledger */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="p-5 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="text-lg font-bold text-slate-900">Transaction Ledger</h2>
            <p className="text-xs text-slate-500">Complete audit trail of credits and debits</p>
          </div>
          <div className="flex items-center gap-2">
            <Filter className="w-4 h-4 text-slate-400" />
            <select
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value)}
              className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-medium bg-slate-50"
            >
              <option value="ALL">All Types</option>
              <option value="CREDIT">Credits</option>
              <option value="DEBIT">Debits</option>
            </select>
            <select
              value={reasonFilter}
              onChange={(e) => setReasonFilter(e.target.value)}
              className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-medium bg-slate-50"
            >
              <option value="ALL">All Reasons</option>
              <option value="INITIAL_SEED">Initial Seed</option>
              <option value="SELF_TOPUP">Self Top-Up</option>
              <option value="ORDER_PAYMENT">Order Payment</option>
              <option value="ORDER_REFUND">Order Refund</option>
              <option value="ADMIN_ADJUSTMENT">Admin Adjustment</option>
            </select>
          </div>
        </div>

        {loading ? (
          <div className="p-8 text-center text-sm text-slate-500">Loading transactions...</div>
        ) : transactions.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500">
            No transactions match your filters.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="px-5 py-3 font-semibold">Date & Time</th>
                  <th className="px-5 py-3 font-semibold">Type</th>
                  <th className="px-5 py-3 font-semibold">Reason</th>
                  <th className="px-5 py-3 font-semibold">Order Ref</th>
                  <th className="px-5 py-3 font-semibold text-right">Amount</th>
                  <th className="px-5 py-3 font-semibold text-right">Balance After</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {transactions.map((tx) => (
                  <tr key={tx.id} className="hover:bg-slate-50/60">
                    <td className="px-5 py-3.5 text-xs text-slate-600 whitespace-nowrap">
                      {new Date(tx.createdAt).toLocaleString()}
                    </td>
                    <td className="px-5 py-3.5">
                      <span
                        className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold ${
                          tx.type === 'CREDIT'
                            ? 'bg-emerald-50 text-emerald-700'
                            : 'bg-rose-50 text-rose-700'
                        }`}
                      >
                        {tx.type === 'CREDIT' ? (
                          <ArrowDownLeft className="w-3 h-3" />
                        ) : (
                          <ArrowUpRight className="w-3 h-3" />
                        )}
                        {tx.type}
                      </span>
                    </td>
                    <td className="px-5 py-3.5 text-xs font-medium text-slate-700">
                      {tx.reason.replace('_', ' ')}
                    </td>
                    <td className="px-5 py-3.5 text-xs font-mono text-slate-500">
                      {tx.orderNumber ?? '—'}
                    </td>
                    <td
                      className={`px-5 py-3.5 text-right font-bold ${
                        tx.type === 'CREDIT' ? 'text-emerald-600' : 'text-rose-600'
                      }`}
                    >
                      {tx.type === 'CREDIT' ? '+' : '-'}
                      {formatINR(tx.amount)}
                    </td>
                    <td className="px-5 py-3.5 text-right font-semibold text-slate-900">
                      {formatINR(tx.balanceAfter)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
