import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Award,
  Banknote,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ClipboardList,
  EyeOff,
  RefreshCw,
  RotateCcw,
  Share2,
  Trophy,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { computeVatBreakdown, getWinBonusPercent } from '../lib/codes';
import type { BetRecord, BetSelectionItem, CashOutQuote } from '../types/viebet';

export type MyBetsFilter = 'all' | 'active' | 'settled' | 'won' | 'lost' | 'cashed_out';

interface MyBetsViewProps {
  initialFilter?: MyBetsFilter;
  initialSelectedBetId?: string | null;
  onShareBet: (bet: BetRecord, mode: 'bet' | 'winning') => void;
  onReuseSelections?: (items: BetSelectionItem[]) => void;
}

function getTicketTypeLabel(bet: BetRecord, t: (en: string, sw: string) => string) {
  if (bet.betType === 'single' || bet.selections.length <= 1) return t('Single', 'Single');
  if (bet.betType === 'system') return t('System', 'System');
  return t('Multibet', 'Multibet');
}

function formatBetTimestamp(raw: unknown) {
  try {
    let ms = 0;
    if (typeof raw === 'number') ms = raw;
    else if (typeof raw === 'string') ms = Date.parse(raw);
    else if (raw && typeof raw === 'object') {
      const obj = raw as { toMillis?: () => number; seconds?: number };
      if (typeof obj.toMillis === 'function') ms = obj.toMillis();
      else if (typeof obj.seconds === 'number') ms = obj.seconds * 1000;
    }
    if (!ms || Number.isNaN(ms)) return '';
    const d = new Date(ms);
    const time = d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    const day = d.toLocaleDateString([], {
      weekday: 'short',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    });
    return `${time}, ${day}`;
  } catch {
    return '';
  }
}

