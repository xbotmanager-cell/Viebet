import { useEffect, useMemo, useState } from 'react';
import {
  BarChart2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  Flame,
  Info,
  Search,
} from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';
import { SPORTS_META } from '../lib/catalog';
import type { MarketGroup } from '../lib/markets';
import type { BetSelectionItem, PublicMatch } from '../types/viebet';

interface MatchCenterModalProps {
  matchId: string | null;
  onClose: () => void;
  selectedKeys: Set<string>;
  onToggleSelection: (item: BetSelectionItem) => void;
  onSelectLeague?: (leagueId: string) => void;
}

type StatsSubTab = 'h2h' | 'form' | 'stats' | 'previous';
type MarketFilterTab = 'all' | 'popular' | 'goals' | 'halves' | 'more';

function formatEventLine(ev: PublicMatch['events'][number], homeName: string, awayName: string): string {
  const sideName = ev.side === 'home' ? homeName : ev.side === 'away' ? awayName : '';
  switch (ev.t) {
    case 'kickoff':
      return 'Match kicked off';
    case 'halftime':
      return `Half-Time whistle (${ev.s?.[0] ?? 0}:${ev.s?.[1] ?? 0})`;
    case 'fulltime':
      return `Full-Time (${ev.s?.[0] ?? 0}:${ev.s?.[1] ?? 0})`;
    case 'end':
      return `Final Score (${ev.s?.[0] ?? 0}:${ev.s?.[1] ?? 0})`;
    case 'goal':
      return `GOAL ${sideName} (${ev.s?.[0] ?? 0}:${ev.s?.[1] ?? 0})`;
    case 'yellow':
      return `Yellow card — ${sideName}`;
    case 'red':
      return `RED CARD — ${sideName}`;
    default:
      return `${ev.t.replace(/_/g, ' ')}${sideName ? ` · ${sideName}` : ''}`;
  }
}

