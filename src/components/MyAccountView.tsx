import React, { useEffect, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  BadgeCheck,
  Bell,
  Check,
  CheckCheck,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  ClipboardList,
  Copy,
  FileText,
  Gamepad2,
  Gift,
  HelpCircle,
  KeyRound,
  Languages,
  Lock,
  Mail,
  Megaphone,
  MessageCircle,
  Monitor,
  Moon,
  Receipt,
  ShieldCheck,
  Smartphone,
  Sun,
  Trophy,
  User,
  Volume2,
  VolumeX,
  Wallet,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { useTheme } from '../context/ThemeContext';
import type { AppTab, NotificationRecord, ThemePreference } from '../types/viebet';
import { DownloadAppModal } from './DownloadAppModal';
import type { MyBetsFilter } from './MyBetsView';

interface MyAccountViewProps {
  onOpenWallet: (tab?: 'deposit' | 'withdraw') => void;
  onNavigate: (tab: AppTab) => void;
  onOpenMyBets: (filter: MyBetsFilter) => void;
  openMessagesNonce?: number;
}

const FAQS = [
  {
    q: 'How do Malipo PayWay deposits work?',
    qSw: 'Je, kuweka pesa kwa Malipo PayWay hufanyaje kazi?',
    a: 'Enter any amount from TSh 1,000 to TSh 2,000,000, confirm Malipo PayWay, and your wallet balance updates automatically once the backend verifies the Malipo PayWay callback.',
    aSw: 'Weka kiasi kuanzia TSh 1,000 hadi TSh 2,000,000, thibitisha Malipo PayWay, na salio lako litaongezeka punde tu mfumo utakapothibitisha malipo.',
  },
  {
    q: 'When is Cash Out available on my bets?',
    qSw: 'Cashout inapatikana lini kwenye beti zangu?',
    a: 'Cash Out is calculated live on the server for eligible open Single and Multiple bets. If a leg has lost, all matches have finished, or a live market is suspended near full-time, Cash Out Unavailable will be shown.',
    aSw: 'Ofa ya Cashout hukokotolewa mubashara na seva kwa beti zilizo wazi zinazostahili. Ikiwa mechi moja imepoteza au zote zimeisha, Cashout haitapatikana.',
  },
  {
    q: 'Are matches real or simulated?',
    qSw: 'Je, mechi ni za kweli au zilizotengenezwa na kompyuta?',
    a: 'All VieBet sports fixtures, results, and casino rounds are simulated deterministically by our provably-fair simulation engine on real-world schedule slots.',
    aSw: 'Mechi zote, matokeo, na michezo ya kasino kwenye VieBet inaendeshwa kwa mfumo wa kompyuta wenye uwazi na haki.',
  },
];

export function MyAccountView({
  onOpenWallet,
  onNavigate,
  onOpenMyBets,
  openMessagesNonce = 0,
}: MyAccountViewProps) {
  const {
    firebaseUser,
    account,
    privateInfo,
    userPrefs,
    notifications,
    isAdmin,
    signInWithGoogle,
    signOutUser,
    updateProfileInfo,
    updatePreferences,
    sendPasswordReset,
    markNotificationRead,
    markAllNotificationsRead,
  } = useAuth();
  const { resolvedTheme, preference, setPreference } = useTheme();
  const { lang, setLang, t } = useLanguage();

  const [manageExpanded, setManageExpanded] = useState(true);
  const [helpExpanded, setHelpExpanded] = useState(false);
  const [messagesExpanded, setMessagesExpanded] = useState(openMessagesNonce > 0);
  const [msgCategory, setMsgCategory] = useState<'all' | 'bets' | 'wallet' | 'admin' | 'gaming'>('all');
  const [activeSettingsPane, setActiveSettingsPane] = useState<
    'none' | 'password' | 'personal' | 'notifications' | 'bonuses' | 'faq' | 'terms' | 'privacy'
  >('none');

  const [editName, setEditName] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);
  const [settingsMsg, setSettingsMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const [copiedId, setCopiedId] = useState(false);
  const [openFaqIdx, setOpenFaqIdx] = useState<number | null>(0);
  const [signingOut, setSigningOut] = useState(false);
  const [downloadModalOpen, setDownloadModalOpen] = useState(false);

  useEffect(() => {
    if (openMessagesNonce > 0) {
      setMessagesExpanded(true);
    }
  }, [openMessagesNonce]);

  useEffect(() => {
    if (account?.displayName) setEditName(account.displayName);
    if (privateInfo?.phone) setEditPhone(privateInfo.phone);
  }, [account?.displayName, privateInfo?.phone]);

  if (!firebaseUser || !account || !privateInfo) {
    return (
      <div className="mx-auto max-w-md px-3 py-6 space-y-3">
        <div className="rounded-2xl border border-zinc-200 bg-white p-6 text-center shadow-sm dark:border-zinc-800 dark:bg-[#1E2326]">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-[#9CE800]/15 text-[#497B00] dark:text-[#9CE800]">
            <User className="h-7 w-7" />
          </div>
          <h1 className="mt-4 text-xl font-black text-zinc-900 dark:text-white">
            {t('My Account', 'Akaunti yangu')}
          </h1>
          <p className="mt-2 text-xs text-zinc-500 dark:text-zinc-400">
            {t(
              'Sign in to manage your Malipo PayWay wallet, Open & Settled bets, theme, and language.',
              'Ingia kusimamia pochi yako ya Malipo PayWay, beti zako, mandhari, na lugha.',
            )}
          </p>
          <button
            type="button"
            onClick={() => void signInWithGoogle()}
            className="mt-5 w-full rounded-xl bg-[#9CE800] py-3 text-sm font-black text-[#1B2023] hover:brightness-105 cursor-pointer"
          >
            {t('Login / Join VieBet', 'Ingia / Jiunge na VieBet')}
          </button>
        </div>

        <button
          type="button"
          onClick={() => setDownloadModalOpen(true)}
          className="flex w-full items-center justify-between rounded-xl border border-zinc-200 bg-white px-4 py-3.5 text-left text-xs font-bold text-zinc-900 shadow-sm hover:bg-zinc-50 dark:border-white/10 dark:bg-[#1E2326] dark:text-white dark:hover:bg-[#252B2F] transition-colors cursor-pointer"
        >
          <span className="flex items-center gap-3">
            <Smartphone className="h-4 w-4 text-zinc-500 dark:text-zinc-400" />
            <span>Download App</span>
          </span>
          <ChevronRight className="h-4 w-4 text-zinc-400" />
        </button>

        <DownloadAppModal open={downloadModalOpen} onClose={() => setDownloadModalOpen(false)} />
      </div>
    );
  }

  const availableBalance =
    (privateInfo.cashBalance ?? 0) +
    (privateInfo.bonusBalance ?? 0) +
    (privateInfo.giftBalance ?? 0);
  const promoBalance = privateInfo.bonusBalance ?? 0;

  const togglePane = (
    pane: 'password' | 'personal' | 'notifications' | 'bonuses' | 'faq' | 'terms' | 'privacy',
  ) => {
    setSettingsMsg(null);
    setActiveSettingsPane((curr) => (curr === pane ? 'none' : pane));
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSettingsMsg(null);
    setSavingProfile(true);
    try {
      await updateProfileInfo({ displayName: editName, phone: editPhone });
      setSettingsMsg({ ok: true, text: t('Personal details updated.', 'Taarifa binafsi zimehifadhiwa.') });
    } catch (err) {
      setSettingsMsg({ ok: false, text: err instanceof Error ? err.message : 'Update failed.' });
    } finally {
      setSavingProfile(false);
    }
  };

  const handlePasswordReset = async () => {
    setSettingsMsg(null);
    try {
      await sendPasswordReset();
      setSettingsMsg({
        ok: true,
        text: t(
          `Password reset link sent to ${privateInfo.email}.`,
          `Kiungo cha kubadilisha neno la siri kimetumwa kwa ${privateInfo.email}.`,
        ),
      });
    } catch (err) {
      setSettingsMsg({
        ok: false,
        text: err instanceof Error ? err.message : 'Could not send reset email.',
      });
    }
  };

  const handleCopyUid = async () => {
    try {
      await navigator.clipboard.writeText(account.uid);
      setCopiedId(true);
      window.setTimeout(() => setCopiedId(false), 1600);
    } catch {
      // ignore clipboard permissions error
    }
  };

  const handleDarkModeToggle = () => {
    const next: ThemePreference = resolvedTheme === 'dark' ? 'light' : 'dark';
    setPreference(next);
    void updatePreferences({ theme: next });
  };

  const handleSignOut = async () => {
    setSigningOut(true);
    try {
      await signOutUser();
      onNavigate('sports');
    } finally {
      setSigningOut(false);
    }
  };

  return (
    <div className="mx-auto max-w-xl px-3 py-3 sm:px-4 sm:py-5 space-y-3.5">
      {/* Top Sheet Header */}
      <div className="flex items-center justify-between px-1 py-1">
        <h1 className="text-lg font-extrabold tracking-tight text-zinc-900 dark:text-white">
          {t('My Account', 'Akaunti yangu')}
        </h1>
        <button
          type="button"
          onClick={() => onNavigate('sports')}
          aria-label={t('Close My Account', 'Funga Akaunti yangu')}
          className="flex h-8 w-8 items-center justify-center rounded-full bg-zinc-200 text-zinc-700 hover:bg-zinc-300 dark:bg-[#2B3135] dark:text-white dark:hover:bg-[#363D42] cursor-pointer transition-colors"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Top Overview & 2x2 Action Card */}
      <section className="rounded-xl border border-zinc-200 bg-white p-4 shadow-sm dark:border-white/10 dark:bg-[#1E2326]">
        <div className="flex items-start justify-between gap-3 border-b border-zinc-200 pb-3.5 dark:border-white/10">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-sm font-bold text-zinc-900 dark:text-white">
                {privateInfo.phone || account.displayName}
              </span>
              {account.verified === true && (
                <span className="inline-flex items-center gap-0.5 rounded bg-[#9CE800]/20 px-1.5 py-0.5 text-[10px] font-extrabold text-[#497B00] dark:text-[#9CE800]">
                  <BadgeCheck className="h-3 w-3" />
                  {t('Verified', 'Imethibitishwa')}
                </span>
              )}
              {isAdmin && (
                <span className="inline-flex items-center gap-0.5 rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-extrabold text-amber-600 dark:text-amber-400">
                  <ShieldCheck className="h-3 w-3" />
                  Admin
                </span>
              )}
            </div>
            <div className="mt-1 flex items-center gap-2 text-[11px] text-zinc-500 dark:text-zinc-400">
              <span className="truncate max-w-[160px]">{account.displayName}</span>
              <span>·</span>
              <button
                type="button"
                onClick={() => void handleCopyUid()}
                className="inline-flex items-center gap-1 font-mono hover:text-zinc-900 dark:hover:text-white cursor-pointer"
              >
                <span>ID: {account.uid.slice(0, 8)}</span>
                {copiedId ? (
                  <Check className="h-3 w-3 text-[#9CE800]" />
                ) : (
                  <Copy className="h-3 w-3" />
                )}
              </button>
            </div>
          </div>

          <div className="text-right shrink-0">
            <div className="font-mono text-base font-black text-zinc-900 dark:text-white">
              TSH {availableBalance.toLocaleString()}
            </div>
            {promoBalance > 0 && (
              <div className="text-[10px] font-bold text-[#B88900] dark:text-[#F5C542]">
                {t('Bonus', 'Bonasi')}: TSh {promoBalance.toLocaleString()}
              </div>
            )}
          </div>
        </div>

        {/* 2x2 Quick Action Grid */}
        <div className="mt-3.5 grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={() => onOpenWallet('deposit')}
            className="flex items-center justify-center gap-2 rounded-lg bg-zinc-100 py-2.5 px-3 text-xs font-bold text-zinc-900 hover:bg-zinc-200 dark:bg-[#2A2F33] dark:text-white dark:hover:bg-[#343A3F] transition-colors cursor-pointer"
          >
            <ArrowDownLeft className="h-4 w-4 text-[#497B00] dark:text-[#9CE800]" />
            <span>{t('Deposit', 'Weka pesa')}</span>
          </button>

          <button
            type="button"
            onClick={() => onOpenWallet('withdraw')}
            className="flex items-center justify-center gap-2 rounded-lg bg-zinc-100 py-2.5 px-3 text-xs font-bold text-zinc-900 hover:bg-zinc-200 dark:bg-[#2A2F33] dark:text-white dark:hover:bg-[#343A3F] transition-colors cursor-pointer"
          >
            <ArrowUpRight className="h-4 w-4 text-zinc-600 dark:text-zinc-300" />
            <span>{t('Withdraw', 'Toa pesa')}</span>
          </button>

          <button
            type="button"
            onClick={() => onOpenMyBets('active')}
            className="flex items-center justify-center gap-2 rounded-lg bg-zinc-100 py-2.5 px-3 text-xs font-bold text-zinc-900 hover:bg-zinc-200 dark:bg-[#2A2F33] dark:text-white dark:hover:bg-[#343A3F] transition-colors cursor-pointer"
          >
            <ClipboardList className="h-4 w-4 text-zinc-600 dark:text-zinc-300" />
            <span>{t('My Bets', 'Beti zangu')}</span>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('transactions')}
            className="flex items-center justify-center gap-2 rounded-lg bg-zinc-100 py-2.5 px-3 text-xs font-bold text-zinc-900 hover:bg-zinc-200 dark:bg-[#2A2F33] dark:text-white dark:hover:bg-[#343A3F] transition-colors cursor-pointer"
          >
            <Receipt className="h-4 w-4 text-zinc-600 dark:text-zinc-300" />
            <span>{t('Statements', 'Taarifa')}</span>
          </button>
        </div>
      </section>

      {/* Messages Inbox Card — Every Website Event */}
      {(() => {
        const unreadMessages = notifications.filter((n) => !n.read).length;
        const filteredMessages = notifications.filter((n) => {
          if (msgCategory === 'all') return true;
          if (msgCategory === 'bets') return n.kind === 'bet';
          if (msgCategory === 'wallet') return n.kind === 'deposit' || n.kind === 'withdrawal';
          if (msgCategory === 'admin') {
            return (
              n.kind === 'gift' ||
              n.kind === 'announcement' ||
              n.kind === 'account' ||
              n.kind === 'referral' ||
              n.kind === 'system'
            );
          }
          if (msgCategory === 'gaming') return n.kind === 'jackpot' || n.kind === 'casino';
          return true;
        });

        const getMsgMeta = (kind: NotificationRecord['kind']) => {
          switch (kind) {
            case 'bet':
              return { Icon: ClipboardList, badge: 'BET', cls: 'bg-[#9CE800]/20 text-[#497B00] dark:text-[#9CE800]' };
            case 'deposit':
            case 'withdrawal':
              return { Icon: Wallet, badge: kind === 'deposit' ? 'DEPOSIT' : 'PAYOUT', cls: 'bg-sky-500/15 text-sky-600 dark:text-sky-400' };
            case 'gift':
              return { Icon: Gift, badge: 'GIFT', cls: 'bg-amber-500/15 text-amber-600 dark:text-amber-400' };
            case 'announcement':
              return { Icon: Megaphone, badge: 'ADMIN', cls: 'bg-purple-500/15 text-purple-600 dark:text-purple-400' };
            case 'jackpot':
              return { Icon: Trophy, badge: 'JACKPOT', cls: 'bg-[#9CE800]/20 text-[#497B00] dark:text-[#9CE800]' };
            case 'casino':
              return { Icon: Gamepad2, badge: 'CASINO', cls: 'bg-orange-500/15 text-orange-600 dark:text-orange-400' };
            case 'referral':
              return { Icon: Gift, badge: 'REFERRAL', cls: 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400' };
            default:
              return { Icon: ShieldCheck, badge: 'ACCOUNT', cls: 'bg-zinc-200 text-zinc-700 dark:bg-[#2B3135] dark:text-zinc-300' };
          }
        };

        return (
          <section className="rounded-xl border border-zinc-200 bg-white shadow-sm dark:border-white/10 dark:bg-[#1E2326] overflow-hidden">
            <button
              type="button"
              onClick={() => setMessagesExpanded((v) => !v)}
              className="flex w-full items-center gap-3 p-3.5 text-left hover:bg-zinc-50 dark:hover:bg-white/[0.03] cursor-pointer"
            >
              <div className="relative flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-zinc-300 text-[#497B00] dark:border-white/20 dark:text-[#9CE800]">
                <Mail className="h-4 w-4" />
                {unreadMessages > 0 && (
                  <span className="absolute -top-1 -right-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#9CE800] px-1 font-mono text-[9px] font-black text-[#1B2023]">
                    {unreadMessages > 99 ? '99+' : unreadMessages}
                  </span>
                )}
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <span className="text-sm font-bold text-zinc-900 dark:text-white">
                    {t('Messages', 'Ujumbe')}
                  </span>
                  <span className="font-mono text-[10px] font-bold text-zinc-400">
                    ({notifications.length})
                  </span>
                </div>
                <div className="truncate text-[11px] text-zinc-500 dark:text-zinc-400">
                  {notifications[0]?.title
                    ? `${notifications[0].title} — ${notifications[0].body}`
                    : t(
                        'Bet wins, deposits, payouts, gifts & admin announcements.',
                        'Ushindi wa beti, amana, malipo, zawadi na matangazo ya admin.',
                      )}
                </div>
              </div>
              <ChevronDown
                className={`h-4 w-4 text-zinc-400 transition-transform ${
                  messagesExpanded ? 'rotate-180' : ''
                }`}
              />
            </button>

            {messagesExpanded && (
              <div className="border-t border-zinc-200 dark:border-white/10 p-3 space-y-2.5 bg-zinc-50/70 dark:bg-[#161A1D]">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1">
                    {(
                      [
                        { id: 'all', label: t('All', 'Zote') },
                        { id: 'bets', label: t('Bets', 'Beti') },
                        { id: 'wallet', label: t('Wallet', 'Pochi') },
                        { id: 'admin', label: t('Gifts & Admin', 'Zawadi & Admin') },
                        { id: 'gaming', label: 'Jackpot & Casino' },
                      ] as const
                    ).map((cat) => (
                      <button
                        key={cat.id}
                        type="button"
                        onClick={() => setMsgCategory(cat.id)}
                        className={`rounded-md px-2 py-1 text-[10px] font-black transition-colors cursor-pointer ${
                          msgCategory === cat.id
                            ? 'bg-[#9CE800] text-[#1B2023]'
                            : 'bg-white text-zinc-600 border border-zinc-200 dark:bg-[#1E2326] dark:text-zinc-400 dark:border-white/10'
                        }`}
                      >
                        {cat.label}
                      </button>
                    ))}
                  </div>

                  {unreadMessages > 0 && (
                    <button
                      type="button"
                      onClick={() => void markAllNotificationsRead()}
                      className="inline-flex items-center gap-1 text-[11px] font-black text-[#497B00] dark:text-[#9CE800] hover:underline cursor-pointer"
                    >
                      <CheckCheck className="h-3.5 w-3.5" />
                      <span>{t('Mark all read', 'Soma zote')}</span>
                    </button>
                  )}
                </div>

                {filteredMessages.length === 0 ? (
                  <div className="rounded-lg border border-dashed border-zinc-300 dark:border-white/10 py-6 text-center text-xs text-zinc-500 dark:text-zinc-400">
                    {t('No messages in this category yet.', 'Hakuna ujumbe katika kipengele hiki bado.')}
                  </div>
                ) : (
                  <div className="max-h-80 overflow-y-auto space-y-2 pr-0.5">
                    {filteredMessages.slice(0, 60).map((m) => {
                      const meta = getMsgMeta(m.kind);
                      const MsgIcon = meta.Icon;
                      return (
                        <div
                          key={m.id}
                          role="button"
                          tabIndex={0}
                          onClick={() => {
                            if (!m.read) void markNotificationRead(m.id);
                          }}
                          onKeyDown={(e) => {
                            if ((e.key === 'Enter' || e.key === ' ') && !m.read) {
                              e.preventDefault();
                              void markNotificationRead(m.id);
                            }
                          }}
                          className={`rounded-lg border p-2.5 text-xs transition cursor-pointer ${
                            m.read
                              ? 'border-zinc-200 bg-white dark:border-white/10 dark:bg-[#1E2326]'
                              : 'border-[#9CE800]/60 bg-[#9CE800]/10 dark:border-[#9CE800]/40 dark:bg-[#9CE800]/10'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex items-center gap-2 min-w-0">
                              <MsgIcon className="h-3.5 w-3.5 shrink-0 text-[#497B00] dark:text-[#9CE800]" />
                              <span className="font-black text-zinc-900 dark:text-white truncate">
                                {m.title}
                              </span>
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <span className={`rounded px-1.5 py-0.5 text-[9px] font-black uppercase ${meta.cls}`}>
                                {meta.badge}
                              </span>
                              {!m.read && (
                                <span
                                  className="h-2 w-2 rounded-full bg-[#9CE800]"
                                  title="Unread"
                                />
                              )}
                            </div>
                          </div>
                          <p className="mt-1 text-[11px] leading-relaxed text-zinc-700 dark:text-zinc-300">
                            {m.body}
                          </p>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </section>
        );
      })()}

      {/* Help Card */}
      <section className="rounded-xl border border-zinc-200 bg-white shadow-sm dark:border-white/10 dark:bg-[#1E2326] overflow-hidden">
        <button
          type="button"
          onClick={() => setHelpExpanded((v) => !v)}
          className="flex w-full items-center gap-3 p-3.5 text-left hover:bg-zinc-50 dark:hover:bg-white/[0.03] cursor-pointer"
        >
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-zinc-300 text-zinc-600 dark:border-white/20 dark:text-zinc-300">
            <HelpCircle className="h-4 w-4" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="text-sm font-bold text-zinc-900 dark:text-white">
              {t('Help', 'Msaada')}
            </div>
            <div className="text-[11px] text-zinc-500 dark:text-zinc-400">
              {t(
                'Live Chat, Free Call-Back & FAQs, 24/7.',
                'Kuchati, kupigiwa simu bure na FAQs, masaa 24/7.',
              )}
            </div>
          </div>
          <ChevronDown
            className={`h-4 w-4 text-zinc-400 transition-transform ${
              helpExpanded ? 'rotate-180' : ''
            }`}
          />
        </button>

        {helpExpanded && (
          <div className="border-t border-zinc-200 dark:border-white/10 divide-y divide-zinc-200 dark:divide-white/10 text-xs">
            <button
              type="button"
              onClick={() => togglePane('faq')}
              className="flex w-full items-center justify-between px-4 py-3 font-bold text-zinc-900 hover:bg-zinc-50 dark:text-white dark:hover:bg-white/[0.03] cursor-pointer"
            >
              <span className="flex items-center gap-2.5">
                <MessageCircle className="h-4 w-4 text-[#9CE800]" />
                {t('Live Support & FAQs', 'Msaada & Maswali ya Mara kwa Mara')}
              </span>
              <ChevronRight className="h-4 w-4 text-zinc-400" />
            </button>

            <button
              type="button"
              onClick={() => togglePane('faq')}
              className="flex w-full items-center justify-between px-4 py-3 font-bold text-zinc-900 hover:bg-zinc-50 dark:text-white dark:hover:bg-white/[0.03] cursor-pointer"
            >
              <span>{t('Contact Support & FAQs', 'Maswali ya Mara kwa Mara (FAQs)')}</span>
              <ChevronRight className="h-4 w-4 text-zinc-400" />
            </button>

            {activeSettingsPane === 'faq' && (
              <div className="space-y-2 bg-zinc-50 p-3.5 dark:bg-[#161A1D]">
                {FAQS.map((item, idx) => (
                  <div
                    key={item.q}
                    className="border-b border-zinc-200 pb-2 last:border-b-0 last:pb-0 dark:border-white/10"
                  >
                    <button
                      type="button"
                      onClick={() => setOpenFaqIdx((c) => (c === idx ? null : idx))}
                      className="flex w-full items-center justify-between gap-2 text-left font-bold text-zinc-900 dark:text-white cursor-pointer"
                    >
                      <span>{lang === 'sw' ? item.qSw : item.q}</span>
                      <ChevronDown
                        className={`h-3.5 w-3.5 shrink-0 ${
                          openFaqIdx === idx ? 'rotate-180' : ''
                        }`}
                      />
                    </button>
                    {openFaqIdx === idx && (
                      <p className="mt-1.5 text-[11px] leading-relaxed text-zinc-600 dark:text-zinc-400">
                        {lang === 'sw' ? item.aSw : item.a}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            )}

            <button
              type="button"
              onClick={() => togglePane('terms')}
              className="flex w-full items-center justify-between px-4 py-3 font-bold text-zinc-900 hover:bg-zinc-50 dark:text-white dark:hover:bg-white/[0.03] cursor-pointer"
            >
              <span>{t('Terms & Conditions', 'Vigezo na Masharti')}</span>
              <ChevronRight className="h-4 w-4 text-zinc-400" />
            </button>

            {activeSettingsPane === 'terms' && (
              <div className="bg-zinc-50 p-3.5 text-[11px] leading-relaxed text-zinc-600 dark:bg-[#161A1D] dark:text-zinc-300">
                <div className="font-bold text-zinc-900 dark:text-white mb-1">
                  {t('Simulated Sportsbook Terms & Conditions', 'Masharti ya Michezo Iliyotengenezwa')}
                </div>
                {t(
                  'All sports fixtures, odds progressions, results, and casino games on VieBet are simulated using deterministic provably-fair algorithms. Deposits and withdrawals operate exclusively through Malipo PayWay (TSh 1,000 min – TSh 2,000,000 max deposit).',
                  'Mechi zote, odds, matokeo, na michezo ya kasino kwenye VieBet inaendeshwa kwa mfumo wa kompyuta wenye haki. Kuweka na kutoa pesa hufanyika kupitia Malipo PayWay pekee (TSh 1,000 – TSh 2,000,000).',
                )}
              </div>
            )}

            <button
              type="button"
              onClick={() => togglePane('privacy')}
              className="flex w-full items-center justify-between px-4 py-3 font-bold text-zinc-900 hover:bg-zinc-50 dark:text-white dark:hover:bg-white/[0.03] cursor-pointer"
            >
              <span>{t('Privacy Policy', 'Sera ya Faragha')}</span>
              <ChevronRight className="h-4 w-4 text-zinc-400" />
            </button>

            {activeSettingsPane === 'privacy' && (
              <div className="bg-zinc-50 p-3.5 text-[11px] leading-relaxed text-zinc-600 dark:bg-[#161A1D] dark:text-zinc-300">
                {t(
                  'Your phone number, email, and wallet balances are stored privately under Firebase security rules. Shared betslips never expose personal account information.',
                  'Namba yako ya simu, barua pepe, na salio lako vinahifadhiwa kwa usalama. Kushiriki mkeka hakuonyeshi taarifa zako binafsi.',
                )}
              </div>
            )}
          </div>
        )}
      </section>

      {/* Group Label */}
      <div className="px-1 pt-1 text-xs font-bold text-zinc-500 dark:text-zinc-400">
        {t('My Account', 'Akaunti Yangu')}
      </div>

      {/* Manage Account Accordion Card */}
      <section className="rounded-xl border border-zinc-200 bg-white shadow-sm dark:border-white/10 dark:bg-[#1E2326] overflow-hidden">
        <button
          type="button"
          onClick={() => setManageExpanded((v) => !v)}
          className="flex w-full items-center justify-between px-4 py-3.5 text-left hover:bg-zinc-50 dark:hover:bg-white/[0.03] cursor-pointer"
        >
          <span className="flex items-center gap-3 text-sm font-bold text-zinc-900 dark:text-white">
            <User className="h-4 w-4 text-zinc-500 dark:text-zinc-400" />
            <span>{t('Manage Account', 'Simamia Akaunti')}</span>
          </span>
          {manageExpanded ? (
            <ChevronUp className="h-4 w-4 text-zinc-400" />
          ) : (
            <ChevronDown className="h-4 w-4 text-zinc-400" />
          )}
        </button>

        {manageExpanded && (
          <div className="border-t border-zinc-200 dark:border-white/10 pb-2">
            {/* 1. Change Password */}
            <button
              type="button"
              onClick={() => togglePane('password')}
              className="flex w-full items-center justify-between px-4 py-3 text-left text-xs font-semibold text-zinc-800 hover:bg-zinc-50 dark:text-zinc-100 dark:hover:bg-white/[0.03] cursor-pointer"
            >
              <span className="flex items-center gap-3">
                <KeyRound className="h-4 w-4 text-zinc-500 dark:text-zinc-400" />
                <span>{t('Change Password', 'Badilisha Neno la siri')}</span>
              </span>
              <span className="text-[11px] font-bold text-zinc-400">
                {firebaseUser.emailVerified ? t('Verified', 'Imethibitishwa') : t('Security', 'Usalama')}
              </span>
            </button>

            {activeSettingsPane === 'password' && (
              <div className="mx-4 mb-2 space-y-2.5 rounded-lg border border-zinc-200 bg-zinc-50 p-3 text-xs dark:border-white/10 dark:bg-[#161A1D]">
                <div className="flex items-center justify-between">
                  <span className="text-zinc-500 dark:text-zinc-400">{t('Account Email', 'Barua pepe')}</span>
                  <span className="font-mono font-bold text-zinc-900 dark:text-white">{privateInfo.email}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-zinc-500 dark:text-zinc-400">{t('Verification Status', 'Hali ya Uthibitisho')}</span>
                  <span className="font-bold text-[#497B00] dark:text-[#9CE800]">
                    {firebaseUser.emailVerified ? t('Verified', 'Imethibitishwa') : t('Unverified', 'Haijathibitishwa')}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => void handlePasswordReset()}
                  className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-[#2A2F33] py-2 font-bold text-white hover:bg-[#353B40] cursor-pointer"
                >
                  <Lock className="h-3.5 w-3.5" />
                  <span>{t('Send Password Reset Email', 'Tuma Barua ya Kubadilisha Neno la siri')}</span>
                </button>
              </div>
            )}

            {/* 2. Personal Info */}
            <button
              type="button"
              onClick={() => togglePane('personal')}
              className="flex w-full items-center justify-between px-4 py-3 text-left text-xs font-semibold text-zinc-800 hover:bg-zinc-50 dark:text-zinc-100 dark:hover:bg-white/[0.03] cursor-pointer"
            >
              <span className="flex items-center gap-3">
                <User className="h-4 w-4 text-zinc-500 dark:text-zinc-400" />
                <span>{t('Personal Info', 'Taarifa Binafsi')}</span>
              </span>
              <ChevronRight className="h-4 w-4 text-zinc-400" />
            </button>

            {activeSettingsPane === 'personal' && (
              <form
                onSubmit={handleSaveProfile}
                className="mx-4 mb-2 space-y-2.5 rounded-lg border border-zinc-200 bg-zinc-50 p-3 text-xs dark:border-white/10 dark:bg-[#161A1D]"
              >
                <div>
                  <label className="mb-1 block font-bold text-zinc-700 dark:text-zinc-300">
                    {t('Full Name', 'Jina Kamili')}
                  </label>
                  <input
                    type="text"
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-zinc-900 dark:border-white/15 dark:bg-[#1E2326] dark:text-white"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-bold text-zinc-700 dark:text-zinc-300">
                    {t('Mobile Number', 'Namba ya Simu')}
                  </label>
                  <input
                    type="tel"
                    value={editPhone}
                    onChange={(e) => setEditPhone(e.target.value)}
                    className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 font-mono text-zinc-900 dark:border-white/15 dark:bg-[#1E2326] dark:text-white"
                  />
                </div>
                <button
                  type="submit"
                  disabled={savingProfile}
                  className="w-full rounded-lg bg-[#9CE800] py-2 font-black text-[#1B2023] hover:brightness-105 disabled:opacity-50 cursor-pointer"
                >
                  {savingProfile ? t('Saving...', 'Inahifadhi...') : t('Save Changes', 'Hifadhi Mabadiliko')}
                </button>
              </form>
            )}

            {/* 3. Notifications & Sound */}
            <button
              type="button"
              onClick={() => togglePane('notifications')}
              className="flex w-full items-center justify-between px-4 py-3 text-left text-xs font-semibold text-zinc-800 hover:bg-zinc-50 dark:text-zinc-100 dark:hover:bg-white/[0.03] cursor-pointer"
            >
              <span className="flex items-center gap-3">
                <Bell className="h-4 w-4 text-zinc-500 dark:text-zinc-400" />
                <span>{t('Notifications & Sound', 'Taarifa na Sauti')}</span>
              </span>
              <ChevronRight className="h-4 w-4 text-zinc-400" />
            </button>

            {activeSettingsPane === 'notifications' && (
              <div className="mx-4 mb-2 space-y-2 rounded-lg border border-zinc-200 bg-zinc-50 p-3 text-xs dark:border-white/10 dark:bg-[#161A1D]">
                {[
                  {
                    key: 'soundEnabled' as const,
                    label: t('Celebration Sound Effects (BOOM)', 'Sauti za Ushindi (BOOM)'),
                    icon: userPrefs.soundEnabled ? Volume2 : VolumeX,
                    value: userPrefs.soundEnabled,
                  },
                  {
                    key: 'notifBets' as const,
                    label: t('Bet Settlement Alerts', 'Taarifa za Matokeo ya Beti'),
                    icon: Bell,
                    value: userPrefs.notifBets,
                  },
                  {
                    key: 'notifPayments' as const,
                    label: t('Malipo PayWay Alerts', 'Taarifa za Malipo PayWay'),
                    icon: Bell,
                    value: userPrefs.notifPayments,
                  },
                  {
                    key: 'notifPromos' as const,
                    label: t('Jackpots & Bonus Alerts', 'Taarifa za Jackpot na Bonasi'),
                    icon: Bell,
                    value: userPrefs.notifPromos,
                  },
                ].map((pref) => {
                  const Icon = pref.icon;
                  return (
                    <label
                      key={pref.key}
                      className="flex cursor-pointer items-center justify-between py-1 text-zinc-800 dark:text-zinc-200"
                    >
                      <span className="flex items-center gap-2 font-semibold">
                        <Icon className="h-4 w-4 text-[#497B00] dark:text-[#9CE800]" />
                        {pref.label}
                      </span>
                      <input
                        type="checkbox"
                        checked={pref.value}
                        onChange={(e) =>
                          void updatePreferences({ [pref.key]: e.target.checked })
                        }
                        className="h-4 w-4 accent-[#9CE800]"
                      />
                    </label>
                  );
                })}
              </div>
            )}

            {/* 4. Bonuses */}
            <button
              type="button"
              onClick={() => togglePane('bonuses')}
              className="flex w-full items-center justify-between px-4 py-3 text-left text-xs font-semibold text-zinc-800 hover:bg-zinc-50 dark:text-zinc-100 dark:hover:bg-white/[0.03] cursor-pointer"
            >
              <span className="flex items-center gap-3">
                <Gift className="h-4 w-4 text-zinc-500 dark:text-zinc-400" />
                <span>{t('Bonuses & Rewards', 'Zawadi & Bonasi')}</span>
              </span>
              <ChevronRight className="h-4 w-4 text-zinc-400" />
            </button>

            {activeSettingsPane === 'bonuses' && (
              <div className="mx-4 mb-2 space-y-2 rounded-lg border border-zinc-200 bg-zinc-50 p-3 text-xs dark:border-white/10 dark:bg-[#161A1D]">
                <div className="flex items-center justify-between rounded bg-white px-2.5 py-2 dark:bg-[#1E2326]">
                  <span className="text-zinc-500 dark:text-zinc-400">{t('Promotional Bonus', 'Salio la Zawadi')}</span>
                  <span className="font-mono font-bold text-[#B88900] dark:text-[#F5C542]">
                    TSh {promoBalance.toLocaleString()}
                  </span>
                </div>
              </div>
            )}

            {/* 5. Dark Mode Toggle Switch (Exact Lime Pill Switch) */}
            <div className="flex items-center justify-between px-4 py-3 text-xs font-semibold text-zinc-800 dark:text-zinc-100">
              <div className="flex items-center gap-3">
                {resolvedTheme === 'dark' ? (
                  <Moon className="h-4 w-4 text-zinc-500 dark:text-zinc-400" />
                ) : (
                  <Sun className="h-4 w-4 text-zinc-500 dark:text-zinc-400" />
                )}
                <div>
                  <span>{t('Dark Mode', 'Mandhari ya Giza')}</span>
                  {preference === 'system' && (
                    <span className="ml-1.5 text-[10px] text-zinc-400">({t('Auto', 'Otomatiki')})</span>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setPreference('system');
                    void updatePreferences({ theme: 'system' });
                  }}
                  title={t('Use System Default Theme', 'Tumia Mandhari ya Simu')}
                  className={`flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-bold transition-colors cursor-pointer ${
                    preference === 'system'
                      ? 'bg-[#9CE800]/20 text-[#497B00] dark:text-[#9CE800]'
                      : 'text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200'
                  }`}
                >
                  <Monitor className="h-3 w-3" />
                  <span>{t('Auto', 'Auto')}</span>
                </button>

                <button
                  type="button"
                  role="switch"
                  aria-checked={resolvedTheme === 'dark'}
                  aria-label={t('Toggle Dark Mode', 'Badilisha Mandhari ya Giza')}
                  onClick={handleDarkModeToggle}
                  className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
                    resolvedTheme === 'dark' ? 'bg-[#9CE800]' : 'bg-zinc-300 dark:bg-[#2F363A]'
                  }`}
                >
                  <span
                    className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform ${
                      resolvedTheme === 'dark' ? 'translate-x-[22px]' : 'translate-x-0.5'
                    }`}
                  />
                </button>
              </div>
            </div>

            {/* 6. Change Language Pill (EN | SW) */}
            <div className="flex items-center justify-between px-4 py-3 text-xs font-semibold text-zinc-800 dark:text-zinc-100">
              <span className="flex items-center gap-3">
                <Languages className="h-4 w-4 text-zinc-500 dark:text-zinc-400" />
                <span>{t('Change Language', 'Badilisha Lugha')}</span>
              </span>

              <div className="inline-flex rounded-full bg-zinc-200 p-0.5 dark:bg-[#14171A]">
                {(['en', 'sw'] as const).map((code) => {
                  const active = lang === code;
                  return (
                    <button
                      key={code}
                      type="button"
                      onClick={() => setLang(code)}
                      className={`rounded-full px-2.5 py-1 text-[11px] font-extrabold uppercase transition-colors cursor-pointer ${
                        active
                          ? 'bg-white text-zinc-900 shadow-xs dark:bg-[#2E3438] dark:text-white'
                          : 'text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white'
                      }`}
                    >
                      {code.toUpperCase()}
                    </button>
                  );
                })}
              </div>
            </div>

            {settingsMsg && (
              <div
                className={`mx-4 mt-1 rounded-lg border px-3 py-2 text-xs font-bold ${
                  settingsMsg.ok
                    ? 'border-[#9CE800] bg-[#9CE800]/15 text-[#497B00] dark:text-[#9CE800]'
                    : 'border-rose-300 bg-rose-50 text-rose-700 dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-300'
                }`}
              >
                {settingsMsg.text}
              </div>
            )}
          </div>
        )}
      </section>

      {/* Group Label: More */}
      <div className="px-1 pt-1 text-xs font-bold text-zinc-500 dark:text-zinc-400">
        {t('More', 'Zaidi')}
      </div>

      {isAdmin && (
        <button
          type="button"
          onClick={() => onNavigate('admin')}
          className="flex w-full items-center justify-between rounded-xl border border-[#9CE800]/60 bg-[#9CE800]/10 px-4 py-3.5 text-left text-xs font-black text-[#3E6800] shadow-sm hover:bg-[#9CE800]/20 dark:border-[#9CE800]/40 dark:bg-[#9CE800]/10 dark:text-[#9CE800] transition-colors cursor-pointer"
        >
          <span className="flex items-center gap-3">
            <ShieldCheck className="h-4 w-4" />
            <span>{t('Open Admin Console', 'Fungua Admin Console')}</span>
          </span>
          <ChevronRight className="h-4 w-4" />
        </button>
      )}

      <button
        type="button"
        onClick={() => setDownloadModalOpen(true)}
        className="flex w-full items-center justify-between rounded-xl border border-zinc-200 bg-white px-4 py-3.5 text-left text-xs font-bold text-zinc-900 shadow-sm hover:bg-zinc-50 dark:border-white/10 dark:bg-[#1E2326] dark:text-white dark:hover:bg-[#252B2F] transition-colors cursor-pointer"
      >
        <span className="flex items-center gap-3">
          <Smartphone className="h-4 w-4 text-zinc-500 dark:text-zinc-400" />
          <span>Download App</span>
        </span>
        <ChevronRight className="h-4 w-4 text-zinc-400" />
      </button>

      <button
        type="button"
        onClick={() => onNavigate('transactions')}
        className="flex w-full items-center justify-between rounded-xl border border-zinc-200 bg-white px-4 py-3.5 text-left text-xs font-bold text-zinc-900 shadow-sm hover:bg-zinc-50 dark:border-white/10 dark:bg-[#1E2326] dark:text-white dark:hover:bg-[#252B2F] transition-colors cursor-pointer"
      >
        <span className="flex items-center gap-3">
          <FileText className="h-4 w-4 text-zinc-500 dark:text-zinc-400" />
          <span>{t('Transaction History', 'Historia ya Miamala')}</span>
        </span>
        <ChevronRight className="h-4 w-4 text-zinc-400" />
      </button>

      {/* Standalone Bottom Log Out Card — Matches Reference Screenshot */}
      <button
        type="button"
        disabled={signingOut}
        onClick={() => void handleSignOut()}
        className="w-full rounded-xl border border-zinc-200 bg-white px-4 py-3.5 text-left text-sm font-bold text-[#E53935] shadow-sm hover:bg-rose-50/70 dark:border-white/10 dark:bg-[#1E2326] dark:text-[#EF5350] dark:hover:bg-[#2A2224] transition-colors disabled:opacity-50 cursor-pointer"
      >
        {signingOut ? t('Logging out...', 'Inaondoka...') : t('Log Out', 'Ondoka')}
      </button>

      <DownloadAppModal open={downloadModalOpen} onClose={() => setDownloadModalOpen(false)} />
    </div>
  );
}