export const MyBetsView: React.FC<MyBetsViewProps> = ({
  initialFilter = 'active',
  initialSelectedBetId = null,
  onShareBet,
  onReuseSelections,
}) => {
  const { firebaseUser, bets, getAuthToken, settlePendingBets, cashOutBet, signInWithGoogle } =
    useAuth();
  const { t } = useLanguage();

  const normalizeTab = (f: MyBetsFilter): 'open' | 'settled' | 'all' => {
    if (f === 'won' || f === 'lost' || f === 'cashed_out' || f === 'settled') return 'settled';
    if (f === 'all') return 'all';
    return 'open';
  };

  const [tab, setTab] = useState<'open' | 'settled' | 'all'>(() => normalizeTab(initialFilter));
  const [hideLost, setHideLost] = useState(false);
  const [selectedBetId, setSelectedBetId] = useState<string | null>(initialSelectedBetId);
  const [offerRequested, setOfferRequested] = useState<Record<string, boolean>>({});
  const [requestingBetId, setRequestingBetId] = useState<string | null>(null);
  const [quotes, setQuotes] = useState<Record<string, CashOutQuote>>({});
  const [settling, setSettling] = useState(false);
  const [confirmTarget, setConfirmTarget] = useState<{
    bet: BetRecord;
    quote: CashOutQuote;
    mode: 'full' | 'partial';
    partialPct: number;
  } | null>(null);
  const [cashoutBusy, setCashoutBusy] = useState(false);
  const [vatExpanded, setVatExpanded] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    setTab(normalizeTab(initialFilter));
    if (initialFilter === 'won') {
      setHideLost(true);
    }
  }, [initialFilter]);

  useEffect(() => {
    if (initialSelectedBetId) {
      setSelectedBetId(initialSelectedBetId);
    }
  }, [initialSelectedBetId]);

  const openBets = useMemo(() => bets.filter((b) => b.status === 'pending'), [bets]);
  const settledBets = useMemo(() => bets.filter((b) => b.status !== 'pending'), [bets]);

  const fetchQuoteForBets = useCallback(
    async (targets: BetRecord[]) => {
      if (!firebaseUser || targets.length === 0) return;
      const token = await getAuthToken();
      if (!token) return;

      const results = await Promise.all(
        targets.slice(0, 15).map(async (b) => {
          try {
            const res = await fetch('/api/bets/cashout-quote', {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${token}`,
              },
              body: JSON.stringify({
                betId: b.id,
                betType: b.betType,
                stake: b.stake,
                totalOdds: b.totalOdds,
                potentialPayout: b.potentialPayout,
                status: b.status,
                cashoutCount: b.cashoutCount ?? 0,
                selections: b.selections,
              }),
            });
            if (!res.ok) return null;
            return (await res.json()) as CashOutQuote;
          } catch {
            return null;
          }
        }),
      );

      setQuotes((prev) => {
        const next = { ...prev };
        for (const q of results) {
          if (q?.betId) next[q.betId] = q;
        }
        return next;
      });
    },
    [firebaseUser, getAuthToken],
  );

  useEffect(() => {
    void fetchQuoteForBets(openBets);
    if (openBets.length === 0) return;
    const id = window.setInterval(() => {
      void fetchQuoteForBets(openBets);
    }, 10_000);
    return () => window.clearInterval(id);
  }, [fetchQuoteForBets, openBets]);

  const displayedBets = useMemo(() => {
    if (tab === 'open') return openBets;
    if (tab === 'settled') {
      return hideLost ? settledBets.filter((b) => b.status === 'won' || b.status === 'cashed_out') : settledBets;
    }
    return bets;
  }, [tab, openBets, settledBets, bets, hideLost]);

  const activeDetailBet = useMemo(
    () => (selectedBetId ? bets.find((b) => b.id === selectedBetId) || null : null),
    [bets, selectedBetId],
  );

  const handleRefreshAll = async () => {
    setSettling(true);
    setFeedback(null);
    try {
      await settlePendingBets();
      await fetchQuoteForBets(openBets);
    } finally {
      setSettling(false);
    }
  };

  const handleRequestCashout = async (bet: BetRecord) => {
    setRequestingBetId(bet.id);
    setFeedback(null);
    try {
      await fetchQuoteForBets([bet]);
      setOfferRequested((prev) => ({ ...prev, [bet.id]: true }));
    } finally {
      setRequestingBetId(null);
    }
  };

  const handleConfirmCashout = async () => {
    if (!confirmTarget) return;
    setCashoutBusy(true);
    setFeedback(null);
    try {
      const res = await cashOutBet({
        bet: confirmTarget.bet,
        mode: confirmTarget.mode,
        partialPct: confirmTarget.partialPct,
        quoteToken: confirmTarget.quote.quoteToken || '',
        quotedFullOffer: confirmTarget.quote.fullOffer,
        expiresAt: confirmTarget.quote.expiresAt || 0,
      });
      setOfferRequested((prev) => ({ ...prev, [confirmTarget.bet.id]: false }));
      setConfirmTarget(null);
      setFeedback({
        ok: true,
        text: res.fullCashout
          ? t(
              `Full Cash Out of TSh ${res.approvedPayout.toLocaleString()} credited to your wallet!`,
              `Malipo ya TSh ${res.approvedPayout.toLocaleString()} yamewekwa kwenye pochi yako!`,
            )
          : t(
              `Partial Cash Out of TSh ${res.approvedPayout.toLocaleString()} credited! Active stake: TSh ${res.newRemainingStake.toLocaleString()}.`,
              `Malipo ya sehemu TSh ${res.approvedPayout.toLocaleString()} yamewekwa! Kiasi kilichobaki: TSh ${res.newRemainingStake.toLocaleString()}.`,
            ),
      });
      await fetchQuoteForBets(openBets);
    } catch (err) {
      setConfirmTarget(null);
      setFeedback({
        ok: false,
        text: err instanceof Error ? err.message : 'Cash Out failed.',
      });
      await fetchQuoteForBets(openBets);
    } finally {
      setCashoutBusy(false);
    }
  };

  const summarizeLegs = (bet: BetRecord, quote?: CashOutQuote) => {
    let won = 0;
    let lost = 0;
    let pending = 0;
    let voided = 0;
    for (const s of bet.selections) {
      const liveState = quote?.selectionStates?.[`${s.matchId}::${s.marketKey}::${s.selectionKey}`];
      const st =
        liveState?.outcomeState && liveState.outcomeState !== 'pending'
          ? liveState.outcomeState
          : s.result || 'pending';
      if (st === 'won') won++;
      else if (st === 'lost') lost++;
      else if (st === 'void') voided++;
      else pending++;
    }
    return { won, lost, pending, voided };
  };

  if (!firebaseUser) {
    return (
      <div className="mx-auto max-w-md px-3 py-6">
        <div className="rounded-2xl border border-zinc-200 bg-white p-8 text-center dark:border-white/10 dark:bg-[#1E2326]">
          <ClipboardList className="mx-auto h-10 w-10 text-[#497B00] dark:text-[#9CE800]" />
          <h2 className="mt-3 text-lg font-black text-zinc-900 dark:text-white">
            {t('My Bets & Cash Out', 'Beti Zangu & Cashout')}
          </h2>
          <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
            {t(
              'Sign in to track Open and Settled tickets, request live Cash Out offers, reuse selections, and share betslips.',
              'Ingia kufuatilia beti zako, kuomba ofa ya Cashout, kutumia tena chaguo, na kushiriki mikeka.',
            )}
          </p>
          <button
            type="button"
            onClick={() => void signInWithGoogle()}
            className="mt-4 rounded-xl bg-[#9CE800] px-5 py-2.5 text-xs font-black text-[#1B2023] cursor-pointer"
          >
            {t('Sign In', 'Ingia')}
          </button>
        </div>
      </div>
    );
  }

  /* =========================================================================
   * TICKET DETAIL DRILL-DOWN VIEW (Screenshots 2, 3, 4)
   * ========================================================================= */
  if (activeDetailBet) {
    const bet = activeDetailBet;
    const quote = quotes[bet.id];
    const counts = summarizeLegs(bet, quote);
    const bonusPct = bet.betType === 'express' ? getWinBonusPercent(bet.selections.length) : 0;
    const basePotential = Math.round(bet.stake * bet.totalOdds);
    const estWinBonus = bonusPct > 0 ? Math.max(0, Math.round(basePotential * (bonusPct / 100))) : 0;
    const vatInfo = computeVatBreakdown(bet.stake, basePotential + estWinBonus);
    const isOfferOpen = Boolean(offerRequested[bet.id]);

    return (
      <div className="mx-auto max-w-2xl px-3 py-3 sm:px-4 space-y-3.5">
        {/* Top Back Bar */}
        <div className="flex items-center justify-between py-1">
          <button
            type="button"
            onClick={() => {
              setSelectedBetId(null);
              setFeedback(null);
            }}
            className="inline-flex items-center gap-2 text-xs sm:text-sm font-black uppercase tracking-wide text-zinc-900 hover:text-[#497B00] dark:text-white dark:hover:text-[#9CE800] cursor-pointer"
          >
            <ChevronLeft className="h-5 w-5" />
            <span>
              {t('BET ID:', 'KITAMBULISHO CHA BETI:')} #{bet.id}
            </span>
          </button>

          <button
            type="button"
            onClick={() => void handleRefreshAll()}
            disabled={settling}
            title={t('Refresh live odds and settlement', 'Sasisha matokeo')}
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-zinc-200 bg-white text-zinc-700 hover:text-[#497B00] dark:border-white/10 dark:bg-[#1E2326] dark:text-zinc-300 dark:hover:text-[#9CE800] cursor-pointer"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${settling ? 'animate-spin' : ''}`} />
          </button>
        </div>

        {feedback && (
          <div
            className={`rounded-xl border px-4 py-2.5 text-xs font-bold ${
              feedback.ok
                ? 'border-[#9CE800] bg-[#9CE800]/15 text-[#497B00] dark:text-[#9CE800]'
                : 'border-rose-300 bg-rose-50 text-rose-700 dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-300'
            }`}
          >
            {feedback.text}
          </div>
        )}

        {/* Top Summary Card */}
        <div className="rounded-xl border border-zinc-200 bg-white p-4 shadow-sm dark:border-white/10 dark:bg-[#1E2326] space-y-3">
          {/* Row 1: Multibet [N] + Status Badge */}
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="text-sm font-black text-zinc-900 dark:text-white">
                {getTicketTypeLabel(bet, t)}
              </span>
              <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-zinc-200 px-1.5 font-mono text-[11px] font-black text-zinc-900 dark:bg-[#2F3539] dark:text-white">
                {bet.selections.length}
              </span>
            </div>

            {bet.status === 'won' && (
              <span className="rounded px-2.5 py-0.5 text-[11px] font-black uppercase bg-[#9CE800]/20 text-[#497B00] dark:text-[#9CE800]">
                {t('Won', 'Umeshinda')}
              </span>
            )}
            {bet.status === 'lost' && (
              <span className="rounded bg-[#E53935] px-2.5 py-0.5 text-[11px] font-black text-white">
                {t('Lost', 'Umekosa')}
              </span>
            )}
            {bet.status === 'cashed_out' && (
              <span className="rounded bg-[#F5C542]/20 px-2.5 py-0.5 text-[11px] font-black text-[#B88900] dark:text-[#F5C542]">
                {t('Cashed Out', 'Umechukua Cashout')}
              </span>
            )}
            {bet.status === 'pending' && (
              <span className="rounded bg-amber-500/15 px-2.5 py-0.5 text-[11px] font-black text-amber-600 dark:text-amber-400">
                {t('Open', 'Inaendelea')}
              </span>
            )}
          </div>

          {/* Row 2: Leg Status Dots Summary Pills */}
          <div className="flex flex-wrap items-center gap-2">
            {counts.won > 0 && (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-[#88CC00]/60 bg-[#9CE800]/10 px-2.5 py-0.5 font-mono text-xs font-bold text-zinc-900 dark:text-white">
                <span className="h-2.5 w-2.5 rounded-full bg-[#9CE800]" />
                {counts.won}
              </span>
            )}
            {counts.lost > 0 && (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-[#E53935]/70 bg-[#E53935]/10 px-2.5 py-0.5 font-mono text-xs font-bold text-zinc-900 dark:text-white">
                <span className="h-2.5 w-2.5 rounded-full bg-[#E53935]" />
                {counts.lost}
              </span>
            )}
            {counts.pending > 0 && (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-zinc-300 bg-zinc-100 px-2.5 py-0.5 font-mono text-xs font-bold text-zinc-900 dark:border-white/20 dark:bg-[#2B3135] dark:text-white">
                <span className="h-2.5 w-2.5 rounded-full bg-zinc-400" />
                {counts.pending}
              </span>
            )}
            {counts.voided > 0 && (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-zinc-300 bg-zinc-100 px-2.5 py-0.5 font-mono text-xs font-bold text-zinc-700 dark:border-white/20 dark:bg-[#2B3135] dark:text-zinc-300">
                <span className="inline-flex h-2.5 w-2.5 items-center justify-center rounded-full bg-zinc-500 text-[8px] font-black text-white">
                  ×
                </span>
                {counts.voided}
              </span>
            )}
          </div>

          {/* Row 3: Inner Breakdown Card */}
          <div className="space-y-2 rounded-lg bg-[#F4F5F0] p-3 text-xs dark:bg-[#14171A]">
            <div className="flex items-center justify-between">
              <span className="font-bold text-zinc-500 dark:text-zinc-400">ODDS</span>
              <span className="font-mono font-black text-zinc-900 dark:text-white">
                {bet.totalOdds.toLocaleString(undefined, {
                  minimumFractionDigits: 2,
                  maximumFractionDigits: 2,
                })}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="font-bold text-zinc-500 dark:text-zinc-400">
                {t('STAKE', 'DAU/KIASI')}
              </span>
              <span className="font-mono font-black text-zinc-900 dark:text-white">
                <span className="mr-1 text-[10px] font-bold text-zinc-500">TSH</span>
                {bet.stake.toLocaleString()}
              </span>
            </div>

            {bet.status === 'pending' && (
              <>
                <div className="flex items-center justify-between">
                  <span className="font-bold text-zinc-500 dark:text-zinc-400">
                    {t('POTENTIAL WIN', 'USHINDI TARAJIWA')}
                  </span>
                  <span className="font-mono font-bold text-zinc-900 dark:text-white">
                    <span className="mr-1 text-[10px] font-bold text-zinc-500">TSH</span>
                    {basePotential.toLocaleString()}
                  </span>
                </div>
                {estWinBonus > 0 && (
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-zinc-500 dark:text-zinc-400">
                      {t('WIN BONUS', 'BONASI YA USHINDI')} (+{bonusPct}%)
                    </span>
                    <span className="font-mono font-bold text-[#497B00] dark:text-[#9CE800]">
                      <span className="mr-1 text-[10px] font-bold text-zinc-500">TSH</span>
                      {estWinBonus.toLocaleString()}
                    </span>
                  </div>
                )}
                {vatInfo.vatAmount > 0 && (
                  <div className="rounded bg-zinc-200/70 px-2.5 py-1.5 dark:bg-[#1E2326]">
                    <button
                      type="button"
                      onClick={() => setVatExpanded((v) => !v)}
                      className="flex w-full items-center justify-between text-left cursor-pointer"
                    >
                      <span className="inline-flex items-center gap-1 font-bold text-zinc-600 dark:text-zinc-300">
                        <ChevronDown
                          className={`h-3.5 w-3.5 transition-transform ${
                            vatExpanded ? 'rotate-180' : ''
                          }`}
                        />
                        <span>{t('VAT / Tax (12% of Win):', 'VAT / Kodi (12% ya Ushindi):')}</span>
                      </span>
                      <span className="font-mono font-bold text-zinc-900 dark:text-white">
                        <span className="mr-1 text-[10px] font-bold text-zinc-500">TSH</span>
                        {vatInfo.vatAmount.toLocaleString()}
                      </span>
                    </button>
                    {vatExpanded && (
                      <div className="mt-1 text-[10px] text-zinc-500 dark:text-zinc-400">
                        {t(
                          '12% VAT is deducted automatically from net winning amount.',
                          'VAT ya 12% hukatwa kiotomatiki kwenye faida ya ushindi.',
                        )}
                      </div>
                    )}
                  </div>
                )}
                <div className="flex items-center justify-between border-t border-zinc-200 pt-2 dark:border-white/10">
                  <span className="font-black text-zinc-900 dark:text-white">
                    {t('PAYOUT', 'MALIPO')}
                  </span>
                  <span className="font-mono text-sm font-black text-[#497B00] dark:text-[#9CE800]">
                    <span className="mr-1 text-[10px] font-bold text-zinc-500">TSH</span>
                    {bet.potentialPayout.toLocaleString()}
                  </span>
                </div>
              </>
            )}

            {bet.status !== 'pending' && (
              <div className="flex items-center justify-between border-t border-zinc-200 pt-2 dark:border-white/10">
                <span className="font-black text-zinc-900 dark:text-white">
                  {bet.status === 'cashed_out'
                    ? t('CASHED OUT', 'MALIPO YA CASHOUT')
                    : t('PAYOUT', 'MALIPO')}
                </span>
                <span
                  className={`font-mono text-sm font-black ${
                    bet.status === 'won'
                      ? 'text-[#497B00] dark:text-[#9CE800]'
                      : bet.status === 'cashed_out'
                        ? 'text-[#B88900] dark:text-[#F5C542]'
                        : 'text-zinc-900 dark:text-white'
                  }`}
                >
                  <span className="mr-1 text-[10px] font-bold text-zinc-500">TSH</span>
                  {(bet.status === 'won'
                    ? bet.payout
                    : bet.status === 'cashed_out'
                      ? bet.cashedOutAmount ?? bet.payout
                      : 0
                  ).toLocaleString()}
                </span>
              </div>
            )}
          </div>

          {counts.voided > 0 && (
            <div className="rounded-lg bg-[#9A5300] px-3.5 py-2.5 text-xs font-semibold text-white">
              {t(
                'Payout recalculated due to postponed or voided matches.',
                'Malipo yamehesabiwa upya kwa sababu ya mechi iliyoghairishwa au iliyofungwa.',
              )}
            </div>
          )}

          {/* Server-Controlled Cash Out Bar (Screenshots 3 & 4) */}
          {bet.status === 'pending' && (
            <div className="space-y-2.5 border-t border-zinc-200 pt-3 dark:border-white/10">
              {!isOfferOpen ? (
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <Banknote className="h-4 w-4 text-[#497B00] dark:text-[#9CE800]" />
                    <span className="text-xs font-bold text-zinc-900 dark:text-white">
                      {t('Cashout', 'Cashout')}
                    </span>
                  </div>
                  <button
                    type="button"
                    disabled={requestingBetId === bet.id}
                    onClick={() => void handleRequestCashout(bet)}
                    className="rounded-lg bg-zinc-200 px-5 py-2 text-xs font-black uppercase text-zinc-900 hover:bg-zinc-300 dark:bg-[#2F3539] dark:text-white dark:hover:bg-[#3A4146] disabled:opacity-50 cursor-pointer"
                  >
                    {requestingBetId === bet.id ? '...' : t('REQUEST', 'OMBA')}
                  </button>
                </div>
              ) : quote?.eligible ? (
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className="text-[10px] font-bold uppercase text-zinc-500 dark:text-zinc-400">
                      {t('CASHOUT OFFER', 'OFA YA MALIPO')}
                    </div>
                    <div className="font-mono text-base font-black text-zinc-900 dark:text-white">
                      <span className="mr-1 text-xs font-bold text-zinc-500">TSH</span>
                      {quote.fullOffer.toLocaleString()}
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        setConfirmTarget({
                          bet,
                          quote,
                          mode: 'full',
                          partialPct: 100,
                        })
                      }
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[#9CE800] px-4 py-2 text-xs font-black uppercase text-[#1B2023] hover:brightness-105 cursor-pointer"
                    >
                      <Banknote className="h-4 w-4" />
                      <span>{t('ACCEPT', 'KUBALI')}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setOfferRequested((prev) => ({ ...prev, [bet.id]: false }))
                      }
                      aria-label={t('Dismiss offer', 'Funga ofa')}
                      className="flex h-9 w-9 items-center justify-center rounded-lg bg-zinc-200 text-zinc-700 hover:bg-zinc-300 dark:bg-[#2F3539] dark:text-white cursor-pointer"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              ) : (
                <div className="flex items-center justify-between gap-2 text-xs">
                  <div>
                    <div className="font-bold text-zinc-700 dark:text-zinc-300">
                      {t('Cash Out Unavailable', 'Cashout Haipatikani')}
                    </div>
                    <div className="text-[11px] text-zinc-500 dark:text-zinc-400">
                      {quote?.reason || t('This bet does not currently qualify.', 'Beti hii haistahili kwa sasa.')}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setOfferRequested((prev) => ({ ...prev, [bet.id]: false }))}
                    className="rounded-lg bg-zinc-200 px-3 py-1.5 text-[11px] font-bold text-zinc-800 dark:bg-[#2F3539] dark:text-white cursor-pointer"
                  >
                    {t('Close', 'Funga')}
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Side-by-Side REUSE + SHARE Buttons (Screenshots 3 & 4) */}
          <div className="grid grid-cols-2 gap-2.5 pt-1">
            <button
              type="button"
              onClick={() => {
                if (onReuseSelections) {
                  onReuseSelections(bet.selections);
                }
              }}
              className="flex items-center justify-center gap-2 rounded-lg border border-zinc-300 bg-white py-2.5 text-xs font-black uppercase text-zinc-900 hover:bg-zinc-50 dark:border-white/20 dark:bg-[#1E2326] dark:text-white dark:hover:bg-[#282E32] cursor-pointer"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>{t('REUSE', 'TUMIA TENA')}</span>
              <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-zinc-200 px-1.5 font-mono text-[11px] font-black text-zinc-900 dark:bg-[#2F3539] dark:text-white">
                {bet.selections.length}
              </span>
            </button>

            <button
              type="button"
              onClick={() => onShareBet(bet, 'bet')}
              className="flex items-center justify-center gap-2 rounded-lg border border-zinc-300 bg-white py-2.5 text-xs font-black uppercase text-zinc-900 hover:bg-zinc-50 dark:border-white/20 dark:bg-[#1E2326] dark:text-white dark:hover:bg-[#282E32] cursor-pointer"
            >
              <Share2 className="h-3.5 w-3.5" />
              <span>{t('SHARE', 'SHIRIKI')}</span>
            </button>
          </div>

          {bet.status === 'won' && (
            <button
              type="button"
              onClick={() => onShareBet(bet, 'winning')}
              className="flex w-full items-center justify-center gap-2 rounded-lg bg-gradient-to-r from-[#9CE800] to-[#F5C542] py-2.5 text-xs font-black uppercase text-black hover:brightness-105 cursor-pointer"
            >
              <Trophy className="h-4 w-4" />
              <span>{t('Share Winning Ticket PNG', 'Shiriki Tiketi ya Ushindi')}</span>
            </button>
          )}
        </div>

        {/* Hairline-Divided Selections List */}
        <div className="rounded-xl border border-zinc-200 bg-white divide-y divide-zinc-200 shadow-sm dark:border-white/10 dark:bg-[#1E2326] dark:divide-white/10">
          {bet.selections.map((s, idx) => {
            const liveState =
              quote?.selectionStates?.[`${s.matchId}::${s.marketKey}::${s.selectionKey}`];
            const legStatus =
              liveState?.outcomeState && liveState.outcomeState !== 'pending'
                ? liveState.outcomeState
                : s.result || 'pending';
            const matchStatus =
              liveState?.matchStatus ??
              s.matchStatus ??
              (bet.status === 'pending' ? 'upcoming' : 'finished');
            const liveScore = liveState?.liveScore ?? s.liveScore;
            const clockLabel = liveState?.clockLabel ?? s.clockLabel;

            return (
              <div key={`${s.matchId}_${idx}`} className="flex items-start justify-between gap-3 px-4 py-3 text-xs">
                <div className="min-w-0 space-y-0.5">
                  <div className="flex items-center gap-1.5 text-[11px] text-zinc-500 dark:text-zinc-400">
                    {matchStatus === 'live' ? (
                      <span className="font-mono font-bold text-rose-500">
                        LIVE {clockLabel || ''}
                      </span>
                    ) : matchStatus === 'suspended' ? (
                      <span className="font-bold text-amber-500">
                        {t('Suspended', 'Imesimamishwa')}
                      </span>
                    ) : (
                      <span>{matchStatus === 'upcoming' ? t('Upcoming', 'Inakuja') : t('Full Time', 'Imemalizika')}</span>
                    )}
                  </div>
                  <div className="font-semibold text-zinc-900 dark:text-white underline-offset-2">
                    {s.matchLabel.replace(' vs ', ' - ')}
                  </div>
                  <div className="text-[11px] text-zinc-500 dark:text-zinc-400">{s.leagueName}</div>
                  <div className="text-[11px] font-bold text-zinc-900 dark:text-white pt-0.5">
                    {s.marketLabel} - {s.selectionLabel}
                  </div>
                </div>

                <div className="shrink-0 text-right space-y-1">
                  <div className="flex items-center justify-end gap-1.5 font-mono text-xs font-black text-zinc-900 dark:text-white">
                    <span
                      className={`inline-block h-2.5 w-2.5 rounded-full ${
                        legStatus === 'won'
                          ? 'bg-[#9CE800]'
                          : legStatus === 'lost'
                            ? 'bg-[#E53935]'
                            : legStatus === 'void'
                              ? 'bg-zinc-500'
                              : 'bg-zinc-400'
                      }`}
                    />
                    <span>{(liveState?.currentOdds ?? s.odds).toFixed(2)}</span>
                  </div>
                  {liveScore && (
                    <div className="font-mono text-xs font-bold text-zinc-700 dark:text-zinc-200">
                      {liveScore}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {/* Cash Out Confirmation Full-Screen View */}
        {confirmTarget && (
          <div
            className="fixed inset-0 z-[135] flex h-[100dvh] w-full flex-col bg-[#181B1E] text-white"
            role="dialog"
            aria-modal="true"
          >
            <div className="flex items-center justify-between border-b border-white/10 bg-[#14171A] px-4 py-4 sm:px-6 shrink-0">
              <div className="mx-auto flex w-full max-w-xl items-center justify-between">
                <div className="flex items-center gap-2 font-black text-base">
                  <Award className="h-5 w-5 text-[#F5C542]" />
                  <span>
                    {confirmTarget.mode === 'full'
                      ? t('Confirm Cash Out', 'Thibitisha Cashout')
                      : t('Confirm Partial Cash Out', 'Thibitisha Cashout Sehemu')}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setConfirmTarget(null)}
                  className="flex h-9 w-9 items-center justify-center rounded-full bg-white/10 text-zinc-200 hover:bg-white/20 cursor-pointer"
                  aria-label="Close cashout confirmation"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto px-4 py-6 sm:px-6">
              <div className="mx-auto w-full max-w-xl space-y-5 text-xs">
                <div className="rounded-xl border border-[#9CE800]/40 bg-[#9CE800]/10 p-6 text-center">
                  <div className="font-bold uppercase text-zinc-400">
                    {t('Instant Payout to Wallet', 'Malipo ya Papo Hapo')}
                  </div>
                  <div className="mt-2 font-mono text-3xl font-black text-[#9CE800]">
                    TSh{' '}
                    {(confirmTarget.mode === 'full'
                      ? confirmTarget.quote.fullOffer
                      : Math.max(
                          100,
                          Math.round(confirmTarget.quote.fullOffer * (confirmTarget.partialPct / 100)),
                        )
                    ).toLocaleString()}
                  </div>
                </div>

                <p className="text-sm text-zinc-300 leading-relaxed">
                  {confirmTarget.mode === 'full'
                    ? `Ticket #${confirmTarget.bet.id} will settle immediately.`
                    : `${confirmTarget.partialPct}% settles now while remaining stake stays active.`}
                </p>
              </div>
            </div>

            <div className="border-t border-white/10 bg-[#14171A] px-4 py-4 sm:px-6 shrink-0">
              <div className="mx-auto flex w-full max-w-xl gap-2.5">
                <button
                  type="button"
                  disabled={cashoutBusy}
                  onClick={() => setConfirmTarget(null)}
                  className="flex-1 rounded-xl border border-white/20 py-3.5 text-xs font-bold text-white hover:bg-white/5 cursor-pointer"
                >
                  {t('Cancel', 'Ghairi')}
                </button>
                <button
                  type="button"
                  disabled={cashoutBusy}
                  onClick={() => void handleConfirmCashout()}
                  className="flex flex-[2] items-center justify-center gap-1.5 rounded-xl bg-[#9CE800] py-3.5 text-sm font-black text-[#1B2023] hover:brightness-105 disabled:opacity-50 cursor-pointer"
                >
                  <CheckCircle2 className="h-4 w-4" />
                  {cashoutBusy ? t('Processing...', 'Inachakata...') : t('ACCEPT', 'KUBALI')}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  /* =========================================================================
   * MY BETS LIST VIEW (Screenshots 6 & 8)
   * ========================================================================= */
  return (
    <div className="mx-auto max-w-2xl px-3 py-3 sm:px-4 space-y-3.5">
      {/* Underline Tab Bar: Open (N) | Settled | All */}
      <div className="grid grid-cols-3 border-b border-zinc-200 bg-white rounded-t-xl dark:border-white/10 dark:bg-[#171A1D]">
        <button
          type="button"
          onClick={() => setTab('open')}
          className={`relative py-3 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
            tab === 'open'
              ? 'text-zinc-900 dark:text-white'
              : 'text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white'
          }`}
        >
          <span>{t('Open', 'Inayoendelea')}</span>
          {openBets.length > 0 && (
            <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-zinc-200 px-1.5 font-mono text-[10px] font-black text-zinc-900 dark:bg-[#2F3539] dark:text-white">
              {openBets.length}
            </span>
          )}
          {tab === 'open' && <span className="absolute inset-x-0 bottom-0 h-[2px] bg-zinc-900 dark:bg-white" />}
        </button>

        <button
          type="button"
          onClick={() => setTab('settled')}
          className={`relative py-3 text-xs font-bold cursor-pointer transition-colors ${
            tab === 'settled'
              ? 'text-zinc-900 dark:text-white'
              : 'text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white'
          }`}
        >
          <span>{t('Settled', 'Iliyosahihishwa')}</span>
          {tab === 'settled' && <span className="absolute inset-x-0 bottom-0 h-[2px] bg-zinc-900 dark:bg-white" />}
        </button>

        <button
          type="button"
          onClick={() => setTab('all')}
          className={`relative py-3 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
            tab === 'all'
              ? 'text-zinc-900 dark:text-white'
              : 'text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white'
          }`}
        >
          <span>{t('All', 'Zote')} ({bets.length})</span>
          {tab === 'all' && <span className="absolute inset-x-0 bottom-0 h-[2px] bg-zinc-900 dark:bg-white" />}
        </button>
      </div>

      {/* Hide Lost Betslips Toggle Card on Settled Tab (Screenshot 8) */}
      {tab === 'settled' && (
        <div className="flex items-center justify-between gap-3 rounded-xl border border-zinc-200 bg-white px-4 py-3 shadow-sm dark:border-white/10 dark:bg-[#1E2326]">
          <div className="flex items-start gap-3">
            <EyeOff className="h-4 w-4 mt-0.5 text-zinc-500 dark:text-zinc-400 shrink-0" />
            <div>
              <div className="text-xs font-bold text-zinc-900 dark:text-white">
                {t('Hide lost betslips', 'Ficha betslip zilizopoteza')}
              </div>
              <div className="text-[11px] text-zinc-500 dark:text-zinc-400">
                {t('Only winning bets will be shown', 'Beti zilizoshinda pekee ndizo zitakazoonyeshwa')}
              </div>
            </div>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={hideLost}
            onClick={() => setHideLost((v) => !v)}
            className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
              hideLost ? 'bg-[#9CE800]' : 'bg-zinc-300 dark:bg-[#2F3539]'
            }`}
          >
            <span
              className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform ${
                hideLost ? 'translate-x-[22px]' : 'translate-x-0.5'
              }`}
            />
          </button>
        </div>
      )}

      {/* Compact Ticket List */}
      {displayedBets.length === 0 ? (
        <div className="rounded-xl border border-zinc-200 bg-white p-10 text-center text-xs text-zinc-500 dark:border-white/10 dark:bg-[#1E2326] dark:text-zinc-400">
          {t('No betslips found in this section.', 'Hakuna beti zilizopatikana hapa bado.')}
        </div>
      ) : (
        <div className="space-y-3">
          {displayedBets.map((bet) => {
            const quote = quotes[bet.id];
            const counts = summarizeLegs(bet, quote);
            return (
              <div
                key={bet.id}
                role="button"
                tabIndex={0}
                onClick={() => setSelectedBetId(bet.id)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setSelectedBetId(bet.id);
                  }
                }}
                className="w-full rounded-xl border border-zinc-200 bg-white p-4 text-left shadow-sm transition hover:border-[#9CE800] dark:border-white/10 dark:bg-[#1E2326] dark:hover:border-[#9CE800]/60 cursor-pointer space-y-2.5"
              >
                {/* Row 1: Multibet [N] | Status */}
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-black text-zinc-900 dark:text-white">
                      {getTicketTypeLabel(bet, t)}
                    </span>
                    <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-zinc-200 px-1.5 font-mono text-[11px] font-black text-zinc-900 dark:bg-[#2F3539] dark:text-white">
                      {bet.selections.length}
                    </span>
                  </div>

                  {bet.status === 'won' && (
                    <span className="rounded bg-[#9CE800]/20 px-2.5 py-0.5 text-[11px] font-black text-[#497B00] dark:text-[#9CE800]">
                      {t('Won', 'Umeshinda')}
                    </span>
                  )}
                  {bet.status === 'lost' && (
                    <span className="rounded bg-[#E53935] px-2.5 py-0.5 text-[11px] font-black text-white">
                      {t('Lost', 'Umekosa')}
                    </span>
                  )}
                  {bet.status === 'cashed_out' && (
                    <span className="rounded bg-[#F5C542]/20 px-2.5 py-0.5 text-[11px] font-black text-[#B88900] dark:text-[#F5C542]">
                      {t('Cashed Out', 'Cashout')}
                    </span>
                  )}
                  {bet.status === 'pending' && quote?.eligible && (
                    <span className="inline-flex items-center gap-1 rounded bg-[#9CE800]/15 px-2 py-0.5 text-[10px] font-black text-[#497B00] dark:text-[#9CE800]">
                      <Banknote className="h-3 w-3" />
                      {t('Cashout', 'Cashout')}
                    </span>
                  )}
                </div>

                {/* Row 2: Timestamp | Bet ID */}
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-zinc-500 dark:text-zinc-400">
                  <span>{formatBetTimestamp(bet.createdAt)}</span>
                  <span className="font-mono font-bold text-zinc-700 dark:text-zinc-200">
                    {t('ID:', 'Kitambulisho:')} #{bet.id}
                  </span>
                </div>

                {/* Leg Dots Summary */}
                <div className="flex flex-wrap items-center gap-1.5">
                  {counts.won > 0 && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-zinc-100 px-2 py-0.5 font-mono text-[10px] font-bold dark:bg-[#14171A]">
                      <span className="h-2 w-2 rounded-full bg-[#9CE800]" />
                      {counts.won}
                    </span>
                  )}
                  {counts.lost > 0 && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-zinc-100 px-2 py-0.5 font-mono text-[10px] font-bold dark:bg-[#14171A]">
                      <span className="h-2 w-2 rounded-full bg-[#E53935]" />
                      {counts.lost}
                    </span>
                  )}
                  {counts.pending > 0 && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-zinc-100 px-2 py-0.5 font-mono text-[10px] font-bold dark:bg-[#14171A]">
                      <span className="h-2 w-2 rounded-full bg-zinc-400" />
                      {counts.pending}
                    </span>
                  )}
                </div>

                {/* Inner Metrics Inset */}
                <div className="space-y-1.5 rounded-lg bg-[#F4F5F0] px-3 py-2.5 text-xs dark:bg-[#14171A]">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-zinc-500 dark:text-zinc-400">ODDS</span>
                    <span className="font-mono font-black text-zinc-900 dark:text-white">
                      {bet.totalOdds.toLocaleString(undefined, {
                        minimumFractionDigits: 2,
                        maximumFractionDigits: 2,
                      })}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-zinc-500 dark:text-zinc-400">
                      {t('STAKE', 'DAU/KIASI')}
                    </span>
                    <span className="font-mono font-black text-zinc-900 dark:text-white">
                      <span className="mr-1 text-[10px] font-bold text-zinc-500">TSH</span>
                      {bet.stake.toLocaleString()}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-zinc-500 dark:text-zinc-400">
                      {bet.status === 'pending'
                        ? t('POTENTIAL WIN', 'USHINDI TARAJIWA')
                        : t('PAYOUT', 'MALIPO')}
                    </span>
                    <span
                      className={`font-mono font-black ${
                        bet.status === 'won' || bet.status === 'pending'
                          ? 'text-[#497B00] dark:text-[#9CE800]'
                          : 'text-zinc-700 dark:text-zinc-300'
                      }`}
                    >
                      <span className="mr-1 text-[10px] font-bold text-zinc-500">TSH</span>
                      {(bet.status === 'pending'
                        ? bet.potentialPayout
                        : bet.status === 'won'
                          ? bet.payout
                          : bet.status === 'cashed_out'
                            ? bet.cashedOutAmount ?? bet.payout
                            : 0
                      ).toLocaleString()}
                    </span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