export function MatchCenterModal({
  matchId,
  onClose,
  selectedKeys,
  onToggleSelection,
  onSelectLeague,
}: MatchCenterModalProps) {
  const { t } = useLanguage();
  const [match, setMatch] = useState<PublicMatch | null>(null);
  const [loading, setLoading] = useState(false);

  const [statsOpen, setStatsOpen] = useState(true);
  const [statsTab, setStatsTab] = useState<StatsSubTab>('h2h');
  const [probSlide, setProbSlide] = useState<0 | 1>(0);

  const [marketTab, setMarketTab] = useState<MarketFilterTab>('all');
  const [searchOpen, setSearchOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({});

  useEffect(() => {
    if (!matchId) {
      setMatch(null);
      return;
    }
    let active = true;
    const load = async () => {
      try {
        const res = await fetch(`/api/matches/${encodeURIComponent(matchId)}`);
        if (!res.ok) return;
        const data = (await res.json()) as { match: PublicMatch };
        if (active) setMatch(data.match);
      } finally {
        if (active) setLoading(false);
      }
    };
    setLoading(true);
    setStatsOpen(true);
    setStatsTab('h2h');
    setMarketTab('all');
    setSearch('');
    setSearchOpen(false);
    setCollapsedGroups({});
    void load();
    const id = setInterval(load, 2500);
    return () => {
      active = false;
      clearInterval(id);
    };
  }, [matchId]);

  const allMarkets = match?.markets ?? [];

  const categoryCounts = useMemo(() => {
    const popular = allMarkets.filter(
      (g) => g.category === 'Main' || g.key.includes('dc') || g.key.includes('btts') || g.key.includes('1x2'),
    ).length;
    const goals = allMarkets.filter((g) => g.category === 'Goals & Totals').length;
    const halves = allMarkets.filter((g) => g.category === 'Halves & Periods').length;
    const more = allMarkets.filter(
      (g) =>
        g.category !== 'Main' &&
        g.category !== 'Goals & Totals' &&
        g.category !== 'Halves & Periods',
    ).length;
    return { popular, goals, halves, more };
  }, [allMarkets]);

  const filteredMarkets = useMemo(() => {
    return allMarkets.filter((g) => {
      if (marketTab === 'popular') {
        if (
          g.category !== 'Main' &&
          !g.key.includes('dc') &&
          !g.key.includes('btts') &&
          !g.key.includes('1x2')
        ) {
          return false;
        }
      } else if (marketTab === 'goals') {
        if (g.category !== 'Goals & Totals') return false;
      } else if (marketTab === 'halves') {
        if (g.category !== 'Halves & Periods') return false;
      } else if (marketTab === 'more') {
        if (
          g.category === 'Main' ||
          g.category === 'Goals & Totals' ||
          g.category === 'Halves & Periods'
        ) {
          return false;
        }
      }

      if (search.trim()) {
        const q = search.trim().toLowerCase();
        return (
          g.label.toLowerCase().includes(q) ||
          g.outcomes.some((o) => o.label.toLowerCase().includes(q))
        );
      }
      return true;
    });
  }, [allMarkets, marketTab, search]);

  if (!matchId) return null;

  const sportLabel = match
    ? SPORTS_META.find((s) => s.key === match.sport)?.label || match.sport
    : '';

  const kickoffTime = match
    ? new Date(match.kickoffAt).toLocaleTimeString([], {
        hour: 'numeric',
        minute: '2-digit',
      })
    : '';

  const insights = match?.insights;
  const winProb = insights?.winProbability ?? { homePct: 45, drawPct: 25, awayPct: 30 };
  const h2hSummary = insights?.h2hSummary ?? { homeWins: 0, draws: 0, awayWins: 0 };

  const formBadgeClass = (res: 'W' | 'D' | 'L') =>
    res === 'W'
      ? 'bg-[#9CE800] text-[#1B2023]'
      : res === 'D'
        ? 'bg-zinc-500 text-white'
        : 'bg-[#E53935] text-white';

  return (
    <div className="space-y-3 pb-4">
      {/* Top Back + Kickoff Time Pill Bar (Screenshot 3) */}
      <div className="flex items-center justify-between gap-2 pt-0.5">
        <button
          type="button"
          onClick={onClose}
          className="inline-flex items-center gap-1.5 text-xs font-bold text-zinc-700 hover:text-[#497B00] dark:text-zinc-200 dark:hover:text-[#9CE800] cursor-pointer"
        >
          <ChevronLeft className="h-4 w-4" />
          <span>{t('Back', 'Nyuma')}</span>
        </button>

        {match && (
          <div className="rounded-md bg-zinc-200/80 px-3 py-1 text-xs font-bold text-zinc-900 dark:bg-[#1E2326] dark:text-white font-mono-num">
            {match.status === 'live'
              ? `LIVE · ${match.clockLabel} (${match.homeScore}:${match.awayScore})`
              : match.status === 'finished'
                ? `FT ${match.homeScore}:${match.awayScore} · ${match.dateStr || ''}`
                : `${kickoffTime} ${match.dateStr || ''}`}
          </div>
        )}

        <div className="w-12" />
      </div>

      {/* Match Title & Breadcrumb Path (Screenshot 3) */}
      {match ? (
        <div className="space-y-2">
          <div className="flex items-start justify-between gap-3">
            <div className="space-y-0.5">
              <h1 className="text-lg sm:text-xl font-black tracking-tight text-zinc-900 dark:text-white leading-snug">
                {match.home.name}
              </h1>
              <h2 className="text-lg sm:text-xl font-black tracking-tight text-zinc-900 dark:text-white leading-snug">
                {match.away.name}
              </h2>
            </div>
            {match.status !== 'upcoming' && (
              <div className="rounded-lg bg-[#252A2D] px-3 py-1.5 font-mono-num text-lg font-black text-[#9CE800] shrink-0">
                {match.homeScore} : {match.awayScore}
              </div>
            )}
          </div>

          <div className="text-xs text-zinc-500 dark:text-zinc-400">
            <span>{sportLabel}</span>
            <span className="mx-1.5">/</span>
            <span className="underline underline-offset-2">{match.country}</span>
            <span className="mx-1.5">/</span>
            <button
              type="button"
              onClick={() => {
                if (onSelectLeague) {
                  onSelectLeague(match.leagueId);
                  onClose();
                }
              }}
              className="underline underline-offset-2 hover:text-[#497B00] dark:hover:text-[#9CE800] cursor-pointer"
            >
              {match.leagueName}
            </button>
          </div>
        </div>
      ) : (
        <div className="rounded-xl border border-zinc-200 bg-white p-6 text-center text-xs text-zinc-500 dark:border-white/10 dark:bg-[#1E2326] dark:text-zinc-400">
          {loading ? t('Loading match & statistics...', 'Inapakia mechi na takwimu...') : t('Match unavailable', 'Mechi haipatikani')}
        </div>
      )}

      {/* Stats Header Bar + H2H Expandable Panel (Screenshot 3) */}
      {match && (
        <section className="rounded-xl border border-zinc-200 bg-white dark:border-white/10 dark:bg-[#171A1D] overflow-hidden">
          <div className="flex items-center justify-between px-3.5 py-2.5 border-b border-zinc-200 dark:border-white/10">
            <span className="text-xs font-bold text-zinc-600 dark:text-zinc-300">
              {t('Stats', 'Takwimu')}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setStatsOpen(true);
                  setStatsTab('stats');
                }}
                className="inline-flex items-center gap-1.5 rounded-full border border-zinc-300 bg-zinc-100 px-3 py-1 text-[11px] font-bold text-zinc-800 hover:border-[#9CE800] dark:border-white/15 dark:bg-[#252A2D] dark:text-zinc-200 cursor-pointer"
              >
                <span>{t('Full', 'Kamili')}</span>
                <BarChart2 className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setStatsOpen((v) => !v)}
                className={`inline-flex items-center gap-1 rounded-full border px-3 py-1 text-[11px] font-black transition-colors cursor-pointer ${
                  statsOpen
                    ? 'border-[#9CE800] bg-[#45630A]/80 text-[#9CE800]'
                    : 'border-zinc-300 bg-zinc-100 text-zinc-800 dark:border-white/15 dark:bg-[#252A2D] dark:text-zinc-200'
                }`}
              >
                <span>H2H</span>
                <ChevronDown
                  className={`h-3.5 w-3.5 transition-transform ${statsOpen ? 'rotate-180' : ''}`}
                />
              </button>
            </div>
          </div>

          {statsOpen && (
            <div className="space-y-3.5 p-3.5">
              {/* Sub-tabs: Head to Head | Form | Match Stats | Previous Matches */}
              <div className="flex items-center gap-4 overflow-x-auto border-b border-zinc-200 dark:border-white/10 text-xs">
                {(
                  [
                    ['h2h', t('Head to Head', 'Kichwa kwa kichwa')],
                    ['form', t('Form', 'Fomu')],
                    ['stats', t('Match Stats', 'Takwimu za mechi')],
                    ['previous', t('Previous Matches', 'Mechi zilizopita')],
                  ] as const
                ).map(([key, lbl]) => {
                  const active = statsTab === key;
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setStatsTab(key)}
                      className={`relative pb-2.5 font-bold whitespace-nowrap cursor-pointer ${
                        active
                          ? 'text-zinc-900 dark:text-white'
                          : 'text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white'
                      }`}
                    >
                      <span>{lbl}</span>
                      {active && (
                        <span className="absolute inset-x-0 bottom-0 h-[2px] bg-[#9CE800]" />
                      )}
                    </button>
                  );
                })}
              </div>

              {/* TAB 1: HEAD TO HEAD (Exact Screenshot 3 Layout) */}
              {statsTab === 'h2h' && (
                <div className="space-y-4">
                  {/* Win Probability Header + 1/2 Pager */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between text-[11px] font-extrabold uppercase tracking-wide text-zinc-500 dark:text-zinc-400">
                      <span className="w-10" />
                      <span>
                        {probSlide === 0
                          ? t('WIN PROBABILITY', 'UWEZEKANO WA USHINDI')
                          : t('PREVIOUS H2H RESULTS', 'MATOKEO YA HAPO AWALI')}
                      </span>
                      <div className="flex items-center gap-1.5 font-mono-num">
                        <button
                          type="button"
                          onClick={() => setProbSlide((s) => (s === 0 ? 1 : 0))}
                          className="p-0.5 hover:text-zinc-900 dark:hover:text-white cursor-pointer"
                          aria-label="Previous slide"
                        >
                          <ChevronLeft className="h-3.5 w-3.5" />
                        </button>
                        <span>{probSlide + 1}/2</span>
                        <button
                          type="button"
                          onClick={() => setProbSlide((s) => (s === 0 ? 1 : 0))}
                          className="p-0.5 hover:text-zinc-900 dark:hover:text-white cursor-pointer"
                          aria-label="Next slide"
                        >
                          <ChevronRight className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>

                    {probSlide === 0 ? (
                      <div className="space-y-1.5">
                        <div className="flex items-end justify-between font-mono-num">
                          <div>
                            <div className="text-lg font-black text-[#497B00] dark:text-[#9CE800] leading-none">
                              {winProb.homePct}
                              <span className="text-xs font-bold">%</span>
                            </div>
                            <div className="text-[10px] font-bold uppercase text-zinc-400 mt-0.5">
                              {match.home.shortName}
                            </div>
                          </div>

                          {winProb.drawPct > 0 && (
                            <div className="text-center">
                              <div className="text-sm font-black text-zinc-600 dark:text-zinc-300 leading-none">
                                {winProb.drawPct}
                                <span className="text-[11px] font-bold">%</span>
                              </div>
                              <div className="text-[10px] font-bold uppercase text-zinc-400 mt-0.5">
                                {t('DRAW', 'SARE')}
                              </div>
                            </div>
                          )}

                          <div className="text-right">
                            <div className="text-lg font-black text-[#FF7A00] leading-none">
                              {winProb.awayPct}
                              <span className="text-xs font-bold">%</span>
                            </div>
                            <div className="text-[10px] font-bold uppercase text-zinc-400 mt-0.5">
                              {match.away.shortName}
                            </div>
                          </div>
                        </div>

                        {/* Tri-Color Progress Bar */}
                        <div className="flex h-1.5 w-full gap-1 overflow-hidden rounded-full">
                          <div
                            className="h-full bg-[#9CE800] rounded-full"
                            style={{ width: `${winProb.homePct}%` }}
                          />
                          {winProb.drawPct > 0 && (
                            <div
                              className="h-full bg-zinc-400 dark:bg-zinc-600 rounded-full"
                              style={{ width: `${winProb.drawPct}%` }}
                            />
                          )}
                          <div
                            className="h-full bg-[#FF7A00] rounded-full flex-1"
                            style={{ width: `${winProb.awayPct}%` }}
                          />
                        </div>
                      </div>
                    ) : (
                      <div className="space-y-1.5">
                        {(insights?.h2hMatches ?? []).slice(0, 4).map((hm, idx) => (
                          <div
                            key={idx}
                            className="flex items-center justify-between rounded-lg bg-[#F4F5F0] px-3 py-2 text-xs dark:bg-[#1E2326]"
                          >
                            <span className="font-mono-num text-[11px] text-zinc-400 w-12 shrink-0">
                              {hm.dateLabel}
                            </span>
                            <span className="truncate flex-1 font-semibold text-zinc-900 dark:text-white">
                              {hm.homeName} - {hm.awayName}
                            </span>
                            <span className="font-mono-num font-black text-[#497B00] dark:text-[#9CE800] pl-2 shrink-0">
                              {hm.homeScore}:{hm.awayScore}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* PREVIOUS MEETINGS (Screenshot 3: 3-column WINS / DRAWS / WINS grid) */}
                  <div className="space-y-2">
                    <div className="text-center text-[11px] font-extrabold uppercase tracking-wide text-zinc-500 dark:text-zinc-400">
                      {t('PREVIOUS MEETINGS', 'MIKUTANO YA HAPO AWALI')}
                    </div>

                    <div className="grid grid-cols-3 divide-x divide-zinc-200 rounded-lg border border-zinc-200 bg-[#F4F5F0] dark:divide-white/10 dark:border-white/10 dark:bg-[#1E2326]">
                      <div className="py-3 text-center">
                        <div className="font-mono-num text-xl font-black text-[#497B00] dark:text-[#9CE800]">
                          {h2hSummary.homeWins}
                        </div>
                        <div className="text-[10px] font-bold uppercase text-zinc-400 mt-0.5">
                          {t('WINS', 'KUSHINDA')}
                        </div>
                      </div>
                      <div className="py-3 text-center">
                        <div className="font-mono-num text-xl font-black text-zinc-700 dark:text-zinc-300">
                          {h2hSummary.draws}
                        </div>
                        <div className="text-[10px] font-bold uppercase text-zinc-400 mt-0.5">
                          {t('DRAWS', 'SARE')}
                        </div>
                      </div>
                      <div className="py-3 text-center">
                        <div className="font-mono-num text-xl font-black text-[#FF7A00]">
                          {h2hSummary.awayWins}
                        </div>
                        <div className="text-[10px] font-bold uppercase text-zinc-400 mt-0.5">
                          {t('WINS', 'KUSHINDA')}
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* TAB 2: FORM */}
              {statsTab === 'form' && insights && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {(
                    [
                      {
                        name: match.home.name,
                        form: insights.homeForm,
                        recent: insights.homeRecentMatches,
                      },
                      {
                        name: match.away.name,
                        form: insights.awayForm,
                        recent: insights.awayRecentMatches,
                      },
                    ] as const
                  ).map((side) => (
                    <div
                      key={side.name}
                      className="rounded-lg border border-zinc-200 bg-[#F4F5F0] p-3 space-y-2.5 dark:border-white/10 dark:bg-[#1E2326]"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-black text-zinc-900 dark:text-white truncate">
                          {side.name}
                        </span>
                        <div className="flex items-center gap-1">
                          {side.form.map((f, idx) => (
                            <span
                              key={idx}
                              className={`flex h-5 w-5 items-center justify-center rounded text-[10px] font-black ${formBadgeClass(f)}`}
                            >
                              {f}
                            </span>
                          ))}
                        </div>
                      </div>

                      <div className="space-y-1.5">
                        {side.recent.slice(0, 5).map((rm, idx) => (
                          <div
                            key={`${rm.matchId}_${idx}`}
                            className="flex items-center justify-between text-[11px]"
                          >
                            <span className="truncate text-zinc-600 dark:text-zinc-300">
                              {rm.isHome ? 'vs' : '@'} {rm.opponentName}
                            </span>
                            <span className="font-mono-num font-bold text-zinc-900 dark:text-white shrink-0 pl-2">
                              {rm.goalsFor}:{rm.goalsAgainst}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* TAB 3: MATCH STATS / TIMELINE */}
              {statsTab === 'stats' && (
                <div className="space-y-3">
                  {match.stats ? (
                    <div className="space-y-2.5">
                      {Object.entries(match.stats).map(([k, [hv, av]]) => {
                        const total = Math.max(1, hv + av);
                        const pct = Math.round((hv / total) * 100);
                        return (
                          <div key={k} className="space-y-1">
                            <div className="flex items-center justify-between text-xs font-mono-num">
                              <span className="font-bold text-zinc-900 dark:text-white">{hv}</span>
                              <span className="capitalize font-sans text-zinc-500 dark:text-zinc-400">
                                {k.replace(/_/g, ' ')}
                              </span>
                              <span className="font-bold text-zinc-900 dark:text-white">{av}</span>
                            </div>
                            <div className="h-1.5 rounded-full bg-zinc-200 dark:bg-white/10 overflow-hidden flex">
                              <div className="bg-[#9CE800] h-full" style={{ width: `${pct}%` }} />
                              <div className="bg-[#FF7A00] h-full flex-1" />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="grid grid-cols-3 gap-2 rounded-lg bg-[#F4F5F0] p-3 text-center text-xs dark:bg-[#1E2326]">
                      <div>
                        <div className="font-mono-num text-base font-black text-[#497B00] dark:text-[#9CE800]">
                          {match.home.rating}
                        </div>
                        <div className="text-[10px] text-zinc-400 uppercase">{match.home.shortName} OVR</div>
                      </div>
                      <div>
                        <div className="font-mono-num text-xs font-bold text-zinc-400">VS</div>
                        <div className="text-[10px] text-zinc-400">{match.home.formation || '4-3-3'}</div>
                      </div>
                      <div>
                        <div className="font-mono-num text-base font-black text-[#FF7A00]">
                          {match.away.rating}
                        </div>
                        <div className="text-[10px] text-zinc-400 uppercase">{match.away.shortName} OVR</div>
                      </div>
                    </div>
                  )}

                  {match.events.length > 0 && (
                    <div className="max-h-44 overflow-y-auto space-y-1 border-t border-zinc-200 pt-2 dark:border-white/10">
                      {[...match.events].reverse().map((ev, i) => (
                        <div key={i} className="flex items-start gap-2 text-[11px]">
                          <span className="font-mono-num font-black text-[#497B00] dark:text-[#9CE800] w-9 shrink-0">
                            {ev.c}
                          </span>
                          <span className="text-zinc-700 dark:text-zinc-300">
                            {formatEventLine(ev, match.home.name, match.away.name)}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* TAB 4: PREVIOUS MATCHES (Recent Results & H2H Meetings) */}
              {statsTab === 'previous' && insights && (
                <div className="space-y-3">
                  <div className="space-y-1.5">
                    <div className="text-[11px] font-extrabold uppercase text-zinc-500 dark:text-zinc-400">
                      {t('Head-to-Head History', 'Historia ya Kukutana')}
                    </div>
                    {insights.h2hMatches.map((hm, idx) => (
                      <div
                        key={idx}
                        className="flex items-center justify-between rounded-lg bg-[#F4F5F0] px-3 py-2 text-xs dark:bg-[#1E2326]"
                      >
                        <span className="font-mono-num text-[11px] text-zinc-400 w-12 shrink-0">
                          {hm.dateLabel}
                        </span>
                        <span className="truncate flex-1 font-semibold text-zinc-900 dark:text-white">
                          {hm.homeName} - {hm.awayName}
                        </span>
                        <span className="font-mono-num font-black text-[#497B00] dark:text-[#9CE800] pl-2 shrink-0">
                          {hm.homeScore}:{hm.awayScore}
                        </span>
                      </div>
                    ))}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {(
                      [
                        { name: match.home.name, list: insights.homeRecentMatches },
                        { name: match.away.name, list: insights.awayRecentMatches },
                      ] as const
                    ).map((team) => (
                      <div
                        key={team.name}
                        className="rounded-lg bg-[#F4F5F0] p-2.5 space-y-1.5 dark:bg-[#1E2326]"
                      >
                        <div className="text-[11px] font-black text-zinc-900 dark:text-white truncate">
                          {team.name}
                        </div>
                        {team.list.map((rm, idx) => (
                          <div
                            key={`${rm.matchId}_${idx}`}
                            className="flex items-center justify-between text-[11px] gap-2"
                          >
                            <span
                              className={`inline-flex h-4 w-4 shrink-0 items-center justify-center rounded text-[9px] font-black ${formBadgeClass(rm.result)}`}
                            >
                              {rm.result}
                            </span>
                            <span className="truncate flex-1 text-zinc-600 dark:text-zinc-300">
                              {rm.isHome ? 'vs' : '@'} {rm.opponentName}
                            </span>
                            <span className="font-mono-num font-bold text-zinc-900 dark:text-white shrink-0">
                              {rm.goalsFor}:{rm.goalsAgainst}
                            </span>
                          </div>
                        ))}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Disclaimer line matching Screenshot 3 */}
              <p className="border-t border-zinc-200 pt-2.5 text-[11px] italic text-zinc-500 dark:border-white/10 dark:text-zinc-400">
                {t(
                  'Stats are for reference only, VieBet cannot guarantee their accuracy.',
                  'Takwimu ni za marejeleo pekee, VieBet haiwezi kuthibitisha usahihi wake.',
                )}
              </p>
            </div>
          )}
        </section>
      )}

      {/* Market Filter Strip (Screenshot 3: 🔍 | ALL | POPULAR (N) | GOALS (N) | HALVES (N) | ⏳) */}
      {match && (
        <section className="space-y-2.5">
          <div className="flex items-center justify-between gap-2 border-b border-zinc-200 bg-white px-2 rounded-t-xl dark:border-white/10 dark:bg-[#171A1D]">
            <div className="flex items-center gap-4 overflow-x-auto">
              <button
                type="button"
                onClick={() => setSearchOpen((v) => !v)}
                className={`py-2.5 text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white cursor-pointer ${
                  searchOpen ? 'text-[#497B00] dark:text-[#9CE800]' : ''
                }`}
                aria-label={t('Search markets', 'Tafuta masoko')}
              >
                <Search className="h-4 w-4" />
              </button>

              {(
                [
                  { id: 'all' as const, label: t('ALL', 'ZOTE'), count: null },
                  { id: 'popular' as const, label: t('POPULAR', 'MAARUFU'), count: categoryCounts.popular },
                  { id: 'goals' as const, label: t('GOALS', 'MAGOLI'), count: categoryCounts.goals },
                  { id: 'halves' as const, label: t('HALVES', 'NUSU'), count: categoryCounts.halves },
                  { id: 'more' as const, label: t('MORE', 'ZAIDI'), count: categoryCounts.more },
                ]
              ).map((tabItem) => {
                const active = marketTab === tabItem.id;
                return (
                  <button
                    key={tabItem.id}
                    type="button"
                    onClick={() => setMarketTab(tabItem.id)}
                    className={`relative flex items-center gap-1.5 py-2.5 text-xs font-extrabold whitespace-nowrap cursor-pointer ${
                      active
                        ? 'text-zinc-900 dark:text-white'
                        : 'text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white'
                    }`}
                  >
                    <span>{tabItem.label}</span>
                    {tabItem.count !== null && (
                      <span className="rounded bg-zinc-200 px-1.5 py-0.5 font-mono text-[10px] font-bold text-zinc-700 dark:bg-[#2B3135] dark:text-zinc-300">
                        {tabItem.count}
                      </span>
                    )}
                    {active && (
                      <span className="absolute inset-x-0 bottom-0 h-[2.5px] bg-[#9CE800]" />
                    )}
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => setCollapsedGroups({})}
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-zinc-100 text-zinc-500 hover:text-zinc-900 dark:bg-[#252A2D] dark:text-zinc-300 cursor-pointer"
              title={t('Expand all markets', 'Fungua masoko yote')}
            >
              <Clock className="h-4 w-4" />
            </button>
          </div>

          {searchOpen && (
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-3 top-2.5" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={t('Filter markets (e.g. 1UP, GG, Over 2.5)...', 'Tafuta soko...')}
                className="w-full pl-9 pr-3 py-2 rounded-xl bg-white dark:bg-[#1E2326] border border-zinc-200 dark:border-white/10 text-xs text-zinc-900 dark:text-white focus:outline-none focus:border-[#9CE800]"
              />
            </div>
          )}

          {match.status === 'finished' && (
            <div className="px-3.5 py-2.5 rounded-xl bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 text-xs font-semibold text-amber-800 dark:text-amber-300">
              {t(
                'Match finished — markets shown for reference only.',
                'Mechi imemalizika — masoko yanaonyeshwa kwa marejeleo pekee.',
              )}
            </div>
          )}

          {/* Accordion Market Cards (Screenshot 3: ^ 1X2 | Full Time (i) + [1 | X | 2]) */}
          <div className="space-y-2.5">
            {filteredMarkets.map((group: MarketGroup) => {
              const collapsed = Boolean(collapsedGroups[group.key]);
              const colClass =
                group.outcomes.length === 2
                  ? 'grid-cols-2'
                  : group.outcomes.length <= 3
                    ? 'grid-cols-3'
                    : 'grid-cols-2 sm:grid-cols-3';

              return (
                <div
                  key={group.key}
                  className="rounded-xl border border-zinc-200 bg-white dark:border-white/10 dark:bg-[#1E2326] overflow-hidden"
                >
                  <button
                    type="button"
                    onClick={() =>
                      setCollapsedGroups((prev) => ({
                        ...prev,
                        [group.key]: !prev[group.key],
                      }))
                    }
                    className="flex w-full items-center justify-between px-3.5 py-3 text-left text-xs font-extrabold text-zinc-900 dark:text-white cursor-pointer"
                  >
                    <span className="flex items-center gap-2">
                      <ChevronDown
                        className={`h-4 w-4 text-zinc-400 transition-transform ${
                          collapsed ? '-rotate-90' : 'rotate-180'
                        }`}
                      />
                      <span>{group.label}</span>
                      <Info className="h-3.5 w-3.5 text-zinc-400" />
                    </span>
                    <span className="text-[10px] font-bold text-zinc-400">{group.category}</span>
                  </button>

                  {!collapsed && (
                    <div className={`grid ${colClass} gap-2 px-3.5 pb-3.5`}>
                      {group.outcomes.map((o) => {
                        const selId = `${match.matchId}::${group.key}::${o.key}`;
                        const active = selectedKeys.has(selId);
                        const disabled = match.status === 'finished';
                        const isHot = o.odds <= 1.75;

                        return (
                          <button
                            key={o.key}
                            type="button"
                            disabled={disabled}
                            onClick={() =>
                              onToggleSelection({
                                matchId: match.matchId,
                                leagueId: match.leagueId,
                                leagueName: match.leagueName,
                                sport: match.sport,
                                matchLabel: `${match.home.name} vs ${match.away.name}`,
                                marketKey: group.key,
                                marketLabel: group.label,
                                selectionKey: o.key,
                                selectionLabel: o.label,
                                odds: o.odds,
                              })
                            }
                            className={`flex items-center justify-between gap-2 rounded-lg border px-3 py-2.5 text-xs transition active:scale-95 ${
                              disabled
                                ? 'border-zinc-200 bg-zinc-100 text-zinc-400 dark:border-white/5 dark:bg-[#14171A] dark:text-zinc-600 cursor-not-allowed'
                                : active
                                  ? 'border-[#88CC00] bg-[#9CE800] text-[#1B2023] font-black cursor-pointer'
                                  : 'border-zinc-300 bg-[#F4F5F0] text-zinc-900 hover:border-[#9CE800] dark:border-white/15 dark:bg-[#14171A] dark:text-white cursor-pointer'
                            }`}
                          >
                            <span
                              className={`truncate font-semibold ${
                                active ? 'text-[#1B2023]' : 'text-zinc-500 dark:text-zinc-400'
                              }`}
                            >
                              {o.label}
                            </span>
                            <span className="inline-flex items-center gap-1 font-mono-num font-black shrink-0">
                              {isHot && !active && (
                                <Flame className="h-3 w-3 text-amber-500" />
                              )}
                              <span>{o.odds.toFixed(2)}</span>
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
