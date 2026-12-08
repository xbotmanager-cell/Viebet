import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Copy,
  Link2,
  RefreshCw,
  Share2,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { computeBetMetrics, getWinBonusPercent } from '../lib/codes';
import type { BetRecord, BetSelectionItem, PublicMatch } from '../types/viebet';

interface BetslipPanelProps {
  selections: BetSelectionItem[];
  matches?: PublicMatch[];
  onRemoveSelection: (matchId: string, marketKey: string, selectionKey: string) => void;
  onReplaceSelections: (items: BetSelectionItem[]) => void;
  onClearSlip: () => void;
  onOpenWallet: (tab?: 'deposit' | 'withdraw') => void;
  onShareBet?: (bet: BetRecord) => void;
  onOpenMyBets?: () => void;
  onViewPlacedBet?: (bet: BetRecord) => void;
  mobileOpen?: boolean;
  onCloseMobile?: () => void;
}

interface LegLiveMeta {
  matchStatus: 'upcoming' | 'live' | 'finished' | 'suspended';
  outcomeState?: 'won' | 'lost' | 'void';
  liveScore?: string;
  clockLabel?: string;
  latestOdds?: number;
}

function EmptyBetslipIllustration() {
  return (
    <svg
      viewBox="0 0 180 150"
      className="mx-auto h-36 w-44 select-none"
      aria-hidden="true"
    >
      <defs>
        <radialGradient id="vbSlipGlow" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#9CE800" stopOpacity="0.16" />
          <stop offset="100%" stopColor="#9CE800" stopOpacity="0" />
        </radialGradient>
      </defs>
      {/* Dotted concentric halo matching BetPawa empty betslip */}
      <circle cx="90" cy="75" r="66" fill="url(#vbSlipGlow)" />
      {Array.from({ length: 18 }, (_, ringIdx) => {
        const angle = (ringIdx * Math.PI * 2) / 18;
        return (
          <g key={ringIdx}>
            <circle
              cx={90 + Math.cos(angle) * 56}
              cy={75 + Math.sin(angle) * 56}
              r="1.4"
              fill="#64748B"
              opacity="0.35"
            />
            <circle
              cx={90 + Math.cos(angle + 0.16) * 44}
              cy={75 + Math.sin(angle + 0.16) * 44}
              r="1.2"
              fill="#9CE800"
              opacity="0.3"
            />
          </g>
        );
      })}
      {/* Back green ticket flap */}
      <rect x="46" y="42" width="16" height="62" rx="4" fill="#9CE800" />
      {/* Main betslip document */}
      <rect
        x="58"
        y="30"
        width="54"
        height="76"
        rx="5"
        fill="#F8FAFC"
        stroke="#0D1012"
        strokeWidth="2.5"
      />
      <rect x="66" y="40" width="38" height="7" rx="2" fill="#9CE800" />
      <rect x="66" y="54" width="30" height="4.5" rx="2" fill="#CBD5E1" />
      <rect x="66" y="64" width="24" height="4.5" rx="2" fill="#CBD5E1" />
      <rect x="66" y="74" width="32" height="4.5" rx="2" fill="#CBD5E1" />
      <rect x="66" y="84" width="20" height="4.5" rx="2" fill="#CBD5E1" />

      {/* Magnifying glass */}
      <g transform="translate(82, 50)">
        <line
          x1="40"
          y1="40"
          x2="60"
          y2="60"
          stroke="#1B2023"
          strokeWidth="10"
          strokeLinecap="round"
        />
        <line
          x1="40"
          y1="40"
          x2="60"
          y2="60"
          stroke="#9CE800"
          strokeWidth="6"
          strokeLinecap="round"
        />
        <circle
          cx="24"
          cy="24"
          r="24"
          fill="#9CE800"
          stroke="#1B2023"
          strokeWidth="2.5"
        />
        <circle cx="24" cy="24" r="17" fill="#E9F9C4" />
        {/* Floating ? badge */}
        <circle
          cx="24"
          cy="24"
          r="12"
          fill="#FFFFFF"
          stroke="#9CE800"
          strokeWidth="2.5"
        />
        <text
          x="24"
          y="29"
          textAnchor="middle"
          fill="#497B00"
          fontSize="16"
          fontWeight="900"
          fontFamily="sans-serif"
        >
          ?
        </text>
      </g>
    </svg>
  );
}

