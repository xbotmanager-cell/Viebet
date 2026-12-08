import React, { useMemo, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  Award,
  CheckCircle2,
  Clock,
  Gift,
  Receipt,
  Sparkles,
  Trophy,
  X,
  XCircle,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import type { TransactionRecord } from '../types/viebet';

type TxFilter = 'all' | 'deposit' | 'withdrawal' | 'winning' | 'cashout' | 'bonus' | 'gift';

const FILTERS: { id: TxFilter; label: string }[] = [
  { id: 'all', label: 'All Transactions' },
  { id: 'deposit', label: 'Deposits' },
  { id: 'withdrawal', label: 'Withdrawals' },
  { id: 'winning', label: 'Winnings' },
  { id: 'cashout', label: 'Cash Outs' },
  { id: 'bonus', label: 'Bonuses' },
  { id: 'gift', label: 'Gifts' },
];

function formatTxDate(tx: TransactionRecord): string {
  const c = tx.createdAt as { toDate?: () => Date } | undefined;
  if (c && typeof c.toDate === 'function') {
    return c.toDate().toLocaleString([], {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  }
  const msMatch = tx.id.match(/_(\d{13})_/);
  if (msMatch) {
    return new Date(Number(msMatch[1])).toLocaleString([], {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  }
  return 'Recent';
}

export const TransactionHistoryView: React.FC<{ onOpenWallet?: (tab?: 'deposit' | 'withdraw') => void }> = ({
  onOpenWallet,
}) => {
  const { firebaseUser, transactions, deposits, withdrawals, signInWithGoogle } = useAuth();
  const [filter, setFilter] = useState<TxFilter>('all');
  const [selected, setSelected] = useState<TransactionRecord | null>(null);

  // Merge unified transactions with authoritative deposits/withdrawals so status changes (e.g. approved withdrawals) always reflect in Statements
  const mergedTransactions = useMemo(() => {
    const statusRank = (s: TransactionRecord['status']) =>
      s === 'approved' || s === 'successful' || s === 'rejected' || s === 'failed' ? 1 : 0;

    const withdrawalByRef = new Map<string, (typeof withdrawals)[number]>();
    for (const w of withdrawals) {
      if (w.malipopayRef) withdrawalByRef.set(w.malipopayRef, w);
      withdrawalByRef.set(w.id, w);
    }

    const depositByRef = new Map<string, (typeof deposits)[number]>();
    for (const d of deposits) {
      if (d.txRef) depositByRef.set(d.txRef, d);
      if (d.malipopayRef) depositByRef.set(d.malipopayRef, d);
      depositByRef.set(d.id, d);
    }

    const map = new Map<string, TransactionRecord>();
    for (const tx of transactions) {
      const key = tx.reference || tx.id;
      const existing = map.get(key);
      if (!existing || statusRank(tx.status) >= statusRank(existing.status)) {
        map.set(key, tx);
      }
    }

    for (const d of deposits) {
      const ref = d.txRef || d.malipopayRef || d.id;
      const normStatus: TransactionRecord['status'] =
        d.status === 'completed' ? 'successful' : d.status;
      const existing = map.get(ref) ?? (d.malipopayRef ? map.get(d.malipopayRef) : undefined);
      if (!existing) {
        map.set(ref, {
          id: `legacy_${d.id}`,
          uid: d.uid,
          type: 'deposit',
          amount: d.amount,
          status: normStatus,
          reference: ref,
          provider: 'Malipo PayWay',
          title:
            normStatus === 'successful'
              ? 'Malipo PayWay Deposit Confirmed'
              : normStatus === 'failed'
                ? 'Malipo PayWay Deposit Failed'
                : 'Malipo PayWay Deposit',
          detail: d.failureReason || d.phone,
          createdAt: d.createdAt,
        });
      } else if (statusRank(normStatus) > statusRank(existing.status)) {
        map.set(existing.reference || ref, {
          ...existing,
          status: normStatus,
          detail: d.failureReason || existing.detail,
        });
      }
    }

    for (const w of withdrawals) {
      const ref = w.malipopayRef || w.id;
      const existing = map.get(ref) || map.get(w.id);
      if (!existing) {
        map.set(ref, {
          id: `legacy_${w.id}`,
          uid: w.uid,
          type: 'withdrawal',
          amount: w.amount,
          status: w.status,
          reference: ref,
          provider: 'Malipo PayWay',
          title:
            w.status === 'approved'
              ? 'Withdrawal Approved & Paid'
              : w.status === 'rejected'
                ? 'Withdrawal Refunded to Wallet'
                : 'Malipo PayWay Withdrawal',
          detail: w.adminNote || w.phone,
          createdAt: w.createdAt,
        });
      } else {
        map.set(existing.reference || ref, {
          ...existing,
          status: w.status,
          title:
            w.status === 'approved'
              ? 'Withdrawal Approved & Paid'
              : w.status === 'rejected'
                ? 'Withdrawal Refunded to Wallet'
                : existing.title,
          detail: w.adminNote || existing.detail,
        });
      }
    }

    // Extra pass: guarantee every withdrawal tx entry matches authoritative withdrawal status
    for (const [k, tx] of map.entries()) {
      if (tx.type === 'withdrawal') {
        const w = withdrawalByRef.get(tx.reference) || withdrawalByRef.get(k);
        if (w && w.status !== tx.status) {
          map.set(k, {
            ...tx,
            status: w.status,
            title:
              w.status === 'approved'
                ? 'Withdrawal Approved & Paid'
                : w.status === 'rejected'
                  ? 'Withdrawal Refunded to Wallet'
                  : tx.title,
            detail: w.adminNote || tx.detail,
          });
        }
      } else if (tx.type === 'deposit') {
        const d = depositByRef.get(tx.reference) || depositByRef.get(k);
        const dNorm = d ? (d.status === 'completed' ? 'successful' : d.status) : null;
        if (d && dNorm && dNorm !== 'pending' && tx.status === 'pending') {
          map.set(k, {
            ...tx,
            status: dNorm,
            title: dNorm === 'successful' ? 'Malipo PayWay Deposit Confirmed' : 'Malipo PayWay Deposit Failed',
            detail: d.failureReason || tx.detail,
          });
        }
      }
    }

    return [...map.values()].sort((a, b) => String(b.id).localeCompare(String(a.id)));
  }, [transactions, deposits, withdrawals]);

  const filtered = useMemo(
    () => (filter === 'all' ? mergedTransactions : mergedTransactions.filter((t) => t.type === filter)),
    [mergedTransactions, filter],
  );

  if (!firebaseUser) {
    return (
      <div className="mx-auto max-w-xl rounded-2xl border border-zinc-200 bg-white p-8 text-center dark:border-zinc-800 dark:bg-[#171A1D]">
        <Receipt className="mx-auto h-10 w-10 text-[#497B00] dark:text-[#9CE800]" />
        <h2 className="mt-3 text-lg font-black">Transaction History</h2>
        <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
          Sign in to inspect your deposits, withdrawals, winnings, cash outs, bonuses, and gifts.
        </p>
        <button
          type="button"
          onClick={() => void signInWithGoogle()}
          className="mt-4 rounded-xl bg-[#9CE800] px-5 py-2.5 text-xs font-black text-black"
        >
          Sign In to View History
        </button>
      </div>
    );
  }

  const getTypeIcon = (type: TransactionRecord['type']) => {
    switch (type) {
      case 'deposit':
        return <ArrowDownLeft className="h-4 w-4 text-[#497B00] dark:text-[#9CE800]" />;
      case 'withdrawal':
        return <ArrowUpRight className="h-4 w-4 text-amber-500" />;
      case 'winning':
        return <Trophy className="h-4 w-4 text-[#F5C542]" />;
      case 'cashout':
        return <Award className="h-4 w-4 text-[#9CE800]" />;
      case 'bonus':
        return <Sparkles className="h-4 w-4 text-[#F5C542]" />;
      case 'gift':
        return <Gift className="h-4 w-4 text-emerald-500" />;
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-[#171A1D]">
        <div>
          <h1 className="text-lg font-black">Transaction History</h1>
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            Tap any entry to inspect payment provider, reference, and status details.
          </p>
        </div>
        {onOpenWallet && (
          <button
            type="button"
            onClick={() => onOpenWallet('deposit')}
            className="rounded-xl bg-[#9CE800] px-4 py-2 text-xs font-black text-black hover:brightness-105 cursor-pointer"
          >
            Deposit via Malipo PayWay
          </button>
        )}
      </div>

      {/* Filter Tabs */}
      <div className="flex gap-1.5 overflow-x-auto pb-1">
        {FILTERS.map((f) => (
          <button
            key={f.id}
            type="button"
            onClick={() => setFilter(f.id)}
            className={`whitespace-nowrap rounded-xl px-3.5 py-2 text-xs font-bold transition ${
              filter === f.id
                ? 'bg-[#0D1012] text-[#9CE800] dark:bg-[#9CE800] dark:text-black font-black'
                : 'border border-zinc-200 bg-white text-zinc-600 hover:text-zinc-950 dark:border-zinc-800 dark:bg-[#171A1D] dark:text-zinc-300'
            }`}
          >
            {f.label}
          </button>
        ))}
      </div>

      {/* List */}
      <div className="divide-y divide-zinc-200 overflow-hidden rounded-2xl border border-zinc-200 bg-white dark:divide-zinc-800 dark:border-zinc-800 dark:bg-[#171A1D]">
        {filtered.length === 0 ? (
          <div className="p-10 text-center text-xs text-zinc-500 dark:text-zinc-400">
            No {filter === 'all' ? '' : `${filter} `}transactions recorded yet.
          </div>
        ) : (
          filtered.map((tx) => {
            const isOutflow = tx.type === 'withdrawal';
            return (
              <button
                key={tx.id}
                type="button"
                onClick={() => setSelected(tx)}
                className="flex w-full items-center justify-between gap-3 px-4 py-3.5 text-left transition hover:bg-zinc-50 dark:hover:bg-white/5"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-zinc-100 dark:bg-zinc-800">
                    {getTypeIcon(tx.type)}
                  </div>
                  <div className="min-w-0">
                    <div className="truncate text-sm font-bold">{tx.title}</div>
                    <div className="truncate font-mono text-[11px] text-zinc-500 dark:text-zinc-400">
                      {formatTxDate(tx)} · {tx.reference}
                    </div>
                  </div>
                </div>
                <div className="shrink-0 text-right font-mono">
                  <div
                    className={`text-sm font-black ${
                      isOutflow
                        ? 'text-zinc-900 dark:text-white'
                        : 'text-[#497B00] dark:text-[#9CE800]'
                    }`}
                  >
                    {isOutflow ? '-' : '+'}TSh {tx.amount.toLocaleString()}
                  </div>
                  <span
                    className={`inline-block rounded px-1.5 py-0.5 text-[10px] font-black uppercase ${
                      tx.status === 'successful' || tx.status === 'approved'
                        ? 'bg-[#9CE800]/20 text-[#497B00] dark:text-[#9CE800]'
                        : tx.status === 'failed' || tx.status === 'rejected'
                          ? 'bg-rose-500/15 text-rose-500'
                          : 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                    }`}
                  >
                    {tx.status}
                  </span>
                </div>
              </button>
            );
          })
        )}
      </div>

      {/* Transaction Details Full-Screen View */}
      {selected && (
        <div
          className="fixed inset-0 z-[135] flex h-[100dvh] w-full flex-col bg-white text-zinc-900 dark:bg-[#171A1D] dark:text-white"
          role="dialog"
          aria-modal="true"
        >
          <div className="border-b border-zinc-200 px-4 py-4 dark:border-zinc-800 sm:px-6 shrink-0">
            <div className="mx-auto flex w-full max-w-xl items-center justify-between">
              <div className="font-black text-base">Transaction Details</div>
              <button
                type="button"
                onClick={() => setSelected(null)}
                className="flex h-9 w-9 items-center justify-center rounded-full bg-zinc-100 dark:bg-zinc-800 cursor-pointer"
                aria-label="Close transaction details"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto px-4 py-6 sm:px-6">
            <div className="mx-auto w-full max-w-xl space-y-5 text-xs">
              <div className="flex items-center justify-center py-2">
                {selected.status === 'successful' || selected.status === 'approved' ? (
                  <CheckCircle2 className="h-12 w-12 text-[#497B00] dark:text-[#9CE800]" />
                ) : selected.status === 'failed' || selected.status === 'rejected' ? (
                  <XCircle className="h-12 w-12 text-rose-500" />
                ) : (
                  <Clock className="h-12 w-12 text-amber-500" />
                )}
              </div>
              <div className="text-center font-mono text-2xl font-black">
                TSh {selected.amount.toLocaleString()}
              </div>
              <div className="space-y-2.5 rounded-xl border border-zinc-200 bg-zinc-50 p-4 dark:border-zinc-800 dark:bg-[#121417]">
                <div className="flex justify-between">
                  <span className="text-zinc-500 dark:text-zinc-400">Title</span>
                  <span className="font-bold">{selected.title}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-zinc-500 dark:text-zinc-400">Type</span>
                  <span className="font-bold uppercase">{selected.type}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-zinc-500 dark:text-zinc-400">Provider</span>
                  <span className="font-bold">{selected.provider}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-zinc-500 dark:text-zinc-400">Status</span>
                  <span className="font-black uppercase">{selected.status}</span>
                </div>
                <div className="flex justify-between gap-4">
                  <span className="text-zinc-500 dark:text-zinc-400">Reference</span>
                  <span className="break-all text-right font-mono font-bold">{selected.reference}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-zinc-500 dark:text-zinc-400">Date &amp; Time</span>
                  <span className="font-mono">{formatTxDate(selected)}</span>
                </div>
                {selected.detail && (
                  <div className="border-t border-zinc-200 pt-2 text-zinc-600 dark:border-zinc-800 dark:text-zinc-300">
                    {selected.detail}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
