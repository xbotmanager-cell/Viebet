import { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  BarChart2,
  Calendar,
  Cherry,
  ChevronDown,
  ChevronRight,
  Clock,
  Flame,
  Globe,
  Home,
  MonitorPlay,
  Search,
  ShieldCheck,
  Trophy,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { SPORTS_META } from '../lib/catalog';
import type { SportKey } from '../lib/sim/types';
import type {
  AppTab,
  BetRecord,
  BetSelectionItem,
  LeagueSummary,
  PublicMatch,
  StandingRow,
  WeekDateSlot,
} from '../types/viebet';
import { BetslipPanel } from './BetslipPanel';
import { MatchCenterModal } from './MatchCenterModal';
import { TeamCrest } from './TeamCrest';

type QuickMarketTab = '1x2' | 'oneUp' | 'twoUp' | 'btts' | 'total' | 'dc';
type FilterPopover = 'none' | 'sport' | 'league' | 'market' | 'date';

interface SportsbookViewProps {
  mode: 'sports' | 'live';
  leagues: LeagueSummary[];
  weekDates: WeekDateSlot[];
  selectedSport: 'all' | SportKey;
  onSelectSport: (sport: 'all' | SportKey) => void;
  selectedDate: string;
  onSelectDate: (date: string) => void;
  matches: PublicMatch[];
  selections: BetSelectionItem[];
  onToggleSelection: (item: BetSelectionItem) => void;
  onReplaceSelections: (items: BetSelectionItem[]) => void;
  onRemoveSelection: (matchId: string, marketKey: string, selectionKey: string) => void;
  onClearSlip: () => void;
  onOpenWallet: (tab?: 'deposit' | 'withdraw') => void;
  onSwitchToCrash: () => void;
  onNavigate?: (tab: AppTab) => void;
  onShareBet?: (bet: BetRecord) => void;
  onOpenMyBets?: () => void;
  onViewPlacedBet?: (bet: BetRecord) => void;
  drawerOpen: boolean;
  onCloseDrawer: () => void;
  mobileSlipOpen: boolean;
  onCloseMobileSlip: () => void;
}

function sportEmoji(sport: SportKey | 'all') {
  switch (sport) {
    case 'football':
      return '⚽';
    case 'basketball':
      return '🏀';
    case 'tennis':
      return '🎾';
    case 'esports':
      return '🎮';
    case 'table-tennis':
      return '🏓';
    case 'ice-hockey':
      return '🏒';
    case 'cricket':
      return '🏏';
    case 'volleyball':
      return '🏐';
    case 'boxing':
    case 'mma':
      return '🥊';
    default:
      return '🏆';
  }
}

export function SportsbookView({
  mode,
  leagues,
  weekDates,
  selectedSport,
  onSelectSport,
  selectedDate,
  onSelectDate,
  matches,
  selections,
  onToggleSelection,
  onReplaceSelections,
  onRemoveSelection,
  onClearSlip,
  onOpenWallet,
  onSwitchToCrash,
  onNavigate,
  onShareBet,
  onOpenMyBets,
  onViewPlacedBet,
  drawerOpen,
  onCloseDrawer,
  mobileSlipOpen,
  onCloseMobileSlip,
}: SportsbookViewProps) {
  const { isAdmin, jackpots } = useAuth();
  const { lang, t } = useLanguage();

  const [selectedLeagueId, setSelectedLeagueId] = useState<string | null>(null);
  const [selectedCountry, setSelectedCountry] = useState<string | null>(null);
  const [leagueSearch, setLeagueSearch] = useState('');
  const [leagueTab, setLeagueTab] = useState<'fixtures' | 'standings' | 'records'>('fixtures');
  const [leagueDetail, setLeagueDetail] = useState<{
    standings: StandingRow[];
    matches: PublicMatch[];
  } | null>(null);
  const [loadingLeague, setLoadingLeague] = useState(false);
  const [activeMatchId, setActiveMatchId] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<'upcoming' | 'live' | 'all' | 'finished'>(
    mode === 'live' ? 'live' : 'upcoming',
  );
  const [popularOnly, setPopularOnly] = useState(false);
  const [marketFilter, setMarketFilter] = useState<QuickMarketTab>('1x2');
  const [showUpToggle, setShowUpToggle] = useState(false);
  const [openFilter, setOpenFilter] = useState<FilterPopover>('none');
  const [pendingDate, setPendingDate] = useState<string>(selectedDate);
  const [drawerLeaguesOpen, setDrawerLeaguesOpen] = useState(true);
  const [drawerCountriesOpen, setDrawerCountriesOpen] = useState(true);

  useEffect(() => {
    setPendingDate(selectedDate);
  }, [selectedDate]);

  useEffect(() => {
    setStatusFilter(mode === 'live' ? 'live' : 'upcoming');
    setPopularOnly(false);
    setActiveMatchId(null);
  }, [mode]);

  useEffect(() => {
    if (!selectedLeagueId) {
      setLeagueDetail(null);
      return;
    }
    let active = true;
    setLoadingLeague(true);
    const load = async () => {
      try {
        const qs = selectedDate !== 'all' ? `?date=${encodeURIComponent(selectedDate)}` : '';
        const res = await fetch(`/api/leagues/${encodeURIComponent(selectedLeagueId)}${qs}`);
        if (!res.ok) return;
        const data = await res.json();
        if (active) setLeagueDetail({ standings: data.standings, matches: data.matches });
      } finally {
        if (active) setLoadingLeague(false);
      }
    };
    void load();
    const id = setInterval(load, 4000);
    return () => {
      active = false;
      clearInterval(id);
    };
  }, [selectedLeagueId, selectedDate]);

  const selectedKeys = useMemo(
    () => new Set(selections.map((s) => `${s.matchId}::${s.marketKey}::${s.selectionKey}`)),
    [selections],
  );

  const sportCounts = useMemo(() => {
    const map: Record<string, number> = { all: 0 };
    if (selectedSport === 'all') {
      for (const m of matches) {
        if (statusFilter !== 'all' && m.status !== statusFilter) continue;
        map.all = (map.all || 0) + 1;
        map[m.sport] = (map[m.sport] || 0) + 1;
      }
      return map;
    }
    for (const l of leagues) {
      const c =
        statusFilter === 'live'
          ? l.liveCount
          : statusFilter === 'upcoming'
            ? l.upcomingCount
            : l.liveCount + l.upcomingCount;
      map.all = (map.all || 0) + c;
      map[l.sport] = (map[l.sport] || 0) + c;
    }
    return map;
  }, [leagues, matches, selectedSport, statusFilter]);

  const upcomingCount = useMemo(
    () => matches.filter((m) => m.status === 'upcoming').length,
    [matches],
  );
  const liveCount = useMemo(
    () => matches.filter((m) => m.status === 'live').length,
    [matches],
  );

  const visibleLeagues = useMemo(() => {
    const q = leagueSearch.trim().toLowerCase();
    return leagues.filter((l) => {
      if (selectedSport !== 'all' && l.sport !== selectedSport) return false;
      if (selectedCountry && l.country !== selectedCountry) return false;
      if (q && !l.name.toLowerCase().includes(q) && !l.country.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [leagues, selectedSport, selectedCountry, leagueSearch]);

  const popularCountries = useMemo(() => {
    const counts = new Map<string, number>();
    for (const l of leagues) {
      if (selectedSport !== 'all' && l.sport !== selectedSport) continue;
      counts.set(l.country, (counts.get(l.country) ?? 0) + (l.upcomingCount || 1));
    }
    return Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 10);
  }, [leagues, selectedSport]);

  const countryByLeagueId = useMemo(() => {
    const m = new Map<string, string>();
    for (const l of leagues) m.set(l.id, l.country);
    return m;
  }, [leagues]);

  const weekDateMap = useMemo(() => {
    const map = new Map<string, WeekDateSlot>();
    for (const d of weekDates) map.set(d.date, d);
    return map;
  }, [weekDates]);

  const totalWeekMatches = useMemo(
    () => weekDates.reduce((sum, d) => sum + (d.matchCount || 0), 0),
    [weekDates],
  );

  const displayedMatches = useMemo(() => {
    const source = selectedLeagueId && leagueDetail ? leagueDetail.matches : matches;
    return source
      .filter((m) => {
        if (!selectedLeagueId && selectedSport !== 'all' && m.sport !== selectedSport) return false;
        if (selectedCountry && countryByLeagueId.get(m.leagueId) !== selectedCountry) return false;
        if (statusFilter !== 'all' && m.status !== statusFilter) return false;
        if (popularOnly && m.sport !== 'football' && m.sport !== 'basketball' && m.sport !== 'tennis') {
          return false;
        }
        return true;
      })
      .sort((a, b) => {
        const order = (s: PublicMatch['status']) => (s === 'upcoming' ? 0 : s === 'live' ? 1 : 2);
        return order(a.status) - order(b.status) || a.kickoffAt - b.kickoffAt;
      })
      .slice(0, 220);
  }, [
    selectedLeagueId,
    leagueDetail,
    matches,
    selectedSport,
    selectedCountry,
    countryByLeagueId,
    statusFilter,
    popularOnly,
  ]);

  const selectedLeagueObj = leagues.find((l) => l.id === selectedLeagueId) || null;
  const activeSportLabel =
    selectedSport === 'all'
      ? t('All Sports', 'Michezo Yote')
      : SPORTS_META.find((s) => s.key === selectedSport)?.label || selectedSport;

  const marketOptions: { id: QuickMarketTab; label: string }[] = [
    { id: '1x2', label: '1X2' },
    { id: 'oneUp', label: '1UP' },
    { id: 'twoUp', label: '2UP' },
    { id: 'btts', label: 'GG / NG' },
    { id: 'total', label: 'Over / Under' },
    { id: 'dc', label: 'Double Chance' },
  ];

  const activeMarketLabel =
    marketOptions.find((m) => m.id === marketFilter)?.label || 'Markets';

  /* Desktop A-Z Sidebar */
  const sidebarContent = (
    <div className="bg-white dark:bg-[#171B1E] border border-[#E2E5DF] dark:border-white/10 rounded-lg overflow-hidden shadow-sm">
      <div className="px-3.5 py-2.5 bg-[#252A2D] dark:bg-[#1D2226] text-white flex items-center justify-between">
        <span className="text-xs font-extrabold tracking-wide uppercase">
          {t('Leagues', 'Ligi')} ({visibleLeagues.length})
        </span>
        {(selectedLeagueId || selectedCountry) && (
          <button
            type="button"
            onClick={() => {
              setSelectedLeagueId(null);
              setSelectedCountry(null);
            }}
            className="text-xs font-bold text-[#9CE800] hover:underline cursor-pointer"
          >
            {t('All', 'Zote')}
          </button>
        )}
      </div>

      <div className="p-3 space-y-2.5 border-b border-[#E2E5DF] dark:border-white/10">
        <div className="relative">
          <Search className="w-3.5 h-3.5 text-[#6F7679] dark:text-slate-400 absolute left-2.5 top-2.5" />
          <input
            type="text"
            value={leagueSearch}
            onChange={(e) => setLeagueSearch(e.target.value)}
            placeholder={t(`Find ${leagues.length} leagues...`, `Tafuta ligi ${leagues.length}...`)}
            className="w-full pl-8 pr-3 py-1.5 rounded bg-[#F4F5F0] dark:bg-[#1F2428] border border-[#D4D8D2] dark:border-white/15 text-xs text-[#252A2D] dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-[#252A2D] dark:focus:border-[#9CE800]"
          />
        </div>
      </div>

      <div className="max-h-[540px] overflow-y-auto divide-y divide-[#ECEEE9] dark:divide-white/10">
        {visibleLeagues.map((l) => {
          const active = selectedLeagueId === l.id;
          return (
            <button
              key={l.id}
              type="button"
              onClick={() => {
                setSelectedLeagueId(l.id);
                setLeagueTab('fixtures');
              }}
              className={`w-full py-2.5 px-3.5 text-left flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                active
                  ? 'bg-[#E9F9C4] dark:bg-[#9CE800]/15 text-[#1B2023] dark:text-[#9CE800]'
                  : 'text-[#252A2D] dark:text-white hover:bg-[#F4F5F0] dark:hover:bg-white/5'
              }`}
            >
              <div className="min-w-0">
                <div className="text-xs font-bold truncate">{l.name}</div>
                <div className="text-[11px] text-[#6F7679] dark:text-slate-400">
                  {l.country} · {l.teamCount} {t('teams', 'timu')}
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0 font-mono-num text-[11px]">
                {l.liveCount > 0 && (
                  <span className="px-1.5 py-0.5 rounded bg-[#9CE800] text-[#1B2023] font-extrabold">
                    {l.liveCount} LIVE
                  </span>
                )}
                <span className="text-[#6F7679] dark:text-slate-400">{l.upcomingCount}</span>
                <ChevronRight className="w-3.5 h-3.5 text-[#9AA198]" />
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );

  /* BetPawa-Style Slide-Out Menu Drawer (Screenshot 1) */
  const drawerContent = (
    <div className="space-y-4 text-zinc-900 dark:text-white">
      {/* Drawer Header */}
      <div className="flex items-center justify-between">
        <span className="font-display text-2xl font-extrabold tracking-tight text-zinc-900 dark:text-white">
          vie<span className="text-[#497B00] dark:text-[#9CE800]">Bet</span>
        </span>
        <button
          type="button"
          onClick={onCloseDrawer}
          className="flex h-8 w-8 items-center justify-center rounded-full bg-zinc-200 text-zinc-700 hover:bg-zinc-300 dark:bg-[#2B3135] dark:text-white cursor-pointer"
          aria-label="Close drawer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Top Quick Navigation Tile Grid (Screenshot 1) */}
      <div className="rounded-xl bg-zinc-200/70 p-2.5 dark:bg-[#1E2326]">
        <div className="grid grid-cols-4 gap-2">
          <button
            type="button"
            onClick={() => {
              onSelectSport('football');
              setSelectedLeagueId(null);
              setSelectedCountry(null);
              setPopularOnly(false);
              setStatusFilter('upcoming');
              onCloseDrawer();
            }}
            className="flex flex-col items-center gap-1 rounded-lg p-1.5 text-center cursor-pointer hover:bg-white/60 dark:hover:bg-white/5"
          >
            <div className="flex h-11 w-full items-center justify-center rounded-lg bg-white text-zinc-600 dark:bg-[#2B3135] dark:text-zinc-300">
              <Home className="h-4 w-4" />
            </div>
            <span className="text-[10px] font-bold">{t('Home', 'Mwanzo')}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setStatusFilter('upcoming');
              setPopularOnly(false);
              onNavigate?.('sports');
              onCloseDrawer();
            }}
            className="relative flex flex-col items-center gap-1 rounded-lg p-1.5 text-center cursor-pointer"
          >
            <span className="absolute right-0.5 top-0.5 rounded-full bg-[#9CE800] px-1.5 py-0.2 font-mono text-[9px] font-black text-[#1B2023]">
              {upcomingCount}
            </span>
            <div
              className={`flex h-11 w-full items-center justify-center rounded-lg border ${
                statusFilter === 'upcoming'
                  ? 'border-[#9CE800] bg-[#45630A]/80 text-[#9CE800]'
                  : 'border-transparent bg-white text-zinc-600 dark:bg-[#2B3135] dark:text-zinc-300'
              }`}
            >
              <Clock className="h-4 w-4" />
            </div>
            <span
              className={`text-[10px] font-bold ${
                statusFilter === 'upcoming' ? 'text-[#497B00] dark:text-[#9CE800]' : ''
              }`}
            >
              {t('Sports', 'Michezo')}
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              setStatusFilter('live');
              setPopularOnly(false);
              onNavigate?.('live');
              onCloseDrawer();
            }}
            className="relative flex flex-col items-center gap-1 rounded-lg p-1.5 text-center cursor-pointer hover:bg-white/60 dark:hover:bg-white/5"
          >
            {liveCount > 0 && (
              <span className="absolute right-0.5 top-0.5 rounded-full bg-[#9CE800] px-1.5 py-0.2 font-mono text-[9px] font-black text-[#1B2023]">
                {liveCount}
              </span>
            )}
            <div className="flex h-11 w-full items-center justify-center rounded-lg bg-white text-zinc-600 dark:bg-[#2B3135] dark:text-zinc-300">
              <Activity className="h-4 w-4" />
            </div>
            <span className="text-[10px] font-bold">{t('Live', 'Mubashara')}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              onSwitchToCrash();
              onCloseDrawer();
            }}
            className="flex flex-col items-center gap-1 rounded-lg p-1.5 text-center cursor-pointer hover:bg-white/60 dark:hover:bg-white/5"
          >
            <div className="flex h-11 w-full items-center justify-center rounded-lg bg-white text-zinc-600 dark:bg-[#2B3135] dark:text-zinc-300">
              <Cherry className="h-4 w-4" />
            </div>
            <span className="text-[10px] font-bold">{t('Casino', 'Kasino')}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              onSelectSport('esports');
              setStatusFilter('upcoming');
              onCloseDrawer();
            }}
            className="flex flex-col items-center gap-1 rounded-lg p-1.5 text-center cursor-pointer hover:bg-white/60 dark:hover:bg-white/5"
          >
            <div className="flex h-11 w-full items-center justify-center rounded-lg bg-white text-zinc-600 dark:bg-[#2B3135] dark:text-zinc-300">
              <MonitorPlay className="h-4 w-4" />
            </div>
            <span className="text-[10px] font-bold">Virtuals</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setPopularOnly(true);
              setStatusFilter('upcoming');
              onCloseDrawer();
            }}
            className="relative flex flex-col items-center gap-1 rounded-lg p-1.5 text-center cursor-pointer hover:bg-white/60 dark:hover:bg-white/5"
          >
            <span className="absolute right-0.5 top-0.5 rounded-full bg-[#9CE800] px-1.5 py-0.2 font-mono text-[9px] font-black text-[#1B2023]">
              68
            </span>
            <div className="flex h-11 w-full items-center justify-center rounded-lg bg-white text-zinc-600 dark:bg-[#2B3135] dark:text-zinc-300">
              <Flame className="h-4 w-4" />
            </div>
            <span className="text-[10px] font-bold">{t('Popular', 'Maarufu')}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              onNavigate?.('jackpots');
              onCloseDrawer();
            }}
            className="relative flex flex-col items-center gap-1 rounded-lg p-1.5 text-center cursor-pointer hover:bg-white/60 dark:hover:bg-white/5"
          >
            {jackpots.length > 0 && (
              <span className="absolute right-0.5 top-0.5 rounded-full bg-[#9CE800] px-1.5 py-0.2 font-mono text-[9px] font-black text-[#1B2023]">
                {jackpots.length}
              </span>
            )}
            <div className="flex h-11 w-full items-center justify-center rounded-lg bg-white text-zinc-600 dark:bg-[#2B3135] dark:text-zinc-300">
              <Trophy className="h-4 w-4" />
            </div>
            <span className="text-[10px] font-bold">Jackpots</span>
          </button>

          {isAdmin && (
            <button
              type="button"
              onClick={() => {
                onNavigate?.('admin');
                onCloseDrawer();
              }}
              className="flex flex-col items-center gap-1 rounded-lg p-1.5 text-center cursor-pointer hover:bg-white/60 dark:hover:bg-white/5"
            >
              <div className="flex h-11 w-full items-center justify-center rounded-lg border border-[#9CE800]/60 bg-[#9CE800]/15 text-[#497B00] dark:text-[#9CE800]">
                <ShieldCheck className="h-4 w-4" />
              </div>
              <span className="text-[10px] font-black text-[#497B00] dark:text-[#9CE800]">
                Admin
              </span>
            </button>
          )}
        </div>
      </div>

      {/* Horizontal Sport Pill Chips (Screenshot 1) */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
        {(
          [
            { key: 'football' as const, label: t('Football', 'Soka') },
            { key: 'basketball' as const, label: t('Basketball', 'Mpira wa kikapu') },
            { key: 'esports' as const, label: 'eFootball' },
            { key: 'tennis' as const, label: t('Tennis', 'Tenisi') },
            { key: 'all' as const, label: t('All Sports', 'Zote') },
          ]
        ).map((s) => {
          const active = selectedSport === s.key;
          return (
            <button
              key={s.key}
              type="button"
              onClick={() => {
                onSelectSport(s.key);
                setSelectedLeagueId(null);
              }}
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-bold whitespace-nowrap shrink-0 border transition-colors cursor-pointer ${
                active
                  ? 'border-[#9CE800] bg-[#45630A]/80 text-[#9CE800]'
                  : 'border-zinc-300 bg-white text-zinc-700 dark:border-white/15 dark:bg-[#1E2326] dark:text-zinc-200'
              }`}
            >
              <span>{sportEmoji(s.key)}</span>
              <span>{s.label}</span>
            </button>
          );
        })}
      </div>

      {/* Collapsible Leagues Card (Screenshot 1) */}
      <div className="rounded-xl border border-zinc-200 bg-white dark:border-white/10 dark:bg-[#1E2326] overflow-hidden">
        <button
          type="button"
          onClick={() => setDrawerLeaguesOpen((v) => !v)}
          className="flex w-full items-center justify-between px-4 py-3 text-xs font-black uppercase tracking-wide cursor-pointer"
        >
          <span>{t('Leagues', 'Ligi')}</span>
          <ChevronDown
            className={`h-4 w-4 text-zinc-400 transition-transform ${
              drawerLeaguesOpen ? 'rotate-180' : ''
            }`}
          />
        </button>

        {drawerLeaguesOpen && (
          <div className="divide-y divide-zinc-100 border-t border-zinc-200 dark:divide-white/5 dark:border-white/10">
            {visibleLeagues.slice(0, 10).map((l) => (
              <button
                key={l.id}
                type="button"
                onClick={() => {
                  setSelectedLeagueId(l.id);
                  setLeagueTab('fixtures');
                  onCloseDrawer();
                }}
                className="flex w-full items-center justify-between px-4 py-2.5 text-left text-xs hover:bg-zinc-50 dark:hover:bg-white/5 cursor-pointer"
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-zinc-200 text-[9px] font-black text-zinc-800 dark:bg-[#2F3539] dark:text-white">
                    {l.country.slice(0, 2).toUpperCase()}
                  </span>
                  <span className="truncate font-semibold">{l.name}</span>
                </span>
                <span className="flex items-center gap-2 shrink-0 font-mono text-[11px] text-zinc-500 dark:text-zinc-400">
                  <span>{l.upcomingCount || l.teamCount}</span>
                  <ChevronRight className="h-3.5 w-3.5" />
                </span>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Collapsible Popular Countries Card (Screenshot 1) */}
      <div className="rounded-xl border border-zinc-200 bg-white dark:border-white/10 dark:bg-[#1E2326] overflow-hidden">
        <button
          type="button"
          onClick={() => setDrawerCountriesOpen((v) => !v)}
          className="flex w-full items-center justify-between px-4 py-3 text-xs font-black uppercase tracking-wide cursor-pointer"
        >
          <span>{t('Popular Countries', 'Nchi Maarufu')}</span>
          <ChevronDown
            className={`h-4 w-4 text-zinc-400 transition-transform ${
              drawerCountriesOpen ? 'rotate-180' : ''
            }`}
          />
        </button>

        {drawerCountriesOpen && (
          <div className="divide-y divide-zinc-100 border-t border-zinc-200 dark:divide-white/5 dark:border-white/10">
            {popularCountries.map(([country, count]) => (
              <button
                key={country}
                type="button"
                onClick={() => {
                  setSelectedCountry((curr) => (curr === country ? null : country));
                  setSelectedLeagueId(null);
                  onCloseDrawer();
                }}
                className="flex w-full items-center justify-between px-4 py-2.5 text-left text-xs hover:bg-zinc-50 dark:hover:bg-white/5 cursor-pointer"
              >
                <span className="flex items-center gap-2.5">
                  <Globe className="h-4 w-4 text-zinc-400" />
                  <span className="font-semibold">{country}</span>
                </span>
                <span className="flex items-center gap-2 font-mono text-[11px] text-zinc-500 dark:text-zinc-400">
                  <span>{count}</span>
                  <ChevronRight className="h-3.5 w-3.5" />
                </span>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );

  return (
    <div className="max-w-[1440px] mx-auto px-3 sm:px-5 py-3.5 grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
      {/* Desktop Left Sidebar */}
      <aside className="hidden lg:block lg:col-span-3 sticky top-16">{sidebarContent}</aside>

      {/* Slide-out BetPawa-Style Drawer */}
      <AnimatePresence>
        {drawerOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 bg-black/65 backdrop-blur-xs flex"
            onClick={onCloseDrawer}
          >
            <motion.div
              initial={{ x: '-100%' }}
              animate={{ x: 0 }}
              exit={{ x: '-100%' }}
              transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
              onClick={(e) => e.stopPropagation()}
              className="w-[340px] max-w-[92vw] h-full bg-[#F4F5F0] dark:bg-[#121518] p-4 overflow-y-auto shadow-2xl"
            >
              {drawerContent}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Center Column */}
      <main className="lg:col-span-6 space-y-3 min-w-0">
        {activeMatchId ? (
          <MatchCenterModal
            matchId={activeMatchId}
            onClose={() => setActiveMatchId(null)}
            selectedKeys={selectedKeys}
            onToggleSelection={onToggleSelection}
            onSelectLeague={(id) => {
              setSelectedLeagueId(id);
              setLeagueTab('fixtures');
            }}
          />
        ) : (
          <>
        {/* Top Sub-Navigation Strip (Screenshot 2: UPCOMING | POPULAR | LIVE | JACKPOTS) */}
        <section className="flex items-center gap-4 overflow-x-auto border-b border-zinc-200 bg-white px-3 pt-1 rounded-t-lg dark:border-white/10 dark:bg-[#171B1E]">
          <button
            type="button"
            onClick={() => {
              setStatusFilter('upcoming');
              setPopularOnly(false);
            }}
            className={`relative flex items-center gap-1.5 py-2.5 text-xs font-extrabold uppercase whitespace-nowrap cursor-pointer ${
              statusFilter === 'upcoming' && !popularOnly
                ? 'text-[#497B00] dark:text-[#9CE800]'
                : 'text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white'
            }`}
          >
            <Clock className="w-3.5 h-3.5" />
            <span>{t('UPCOMING', 'ZIJAZO')}</span>
            {statusFilter === 'upcoming' && !popularOnly && (
              <span className="absolute inset-x-0 bottom-0 h-[2.5px] bg-[#9CE800]" />
            )}
          </button>

          <button
            type="button"
            onClick={() => {
              setStatusFilter('upcoming');
              setPopularOnly(true);
            }}
            className={`relative flex items-center gap-1.5 py-2.5 text-xs font-extrabold uppercase whitespace-nowrap cursor-pointer ${
              popularOnly
                ? 'text-[#497B00] dark:text-[#9CE800]'
                : 'text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white'
            }`}
          >
            <Flame className="w-3.5 h-3.5" />
            <span>{t('POPULAR', 'MAARUFU')}</span>
            {popularOnly && <span className="absolute inset-x-0 bottom-0 h-[2.5px] bg-[#9CE800]" />}
          </button>

          <button
            type="button"
            onClick={() => {
              setStatusFilter('live');
              setPopularOnly(false);
            }}
            className={`relative flex items-center gap-1.5 py-2.5 text-xs font-extrabold uppercase whitespace-nowrap cursor-pointer ${
              statusFilter === 'live'
                ? 'text-[#497B00] dark:text-[#9CE800]'
                : 'text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white'
            }`}
          >
            <Activity className="w-3.5 h-3.5" />
            <span>
              {t('LIVE', 'MUBASHARA')}
              {liveCount > 0 ? ` (${liveCount})` : ''}
            </span>
            {statusFilter === 'live' && (
              <span className="absolute inset-x-0 bottom-0 h-[2.5px] bg-[#9CE800]" />
            )}
          </button>

          <button
            type="button"
            onClick={() => {
              setStatusFilter('finished');
              setPopularOnly(false);
            }}
            className={`relative flex items-center gap-1.5 py-2.5 text-xs font-extrabold uppercase whitespace-nowrap cursor-pointer ${
              statusFilter === 'finished'
                ? 'text-[#497B00] dark:text-[#9CE800]'
                : 'text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white'
            }`}
          >
            <span>{t('RESULTS', 'MATOKEO')}</span>
            {statusFilter === 'finished' && (
              <span className="absolute inset-x-0 bottom-0 h-[2.5px] bg-[#9CE800]" />
            )}
          </button>

          {onNavigate && (
            <button
              type="button"
              onClick={() => onNavigate('jackpots')}
              className="relative flex items-center gap-1.5 py-2.5 text-xs font-extrabold uppercase whitespace-nowrap text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white cursor-pointer"
            >
              <Trophy className="w-3.5 h-3.5" />
              <span>JACKPOTS</span>
            </button>
          )}
        </section>

        {/* 4-Pill Filter Row (Screenshot 2: [⚽ ^] [Leagues v] [Markets v] [📅 v]) */}
        <section className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 overflow-x-auto">
              {/* 1. Sport Dropdown Pill */}
              <button
                type="button"
                onClick={() => setOpenFilter((v) => (v === 'sport' ? 'none' : 'sport'))}
                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-extrabold transition-colors whitespace-nowrap cursor-pointer ${
                  openFilter === 'sport' || selectedSport !== 'all'
                    ? 'border-[#9CE800] bg-[#45630A] text-[#9CE800]'
                    : 'border-zinc-300 bg-white text-zinc-800 dark:border-white/15 dark:bg-[#1E2326] dark:text-white'
                }`}
              >
                <span>{sportEmoji(selectedSport)}</span>
                {selectedSport !== 'all' && <span className="hidden sm:inline">{activeSportLabel}</span>}
                <ChevronDown
                  className={`h-3.5 w-3.5 transition-transform ${
                    openFilter === 'sport' ? 'rotate-180' : ''
                  }`}
                />
              </button>

              {/* 2. Leagues Dropdown Pill */}
              <button
                type="button"
                onClick={() => setOpenFilter((v) => (v === 'league' ? 'none' : 'league'))}
                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-bold transition-colors whitespace-nowrap cursor-pointer ${
                  openFilter === 'league' || selectedLeagueId || selectedCountry
                    ? 'border-[#9CE800] bg-[#9CE800]/15 text-[#497B00] dark:text-[#9CE800]'
                    : 'border-zinc-300 bg-white text-zinc-800 dark:border-white/15 dark:bg-[#1E2326] dark:text-white'
                }`}
              >
                <span className="max-w-[110px] truncate">
                  {selectedLeagueObj
                    ? selectedLeagueObj.name
                    : selectedCountry || t('Leagues', 'Ligi')}
                </span>
                <ChevronDown
                  className={`h-3.5 w-3.5 transition-transform ${
                    openFilter === 'league' ? 'rotate-180' : ''
                  }`}
                />
              </button>

              {/* 3. Markets Dropdown Pill */}
              <button
                type="button"
                onClick={() => setOpenFilter((v) => (v === 'market' ? 'none' : 'market'))}
                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-bold transition-colors whitespace-nowrap cursor-pointer ${
                  openFilter === 'market' || marketFilter !== '1x2'
                    ? 'border-[#9CE800] bg-[#9CE800]/15 text-[#497B00] dark:text-[#9CE800]'
                    : 'border-zinc-300 bg-white text-zinc-800 dark:border-white/15 dark:bg-[#1E2326] dark:text-white'
                }`}
              >
                <span>
                  {marketFilter === '1x2' ? t('Markets', 'Masoko') : activeMarketLabel}
                </span>
                <ChevronDown
                  className={`h-3.5 w-3.5 transition-transform ${
                    openFilter === 'market' ? 'rotate-180' : ''
                  }`}
                />
              </button>
            </div>

            {/* 4. Date Calendar Pill */}
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setPendingDate(selectedDate);
                  setOpenFilter((v) => (v === 'date' ? 'none' : 'date'));
                }}
                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-extrabold transition-colors cursor-pointer ${
                  openFilter === 'date' || selectedDate !== 'all'
                    ? 'border-[#9CE800] bg-[#45630A] text-[#9CE800]'
                    : 'border-zinc-300 bg-white text-zinc-800 dark:border-white/15 dark:bg-[#1E2326] dark:text-white'
                }`}
                aria-label={t('Filter by week date', 'Chuja kwa tarehe')}
              >
                <Calendar className="h-3.5 w-3.5" />
                {selectedDate !== 'all' && (
                  <span className="text-[11px] font-bold">
                    {(() => {
                      const slot = weekDateMap.get(selectedDate);
                      if (!slot) return selectedDate.slice(5);
                      return lang === 'sw'
                        ? slot.shortLabelSw || slot.shortLabel
                        : slot.label.split(' · ')[0];
                    })()}
                  </span>
                )}
                <ChevronDown
                  className={`h-3.5 w-3.5 transition-transform ${
                    openFilter === 'date' ? 'rotate-180' : ''
                  }`}
                />
              </button>
            </div>
          </div>

          {/* Expandable Sport List Panel (Exact Screenshot 2 Dropdown Style) */}
          {openFilter === 'sport' && (
            <div className="overflow-hidden rounded-xl border border-zinc-200 bg-white shadow-md dark:border-white/10 dark:bg-[#171B1E] divide-y divide-zinc-100 dark:divide-white/5">
              {(
                [
                  { key: 'football' as const, label: t('Football', 'Soka') },
                  { key: 'basketball' as const, label: t('Basketball', 'Mpira wa Kikapu') },
                  { key: 'esports' as const, label: 'eFootball' },
                  { key: 'tennis' as const, label: t('Tennis', 'Tenisi') },
                  { key: 'all' as const, label: t('All Sports', 'Michezo Yote') },
                ]
              ).map((sp) => {
                const active = selectedSport === sp.key;
                const count = sportCounts[sp.key] ?? 0;
                return (
                  <button
                    key={sp.key}
                    type="button"
                    onClick={() => {
                      onSelectSport(sp.key);
                      setSelectedLeagueId(null);
                      setOpenFilter('none');
                    }}
                    className={`flex w-full items-center justify-between px-4 py-3 text-xs font-bold transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#639400] text-white'
                        : 'text-zinc-900 hover:bg-zinc-50 dark:text-white dark:hover:bg-white/5'
                    }`}
                  >
                    <span className="flex items-center gap-2.5">
                      <span>{sportEmoji(sp.key)}</span>
                      <span>{sp.label}</span>
                    </span>
                    <span className="font-mono font-extrabold">{count}</span>
                  </button>
                );
              })}
            </div>
          )}

          {/* Expandable Leagues Selector */}
          {openFilter === 'league' && (
            <div className="rounded-xl border border-zinc-200 bg-white p-3 shadow-md dark:border-white/10 dark:bg-[#171B1E] space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="relative flex-1">
                  <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-2.5 top-2" />
                  <input
                    type="text"
                    value={leagueSearch}
                    onChange={(e) => setLeagueSearch(e.target.value)}
                    placeholder={t('Filter leagues...', 'Chuja ligi...')}
                    className="w-full pl-8 pr-3 py-1.5 rounded-lg bg-[#F4F5F0] dark:bg-[#1F2428] border border-zinc-300 dark:border-white/15 text-xs text-zinc-900 dark:text-white"
                  />
                </div>
                {(selectedLeagueId || selectedCountry) && (
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedLeagueId(null);
                      setSelectedCountry(null);
                      setOpenFilter('none');
                    }}
                    className="px-2.5 py-1.5 rounded-lg bg-[#9CE800] text-[#1B2023] text-xs font-black cursor-pointer"
                  >
                    {t('Reset', 'Zote')}
                  </button>
                )}
              </div>
              <div className="max-h-60 overflow-y-auto divide-y divide-zinc-100 dark:divide-white/5">
                {visibleLeagues.slice(0, 30).map((l) => (
                  <button
                    key={l.id}
                    type="button"
                    onClick={() => {
                      setSelectedLeagueId(l.id);
                      setLeagueTab('fixtures');
                      setOpenFilter('none');
                    }}
                    className={`flex w-full items-center justify-between px-2.5 py-2 text-xs font-bold cursor-pointer ${
                      selectedLeagueId === l.id
                        ? 'text-[#497B00] dark:text-[#9CE800]'
                        : 'text-zinc-800 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-white/5'
                    }`}
                  >
                    <span className="truncate">
                      {l.country} · {l.name}
                    </span>
                    <span className="font-mono text-[11px] text-zinc-400">{l.upcomingCount}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Expandable Markets Selector */}
          {openFilter === 'market' && (
            <div className="rounded-xl border border-zinc-200 bg-white p-2.5 shadow-md dark:border-white/10 dark:bg-[#171B1E] grid grid-cols-2 sm:grid-cols-3 gap-1.5">
              {marketOptions.map((mk) => (
                <button
                  key={mk.id}
                  type="button"
                  onClick={() => {
                    setMarketFilter(mk.id);
                    setOpenFilter('none');
                  }}
                  className={`rounded-lg px-3 py-2 text-xs font-extrabold border transition-colors cursor-pointer ${
                    marketFilter === mk.id
                      ? 'border-[#9CE800] bg-[#9CE800] text-[#1B2023]'
                      : 'border-zinc-200 bg-zinc-50 text-zinc-800 dark:border-white/10 dark:bg-[#1F2428] dark:text-zinc-200'
                  }`}
                >
                  {mk.label}
                </button>
              ))}
            </div>
          )}

          {/* Expandable 7-Day Week Date Selector (BetPawa-Style Radio List + Counts + Reset/Apply) */}
          {openFilter === 'date' && weekDates.length > 0 && (
            <div className="overflow-hidden rounded-xl border border-zinc-200 bg-white shadow-lg dark:border-white/10 dark:bg-[#171B1E]">
              <div className="divide-y divide-zinc-100 dark:divide-white/5">
                <button
                  type="button"
                  onClick={() => setPendingDate('all')}
                  className="flex w-full items-center justify-between px-4 py-3 text-left text-sm transition-colors hover:bg-zinc-50 dark:hover:bg-white/5 cursor-pointer"
                >
                  <span className="flex items-center gap-3">
                    <span
                      className={`flex h-5 w-5 items-center justify-center rounded-full border-2 ${
                        pendingDate === 'all'
                          ? 'border-[#9CE800]'
                          : 'border-zinc-400 dark:border-zinc-500'
                      }`}
                    >
                      {pendingDate === 'all' && (
                        <span className="h-2.5 w-2.5 rounded-full bg-[#9CE800]" />
                      )}
                    </span>
                    <span
                      className={`font-semibold ${
                        pendingDate === 'all'
                          ? 'text-zinc-900 dark:text-white font-bold'
                          : 'text-zinc-700 dark:text-zinc-300'
                      }`}
                    >
                      {t('All', 'Zote')}
                    </span>
                  </span>
                  <span className="font-mono-num text-xs font-semibold text-zinc-500 dark:text-zinc-400">
                    {totalWeekMatches}
                  </span>
                </button>

                {weekDates.map((d) => {
                  const active = pendingDate === d.date;
                  const dayLabel =
                    lang === 'sw'
                      ? d.shortLabelSw || d.labelSw?.split(' · ')[0] || d.shortLabel
                      : d.label.split(' · ')[0];
                  return (
                    <button
                      key={d.date}
                      type="button"
                      onClick={() => setPendingDate(d.date)}
                      className="flex w-full items-center justify-between px-4 py-3 text-left text-sm transition-colors hover:bg-zinc-50 dark:hover:bg-white/5 cursor-pointer"
                    >
                      <span className="flex items-center gap-3">
                        <span
                          className={`flex h-5 w-5 items-center justify-center rounded-full border-2 ${
                            active
                              ? 'border-[#9CE800]'
                              : 'border-zinc-400 dark:border-zinc-500'
                          }`}
                        >
                          {active && <span className="h-2.5 w-2.5 rounded-full bg-[#9CE800]" />}
                        </span>
                        <span
                          className={`font-semibold ${
                            active
                              ? 'text-zinc-900 dark:text-white font-bold'
                              : 'text-zinc-700 dark:text-zinc-300'
                          }`}
                        >
                          {dayLabel}
                        </span>
                      </span>
                      <span className="font-mono-num text-xs font-semibold text-zinc-500 dark:text-zinc-400">
                        {d.matchCount}
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="grid grid-cols-2 gap-2.5 border-t border-zinc-200 bg-zinc-50 p-3 dark:border-white/10 dark:bg-[#1E2326]">
                <button
                  type="button"
                  onClick={() => {
                    setPendingDate('all');
                    onSelectDate('all');
                    setOpenFilter('none');
                  }}
                  className="rounded-md bg-zinc-200 py-2.5 text-xs font-black uppercase tracking-wider text-zinc-800 hover:bg-zinc-300 dark:bg-[#2B3135] dark:text-white dark:hover:bg-[#353C41] cursor-pointer"
                >
                  {t('RESET', 'RUDISHA')}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onSelectDate(pendingDate);
                    setOpenFilter('none');
                  }}
                  className="rounded-md bg-[#9CE800] py-2.5 text-xs font-black uppercase tracking-wider text-[#1B2023] hover:bg-[#AAFF00] cursor-pointer"
                >
                  {t('APPLY', 'OMBA')}
                </button>
              </div>
            </div>
          )}
        </section>

        {/* BetPawa Show 1UP & 2UP Toggle Strip (Screenshot 2) */}
        <section className="flex items-center justify-between gap-3 rounded-xl border border-[#E2E5DF] bg-white px-3.5 py-2.5 shadow-xs dark:border-white/10 dark:bg-[#1E2326]">
          <span className="text-xs font-bold text-zinc-800 dark:text-white">
            {t('Show 1UP & 2UP', 'Onyesha 1UP & 2UP')}
          </span>
          <button
            type="button"
            role="switch"
            aria-checked={showUpToggle}
            onClick={() => {
              setShowUpToggle((v) => {
                const next = !v;
                if (next && marketFilter === '1x2') {
                  setMarketFilter('oneUp');
                } else if (!next && (marketFilter === 'oneUp' || marketFilter === 'twoUp')) {
                  setMarketFilter('1x2');
                }
                return next;
              });
            }}
            className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
              showUpToggle ? 'bg-[#9CE800]' : 'bg-zinc-300 dark:bg-[#3A4046]'
            }`}
          >
            <span
              className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform ${
                showUpToggle ? 'translate-x-[22px]' : 'translate-x-0.5'
              }`}
            />
          </button>
        </section>

        {/* Selected League Header */}
        {selectedLeagueObj && (
          <section className="p-3.5 rounded-lg bg-white dark:bg-[#171B1E] border border-[#E2E5DF] dark:border-white/10 space-y-3 shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-[11px] font-semibold text-[#6F7679] dark:text-slate-400">
                  {selectedLeagueObj.country} · {selectedLeagueObj.sport.toUpperCase()} · Season{' '}
                  {selectedLeagueObj.seasonNumber} · Round {selectedLeagueObj.currentRound}
                </div>
                <h2 className="text-base font-extrabold text-[#252A2D] dark:text-white flex items-center gap-1.5 mt-0.5">
                  <Trophy className="w-4 h-4 text-[#497B00] dark:text-[#9CE800]" />
                  <span>{selectedLeagueObj.name}</span>
                </h2>
              </div>
              <div className="flex items-center gap-1 p-1 rounded bg-[#F4F5F0] dark:bg-[#1F2428] border border-[#E2E5DF] dark:border-white/10">
                {(
                  [
                    ['fixtures', t('Matches', 'Mechi')],
                    ['standings', t('Standings', 'Msimamo')],
                    ['records', t('How Matches Went', 'Matokeo')],
                  ] as const
                ).map(([k, lbl]) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => setLeagueTab(k)}
                    className={`px-2.5 py-1 rounded text-xs font-bold cursor-pointer ${
                      leagueTab === k
                        ? 'bg-[#252A2D] dark:bg-[#9CE800] text-[#9CE800] dark:text-[#1B2023]'
                        : 'text-[#6F7679] dark:text-slate-300 hover:text-[#252A2D] dark:hover:text-white'
                    }`}
                  >
                    {lbl}
                  </button>
                ))}
              </div>
            </div>
          </section>
        )}

        {/* Standings Table */}
        {selectedLeagueObj && leagueTab === 'standings' && (
          <section className="bg-white dark:bg-[#171B1E] border border-[#E2E5DF] dark:border-white/10 rounded-lg overflow-hidden shadow-xs">
            {loadingLeague && !leagueDetail ? (
              <div className="p-4 space-y-2.5">
                {Array.from({ length: 8 }).map((_, i) => (
                  <div key={i} className="h-8 rounded skeleton-shimmer" />
                ))}
              </div>
            ) : leagueDetail ? (
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="bg-[#252A2D] text-white">
                    <tr>
                      <th className="py-2.5 px-3 font-bold">#</th>
                      <th className="py-2.5 px-3 font-bold">Team</th>
                      <th className="py-2.5 px-2 text-right font-bold">P</th>
                      <th className="py-2.5 px-2 text-right font-bold">W</th>
                      <th className="py-2.5 px-2 text-right font-bold">D</th>
                      <th className="py-2.5 px-2 text-right font-bold">L</th>
                      <th className="py-2.5 px-2 text-right font-bold">GF:GA</th>
                      <th className="py-2.5 px-2 text-right font-bold">GD</th>
                      <th className="py-2.5 px-2 text-right font-bold hidden sm:table-cell">Home</th>
                      <th className="py-2.5 px-2 text-right font-bold hidden sm:table-cell">Away</th>
                      <th className="py-2.5 px-3 text-right font-extrabold text-[#9CE800]">Pts</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#ECEEE9] dark:divide-white/10 font-mono-num">
                    {leagueDetail.standings.map((row, idx) => (
                      <tr key={row.teamId} className="hover:bg-[#F4F5F0] dark:hover:bg-white/5">
                        <td className="py-2 px-3 text-[#6F7679] dark:text-slate-400 font-bold">
                          {idx + 1}
                        </td>
                        <td className="py-2 px-3 font-sans">
                          <div className="flex items-center gap-2">
                            <TeamCrest shortName={row.shortName} colors={row.colors} size={20} />
                            <span className="font-bold text-[#252A2D] dark:text-white truncate max-w-[140px]">
                              {row.teamName}
                            </span>
                          </div>
                        </td>
                        <td className="py-2 px-2 text-right text-[#252A2D] dark:text-slate-200">
                          {row.played}
                        </td>
                        <td className="py-2 px-2 text-right text-[#497B00] dark:text-[#9CE800] font-bold">
                          {row.won}
                        </td>
                        <td className="py-2 px-2 text-right text-[#6F7679] dark:text-slate-400">
                          {row.drawn}
                        </td>
                        <td className="py-2 px-2 text-right text-rose-600 dark:text-rose-400">
                          {row.lost}
                        </td>
                        <td className="py-2 px-2 text-right text-[#252A2D] dark:text-slate-200">
                          {row.gf}:{row.ga}
                        </td>
                        <td className="py-2 px-2 text-right text-[#252A2D] dark:text-slate-200">
                          {row.gd > 0 ? `+${row.gd}` : row.gd}
                        </td>
                        <td className="py-2 px-2 text-right text-[#6F7679] dark:text-slate-400 hidden sm:table-cell">
                          {row.homeRecord}
                        </td>
                        <td className="py-2 px-2 text-right text-[#6F7679] dark:text-slate-400 hidden sm:table-cell">
                          {row.awayRecord}
                        </td>
                        <td className="py-2 px-3 text-right font-extrabold text-[#252A2D] dark:text-white">
                          {row.points}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : null}
          </section>
        )}

        {/* BetPawa Screenshot-Style Match Cards */}
        {(!selectedLeagueObj || leagueTab !== 'standings') && (
          <section className="space-y-2.5">
            {displayedMatches.length === 0 ? (
              <div className="rounded-xl border border-zinc-200 bg-white p-8 text-center text-xs text-[#6F7679] dark:border-white/10 dark:bg-[#171B1E] dark:text-slate-400">
                {t(
                  'No matches found for this filter. Try switching to Upcoming or All Sports.',
                  'Hakuna mechi zilizopatikana hapa. Jaribu kubadili kichujio.',
                )}
              </div>
            ) : (
              displayedMatches
                .filter((m) => (leagueTab === 'records' ? m.status === 'finished' : true))
                .map((m) => {
                  const primaryGroup =
                    marketFilter === 'oneUp'
                      ? (m.quickMarkets.oneUp ?? m.quickMarkets.main)
                      : marketFilter === 'twoUp'
                        ? (m.quickMarkets.twoUp ?? m.quickMarkets.main)
                        : marketFilter === 'btts'
                          ? (m.quickMarkets.btts ?? m.quickMarkets.main)
                          : marketFilter === 'total'
                            ? (m.quickMarkets.total ?? m.quickMarkets.main)
                            : marketFilter === 'dc'
                              ? (m.quickMarkets.dc ?? m.quickMarkets.main)
                              : m.quickMarkets.main;

                  const disabled = m.status === 'finished';
                  const countryName = countryByLeagueId.get(m.leagueId) || 'World';
                  const sportName =
                    SPORTS_META.find((s) => s.key === m.sport)?.label || m.sport;
                  const kickoffTime = new Date(m.kickoffAt).toLocaleTimeString([], {
                    hour: 'numeric',
                    minute: '2-digit',
                  });

                  const dateSlot = m.dateStr ? weekDateMap.get(m.dateStr) : undefined;
                  const friendlyDateLabel = dateSlot
                    ? lang === 'sw'
                      ? dateSlot.labelSw || dateSlot.label
                      : dateSlot.label
                    : (m.dateStr ?? '');

                  return (
                    <div
                      key={m.matchId}
                      className="rounded-xl border border-[#E2E5DF] bg-white p-3.5 shadow-xs transition hover:border-zinc-400 dark:border-white/10 dark:bg-[#1E2326] dark:hover:border-white/25 space-y-2.5"
                    >
                      {/* Row 1: Kickoff / Live Clock + Chart Stats Button */}
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span
                          className={`font-mono-num font-bold ${
                            m.status === 'live'
                              ? 'text-[#497B00] dark:text-[#9CE800]'
                              : 'text-zinc-500 dark:text-zinc-400'
                          }`}
                        >
                          {m.status === 'live'
                            ? `LIVE · ${m.clockLabel}`
                            : m.status === 'finished'
                              ? `FT · ${friendlyDateLabel}`
                              : `${kickoffTime} · ${friendlyDateLabel}`}
                        </span>

                        <button
                          type="button"
                          onClick={() => setActiveMatchId(m.matchId)}
                          className="flex h-6 w-6 items-center justify-center rounded border border-zinc-200 bg-zinc-50 text-zinc-600 hover:border-[#9CE800] dark:border-white/15 dark:bg-[#2B3135] dark:text-zinc-300 cursor-pointer"
                          title={t('Match stats & markets', 'Takwimu na masoko')}
                        >
                          <BarChart2 className="h-3.5 w-3.5" />
                        </button>
                      </div>

                      {/* Row 2: Teams Stacked + Live/FT Scores */}
                      <div
                        onClick={() => setActiveMatchId(m.matchId)}
                        className="cursor-pointer space-y-1"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <TeamCrest
                              shortName={m.home.shortName}
                              colors={m.home.colors}
                              size={16}
                            />
                            <span className="truncate text-sm font-black text-zinc-900 dark:text-white">
                              {m.home.name}
                            </span>
                          </div>
                          {m.status !== 'upcoming' && (
                            <span className="font-mono-num text-sm font-black text-[#497B00] dark:text-[#9CE800]">
                              {m.homeScore}
                            </span>
                          )}
                        </div>

                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <TeamCrest
                              shortName={m.away.shortName}
                              colors={m.away.colors}
                              size={16}
                            />
                            <span className="truncate text-sm font-black text-zinc-900 dark:text-white">
                              {m.away.name}
                            </span>
                          </div>
                          {m.status !== 'upcoming' && (
                            <span className="font-mono-num text-sm font-black text-[#497B00] dark:text-[#9CE800]">
                              {m.awayScore}
                            </span>
                          )}
                        </div>
                      </div>

                      {/* Row 3: Sport / Country / League Path (Screenshot 2) */}
                      <div className="truncate text-[11px] text-zinc-500 dark:text-zinc-400">
                        {sportName} / {countryName} / {m.leagueName}
                      </div>

                      {/* Row 4: Full-Width Bordered Odds Strip + > Chevron Button */}
                      {primaryGroup && (
                        <div className="flex items-stretch gap-1.5">
                          <div className="grid flex-1 grid-cols-3 gap-1.5">
                            {primaryGroup.outcomes.slice(0, 3).map((o) => {
                              const key = `${m.matchId}::${primaryGroup.key}::${o.key}`;
                              const active = selectedKeys.has(key);
                              const isHot = o.odds <= 1.75;
                              return (
                                <button
                                  key={o.key}
                                  type="button"
                                  disabled={disabled}
                                  onClick={() =>
                                    onToggleSelection({
                                      matchId: m.matchId,
                                      leagueId: m.leagueId,
                                      leagueName: m.leagueName,
                                      sport: m.sport,
                                      matchLabel: `${m.home.name} vs ${m.away.name}`,
                                      marketKey: primaryGroup.key,
                                      marketLabel: primaryGroup.label,
                                      selectionKey: o.key,
                                      selectionLabel: o.label,
                                      odds: o.odds,
                                    })
                                  }
                                  className={`flex items-center justify-between rounded-lg border px-2.5 py-2 text-xs transition active:scale-95 ${
                                    disabled
                                      ? 'border-zinc-200 bg-zinc-100 text-zinc-400 dark:border-white/5 dark:bg-[#14171A] dark:text-zinc-600 cursor-not-allowed'
                                      : active
                                        ? 'border-[#88CC00] bg-[#9CE800] text-[#1B2023] font-black cursor-pointer'
                                        : 'border-zinc-300 bg-[#F4F5F0] text-zinc-900 hover:border-zinc-500 dark:border-white/15 dark:bg-[#14171A] dark:text-white dark:hover:border-[#9CE800] cursor-pointer'
                                  }`}
                                >
                                  <span
                                    className={`font-semibold truncate ${
                                      active ? 'text-[#1B2023]' : 'text-zinc-500 dark:text-zinc-400'
                                    }`}
                                  >
                                    {o.key === '1'
                                      ? '1'
                                      : o.key === 'X'
                                        ? 'X'
                                        : o.key === '2'
                                          ? '2'
                                          : o.label}
                                  </span>
                                  <span className="inline-flex items-center gap-1 font-mono-num font-black">
                                    {isHot && !active && (
                                      <Flame className="h-3 w-3 text-amber-500" />
                                    )}
                                    <span>{o.odds.toFixed(2)}</span>
                                  </span>
                                </button>
                              );
                            })}
                          </div>

                          <button
                            type="button"
                            onClick={() => setActiveMatchId(m.matchId)}
                            aria-label={t('More match markets', 'Masoko zaidi')}
                            className="flex w-9 shrink-0 items-center justify-center rounded-lg border border-zinc-300 bg-[#F4F5F0] text-zinc-700 hover:border-[#9CE800] dark:border-white/15 dark:bg-[#14171A] dark:text-white cursor-pointer"
                          >
                            <ChevronRight className="h-4 w-4" />
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })
            )}
          </section>
        )}
          </>
        )}
      </main>

      {/* Right Column: Sticky Betslip */}
      <div className="lg:col-span-3">
        <BetslipPanel
          selections={selections}
          matches={matches}
          onRemoveSelection={onRemoveSelection}
          onReplaceSelections={onReplaceSelections}
          onClearSlip={onClearSlip}
          onOpenWallet={onOpenWallet}
          onShareBet={onShareBet}
          onOpenMyBets={onOpenMyBets}
          onViewPlacedBet={onViewPlacedBet}
          mobileOpen={mobileSlipOpen}
          onCloseMobile={onCloseMobileSlip}
        />
      </div>
    </div>
  );
}
