import { useCallback, useEffect, useState } from 'react';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import { AdminView } from './components/AdminView';
import { BoomOverlay } from './components/BoomOverlay';
import { CrashView } from './components/CrashView';
import { ErrorBoundary } from './components/ErrorBoundary';
import { Footer } from './components/Footer';
import { Header } from './components/Header';
import { JackpotsView } from './components/JackpotsView';
import { LegalDocsView } from './components/LegalDocsView';
import { MobileBottomBar } from './components/MobileBottomBar';
import { MyAccountView } from './components/MyAccountView';
import { MyBetsView, type MyBetsFilter } from './components/MyBetsView';
import { PredictorWebsiteView } from './components/PredictorWebsiteView';
import { PromosReferralsView } from './components/PromosReferralsView';
import { RegistrationModal } from './components/RegistrationModal';
import { ShareTicketModal } from './components/ShareTicketModal';
import { SplashScreen } from './components/SplashScreen';
import { SportsbookView } from './components/SportsbookView';
import { TransactionHistoryView } from './components/TransactionHistoryView';
import { WalletModal } from './components/WalletModal';
import { AuthProvider, useAuth } from './context/AuthContext';
import { CelebrationProvider } from './context/CelebrationContext';
import { LanguageProvider } from './context/LanguageContext';
import { ThemeProvider } from './context/ThemeContext';
import { getWinBonusPercent } from './lib/codes';
import type { SportKey } from './lib/sim/types';
import type {
  AppTab,
  BetRecord,
  BetSelectionItem,
  LeagueSummary,
  PublicMatch,
  WeekDateSlot,
} from './types/viebet';

