import { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  Flame,
  Receipt,
  Shuffle,
  SlidersHorizontal,
  Trophy,
  X,
  XCircle,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { SPORTS_META } from '../lib/catalog';
import type { BetSelectionItem, JackpotEntryRecord, JackpotPool, PublicMatch } from '../types/viebet';
import { MatchCenterModal } from './MatchCenterModal';
import { TeamCrest } from './TeamCrest';

type ResolvedJackpotMatch = PublicMatch & {
  country?: string;
};

interface JackpotsViewProps {
  matches: PublicMatch[];
  selections: BetSelectionItem[];
  onToggleSelection: (item: BetSelectionItem) => void;
  onOpenBetslip?: () => void;
  onOpenWallet?: (tab?: 'deposit' | 'withdraw') => void;
}

function parseTeamsFromLabel(label: string): { homeName: string; awayName: string } {
  const parts = label.split(/\s+vs\s+/i);
  if (parts.length === 2) {
    return { homeName: parts[0].trim(), awayName: parts[1].trim() };
  }
  return { homeName: label, awayName: 'Opponent' };
}

function makeShortName(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length >= 2) {
    return words.map((w) => w[0]).join('').slice(0, 3).toUpperCase();
  }
  return name.slice(0, 3).toUpperCase() || 'TEA';
}