export function BetslipPanel({
  selections,
  matches = [],
  onRemoveSelection,
  onReplaceSelections,
  onClearSlip,
  onOpenWallet,
  onShareBet,
  onOpenMyBets,
  onViewPlacedBet,
  mobileOpen = false,
  onCloseMobile,
}: BetslipPanelProps) {
  const {
    firebaseUser,
    privateInfo,
    bets,
    effectiveLimits,
    isBettingPausedByBalance,
    balancePauseReason,
    signInWithGoogle,
    placeSportsBet,
    settlePendingBets,
  } = useAuth();
  const { t } = useLanguage();
  const [panelTab, setPanelTab] = useState<'slip' | 'history'>('slip');
  const [betType, setBetType] = useState<'single' | 'express' | 'system'>('express');
  const [stake, setStake] = useState('');
  const [bookingInput, setBookingInput] = useState('');
  const [bookingBusy, setBookingBusy] = useState(false);
  const [generatedCode, setGeneratedCode] = useState('');
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [busy, setBusy] = useState(false);
  const [settling, setSettling] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [howToBetOpen, setHowToBetOpen] = useState(false);
  const [lastPlacedBet, setLastPlacedBet] = useState<BetRecord | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [liveLegMap, setLiveLegMap] = useState<Record<string, LegLiveMeta>>({});
  const [acceptOddsChanges, setAcceptOddsChanges] = useState(false);
  const [taxDropdownOpen, setTaxDropdownOpen] = useState(false);

  useEffect(() => {
    if (selections.length === 0) {
      setLiveLegMap({});
      return;
    }

    const matchById = new Map(matches.map((m) => [m.matchId, m]));
    let cancelled = false;

    const refresh = async () => {
      try {
        const res = await fetch('/api/bets/settle', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            selections: selections.map((s) => ({
              matchId: s.matchId,
              marketKey: s.marketKey,
              selectionKey: s.selectionKey,
            })),
          }),
        });
        if (!res.ok || cancelled) return;
        const { outcomes } = (await res.json()) as {
          outcomes: Record<
            string,
            {
              finished: boolean;
              state?: 'won' | 'lost' | 'void';
              score?: string;
              matchStatus?: 'upcoming' | 'live' | 'finished' | 'suspended';
              liveScore?: string;
              clockLabel?: string;
              currentOdds?: number;
            }
          >;
        };

        const next: Record<string, LegLiveMeta> = {};
        for (const s of selections) {
          const k = `${s.matchId}::${s.marketKey}::${s.selectionKey}`;
          const out = outcomes[k];
          const liveMatch = matchById.get(s.matchId);
          let latestOdds: number | undefined = out?.currentOdds;
          if (!latestOdds && liveMatch?.quickMarkets) {
            const qList = [
              liveMatch.quickMarkets.main,
              liveMatch.quickMarkets.oneUp,
              liveMatch.quickMarkets.twoUp,
              liveMatch.quickMarkets.dc,
              liveMatch.quickMarkets.total,
              liveMatch.quickMarkets.total15,
              liveMatch.quickMarkets.btts,
            ];
            for (const qm of qList) {
              if (qm && qm.key === s.marketKey) {
                const found = qm.outcomes.find((o) => o.key === s.selectionKey);
                if (found) latestOdds = found.odds;
              }
            }
          }

          next[k] = {
            matchStatus: out?.finished
              ? 'finished'
              : out?.matchStatus ?? liveMatch?.status ?? 'upcoming',
            outcomeState: out?.state,
            liveScore: out?.liveScore ?? out?.score,
            clockLabel: out?.clockLabel ?? liveMatch?.clockLabel,
            latestOdds,
          };
        }
        if (!cancelled) setLiveLegMap(next);
      } catch {
        // non-fatal
      }
    };

    void refresh();
    const timer = window.setInterval(() => void refresh(), 12000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [selections, matches]);

  const effectiveType: 'single' | 'express' | 'system' =
    selections.length <= 1 ? 'single' : betType === 'system' && selections.length < 3 ? 'express' : betType;

  const numStake = Math.max(0, Math.round(Number(stake) || 0));
  const activeSelections = effectiveType === 'single' ? selections.slice(0, 1) : selections;

  const metrics = useMemo(
    () =>
      computeBetMetrics(
        effectiveType,
        numStake,
        activeSelections.map((s) => s.odds),
        effectiveLimits.maxWinAmount,
      ),
    [effectiveType, numStake, activeSelections, effectiveLimits.maxWinAmount],
  );

  const MAX_BET_LEGS = 60;
  const exceedsMaxLegs = selections.length > MAX_BET_LEGS;
  const exceedsMaxWin = Boolean(
    effectiveLimits.maxWinAmount > 0 &&
      metrics.uncappedPotentialPayout > effectiveLimits.maxWinAmount,
  );
  const nextBonusPct = getWinBonusPercent(Math.max(3, selections.length + 1));
  const availBalance =
    (privateInfo?.cashBalance ?? 0) +
    (privateInfo?.bonusBalance ?? 0) +
    (privateInfo?.giftBalance ?? 0);
  const pendingBetsCount = bets.filter((b) => b.status === 'pending').length;

  const oddsChanges = useMemo(() => {
    const changed: { sel: BetSelectionItem; newOdds: number }[] = [];
    for (const sel of selections) {
      const k = `${sel.matchId}::${sel.marketKey}::${sel.selectionKey}`;
      const meta = liveLegMap[k];
      if (meta?.latestOdds && Math.abs(meta.latestOdds - sel.odds) >= 0.02) {
        changed.push({ sel, newOdds: meta.latestOdds });
      }
    }
    return changed;
  }, [selections, liveLegMap]);

  const hasFinishedOrSuspendedLeg = useMemo(
    () =>
      activeSelections.some((s) => {
        const meta = liveLegMap[`${s.matchId}::${s.marketKey}::${s.selectionKey}`];
        return meta?.matchStatus === 'finished' || meta?.matchStatus === 'suspended';
      }),
    [activeSelections, liveLegMap],
  );

  const handleAcceptOddsChanges = () => {
    onReplaceSelections(
      selections.map((s) => {
        const k = `${s.matchId}::${s.marketKey}::${s.selectionKey}`;
        const meta = liveLegMap[k];
        return meta?.latestOdds ? { ...s, odds: meta.latestOdds } : s;
      }),
    );
    setAcceptOddsChanges(true);
    setMsg({ ok: true, text: t('Odds updated to latest live prices.', 'Odds zimesasishwa.') });
  };

  const handleLoadBookingCode = async (codeOverride?: string) => {
    const code = (codeOverride ?? bookingInput).trim().toUpperCase();
    if (!code) return;
    setMsg(null);
    setBookingBusy(true);
    try {
      const res = await fetch(`/api/booking-codes/${encodeURIComponent(code)}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || t('Booking code not found.', 'Namba ya kuhifadhi haikupatikana.'));
      onReplaceSelections(data.booking.selections);
      setAcceptOddsChanges(true);
      setBookingInput('');
      setGeneratedCode('');
      setLastPlacedBet(null);
      setMsg({
        ok: true,
        text: t(
          `Loaded code ${data.booking.code} (${data.booking.selections.length} selections) at current live odds.`,
          `Mkeka ${data.booking.code} umepakiwa (${data.booking.selections.length} mechi) kwa odds za sasa.`,
        ),
      });
    } catch (err) {
      setMsg({ ok: false, text: err instanceof Error ? err.message : 'Failed to load code.' });
    } finally {
      setBookingBusy(false);
    }
  };

  const handleCreateBookingCode = async () => {
    if (selections.length === 0) return;
    setBookingBusy(true);
    setMsg(null);
    try {
      const res = await fetch('/api/booking-codes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ selections }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not generate code.');
      setGeneratedCode(data.booking.code);
    } catch (err) {
      setMsg({ ok: false, text: err instanceof Error ? err.message : 'Code error.' });
    } finally {
      setBookingBusy(false);
    }
  };

  const handleCopyCode = async () => {
    if (!generatedCode) return;
    await navigator.clipboard.writeText(generatedCode);
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 1800);
  };

  const handleCopyShareLink = async () => {
    if (!generatedCode || typeof window === 'undefined') return;
    const url = `${window.location.origin}/?code=${encodeURIComponent(generatedCode)}`;
    await navigator.clipboard.writeText(url);
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 1800);
  };

  const handleRemoveUnavailable = () => {
    const valid = selections.filter((s) => {
      const meta = liveLegMap[`${s.matchId}::${s.marketKey}::${s.selectionKey}`];
      return meta?.matchStatus !== 'finished' && meta?.matchStatus !== 'suspended';
    });
    onReplaceSelections(valid);
    setMsg(null);
  };

  const handleOpenConfirm = async () => {
    setMsg(null);
    if (!firebaseUser) {
      try {
        await signInWithGoogle();
      } catch (err) {
        setMsg({
          ok: false,
          text:
            err instanceof Error && err.message
              ? err.message
              : t(
                  'Google sign-in popup was closed or blocked. Please allow popups and try again.',
                  'Dirisha la kuingia na Google lilifungwa au kuzuiwa. Tafadhali ruhusu popup na ujaribu tena.',
                ),
        });
      }
      return;
    }
    if (!privateInfo) {
      setMsg({
        ok: false,
        text: t(
          'Complete your account registration form first before placing a bet.',
          'Kamilisha usajili wa akaunti yako kwanza kabla ya kuweka beti.',
        ),
      });
      return;
    }
    if (exceedsMaxLegs) {
      setMsg({
        ok: false,
        text: t(
          `Maximum ${MAX_BET_LEGS} legs allowed per bet (${selections.length} selected). Please reduce teams/selections.`,
          `Kiwango cha juu ni mechi ${MAX_BET_LEGS} kwa mkeka mmoja (umechagua ${selections.length}). Tafadhali punguza timu.`,
        ),
      });
      return;
    }
    if (numStake < 100) {
      setMsg({ ok: false, text: t('Minimum stake is TSH 100.', 'Dau la chini ni TSH 100.') });
      return;
    }
    if (numStake > effectiveLimits.maxBetAmount) {
      setMsg({
        ok: false,
        text: t(
          `Maximum stake is TSH ${effectiveLimits.maxBetAmount.toLocaleString()}. Please reduce your stake amount.`,
          `Dau la juu ni TSH ${effectiveLimits.maxBetAmount.toLocaleString()}. Tafadhali punguza kiasi cha dau.`,
        ),
      });
      return;
    }
    if (exceedsMaxWin) {
      setMsg({
        ok: false,
        text: t(
          `Potential payout (TSH ${metrics.uncappedPotentialPayout.toLocaleString()}) exceeds Max Win limit of TSH ${effectiveLimits.maxWinAmount.toLocaleString()}. Please reduce teams or lower your stake.`,
          `Malipo tarajiwa (TSH ${metrics.uncappedPotentialPayout.toLocaleString()}) yanazidi kikomo cha Ushindi (TSH ${effectiveLimits.maxWinAmount.toLocaleString()}). Tafadhali punguza timu au kiasi cha dau.`,
        ),
      });
      return;
    }
    if (availBalance < numStake) {
      setMsg({
        ok: false,
        text: t(
          `Insufficient wallet balance (TSH ${availBalance.toLocaleString()} available). Deposit via Malipo PayWay to bet.`,
          `Salio halitoshi (una TSH ${availBalance.toLocaleString()}). Weka pesa kupitia Malipo PayWay.`,
        ),
      });
      return;
    }
    if (hasFinishedOrSuspendedLeg) {
      setMsg({
        ok: false,
        text: t(
          'Remove finished or suspended matches/markets before placing bet.',
          'Ondoa mechi au masoko yaliyokwisha au kusimamishwa kabla ya kuweka beti.',
        ),
      });
      return;
    }
    if (oddsChanges.length > 0 && acceptOddsChanges) {
      onReplaceSelections(
        selections.map((s) => {
          const k = `${s.matchId}::${s.marketKey}::${s.selectionKey}`;
          const meta = liveLegMap[k];
          return meta?.latestOdds ? { ...s, odds: meta.latestOdds } : s;
        }),
      );
    }
    setConfirmOpen(true);
  };

  const handleConfirmPlaceBet = async () => {
    setBusy(true);
    setMsg(null);
    try {
      const placed = await placeSportsBet({
        betType: effectiveType,
        stake: numStake,
        selections: activeSelections,
      });
      setConfirmOpen(false);
      setLastPlacedBet(placed);
      setGeneratedCode('');
      onClearSlip();
      setMsg({ ok: true, text: `Bet confirmed! Ref ${placed.id}` });
    } catch (err) {
      setConfirmOpen(false);
      setMsg({ ok: false, text: err instanceof Error ? err.message : 'Bet placement failed.' });
    } finally {
      setBusy(false);
    }
  };

  const handleManualSettle = async () => {
    setSettling(true);
    try {
      await settlePendingBets();
    } finally {
      setSettling(false);
    }
  };

  const renderStatusPill = (meta?: LegLiveMeta) => {
    if (!meta || meta.matchStatus === 'upcoming') {
      return (
        <span className="rounded bg-zinc-200 px-1.5 py-0.5 text-[10px] font-bold uppercase text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300">
          {t('Upcoming', 'Zijazo')}
        </span>
      );
    }
    if (meta.matchStatus === 'live') {
      return (
        <span className="inline-flex items-center gap-1 rounded bg-rose-500/15 px-1.5 py-0.5 text-[10px] font-black uppercase text-rose-500">
          <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-rose-500" />
          LIVE {meta.clockLabel || ''} {meta.liveScore ? `· ${meta.liveScore}` : ''}
        </span>
      );
    }
    if (meta.matchStatus === 'suspended') {
      return (
        <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-black uppercase text-amber-600 dark:text-amber-400">
          Suspended
        </span>
      );
    }
    const label =
      meta.outcomeState === 'won'
        ? 'Won'
        : meta.outcomeState === 'lost'
          ? 'Lost'
          : meta.outcomeState === 'void'
            ? 'Void'
            : 'FT';
    const cls =
      meta.outcomeState === 'won'
        ? 'bg-[#9CE800]/20 text-[#497B00] dark:text-[#9CE800]'
        : meta.outcomeState === 'lost'
          ? 'bg-rose-500/15 text-rose-500'
          : 'bg-zinc-200 text-zinc-700 dark:bg-zinc-700 dark:text-zinc-200';
    return (
      <span className={`rounded px-1.5 py-0.5 text-[10px] font-black uppercase ${cls}`}>
        {label} {meta.liveScore ? `(${meta.liveScore})` : ''}
      </span>
    );
  };

  const content = (
    <div className="flex flex-col min-h-full w-full bg-[#181B1E] text-white">
      {/* BetPawa Top Toggle Bar: [Mkeka N | Beti zangu M] + Balance + Close */}
      <div className="flex items-center justify-between gap-2 border-b border-white/10 bg-[#14171A] px-3.5 py-3 sticky top-0 z-10">
        <div className="inline-flex items-center rounded-full bg-[#202428] p-1 border border-white/5">
          <button
            type="button"
            onClick={() => setPanelTab('slip')}
            className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-black transition-colors cursor-pointer ${
              panelTab === 'slip'
                ? 'bg-[#2E343A] text-white shadow-xs'
                : 'text-zinc-400 hover:text-white'
            }`}
          >
            <span>{t('Betslip', 'Mkeka')}</span>
            {selections.length > 0 && (
              <span className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-[#9CE800] px-1 font-mono text-[10px] font-black text-black">
                {selections.length}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setPanelTab('history')}
            className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-black transition-colors cursor-pointer ${
              panelTab === 'history'
                ? 'bg-[#2E343A] text-white shadow-xs'
                : 'text-zinc-400 hover:text-white'
            }`}
          >
            <span>{t('My Bets', 'Beti zangu')}</span>
            {(pendingBetsCount > 0 || bets.length > 0) && (
              <span className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-[#2E343A] px-1.5 font-mono text-[10px] font-black text-white">
                {pendingBetsCount > 0 ? pendingBetsCount : bets.length}
              </span>
            )}
          </button>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          {privateInfo ? (
            <button
              type="button"
              onClick={() => onOpenWallet('deposit')}
              className="font-mono text-xs font-black text-white hover:text-[#9CE800] cursor-pointer"
            >
              TSH {availBalance.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void signInWithGoogle()}
              className="text-xs font-bold text-[#9CE800] hover:underline cursor-pointer"
            >
              {t('Login', 'Ingia')}
            </button>
          )}
          {onCloseMobile && (
            <button
              type="button"
              onClick={onCloseMobile}
              aria-label="Close betslip"
              className="flex h-7 w-7 items-center justify-center rounded-full text-zinc-300 hover:bg-white/10 hover:text-white cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>

      {panelTab === 'slip' ? (
        lastPlacedBet && selections.length === 0 ? (
          <div className="flex flex-col items-center px-4 py-8 text-center">
            <motion.div
              initial={{ scale: 0.75, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              transition={{ type: 'spring', stiffness: 320, damping: 20 }}
              className="relative mb-4 flex h-16 w-16 items-center justify-center"
            >
              <span className="absolute -top-1 left-2 h-2 w-2 rounded-full bg-rose-400" />
              <span className="absolute top-1 -right-1 h-2 w-2 rounded-full bg-amber-400" />
              <span className="absolute -bottom-1 left-1 h-2 w-2 rounded-full bg-sky-400" />
              <span className="absolute bottom-0 right-1 h-1.5 w-1.5 rounded-full bg-[#9CE800]" />
              <div className="flex h-12 w-12 items-center justify-center rounded-full bg-[#9CE800] text-white shadow-lg shadow-[#9CE800]/30">
                <Check className="h-6 w-6 stroke-[3]" />
              </div>
            </motion.div>

            <h3 className="text-lg font-black text-white">
              {t('Bet Placed!', 'Beti imewekwa!')}
            </h3>

            <p className="mt-1.5 text-xs text-zinc-400">
              {t('Want to check your selections?', 'Unataka kukagua machaguo yako?')}{' '}
              <button
                type="button"
                onClick={() => {
                  if (onViewPlacedBet) {
                    onViewPlacedBet(lastPlacedBet);
                  } else if (onOpenMyBets) {
                    onOpenMyBets();
                  }
                  onCloseMobile?.();
                }}
                className="font-bold text-white underline underline-offset-2 hover:text-[#9CE800] cursor-pointer"
              >
                {t('View Betslip', 'Tazama Betslip')}
              </button>
            </p>

            <div className="mt-6 w-full space-y-2.5">
              <button
                type="button"
                onClick={() => {
                  setLastPlacedBet(null);
                  setMsg(null);
                  onCloseMobile?.();
                }}
                className="w-full rounded-lg bg-[#9CE800] py-3 text-xs font-black uppercase tracking-wide text-[#1B2023] hover:brightness-105 cursor-pointer"
              >
                {t('PLACE NEW BET', 'WEKA BETI MPYA')}
              </button>

              <button
                type="button"
                onClick={async () => {
                  try {
                    const res = await fetch('/api/betslip/refresh-odds', {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify({ selections: lastPlacedBet.selections }),
                    });
                    if (res.ok) {
                      const data = (await res.json()) as { selections?: BetSelectionItem[] };
                      if (Array.isArray(data.selections) && data.selections.length > 0) {
                        onReplaceSelections(data.selections);
                        setAcceptOddsChanges(true);
                        setLastPlacedBet(null);
                        setMsg(null);
                        return;
                      }
                    }
                  } catch {
                    // fallback
                  }
                  onReplaceSelections(lastPlacedBet.selections);
                  setLastPlacedBet(null);
                  setMsg(null);
                }}
                className="w-full rounded-lg bg-[#2B3135] py-3 text-xs font-black uppercase tracking-wide text-white hover:bg-[#353C41] cursor-pointer"
              >
                {t('REUSE SELECTIONS', 'TUMIA TENA CHAGUO')}
              </button>

              {onShareBet && (
                <button
                  type="button"
                  onClick={() => onShareBet(lastPlacedBet)}
                  className="w-full rounded-lg border border-white/30 bg-transparent py-3 text-xs font-black uppercase tracking-wide text-white hover:bg-white/5 cursor-pointer"
                >
                  {t('SHARE YOUR BETSLIP', 'SHARE BETSLIP YAKO')}
                </button>
              )}
            </div>
          </div>
        ) : (
          <div className="space-y-4 p-3.5">
            {/* BetPawa-Style Booking Code Box */}
            <div className="space-y-2.5 rounded-2xl border border-white/5 bg-[#202428] p-3.5">
              <label
                htmlFor="vb-booking-code-input"
                className="block text-xs font-bold text-white"
              >
                {t('Booking code', 'Namba ya kuhifadhi')}
              </label>
              <input
                id="vb-booking-code-input"
                type="text"
                value={bookingInput}
                onChange={(e) => setBookingInput(e.target.value.toUpperCase())}
                placeholder={t('Enter booking code', 'Weka nambari ya kuhifadhi')}
                className="w-full rounded-xl border border-white/10 bg-[#14171A] px-3.5 py-3 font-mono text-xs uppercase text-white placeholder:normal-case placeholder:text-zinc-500 focus:border-[#9CE800] focus:outline-none"
              />
              <button
                type="button"
                disabled={bookingBusy || !bookingInput.trim()}
                onClick={() => void handleLoadBookingCode()}
                className="w-full rounded-xl bg-[#9CE800] py-3 text-xs font-black uppercase tracking-wider text-[#1B2023] transition hover:brightness-105 disabled:opacity-55 cursor-pointer"
              >
                {bookingBusy
                  ? t('LOADING...', 'INAPAKUA...')
                  : t('LOAD BETSLIP', 'PAKUA BETSLIP')}
              </button>
            </div>

            {selections.length === 0 ? (
              <div className="flex flex-col items-center px-1 pb-4 pt-2 text-center">
                <EmptyBetslipIllustration />

                <h3 className="mt-2 text-base font-black text-white">
                  {t('Betslip is empty', 'Tiketi ya beti ni tupu')}
                </h3>

                {msg && (
                  <div
                    className={`mt-3 w-full rounded-lg border px-3 py-2 text-xs font-bold ${
                      msg.ok
                        ? 'border-[#9CE800] bg-[#9CE800]/15 text-[#9CE800]'
                        : 'border-rose-500/40 bg-rose-950/50 text-rose-300'
                    }`}
                  >
                    {msg.text}
                  </div>
                )}

                <div className="mt-5 w-full space-y-2.5">
                  <button
                    type="button"
                    onClick={() => setHowToBetOpen((v) => !v)}
                    className="w-full rounded-xl bg-[#282D32] py-3.5 text-xs font-black uppercase tracking-wide text-white hover:bg-[#32383E] cursor-pointer"
                  >
                    {t('LEARN HOW TO BET', 'JIFUNZE NAMNA YA KUBETI')}
                  </button>

                  {howToBetOpen && (
                    <div className="rounded-xl border border-white/10 bg-[#1E2326] p-3 text-left text-xs space-y-1.5">
                      <div className="font-black text-white">
                        {t('How to place a bet on VieBet:', 'Jinsi ya kubeti kwenye VieBet:')}
                      </div>
                      <p className="text-zinc-300">
                        {t(
                          '1. Tap any match odds (1, X, 2, Over/Under, or 1UP/2UP) to add selections.',
                          '1. Gusa odds za mechi yoyote (1, X, 2, Juu/Chini, au 1UP/2UP) kuongeza kwenye mkeka.',
                        )}
                      </p>
                      <p className="text-zinc-300">
                        {t(
                          '2. Enter your stake (min TSh 100) and review your Win Bonus + 12% VAT net payout.',
                          '2. Weka dau lako (kuanzia TSh 100) na kagua Bonasi ya Ushindi + VAT 12%.',
                        )}
                      </p>
                      <p className="text-zinc-300">
                        {t(
                          '3. Confirm your bet, track Cash Out in My Bets, or share your booking code.',
                          '3. Thibitisha beti, fuatilia Cashout kwenye Beti zangu, au shiriki namba ya kuhifadhi.',
                        )}
                      </p>
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={() => onCloseMobile?.()}
                    className="w-full rounded-xl border border-white/20 bg-transparent py-3.5 text-xs font-black uppercase tracking-wide text-white hover:bg-white/5 cursor-pointer"
                  >
                    {t('DISCOVER MORE SPORTS', 'GUNDUA MICHEZO ZAIDI')}
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-3.5">
                {/* Bet Type Switcher for 2+ Selections */}
                {selections.length >= 2 && (
                  <div className="grid grid-cols-3 gap-1 rounded-xl bg-[#202428] p-1 border border-white/5 text-[11px] font-black">
                    <button
                      type="button"
                      onClick={() => setBetType('single')}
                      className={`rounded-lg py-1.5 transition cursor-pointer ${
                        effectiveType === 'single'
                          ? 'bg-[#9CE800] text-[#1B2023]'
                          : 'text-zinc-400 hover:text-white'
                      }`}
                    >
                      {t('Single (1st)', 'Moja')}
                    </button>
                    <button
                      type="button"
                      onClick={() => setBetType('express')}
                      className={`rounded-lg py-1.5 transition cursor-pointer ${
                        effectiveType === 'express'
                          ? 'bg-[#9CE800] text-[#1B2023]'
                          : 'text-zinc-400 hover:text-white'
                      }`}
                    >
                      {t('Multiple', 'Mkeka')}
                    </button>
                    <button
                      type="button"
                      disabled={selections.length < 3}
                      onClick={() => setBetType('system')}
                      className={`rounded-lg py-1.5 transition ${
                        selections.length < 3
                          ? 'text-zinc-600 cursor-not-allowed'
                          : effectiveType === 'system'
                            ? 'bg-[#9CE800] text-[#1B2023] cursor-pointer'
                            : 'text-zinc-400 hover:text-white cursor-pointer'
                      }`}
                    >
                      {t('System', 'Mfumo')}
                    </button>
                  </div>
                )}

                {/* 1. Teal Win Bonus Banner matching BetPawa */}
                <div className="rounded-xl bg-[#087F8C] p-3 text-xs text-white leading-relaxed">
                  <span>
                    {selections.length >= 3
                      ? t(
                          `Win Bonus active (+${metrics.winBonusPct}%)! Add more matches to boost up to 1250%.`,
                          `Bonasi ya Ushindi (${metrics.winBonusPct}%) ipo hewani! Ongeza mechi zaidi kuongeza bonasi.`,
                        )
                      : t(
                          `Add ${Math.max(1, 3 - selections.length)} more selection(s) to unlock a +${nextBonusPct}% Win Bonus!`,
                          `Ongeza mechi ${Math.max(1, 3 - selections.length)} zaidi kupata Bonasi ya Ushindi ya +${nextBonusPct}%!`,
                        )}{' '}
                  </span>
                </div>

                {/* 2. Subheader row: [Share/Booking code] (left) + [Clear Betslip] (right) */}
                <div className="flex items-center justify-between px-1 text-xs font-bold text-white">
                  <button
                    type="button"
                    onClick={() => void handleCreateBookingCode()}
                    className="inline-flex items-center gap-1.5 hover:text-[#9CE800] cursor-pointer"
                  >
                    <Share2 className="h-3.5 w-3.5 rotate-[-45deg]" />
                    <span>{t('Booking code', 'Namba ya kuhifadhi')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onClearSlip();
                      setGeneratedCode('');
                    }}
                    className="hover:text-rose-400 underline underline-offset-2 cursor-pointer"
                  >
                    {t('Clear Betslip', 'Futa Mkeka')}
                  </button>
                </div>

                {/* Generated booking code bar if active */}
                {generatedCode && (
                  <div className="flex items-center justify-between gap-2 rounded-xl border border-[#9CE800] bg-[#9CE800]/15 p-2.5 text-xs text-white">
                    <span>
                      {t('Code:', 'Namba:')}{' '}
                      <strong className="font-mono text-[#9CE800]">{generatedCode}</strong>
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => void handleCopyCode()}
                        className="inline-flex items-center gap-1 rounded-lg bg-[#2B3135] px-2.5 py-1 text-xs font-bold text-[#9CE800] cursor-pointer"
                      >
                        {copiedCode ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                        <span>{copiedCode ? t('Copied', 'Imenakiliwa') : t('Copy', 'Nakili')}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleCopyShareLink()}
                        className="inline-flex items-center gap-1 rounded-lg bg-[#9CE800] px-2.5 py-1 text-xs font-black text-[#1B2023] cursor-pointer"
                      >
                        {copiedLink ? <Check className="h-3 w-3" /> : <Link2 className="h-3 w-3" />}
                        <span>{copiedLink ? t('Link Copied', 'Kiungo!') : t('Link', 'Kiungo')}</span>
                      </button>
                    </div>
                  </div>
                )}

                {/* 3. Selections list: Dark cards with square X button on left, match info, and odds on right */}
                <div className="space-y-2">
                  <AnimatePresence initial={false}>
                    {selections.map((sel) => {
                      const meta =
                        liveLegMap[`${sel.matchId}::${sel.marketKey}::${sel.selectionKey}`];
                      const isUnavailable =
                        meta?.matchStatus === 'suspended' || meta?.matchStatus === 'finished';

                      return (
                        <motion.div
                          key={`${sel.matchId}_${sel.marketKey}_${sel.selectionKey}`}
                          initial={{ opacity: 0, y: 6 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0, scale: 0.96 }}
                          transition={{ duration: 0.16 }}
                          className={`flex items-center gap-2.5 rounded-xl border p-2.5 ${
                            isUnavailable
                              ? 'border-rose-500/30 bg-[#251D1E]'
                              : 'border-white/5 bg-[#202428]'
                          }`}
                        >
                          {/* Square Remove Button on left */}
                          <button
                            type="button"
                            onClick={() =>
                              onRemoveSelection(sel.matchId, sel.marketKey, sel.selectionKey)
                            }
                            className={`h-9 w-9 shrink-0 rounded-lg flex items-center justify-center transition-colors cursor-pointer ${
                              isUnavailable
                                ? 'bg-[#7A281E] text-white hover:bg-[#8F3025]'
                                : 'bg-[#2A2F34] text-zinc-300 hover:text-white hover:bg-[#353B42]'
                            }`}
                            aria-label="Remove selection"
                          >
                            <X className="h-4 w-4" />
                          </button>

                          {/* Center Match & Market info */}
                          <div className="min-w-0 flex-1 space-y-0.5">
                            <div className="truncate text-xs font-bold text-white flex items-center gap-1.5">
                              <span className="text-zinc-400 text-[11px]">⚽</span>
                              <span className="truncate">{sel.matchLabel}</span>
                            </div>
                            <div className="truncate text-[11px] text-zinc-400">
                              {sel.marketLabel} | Vipindi vyote -{' '}
                              <strong className="text-white">{sel.selectionLabel}</strong>
                            </div>
                          </div>

                          {/* Right side: Odds or Haipatikani badge */}
                          <div className="shrink-0 text-right">
                            {isUnavailable ? (
                              <span className="rounded bg-[#BD3219] px-2 py-0.5 text-[10px] font-bold text-white">
                                Haipatikani
                              </span>
                            ) : (
                              <span className="font-mono text-sm font-black text-white">
                                {sel.odds.toFixed(2)}
                              </span>
                            )}
                          </div>
                        </motion.div>
                      );
                    })}
                  </AnimatePresence>
                </div>

                {/* 4. Accept odds changes toggle switch */}
                <div className="flex items-center gap-2.5 pt-1 text-xs text-zinc-300">
                  <label className="relative inline-flex items-center cursor-pointer">
                    <input
                      type="checkbox"
                      checked={acceptOddsChanges}
                      onChange={(e) => setAcceptOddsChanges(e.target.checked)}
                      className="sr-only peer"
                    />
                    <div className="w-9 h-5 bg-zinc-600 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-[#9CE800]" />
                  </label>
                  <span>
                    {t('Accept odds changes.', 'Kubali mabadiliko ya odds.')}{' '}
                    <button
                      type="button"
                      onClick={() => setHowToBetOpen(true)}
                      className="underline hover:text-white cursor-pointer"
                    >
                      {t('Learn More', 'Jifunze Zaidi')}
                    </button>
                  </span>
                </div>

                {/* 5. Stake input field with quick stake chips & minimum stake subtitle */}
                <div className="space-y-2">
                  <div className="flex overflow-hidden rounded-xl border border-white/10 bg-[#121517] focus-within:border-[#9CE800]">
                    <div className="flex items-center justify-center border-r border-white/10 bg-[#1A1F24] px-3 font-mono text-xs font-black text-zinc-300">
                      TSH
                    </div>
                    <input
                      type="number"
                      min={100}
                      step={100}
                      placeholder="100"
                      value={stake}
                      onChange={(e) => setStake(e.target.value)}
                      className="w-full bg-transparent px-3 py-2.5 font-mono text-base font-bold text-white placeholder:text-zinc-500 focus:outline-none"
                    />
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-zinc-400">
                    <span>
                      {t(
                        `Min: TSH 100 · Max: TSH ${effectiveLimits.maxBetAmount.toLocaleString()}`,
                        `Chini: TSH 100 · Juu: TSH ${effectiveLimits.maxBetAmount.toLocaleString()}`,
                      )}
                    </span>
                    {privateInfo && availBalance < numStake && (
                      <button
                        type="button"
                        onClick={() => onOpenWallet('deposit')}
                        className="font-bold text-[#9CE800] hover:underline cursor-pointer"
                      >
                        {t('Deposit funds', 'Weka pesa')}
                      </button>
                    )}
                  </div>
                </div>

                {/* 6. Summary breakdown table matching BetPawa */}
                <div className="space-y-2 border-t border-white/10 pt-3 text-xs text-zinc-300">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold">{t('Odds:', 'Odds:')}</span>
                    <div className="flex items-center gap-1.5 font-mono">
                      {oddsChanges.length > 0 && (
                        <span className="text-zinc-500 line-through">
                          {selections.reduce((acc, s) => acc * s.odds, 1).toFixed(2)}
                        </span>
                      )}
                      {oddsChanges.length > 0 && <span className="text-rose-400">↘</span>}
                      <span className="font-bold text-white">{metrics.totalOdds.toFixed(2)}</span>
                    </div>
                  </div>

                  <div className="flex items-center justify-between">
                    <span className="font-semibold">{t('Expected Win:', 'Ushindi Tarajiwa:')}</span>
                    <span className="font-mono font-bold text-white">
                      TSH{' '}
                      {Math.max(
                        0,
                        Math.round(numStake * metrics.totalOdds - numStake),
                      ).toLocaleString()}
                    </span>
                  </div>

                  {metrics.winBonusPct > 0 && (
                    <div className="flex items-center justify-between">
                      <span className="font-semibold">
                        {t(
                          `Win Bonus of ${metrics.winBonusPct}%:`,
                          `Bonasi ya Ushindi ya ${metrics.winBonusPct}%:`,
                        )}
                      </span>
                      <span className="font-mono font-bold text-[#9CE800]">
                        TSH {metrics.winBonusAmount.toLocaleString()}
                      </span>
                    </div>
                  )}

                  <div className="flex items-center justify-between">
                    <button
                      type="button"
                      onClick={() => setTaxDropdownOpen((v) => !v)}
                      className="inline-flex items-center gap-1 font-semibold hover:text-white cursor-pointer"
                    >
                      <span>{taxDropdownOpen ? '˄' : '˅'}</span>
                      <span>{t('Withholding Tax 12%:', 'Kodi ya Zuio 12%:')}</span>
                    </button>
                    <span className="font-mono font-bold text-zinc-400">
                      TSH {metrics.vatAmount.toLocaleString()}
                    </span>
                  </div>

                  {taxDropdownOpen && (
                    <div className="rounded-lg bg-[#202428] p-2 text-[10px] text-zinc-400 leading-normal">
                      {t(
                        'Withholding tax of 12% is deducted from net winnings according to Tanzania gaming regulations.',
                        'Kodi ya zuio ya 12% inakatwa kwenye ushindi kulingana na sheria za Michezo ya Kubahatisha Tanzania.',
                      )}
                    </div>
                  )}

                  <div className="flex items-center justify-between pt-1">
                    <span className="text-sm font-black text-white">{t('Payout:', 'Malipo:')}</span>
                    <span
                      className={`font-mono text-base font-black ${
                        exceedsMaxWin ? 'text-rose-400' : 'text-white'
                      }`}
                    >
                      TSH {metrics.uncappedPotentialPayout.toLocaleString()}
                    </span>
                  </div>
                  {exceedsMaxWin && (
                    <div className="rounded-xl border border-rose-500/40 bg-rose-950/60 px-3 py-2 text-[11px] font-bold text-rose-200 leading-snug">
                      {t(
                        `Exceeds Max Win limit (TSH ${effectiveLimits.maxWinAmount.toLocaleString()}). Reduce teams or lower your stake to place this bet.`,
                        `Inazidi kikomo cha Ushindi (TSH ${effectiveLimits.maxWinAmount.toLocaleString()}). Punguza timu au dau ili kuweka beti.`,
                      )}
                    </div>
                  )}
                  {exceedsMaxLegs && (
                    <div className="rounded-xl border border-rose-500/40 bg-rose-950/60 px-3 py-2 text-[11px] font-bold text-rose-200 leading-snug">
                      {t(
                        `Maximum ${MAX_BET_LEGS} legs allowed per bet (${selections.length} selected). Reduce teams by ${selections.length - MAX_BET_LEGS}.`,
                        `Mwisho ni mechi ${MAX_BET_LEGS} kwa mkeka mmoja (umechagua ${selections.length}). Punguza mechi ${selections.length - MAX_BET_LEGS}.`,
                      )}
                    </div>
                  )}
                </div>

                {msg && (
                  <div
                    className={`rounded-xl border px-3 py-2.5 text-xs font-bold space-y-2 ${
                      msg.ok
                        ? 'border-[#9CE800] bg-[#9CE800]/15 text-[#9CE800]'
                        : 'border-rose-500/40 bg-rose-950/50 text-rose-200'
                    }`}
                  >
                    <div>{msg.text}</div>
                    {!msg.ok && privateInfo && availBalance < numStake && (
                      <button
                        type="button"
                        onClick={() => onOpenWallet('deposit')}
                        className="w-full rounded-lg bg-[#9CE800] py-2 text-[11px] font-black uppercase text-[#1B2023] hover:brightness-105 cursor-pointer"
                      >
                        {t('DEPOSIT NOW VIA MALIPO PAYWAY', 'WEKA PESA SASA (MALIPO PAYWAY)')}
                      </button>
                    )}
                    {!msg.ok && hasFinishedOrSuspendedLeg && (
                      <button
                        type="button"
                        onClick={handleRemoveUnavailable}
                        className="w-full rounded-lg bg-rose-500 py-2 text-[11px] font-black uppercase text-white hover:brightness-110 cursor-pointer"
                      >
                        {t('REMOVE UNAVAILABLE MATCHES', 'ONDOA MECHI ZILIZOKAMILIKA')}
                      </button>
                    )}
                  </div>
                )}

                {isBettingPausedByBalance && (
                  <div className="rounded-xl border border-amber-400/50 bg-amber-500/15 p-3 space-y-2 text-xs">
                    <div className="font-black text-amber-300">
                      Betting Paused — Balance Limit Reached
                    </div>
                    <p className="text-[11px] leading-relaxed text-amber-100/90">
                      {balancePauseReason}
                    </p>
                    <button
                      type="button"
                      onClick={() => onOpenWallet('withdraw')}
                      className="w-full rounded-lg bg-[#9CE800] py-2 text-[11px] font-black uppercase text-[#1B2023] hover:brightness-105 cursor-pointer"
                    >
                      Withdraw to Resume Betting
                    </button>
                  </div>
                )}

                {/* 7. Action Button / Odds Changed Banner */}
                {oddsChanges.length > 0 && !acceptOddsChanges ? (
                  <div className="space-y-2 pt-1">
                    <div className="rounded-xl bg-[#8F3E00] px-3 py-2 text-center text-xs font-bold text-white">
                      {t(
                        'Odds or availability has recently changed',
                        'Odds au upatikanaji umebadilika hivi karibuni',
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={handleAcceptOddsChanges}
                      className="w-full rounded-xl bg-[#9CE800] py-3 text-xs font-black uppercase text-[#1B2023] hover:brightness-105 active:scale-[0.99] cursor-pointer"
                    >
                      {t('ACCEPT CHANGES & CONTINUE', 'KUBALI MABADILIKO')}
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    disabled={busy || isBettingPausedByBalance}
                    onClick={() => void handleOpenConfirm()}
                    className="w-full rounded-xl bg-[#9CE800] py-3.5 text-xs font-black uppercase tracking-wider text-[#1B2023] hover:brightness-105 active:scale-[0.99] disabled:opacity-50 cursor-pointer shadow-sm"
                  >
                    {firebaseUser
                      ? isBettingPausedByBalance
                        ? 'BETTING PAUSED — WITHDRAW TO RESUME'
                        : numStake > 0
                          ? `${t('PLACE BET', 'WEKA BETI')} · TSH ${numStake.toLocaleString()}`
                          : t('PLACE BET', 'WEKA BETI')
                      : t('LOGIN TO PLACE BET', 'INGIA KUWEKA BETI')}
                  </button>
                )}
              </div>
            )}
          </div>
        )
      ) : (
        <div className="max-h-[540px] space-y-3 overflow-y-auto p-3.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-black">{t('Recent Tickets', 'Tiketi za Hivi Karibuni')}</span>
            <button
              type="button"
              onClick={() => void handleManualSettle()}
              disabled={settling}
              className="inline-flex items-center gap-1 text-xs font-bold text-[#497B00] hover:underline dark:text-[#9CE800] cursor-pointer"
            >
              <RefreshCw className={`h-3 w-3 ${settling ? 'animate-spin' : ''}`} />
              <span>{t('Sync Results', 'Sasisha Matokeo')}</span>
            </button>
          </div>

          {bets.length === 0 ? (
            <p className="py-8 text-center text-xs text-zinc-500 dark:text-zinc-400">
              {t('No tickets placed yet.', 'Hakuna beti zilizowekwa bado.')}
            </p>
          ) : (
            <>
              {bets.slice(0, 8).map((b) => (
                <div
                  key={b.id}
                  onClick={() => {
                    onViewPlacedBet?.(b);
                    onCloseMobile?.();
                  }}
                  className="space-y-2 rounded-xl border border-zinc-200 bg-zinc-50 p-3 dark:border-zinc-800 dark:bg-[#1E2326] cursor-pointer hover:border-[#9CE800]"
                >
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-black uppercase">
                      {b.betType === 'express' ? 'Multibet' : b.betType} · {b.selections.length}
                    </span>
                    <span
                      className={`font-black uppercase ${
                        b.status === 'won'
                          ? 'text-[#497B00] dark:text-[#9CE800]'
                          : b.status === 'lost'
                            ? 'text-rose-500'
                            : b.status === 'cashed_out'
                              ? 'text-[#F5C542]'
                              : 'text-amber-500'
                      }`}
                    >
                      {b.status.replace('_', ' ')}
                    </span>
                  </div>
                  <div className="space-y-1">
                    {b.selections.slice(0, 3).map((s, idx) => (
                      <div key={idx} className="flex items-center justify-between text-[11px] text-zinc-500 dark:text-zinc-400">
                        <span className="truncate pr-2">
                          {s.matchLabel} — <strong className="text-zinc-900 dark:text-white">{s.selectionLabel}</strong>
                        </span>
                        <span className="shrink-0 font-mono font-bold text-zinc-900 dark:text-white">
                          {s.odds.toFixed(2)}
                        </span>
                      </div>
                    ))}
                  </div>
                  <div className="flex items-center justify-between border-t border-zinc-200 pt-1.5 font-mono text-[11px] dark:border-zinc-800">
                    <span className="text-zinc-500 dark:text-zinc-400">
                      TSh {(b.originalStake ?? b.stake).toLocaleString()}
                    </span>
                    <div className="flex items-center gap-2">
                      {onShareBet && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onShareBet(b);
                          }}
                          className="text-zinc-500 hover:text-zinc-900 dark:hover:text-white cursor-pointer"
                          title="Share Bet"
                        >
                          <Share2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                      <span
                        className={
                          b.status === 'won'
                            ? 'font-black text-[#497B00] dark:text-[#9CE800]'
                            : 'font-bold'
                        }
                      >
                        {b.status === 'won'
                          ? `Won TSh ${b.payout.toLocaleString()}`
                          : b.status === 'cashed_out'
                            ? `Out TSh ${(b.cashedOutAmount ?? b.payout).toLocaleString()}`
                            : `Est. TSh ${b.potentialPayout.toLocaleString()}`}
                      </span>
                    </div>
                  </div>
                </div>
              ))}
              {onOpenMyBets && (
                <button
                  type="button"
                  onClick={() => {
                    onOpenMyBets();
                    onCloseMobile?.();
                  }}
                  className="w-full rounded-xl border border-zinc-300 py-2.5 text-xs font-black uppercase hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-800 cursor-pointer"
                >
                  {t('Open Full My Bets & Cash Out', 'Fungua Beti Zangu Zote')}
                </button>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );

  return (
    <>
      {/* Desktop Sticky Betslip */}
      <div className="sticky top-16 hidden lg:block overflow-hidden rounded-xl border border-white/10 shadow-lg bg-[#181B1E]">
        {content}
      </div>

      {/* Mobile Fullscreen Betslip - Covers Entire Viewport matching BetPawa */}
      <AnimatePresence>
        {mobileOpen && (
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 16 }}
            transition={{ duration: 0.18 }}
            className="fixed inset-0 z-[120] h-[100dvh] w-full overflow-y-auto bg-[#181B1E] text-white flex flex-col lg:hidden"
          >
            {content}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Bet Confirmation Full-Screen View — z-[140] above mobile betslip (z-[120]) */}
      {confirmOpen && (
        <div
          className="fixed inset-0 z-[140] flex h-[100dvh] w-full flex-col bg-[#181B1E] text-white"
          role="dialog"
          aria-modal="true"
          aria-label="Confirm Bet Placement"
        >
          <div className="flex items-center justify-between border-b border-white/10 bg-[#14171A] px-4 py-4 sm:px-6 shrink-0">
            <div className="flex items-center gap-2 font-black text-base">
              <ShieldCheck className="h-5 w-5 text-[#9CE800]" />
              <span>{t('Confirm Bet', 'Thibitisha Beti')}</span>
            </div>
            <button
              type="button"
              onClick={() => setConfirmOpen(false)}
              className="flex h-9 w-9 items-center justify-center rounded-full bg-white/10 text-zinc-200 hover:bg-white/20 hover:text-white cursor-pointer"
              aria-label="Close confirmation"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto px-4 py-5 sm:px-6">
            <div className="mx-auto w-full max-w-xl space-y-4">
              <div className="space-y-2">
                {activeSelections.map((s) => (
                  <div
                    key={`${s.matchId}_${s.marketKey}_${s.selectionKey}`}
                    className="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-[#202428] px-3.5 py-2.5 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="truncate font-bold text-white">{s.matchLabel}</div>
                      <div className="truncate text-[11px] text-zinc-400">
                        {s.marketLabel} · {s.selectionLabel}
                      </div>
                    </div>
                    <span className="shrink-0 font-mono font-black text-[#9CE800]">
                      {s.odds.toFixed(2)}
                    </span>
                  </div>
                ))}
              </div>

              <div className="space-y-2 rounded-xl border border-white/10 bg-[#202428] p-4 text-xs">
                <div className="flex justify-between">
                  <span className="text-zinc-400">Bet Type</span>
                  <span className="font-black uppercase text-white">
                    {effectiveType === 'express' ? 'Multiple' : effectiveType}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-zinc-400">Total Odds</span>
                  <span className="font-mono font-black text-white">{metrics.totalOdds.toFixed(2)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-zinc-400">{t('Stake', 'Dau/Kiasi')}</span>
                  <span className="font-mono font-black text-white">TSh {numStake.toLocaleString()}</span>
                </div>
                {metrics.winBonusAmount > 0 && (
                  <div className="flex justify-between">
                    <span className="text-zinc-400">{t('Win Bonus', 'Bonasi')} (+{metrics.winBonusPct}%)</span>
                    <span className="font-mono font-bold text-[#9CE800]">
                      +TSh {metrics.winBonusAmount.toLocaleString()}
                    </span>
                  </div>
                )}
                {metrics.vatAmount > 0 && (
                  <div className="flex justify-between">
                    <span className="text-zinc-400">{t('VAT (12% of Win)', 'VAT (12% ya Ushindi)')}</span>
                    <span className="font-mono font-bold text-zinc-300">-TSh {metrics.vatAmount.toLocaleString()}</span>
                  </div>
                )}
                <div className="flex justify-between border-t border-white/10 pt-2">
                  <span className="font-black text-white">{t('Net Payout', 'Malipo')}</span>
                  <span className="font-mono text-sm font-black text-[#9CE800]">
                    TSh {metrics.potentialPayout.toLocaleString()}
                  </span>
                </div>
              </div>
            </div>
          </div>

          <div className="border-t border-white/10 bg-[#14171A] px-4 py-4 sm:px-6 shrink-0">
            <div className="mx-auto flex w-full max-w-xl gap-2.5">
              <button
                type="button"
                disabled={busy}
                onClick={() => setConfirmOpen(false)}
                className="flex-1 rounded-xl border border-white/20 py-3.5 text-xs font-bold text-white hover:bg-white/5 cursor-pointer"
              >
                {t('Cancel', 'Ghairi')}
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleConfirmPlaceBet()}
                className="flex-[2] rounded-xl bg-[#9CE800] py-3.5 text-sm font-black text-[#1B2023] hover:brightness-105 disabled:opacity-50 cursor-pointer"
              >
                {busy ? t('Placing Bet...', 'Inaweka Beti...') : t('Confirm & Place Bet', 'Thibitisha & Weka Beti')}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
