import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { collection, doc, getDoc, getDocs, limit, query } from 'firebase/firestore';
import {
  AlertTriangle,
  ArrowLeftRight,
  BadgeCheck,
  Banknote,
  BarChart2,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  Copy,
  Database,
  ExternalLink,
  Gift,
  Globe,
  KeyRound,
  Lock,
  Megaphone,
  MinusCircle,
  PauseCircle,
  PlayCircle,
  PlusCircle,
  Power,
  RefreshCw,
  Search,
  Server,
  Shield,
  ShieldCheck,
  SlidersHorizontal,
  Trash2,
  Trophy,
  Unlock,
  Users,
  Wallet,
  XCircle,
} from 'lucide-react';
import { useAuth, type ReauditResultSummary } from '../context/AuthContext';
import { SPORTS_META } from '../lib/catalog';
import {
  clearQuotaFlagsToday,
  DEFAULT_SECONDARY_FIREBASE_CONFIG,
  getActiveDb,
  initSecondaryFirebase,
  isMirrorFallbackActive,
  reportDbQuotaExceeded,
  reportSecondaryPermissionDenied,
  SECONDARY_FIRESTORE_RULES_TEMPLATE,
  setFailoverPolicy,
  signInSecondaryWithGoogle,
  signOutSecondary,
  syncAllBetweenDatabases,
  type FailoverPolicy,
  type SecondaryFirebaseConfig,
} from '../lib/dualDb';
import {
  ADMIN_EMAIL,
  BALANCE_PAUSE_THRESHOLD,
  DEFAULT_MAX_BET,
  DEFAULT_MAX_WIN,
  FIRESTORE_UPGRADE_URL,
  MAX_DEPOSIT,
  MAX_WITHDRAWAL,
  MIN_DEPOSIT,
  MIN_WITHDRAWAL,
  OperationType,
  buildFirestoreErrorInfo,
  firebaseConfig,
  handleFirestoreError,
  isFirestorePermissionError,
  isFirestoreQuotaError,
} from '../lib/firebase';
import type { SimEvent } from '../lib/sim/types';
import type {
  BetRecord,
  GiftLogRecord,
  PublicMatch,
  UserAccount,
  UserPrivateInfo,
  WithdrawalRecord,
} from '../types/viebet';
import { TeamCrest } from './TeamCrest';

interface AdminTeamMeta {
  id: number;
  name: string;
  shortName: string;
  colors: { primary: string; secondary: string };
  rating: number;
  formation: string | null;
}

interface AdminMatchRow {
  matchId: string;
  leagueId: string;
  leagueName: string;
  country: string;
  sport: string;
  round: number;
  dateStr: string;
  status: 'upcoming' | 'live' | 'finished';
  clockLabel: string;
  kickoffAt: number;
  endsAt: number;
  homeName: string;
  awayName: string;
  home: AdminTeamMeta;
  away: AdminTeamMeta;
  committedHomeScore: number;
  committedAwayScore: number;
  committedWinner: string;
  periods: { label: string; home: number; away: number }[];
  homeRedCards: number;
  awayRedCards: number;
  homeYellowCards: number;
  awayYellowCards: number;
  seedHash: string;
  resultHash: string;
  readOnly: boolean;
}

interface AdminMatchDetail {
  matchId: string;
  leagueId: string;
  leagueName: string;
  country: string;
  sport: string;
  round: number;
  dateStr: string;
  status: 'upcoming' | 'live' | 'finished';
  clockLabel: string;
  kickoffAt: number;
  endsAt: number;
  home: AdminTeamMeta;
  away: AdminTeamMeta;
  committedHomeScore: number;
  committedAwayScore: number;
  committedWinner: string;
  periods: { label: string; home: number; away: number }[];
  stats: Record<string, [number, number]> | null;
  events: SimEvent[];
  redCards: { clock: string; side: string; teamName: string; reason: string }[];
  yellowCards: { clock: string; side: string; teamName: string }[];
  seedHash: string;
  resultHash: string;
  readOnly: boolean;
}

interface AdminUserRow {
  account: UserAccount;
  priv: UserPrivateInfo | null;
}

interface AdminApiKeyItem {
  id: string;
  name: string;
  prefix: string;
  last4: string;
  active: boolean;
  scope: 'all';
  createdAt: number;
  lastUsedAt?: number;
  requestCount: number;
}

type AdminTab = 'users' | 'results' | 'pays' | 'gifts' | 'predictor' | 'database';

function formatAdminEvent(ev: SimEvent, homeName: string, awayName: string) {
  const sideName = ev.side === 'home' ? homeName : ev.side === 'away' ? awayName : '';
  switch (ev.t) {
    case 'kickoff':
      return 'Kick-Off';
    case 'halftime':
      return `1st Half Ended (${ev.s?.[0] ?? 0}:${ev.s?.[1] ?? 0})`;
    case 'fulltime':
      return `Full Time (${ev.s?.[0] ?? 0}:${ev.s?.[1] ?? 0})`;
    case 'end':
      return `Match Finished (${ev.s?.[0] ?? 0}:${ev.s?.[1] ?? 0})`;
    case 'goal':
      return `GOAL — ${sideName}${ev.v === 'pen' ? ' (Penalty)' : ev.v === 'og' ? ' (Own Goal)' : ''} [${ev.s?.[0] ?? 0}:${ev.s?.[1] ?? 0}]`;
    case 'red':
      return `RED CARD — ${sideName} (${ev.v === 'second_yellow' ? '2nd Yellow' : 'Straight Red'})`;
    case 'yellow':
      return `Yellow Card — ${sideName}`;
    case 'penalty':
      return `Penalty Awarded — ${sideName}`;
    case 'pen_miss':
      return `Penalty Missed — ${sideName}`;
    case 'sub':
      return `Substitution — ${sideName}`;
    default:
      return `${ev.t.replace(/_/g, ' ')}${sideName ? ` · ${sideName}` : ''}`;
  }
}

