import { useEffect, useRef, useState } from 'react';
import { Bell, Eye, EyeOff, LogOut, Menu, Moon, Plus, ShieldCheck, Sun, User } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { useTheme } from '../context/ThemeContext';
import type { AppTab } from '../types/viebet';

interface HeaderProps {
  activeTab: AppTab;
  setActiveTab: (tab: AppTab) => void;
  onOpenWallet: () => void;
  onOpenMessages: () => void;
  onToggleDrawer: () => void;
  liveCount: number;
}

export function Header({
  activeTab,
  setActiveTab,
  onOpenWallet,
  onOpenMessages,
  onToggleDrawer,
  liveCount,
}: HeaderProps) {
  const {
    firebaseUser,
    account,
    privateInfo,
    isAdmin,
    effectiveLimits,
    notifications,
    signInWithGoogle,
    signOutUser,
    updatePreferences,
  } = useAuth();
  const { resolvedTheme, setPreference } = useTheme();
  const { t } = useLanguage();
  const [balanceHidden, setBalanceHidden] = useState(false);
  const [bellVisible, setBellVisible] = useState(false);
  const seenNotifIdsRef = useRef<Set<string>>(new Set());
  const hideTimerRef = useRef<number | null>(null);

  const totalBalance =
    (privateInfo?.cashBalance ?? 0) +
    (privateInfo?.bonusBalance ?? 0) +
    (privateInfo?.giftBalance ?? 0);
  const unreadCount = notifications.filter((n) => !n.read).length;

  useEffect(() => {
    if (!firebaseUser || !privateInfo) {
      seenNotifIdsRef.current.clear();
      if (hideTimerRef.current !== null) {
        window.clearTimeout(hideTimerRef.current);
        hideTimerRef.current = null;
      }
      setBellVisible(false);
      return;
    }

    const unreadNotifs = notifications.filter((n) => !n.read);
    const hasNewNotif = unreadNotifs.some((n) => !seenNotifIdsRef.current.has(n.id));
    for (const n of notifications) {
      seenNotifIdsRef.current.add(n.id);
    }

    if (unreadCount === 0) {
      if (hideTimerRef.current !== null) {
        window.clearTimeout(hideTimerRef.current);
        hideTimerRef.current = null;
      }
      setBellVisible(false);
      return;
    }

    if (hasNewNotif) {
      setBellVisible(true);
      if (hideTimerRef.current !== null) {
        window.clearTimeout(hideTimerRef.current);
      }
      hideTimerRef.current = window.setTimeout(() => {
        setBellVisible(false);
        hideTimerRef.current = null;
      }, 5000);
    }
  }, [firebaseUser, privateInfo, notifications, unreadCount]);

  useEffect(() => {
    return () => {
      if (hideTimerRef.current !== null) {
        window.clearTimeout(hideTimerRef.current);
      }
    };
  }, []);

  const navItems: { id: AppTab; label: string }[] = [
    { id: 'sports', label: t('Sports', 'Michezo') },
    {
      id: 'live',
      label: liveCount > 0 ? `${t('Live', 'Mubashara')} (${liveCount})` : t('Live', 'Mubashara'),
    },
    { id: 'crash', label: t('Casino', 'Kasino') },
    { id: 'jackpots', label: 'Jackpots' },
    { id: 'mybets', label: t('My Bets', 'Beti Zangu') },
    { id: 'promos', label: t('Refer & Bonus', 'Alika & Bonasi') },
    ...(effectiveLimits.predictorPublic || isAdmin
      ? [{ id: 'predictor' as AppTab, label: 'Predictor' }]
      : []),
    ...(isAdmin ? [{ id: 'admin' as AppTab, label: 'Admin' }] : []),
  ];

  const handleToggleTheme = () => {
    const next = resolvedTheme === 'dark' ? 'light' : 'dark';
    setPreference(next);
    if (firebaseUser) {
      void updatePreferences({ theme: next });
    }
  };

  return (
    <header className="sticky top-0 z-40 bg-[#252A2D] dark:bg-[#14171A] text-white border-b border-black/25 dark:border-white/10">
      <div className="max-w-[1440px] mx-auto px-3 sm:px-5 h-13 flex items-center justify-between gap-2 sm:gap-5">
        {/* Zone 1: Menu Drawer Button + Brand Wordmark */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onToggleDrawer}
            aria-label="Open sports and leagues menu"
            className="w-9 h-9 -ml-1 rounded-lg flex items-center justify-center text-slate-200 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
          >
            <Menu className="w-5 h-5" />
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('sports')}
            className="font-display text-2xl font-extrabold tracking-tight text-white whitespace-nowrap shrink-0 cursor-pointer"
          >
            vie<span className="text-[#9CE800]">Bet</span>
          </button>
        </div>

        {/* Zone 2: Clean Single-Line Navigation */}
        <nav className="hidden md:flex items-center gap-4 lg:gap-5 overflow-x-auto">
          {navItems.map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`relative py-3.5 text-sm font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  active ? 'text-[#9CE800]' : 'text-slate-200 hover:text-white'
                }`}
              >
                {item.label}
                {active && (
                  <span className="absolute inset-x-0 bottom-0 h-[3px] bg-[#9CE800]" />
                )}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Account / Balance Pill with Eye Toggle & Deposit + */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <button
            type="button"
            onClick={handleToggleTheme}
            aria-label={resolvedTheme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
            title={resolvedTheme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
            className="p-2 rounded-lg bg-[#353B3F] text-slate-200 hover:text-[#9CE800] hover:bg-[#41484C] transition-colors cursor-pointer"
          >
            {resolvedTheme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>

          {firebaseUser && privateInfo ? (
            <>
              <div className="flex items-center rounded-full bg-[#353B3F] p-0.5 pl-2.5">
                <button
                  type="button"
                  onClick={() => setBalanceHidden((v) => !v)}
                  aria-label={balanceHidden ? 'Show balance' : 'Hide balance'}
                  className="mr-1.5 text-slate-300 hover:text-white cursor-pointer"
                >
                  {balanceHidden ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                </button>
                <button
                  type="button"
                  onClick={onOpenWallet}
                  className="pr-2 text-xs font-extrabold text-white font-mono-num whitespace-nowrap cursor-pointer"
                  title="Open Malipo PayWay Wallet"
                >
                  {balanceHidden ? 'TSH ••••' : `TSH ${totalBalance.toLocaleString()}`}
                </button>
                <button
                  type="button"
                  onClick={onOpenWallet}
                  aria-label="Deposit via Malipo PayWay"
                  className="flex h-7 w-7 items-center justify-center rounded-full bg-[#9CE800] text-[#1B2023] hover:bg-[#ADFA0D] transition-colors cursor-pointer"
                >
                  <Plus className="w-4 h-4 stroke-[2.75]" />
                </button>
              </div>

              {bellVisible && unreadCount > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setBellVisible(false);
                    if (hideTimerRef.current !== null) {
                      window.clearTimeout(hideTimerRef.current);
                      hideTimerRef.current = null;
                    }
                    onOpenMessages();
                  }}
                  className="relative p-2 rounded-lg transition-colors cursor-pointer bg-[#353B3F] text-[#9CE800] hover:bg-[#41484C] animate-pulse"
                  title={`${unreadCount} unread messages`}
                >
                  <Bell className="w-4 h-4" />
                  <span className="absolute -top-1 -right-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#9CE800] px-1 font-mono text-[9px] font-black text-[#1B2023]">
                    {unreadCount > 99 ? '99+' : unreadCount}
                  </span>
                </button>
              )}

              <button
                type="button"
                onClick={() => setActiveTab('account')}
                className={`p-2 rounded-lg transition-colors cursor-pointer ${
                  activeTab === 'account' || activeTab === 'transactions'
                    ? 'bg-[#9CE800] text-[#1B2023]'
                    : 'bg-[#353B3F] text-slate-200 hover:text-white'
                }`}
                title={t('My Account', 'Akaunti yangu')}
              >
                <User className="w-4 h-4" />
              </button>

              {isAdmin && (
                <button
                  type="button"
                  onClick={() => setActiveTab('admin')}
                  className={`inline-flex items-center gap-1 px-2 sm:px-2.5 py-1.5 rounded-lg text-xs font-extrabold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                    activeTab === 'admin'
                      ? 'bg-[#9CE800] text-[#1B2023]'
                      : 'bg-[#353B3F] text-[#9CE800] hover:bg-[#41484C]'
                  }`}
                  title="Admin Console"
                >
                  <ShieldCheck className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">{account?.displayName ? 'Admin' : 'Admin'}</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => void signOutUser()}
                className="hidden sm:flex p-2 rounded-lg bg-[#353B3F] text-slate-300 hover:text-rose-400 cursor-pointer"
                title={t('Log Out', 'Ondoka')}
              >
                <LogOut className="w-4 h-4" />
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => void signInWithGoogle().catch(() => undefined)}
              className="px-4 py-2 rounded-lg bg-[#9CE800] hover:bg-[#ADFA0D] text-[#1B2023] text-xs font-extrabold whitespace-nowrap shrink-0 transition-colors cursor-pointer"
            >
              {t('Join Now / Login', 'Jiunge / Ingia')}
            </button>
          )}
        </div>
      </div>
    </header>
  );
}