function VieBetShell() {
  const {
    firebaseUser,
    bets,
    authError,
    clearAuthError,
    settlePendingBets,
  } = useAuth();
  const [activeTab, setActiveTab] = useState<AppTab>(() => {
    if (typeof window !== 'undefined') {
      const sp = new URLSearchParams(window.location.search);
      if (window.location.pathname === '/predictor' || sp.get('page') === 'predictor') {
        return 'predictor';
      }
    }
    return 'sports';
  });
  const [walletOpen, setWalletOpen] = useState(false);
  const [walletInitialTab, setWalletInitialTab] = useState<'deposit' | 'withdraw'>('deposit');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [mobileSlipOpen, setMobileSlipOpen] = useState(false);
  const [leagues, setLeagues] = useState<LeagueSummary[]>([]);
  const [weekDates, setWeekDates] = useState<WeekDateSlot[]>([]);
  const [selectedSport, setSelectedSport] = useState<'all' | SportKey>('football');
  const [selectedDate, setSelectedDate] = useState<string>('all');
  const [matches, setMatches] = useState<PublicMatch[]>([]);
  const [selections, setSelections] = useState<BetSelectionItem[]>([]);
  const [splashVisible, setSplashVisible] = useState(true);
  const [myBetsFilter, setMyBetsFilter] = useState<MyBetsFilter>('active');
  const [selectedBetId, setSelectedBetId] = useState<string | null>(null);
  const [messagesNonce, setMessagesNonce] = useState(0);
  const [shareModalState, setShareModalState] = useState<{
    bet: BetRecord;
    mode: 'bet' | 'winning';
  } | null>(null);

  useEffect(() => {
    let cancelled = false;
    const loadSharedBetslip = async () => {
      try {
        const params = new URLSearchParams(window.location.search);
        const codeParam =
          params.get('code') || params.get('slip') || params.get('betslip') || '';
        const ticketParam = params.get('ticket') || '';

        if (codeParam.trim()) {
          const cleanCode = codeParam.trim().toUpperCase();
          const res = await fetch(`/api/booking-codes/${encodeURIComponent(cleanCode)}`);
          if (res.ok) {
            const data = (await res.json()) as {
              booking?: { selections?: BetSelectionItem[] };
            };
            const sels = data.booking?.selections;
            if (!cancelled && Array.isArray(sels) && sels.length > 0) {
              setSelections(sels);
              setActiveTab('sports');
              setMobileSlipOpen(true);
              window.history.replaceState({}, '', window.location.pathname);
              return;
            }
          }
        }

        if (ticketParam.trim()) {
          const res = await fetch(
            `/api/tickets/verify/${encodeURIComponent(ticketParam.trim())}`,
          );
          if (res.ok) {
            const data = (await res.json()) as {
              ticket?: { selections?: (BetSelectionItem & { currentOdds?: number })[] };
            };
            const sels = data.ticket?.selections;
            if (!cancelled && Array.isArray(sels) && sels.length > 0) {
              const rawClean: BetSelectionItem[] = sels.map((s) => ({
                matchId: s.matchId,
                leagueId: s.leagueId,
                leagueName: s.leagueName,
                sport: s.sport,
                matchLabel: s.matchLabel,
                marketKey: s.marketKey,
                marketLabel: s.marketLabel,
                selectionKey: s.selectionKey,
                selectionLabel: s.selectionLabel,
                odds: Number(s.currentOdds ?? s.odds) || 1,
              }));
              let refreshed = rawClean;
              try {
                const refRes = await fetch('/api/betslip/refresh-odds', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ selections: rawClean }),
                });
                if (refRes.ok) {
                  const refData = (await refRes.json()) as { selections?: BetSelectionItem[] };
                  if (Array.isArray(refData.selections) && refData.selections.length > 0) {
                    refreshed = refData.selections;
                  }
                }
              } catch {
                // fallback to currentOdds-mapped array
              }
              if (!cancelled) {
                setSelections(refreshed);
                setActiveTab('sports');
                setMobileSlipOpen(true);
                window.history.replaceState({}, '', window.location.pathname);
              }
            }
          }
        }
      } catch {
        // ignore URL search errors
      }
    };

    void loadSharedBetslip();
    return () => {
      cancelled = true;
    };
  }, []);

  const loadOverview = useCallback(async () => {
    try {
      const params = new URLSearchParams();
      if (selectedDate !== 'all') params.set('date', selectedDate);
      if (selectedSport !== 'all') params.set('sport', selectedSport);
      const qs = params.toString() ? `?${params.toString()}` : '';
      const res = await fetch(`/api/sportsbook/overview${qs}`);
      if (!res.ok) return;
      const data = (await res.json()) as {
        leagues: LeagueSummary[];
        weekDates: WeekDateSlot[];
        matches: PublicMatch[];
      };
      setLeagues(data.leagues);
      if (Array.isArray(data.weekDates)) setWeekDates(data.weekDates);
      setMatches(data.matches);
    } finally {
      setSplashVisible(false);
    }
  }, [selectedDate, selectedSport]);

  useEffect(() => {
    void loadOverview();
    const id = setInterval(() => void loadOverview(), 2500);
    const safety = setTimeout(() => setSplashVisible(false), 1800);
    return () => {
      clearInterval(id);
      clearTimeout(safety);
    };
  }, [loadOverview]);

  useEffect(() => {
    if (!firebaseUser) return;
    const hasPending = bets.some((b) => b.status === 'pending');
    if (!hasPending) return;
    const id = setInterval(() => {
      void settlePendingBets();
    }, 5000);
    return () => clearInterval(id);
  }, [firebaseUser, bets, settlePendingBets]);

  const handleToggleSelection = useCallback((item: BetSelectionItem) => {
    setSelections((prev) => {
      const exactIdx = prev.findIndex(
        (s) =>
          s.matchId === item.matchId &&
          s.marketKey === item.marketKey &&
          s.selectionKey === item.selectionKey,
      );
      if (exactIdx >= 0) {
        return prev.filter((_, i) => i !== exactIdx);
      }
      const filtered = prev.filter((s) => s.matchId !== item.matchId);
      return [...filtered, item];
    });
  }, []);

  const handleRemoveSelection = useCallback(
    (matchId: string, marketKey: string, selectionKey: string) => {
      setSelections((prev) =>
        prev.filter(
          (s) =>
            !(
              s.matchId === matchId &&
              s.marketKey === marketKey &&
              s.selectionKey === selectionKey
            ),
        ),
      );
    },
    [],
  );

  const handleOpenWallet = useCallback((tab: 'deposit' | 'withdraw' = 'deposit') => {
    setWalletInitialTab(tab);
    setWalletOpen(true);
  }, []);

  const handleOpenMyBets = useCallback((filter: MyBetsFilter = 'active') => {
    setMyBetsFilter(filter);
    setSelectedBetId(null);
    setActiveTab('mybets');
  }, []);

  const handleViewPlacedBet = useCallback((bet: BetRecord) => {
    setMyBetsFilter('active');
    setSelectedBetId(bet.id);
    setActiveTab('mybets');
  }, []);

  const handleReuseSelections = useCallback((items: BetSelectionItem[]) => {
    setSelections(items);
    setSelectedBetId(null);
    setActiveTab('sports');
    setMobileSlipOpen(true);
    void (async () => {
      try {
        const res = await fetch('/api/betslip/refresh-odds', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ selections: items }),
        });
        if (!res.ok) return;
        const data = (await res.json()) as { selections?: BetSelectionItem[] };
        if (Array.isArray(data.selections) && data.selections.length > 0) {
          setSelections(data.selections);
        }
      } catch {
        // ignore network refresh failure
      }
    })();
  }, []);

  const handleOpenMessages = useCallback(() => {
    setMessagesNonce((n) => n + 1);
    setActiveTab('account');
  }, []);

  const liveCount = matches.filter((m) => m.status === 'live').length;
  const activeBetsCount = bets.filter((b) => b.status === 'pending').length;
  const slipTotalOdds =
    selections.length > 0
      ? Math.round(selections.reduce((acc, s) => acc * s.odds, 1) * 100) / 100
      : 1;
  const slipBonusPct = getWinBonusPercent(selections.length);
  const slipBonusAmount = (slipTotalOdds * slipBonusPct) / 100;

  if (activeTab === 'predictor') {
    return (
      <PredictorWebsiteView
        onExitToSite={() => {
          if (window.location.pathname === '/predictor') {
            window.history.replaceState({}, '', '/');
          }
          setActiveTab('sports');
        }}
      />
    );
  }

  return (
    <div className="min-h-screen bg-[#F4F5F0] text-[#252A2D] dark:bg-[#0D1012] dark:text-white flex flex-col pb-24 lg:pb-0 transition-colors">
      <SplashScreen visible={splashVisible && leagues.length === 0} />

      <Header
        activeTab={activeTab}
        setActiveTab={setActiveTab}
        onOpenWallet={() => handleOpenWallet('deposit')}
        onOpenMessages={handleOpenMessages}
        onToggleDrawer={() => {
          if (activeTab !== 'sports' && activeTab !== 'live') {
            setActiveTab('sports');
          }
          setDrawerOpen((v) => !v);
        }}
        liveCount={liveCount}
      />

      {authError && (
        <div className="bg-rose-600 text-white px-4 py-2.5 text-xs font-bold flex items-center justify-between gap-3">
          <span>Sign-in Notice: {authError}</span>
          <button
            type="button"
            onClick={clearAuthError}
            className="rounded bg-black/25 px-2.5 py-1 text-[11px] font-black hover:bg-black/40 cursor-pointer shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}

      <main className="flex-1">
        <AnimatePresence mode="wait">
          <motion.div
            key={activeTab}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
          >
            {activeTab === 'sports' || activeTab === 'live' ? (
              <SportsbookView
                mode={activeTab}
                leagues={leagues}
                weekDates={weekDates}
                selectedSport={selectedSport}
                onSelectSport={setSelectedSport}
                selectedDate={selectedDate}
                onSelectDate={setSelectedDate}
                matches={matches}
                selections={selections}
                onToggleSelection={handleToggleSelection}
                onReplaceSelections={(items) => setSelections(items)}
                onRemoveSelection={handleRemoveSelection}
                onClearSlip={() => setSelections([])}
                onOpenWallet={handleOpenWallet}
                onSwitchToCrash={() => setActiveTab('crash')}
                onNavigate={setActiveTab}
                onShareBet={(bet) => setShareModalState({ bet, mode: 'bet' })}
                onOpenMyBets={() => handleOpenMyBets('active')}
                onViewPlacedBet={handleViewPlacedBet}
                drawerOpen={drawerOpen}
                onCloseDrawer={() => setDrawerOpen(false)}
                mobileSlipOpen={mobileSlipOpen}
                onCloseMobileSlip={() => setMobileSlipOpen(false)}
              />
            ) : activeTab === 'crash' ? (
              <CrashView onOpenWallet={handleOpenWallet} />
            ) : activeTab === 'jackpots' ? (
              <JackpotsView
                matches={matches}
                selections={selections}
                onToggleSelection={handleToggleSelection}
                onOpenWallet={handleOpenWallet}
                onOpenBetslip={() => {
                  setActiveTab('sports');
                  setMobileSlipOpen(true);
                }}
              />
            ) : activeTab === 'promos' ? (
              <PromosReferralsView onOpenWallet={() => handleOpenWallet('deposit')} />
            ) : activeTab === 'mybets' ? (
              <MyBetsView
                initialFilter={myBetsFilter}
                initialSelectedBetId={selectedBetId}
                onShareBet={(bet, mode) => setShareModalState({ bet, mode })}
                onReuseSelections={handleReuseSelections}
              />
            ) : activeTab === 'transactions' ? (
              <TransactionHistoryView onOpenWallet={handleOpenWallet} />
            ) : activeTab === 'account' ? (
              <MyAccountView
                onOpenWallet={handleOpenWallet}
                onNavigate={setActiveTab}
                onOpenMyBets={handleOpenMyBets}
                openMessagesNonce={messagesNonce}
              />
            ) : activeTab === 'terms' || activeTab === 'privacy' ? (
              <LegalDocsView
                initialMode={activeTab}
                onBack={() => setActiveTab('sports')}
              />
            ) : (
              <AdminView
                upcomingMatches={matches}
                onOpenPredictor={() => setActiveTab('predictor')}
              />
            )}
          </motion.div>
        </AnimatePresence>
      </main>

      <Footer
        onNavigate={setActiveTab}
        onOpenWallet={() => handleOpenWallet('deposit')}
      />

      {activeTab !== 'admin' && (
        <MobileBottomBar
          activeTab={activeTab}
          setActiveTab={setActiveTab}
          slipCount={selections.length}
          activeBetsCount={activeBetsCount}
          liveCount={liveCount}
          slipTotalOdds={slipTotalOdds}
          slipBonusAmount={slipBonusAmount}
          onOpenBetslip={() => {
            if (activeTab !== 'sports' && activeTab !== 'live') {
              setActiveTab('sports');
            }
            setMobileSlipOpen(true);
          }}
          onOpenDrawer={() => {
            if (activeTab !== 'sports' && activeTab !== 'live') {
              setActiveTab('sports');
            }
            setDrawerOpen(true);
          }}
        />
      )}

      <RegistrationModal />
      <WalletModal
        open={walletOpen}
        initialTab={walletInitialTab}
        onClose={() => setWalletOpen(false)}
      />
      <BoomOverlay
        onOpenShareWin={(bet) => setShareModalState({ bet, mode: 'winning' })}
      />
      <ShareTicketModal
        bet={shareModalState?.bet ?? null}
        initialMode={shareModalState?.mode}
        onClose={() => setShareModalState(null)}
      />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <MotionConfig reducedMotion="user">
        <ThemeProvider>
          <LanguageProvider>
            <CelebrationProvider>
              <AuthProvider>
                <VieBetShell />
              </AuthProvider>
            </CelebrationProvider>
          </LanguageProvider>
        </ThemeProvider>
      </MotionConfig>
    </ErrorBoundary>
  );
}