export function JackpotsView({
  matches,
  selections,
  onToggleSelection,
  onOpenBetslip,
  onOpenWallet,
}: JackpotsViewProps) {
  const {
    firebaseUser,
    privateInfo,
    jackpots,
    jackpotEntries,
    isBettingPausedByBalance,
    balancePauseReason,
    signInWithGoogle,
    enterJackpot,
  } = useAuth();

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<'open' | 'settled' | 'mybets'>('open');
  const [picks, setPicks] = useState<Record<string, '1' | 'X' | '2'>>({});
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [expandedEntryId, setExpandedEntryId] = useState<string | null>(null);
  const [inspectMatchId, setInspectMatchId] = useState<string | null>(null);
  const [customResolvedMatches, setCustomResolvedMatches] = useState<
    Record<string, ResolvedJackpotMatch[]>
  >({});

  const openPools = useMemo(() => jackpots.filter((j) => j.status === 'open'), [jackpots]);
  const settledPools = useMemo(() => jackpots.filter((j) => j.status === 'settled'), [jackpots]);
  const visiblePools = viewMode === 'settled' ? settledPools : openPools;

  const activePool: JackpotPool | null = useMemo(() => {
    if (selectedId) {
      const found = jackpots.find((j) => j.id === selectedId);
      if (found && (viewMode === 'settled' ? found.status === 'settled' : found.status === 'open')) {
        return found;
      }
    }
    return visiblePools[0] ?? jackpots[0] ?? null;
  }, [selectedId, jackpots, viewMode, visiblePools]);

  // Auto-select latest placed entry when switching to My Jackpot Bets
  useEffect(() => {
    if (viewMode === 'mybets' && !expandedEntryId && jackpotEntries.length > 0) {
      setExpandedEntryId(jackpotEntries[0].id);
    }
  }, [viewMode, expandedEntryId, jackpotEntries]);

  const expandedEntry: JackpotEntryRecord | null = useMemo(
    () => jackpotEntries.find((e) => e.id === expandedEntryId) ?? null,
    [jackpotEntries, expandedEntryId],
  );

  // Resolve metadata for active pool and any expanded user ticket if not already hydrated
  useEffect(() => {
    const poolsToResolve: { key: string; matchIds: string[]; matchLabels: string[] }[] = [];
    if (
      activePool &&
      (!activePool.matches || activePool.matches.length === 0) &&
      !customResolvedMatches[activePool.id]
    ) {
      poolsToResolve.push({
        key: activePool.id,
        matchIds: activePool.matchIds,
        matchLabels: activePool.matchLabels,
      });
    }
    if (expandedEntry) {
      const parentPool = jackpots.find((j) => j.id === expandedEntry.jackpotId);
      const entryIds = parentPool?.matchIds ?? Object.keys(expandedEntry.picks || {});
      const entryLabels =
        parentPool?.matchLabels ?? entryIds.map((id) => `Match ${id.slice(-8)}`);
      const resolveKey = parentPool ? parentPool.id : `entry_${expandedEntry.id}`;
      const hasMatches = Boolean(parentPool?.matches && parentPool.matches.length > 0);
      if (!hasMatches && !customResolvedMatches[resolveKey] && entryIds.length > 0) {
        poolsToResolve.push({
          key: resolveKey,
          matchIds: entryIds,
          matchLabels: entryLabels,
        });
      }
    }
    if (poolsToResolve.length === 0) return;

    let cancelled = false;
    const loadAll = async () => {
      for (const item of poolsToResolve) {
        try {
          const res = await fetch('/api/jackpots/resolve-matches', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              matchIds: item.matchIds,
              matchLabels: item.matchLabels,
            }),
          });
          if (!res.ok) continue;
          const data = (await res.json()) as { matches?: ResolvedJackpotMatch[] };
          if (!cancelled && Array.isArray(data.matches)) {
            setCustomResolvedMatches((prev) => ({
              ...prev,
              [item.key]: data.matches!,
            }));
          }
        } catch {
          // non-fatal fallback
        }
      }
    };
    void loadAll();
    return () => {
      cancelled = true;
    };
  }, [activePool, expandedEntry, jackpots, customResolvedMatches]);

  const matchLookup = useMemo(() => {
    const map = new Map<string, ResolvedJackpotMatch>();
    for (const m of matches) {
      map.set(m.matchId, m);
    }
    for (const jp of jackpots) {
      if (jp.matches) {
        for (const m of jp.matches) {
          map.set(m.matchId, m as ResolvedJackpotMatch);
        }
      }
    }
    for (const list of Object.values(customResolvedMatches)) {
      for (const m of list) {
        map.set(m.matchId, m);
      }
    }
    return map;
  }, [matches, jackpots, customResolvedMatches]);

  const selectedKeys = useMemo(
    () => new Set(selections.map((s) => `${s.matchId}::${s.marketKey}::${s.selectionKey}`)),
    [selections],
  );

  const handleAutoPick = () => {
    if (!activePool || activePool.status !== 'open') return;
    const opts: ('1' | 'X' | '2')[] = ['1', 'X', '2'];
    const next: Record<string, '1' | 'X' | '2'> = {};
    activePool.matchIds.forEach((id) => {
      next[id] = opts[Math.floor(Math.random() * 3)];
    });
    setPicks(next);
  };

  const handleSubmit = async () => {
    if (!activePool) return;
    setMsg(null);
    if (!firebaseUser) {
      await signInWithGoogle();
      return;
    }
    setBusy(true);
    try {
      await enterJackpot({ jackpot: activePool, picks });
      setMsg({ ok: true, text: `Jackpot ticket placed for ${activePool.title}!` });
      setPicks({});
    } catch (err) {
      setMsg({ ok: false, text: err instanceof Error ? err.message : 'Failed to enter jackpot.' });
    } finally {
      setBusy(false);
    }
  };

  const totalPicksMade = Object.keys(picks).length;
  const totalLegs = activePool?.matchIds.length ?? 0;

  return (
    <div className="max-w-[1440px] mx-auto px-3 sm:px-5 py-4 space-y-4">
      {/* Clean Header Summary Bar */}
      <section className="rounded-xl border border-[#252A2D] bg-[#1B2023] text-white p-4 sm:p-5 shadow-sm flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div className="space-y-1.5">
          <div className="flex items-center gap-2 text-[11px] font-black uppercase tracking-wider text-[#9CE800]">
            <Trophy className="w-4 h-4" />
            <span>VieBet Daily Jackpots</span>
          </div>
          <h1 className="font-display text-xl sm:text-2xl font-black text-white">
            Pick 1, X or 2 Across Daily Fixtures — Click Any Team for Live Markets
          </h1>
          <p className="text-xs text-slate-300">
            Select outcomes on any pool, click placed tickets to inspect every team &amp; score, or tap any team to open its full markets.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {selections.length > 0 && onOpenBetslip && (
            <button
              type="button"
              onClick={onOpenBetslip}
              className="px-3 py-2 rounded-lg bg-[#9CE800] hover:bg-[#ADFA0D] text-[#1B2023] text-xs font-black cursor-pointer transition"
            >
              Sports Betslip ({selections.length})
            </button>
          )}
          <div className="inline-flex rounded-lg bg-[#252A2D] p-1 border border-white/10">
            <button
              type="button"
              onClick={() => {
                setViewMode('open');
                setSelectedId(null);
                setPicks({});
                setMsg(null);
              }}
              className={`rounded-md px-3 py-1.5 text-xs font-black cursor-pointer transition ${
                viewMode === 'open'
                  ? 'bg-[#9CE800] text-[#1B2023]'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              Open Pools ({openPools.length})
            </button>
            <button
              type="button"
              onClick={() => {
                setViewMode('settled');
                setSelectedId(null);
                setPicks({});
                setMsg(null);
              }}
              className={`rounded-md px-3 py-1.5 text-xs font-black cursor-pointer transition ${
                viewMode === 'settled'
                  ? 'bg-[#9CE800] text-[#1B2023]'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              Settled ({settledPools.length})
            </button>
            <button
              type="button"
              onClick={() => setViewMode('mybets')}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-black cursor-pointer transition ${
                viewMode === 'mybets'
                  ? 'bg-[#9CE800] text-[#1B2023]'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <Receipt className="w-3.5 h-3.5" />
              <span>Bets Made ({jackpotEntries.length})</span>
            </button>
          </div>
        </div>
      </section>

      {/* Placed Jackpot Tickets Inspector Mode ("Bets Made") */}
      {viewMode === 'mybets' ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          {/* Ticket List */}
          <div className="lg:col-span-4 space-y-2.5">
            <h2 className="text-xs font-black uppercase tracking-wide text-[#252A2D] dark:text-white px-0.5">
              Your Placed Jackpot Tickets ({jackpotEntries.length})
            </h2>
            {jackpotEntries.length === 0 ? (
              <div className="p-6 rounded-xl bg-white dark:bg-[#1E2326] border border-[#E2E5DF] dark:border-white/10 text-xs text-[#6F7679] dark:text-slate-400 space-y-3">
                <p>You have not placed any jackpot bets yet.</p>
                <button
                  type="button"
                  onClick={() => setViewMode('open')}
                  className="px-3.5 py-2 rounded-lg bg-[#9CE800] text-[#1B2023] text-xs font-black cursor-pointer"
                >
                  Browse Open Jackpots
                </button>
              </div>
            ) : (
              <div className="space-y-2">
                {jackpotEntries.map((entry) => {
                  const pool = jackpots.find((j) => j.id === entry.jackpotId);
                  const isSelected = expandedEntry?.id === entry.id;
                  const totalTicketLegs = Object.keys(entry.picks || {}).length;
                  return (
                    <button
                      key={entry.id}
                      type="button"
                      onClick={() => setExpandedEntryId(entry.id)}
                      className={`w-full text-left p-4 rounded-xl border transition cursor-pointer space-y-1.5 ${
                        isSelected
                          ? 'bg-[#252A2D] border-[#9CE800] text-white shadow-sm'
                          : 'bg-white dark:bg-[#1E2326] border-[#E2E5DF] dark:border-white/10 hover:border-[#252A2D] dark:hover:border-[#9CE800]/60 text-[#252A2D] dark:text-white'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-black truncate">
                          {pool?.title || entry.jackpotId}
                        </span>
                        <span
                          className={`rounded px-2 py-0.5 text-[10px] font-black uppercase shrink-0 ${
                            entry.status === 'settled' && entry.payout > 0
                              ? 'bg-[#9CE800] text-[#1B2023]'
                              : entry.status === 'settled'
                                ? 'bg-zinc-500/20 text-zinc-400'
                                : 'bg-amber-500/20 text-amber-400'
                          }`}
                        >
                          {entry.status === 'settled' && entry.payout > 0 ? 'WON' : entry.status}
                        </span>
                      </div>
                      <div className="flex items-center justify-between text-xs font-mono-num">
                        <span className={isSelected ? 'text-slate-300' : 'text-zinc-500 dark:text-slate-400'}>
                          Entry: {entry.entryFee.toLocaleString()} TZS
                        </span>
                        <span className="font-bold">
                          {entry.status === 'settled'
                            ? `${entry.correct}/${totalTicketLegs} correct`
                            : `${totalTicketLegs} matches · Tap to view teams`}
                        </span>
                      </div>
                      {entry.payout > 0 && (
                        <div className="text-xs font-black font-mono-num text-[#9CE800]">
                          Payout: +{entry.payout.toLocaleString()} TZS
                        </div>
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Selected Ticket Matches & Clickable Teams Detail */}
          <div className="lg:col-span-8">
            {expandedEntry ? (
              (() => {
                const parentPool = jackpots.find((j) => j.id === expandedEntry.jackpotId);
                const matchIds =
                  parentPool?.matchIds && parentPool.matchIds.length > 0
                    ? parentPool.matchIds
                    : Object.keys(expandedEntry.picks || {});
                return (
                  <div className="rounded-xl border border-[#E2E5DF] bg-white dark:border-white/10 dark:bg-[#1E2326] overflow-hidden shadow-xs">
                    <div className="p-4 border-b border-[#E2E5DF] dark:border-white/10 flex flex-wrap items-center justify-between gap-2 bg-[#F8F9F6] dark:bg-[#161A1D]">
                      <div>
                        <h3 className="text-base font-black text-[#252A2D] dark:text-white">
                          {parentPool?.title || expandedEntry.jackpotId}
                        </h3>
                        <p className="text-xs text-[#6F7679] dark:text-slate-400 font-mono-num">
                          Ticket #{expandedEntry.id.slice(-8).toUpperCase()} · Entry:{' '}
                          {expandedEntry.entryFee.toLocaleString()} TZS · Click any team below to inspect live &amp; current markets
                        </p>
                      </div>
                      {expandedEntry.payout > 0 && (
                        <span className="px-3 py-1 rounded-lg bg-[#9CE800] text-[#1B2023] text-xs font-black font-mono-num">
                          Won +{expandedEntry.payout.toLocaleString()} TZS
                        </span>
                      )}
                    </div>

                    <div className="divide-y divide-[#E2E5DF] dark:divide-white/10">
                      {matchIds.map((mId, idx) => {
                        const resolved = matchLookup.get(mId);
                        const fallbackLabel =
                          parentPool?.matchLabels[idx] ||
                          (resolved
                            ? `${resolved.home.name} vs ${resolved.away.name}`
                            : `Match ${idx + 1}`);
                        const fallbackTeams = parseTeamsFromLabel(fallbackLabel);
                        const homeName = resolved?.home.name || fallbackTeams.homeName;
                        const awayName = resolved?.away.name || fallbackTeams.awayName;
                        const homeShort = resolved?.home.shortName || makeShortName(homeName);
                        const awayShort = resolved?.away.shortName || makeShortName(awayName);
                        const homeColors = resolved?.home.colors || {
                          primary: '#9CE800',
                          secondary: '#1B2023',
                        };
                        const awayColors = resolved?.away.colors || {
                          primary: '#3B82F6',
                          secondary: '#1B2023',
                        };
                        const userPick = expandedEntry.picks?.[mId];
                        const officialRes = parentPool?.results?.[mId];
                        const hit =
                          officialRes && userPick
                            ? officialRes === userPick
                              ? 'won'
                              : 'lost'
                            : 'pending';

                        return (
                          <button
                            key={mId}
                            type="button"
                            onClick={() => setInspectMatchId(mId)}
                            className="w-full text-left p-3.5 sm:p-4 hover:bg-[#F4F5F0] dark:hover:bg-[#14171A] transition cursor-pointer flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
                          >
                            <div className="min-w-0 flex-1 space-y-1.5">
                              <div className="flex flex-wrap items-center gap-2 text-[11px]">
                                <span className="font-mono-num font-black text-zinc-500 dark:text-zinc-400">
                                  #{idx + 1}
                                </span>
                                <span
                                  className={`font-mono-num font-bold ${
                                    resolved?.status === 'live'
                                      ? 'text-[#497B00] dark:text-[#9CE800]'
                                      : 'text-zinc-500 dark:text-zinc-400'
                                  }`}
                                >
                                  {resolved?.status === 'live'
                                    ? `LIVE · ${resolved.clockLabel} (${resolved.homeScore}:${resolved.awayScore})`
                                    : resolved?.status === 'finished'
                                      ? `FT (${resolved.homeScore}:${resolved.awayScore})`
                                      : resolved?.leagueName || 'Upcoming Match'}
                                </span>
                              </div>

                              <div className="space-y-1">
                                <div className="flex items-center gap-2">
                                  <TeamCrest shortName={homeShort} colors={homeColors} size={16} />
                                  <span className="text-sm font-black text-[#252A2D] dark:text-white truncate">
                                    {homeName}
                                  </span>
                                  {resolved && resolved.status !== 'upcoming' && (
                                    <span className="ml-auto sm:ml-2 font-mono-num text-xs font-black text-[#497B00] dark:text-[#9CE800]">
                                      {resolved.homeScore}
                                    </span>
                                  )}
                                </div>
                                <div className="flex items-center gap-2">
                                  <TeamCrest shortName={awayShort} colors={awayColors} size={16} />
                                  <span className="text-sm font-black text-[#252A2D] dark:text-white truncate">
                                    {awayName}
                                  </span>
                                  {resolved && resolved.status !== 'upcoming' && (
                                    <span className="ml-auto sm:ml-2 font-mono-num text-xs font-black text-[#497B00] dark:text-[#9CE800]">
                                      {resolved.awayScore}
                                    </span>
                                  )}
                                </div>
                              </div>
                            </div>

                            <div className="flex items-center justify-between sm:justify-end gap-2 shrink-0">
                              <div className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-300 dark:border-white/15 bg-[#F4F5F0] dark:bg-[#14171A] px-2.5 py-1.5 text-xs font-black">
                                <span className="text-zinc-500 dark:text-zinc-400">Your Pick:</span>
                                <span className="text-[#252A2D] dark:text-[#9CE800]">
                                  {userPick === '1'
                                    ? '1 (Home)'
                                    : userPick === 'X'
                                      ? 'X (Draw)'
                                      : userPick === '2'
                                        ? '2 (Away)'
                                        : '—'}
                                </span>
                              </div>

                              {hit === 'won' && (
                                <span className="inline-flex items-center gap-1 rounded-lg bg-[#9CE800]/20 text-[#497B00] dark:text-[#9CE800] px-2 py-1 text-[11px] font-black">
                                  <CheckCircle2 className="w-3.5 h-3.5" /> Hit
                                </span>
                              )}
                              {hit === 'lost' && (
                                <span className="inline-flex items-center gap-1 rounded-lg bg-rose-500/15 text-rose-500 px-2 py-1 text-[11px] font-black">
                                  <XCircle className="w-3.5 h-3.5" /> Miss ({officialRes})
                                </span>
                              )}

                              <span className="inline-flex items-center gap-1 text-xs font-black text-[#497B00] dark:text-[#9CE800]">
                                <span>Markets</span>
                                <ChevronRight className="w-4 h-4" />
                              </span>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })()
            ) : (
              <div className="rounded-xl border border-[#E2E5DF] bg-white p-8 text-center text-xs text-[#6F7679] dark:border-white/10 dark:bg-[#1E2326] dark:text-slate-400">
                Select any ticket on the left to view all its matches, teams, and live/current markets.
              </div>
            )}
          </div>
        </div>
      ) : (
        /* Open / Settled Pools View — Clean Wide Workspace */
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          {/* Left Column: Pool List & Quick Placed Bets Drawer */}
          <div className="lg:col-span-4 space-y-3">
            <h2 className="text-xs font-black uppercase tracking-wide text-[#252A2D] dark:text-white px-0.5">
              {viewMode === 'open' ? 'Available Jackpot Pools' : 'Settled Jackpot Pools'}
            </h2>

            {visiblePools.length === 0 ? (
              <div className="p-6 rounded-xl bg-white dark:bg-[#1E2326] border border-[#E2E5DF] dark:border-white/10 text-xs text-[#6F7679] dark:text-slate-400">
                {viewMode === 'open'
                  ? 'Loading auto-created daily jackpot pools...'
                  : 'No settled jackpots yet. Once matches finish, pools settle automatically.'}
              </div>
            ) : (
              <div className="space-y-2.5">
                {visiblePools.map((jp) => {
                  const selected = activePool?.id === jp.id;
                  return (
                    <button
                      key={jp.id}
                      type="button"
                      onClick={() => {
                        setSelectedId(jp.id);
                        setPicks({});
                        setMsg(null);
                      }}
                      className={`w-full text-left p-4 rounded-xl border transition-colors cursor-pointer space-y-2 ${
                        selected
                          ? 'bg-[#252A2D] border-[#9CE800] text-white shadow-sm'
                          : 'bg-white dark:bg-[#1E2326] border-[#E2E5DF] dark:border-white/10 hover:border-[#252A2D] dark:hover:border-[#9CE800]/60 text-[#252A2D] dark:text-white'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-black flex items-center gap-1.5 truncate">
                          <Trophy
                            className={`w-4 h-4 shrink-0 ${
                              selected ? 'text-[#9CE800]' : 'text-[#497B00] dark:text-[#9CE800]'
                            }`}
                          />
                          <span className="truncate">{jp.title}</span>
                        </span>
                        <span
                          className={`rounded px-1.5 py-0.5 text-[10px] font-black uppercase shrink-0 ${
                            jp.status === 'open'
                              ? 'bg-[#9CE800]/20 text-[#9CE800]'
                              : 'bg-zinc-500/20 text-zinc-400'
                          }`}
                        >
                          {jp.status}
                        </span>
                      </div>

                      <div className="flex items-center justify-between text-xs font-mono-num">
                        <span
                          className={`font-black text-base ${
                            selected ? 'text-[#9CE800]' : 'text-[#497B00] dark:text-[#9CE800]'
                          }`}
                        >
                          {jp.pool.toLocaleString()} TZS
                        </span>
                        <span className={selected ? 'text-slate-300' : 'text-[#6F7679] dark:text-slate-400'}>
                          Entry: {jp.entryFee.toLocaleString()} · {jp.matchIds.length} games
                        </span>
                      </div>

                      {jp.autoCreated && (
                        <div
                          className={`flex items-center gap-1.5 text-[10px] font-bold ${
                            selected ? 'text-zinc-300' : 'text-zinc-500 dark:text-zinc-400'
                          }`}
                        >
                          <Clock className="w-3 h-3" />
                          <span>
                            {jp.dayStr ? `${jp.dayStr} · ` : ''}
                            {jp.status === 'open'
                              ? 'Auto-launches next daily pool after FT'
                              : 'Settled · Next pool active'}
                          </span>
                        </div>
                      )}
                    </button>
                  );
                })}
              </div>
            )}

            {/* Quick Clickable Placed Tickets Summary */}
            <div className="bg-white dark:bg-[#1E2326] border border-[#E2E5DF] dark:border-white/10 rounded-xl p-4 space-y-3 shadow-xs">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-xs font-black uppercase tracking-wide text-[#252A2D] dark:text-white">
                  Recent Bets Made ({jackpotEntries.length})
                </h3>
                {jackpotEntries.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setViewMode('mybets')}
                    className="text-[11px] font-black text-[#497B00] dark:text-[#9CE800] hover:underline cursor-pointer"
                  >
                    Inspect All
                  </button>
                )}
              </div>

              {jackpotEntries.length === 0 ? (
                <p className="text-xs text-[#6F7679] dark:text-slate-400">
                  No jackpot tickets placed yet. Pick 1, X or 2 on every match to enter.
                </p>
              ) : (
                <div className="space-y-2 max-h-72 overflow-y-auto pr-0.5">
                  {jackpotEntries.map((e) => {
                    const poolTitle =
                      jackpots.find((j) => j.id === e.jackpotId)?.title || e.jackpotId;
                    const totalTicketLegs = Object.keys(e.picks || {}).length;
                    return (
                      <button
                        key={e.id}
                        type="button"
                        onClick={() => {
                          setExpandedEntryId(e.id);
                          setViewMode('mybets');
                        }}
                        className="w-full text-left p-3 rounded-lg bg-[#F4F5F0] dark:bg-[#14171A] border border-[#E2E5DF] dark:border-white/10 hover:border-[#9CE800] transition cursor-pointer space-y-1 text-xs"
                      >
                        <div className="flex items-center justify-between gap-2 font-black text-[#252A2D] dark:text-white">
                          <span className="truncate">{poolTitle}</span>
                          <span
                            className={`rounded px-1.5 py-0.5 text-[10px] uppercase shrink-0 ${
                              e.status === 'settled' && e.payout > 0
                                ? 'bg-[#9CE800]/20 text-[#497B00] dark:text-[#9CE800]'
                                : 'bg-zinc-200 dark:bg-[#2B3135] text-zinc-600 dark:text-zinc-300'
                            }`}
                          >
                            {e.status}
                          </span>
                        </div>
                        <div className="flex items-center justify-between text-[#6F7679] dark:text-slate-400 font-mono-num text-[11px]">
                          <span>Entry: {e.entryFee.toLocaleString()} TZS</span>
                          <span className="inline-flex items-center gap-1 font-bold text-[#497B00] dark:text-[#9CE800]">
                            {e.status === 'settled'
                              ? `${e.correct}/${totalTicketLegs} right`
                              : `${totalTicketLegs} picks`}
                            <ChevronDown className="w-3 h-3 -rotate-90" />
                          </span>
                        </div>
                        {e.payout > 0 && (
                          <div className="text-[#497B00] dark:text-[#9CE800] font-black font-mono-num">
                            Won: +{e.payout.toLocaleString()} TZS
                          </div>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Right Column: Clear Match Cards With Clickable Teams & 1/X/2 Grid */}
          <div className="lg:col-span-8 space-y-3.5">
            {activePool ? (
              <>
                {/* Active Pool Header Bar */}
                <div className="rounded-xl border border-[#E2E5DF] bg-white p-4 dark:border-white/10 dark:bg-[#1E2326] shadow-xs flex flex-wrap items-center justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-base font-black text-[#252A2D] dark:text-white">
                        {activePool.title}
                      </h3>
                      <span className="rounded bg-[#9CE800]/20 px-2 py-0.5 font-mono text-[10px] font-black uppercase text-[#497B00] dark:text-[#9CE800]">
                        {activePool.status === 'open' ? 'Open' : 'Settled'}
                      </span>
                    </div>
                    <p className="text-xs text-[#6F7679] dark:text-slate-400 font-mono-num">
                      Prize Pool:{' '}
                      <strong className="text-[#497B00] dark:text-[#9CE800]">
                        {activePool.pool.toLocaleString()} TZS
                      </strong>{' '}
                      · Entry: <strong>{activePool.entryFee.toLocaleString()} TZS</strong> ·{' '}
                      {totalPicksMade}/{totalLegs} selected
                    </p>
                  </div>

                  {activePool.status === 'open' && (
                    <div className="flex items-center gap-2">
                      {totalPicksMade > 0 && (
                        <button
                          type="button"
                          onClick={() => setPicks({})}
                          className="inline-flex items-center gap-1 px-3 py-2 rounded-lg border border-zinc-300 dark:border-white/15 text-xs font-bold text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/5 cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                          <span>Clear</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={handleAutoPick}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#F4F5F0] dark:bg-[#14171A] border border-zinc-300 dark:border-white/15 hover:border-[#252A2D] dark:hover:border-[#9CE800] text-xs font-black text-[#252A2D] dark:text-white cursor-pointer"
                      >
                        <Shuffle className="w-3.5 h-3.5 text-[#497B00] dark:text-[#9CE800]" />
                        <span>Lucky Dip</span>
                      </button>
                    </div>
                  )}
                </div>

                {/* Match List — Normal-Bet Clarity + Clickable Teams -> MatchCenterModal */}
                <div className="space-y-2.5">
                  {activePool.matchIds.map((mId, idx) => {
                    const lbl = activePool.matchLabels[idx] || `Match ${idx + 1}`;
                    const resolved = matchLookup.get(mId);
                    const fallbackTeams = parseTeamsFromLabel(lbl);
                    const homeName = resolved?.home.name || fallbackTeams.homeName;
                    const awayName = resolved?.away.name || fallbackTeams.awayName;
                    const homeShort = resolved?.home.shortName || makeShortName(homeName);
                    const awayShort = resolved?.away.shortName || makeShortName(awayName);
                    const homeColors = resolved?.home.colors || {
                      primary: '#9CE800',
                      secondary: '#1B2023',
                    };
                    const awayColors = resolved?.away.colors || {
                      primary: '#3B82F6',
                      secondary: '#1B2023',
                    };
                    const sportName =
                      SPORTS_META.find((s) => s.key === (resolved?.sport || 'football'))?.label ||
                      'Football';
                    const countryName = resolved?.country || 'International';
                    const leagueName = resolved?.leagueName || 'Jackpot Feature Match';

                    const kickoffTime = resolved?.kickoffAt
                      ? new Date(resolved.kickoffAt).toLocaleTimeString([], {
                          hour: 'numeric',
                          minute: '2-digit',
                        })
                      : '--:--';
                    const friendlyDate = resolved?.dateStr || activePool.dayStr || 'Today';

                    const mainOutcomes = resolved?.quickMarkets?.main?.outcomes?.slice(0, 3) ?? [
                      { key: '1', label: 'Home', odds: 2.1 },
                      { key: 'X', label: 'Draw', odds: 3.3 },
                      { key: '2', label: 'Away', odds: 3.4 },
                    ];

                    const currentPick = picks[mId];
                    const officialRes = activePool.results?.[mId];
                    const disabled = activePool.status !== 'open';
                    const mktCount = resolved?.marketsCount ?? 110;

                    return (
                      <div
                        key={mId}
                        className="rounded-xl border border-[#E2E5DF] bg-white p-3.5 sm:p-4 shadow-xs transition hover:border-zinc-400 dark:border-white/10 dark:bg-[#1E2326] dark:hover:border-white/25 space-y-3"
                      >
                        {/* Top Meta Row */}
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span
                            className={`font-mono-num font-bold ${
                              resolved?.status === 'live'
                                ? 'text-[#497B00] dark:text-[#9CE800]'
                                : 'text-zinc-500 dark:text-zinc-400'
                            }`}
                          >
                            {resolved?.status === 'live'
                              ? `LIVE · ${resolved.clockLabel}`
                              : resolved?.status === 'finished'
                                ? `FT · ${friendlyDate}`
                                : `${kickoffTime} · ${friendlyDate}`}
                          </span>

                          <div className="flex items-center gap-1.5">
                            {officialRes && (
                              <span className="inline-flex items-center gap-1 rounded bg-[#9CE800]/20 px-2 py-0.5 font-mono text-[10px] font-black text-[#497B00] dark:text-[#9CE800]">
                                <CheckCircle2 className="h-3 w-3" />
                                Result: {officialRes}
                              </span>
                            )}
                            <span className="rounded border border-zinc-200 bg-zinc-50 px-2 py-0.5 font-mono text-[10px] font-black text-zinc-600 dark:border-white/15 dark:bg-[#2B3135] dark:text-zinc-300">
                              Match {idx + 1}/{totalLegs}
                            </span>
                          </div>
                        </div>

                        {/* Clickable Teams Header — Opens Live/Current Markets Same as Normal Bets */}
                        <button
                          type="button"
                          onClick={() => setInspectMatchId(mId)}
                          className="w-full text-left rounded-lg p-2 -mx-2 hover:bg-[#F4F5F0] dark:hover:bg-[#14171A] transition cursor-pointer flex items-center justify-between gap-3 group"
                        >
                          <div className="min-w-0 flex-1 space-y-1.5">
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex items-center gap-2 min-w-0">
                                <TeamCrest shortName={homeShort} colors={homeColors} size={18} />
                                <span className="truncate text-sm font-black text-zinc-900 group-hover:text-[#497B00] dark:text-white dark:group-hover:text-[#9CE800]">
                                  {homeName}
                                </span>
                              </div>
                              {resolved && resolved.status !== 'upcoming' && (
                                <span className="font-mono-num text-sm font-black text-[#497B00] dark:text-[#9CE800]">
                                  {resolved.homeScore}
                                </span>
                              )}
                            </div>

                            <div className="flex items-center justify-between gap-2">
                              <div className="flex items-center gap-2 min-w-0">
                                <TeamCrest shortName={awayShort} colors={awayColors} size={18} />
                                <span className="truncate text-sm font-black text-zinc-900 group-hover:text-[#497B00] dark:text-white dark:group-hover:text-[#9CE800]">
                                  {awayName}
                                </span>
                              </div>
                              {resolved && resolved.status !== 'upcoming' && (
                                <span className="font-mono-num text-sm font-black text-[#497B00] dark:text-[#9CE800]">
                                  {resolved.awayScore}
                                </span>
                              )}
                            </div>

                            <div className="truncate text-[11px] text-zinc-500 dark:text-zinc-400">
                              {sportName} / {countryName} / {leagueName}
                            </div>
                          </div>

                          <div className="shrink-0 flex flex-col items-end gap-1">
                            <span className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 dark:border-white/15 bg-[#F4F5F0] dark:bg-[#14171A] px-2.5 py-1.5 text-[11px] font-black text-[#252A2D] dark:text-[#9CE800] group-hover:border-[#9CE800]">
                              <SlidersHorizontal className="w-3 h-3" />
                              <span>+{mktCount}</span>
                              <ChevronRight className="w-3.5 h-3.5" />
                            </span>
                            <span className="text-[10px] font-semibold text-zinc-400">
                              All Markets
                            </span>
                          </div>
                        </button>

                        {/* Clean 3-Column 1 / X / 2 Odds Row */}
                        <div className="grid grid-cols-3 gap-2">
                          {(['1', 'X', '2'] as const).map((opt, oIdx) => {
                            const outcome = mainOutcomes[oIdx];
                            const oddsVal =
                              Number(outcome?.odds) ||
                              (opt === '1' ? 2.1 : opt === 'X' ? 3.25 : 3.4);
                            const active = currentPick === opt;
                            const isOfficialWin = officialRes === opt;
                            const isHot = oddsVal <= 1.75;

                            return (
                              <button
                                key={opt}
                                type="button"
                                disabled={disabled}
                                onClick={() => setPicks((prev) => ({ ...prev, [mId]: opt }))}
                                className={`flex items-center justify-between rounded-lg border px-3 py-2.5 text-xs transition active:scale-95 ${
                                  active
                                    ? 'border-[#88CC00] bg-[#9CE800] text-[#1B2023] font-black cursor-pointer'
                                    : isOfficialWin
                                      ? 'border-[#88CC00] bg-[#9CE800]/20 text-[#497B00] dark:text-[#9CE800] font-black'
                                      : disabled
                                        ? 'border-zinc-200 bg-zinc-100 text-zinc-400 dark:border-white/5 dark:bg-[#14171A] dark:text-zinc-600 cursor-not-allowed'
                                        : 'border-zinc-300 bg-[#F4F5F0] text-zinc-900 hover:border-zinc-500 dark:border-white/15 dark:bg-[#14171A] dark:text-white dark:hover:border-[#9CE800] cursor-pointer'
                                }`}
                              >
                                <span
                                  className={`font-bold truncate ${
                                    active
                                      ? 'text-[#1B2023]'
                                      : isOfficialWin
                                        ? 'text-[#497B00] dark:text-[#9CE800]'
                                        : 'text-zinc-600 dark:text-zinc-300'
                                  }`}
                                >
                                  {opt === '1' ? '1 · Home' : opt === 'X' ? 'X · Draw' : '2 · Away'}
                                </span>
                                <span className="inline-flex items-center gap-1 font-mono-num font-black">
                                  {isHot && !active && (
                                    <Flame className="h-3 w-3 text-amber-500" />
                                  )}
                                  <span>{oddsVal.toFixed(2)}</span>
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Submit Footer */}
                <div className="rounded-xl border border-[#E2E5DF] bg-white p-4 dark:border-white/10 dark:bg-[#1E2326] space-y-3 shadow-sm">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-zinc-500 dark:text-zinc-400">
                    <span>
                      Prize Tiers:{' '}
                      <strong className="text-zinc-800 dark:text-zinc-200">
                        {totalLegs}/{totalLegs}
                      </strong>{' '}
                      = Full Pool ·{' '}
                      {totalLegs >= 6 && (
                        <>
                          <strong className="text-zinc-800 dark:text-zinc-200">
                            {totalLegs - 1}/{totalLegs}
                          </strong>{' '}
                          = 5% Pool ·{' '}
                        </>
                      )}
                      {totalLegs >= 8 && (
                        <>
                          <strong className="text-zinc-800 dark:text-zinc-200">
                            {totalLegs - 2}/{totalLegs}
                          </strong>{' '}
                          = 2x Entry
                        </>
                      )}
                    </span>
                    {privateInfo && activePool.status === 'open' && (
                      <span className="font-mono-num font-extrabold text-[#252A2D] dark:text-white">
                        Wallet:{' '}
                        {(
                          (privateInfo.cashBalance ?? 0) +
                          (privateInfo.bonusBalance ?? 0) +
                          (privateInfo.giftBalance ?? 0)
                        ).toLocaleString()}{' '}
                        TZS
                      </span>
                    )}
                  </div>

                  {isBettingPausedByBalance && (
                    <div className="px-3 py-2.5 rounded-lg text-xs font-bold border border-amber-400/50 bg-amber-500/15 text-amber-800 dark:text-amber-200 space-y-2">
                      <div className="font-black text-amber-900 dark:text-amber-300">
                        Betting Paused — Balance Limit Reached
                      </div>
                      <p className="text-[11px] font-semibold">{balancePauseReason}</p>
                      {onOpenWallet && (
                        <button
                          type="button"
                          onClick={() => onOpenWallet('withdraw')}
                          className="w-full rounded-lg bg-[#9CE800] py-2 text-[11px] font-black uppercase text-[#1B2023] hover:brightness-105 cursor-pointer"
                        >
                          Withdraw to Resume Betting
                        </button>
                      )}
                    </div>
                  )}

                  {msg && (
                    <div
                      className={`px-3 py-2 rounded-lg text-xs font-bold border ${
                        msg.ok
                          ? 'bg-[#E9F9C4] dark:bg-[#9CE800]/15 border-[#9CE800] text-[#1B2023] dark:text-[#9CE800]'
                          : 'bg-rose-50 dark:bg-rose-500/10 border-rose-200 dark:border-rose-500/30 text-rose-700 dark:text-rose-300'
                      }`}
                    >
                      {msg.text}
                    </div>
                  )}

                  <button
                    type="button"
                    disabled={busy || activePool.status !== 'open' || isBettingPausedByBalance}
                    onClick={() => void handleSubmit()}
                    className="w-full py-3.5 rounded-xl bg-[#9CE800] hover:bg-[#ADFA0D] disabled:opacity-50 text-[#1B2023] text-sm font-black cursor-pointer transition"
                  >
                    {!firebaseUser
                      ? 'Login to Enter Jackpot'
                      : isBettingPausedByBalance
                        ? 'Betting Paused — Withdraw Below 100M to Resume'
                        : activePool.status !== 'open'
                          ? 'Jackpot Settled — Select Open Pool Above'
                          : busy
                            ? 'Submitting Ticket...'
                            : `Place Jackpot Ticket (${totalPicksMade}/${totalLegs}) · ${activePool.entryFee.toLocaleString()} TZS`}
                  </button>
                </div>
              </>
            ) : (
              <div className="rounded-xl border border-[#E2E5DF] bg-white p-8 text-center text-xs text-[#6F7679] dark:border-white/10 dark:bg-[#1E2326] dark:text-slate-400">
                Select a jackpot pool on the left to make your 1X2 predictions.
              </div>
            )}
          </div>
        </div>
      )}

      {/* Full Live & Current Markets Modal When Clicking Any Jackpot Team / Match */}
      <MatchCenterModal
        matchId={inspectMatchId}
        onClose={() => setInspectMatchId(null)}
        selectedKeys={selectedKeys}
        onToggleSelection={onToggleSelection}
      />
    </div>
  );
}