export function AdminView({
  upcomingMatches,
  onOpenPredictor,
}: {
  upcomingMatches: PublicMatch[];
  onOpenPredictor?: () => void;
}) {
  const {
    firebaseUser,
    isAdmin,
    jackpots,
    paymentSettings,
    effectiveLimits,
    dualDbStatus,
    activeDbMode,
    sendGiftToUser,
    sendGiftToAllUsers,
    approveWithdrawal,
    rejectWithdrawal,
    updatePaymentSettings,
    reauditSettledBets,
    fetchUserBetsForAdmin,
    adjustUserBalance,
    setUserVerified,
    setUserAdminPower,
    setPredictorVisibility,
    setUserBettingPause,
    bulkHandleHighBalanceUsers,
    sendAdminAnnouncement,
    createJackpotPool,
    settleJackpotPool,
  } = useAuth();

  const [tab, setTab] = useState<AdminTab>('results');

  // RESULTS state
  const [adminMatches, setAdminMatches] = useState<AdminMatchRow[]>([]);
  const [matchFilter, setMatchFilter] = useState<'all' | 'upcoming' | 'live' | 'finished'>('all');
  const [dateFilter, setDateFilter] = useState<string>('all');
  const [matchSearch, setMatchSearch] = useState('');
  const [loadingMatches, setLoadingMatches] = useState(false);
  const [selectedMatchId, setSelectedMatchId] = useState<string | null>(null);
  const [matchDetail, setMatchDetail] = useState<AdminMatchDetail | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);

  // PAYS state
  const [allWithdrawals, setAllWithdrawals] = useState<WithdrawalRecord[]>([]);
  const [wdNote, setWdNote] = useState('Paid via Malipo PayWay');
  const [wdMsg, setWdMsg] = useState<{ ok: boolean; text: string } | null>(null);

  // PAYS Settings state
  const [customLimitsOn, setCustomLimitsOn] = useState(paymentSettings.customLimitsEnabled);
  const [minDepInput, setMinDepInput] = useState(String(paymentSettings.minDeposit));
  const [maxDepInput, setMaxDepInput] = useState(String(paymentSettings.maxDeposit));
  const [minWdInput, setMinWdInput] = useState(String(paymentSettings.minWithdrawal));
  const [maxWdInput, setMaxWdInput] = useState(String(paymentSettings.maxWithdrawal));
  const [maxWinInput, setMaxWinInput] = useState(String(paymentSettings.maxWinAmount));
  const [maxBetInput, setMaxBetInput] = useState(String(paymentSettings.maxBetAmount));
  const [balancePauseInput, setBalancePauseInput] = useState(
    String(paymentSettings.balancePauseThreshold ?? BALANCE_PAUSE_THRESHOLD),
  );
  const [blackSysOn, setBlackSysOn] = useState(paymentSettings.blackSystemEnabled);
  const [settingsBusy, setSettingsBusy] = useState(false);
  const [settingsMsg, setSettingsMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [auditBusy, setAuditBusy] = useState(false);
  const [auditResult, setAuditResult] = useState<ReauditResultSummary | null>(null);
  const [auditError, setAuditError] = useState<string | null>(null);

  // PREDICTOR & API KEYS state
  const [apiKeys, setApiKeys] = useState<AdminApiKeyItem[]>([]);
  const [apiKeysBusy, setApiKeysBusy] = useState(false);
  const [newKeyName, setNewKeyName] = useState('External Predictor Site');
  const [newlyGeneratedKey, setNewlyGeneratedKey] = useState<string | null>(null);
  const [apiKeyMsg, setApiKeyMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [copiedNewKey, setCopiedNewKey] = useState(false);

  // HIGH BALANCE RULE bulk helper state & quota warning
  const [highBalanceBusy, setHighBalanceBusy] = useState(false);
  const [highBalanceMsg, setHighBalanceMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [quotaWarning, setQuotaWarning] = useState<string | null>(null);
  const usersLoadedRef = useRef(false);
  const giftsLoadedRef = useRef(false);
  const withdrawalsLoadedRef = useRef(false);

  // DUAL DATABASE (Secondary Account Failover & Sync) state
  const [secConfigPaste, setSecConfigPaste] = useState('');
  const [secApiKey, setSecApiKey] = useState(
    () => dualDbStatus.config?.apiKey || DEFAULT_SECONDARY_FIREBASE_CONFIG.apiKey,
  );
  const [secAuthDomain, setSecAuthDomain] = useState(
    () => dualDbStatus.config?.authDomain || DEFAULT_SECONDARY_FIREBASE_CONFIG.authDomain,
  );
  const [secProjectId, setSecProjectId] = useState(
    () => dualDbStatus.config?.projectId || DEFAULT_SECONDARY_FIREBASE_CONFIG.projectId,
  );
  const [secAppId, setSecAppId] = useState(
    () => dualDbStatus.config?.appId || DEFAULT_SECONDARY_FIREBASE_CONFIG.appId,
  );
  const [secDbId, setSecDbId] = useState(
    () =>
      dualDbStatus.config?.firestoreDatabaseId ||
      DEFAULT_SECONDARY_FIREBASE_CONFIG.firestoreDatabaseId,
  );
  const [dbBusy, setDbBusy] = useState(false);
  const [dbMsg, setDbMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [syncProgress, setSyncProgress] = useState<string | null>(null);
  const [syncSummary, setSyncSummary] = useState<{
    totalDocs: number;
    collections: Record<string, number>;
    errors: string[];
  } | null>(null);
  const [copiedRules, setCopiedRules] = useState(false);

  useEffect(() => {
    if (dualDbStatus.config) {
      setSecApiKey((prev) => prev || dualDbStatus.config?.apiKey || '');
      setSecAuthDomain((prev) => prev || dualDbStatus.config?.authDomain || '');
      setSecProjectId((prev) => prev || dualDbStatus.config?.projectId || '');
      setSecAppId((prev) => prev || dualDbStatus.config?.appId || '');
      setSecDbId((prev) => prev || dualDbStatus.config?.firestoreDatabaseId || '(default)');
    }
  }, [dualDbStatus.config]);

  useEffect(() => {
    usersLoadedRef.current = false;
    withdrawalsLoadedRef.current = false;
    giftsLoadedRef.current = false;
    setQuotaWarning(null);
  }, [activeDbMode]);

  const reportFirestoreFailure = useCallback(
    (err: unknown, op: OperationType, path: string) => {
      if (isFirestoreQuotaError(err)) {
        console.error(
          'Firestore Quota Exceeded:',
          JSON.stringify(buildFirestoreErrorInfo(err, op, path)),
        );
        const switched = reportDbQuotaExceeded(activeDbMode);
        if (switched) {
          setQuotaWarning(
            `Database 1 daily quota exceeded — automatically failed over to Backup Database #2.`,
          );
        } else {
          setQuotaWarning(
            `Firestore free daily read limit exceeded (resets daily at midnight Pacific). Connect a Secondary Firebase Account under the DB Sync tab to continue immediately without interruption.`,
          );
        }
        return;
      }
      handleFirestoreError(err, op, path);
    },
    [activeDbMode],
  );

  useEffect(() => {
    setCustomLimitsOn(paymentSettings.customLimitsEnabled);
    setMinDepInput(String(paymentSettings.minDeposit));
    setMaxDepInput(String(paymentSettings.maxDeposit));
    setMinWdInput(String(paymentSettings.minWithdrawal));
    setMaxWdInput(String(paymentSettings.maxWithdrawal));
    setMaxWinInput(String(paymentSettings.maxWinAmount));
    setMaxBetInput(String(paymentSettings.maxBetAmount));
    setBalancePauseInput(String(paymentSettings.balancePauseThreshold ?? BALANCE_PAUSE_THRESHOLD));
    setBlackSysOn(paymentSettings.blackSystemEnabled);
  }, [paymentSettings]);

  // USERS & INSPECTOR & GIFTS/ANNOUNCEMENTS state
  const [usersList, setUsersList] = useState<AdminUserRow[]>([]);
  const [userSearch, setUserSearch] = useState('');
  const [inspectedUserUid, setInspectedUserUid] = useState<string | null>(null);
  const [inspectedBets, setInspectedBets] = useState<BetRecord[]>([]);
  const [inspectedBetsFilter, setInspectedBetsFilter] = useState<'all' | 'pending' | 'won' | 'lost' | 'cashed_out'>('all');
  const [loadingUserBets, setLoadingUserBets] = useState(false);
  const [adjMode, setAdjMode] = useState<'credit' | 'deduct'>('credit');
  const [adjAmount, setAdjAmount] = useState('5000');
  const [adjReason, setAdjReason] = useState('');
  const [directMsgTitle, setDirectMsgTitle] = useState('Account Notice');
  const [directMsgBody, setDirectMsgBody] = useState('');
  const [userActionBusy, setUserActionBusy] = useState(false);
  const [userActionMsg, setUserActionMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const [giftLogs, setGiftLogs] = useState<GiftLogRecord[]>([]);
  const [targetUid, setTargetUid] = useState('');
  const [giftAmount, setGiftAmount] = useState('10000');
  const [giftNote, setGiftNote] = useState('Welcome Gift Bonus');
  const [allGiftAmount, setAllGiftAmount] = useState('5000');
  const [allGiftNote, setAllGiftNote] = useState('Platform Bonus Drop');
  const [annTargetUid, setAnnTargetUid] = useState<string>('all');
  const [annTitle, setAnnTitle] = useState('');
  const [annBody, setAnnBody] = useState('');
  const [giftMsg, setGiftMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const [jpTitle, setJpTitle] = useState('Admin Special 8-Match Jackpot');
  const [jpFee, setJpFee] = useState('1000');
  const [jpSeed, setJpSeed] = useState('10000000');

  const fetchAdminMatches = useCallback(async () => {
    if (!firebaseUser || !isAdmin) return;
    setLoadingMatches(true);
    try {
      const token = await firebaseUser.getIdToken();
      const params = new URLSearchParams({
        limit: '180',
        status: matchFilter,
        date: dateFilter,
      });
      const res = await fetch(`/api/admin/matches?${params.toString()}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const data = await res.json();
        setAdminMatches(data.matches || []);
      }
    } finally {
      setLoadingMatches(false);
    }
  }, [firebaseUser, isAdmin, matchFilter, dateFilter]);

  useEffect(() => {
    if (!firebaseUser || !isAdmin || !selectedMatchId) {
      setMatchDetail(null);
      return;
    }
    let active = true;
    setLoadingDetail(true);
    const loadDetail = async () => {
      try {
        const token = await firebaseUser.getIdToken();
        const res = await fetch(`/api/admin/matches/${encodeURIComponent(selectedMatchId)}`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!res.ok) return;
        const data = (await res.json()) as { match: AdminMatchDetail };
        if (active) setMatchDetail(data.match);
      } finally {
        if (active) setLoadingDetail(false);
      }
    };
    void loadDetail();
    return () => {
      active = false;
    };
  }, [firebaseUser, isAdmin, selectedMatchId]);

  const fetchAdminMirrorState = useCallback(async () => {
    if (!firebaseUser) return null;
    try {
      const token = await firebaseUser.getIdToken();
      const res = await fetch('/api/db/mirror/admin-state', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        return (await res.json()) as {
          users?: AdminUserRow[];
          withdrawals?: WithdrawalRecord[];
          giftLogs?: GiftLogRecord[];
        };
      }
    } catch {
      // ignore
    }
    return null;
  }, [firebaseUser]);

  const loadUsers = useCallback(async () => {
    if (!isAdmin) return;
    if (isMirrorFallbackActive()) {
      const mirrorData = await fetchAdminMirrorState();
      if (mirrorData?.users) {
        setUsersList(mirrorData.users);
        if (mirrorData.users.length > 0) {
          setTargetUid((prev) => prev || mirrorData.users![0].account.uid);
        }
        setQuotaWarning(null);
      }
      return;
    }

    try {
      const db = getActiveDb();
      const snap = await getDocs(query(collection(db, 'users'), limit(100)));
      const rows: AdminUserRow[] = await Promise.all(
        snap.docs.map(async (u) => {
          const acc = u.data() as UserAccount;
          const pSnap = await getDoc(doc(db, 'users', u.id, 'private', 'info'));
          return {
            account: acc,
            priv: pSnap.exists() ? (pSnap.data() as UserPrivateInfo) : null,
          };
        }),
      );
      setUsersList(rows);
      if (rows.length > 0) {
        setTargetUid((prev) => prev || rows[0].account.uid);
      }
      setQuotaWarning(null);
      if (firebaseUser) {
        void firebaseUser.getIdToken().then((token) => {
          void fetch('/api/db/mirror/admin-snapshot', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify({ users: rows }),
          }).catch(() => undefined);
        });
      }
    } catch (err) {
      if (isFirestoreQuotaError(err)) {
        reportDbQuotaExceeded(activeDbMode);
      } else if (activeDbMode === 'secondary' && isFirestorePermissionError(err)) {
        reportSecondaryPermissionDenied();
      }
      const mirrorData = await fetchAdminMirrorState();
      if (mirrorData?.users) {
        setUsersList(mirrorData.users);
        if (mirrorData.users.length > 0) {
          setTargetUid((prev) => prev || mirrorData.users![0].account.uid);
        }
        setQuotaWarning(null);
      } else {
        reportFirestoreFailure(err, OperationType.LIST, 'users');
      }
    }
  }, [isAdmin, activeDbMode, firebaseUser, fetchAdminMirrorState, reportFirestoreFailure]);

  const loadWithdrawals = useCallback(async () => {
    if (!isAdmin) return;
    if (isMirrorFallbackActive()) {
      const mirrorData = await fetchAdminMirrorState();
      if (mirrorData?.withdrawals) {
        const list = [...mirrorData.withdrawals];
        list.sort((a, b) => {
          if (a.status === 'pending' && b.status !== 'pending') return -1;
          if (a.status !== 'pending' && b.status === 'pending') return 1;
          return String(b.id).localeCompare(String(a.id));
        });
        setAllWithdrawals(list);
        setQuotaWarning(null);
      }
      return;
    }

    try {
      const db = getActiveDb();
      const snap = await getDocs(query(collection(db, 'withdrawals'), limit(60)));
      const list = snap.docs.map((d) => d.data() as WithdrawalRecord);
      list.sort((a, b) => {
        if (a.status === 'pending' && b.status !== 'pending') return -1;
        if (a.status !== 'pending' && b.status === 'pending') return 1;
        return String(b.id).localeCompare(String(a.id));
      });
      setAllWithdrawals(list);
      setQuotaWarning(null);
      if (firebaseUser) {
        void firebaseUser.getIdToken().then((token) => {
          void fetch('/api/db/mirror/admin-snapshot', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify({ withdrawals: list }),
          }).catch(() => undefined);
        });
      }
    } catch (err) {
      if (isFirestoreQuotaError(err)) {
        reportDbQuotaExceeded(activeDbMode);
      } else if (activeDbMode === 'secondary' && isFirestorePermissionError(err)) {
        reportSecondaryPermissionDenied();
      }
      const mirrorData = await fetchAdminMirrorState();
      if (mirrorData?.withdrawals) {
        const list = [...mirrorData.withdrawals];
        list.sort((a, b) => {
          if (a.status === 'pending' && b.status !== 'pending') return -1;
          if (a.status !== 'pending' && b.status === 'pending') return 1;
          return String(b.id).localeCompare(String(a.id));
        });
        setAllWithdrawals(list);
        setQuotaWarning(null);
      } else {
        reportFirestoreFailure(err, OperationType.LIST, 'withdrawals');
      }
    }
  }, [isAdmin, activeDbMode, firebaseUser, fetchAdminMirrorState, reportFirestoreFailure]);

  const loadGiftLogs = useCallback(async () => {
    if (!isAdmin) return;
    if (isMirrorFallbackActive()) {
      const mirrorData = await fetchAdminMirrorState();
      if (mirrorData?.giftLogs) {
        const list = [...mirrorData.giftLogs];
        list.sort((a, b) => String(b.id).localeCompare(String(a.id)));
        setGiftLogs(list);
        setQuotaWarning(null);
      }
      return;
    }

    try {
      const db = getActiveDb();
      const snap = await getDocs(query(collection(db, 'gift_logs'), limit(40)));
      const list = snap.docs.map((d) => d.data() as GiftLogRecord);
      list.sort((a, b) => String(b.id).localeCompare(String(a.id)));
      setGiftLogs(list);
      setQuotaWarning(null);
    } catch (err) {
      if (isFirestoreQuotaError(err)) {
        reportDbQuotaExceeded(activeDbMode);
      } else if (activeDbMode === 'secondary' && isFirestorePermissionError(err)) {
        reportSecondaryPermissionDenied();
      }
      const mirrorData = await fetchAdminMirrorState();
      if (mirrorData?.giftLogs) {
        const list = [...mirrorData.giftLogs];
        list.sort((a, b) => String(b.id).localeCompare(String(a.id)));
        setGiftLogs(list);
        setQuotaWarning(null);
      } else {
        reportFirestoreFailure(err, OperationType.LIST, 'gift_logs');
      }
    }
  }, [isAdmin, activeDbMode, fetchAdminMirrorState, reportFirestoreFailure]);

  useEffect(() => {
    if (!isAdmin) return;
    void fetchAdminMatches();
  }, [isAdmin, fetchAdminMatches]);

  // Lazy, quota-efficient bounded loads only when needed (no always-on unbounded collection listeners)
  useEffect(() => {
    if (!isAdmin) return;
    if ((tab === 'users' || tab === 'gifts') && !usersLoadedRef.current) {
      usersLoadedRef.current = true;
      void loadUsers();
    }
    if (tab === 'pays' && !withdrawalsLoadedRef.current) {
      withdrawalsLoadedRef.current = true;
      void loadWithdrawals();
    }
    if (tab === 'gifts' && !giftsLoadedRef.current) {
      giftsLoadedRef.current = true;
      void loadGiftLogs();
    }
  }, [isAdmin, tab, activeDbMode, loadUsers, loadWithdrawals, loadGiftLogs]);

  const uniqueDates = useMemo(
    () => Array.from(new Set(adminMatches.map((m) => m.dateStr).filter(Boolean))).sort(),
    [adminMatches],
  );

  const filteredMatches = useMemo(() => {
    const q = matchSearch.trim().toLowerCase();
    if (!q) return adminMatches;
    return adminMatches.filter(
      (m) =>
        m.homeName.toLowerCase().includes(q) ||
        m.awayName.toLowerCase().includes(q) ||
        m.leagueName.toLowerCase().includes(q),
    );
  }, [adminMatches, matchSearch]);

  const filteredUsers = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    if (!q) return usersList;
    return usersList.filter(
      (u) =>
        u.account.displayName.toLowerCase().includes(q) ||
        (u.priv?.phone || '').toLowerCase().includes(q) ||
        (u.priv?.email || '').toLowerCase().includes(q),
    );
  }, [usersList, userSearch]);

  if (!isAdmin) {
    return (
      <div className="max-w-xl mx-auto px-4 py-16 text-center space-y-3">
        <Lock className="w-8 h-8 text-[#252A2D] dark:text-[#9CE800] mx-auto" />
        <h1 className="text-xl font-extrabold text-[#252A2D] dark:text-white">
          Restricted Admin Console
        </h1>
        <p className="text-sm text-[#6F7679] dark:text-slate-400">
          Only verified Admin accounts can access match results, payout approvals, and gift tools.
        </p>
      </div>
    );
  }

  const handleSendSingleGift = async (e: React.FormEvent) => {
    e.preventDefault();
    setGiftMsg(null);
    const chosen = usersList.find((u) => u.account.uid === targetUid);
    if (!chosen) {
      setGiftMsg({ ok: false, text: 'Select a target user.' });
      return;
    }
    setBusy(true);
    try {
      await sendGiftToUser(
        chosen.account.uid,
        `${chosen.account.displayName} (${chosen.priv?.phone || chosen.priv?.email || chosen.account.uid})`,
        Number(giftAmount),
        giftNote,
      );
      setGiftMsg({
        ok: true,
        text: `Sent TSH ${Number(giftAmount).toLocaleString()} Gift to ${chosen.account.displayName}.`,
      });
      await Promise.all([loadUsers(), loadGiftLogs()]);
    } catch (err) {
      setGiftMsg({ ok: false, text: err instanceof Error ? err.message : 'Gift failed.' });
    } finally {
      setBusy(false);
    }
  };

  const handleSendAllGift = async (e: React.FormEvent) => {
    e.preventDefault();
    setGiftMsg(null);
    setBusy(true);
    try {
      const count = await sendGiftToAllUsers(Number(allGiftAmount), allGiftNote);
      setGiftMsg({
        ok: true,
        text: `Sent TSH ${Number(allGiftAmount).toLocaleString()} Gift to all ${count} registered users!`,
      });
      await Promise.all([loadUsers(), loadGiftLogs()]);
    } catch (err) {
      setGiftMsg({ ok: false, text: err instanceof Error ? err.message : 'Broadcast gift failed.' });
    } finally {
      setBusy(false);
    }
  };

  const handleApproveWd = async (w: WithdrawalRecord) => {
    setWdMsg(null);
    setBusy(true);
    try {
      await approveWithdrawal(w, wdNote);
      setWdMsg({
        ok: true,
        text: `Approved & marked paid: TSH ${w.amount.toLocaleString()} to ${w.phone}.`,
      });
      await loadWithdrawals();
    } catch (err) {
      setWdMsg({ ok: false, text: err instanceof Error ? err.message : 'Approval failed.' });
    } finally {
      setBusy(false);
    }
  };

  const handleRejectWd = async (w: WithdrawalRecord) => {
    setWdMsg(null);
    setBusy(true);
    try {
      await rejectWithdrawal(w, 'Rejected & refunded to Wallet Balance');
      setWdMsg({
        ok: true,
        text: `Rejected & refunded TSH ${w.amount.toLocaleString()} to ${w.displayName}.`,
      });
      await Promise.all([loadUsers(), loadWithdrawals()]);
    } catch (err) {
      setWdMsg({ ok: false, text: err instanceof Error ? err.message : 'Rejection failed.' });
    } finally {
      setBusy(false);
    }
  };

  const handleSavePaymentSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSettingsMsg(null);
    setSettingsBusy(true);
    try {
      await updatePaymentSettings({
        customLimitsEnabled: customLimitsOn,
        minDeposit: Math.round(Number(minDepInput) || MIN_DEPOSIT),
        maxDeposit: Math.round(Number(maxDepInput) || MAX_DEPOSIT),
        minWithdrawal: Math.round(Number(minWdInput) || MIN_WITHDRAWAL),
        maxWithdrawal: Math.round(Number(maxWdInput) || MAX_WITHDRAWAL),
        maxWinAmount: Math.round(Number(maxWinInput) || DEFAULT_MAX_WIN),
        maxBetAmount: Math.round(Number(maxBetInput) || DEFAULT_MAX_BET),
        blackSystemEnabled: blackSysOn,
        blackSystemPct: 30,
        predictorPublic: paymentSettings.predictorPublic,
        balancePauseThreshold: Math.max(
          100_000,
          Math.round(Number(balancePauseInput) || BALANCE_PAUSE_THRESHOLD),
        ),
      });
      setSettingsMsg({
        ok: true,
        text: 'Payment limits, 100M balance pause threshold, and clearance settings saved & synced live.',
      });
    } catch (err) {
      setSettingsMsg({
        ok: false,
        text: err instanceof Error ? err.message : 'Failed to update settings.',
      });
    } finally {
      setSettingsBusy(false);
    }
  };

  const handleResetDefaultLimits = () => {
    setMinDepInput(String(MIN_DEPOSIT));
    setMaxDepInput(String(MAX_DEPOSIT));
    setMinWdInput(String(MIN_WITHDRAWAL));
    setMaxWdInput(String(MAX_WITHDRAWAL));
    setMaxWinInput(String(DEFAULT_MAX_WIN));
    setMaxBetInput(String(DEFAULT_MAX_BET));
    setBalancePauseInput(String(BALANCE_PAUSE_THRESHOLD));
  };

  const handleGlobalReaudit = async () => {
    setAuditError(null);
    setAuditBusy(true);
    try {
      const summary = await reauditSettledBets('all');
      setAuditResult(summary);
      if (summary.corrected > 0) {
        await loadUsers();
      }
    } catch (err) {
      setAuditError(err instanceof Error ? err.message : 'Bet re-audit failed.');
    } finally {
      setAuditBusy(false);
    }
  };

  const handleCreateJackpot = async (e: React.FormEvent) => {
    e.preventDefault();
    const poolMatches = upcomingMatches
      .filter((m) => m.status !== 'finished')
      .slice(0, 8)
      .map((m) => ({ matchId: m.matchId, label: `${m.home.name} vs ${m.away.name}` }));
    if (poolMatches.length < 4) return;
    await createJackpotPool(jpTitle, Number(jpFee), Number(jpSeed), poolMatches);
  };

  const handleSettleOpenJackpot = async (jp: (typeof jackpots)[number]) => {
    const results: Record<string, '1' | 'X' | '2'> = {};
    try {
      const res = await fetch('/api/jackpots/resolve-matches', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ matchIds: jp.matchIds, matchLabels: jp.matchLabels }),
      });
      if (res.ok) {
        const data = (await res.json()) as {
          results?: Record<string, '1' | 'X' | '2'>;
        };
        if (data.results) {
          for (const mId of jp.matchIds) {
            const r = data.results[mId];
            if (r === '1' || r === 'X' || r === '2') {
              results[mId] = r;
            }
          }
        }
      }
    } catch {
      // fallback to adminMatches below
    }

    jp.matchIds.forEach((mId) => {
      if (results[mId]) return;
      const m = adminMatches.find((x) => x.matchId === mId);
      if (m) {
        results[mId] =
          m.committedWinner === 'home' ? '1' : m.committedWinner === 'away' ? '2' : 'X';
      } else {
        results[mId] = 'X';
      }
    });
    await settleJackpotPool(jp, results);
  };

  const handleOpenInspectUser = async (uid: string) => {
    setInspectedUserUid(uid);
    setInspectedBetsFilter('all');
    setUserActionMsg(null);
    setAdjReason('');
    setDirectMsgBody('');
    setLoadingUserBets(true);
    try {
      const rows = await fetchUserBetsForAdmin(uid);
      setInspectedBets(rows);
    } catch (err) {
      setUserActionMsg({ ok: false, text: err instanceof Error ? err.message : 'Failed to load user bets.' });
      setInspectedBets([]);
    } finally {
      setLoadingUserBets(false);
    }
  };

  const handleAdjustBalance = async (e: React.FormEvent, row: AdminUserRow) => {
    e.preventDefault();
    setUserActionMsg(null);
    const raw = Math.round(Number(adjAmount) || 0);
    if (raw <= 0) {
      setUserActionMsg({ ok: false, text: 'Enter a valid adjustment amount above 0.' });
      return;
    }
    const delta = adjMode === 'credit' ? raw : -raw;
    setUserActionBusy(true);
    try {
      const newBal = await adjustUserBalance({
        targetUid: row.account.uid,
        targetName: row.account.displayName,
        delta,
        reason: adjReason,
      });
      setUserActionMsg({
        ok: true,
        text: `${delta > 0 ? 'Credited' : 'Deducted'} TSh ${raw.toLocaleString()}. New balance: TSh ${newBal.toLocaleString()}.`,
      });
      setAdjReason('');
      await loadUsers();
    } catch (err) {
      setUserActionMsg({ ok: false, text: err instanceof Error ? err.message : 'Balance adjustment failed.' });
    } finally {
      setUserActionBusy(false);
    }
  };

  const handleToggleVerified = async (row: AdminUserRow) => {
    setUserActionMsg(null);
    setUserActionBusy(true);
    const next = !(row.account.verified === true);
    try {
      await setUserVerified({ targetUid: row.account.uid, verified: next });
      setUserActionMsg({
        ok: true,
        text: `${row.account.displayName} is now ${next ? 'Verified' : 'Unverified'}.`,
      });
      await loadUsers();
    } catch (err) {
      setUserActionMsg({ ok: false, text: err instanceof Error ? err.message : 'Failed to update verification.' });
    } finally {
      setUserActionBusy(false);
    }
  };

  const handleToggleAdminPower = async (row: AdminUserRow) => {
    setUserActionMsg(null);
    setUserActionBusy(true);
    const nextGrant = row.account.role !== 'admin';
    try {
      await setUserAdminPower({
        targetUid: row.account.uid,
        targetEmail: row.priv?.email,
        targetName: row.account.displayName,
        targetPhone: row.priv?.phone,
        grant: nextGrant,
      });
      setUserActionMsg({
        ok: true,
        text: nextGrant
          ? `Granted Admin Console power to ${row.account.displayName}.`
          : `Revoked Admin Console power from ${row.account.displayName}.`,
      });
      await loadUsers();
    } catch (err) {
      setUserActionMsg({ ok: false, text: err instanceof Error ? err.message : 'Failed to update admin role.' });
    } finally {
      setUserActionBusy(false);
    }
  };

  const handleSendDirectMessage = async (e: React.FormEvent, row: AdminUserRow) => {
    e.preventDefault();
    setUserActionMsg(null);
    setUserActionBusy(true);
    try {
      await sendAdminAnnouncement({
        targetUid: row.account.uid,
        title: directMsgTitle,
        message: directMsgBody,
      });
      setUserActionMsg({ ok: true, text: `Message sent to ${row.account.displayName}'s My Account Inbox.` });
      setDirectMsgBody('');
    } catch (err) {
      setUserActionMsg({ ok: false, text: err instanceof Error ? err.message : 'Failed to send message.' });
    } finally {
      setUserActionBusy(false);
    }
  };

  const handleSendAnnouncement = async (e: React.FormEvent) => {
    e.preventDefault();
    setGiftMsg(null);
    setBusy(true);
    try {
      const count = await sendAdminAnnouncement({
        targetUid: annTargetUid,
        title: annTitle,
        message: annBody,
      });
      setGiftMsg({
        ok: true,
        text: `Announcement delivered to ${count} user${count === 1 ? '' : 's'}' My Account Messages.`,
      });
      setAnnTitle('');
      setAnnBody('');
    } catch (err) {
      setGiftMsg({ ok: false, text: err instanceof Error ? err.message : 'Failed to send announcement.' });
    } finally {
      setBusy(false);
    }
  };

  const loadApiKeys = useCallback(async () => {
    if (!firebaseUser || !isAdmin) return;
    setApiKeysBusy(true);
    try {
      const token = await firebaseUser.getIdToken();
      const res = await fetch('/api/admin/api-keys', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) return;
      const data = (await res.json()) as { keys?: AdminApiKeyItem[] };
      if (Array.isArray(data.keys)) setApiKeys(data.keys);
    } finally {
      setApiKeysBusy(false);
    }
  }, [firebaseUser, isAdmin]);

  useEffect(() => {
    if (tab === 'predictor') {
      void loadApiKeys();
    }
  }, [tab, loadApiKeys]);

  const handleCreateApiKey = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser) return;
    setApiKeysBusy(true);
    setApiKeyMsg(null);
    setNewlyGeneratedKey(null);
    try {
      const token = await firebaseUser.getIdToken();
      const res = await fetch('/api/admin/api-keys', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ name: newKeyName.trim() || 'VieBet Predictor Key' }),
      });
      const data = (await res.json()) as {
        error?: string;
        apiKey?: AdminApiKeyItem & { rawKey?: string };
      };
      if (!res.ok) {
        setApiKeyMsg({ ok: false, text: data.error || 'Failed to generate API key.' });
        return;
      }
      if (data.apiKey?.rawKey) {
        setNewlyGeneratedKey(data.apiKey.rawKey);
      }
      setApiKeyMsg({ ok: true, text: 'API key generated. Copy it now before leaving this view.' });
      await loadApiKeys();
    } catch (err) {
      setApiKeyMsg({ ok: false, text: err instanceof Error ? err.message : 'Key generation failed.' });
    } finally {
      setApiKeysBusy(false);
    }
  };

  const handleToggleApiKeyActive = async (keyItem: AdminApiKeyItem) => {
    if (!firebaseUser) return;
    setApiKeysBusy(true);
    try {
      const token = await firebaseUser.getIdToken();
      const res = await fetch(`/api/admin/api-keys/${encodeURIComponent(keyItem.id)}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ active: !keyItem.active }),
      });
      if (res.ok) await loadApiKeys();
    } finally {
      setApiKeysBusy(false);
    }
  };

  const handleDeleteApiKey = async (keyItem: AdminApiKeyItem) => {
    if (!firebaseUser) return;
    setApiKeysBusy(true);
    try {
      const token = await firebaseUser.getIdToken();
      const res = await fetch(`/api/admin/api-keys/${encodeURIComponent(keyItem.id)}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) await loadApiKeys();
    } finally {
      setApiKeysBusy(false);
    }
  };

  const handleTogglePredictorVisibility = async () => {
    setApiKeysBusy(true);
    setApiKeyMsg(null);
    try {
      const nextPublic = !paymentSettings.predictorPublic;
      await setPredictorVisibility(nextPublic);
      setApiKeyMsg({
        ok: true,
        text: nextPublic
          ? 'Predictor website is now PUBLIC (open to anyone).'
          : 'Predictor website is now PRIVATE (requires Admin login or valid API key).',
      });
    } catch (err) {
      setApiKeyMsg({ ok: false, text: err instanceof Error ? err.message : 'Failed to update visibility.' });
    } finally {
      setApiKeysBusy(false);
    }
  };

  const handleToggleUserBettingPause = async (
    row: AdminUserRow,
    opts: { paused: boolean; exempt?: boolean },
  ) => {
    setUserActionMsg(null);
    setUserActionBusy(true);
    try {
      await setUserBettingPause({
        targetUid: row.account.uid,
        paused: opts.paused,
        exempt: opts.exempt,
        reason: opts.exempt
          ? 'Admin granted exemption from the 100,000,000 TSh balance pause rule.'
          : opts.paused === false
            ? 'Admin unlocked your betting permissions.'
            : 'Admin paused betting pending withdrawal to or below balance threshold.',
      });
      setUserActionMsg({
        ok: true,
        text: 'Updated user high-balance betting rule settings.',
      });
      await loadUsers();
    } catch (err) {
      setUserActionMsg({ ok: false, text: err instanceof Error ? err.message : 'Update failed.' });
    } finally {
      setUserActionBusy(false);
    }
  };

  const handleBulkHighBalanceAction = async (mode: 'pause_all' | 'exempt_all') => {
    setHighBalanceBusy(true);
    setHighBalanceMsg(null);
    try {
      const { scanned, updated } = await bulkHandleHighBalanceUsers(mode);
      setHighBalanceMsg({
        ok: true,
        text:
          mode === 'pause_all'
            ? `Paused betting on ${updated} of ${scanned} scanned account(s) exceeding TSh ${effectiveLimits.balancePauseThreshold.toLocaleString()}.`
            : `Exempted ${updated} of ${scanned} pre-existing high-balance account(s) from the TSh ${effectiveLimits.balancePauseThreshold.toLocaleString()} pause rule.`,
      });
      await loadUsers();
    } catch (err) {
      setHighBalanceMsg({ ok: false, text: err instanceof Error ? err.message : 'Bulk action failed.' });
    } finally {
      setHighBalanceBusy(false);
    }
  };

  const handleParseFirebaseConfigPaste = () => {
    setDbMsg(null);
    const raw = secConfigPaste.trim();
    if (!raw) {
      setDbMsg({ ok: false, text: 'Paste your Account #2 Firebase Web config snippet first.' });
      return;
    }
    const grab = (key: string): string => {
      const re = new RegExp(`["']?${key}["']?\\s*:\\s*["']([^"']+)["']`, 'i');
      return raw.match(re)?.[1]?.trim() || '';
    };
    const apiKey = grab('apiKey');
    const authDomain = grab('authDomain');
    const projectId = grab('projectId');
    const appId = grab('appId');
    const databaseId = grab('firestoreDatabaseId') || grab('databaseId') || '(default)';

    if (!apiKey || !projectId || !appId) {
      setDbMsg({
        ok: false,
        text: 'Could not detect apiKey, projectId, and appId from the pasted snippet. Fill fields manually below.',
      });
      return;
    }
    setSecApiKey(apiKey);
    setSecProjectId(projectId);
    setSecAuthDomain(authDomain || `${projectId}.firebaseapp.com`);
    setSecAppId(appId);
    setSecDbId(databaseId || '(default)');
    setDbMsg({
      ok: true,
      text: `Parsed Firebase config for project "${projectId}". Click "Save & Connect Database #2".`,
    });
  };

  const handleSaveSecondaryDb = async (e: React.FormEvent, overridePolicy?: FailoverPolicy) => {
    e.preventDefault();
    if (!firebaseUser) return;
    setDbBusy(true);
    setDbMsg(null);
    try {
      const nextPolicy = overridePolicy || dualDbStatus.policy;
      const cfg: SecondaryFirebaseConfig = {
        apiKey: secApiKey.trim(),
        authDomain: secAuthDomain.trim() || `${secProjectId.trim()}.firebaseapp.com`,
        projectId: secProjectId.trim(),
        appId: secAppId.trim(),
        firestoreDatabaseId: secDbId.trim() || '(default)',
      };
      if (!cfg.apiKey || !cfg.projectId || !cfg.appId || !cfg.authDomain) {
        throw new Error('Provide apiKey, authDomain, projectId, and appId for Account #2.');
      }
      if (cfg.projectId === firebaseConfig.projectId) {
        throw new Error(
          'Database #2 projectId must belong to a DIFFERENT Firebase account/project than Primary.',
        );
      }
      const token = await firebaseUser.getIdToken();
      const res = await fetch('/api/admin/db/failover-config', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          ...cfg,
          failoverMode: nextPolicy,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        throw new Error(data.error || 'Failed to save Database #2 configuration.');
      }
      await initSecondaryFirebase(cfg);
      setFailoverPolicy(nextPolicy);
      setDbMsg({
        ok: true,
        text: `Connected Secondary Firebase (${cfg.projectId}). Now sign into Account #2 Google Auth & click Sync DB 1 -> DB 2.`,
      });
    } catch (err) {
      setDbMsg({
        ok: false,
        text: err instanceof Error ? err.message : 'Unable to connect Database #2.',
      });
    } finally {
      setDbBusy(false);
    }
  };

  const handleChangeFailoverPolicy = async (nextPolicy: FailoverPolicy) => {
    if (!firebaseUser) return;
    setDbBusy(true);
    setDbMsg(null);
    try {
      const token = await firebaseUser.getIdToken();
      const res = await fetch('/api/admin/db/failover-config', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          failoverMode: nextPolicy,
          ...(dualDbStatus.config ? dualDbStatus.config : {}),
        }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        throw new Error(data.error || 'Failed to update failover policy.');
      }
      setFailoverPolicy(nextPolicy);
      setDbMsg({
        ok: true,
        text:
          nextPolicy === 'auto'
            ? 'Failover set to AUTO — uses Database #1 and switches to Database #2 automatically on quota limit.'
            : nextPolicy === 'secondary'
              ? 'Active database forced to Backup Database #2.'
              : 'Active database forced to Primary Database #1.',
      });
    } catch (err) {
      setDbMsg({
        ok: false,
        text: err instanceof Error ? err.message : 'Failed to change failover policy.',
      });
    } finally {
      setDbBusy(false);
    }
  };

  const handleDisconnectSecondaryDb = async () => {
    if (!firebaseUser) return;
    setDbBusy(true);
    setDbMsg(null);
    try {
      const token = await firebaseUser.getIdToken();
      const res = await fetch('/api/admin/db/failover-config', {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) throw new Error('Failed to reset Secondary DB configuration.');
      await initSecondaryFirebase(DEFAULT_SECONDARY_FIREBASE_CONFIG);
      setFailoverPolicy('auto');
      setSecApiKey(DEFAULT_SECONDARY_FIREBASE_CONFIG.apiKey);
      setSecAuthDomain(DEFAULT_SECONDARY_FIREBASE_CONFIG.authDomain);
      setSecProjectId(DEFAULT_SECONDARY_FIREBASE_CONFIG.projectId);
      setSecAppId(DEFAULT_SECONDARY_FIREBASE_CONFIG.appId);
      setSecDbId(DEFAULT_SECONDARY_FIREBASE_CONFIG.firestoreDatabaseId);
      setDbMsg({
        ok: true,
        text: `Reverted to hardcoded built-in Backup Database #2 (${DEFAULT_SECONDARY_FIREBASE_CONFIG.projectId}) with Auto Failover enabled.`,
      });
    } catch (err) {
      setDbMsg({ ok: false, text: err instanceof Error ? err.message : 'Reset failed.' });
    } finally {
      setDbBusy(false);
    }
  };

  const handleSyncDatabases = async (
    direction: 'primary_to_secondary' | 'secondary_to_primary',
  ) => {
    setDbBusy(true);
    setDbMsg(null);
    setSyncSummary(null);
    setSyncProgress('Starting full database mirror...');
    try {
      const res = await syncAllBetweenDatabases(direction, (msg) => setSyncProgress(msg));
      setSyncSummary({
        totalDocs: res.totalDocs,
        collections: res.collections,
        errors: res.errors,
      });
      setDbMsg({
        ok: res.errors.length === 0,
        text:
          res.errors.length === 0
            ? `Synced ${res.totalDocs.toLocaleString()} document(s) cleanly (${direction === 'primary_to_secondary' ? 'DB 1 -> DB 2' : 'DB 2 -> DB 1'}).`
            : `Synced ${res.totalDocs.toLocaleString()} document(s) with ${res.errors.length} note(s). Check details below.`,
      });
    } catch (err) {
      setDbMsg({
        ok: false,
        text: err instanceof Error ? err.message : 'Database sync failed.',
      });
    } finally {
      setDbBusy(false);
      setSyncProgress(null);
    }
  };

  const inspectedUserRow = inspectedUserUid
    ? usersList.find((u) => u.account.uid === inspectedUserUid) ?? null
    : null;
  const filteredInspectedBets = inspectedBets.filter(
    (b) => inspectedBetsFilter === 'all' || b.status === inspectedBetsFilter,
  );

  const highBalanceUsers = useMemo(
    () =>
      usersList.filter((u) => {
        const bal =
          (u.priv?.cashBalance ?? 0) +
          (u.priv?.bonusBalance ?? 0) +
          (u.priv?.giftBalance ?? 0);
        return bal > effectiveLimits.balancePauseThreshold;
      }),
    [usersList, effectiveLimits.balancePauseThreshold],
  );

  const pendingWithdrawalsCount = allWithdrawals.filter((w) => w.status === 'pending').length;

  return (
    <div className="mx-auto max-w-4xl px-3 py-3 sm:px-5 space-y-3.5 pb-20 lg:pb-6">
      {/* Compact BetPawa-Style Admin Header */}
      <div className="rounded-xl border border-zinc-200 bg-[#1B2023] p-4 text-white flex flex-wrap items-center justify-between gap-3 dark:border-white/10">
        <div className="space-y-0.5">
          <div className="flex items-center gap-2 text-xs font-black text-[#9CE800]">
            <ShieldCheck className="h-4 w-4" />
            <span>vieBet ADMIN CONSOLE</span>
          </div>
          <div className="text-xs text-zinc-400">
            Read-Only Results &amp; Stats · Malipo PayWay Pays · Dual-DB Failover
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`rounded-lg px-2.5 py-1.5 font-mono text-[11px] font-bold ${
              activeDbMode === 'secondary'
                ? 'bg-amber-500/20 text-amber-300 border border-amber-400/40'
                : 'bg-[#2B3135] text-[#9CE800]'
            }`}
          >
            {activeDbMode === 'secondary' ? 'DB #2 Failover Active' : 'DB #1 Primary Active'}
          </span>
          <span className="rounded-lg bg-[#2B3135] px-3 py-1.5 font-mono text-[11px] font-bold text-[#9CE800]">
            System Online
          </span>
        </div>
      </div>

      {quotaWarning && (
        <div className="rounded-xl border border-amber-400/50 bg-amber-500/15 p-3.5 text-xs space-y-1.5 text-amber-950 dark:text-amber-200">
          <div className="font-black text-amber-800 dark:text-amber-300">
            Firestore Daily Free-Tier Read Quota Reached
          </div>
          <p className="text-[11px] leading-relaxed">{quotaWarning}</p>
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => setTab('database')}
              className="inline-flex items-center gap-1 rounded-lg bg-[#9CE800] px-2.5 py-1 text-[11px] font-black text-[#1B2023] cursor-pointer"
            >
              <Database className="h-3 w-3" />
              <span>Open Dual-Database Sync Console</span>
            </button>
            <a
              href={FIRESTORE_UPGRADE_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 font-bold underline text-[#497B00] dark:text-[#9CE800]"
            >
              Open Firebase Console Database Quota
              <ExternalLink className="h-3 w-3" />
            </a>
          </div>
        </div>
      )}

      {/* Desktop Top Nav Mirroring Admin Bottom Nav */}
      <div className="hidden lg:grid grid-cols-6 gap-1.5 rounded-xl border border-zinc-200 bg-white p-1.5 dark:border-white/10 dark:bg-[#171A1D]">
        {(
          [
            { id: 'users' as const, label: `USERS (${usersList.length})`, Icon: Users },
            { id: 'results' as const, label: 'RESULTS', Icon: Trophy },
            { id: 'pays' as const, label: `PAYS (${pendingWithdrawalsCount})`, Icon: Banknote },
            { id: 'gifts' as const, label: 'GIFTS', Icon: Gift },
            { id: 'predictor' as const, label: 'API & PREDICTOR', Icon: KeyRound },
            { id: 'database' as const, label: activeDbMode === 'secondary' ? 'DB 2 ACTIVE' : 'DB SYNC', Icon: Database },
          ] as const
        ).map(({ id, label, Icon }) => {
          const active = tab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => {
                setTab(id);
                if (id !== 'results') setSelectedMatchId(null);
              }}
              className={`flex items-center justify-center gap-1.5 rounded-lg py-2.5 px-2 text-[11px] font-black transition cursor-pointer ${
                active
                  ? 'bg-[#9CE800] text-[#1B2023]'
                  : 'text-zinc-600 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-white/5'
              }`}
            >
              <Icon className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">{label}</span>
            </button>
          );
        })}
      </div>

      {/* =====================================================================
       * TAB 1: USERS (Directory + Full Account Inspector, Bets, Balance Adjust, Verified, Admin Power)
       * ===================================================================== */}
      {tab === 'users' && inspectedUserRow && (
        <div className="space-y-3.5">
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => {
                setInspectedUserUid(null);
                setUserActionMsg(null);
              }}
              className="inline-flex items-center gap-1.5 text-xs font-black text-zinc-800 hover:text-[#497B00] dark:text-white dark:hover:text-[#9CE800] cursor-pointer"
            >
              <ChevronLeft className="h-4 w-4" />
              <span>Back to All Users</span>
            </button>

            <button
              type="button"
              onClick={() => void handleOpenInspectUser(inspectedUserRow.account.uid)}
              className="inline-flex items-center gap-1 rounded-lg bg-[#9CE800] px-3 py-1.5 text-[11px] font-black text-[#1B2023] cursor-pointer"
            >
              <RefreshCw className={`h-3 w-3 ${loadingUserBets ? 'animate-spin' : ''}`} />
              <span>Refresh Account</span>
            </button>
          </div>

          {userActionMsg && (
            <div
              className={`rounded-xl border px-3.5 py-2.5 text-xs font-bold ${
                userActionMsg.ok
                  ? 'border-[#9CE800] bg-[#9CE800]/15 text-[#497B00] dark:text-[#9CE800]'
                  : 'border-rose-300 bg-rose-50 text-rose-700 dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-300'
              }`}
            >
              {userActionMsg.text}
            </div>
          )}

          {/* Profile & Power Header */}
          <div className="rounded-xl border border-zinc-200 bg-white p-4 dark:border-white/10 dark:bg-[#1E2326] space-y-3">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-base font-black text-zinc-900 dark:text-white">
                    {inspectedUserRow.account.displayName}
                  </h2>
                  {inspectedUserRow.account.verified && (
                    <span className="inline-flex items-center gap-1 rounded bg-[#9CE800]/20 px-2 py-0.5 text-[10px] font-black uppercase text-[#497B00] dark:text-[#9CE800]">
                      <BadgeCheck className="h-3.5 w-3.5" />
                      Verified
                    </span>
                  )}
                  {inspectedUserRow.account.role === 'admin' && (
                    <span className="inline-flex items-center gap-1 rounded bg-amber-500/15 px-2 py-0.5 text-[10px] font-black uppercase text-amber-600 dark:text-amber-400">
                      <ShieldCheck className="h-3.5 w-3.5" />
                      Admin
                    </span>
                  )}
                </div>
                <div className="font-mono text-xs text-zinc-500 dark:text-zinc-400">
                  {inspectedUserRow.priv?.phone || 'No phone'} · {inspectedUserRow.priv?.email || inspectedUserRow.account.uid}
                </div>
                <div className="font-mono text-[11px] text-zinc-400">
                  UID: {inspectedUserRow.account.uid} · Ref: {inspectedUserRow.account.referralCode}
                </div>
              </div>

              <div className="text-right font-mono">
                <div className="text-[11px] font-bold uppercase text-zinc-400">Total Balance</div>
                <div className="text-xl font-black text-[#497B00] dark:text-[#9CE800]">
                  TSH{' '}
                  {(
                    (inspectedUserRow.priv?.cashBalance ?? 0) +
                    (inspectedUserRow.priv?.bonusBalance ?? 0) +
                    (inspectedUserRow.priv?.giftBalance ?? 0)
                  ).toLocaleString()}
                </div>
                <div className="text-[11px] text-zinc-500 dark:text-zinc-400">
                  Deposited: {(inspectedUserRow.priv?.totalDeposited ?? 0).toLocaleString()} · Won:{' '}
                  {(inspectedUserRow.priv?.totalWon ?? 0).toLocaleString()}
                </div>
              </div>
            </div>

            {/* Role, Verification & 100M Betting Rule Controls */}
            <div className="flex flex-wrap items-center gap-2 border-t border-zinc-200 pt-3 dark:border-white/10">
              <button
                type="button"
                disabled={userActionBusy}
                onClick={() => void handleToggleVerified(inspectedUserRow)}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-black transition cursor-pointer disabled:opacity-50 ${
                  inspectedUserRow.account.verified
                    ? 'border border-zinc-300 bg-zinc-100 text-zinc-800 hover:bg-zinc-200 dark:border-white/15 dark:bg-[#2B3135] dark:text-white'
                    : 'bg-[#9CE800] text-[#1B2023] hover:brightness-105'
                }`}
              >
                <BadgeCheck className="h-3.5 w-3.5" />
                <span>{inspectedUserRow.account.verified ? 'Remove Verified' : 'Verify Account'}</span>
              </button>

              {inspectedUserRow.account.uid !== firebaseUser?.uid &&
                inspectedUserRow.priv?.email?.toLowerCase() !== ADMIN_EMAIL.toLowerCase() && (
                  <button
                    type="button"
                    disabled={userActionBusy}
                    onClick={() => void handleToggleAdminPower(inspectedUserRow)}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-black transition cursor-pointer disabled:opacity-50 ${
                      inspectedUserRow.account.role === 'admin'
                        ? 'bg-[#E53935] text-white hover:brightness-105'
                        : 'bg-[#252A2D] text-[#9CE800] hover:brightness-110 dark:bg-amber-500/20 dark:text-amber-300'
                    }`}
                  >
                    <Shield className="h-3.5 w-3.5" />
                    <span>
                      {inspectedUserRow.account.role === 'admin' ? 'Revoke Admin Power' : 'Grant Admin Power'}
                    </span>
                  </button>
                )}

              <button
                type="button"
                disabled={userActionBusy}
                onClick={() =>
                  void handleToggleUserBettingPause(inspectedUserRow, {
                    paused: !Boolean(inspectedUserRow.priv?.bettingPaused),
                  })
                }
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-black transition cursor-pointer disabled:opacity-50 ${
                  inspectedUserRow.priv?.bettingPaused
                    ? 'bg-emerald-600 text-white hover:brightness-105'
                    : 'border border-amber-500/40 bg-amber-500/10 text-amber-600 dark:text-amber-400'
                }`}
              >
                {inspectedUserRow.priv?.bettingPaused ? (
                  <>
                    <PlayCircle className="h-3.5 w-3.5" />
                    <span>Unpause Betting</span>
                  </>
                ) : (
                  <>
                    <PauseCircle className="h-3.5 w-3.5" />
                    <span>Pause Betting</span>
                  </>
                )}
              </button>

              <button
                type="button"
                disabled={userActionBusy}
                onClick={() => {
                  const nextExempt = !Boolean(inspectedUserRow.priv?.highBalanceExempted);
                  void handleToggleUserBettingPause(inspectedUserRow, {
                    paused: nextExempt ? false : Boolean(inspectedUserRow.priv?.bettingPaused),
                    exempt: nextExempt,
                  });
                }}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-black transition cursor-pointer disabled:opacity-50 ${
                  inspectedUserRow.priv?.highBalanceExempted
                    ? 'border border-zinc-300 bg-zinc-100 text-zinc-700 dark:border-white/15 dark:bg-[#2B3135] dark:text-zinc-200'
                    : 'border border-[#9CE800]/50 bg-[#9CE800]/15 text-[#497B00] dark:text-[#9CE800]'
                }`}
              >
                <ShieldCheck className="h-3.5 w-3.5" />
                <span>
                  {inspectedUserRow.priv?.highBalanceExempted
                    ? 'Remove 100M Exemption'
                    : 'Exempt from 100M Rule'}
                </span>
              </button>
            </div>
          </div>

          {/* Adjust Balance (+/- with Mandatory Reason) + Direct Message */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            <form
              onSubmit={(e) => void handleAdjustBalance(e, inspectedUserRow)}
              className="rounded-xl border border-zinc-200 bg-white p-4 space-y-3 dark:border-white/10 dark:bg-[#1E2326]"
            >
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-black uppercase tracking-wide text-zinc-900 dark:text-white flex items-center gap-1.5">
                  <Wallet className="h-4 w-4 text-[#497B00] dark:text-[#9CE800]" />
                  <span>Adjust Wallet Balance</span>
                </h3>
                <div className="inline-flex rounded-lg bg-[#F4F5F0] p-0.5 dark:bg-[#14171A]">
                  <button
                    type="button"
                    onClick={() => setAdjMode('credit')}
                    className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-black cursor-pointer ${
                      adjMode === 'credit'
                        ? 'bg-[#9CE800] text-[#1B2023]'
                        : 'text-zinc-500 dark:text-zinc-400'
                    }`}
                  >
                    <PlusCircle className="h-3 w-3" />
                    Credit (+)
                  </button>
                  <button
                    type="button"
                    onClick={() => setAdjMode('deduct')}
                    className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-black cursor-pointer ${
                      adjMode === 'deduct'
                        ? 'bg-[#E53935] text-white'
                        : 'text-zinc-500 dark:text-zinc-400'
                    }`}
                  >
                    <MinusCircle className="h-3 w-3" />
                    Deduct (-)
                  </button>
                </div>
              </div>

              <input
                type="number"
                min={1}
                value={adjAmount}
                onChange={(e) => setAdjAmount(e.target.value)}
                placeholder="Amount (TSH)"
                className="w-full rounded-lg border border-zinc-300 bg-[#F4F5F0] px-3 py-2 font-mono text-sm font-black dark:border-white/15 dark:bg-[#14171A] dark:text-white"
              />
              <input
                type="text"
                maxLength={240}
                required
                value={adjReason}
                onChange={(e) => setAdjReason(e.target.value)}
                placeholder="Mandatory reason (sent to user's Messages & Statements)..."
                className="w-full rounded-lg border border-zinc-300 bg-[#F4F5F0] px-3 py-2 text-xs dark:border-white/15 dark:bg-[#14171A] dark:text-white"
              />
              <button
                type="submit"
                disabled={userActionBusy}
                className={`w-full rounded-xl py-2.5 text-xs font-black cursor-pointer disabled:opacity-50 ${
                  adjMode === 'credit'
                    ? 'bg-[#9CE800] text-[#1B2023]'
                    : 'bg-[#E53935] text-white'
                }`}
              >
                {userActionBusy
                  ? 'Updating...'
                  : adjMode === 'credit'
                    ? `Credit +TSh ${(Number(adjAmount) || 0).toLocaleString()}`
                    : `Deduct -TSh ${(Number(adjAmount) || 0).toLocaleString()}`}
              </button>
            </form>

            <form
              onSubmit={(e) => void handleSendDirectMessage(e, inspectedUserRow)}
              className="rounded-xl border border-zinc-200 bg-white p-4 space-y-3 dark:border-white/10 dark:bg-[#1E2326]"
            >
              <h3 className="text-xs font-black uppercase tracking-wide text-zinc-900 dark:text-white flex items-center gap-1.5">
                <Megaphone className="h-4 w-4 text-[#497B00] dark:text-[#9CE800]" />
                <span>Send Message to {inspectedUserRow.account.displayName}</span>
              </h3>
              <input
                type="text"
                maxLength={100}
                required
                value={directMsgTitle}
                onChange={(e) => setDirectMsgTitle(e.target.value)}
                placeholder="Subject / Title"
                className="w-full rounded-lg border border-zinc-300 bg-[#F4F5F0] px-3 py-2 text-xs font-bold dark:border-white/15 dark:bg-[#14171A] dark:text-white"
              />
              <textarea
                rows={2}
                maxLength={400}
                required
                value={directMsgBody}
                onChange={(e) => setDirectMsgBody(e.target.value)}
                placeholder="Write a message directly to this user's My Account Messages inbox..."
                className="w-full rounded-lg border border-zinc-300 bg-[#F4F5F0] px-3 py-2 text-xs dark:border-white/15 dark:bg-[#14171A] dark:text-white"
              />
              <button
                type="submit"
                disabled={userActionBusy}
                className="w-full rounded-xl bg-[#252A2D] py-2.5 text-xs font-black text-[#9CE800] dark:bg-[#9CE800] dark:text-[#1B2023] cursor-pointer disabled:opacity-50"
              >
                Send Direct Message
              </button>
            </form>
          </div>

          {/* Inspected User's Sportsbook Bets History */}
          <div className="rounded-xl border border-zinc-200 bg-white p-4 space-y-3 dark:border-white/10 dark:bg-[#1E2326]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-xs font-black uppercase tracking-wide text-zinc-900 dark:text-white flex items-center gap-1.5">
                <ClipboardList className="h-4 w-4 text-[#497B00] dark:text-[#9CE800]" />
                <span>User Bets History ({inspectedBets.length})</span>
              </h3>
              <div className="flex flex-wrap gap-1">
                {(['all', 'pending', 'won', 'lost', 'cashed_out'] as const).map((f) => (
                  <button
                    key={f}
                    type="button"
                    onClick={() => setInspectedBetsFilter(f)}
                    className={`rounded-md px-2.5 py-1 text-[10px] font-black uppercase cursor-pointer ${
                      inspectedBetsFilter === f
                        ? 'bg-[#9CE800] text-[#1B2023]'
                        : 'bg-[#F4F5F0] text-zinc-600 dark:bg-[#14171A] dark:text-zinc-400'
                    }`}
                  >
                    {f.replace('_', ' ')}
                  </button>
                ))}
              </div>
            </div>

            {loadingUserBets ? (
              <p className="py-6 text-center text-xs text-zinc-500">Loading bets...</p>
            ) : filteredInspectedBets.length === 0 ? (
              <p className="py-6 text-center text-xs text-zinc-500 dark:text-zinc-400">
                No bets found in this filter.
              </p>
            ) : (
              <div className="space-y-2.5 max-h-[540px] overflow-y-auto pr-1">
                {filteredInspectedBets.map((bet) => (
                  <div
                    key={bet.id}
                    className="rounded-xl border border-zinc-200 bg-[#F4F5F0] p-3 space-y-2 dark:border-white/10 dark:bg-[#14171A]"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-xs">
                        <span className="font-mono font-black text-zinc-900 dark:text-white">
                          {bet.id}
                        </span>
                        <span className="rounded bg-zinc-200 px-1.5 py-0.5 text-[10px] font-black uppercase text-zinc-700 dark:bg-[#2B3135] dark:text-zinc-300">
                          {bet.betType}
                        </span>
                      </div>
                      <span
                        className={`rounded px-2 py-0.5 text-[10px] font-black uppercase ${
                          bet.status === 'won'
                            ? 'bg-[#9CE800]/20 text-[#497B00] dark:text-[#9CE800]'
                            : bet.status === 'lost'
                              ? 'bg-rose-500/15 text-rose-500'
                              : bet.status === 'cashed_out'
                                ? 'bg-sky-500/15 text-sky-400'
                                : 'bg-amber-500/15 text-amber-500'
                        }`}
                      >
                        {bet.status.replace('_', ' ')}
                      </span>
                    </div>

                    <div className="grid grid-cols-3 gap-2 text-[11px] font-mono">
                      <div>
                        <span className="text-zinc-500">Stake:</span>{' '}
                        <span className="font-black text-zinc-900 dark:text-white">
                          TSH {bet.stake.toLocaleString()}
                        </span>
                      </div>
                      <div>
                        <span className="text-zinc-500">Odds:</span>{' '}
                        <span className="font-black text-zinc-900 dark:text-white">
                          {bet.totalOdds.toFixed(2)}x
                        </span>
                      </div>
                      <div className="text-right">
                        <span className="text-zinc-500">
                          {bet.status === 'pending' ? 'Max Win:' : 'Payout:'}
                        </span>{' '}
                        <span className="font-black text-[#497B00] dark:text-[#9CE800]">
                          TSH{' '}
                          {(bet.status === 'pending'
                            ? bet.potentialPayout
                            : bet.payout
                          ).toLocaleString()}
                        </span>
                      </div>
                    </div>

                    <div className="space-y-1 border-t border-zinc-200 pt-2 dark:border-white/10">
                      {bet.selections.map((sel, i) => (
                        <div
                          key={`${bet.id}_${i}`}
                          className="flex items-center justify-between gap-2 text-[11px]"
                        >
                          <div className="min-w-0">
                            <span className="font-bold text-zinc-800 dark:text-zinc-200 truncate block">
                              {sel.matchLabel}
                            </span>
                            <span className="text-zinc-500 dark:text-zinc-400">
                              {sel.marketLabel}: <strong className="text-zinc-900 dark:text-white">{sel.selectionLabel}</strong> @ {sel.odds.toFixed(2)}
                              {sel.liveScore ? ` (${sel.liveScore})` : ''}
                            </span>
                          </div>
                          <span
                            className={`font-mono text-[10px] font-black uppercase shrink-0 ${
                              sel.result === 'won'
                                ? 'text-[#497B00] dark:text-[#9CE800]'
                                : sel.result === 'lost'
                                  ? 'text-rose-500'
                                  : 'text-zinc-400'
                            }`}
                          >
                            {sel.result || 'pending'}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {tab === 'users' && !inspectedUserRow && (
        <div className="space-y-3">
          {/* 100M Balance Rule & Pre-Existing High-Balance Helper */}
          <div className="rounded-xl border border-amber-400/40 bg-amber-500/10 p-3.5 space-y-2.5 dark:bg-amber-950/25">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-xs font-black text-zinc-900 dark:text-white">
                  100M Balance Betting Pause Rule &amp; Existing High-Balance Helper
                </div>
                <div className="text-[11px] text-zinc-600 dark:text-zinc-300">
                  {highBalanceUsers.length} account(s) currently hold more than TSh{' '}
                  {effectiveLimits.balancePauseThreshold.toLocaleString()} (withdraw-only resume).
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={highBalanceBusy || highBalanceUsers.length === 0}
                  onClick={() => void handleBulkHighBalanceAction('pause_all')}
                  className="inline-flex items-center gap-1 rounded-lg bg-[#252A2D] px-3 py-1.5 text-[11px] font-black text-amber-400 hover:brightness-110 disabled:opacity-50 cursor-pointer"
                >
                  <PauseCircle className="h-3.5 w-3.5" />
                  <span>Pause All &gt; 100M</span>
                </button>
                <button
                  type="button"
                  disabled={highBalanceBusy || highBalanceUsers.length === 0}
                  onClick={() => void handleBulkHighBalanceAction('exempt_all')}
                  className="inline-flex items-center gap-1 rounded-lg bg-[#9CE800] px-3 py-1.5 text-[11px] font-black text-[#1B2023] hover:brightness-105 disabled:opacity-50 cursor-pointer"
                >
                  <ShieldCheck className="h-3.5 w-3.5" />
                  <span>Exempt All Existing &gt; 100M</span>
                </button>
              </div>
            </div>

            {highBalanceMsg && (
              <div
                className={`rounded-lg border px-3 py-2 text-xs font-bold ${
                  highBalanceMsg.ok
                    ? 'border-[#9CE800] bg-[#9CE800]/15 text-[#497B00] dark:text-[#9CE800]'
                    : 'border-rose-400 bg-rose-500/15 text-rose-400'
                }`}
              >
                {highBalanceMsg.text}
              </div>
            )}

            {highBalanceUsers.length > 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                {highBalanceUsers.slice(0, 6).map((u) => {
                  const uBal =
                    (u.priv?.cashBalance ?? 0) +
                    (u.priv?.bonusBalance ?? 0) +
                    (u.priv?.giftBalance ?? 0);
                  return (
                    <div
                      key={u.account.uid}
                      className="rounded-lg border border-zinc-200 bg-white/80 dark:border-white/10 dark:bg-[#14171A] px-3 py-2 flex items-center justify-between gap-2 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="font-bold text-zinc-900 dark:text-white truncate">
                          {u.account.displayName}
                        </div>
                        <div className="font-mono text-[10px] text-zinc-500">
                          TSH {uBal.toLocaleString()} ·{' '}
                          {u.priv?.highBalanceExempted
                            ? 'Exempted'
                            : u.priv?.bettingPaused
                              ? 'Paused'
                              : 'Pending Audit'}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleOpenInspectUser(u.account.uid)}
                        className="rounded bg-[#9CE800] px-2 py-1 text-[10px] font-black text-[#1B2023] cursor-pointer shrink-0"
                      >
                        Manage
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="flex items-center justify-between gap-2 rounded-xl border border-zinc-200 bg-white p-3 dark:border-white/10 dark:bg-[#1E2326]">
            <div className="relative flex-1">
              <Search className="h-4 w-4 text-zinc-400 absolute left-3 top-2.5" />
              <input
                type="text"
                value={userSearch}
                onChange={(e) => setUserSearch(e.target.value)}
                placeholder="Search user by name, phone, email..."
                className="w-full rounded-lg border border-zinc-200 bg-[#F4F5F0] pl-9 pr-3 py-2 text-xs text-zinc-900 focus:border-[#9CE800] focus:outline-none dark:border-white/10 dark:bg-[#14171A] dark:text-white"
              />
            </div>
            <button
              type="button"
              onClick={() => void loadUsers()}
              className="rounded-lg bg-[#9CE800] px-3 py-2 text-xs font-black text-[#1B2023] cursor-pointer"
            >
              Refresh
            </button>
          </div>

          <div className="space-y-2">
            {filteredUsers.map((u) => {
              const bal =
                (u.priv?.cashBalance ?? 0) +
                (u.priv?.bonusBalance ?? 0) +
                (u.priv?.giftBalance ?? 0);
              return (
                <div
                  key={u.account.uid}
                  className="rounded-xl border border-zinc-200 bg-white p-3.5 dark:border-white/10 dark:bg-[#1E2326] flex items-center justify-between gap-3"
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-sm font-black text-zinc-900 dark:text-white truncate">
                        {u.account.displayName}
                      </span>
                      {u.account.verified && (
                        <span className="inline-flex items-center gap-0.5 rounded bg-[#9CE800]/20 px-1.5 py-0.5 text-[10px] font-black text-[#497B00] dark:text-[#9CE800]">
                          <BadgeCheck className="h-3 w-3" />
                          Verified
                        </span>
                      )}
                      {u.account.role === 'admin' && (
                        <span className="inline-flex items-center gap-0.5 rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-black text-amber-600 dark:text-amber-400">
                          ADMIN
                        </span>
                      )}
                      <span className="rounded bg-zinc-200 px-1.5 py-0.5 font-mono text-[10px] font-bold text-zinc-700 dark:bg-[#2B3135] dark:text-zinc-300">
                        {u.account.referralCode}
                      </span>
                    </div>
                    <div className="font-mono text-xs text-zinc-500 dark:text-zinc-400 truncate">
                      {u.priv?.phone || 'No phone'} · {u.priv?.email || u.account.uid}
                    </div>
                    <div className="font-mono text-[11px] text-zinc-400">
                      Deposited: TSH {(u.priv?.totalDeposited ?? 0).toLocaleString()} · Won: TSH{' '}
                      {(u.priv?.totalWon ?? 0).toLocaleString()}
                    </div>
                  </div>

                  <div className="shrink-0 text-right space-y-1.5">
                    <div className="font-mono text-sm font-black text-[#497B00] dark:text-[#9CE800]">
                      TSH {bal.toLocaleString()}
                    </div>
                    <div className="flex items-center justify-end gap-1.5">
                      <button
                        type="button"
                        onClick={() => void handleOpenInspectUser(u.account.uid)}
                        className="inline-flex items-center gap-1 rounded-lg bg-[#9CE800] px-2.5 py-1 text-[11px] font-black text-[#1B2023] hover:brightness-105 cursor-pointer"
                      >
                        <ClipboardList className="h-3 w-3" />
                        <span>Inspect / Bets</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setTargetUid(u.account.uid);
                          setTab('gifts');
                        }}
                        className="inline-flex items-center gap-1 rounded-lg border border-zinc-300 px-2.5 py-1 text-[11px] font-black hover:border-[#9CE800] dark:border-white/15 cursor-pointer"
                      >
                        <Gift className="h-3 w-3 text-[#497B00] dark:text-[#9CE800]" />
                        <span>Gift</span>
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* =====================================================================
       * TAB 2: RESULTS (BetPawa-Style Match List -> Detailed Stats/Red Cards/Halves)
       * ===================================================================== */}
      {tab === 'results' && selectedMatchId && (
        <div className="space-y-3">
          {/* Top Back + Read-Only Pill */}
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setSelectedMatchId(null)}
              className="inline-flex items-center gap-1.5 text-xs font-black text-zinc-800 hover:text-[#497B00] dark:text-white dark:hover:text-[#9CE800] cursor-pointer"
            >
              <ChevronLeft className="h-4 w-4" />
              <span>Back to Results</span>
            </button>

            <span className="inline-flex items-center gap-1 rounded-full bg-[#9CE800]/15 px-3 py-1 text-[10px] font-black uppercase text-[#497B00] dark:text-[#9CE800]">
              <Lock className="h-3 w-3" />
              Read-Only Locked
            </span>
          </div>

          {loadingDetail || !matchDetail ? (
            <div className="rounded-xl border border-zinc-200 bg-white p-8 text-center text-xs text-zinc-500 dark:border-white/10 dark:bg-[#1E2326] dark:text-zinc-400">
              Loading full team statistics, cards &amp; half-time breakdown...
            </div>
          ) : (
            <div className="space-y-3">
              {/* Scoreboard Header + 1st Half / 2nd Half / Full Time */}
              <div className="rounded-xl border border-zinc-200 bg-white p-4 dark:border-white/10 dark:bg-[#1E2326] space-y-4">
                <div className="flex items-center justify-between text-[11px] text-zinc-500 dark:text-zinc-400">
                  <span>
                    {SPORTS_META.find((s) => s.key === matchDetail.sport)?.label ||
                      matchDetail.sport}{' '}
                    / {matchDetail.country} / {matchDetail.leagueName}
                  </span>
                  <span className="font-mono font-bold">
                    {matchDetail.dateStr}{' '}
                    {new Date(matchDetail.kickoffAt).toLocaleTimeString([], {
                      hour: 'numeric',
                      minute: '2-digit',
                    })}
                  </span>
                </div>

                <div className="grid grid-cols-3 items-center gap-3 text-center">
                  <div className="flex flex-col items-center gap-1.5">
                    <TeamCrest
                      shortName={matchDetail.home.shortName}
                      colors={matchDetail.home.colors}
                      size={32}
                    />
                    <div className="text-sm font-black text-zinc-900 dark:text-white">
                      {matchDetail.home.name}
                    </div>
                  </div>

                  <div className="space-y-1">
                    <div className="text-[10px] font-black uppercase text-[#497B00] dark:text-[#9CE800]">
                      Full Time ({matchDetail.status})
                    </div>
                    <div className="font-mono text-3xl font-black text-zinc-900 dark:text-white">
                      {matchDetail.committedHomeScore} : {matchDetail.committedAwayScore}
                    </div>
                    <div className="text-[11px] font-bold capitalize text-zinc-500 dark:text-zinc-400">
                      Winner: {matchDetail.committedWinner}
                    </div>
                  </div>

                  <div className="flex flex-col items-center gap-1.5">
                    <TeamCrest
                      shortName={matchDetail.away.shortName}
                      colors={matchDetail.away.colors}
                      size={32}
                    />
                    <div className="text-sm font-black text-zinc-900 dark:text-white">
                      {matchDetail.away.name}
                    </div>
                  </div>
                </div>

                {/* 1st Half, 2nd Half & Full Time Period Scores */}
                <div className="space-y-1.5 border-t border-zinc-200 pt-3 dark:border-white/10">
                  <div className="text-[11px] font-black uppercase tracking-wide text-zinc-500 dark:text-zinc-400">
                    1st Half &amp; Full Time Breakdown
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                    {matchDetail.periods.map((p, idx) => (
                      <div
                        key={idx}
                        className="rounded-lg border border-zinc-200 bg-[#F4F5F0] px-3 py-2 text-center dark:border-white/10 dark:bg-[#14171A]"
                      >
                        <div className="text-[10px] font-bold uppercase text-zinc-500 dark:text-zinc-400">
                          {p.label}
                        </div>
                        <div className="font-mono text-base font-black text-zinc-900 dark:text-white">
                          {p.home} : {p.away}
                        </div>
                      </div>
                    ))}
                    <div className="rounded-lg border border-[#9CE800]/50 bg-[#9CE800]/10 px-3 py-2 text-center">
                      <div className="text-[10px] font-black uppercase text-[#497B00] dark:text-[#9CE800]">
                        Full Time Score
                      </div>
                      <div className="font-mono text-base font-black text-[#497B00] dark:text-[#9CE800]">
                        {matchDetail.committedHomeScore} : {matchDetail.committedAwayScore}
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* All Red Cards & Yellow Cards */}
              <div className="rounded-xl border border-zinc-200 bg-white p-4 dark:border-white/10 dark:bg-[#1E2326] space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-black uppercase tracking-wide text-zinc-900 dark:text-white">
                    All Red Cards &amp; Discipline
                  </h3>
                  <div className="flex items-center gap-2 font-mono text-xs font-black">
                    <span className="rounded bg-rose-500/15 px-2 py-0.5 text-rose-500">
                      🟥 {matchDetail.redCards.length} Red
                    </span>
                    <span className="rounded bg-amber-500/15 px-2 py-0.5 text-amber-500">
                      🟨 {matchDetail.yellowCards.length} Yellow
                    </span>
                  </div>
                </div>

                {matchDetail.redCards.length === 0 ? (
                  <p className="text-xs text-zinc-500 dark:text-zinc-400">
                    No red cards issued in this match.
                  </p>
                ) : (
                  <div className="space-y-1.5">
                    {matchDetail.redCards.map((rc, i) => (
                      <div
                        key={i}
                        className="flex items-center justify-between rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs"
                      >
                        <div className="flex items-center gap-2">
                          <span className="inline-block h-3.5 w-2.5 rounded-[2px] bg-[#E53935]" />
                          <span className="font-black text-zinc-900 dark:text-white">
                            {rc.teamName}
                          </span>
                          <span className="text-[11px] text-rose-500 font-semibold">
                            ({rc.reason})
                          </span>
                        </div>
                        <span className="font-mono font-black text-rose-500">{rc.clock}</span>
                      </div>
                    ))}
                  </div>
                )}

                {matchDetail.yellowCards.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {matchDetail.yellowCards.map((yc, i) => (
                      <span
                        key={i}
                        className="inline-flex items-center gap-1 rounded border border-amber-500/30 bg-amber-500/10 px-2 py-1 text-[11px] font-semibold text-zinc-800 dark:text-zinc-200"
                      >
                        <span className="inline-block h-3 w-2 rounded-[1px] bg-amber-400" />
                        <span>{yc.clock}</span>
                        <span>{yc.teamName}</span>
                      </span>
                    ))}
                  </div>
                )}
              </div>

              {/* Team Statistics */}
              <div className="rounded-xl border border-zinc-200 bg-white p-4 dark:border-white/10 dark:bg-[#1E2326] space-y-3">
                <h3 className="text-xs font-black uppercase tracking-wide text-zinc-900 dark:text-white">
                  Team Statistics
                </h3>
                {matchDetail.stats ? (
                  <div className="space-y-2.5">
                    {Object.entries(matchDetail.stats).map(([key, [hv, av]]) => {
                      const total = Math.max(1, hv + av);
                      const pct = Math.round((hv / total) * 100);
                      return (
                        <div key={key} className="space-y-1">
                          <div className="flex items-center justify-between text-xs font-mono">
                            <span className="font-black text-[#497B00] dark:text-[#9CE800]">
                              {hv}
                            </span>
                            <span className="capitalize font-sans text-zinc-500 dark:text-zinc-400">
                              {key.replace(/_/g, ' ')}
                            </span>
                            <span className="font-black text-[#FF7A00]">{av}</span>
                          </div>
                          <div className="flex h-1.5 overflow-hidden rounded-full bg-zinc-200 dark:bg-white/10">
                            <div className="h-full bg-[#9CE800]" style={{ width: `${pct}%` }} />
                            <div className="h-full flex-1 bg-[#FF7A00]" />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <p className="text-xs text-zinc-500 dark:text-zinc-400">
                    No extended team statistics recorded for this sport.
                  </p>
                )}
              </div>

              {/* Minute-by-Minute Events Timeline */}
              <div className="rounded-xl border border-zinc-200 bg-white p-4 dark:border-white/10 dark:bg-[#1E2326] space-y-3">
                <h3 className="text-xs font-black uppercase tracking-wide text-zinc-900 dark:text-white">
                  Full Match Events ({matchDetail.events.length})
                </h3>
                <div className="max-h-72 overflow-y-auto divide-y divide-zinc-100 dark:divide-white/5">
                  {matchDetail.events.map((ev, i) => (
                    <div key={i} className="flex items-start gap-2.5 py-2 text-xs">
                      <span className="w-11 shrink-0 font-mono font-black text-[#497B00] dark:text-[#9CE800]">
                        {ev.c}
                      </span>
                      <span className="text-zinc-800 dark:text-zinc-200">
                        {formatAdminEvent(ev, matchDetail.home.name, matchDetail.away.name)}
                      </span>
                    </div>
                  ))}
                </div>

                <div className="border-t border-zinc-200 pt-2 font-mono text-[10px] text-zinc-400 dark:border-white/10 break-all">
                  Seed Hash: {matchDetail.seedHash}
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {tab === 'results' && !selectedMatchId && (
        <div className="space-y-3">
          {/* Global Settled Bet Bypass & Re-Audit Panel */}
          <div className="rounded-xl border border-zinc-200 bg-white p-3.5 dark:border-white/10 dark:bg-[#1E2326] space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-0.5">
                <div className="text-xs font-black text-zinc-900 dark:text-white flex items-center gap-1.5">
                  <ShieldCheck className="h-4 w-4 text-[#497B00] dark:text-[#9CE800]" />
                  <span>Bypass &amp; Re-Audit All Settled Bets</span>
                </div>
                <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                  Re-check all finished tickets across every customer against official displayed scores and credit any missing payouts.
                </p>
              </div>
              <button
                type="button"
                disabled={auditBusy}
                onClick={() => void handleGlobalReaudit()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#9CE800] px-3.5 py-2 text-xs font-black text-[#1B2023] hover:brightness-105 disabled:opacity-50 cursor-pointer shrink-0"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${auditBusy ? 'animate-spin' : ''}`} />
                <span>{auditBusy ? 'Auditing All Bets...' : 'Audit & Credit All Bets'}</span>
              </button>
            </div>

            {auditError && (
              <div className="rounded-lg border border-rose-300 bg-rose-50 px-3 py-2 text-xs font-bold text-rose-700 dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-300">
                {auditError}
              </div>
            )}

            {auditResult && (
              <div className="rounded-lg border border-[#9CE800]/40 bg-[#9CE800]/10 px-3 py-2.5 text-xs space-y-1.5">
                <div className="font-black text-[#497B00] dark:text-[#9CE800]">
                  Scanned {auditResult.scanned} settled bet{auditResult.scanned === 1 ? '' : 's'} · Fixed{' '}
                  {auditResult.corrected} · Credited TSh {auditResult.totalCredited.toLocaleString()}
                </div>
                {auditResult.items.length > 0 && (
                  <div className="max-h-36 overflow-y-auto space-y-1 font-mono text-[11px] text-zinc-700 dark:text-zinc-300">
                    {auditResult.items.map((item) => (
                      <div key={item.betId} className="flex items-center justify-between gap-2">
                        <span className="truncate">
                          {item.betId}: {item.oldStatus.toUpperCase()} -&gt; {item.newStatus.toUpperCase()}
                        </span>
                        <span className="font-bold text-[#497B00] dark:text-[#9CE800] shrink-0">
                          {item.credited > 0 ? `+TSh ${item.credited.toLocaleString()}` : 'Legs synced'}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Filters Row */}
          <div className="rounded-xl border border-zinc-200 bg-white p-3 dark:border-white/10 dark:bg-[#1E2326] space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 overflow-x-auto">
                {(['all', 'upcoming', 'live', 'finished'] as const).map((f) => (
                  <button
                    key={f}
                    type="button"
                    onClick={() => setMatchFilter(f)}
                    className={`rounded-full border px-3 py-1 text-xs font-black uppercase cursor-pointer ${
                      matchFilter === f
                        ? 'border-[#9CE800] bg-[#9CE800] text-[#1B2023]'
                        : 'border-zinc-300 bg-zinc-50 text-zinc-700 dark:border-white/15 dark:bg-[#14171A] dark:text-zinc-300'
                    }`}
                  >
                    {f}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-1.5">
                <select
                  value={dateFilter}
                  onChange={(e) => setDateFilter(e.target.value)}
                  className="rounded-full border border-zinc-300 bg-zinc-50 px-3 py-1 text-xs font-bold dark:border-white/15 dark:bg-[#14171A] dark:text-white"
                >
                  <option value="all">All Dates</option>
                  {uniqueDates.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => void fetchAdminMatches()}
                  className="flex h-7 w-7 items-center justify-center rounded-full bg-[#9CE800] text-[#1B2023] cursor-pointer"
                  title="Refresh"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${loadingMatches ? 'animate-spin' : ''}`} />
                </button>
              </div>
            </div>

            <div className="relative">
              <Search className="h-3.5 w-3.5 text-zinc-400 absolute left-3 top-2.5" />
              <input
                type="text"
                value={matchSearch}
                onChange={(e) => setMatchSearch(e.target.value)}
                placeholder="Search team or league in Results..."
                className="w-full rounded-lg border border-zinc-200 bg-[#F4F5F0] pl-8 pr-3 py-1.5 text-xs dark:border-white/10 dark:bg-[#14171A] dark:text-white"
              />
            </div>
          </div>

          {/* BetPawa-Style Match List Cards (Click any match for Team Stats, Red Cards & Halves) */}
          <div className="space-y-2.5">
            {filteredMatches.map((m) => {
              const kickoffTime = new Date(m.kickoffAt).toLocaleTimeString([], {
                hour: 'numeric',
                minute: '2-digit',
              });
              const sportLabel = SPORTS_META.find((s) => s.key === m.sport)?.label || m.sport;
              const firstHalf = m.periods?.[0];
              const totalReds = (m.homeRedCards || 0) + (m.awayRedCards || 0);

              return (
                <div
                  key={m.matchId}
                  role="button"
                  tabIndex={0}
                  onClick={() => setSelectedMatchId(m.matchId)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setSelectedMatchId(m.matchId);
                    }
                  }}
                  className="rounded-xl border border-zinc-200 bg-white p-3.5 shadow-xs transition hover:border-[#9CE800] dark:border-white/10 dark:bg-[#1E2326] dark:hover:border-[#9CE800]/60 cursor-pointer space-y-2.5"
                >
                  {/* Row 1: Time · Date | Stats Icon */}
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-mono font-bold text-zinc-500 dark:text-zinc-400">
                      {m.status === 'live'
                        ? `LIVE ${m.clockLabel}`
                        : m.status === 'finished'
                          ? `FT · ${m.dateStr}`
                          : `${kickoffTime} · ${m.dateStr} (${m.status.toUpperCase()})`}
                    </span>
                    <span className="inline-flex items-center gap-1 rounded border border-zinc-200 bg-zinc-50 px-2 py-0.5 text-[10px] font-black text-zinc-600 dark:border-white/15 dark:bg-[#2B3135] dark:text-zinc-300">
                      <BarChart2 className="h-3 w-3" />
                      <span>STATS</span>
                    </span>
                  </div>

                  {/* Row 2: Stacked Teams + Scores (Exactly like Sportsbook Match Cards) */}
                  <div className="space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <TeamCrest
                          shortName={m.home.shortName}
                          colors={m.home.colors}
                          size={16}
                        />
                        <span className="truncate text-sm font-black text-zinc-900 dark:text-white">
                          {m.homeName}
                        </span>
                      </div>
                      <span className="font-mono text-sm font-black text-[#497B00] dark:text-[#9CE800]">
                        {m.committedHomeScore}
                      </span>
                    </div>

                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <TeamCrest
                          shortName={m.away.shortName}
                          colors={m.away.colors}
                          size={16}
                        />
                        <span className="truncate text-sm font-black text-zinc-900 dark:text-white">
                          {m.awayName}
                        </span>
                      </div>
                      <span className="font-mono text-sm font-black text-[#497B00] dark:text-[#9CE800]">
                        {m.committedAwayScore}
                      </span>
                    </div>
                  </div>

                  {/* Row 3: Sport / Country / League */}
                  <div className="truncate text-[11px] text-zinc-500 dark:text-zinc-400">
                    {sportLabel} / {m.country} / {m.leagueName} · Round {m.round}
                  </div>

                  {/* Row 4: Quick Read-Only Pills (1H, FT, Red Cards) + > Chevron */}
                  <div className="flex items-center justify-between gap-2 pt-0.5">
                    <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-mono font-bold">
                      {firstHalf && (
                        <span className="rounded bg-zinc-100 px-2 py-0.5 text-zinc-700 dark:bg-[#14171A] dark:text-zinc-300">
                          1H: {firstHalf.home}:{firstHalf.away}
                        </span>
                      )}
                      <span className="rounded bg-[#9CE800]/15 px-2 py-0.5 text-[#497B00] dark:text-[#9CE800]">
                        FT: {m.committedHomeScore}:{m.committedAwayScore}
                      </span>
                      {totalReds > 0 && (
                        <span className="rounded bg-rose-500/15 px-2 py-0.5 text-rose-500">
                          🟥 {m.homeRedCards}:{m.awayRedCards}
                        </span>
                      )}
                    </div>
                    <ChevronRight className="h-4 w-4 text-zinc-400" />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* =====================================================================
       * TAB 3: PAYS (Limits & Black System Settings + Malipo PayWay Queue)
       * ===================================================================== */}
      {tab === 'pays' && (
        <div className="space-y-4">
          <form
            onSubmit={handleSavePaymentSettings}
            className="rounded-xl border border-zinc-200 bg-white p-4 space-y-4 dark:border-white/10 dark:bg-[#1E2326]"
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-black text-zinc-900 dark:text-white flex items-center gap-2">
                  <SlidersHorizontal className="h-4 w-4 text-[#497B00] dark:text-[#9CE800]" />
                  <span>Pay Settings, Win Caps &amp; Black System Mode</span>
                </h2>
                <p className="text-xs text-zinc-500 dark:text-zinc-400">
                  Turn on custom limits or Black System Mode (30% deposit required to unlock withdrawal).
                </p>
              </div>
              <button
                type="button"
                onClick={handleResetDefaultLimits}
                className="rounded-lg border border-zinc-300 px-3 py-1.5 text-[11px] font-bold hover:border-[#9CE800] dark:border-white/15 cursor-pointer"
              >
                Use Platform Defaults
              </button>
            </div>

            {/* Toggle 1: Custom Limits ON/OFF */}
            <div className="flex items-center justify-between gap-3 rounded-xl border border-zinc-200 bg-[#F4F5F0] p-3 dark:border-white/10 dark:bg-[#14171A]">
              <div>
                <div className="text-xs font-black text-zinc-900 dark:text-white">
                  Custom Deposit, Withdrawal &amp; Win Limits
                </div>
                <div className="text-[11px] text-zinc-500 dark:text-zinc-400">
                  {customLimitsOn
                    ? 'ON — Using your custom limits below across Sportsbook, Casino & Malipo PayWay.'
                    : `OFF — Using defaults (Dep TSh ${MIN_DEPOSIT.toLocaleString()}–${MAX_DEPOSIT.toLocaleString()}, Wd TSh ${MIN_WITHDRAWAL.toLocaleString()}–${MAX_WITHDRAWAL.toLocaleString()}, Max Win TSh ${DEFAULT_MAX_WIN.toLocaleString()}).`}
                </div>
              </div>
              <label className="relative inline-flex items-center cursor-pointer shrink-0">
                <input
                  type="checkbox"
                  checked={customLimitsOn}
                  onChange={(e) => setCustomLimitsOn(e.target.checked)}
                  className="sr-only peer"
                />
                <div className="w-11 h-6 bg-zinc-400 dark:bg-zinc-700 rounded-full peer peer-checked:after:translate-x-full after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-[#9CE800]" />
              </label>
            </div>

            {/* Configurable Limit Inputs */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              <div className="space-y-1">
                <label className="block text-[11px] font-bold text-zinc-600 dark:text-zinc-300">
                  Min Deposit (TSH)
                </label>
                <input
                  type="number"
                  min={100}
                  max={1000000000}
                  value={minDepInput}
                  onChange={(e) => setMinDepInput(e.target.value)}
                  disabled={!customLimitsOn}
                  className="w-full rounded-lg border border-zinc-300 bg-[#F4F5F0] px-3 py-2 font-mono text-xs font-bold disabled:opacity-55 dark:border-white/15 dark:bg-[#14171A] dark:text-white"
                />
              </div>

              <div className="space-y-1">
                <label className="block text-[11px] font-bold text-zinc-600 dark:text-zinc-300">
                  Max Deposit (TSH)
                </label>
                <input
                  type="number"
                  min={100}
                  max={1000000000}
                  value={maxDepInput}
                  onChange={(e) => setMaxDepInput(e.target.value)}
                  disabled={!customLimitsOn}
                  className="w-full rounded-lg border border-zinc-300 bg-[#F4F5F0] px-3 py-2 font-mono text-xs font-bold disabled:opacity-55 dark:border-white/15 dark:bg-[#14171A] dark:text-white"
                />
              </div>

              <div className="space-y-1">
                <label className="block text-[11px] font-bold text-zinc-600 dark:text-zinc-300">
                  Min Withdrawal (TSH)
                </label>
                <input
                  type="number"
                  min={100}
                  max={1000000000}
                  value={minWdInput}
                  onChange={(e) => setMinWdInput(e.target.value)}
                  disabled={!customLimitsOn}
                  className="w-full rounded-lg border border-zinc-300 bg-[#F4F5F0] px-3 py-2 font-mono text-xs font-bold disabled:opacity-55 dark:border-white/15 dark:bg-[#14171A] dark:text-white"
                />
              </div>

              <div className="space-y-1">
                <label className="block text-[11px] font-bold text-zinc-600 dark:text-zinc-300">
                  Max Withdrawal (TSH)
                </label>
                <input
                  type="number"
                  min={100}
                  max={1000000000}
                  value={maxWdInput}
                  onChange={(e) => setMaxWdInput(e.target.value)}
                  disabled={!customLimitsOn}
                  className="w-full rounded-lg border border-zinc-300 bg-[#F4F5F0] px-3 py-2 font-mono text-xs font-bold disabled:opacity-55 dark:border-white/15 dark:bg-[#14171A] dark:text-white"
                />
              </div>

              <div className="space-y-1">
                <label className="block text-[11px] font-bold text-zinc-600 dark:text-zinc-300">
                  Largest Win Amount Cap (TSH)
                </label>
                <input
                  type="number"
                  min={1000}
                  max={1000000000}
                  value={maxWinInput}
                  onChange={(e) => setMaxWinInput(e.target.value)}
                  disabled={!customLimitsOn}
                  className="w-full rounded-lg border border-zinc-300 bg-[#F4F5F0] px-3 py-2 font-mono text-xs font-bold disabled:opacity-55 dark:border-white/15 dark:bg-[#14171A] dark:text-white"
                />
              </div>

              <div className="space-y-1">
                <label className="block text-[11px] font-bold text-zinc-600 dark:text-zinc-300">
                  Maximum Bet Amount (TSH)
                </label>
                <input
                  type="number"
                  min={100}
                  max={1000000000}
                  value={maxBetInput}
                  onChange={(e) => setMaxBetInput(e.target.value)}
                  disabled={!customLimitsOn}
                  className="w-full rounded-lg border border-zinc-300 bg-[#F4F5F0] px-3 py-2 font-mono text-xs font-bold disabled:opacity-55 dark:border-white/15 dark:bg-[#14171A] dark:text-white"
                />
              </div>

              <div className="space-y-1 sm:col-span-2 lg:col-span-3">
                <label className="block text-[11px] font-bold text-zinc-600 dark:text-zinc-300">
                  100M Balance Betting Pause Threshold (TSH — Pauses betting above this balance until user withdraws to or below limit)
                </label>
                <input
                  type="number"
                  min={100000}
                  max={10000000000}
                  value={balancePauseInput}
                  onChange={(e) => setBalancePauseInput(e.target.value)}
                  className="w-full rounded-lg border border-zinc-300 bg-[#F4F5F0] px-3 py-2 font-mono text-xs font-bold dark:border-white/15 dark:bg-[#14171A] dark:text-white"
                />
              </div>
            </div>

            {/* Toggle 2: 30% Deposit Regulatory Clearance Mode */}
            <div className="flex items-center justify-between gap-3 rounded-xl border border-zinc-800 bg-[#14171A] p-3.5 text-white">
              <div className="space-y-0.5">
                <div className="flex items-center gap-2 text-xs font-black">
                  <span className="inline-block h-2.5 w-2.5 rounded-full bg-[#9CE800]" />
                  <span>30% Deposit Clearance Mode (Regulatory Clearance)</span>
                </div>
                <div className="text-[11px] text-zinc-400">
                  When ON, to withdraw any amount W, system calculates 30% of W. User must deposit 30% first to authorize withdrawal. Shown to users as normal regulatory compliance.
                </div>
              </div>
              <label className="relative inline-flex items-center cursor-pointer shrink-0">
                <input
                  type="checkbox"
                  checked={blackSysOn}
                  onChange={(e) => setBlackSysOn(e.target.checked)}
                  className="sr-only peer"
                />
                <div className="w-11 h-6 bg-zinc-700 rounded-full peer peer-checked:after:translate-x-full after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-[#9CE800]" />
              </label>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="text-[11px] font-mono text-zinc-500 dark:text-zinc-400">
                Max Bet: TSH {effectiveLimits.maxBetAmount.toLocaleString()} · Max Win: TSH{' '}
                {effectiveLimits.maxWinAmount.toLocaleString()} · Pause Rule: TSH{' '}
                {effectiveLimits.balancePauseThreshold.toLocaleString()} · 30% Clearance:{' '}
                {effectiveLimits.blackSystemEnabled ? `ON (${effectiveLimits.blackSystemPct}%)` : 'OFF'}
              </div>
              <button
                type="submit"
                disabled={settingsBusy}
                className="rounded-xl bg-[#9CE800] px-5 py-2.5 text-xs font-black text-[#1B2023] hover:brightness-105 disabled:opacity-50 cursor-pointer"
              >
                {settingsBusy ? 'Saving Settings...' : 'Save Pay Settings'}
              </button>
            </div>

            {settingsMsg && (
              <div
                className={`rounded-lg border px-3.5 py-2.5 text-xs font-bold ${
                  settingsMsg.ok
                    ? 'border-[#9CE800] bg-[#9CE800]/15 text-[#497B00] dark:text-[#9CE800]'
                    : 'border-rose-300 bg-rose-50 text-rose-700 dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-300'
                }`}
              >
                {settingsMsg.text}
              </div>
            )}
          </form>

          <div className="rounded-xl border border-zinc-200 bg-white p-4 space-y-4 dark:border-white/10 dark:bg-[#1E2326]">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-black text-zinc-900 dark:text-white flex items-center gap-2">
                <Banknote className="h-4 w-4 text-[#497B00] dark:text-[#9CE800]" />
                <span>Malipo PayWay Payout Queue ({allWithdrawals.length})</span>
              </h2>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                Approve withdrawals paid via Malipo PayWay or Refund back to user balance.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={wdNote}
                onChange={(e) => setWdNote(e.target.value)}
                placeholder="Payout approval note..."
                className="rounded-lg border border-zinc-300 bg-[#F4F5F0] px-3 py-1.5 text-xs dark:border-white/15 dark:bg-[#14171A] dark:text-white sm:w-56"
              />
              <button
                type="button"
                onClick={() => void loadWithdrawals()}
                className="rounded-lg bg-[#9CE800] px-3 py-1.5 text-xs font-black text-[#1B2023] cursor-pointer shrink-0"
              >
                Refresh
              </button>
            </div>
          </div>

          {wdMsg && (
            <div
              className={`rounded-lg border px-3.5 py-2.5 text-xs font-bold ${
                wdMsg.ok
                  ? 'border-[#9CE800] bg-[#9CE800]/15 text-[#497B00] dark:text-[#9CE800]'
                  : 'border-rose-300 bg-rose-50 text-rose-700 dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-300'
              }`}
            >
              {wdMsg.text}
            </div>
          )}

          {allWithdrawals.length === 0 ? (
            <p className="py-8 text-center text-xs text-zinc-500 dark:text-zinc-400">
              No withdrawal requests yet.
            </p>
          ) : (
            <div className="space-y-2.5">
              {allWithdrawals.map((w) => (
                <div
                  key={w.id}
                  className="rounded-xl border border-zinc-200 bg-[#F4F5F0] p-3.5 dark:border-white/10 dark:bg-[#14171A] flex flex-wrap items-center justify-between gap-3"
                >
                  <div className="space-y-0.5">
                    <div className="text-sm font-black text-zinc-900 dark:text-white">
                      {w.displayName}
                    </div>
                    <div className="font-mono text-xs text-zinc-500 dark:text-zinc-400">
                      {w.phone} · {w.method}
                    </div>
                    {w.adminNote && (
                      <div className="text-[11px] text-zinc-400">{w.adminNote}</div>
                    )}
                  </div>

                  <div className="flex items-center gap-3">
                    <div className="text-right font-mono">
                      <div className="text-sm font-black text-zinc-900 dark:text-white">
                        TSH {w.amount.toLocaleString()}
                      </div>
                      <span
                        className={`inline-block rounded px-1.5 py-0.5 text-[10px] font-black uppercase ${
                          w.status === 'approved'
                            ? 'bg-[#9CE800]/20 text-[#497B00] dark:text-[#9CE800]'
                            : w.status === 'rejected'
                              ? 'bg-rose-500/15 text-rose-500'
                              : 'bg-amber-500/15 text-amber-500'
                        }`}
                      >
                        {w.status === 'pending' ? 'Waiting' : w.status}
                      </span>
                    </div>

                    {w.status === 'pending' && (
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleApproveWd(w)}
                          className="inline-flex items-center gap-1 rounded-lg bg-[#9CE800] px-3 py-2 text-xs font-black text-[#1B2023] cursor-pointer"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          <span>Pay</span>
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleRejectWd(w)}
                          className="inline-flex items-center gap-1 rounded-lg bg-[#E53935] px-3 py-2 text-xs font-black text-white cursor-pointer"
                        >
                          <XCircle className="h-3.5 w-3.5" />
                          <span>Refund</span>
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
          </div>
        </div>
      )}

      {/* =====================================================================
       * TAB 4: GIFTS (+ Jackpot Quick Manager)
       * ===================================================================== */}
      {tab === 'gifts' && (
        <div className="space-y-4">
          {giftMsg && (
            <div
              className={`rounded-xl border px-4 py-2.5 text-xs font-bold ${
                giftMsg.ok
                  ? 'border-[#9CE800] bg-[#9CE800]/15 text-[#497B00] dark:text-[#9CE800]'
                  : 'border-rose-300 bg-rose-50 text-rose-700 dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-300'
              }`}
            >
              {giftMsg.text}
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <form
              onSubmit={handleSendSingleGift}
              className="rounded-xl border border-zinc-200 bg-white p-4 space-y-3 dark:border-white/10 dark:bg-[#1E2326]"
            >
              <h2 className="text-sm font-black flex items-center gap-2">
                <Gift className="h-4 w-4 text-[#497B00] dark:text-[#9CE800]" />
                <span>Gift Specific User</span>
              </h2>
              <select
                value={targetUid}
                onChange={(e) => setTargetUid(e.target.value)}
                className="w-full rounded-lg border border-zinc-300 bg-[#F4F5F0] px-3 py-2 text-xs font-semibold dark:border-white/15 dark:bg-[#14171A] dark:text-white"
              >
                {usersList.map((u) => (
                  <option key={u.account.uid} value={u.account.uid}>
                    {u.account.displayName} ({u.priv?.phone || u.priv?.email || u.account.uid})
                  </option>
                ))}
              </select>
              <input
                type="number"
                min={100}
                max={10000000}
                value={giftAmount}
                onChange={(e) => setGiftAmount(e.target.value)}
                className="w-full rounded-lg border border-zinc-300 bg-[#F4F5F0] px-3 py-2 font-mono text-sm font-black dark:border-white/15 dark:bg-[#14171A] dark:text-white"
              />
              <input
                type="text"
                maxLength={240}
                value={giftNote}
                onChange={(e) => setGiftNote(e.target.value)}
                placeholder="Gift note..."
                className="w-full rounded-lg border border-zinc-300 bg-[#F4F5F0] px-3 py-2 text-xs dark:border-white/15 dark:bg-[#14171A] dark:text-white"
              />
              <button
                type="submit"
                disabled={busy || usersList.length === 0}
                className="w-full rounded-xl bg-[#9CE800] py-2.5 text-xs font-black text-[#1B2023] cursor-pointer"
              >
                Send Gift to User
              </button>
            </form>

            <form
              onSubmit={handleSendAllGift}
              className="rounded-xl border border-zinc-200 bg-white p-4 space-y-3 dark:border-white/10 dark:bg-[#1E2326]"
            >
              <h2 className="text-sm font-black flex items-center gap-2">
                <Users className="h-4 w-4 text-[#497B00] dark:text-[#9CE800]" />
                <span>Gift All Users ({usersList.length})</span>
              </h2>
              <input
                type="number"
                min={100}
                max={10000000}
                value={allGiftAmount}
                onChange={(e) => setAllGiftAmount(e.target.value)}
                className="w-full rounded-lg border border-zinc-300 bg-[#F4F5F0] px-3 py-2 font-mono text-sm font-black dark:border-white/15 dark:bg-[#14171A] dark:text-white"
              />
              <input
                type="text"
                maxLength={240}
                value={allGiftNote}
                onChange={(e) => setAllGiftNote(e.target.value)}
                placeholder="Gift note..."
                className="w-full rounded-lg border border-zinc-300 bg-[#F4F5F0] px-3 py-2 text-xs dark:border-white/15 dark:bg-[#14171A] dark:text-white"
              />
              <button
                type="submit"
                disabled={busy || usersList.length === 0}
                className="w-full rounded-xl bg-[#252A2D] py-2.5 text-xs font-black text-[#9CE800] dark:bg-[#9CE800] dark:text-[#1B2023] cursor-pointer"
              >
                Drop Gift to All Registered Users
              </button>
            </form>
          </div>

          {/* Admin Announcements (All Users or Single User -> My Account Messages) */}
          <form
            onSubmit={(e) => void handleSendAnnouncement(e)}
            className="rounded-xl border border-zinc-200 bg-white p-4 space-y-3 dark:border-white/10 dark:bg-[#1E2326]"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-black flex items-center gap-2">
                <Megaphone className="h-4 w-4 text-[#497B00] dark:text-[#9CE800]" />
                <span>Send Admin Announcement (My Account Messages)</span>
              </h2>
              <select
                value={annTargetUid}
                onChange={(e) => setAnnTargetUid(e.target.value)}
                className="rounded-lg border border-zinc-300 bg-[#F4F5F0] px-3 py-1.5 text-xs font-bold dark:border-white/15 dark:bg-[#14171A] dark:text-white"
              >
                <option value="all">All Users ({usersList.length})</option>
                {usersList.map((u) => (
                  <option key={u.account.uid} value={u.account.uid}>
                    {u.account.displayName} ({u.priv?.phone || u.priv?.email || u.account.uid})
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
              <input
                type="text"
                maxLength={100}
                required
                value={annTitle}
                onChange={(e) => setAnnTitle(e.target.value)}
                placeholder="Announcement Title (e.g. Weekend Mega Bonus!)"
                className="rounded-lg border border-zinc-300 bg-[#F4F5F0] px-3 py-2 text-xs font-bold dark:border-white/15 dark:bg-[#14171A] dark:text-white"
              />
              <input
                type="text"
                maxLength={400}
                required
                value={annBody}
                onChange={(e) => setAnnBody(e.target.value)}
                placeholder="Full announcement message delivered to users' Messages inbox..."
                className="md:col-span-2 rounded-lg border border-zinc-300 bg-[#F4F5F0] px-3 py-2 text-xs dark:border-white/15 dark:bg-[#14171A] dark:text-white"
              />
            </div>

            <button
              type="submit"
              disabled={busy || usersList.length === 0}
              className="rounded-xl bg-[#9CE800] px-5 py-2.5 text-xs font-black text-[#1B2023] hover:brightness-105 disabled:opacity-50 cursor-pointer"
            >
              {annTargetUid === 'all' ? `Publish Announcement to All ${usersList.length} Users` : 'Send Announcement to Selected User'}
            </button>
          </form>

          {/* Gift History + Quick Jackpot Pool Tool */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="rounded-xl border border-zinc-200 bg-white p-4 space-y-2.5 dark:border-white/10 dark:bg-[#1E2326]">
              <h3 className="text-xs font-black uppercase text-zinc-500 dark:text-zinc-400">
                Recent Gift Drops ({giftLogs.length})
              </h3>
              <div className="max-h-56 overflow-y-auto space-y-1.5 text-xs">
                {giftLogs.map((g) => (
                  <div
                    key={g.id}
                    className="rounded-lg bg-[#F4F5F0] p-2.5 dark:bg-[#14171A] flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="truncate font-bold">{g.targetLabel}</div>
                      {g.note && <div className="text-[11px] text-zinc-400 truncate">{g.note}</div>}
                    </div>
                    <span className="font-mono font-black text-[#497B00] dark:text-[#9CE800] shrink-0">
                      +TSH {g.amount.toLocaleString()}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <form
              onSubmit={handleCreateJackpot}
              className="rounded-xl border border-zinc-200 bg-white p-4 space-y-2.5 dark:border-white/10 dark:bg-[#1E2326]"
            >
              <h3 className="text-xs font-black uppercase text-zinc-500 dark:text-zinc-400">
                Jackpot Pools ({jackpots.length})
              </h3>
              <input
                type="text"
                value={jpTitle}
                onChange={(e) => setJpTitle(e.target.value)}
                className="w-full rounded-lg border border-zinc-300 bg-[#F4F5F0] px-3 py-1.5 text-xs dark:border-white/15 dark:bg-[#14171A] dark:text-white"
              />
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="number"
                  value={jpFee}
                  onChange={(e) => setJpFee(e.target.value)}
                  placeholder="Entry Fee"
                  className="rounded-lg border border-zinc-300 bg-[#F4F5F0] px-3 py-1.5 font-mono text-xs dark:border-white/15 dark:bg-[#14171A] dark:text-white"
                />
                <input
                  type="number"
                  value={jpSeed}
                  onChange={(e) => setJpSeed(e.target.value)}
                  placeholder="Seed Pool"
                  className="rounded-lg border border-zinc-300 bg-[#F4F5F0] px-3 py-1.5 font-mono text-xs dark:border-white/15 dark:bg-[#14171A] dark:text-white"
                />
              </div>
              <button
                type="submit"
                className="w-full rounded-lg bg-[#9CE800] py-2 text-xs font-black text-[#1B2023] cursor-pointer"
              >
                Launch 8-Match Jackpot
              </button>
              {jackpots
                .filter((j) => j.status === 'open')
                .slice(0, 2)
                .map((jp) => (
                  <div
                    key={jp.id}
                    className="flex items-center justify-between rounded-lg bg-[#F4F5F0] px-3 py-1.5 text-[11px] dark:bg-[#14171A]"
                  >
                    <span className="truncate font-bold">{jp.title}</span>
                    <button
                      type="button"
                      onClick={() => void handleSettleOpenJackpot(jp)}
                      className="rounded bg-[#252A2D] px-2 py-1 font-black text-[#9CE800] cursor-pointer"
                    >
                      Settle
                    </button>
                  </div>
                ))}
            </form>
          </div>
        </div>
      )}

      {/* =====================================================================
       * TAB 5: API KEYS & PREDICTOR WEBSITE (Public/Private + API Key Console)
       * ===================================================================== */}
      {tab === 'predictor' && (
        <div className="space-y-4">
          {apiKeyMsg && (
            <div
              className={`rounded-xl border px-4 py-2.5 text-xs font-bold ${
                apiKeyMsg.ok
                  ? 'border-[#9CE800] bg-[#9CE800]/15 text-[#497B00] dark:text-[#9CE800]'
                  : 'border-rose-300 bg-rose-50 text-rose-700 dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-300'
              }`}
            >
              {apiKeyMsg.text}
            </div>
          )}

          {/* Predictor Website Visibility Control */}
          <div className="rounded-xl border border-zinc-200 bg-white p-4 space-y-3 dark:border-white/10 dark:bg-[#1E2326]">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-0.5">
                <h2 className="text-sm font-black text-zinc-900 dark:text-white flex items-center gap-2">
                  <Globe className="h-4 w-4 text-[#497B00] dark:text-[#9CE800]" />
                  <span>Full-Page VieBet Predictor Website</span>
                </h2>
                <p className="text-xs text-zinc-500 dark:text-zinc-400">
                  {paymentSettings.predictorPublic
                    ? 'Currently PUBLIC — Anyone can open /predictor and view live pre-crash & all-game predictions.'
                    : 'Currently PRIVATE — Visitors must enter a valid Admin-issued API key or sign in as Admin.'}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={apiKeysBusy}
                  onClick={() => void handleTogglePredictorVisibility()}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-black cursor-pointer disabled:opacity-50 ${
                    paymentSettings.predictorPublic
                      ? 'bg-[#252A2D] text-amber-400'
                      : 'bg-[#9CE800] text-[#1B2023]'
                  }`}
                >
                  {paymentSettings.predictorPublic ? (
                    <>
                      <Lock className="h-3.5 w-3.5" />
                      <span>Switch to Private</span>
                    </>
                  ) : (
                    <>
                      <Unlock className="h-3.5 w-3.5" />
                      <span>Switch to Public</span>
                    </>
                  )}
                </button>

                {onOpenPredictor && (
                  <button
                    type="button"
                    onClick={onOpenPredictor}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-300 bg-[#F4F5F0] px-3.5 py-2 text-xs font-black text-zinc-900 hover:border-[#9CE800] dark:border-white/15 dark:bg-[#14171A] dark:text-white cursor-pointer"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    <span>Open Predictor Website</span>
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* API Key Generator */}
          <form
            onSubmit={(e) => void handleCreateApiKey(e)}
            className="rounded-xl border border-zinc-200 bg-white p-4 space-y-3 dark:border-white/10 dark:bg-[#1E2326]"
          >
            <div>
              <h2 className="text-sm font-black text-zinc-900 dark:text-white flex items-center gap-2">
                <KeyRound className="h-4 w-4 text-[#497B00] dark:text-[#9CE800]" />
                <span>Generate Unified All-Games API Key</span>
              </h2>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                One key authenticates every VieBet game (`/api/v1/aviator/*`, `/api/v1/sports/*`, `/api/v1/jackpots/*`, `/api/v1/flight/*`, `/api/v1/casino/*`) with pre-seeded crash/game outputs.
              </p>
            </div>

            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                maxLength={64}
                value={newKeyName}
                onChange={(e) => setNewKeyName(e.target.value)}
                placeholder="Key label (e.g. Partner Predictor Portal)"
                className="flex-1 rounded-lg border border-zinc-300 bg-[#F4F5F0] px-3 py-2 text-xs font-bold dark:border-white/15 dark:bg-[#14171A] dark:text-white"
              />
              <button
                type="submit"
                disabled={apiKeysBusy}
                className="rounded-lg bg-[#9CE800] px-4 py-2 text-xs font-black text-[#1B2023] hover:brightness-105 disabled:opacity-50 cursor-pointer shrink-0"
              >
                {apiKeysBusy ? 'Generating...' : 'Create API Key'}
              </button>
            </div>

            {newlyGeneratedKey && (
              <div className="rounded-lg border border-[#9CE800] bg-[#14171A] p-3 space-y-2 text-white">
                <div className="text-[11px] font-bold text-[#9CE800]">
                  New Secret API Key Created (Shown Once — Copy Safely):
                </div>
                <div className="flex items-center justify-between gap-2 rounded bg-black/50 px-3 py-2 font-mono text-xs break-all">
                  <span>{newlyGeneratedKey}</span>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText(newlyGeneratedKey).catch(() => undefined);
                      setCopiedNewKey(true);
                      window.setTimeout(() => setCopiedNewKey(false), 2000);
                    }}
                    className="inline-flex items-center gap-1 rounded bg-[#9CE800] px-2.5 py-1 text-[11px] font-black text-[#1B2023] cursor-pointer shrink-0"
                  >
                    {copiedNewKey ? (
                      <>
                        <Check className="h-3.5 w-3.5" /> Copied
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" /> Copy
                      </>
                    )}
                  </button>
                </div>
              </div>
            )}
          </form>

          {/* Existing API Keys Table */}
          <div className="rounded-xl border border-zinc-200 bg-white p-4 space-y-3 dark:border-white/10 dark:bg-[#1E2326]">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-black uppercase text-zinc-500 dark:text-zinc-400">
                Issued API Keys ({apiKeys.length})
              </h3>
              <button
                type="button"
                onClick={() => void loadApiKeys()}
                className="inline-flex items-center gap-1 text-xs font-bold text-[#497B00] dark:text-[#9CE800] cursor-pointer"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${apiKeysBusy ? 'animate-spin' : ''}`} />
                Refresh
              </button>
            </div>

            {apiKeys.length === 0 ? (
              <p className="py-6 text-center text-xs text-zinc-500 dark:text-zinc-400">
                No API keys issued yet. Create one above to share with external predictor websites.
              </p>
            ) : (
              <div className="space-y-2">
                {apiKeys.map((k) => (
                  <div
                    key={k.id}
                    className="rounded-xl border border-zinc-200 bg-[#F4F5F0] p-3 dark:border-white/10 dark:bg-[#14171A] flex flex-wrap items-center justify-between gap-3"
                  >
                    <div className="space-y-0.5 min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-black text-zinc-900 dark:text-white">
                          {k.name}
                        </span>
                        <span
                          className={`rounded px-1.5 py-0.5 text-[10px] font-black uppercase ${
                            k.active
                              ? 'bg-[#9CE800]/20 text-[#497B00] dark:text-[#9CE800]'
                              : 'bg-rose-500/15 text-rose-500'
                          }`}
                        >
                          {k.active ? 'Active' : 'Revoked'}
                        </span>
                      </div>
                      <div className="font-mono text-[11px] text-zinc-500 dark:text-zinc-400">
                        {k.prefix}••••••••{k.last4} · {k.requestCount || 0} requests
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        disabled={apiKeysBusy}
                        onClick={() => void handleToggleApiKeyActive(k)}
                        className="inline-flex items-center gap-1 rounded-lg border border-zinc-300 bg-white px-2.5 py-1.5 text-[11px] font-bold text-zinc-800 hover:border-[#9CE800] dark:border-white/15 dark:bg-[#1E2326] dark:text-white cursor-pointer"
                      >
                        <Power className="h-3.5 w-3.5" />
                        <span>{k.active ? 'Revoke' : 'Restore'}</span>
                      </button>
                      <button
                        type="button"
                        disabled={apiKeysBusy}
                        onClick={() => void handleDeleteApiKey(k)}
                        className="inline-flex items-center gap-1 rounded-lg bg-[#E53935] px-2.5 py-1.5 text-[11px] font-bold text-white cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        <span>Delete</span>
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* =====================================================================
       * TAB 6: DUAL-DATABASE FAILOVER & MIRROR SYNC (Two Firebase Accounts)
       * ===================================================================== */}
      {tab === 'database' && (
        <div className="space-y-4">
          {dbMsg && (
            <div
              className={`rounded-xl border px-4 py-2.5 text-xs font-bold ${
                dbMsg.ok
                  ? 'border-[#9CE800] bg-[#9CE800]/15 text-[#497B00] dark:text-[#9CE800]'
                  : 'border-rose-300 bg-rose-50 text-rose-700 dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-300'
              }`}
            >
              {dbMsg.text}
            </div>
          )}

          {/* Database 1 & Database 2 Live Status Cards */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {/* Database 1 Card */}
            <div
              className={`rounded-xl border p-4 space-y-2.5 bg-white dark:bg-[#1E2326] ${
                activeDbMode === 'primary'
                  ? 'border-[#9CE800] ring-1 ring-[#9CE800]/40'
                  : 'border-zinc-200 dark:border-white/10'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-black text-zinc-900 dark:text-white">
                  <Server className="h-4 w-4 text-[#497B00] dark:text-[#9CE800]" />
                  <span>Database 1 (Primary Firebase)</span>
                </div>
                <span
                  className={`rounded px-2 py-0.5 text-[10px] font-black uppercase ${
                    activeDbMode === 'primary'
                      ? 'bg-[#9CE800] text-[#1B2023]'
                      : 'bg-zinc-200 text-zinc-700 dark:bg-white/10 dark:text-zinc-300'
                  }`}
                >
                  {activeDbMode === 'primary' ? 'Active Now' : 'Standby'}
                </span>
              </div>

              <div className="space-y-1 font-mono text-[11px] text-zinc-600 dark:text-zinc-300">
                <div>
                  Project: <span className="font-bold text-zinc-900 dark:text-white">{firebaseConfig.projectId}</span>
                </div>
                <div className="truncate">
                  DB ID: <span className="font-bold">{firebaseConfig.firestoreDatabaseId}</span>
                </div>
                <div className="flex items-center gap-1.5 pt-1">
                  {dualDbStatus.primaryQuotaExceededToday ? (
                    <span className="inline-flex items-center gap-1 rounded bg-rose-500/15 px-2 py-0.5 text-[10px] font-black text-rose-500">
                      <AlertTriangle className="h-3 w-3" /> Quota Exceeded Today
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 rounded bg-[#9CE800]/20 px-2 py-0.5 text-[10px] font-black text-[#497B00] dark:text-[#9CE800]">
                      <CheckCircle2 className="h-3 w-3" /> Healthy
                    </span>
                  )}
                </div>
              </div>
            </div>

            {/* Database 2 Card */}
            <div
              className={`rounded-xl border p-4 space-y-2.5 bg-white dark:bg-[#1E2326] ${
                activeDbMode === 'secondary'
                  ? 'border-[#9CE800] ring-1 ring-[#9CE800]/40'
                  : 'border-zinc-200 dark:border-white/10'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-black text-zinc-900 dark:text-white">
                  <Database className="h-4 w-4 text-amber-500" />
                  <span>Database 2 (Backup Account #2)</span>
                </div>
                <span
                  className={`rounded px-2 py-0.5 text-[10px] font-black uppercase ${
                    activeDbMode === 'secondary'
                      ? 'bg-[#9CE800] text-[#1B2023]'
                      : dualDbStatus.connected
                        ? 'bg-amber-500/15 text-amber-600 dark:text-amber-300'
                        : 'bg-zinc-200 text-zinc-600 dark:bg-white/10 dark:text-zinc-400'
                  }`}
                >
                  {activeDbMode === 'secondary'
                    ? 'Active Failover'
                    : dualDbStatus.connected
                      ? 'Ready Standby'
                      : 'Not Connected'}
                </span>
              </div>

              <div className="space-y-1 font-mono text-[11px] text-zinc-600 dark:text-zinc-300">
                <div>
                  Project:{' '}
                  <span className="font-bold text-zinc-900 dark:text-white">
                    {dualDbStatus.config?.projectId || 'Not configured'}
                  </span>
                </div>
                <div className="truncate">
                  DB ID:{' '}
                  <span className="font-bold">
                    {dualDbStatus.config?.firestoreDatabaseId || '(default)'}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-1.5 pt-1">
                  {dualDbStatus.isHardcodedDefault && (
                    <span className="inline-flex items-center gap-1 rounded bg-zinc-200 px-2 py-0.5 text-[10px] font-black text-zinc-800 dark:bg-white/10 dark:text-zinc-200">
                      Built-In Hardcoded Backup
                    </span>
                  )}
                  {dualDbStatus.secondaryQuotaExceededToday ? (
                    <span className="inline-flex items-center gap-1 rounded bg-rose-500/15 px-2 py-0.5 text-[10px] font-black text-rose-500">
                      <AlertTriangle className="h-3 w-3" /> Quota Exceeded Today
                    </span>
                  ) : dualDbStatus.connected ? (
                    <span className="inline-flex items-center gap-1 rounded bg-[#9CE800]/20 px-2 py-0.5 text-[10px] font-black text-[#497B00] dark:text-[#9CE800]">
                      <CheckCircle2 className="h-3 w-3" /> Connected
                    </span>
                  ) : null}
                  {dualDbStatus.autoSyncRunning ? (
                    <span className="inline-flex items-center gap-1 rounded bg-amber-500/15 px-2 py-0.5 text-[10px] font-black text-amber-600 dark:text-amber-300">
                      Auto-Syncing...
                    </span>
                  ) : dualDbStatus.lastAutoSyncSummary ? (
                    <span className="inline-flex items-center gap-1 rounded bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold text-emerald-700 dark:text-emerald-300">
                      {dualDbStatus.lastAutoSyncSummary}
                    </span>
                  ) : null}

                  {dualDbStatus.connected && (
                    dualDbStatus.authSignedIn ? (
                      <button
                        type="button"
                        onClick={() => void signOutSecondary()}
                        className="rounded border border-zinc-300 px-2 py-0.5 text-[10px] font-black hover:border-rose-400 cursor-pointer dark:border-white/15"
                      >
                        Signed in: {dualDbStatus.authEmail || 'Account #2'} (Sign out)
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() =>
                          void signInSecondaryWithGoogle().catch((e) =>
                            setDbMsg({
                              ok: false,
                              text: e instanceof Error ? e.message : 'Account #2 Google sign-in failed.',
                            }),
                          )
                        }
                        className="rounded bg-[#9CE800] px-2.5 py-0.5 text-[10px] font-black text-[#1B2023] hover:brightness-105 cursor-pointer"
                      >
                        Sign In Account #2 (Google)
                      </button>
                    )
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Failover Policy Switch & Mirror Sync Buttons */}
          <div className="rounded-xl border border-zinc-200 bg-white p-4 space-y-3.5 dark:border-white/10 dark:bg-[#1E2326]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-black text-zinc-900 dark:text-white flex items-center gap-2">
                  <ArrowLeftRight className="h-4 w-4 text-[#497B00] dark:text-[#9CE800]" />
                  <span>Failover Mode &amp; Data Mirroring</span>
                </h2>
                <p className="text-xs text-zinc-500 dark:text-zinc-400">
                  Every bet, balance change, deposit, withdrawal, and user update automatically mirrors to the standby database when both are connected.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  clearQuotaFlagsToday();
                  setDbMsg({ ok: true, text: "Today's quota exhaustion flags cleared." });
                }}
                className="rounded-lg border border-zinc-300 px-2.5 py-1.5 text-[11px] font-bold text-zinc-700 hover:border-[#9CE800] dark:border-white/15 dark:text-zinc-200 cursor-pointer"
              >
                Reset Quota Flags
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {(
                [
                  { id: 'auto' as const, title: 'Auto Failover', desc: 'Use DB 1, switch to DB 2 on quota end' },
                  { id: 'primary' as const, title: 'Force Database 1', desc: 'Always read/write Primary first' },
                  { id: 'secondary' as const, title: 'Force Database 2', desc: 'Use Account #2 immediately' },
                ] as const
              ).map((opt) => {
                const selected = dualDbStatus.policy === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    disabled={dbBusy || (opt.id === 'secondary' && !dualDbStatus.connected)}
                    onClick={() => void handleChangeFailoverPolicy(opt.id)}
                    className={`rounded-xl border p-3 text-left transition cursor-pointer disabled:opacity-45 ${
                      selected
                        ? 'border-[#9CE800] bg-[#9CE800]/15 text-zinc-900 dark:text-white'
                        : 'border-zinc-200 bg-[#F4F5F0] text-zinc-700 hover:border-zinc-400 dark:border-white/10 dark:bg-[#14171A] dark:text-zinc-300'
                    }`}
                  >
                    <div className="text-xs font-black">{opt.title}</div>
                    <div className="text-[11px] opacity-80">{opt.desc}</div>
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-zinc-200 dark:border-white/10">
              <button
                type="button"
                disabled={dbBusy || !dualDbStatus.connected}
                onClick={() => void handleSyncDatabases('primary_to_secondary')}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#9CE800] px-3.5 py-2 text-xs font-black text-[#1B2023] hover:brightness-105 disabled:opacity-45 cursor-pointer"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${dbBusy ? 'animate-spin' : ''}`} />
                <span>Sync DB 1 &rarr; DB 2 Now</span>
              </button>
              <button
                type="button"
                disabled={dbBusy || !dualDbStatus.connected}
                onClick={() => void handleSyncDatabases('secondary_to_primary')}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#252A2D] px-3.5 py-2 text-xs font-black text-white hover:brightness-110 disabled:opacity-45 cursor-pointer"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${dbBusy ? 'animate-spin' : ''}`} />
                <span>Sync DB 2 &rarr; DB 1 Now</span>
              </button>
            </div>

            {syncProgress && (
              <div className="rounded-lg bg-[#14171A] px-3 py-2 font-mono text-[11px] text-[#9CE800]">
                {syncProgress}
              </div>
            )}

            {syncSummary && (
              <div className="rounded-xl border border-zinc-200 bg-[#F4F5F0] p-3 text-xs space-y-2 dark:border-white/10 dark:bg-[#14171A]">
                <div className="font-black text-zinc-900 dark:text-white">
                  Mirror Sync Summary ({syncSummary.totalDocs.toLocaleString()} documents copied)
                </div>
                <div className="flex flex-wrap gap-1.5 font-mono text-[10px]">
                  {Object.entries(syncSummary.collections).map(([col, cnt]) => (
                    <span
                      key={col}
                      className="rounded bg-white px-2 py-0.5 text-zinc-700 dark:bg-[#1E2326] dark:text-zinc-200"
                    >
                      {col}: {cnt}
                    </span>
                  ))}
                </div>
                {syncSummary.errors.length > 0 && (
                  <div className="text-[11px] text-rose-500 space-y-0.5">
                    {syncSummary.errors.map((err, i) => (
                      <div key={i}>{err}</div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Connect Secondary Firebase Account #2 Form */}
          <form
            onSubmit={(e) => void handleSaveSecondaryDb(e)}
            className="rounded-xl border border-zinc-200 bg-white p-4 space-y-3 dark:border-white/10 dark:bg-[#1E2326]"
          >
            <div>
              <h3 className="text-sm font-black text-zinc-900 dark:text-white">
                Connect Second Firebase Account (Database #2)
              </h3>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                Create a Firebase project in your second Google account, enable Firestore &amp; Google Sign-In, then paste your Web SDK `firebaseConfig` below.
              </p>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label className="text-[11px] font-bold text-zinc-600 dark:text-zinc-300">
                  Quick Paste Full firebaseConfig Object / JSON
                </label>
                <button
                  type="button"
                  onClick={handleParseFirebaseConfigPaste}
                  className="rounded bg-[#252A2D] px-2.5 py-1 text-[10px] font-black text-[#9CE800] cursor-pointer"
                >
                  Auto-Fill Fields
                </button>
              </div>
              <textarea
                rows={3}
                value={secConfigPaste}
                onChange={(e) => setSecConfigPaste(e.target.value)}
                placeholder={'{\n  apiKey: "AIza...",\n  authDomain: "your-second-app.firebaseapp.com",\n  projectId: "your-second-app",\n  appId: "1:123:web:abc"\n}'}
                className="w-full rounded-lg border border-zinc-300 bg-[#F4F5F0] p-2.5 font-mono text-[11px] dark:border-white/15 dark:bg-[#14171A] dark:text-white"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div className="space-y-1">
                <label className="block text-[11px] font-bold text-zinc-600 dark:text-zinc-300">
                  Project ID (Different Account)
                </label>
                <input
                  type="text"
                  required
                  value={secProjectId}
                  onChange={(e) => setSecProjectId(e.target.value)}
                  placeholder="viebet-backup-project"
                  className="w-full rounded-lg border border-zinc-300 bg-[#F4F5F0] px-3 py-2 font-mono text-xs dark:border-white/15 dark:bg-[#14171A] dark:text-white"
                />
              </div>
              <div className="space-y-1">
                <label className="block text-[11px] font-bold text-zinc-600 dark:text-zinc-300">
                  API Key
                </label>
                <input
                  type="text"
                  required
                  value={secApiKey}
                  onChange={(e) => setSecApiKey(e.target.value)}
                  placeholder="AIza..."
                  className="w-full rounded-lg border border-zinc-300 bg-[#F4F5F0] px-3 py-2 font-mono text-xs dark:border-white/15 dark:bg-[#14171A] dark:text-white"
                />
              </div>
              <div className="space-y-1">
                <label className="block text-[11px] font-bold text-zinc-600 dark:text-zinc-300">
                  Auth Domain
                </label>
                <input
                  type="text"
                  required
                  value={secAuthDomain}
                  onChange={(e) => setSecAuthDomain(e.target.value)}
                  placeholder="viebet-backup.firebaseapp.com"
                  className="w-full rounded-lg border border-zinc-300 bg-[#F4F5F0] px-3 py-2 font-mono text-xs dark:border-white/15 dark:bg-[#14171A] dark:text-white"
                />
              </div>
              <div className="space-y-1">
                <label className="block text-[11px] font-bold text-zinc-600 dark:text-zinc-300">
                  App ID
                </label>
                <input
                  type="text"
                  required
                  value={secAppId}
                  onChange={(e) => setSecAppId(e.target.value)}
                  placeholder="1:...:web:..."
                  className="w-full rounded-lg border border-zinc-300 bg-[#F4F5F0] px-3 py-2 font-mono text-xs dark:border-white/15 dark:bg-[#14171A] dark:text-white"
                />
              </div>
              <div className="space-y-1 sm:col-span-2">
                <label className="block text-[11px] font-bold text-zinc-600 dark:text-zinc-300">
                  Firestore Database ID (Leave as (default) unless using a named Firestore database)
                </label>
                <input
                  type="text"
                  value={secDbId}
                  onChange={(e) => setSecDbId(e.target.value)}
                  placeholder="(default)"
                  className="w-full rounded-lg border border-zinc-300 bg-[#F4F5F0] px-3 py-2 font-mono text-xs dark:border-white/15 dark:bg-[#14171A] dark:text-white"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-1">
              <button
                type="submit"
                disabled={dbBusy}
                className="rounded-xl bg-[#9CE800] px-4 py-2.5 text-xs font-black text-[#1B2023] hover:brightness-105 disabled:opacity-50 cursor-pointer"
              >
                {dbBusy ? 'Saving...' : 'Save & Connect Database #2'}
              </button>
              {dualDbStatus.configured && !dualDbStatus.isHardcodedDefault && (
                <button
                  type="button"
                  disabled={dbBusy}
                  onClick={() => void handleDisconnectSecondaryDb()}
                  className="rounded-xl bg-[#252A2D] px-4 py-2.5 text-xs font-black text-white hover:brightness-110 disabled:opacity-50 cursor-pointer"
                >
                  Reset to Built-In Backup
                </button>
              )}
            </div>
          </form>

          {/* Copyable Secondary Firestore Rules */}
          <div className="rounded-xl border border-zinc-200 bg-white p-4 space-y-2.5 dark:border-white/10 dark:bg-[#1E2326]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-xs font-black uppercase text-zinc-900 dark:text-white">
                  Account #2 Firestore Security Rules (Required Once)
                </h3>
                <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                  Paste &amp; publish these rules in Firebase Console &rarr; Firestore &rarr; Rules on your second account so Google accounts sync identically across both databases.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard?.writeText(SECONDARY_FIRESTORE_RULES_TEMPLATE).catch(() => undefined);
                  setCopiedRules(true);
                  window.setTimeout(() => setCopiedRules(false), 2000);
                }}
                className="inline-flex items-center gap-1 rounded-lg bg-[#9CE800] px-3 py-1.5 text-[11px] font-black text-[#1B2023] cursor-pointer shrink-0"
              >
                {copiedRules ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                <span>{copiedRules ? 'Copied Rules!' : 'Copy Rules'}</span>
              </button>
            </div>
            <pre className="max-h-56 overflow-auto rounded-lg bg-[#14171A] p-3 font-mono text-[10px] text-zinc-300 leading-relaxed">
              {SECONDARY_FIRESTORE_RULES_TEMPLATE}
            </pre>
          </div>
        </div>
      )}

      {/* =====================================================================
       * ADMIN BOTTOM NAVIGATION BAR: USERS | RESULTS | PAYS | GIFTS | API | DB
       * ===================================================================== */}
      <nav
        aria-label="Admin bottom navigation"
        className="lg:hidden fixed bottom-0 inset-x-0 z-40 grid grid-cols-6 h-14 bg-[#252A2D] dark:bg-[#14171A] text-white border-t border-black/30 dark:border-white/10"
      >
        {(
          [
            { id: 'users' as const, label: 'Users', Icon: Users, badge: usersList.length },
            { id: 'results' as const, label: 'Results', Icon: Trophy, badge: 0 },
            { id: 'pays' as const, label: 'Pays', Icon: Banknote, badge: pendingWithdrawalsCount },
            { id: 'gifts' as const, label: 'Gifts', Icon: Gift, badge: 0 },
            { id: 'predictor' as const, label: 'API', Icon: KeyRound, badge: apiKeys.length },
            { id: 'database' as const, label: 'DB 2', Icon: Database, badge: activeDbMode === 'secondary' ? 2 : 0 },
          ] as const
        ).map(({ id, label, Icon, badge }) => {
          const active = tab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => {
                setTab(id);
                if (id !== 'results') setSelectedMatchId(null);
              }}
              className={`relative flex flex-col items-center justify-center gap-0.5 text-[10px] font-semibold cursor-pointer ${
                active ? 'text-[#9CE800]' : 'text-slate-300 hover:text-white'
              }`}
            >
              <div className="relative">
                <Icon className="h-4 w-4" />
                {badge > 0 && (
                  <span className="absolute -right-2.5 -top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#9CE800] px-1 font-mono text-[9px] font-black text-[#1B2023]">
                    {badge}
                  </span>
                )}
              </div>
              <span>{label}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}
