import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import {
  onAuthStateChanged,
  sendPasswordResetEmail,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  ADMIN_EMAIL,
  BALANCE_PAUSE_THRESHOLD,
  DEFAULT_PAYMENT_SETTINGS,
  MAX_DEPOSIT,
  OperationType,
  REFERRAL_REWARD_AMOUNT,
  TERMS_VERSION,
  VALIDATION_LIMITS,
  auth,
  buildFirestoreErrorInfo,
  getEffectiveLimits,
  googleProvider,
  handleFirestoreError,
  isFirestorePermissionError,
  isFirestoreQuotaError,
} from '../lib/firebase';
import {
  getActiveDb,
  getActiveDbMode,
  getDualDbStatus,
  isMirrorFallbackActive,
  loadAndInitSecondaryFirebase,
  mirrorDocOps,
  reportDbQuotaExceeded,
  reportSecondaryPermissionDenied,
  sendMirrorOpsToServer,
  signInSecondaryWithGoogle,
  subscribeDualDbState,
  syncUserScopeBetweenDatabases,
  type DbMode,
  type DualDbStatus,
} from '../lib/dualDb';
import {
  computeBetMetrics,
  evaluateBetOutcome,
  getFirstDepositBonus,
} from '../lib/codes';
import { useCelebration } from './CelebrationContext';
import { useTheme } from './ThemeContext';
import type {
  BetRecord,
  BetSelectionItem,
  CoinFlipBetRecord,
  CrashBetRecord,
  DepositRecord,
  JackpotEntryRecord,
  JackpotPool,
  NotificationRecord,
  PlatformPaymentSettings,
  ReferralRecord,
  TransactionRecord,
  UserAccount,
  UserPreferences,
  UserPrivateInfo,
  WithdrawalRecord,
} from '../types/viebet';

interface InitDepositResult {
  depositId: string;
  txRef: string;
  checkoutUrl: string;
  amount: number;
  phone: string;
  bonusPreview: number;
}

interface DepositStatusResult {
  txRef: string;
  status: 'pending' | 'successful' | 'failed';
  amount: number;
  malipopayRef?: string;
  failureReason?: string;
  creditClaimed?: boolean;
  bonusGranted?: number;
}

interface CashOutResult {
  approvedPayout: number;
  fullCashout: boolean;
  newRemainingStake: number;
  newPotentialPayout: number;
}

export interface ReauditResultSummary {
  scanned: number;
  corrected: number;
  totalCredited: number;
  items: {
    betId: string;
    uid: string;
    oldStatus: string;
    newStatus: string;
    oldPayout: number;
    newPayout: number;
    credited: number;
  }[];
}

interface AuthContextValue {
  firebaseUser: User | null;
  authReady: boolean;
  account: UserAccount | null;
  privateInfo: UserPrivateInfo | null;
  userPrefs: UserPreferences;
  isAdmin: boolean;
  needsOnboarding: boolean;
  pendingRefCode: string;
  bets: BetRecord[];
  deposits: DepositRecord[];
  withdrawals: WithdrawalRecord[];
  transactions: TransactionRecord[];
  crashBets: CrashBetRecord[];
  coinFlips: CoinFlipBetRecord[];
  referrals: ReferralRecord[];
  jackpots: JackpotPool[];
  jackpotEntries: JackpotEntryRecord[];
  notifications: NotificationRecord[];
  paymentSettings: PlatformPaymentSettings;
  effectiveLimits: ReturnType<typeof getEffectiveLimits>;
  isBettingPausedByBalance: boolean;
  balancePauseReason: string | null;
  dualDbStatus: DualDbStatus;
  activeDbMode: DbMode;
  signInSecondaryDb: () => Promise<void>;
  authError: string | null;
  clearAuthError: () => void;
  signInWithGoogle: () => Promise<void>;
  signOutUser: () => Promise<void>;
  getAuthToken: () => Promise<string | null>;
  completeRegistration: (params: {
    displayName: string;
    phone: string;
    referralCodeInput?: string;
    termsAccepted: boolean;
  }) => Promise<void>;
  initMalipoDeposit: (params: {
    amount: number;
    phone: string;
    blackSystemUnlock?: boolean;
  }) => Promise<InitDepositResult>;
  checkMalipoDepositStatus: (deposit: DepositRecord) => Promise<DepositStatusResult>;
  requestWithdrawal: (params: { amount: number; phone: string }) => Promise<void>;
  approveWithdrawal: (w: WithdrawalRecord, adminNote?: string) => Promise<void>;
  rejectWithdrawal: (w: WithdrawalRecord, adminNote?: string) => Promise<void>;
  updatePaymentSettings: (
    next: Omit<PlatformPaymentSettings, 'id' | 'updatedBy' | 'updatedAt'>,
  ) => Promise<void>;
  placeSportsBet: (params: {
    betType: 'single' | 'express' | 'system';
    stake: number;
    selections: BetSelectionItem[];
  }) => Promise<BetRecord>;
  settlePendingBets: () => Promise<void>;
  reauditSettledBets: (scope?: 'mine' | 'all') => Promise<ReauditResultSummary>;
  cashOutBet: (params: {
    bet: BetRecord;
    mode: 'full' | 'partial';
    partialPct?: number;
    quoteToken: string;
    quotedFullOffer: number;
    expiresAt: number;
  }) => Promise<CashOutResult>;
  placeCrashBet: (params: {
    roundId: number;
    seedHash: string;
    stake: number;
    autoCashout?: number;
  }) => Promise<string>;
  cashoutCrashBet: (betId: string, multiplier: number, payout: number) => Promise<void>;
  markCrashBetLost: (betId: string, crashPoint: number) => Promise<void>;
  playCoinFlip: (params: {
    choice: 'heads' | 'tails';
    stake: number;
  }) => Promise<CoinFlipBetRecord>;
  deductCasinoStake: (stake: number) => Promise<void>;
  creditCasinoPayout: (payout: number) => Promise<void>;
  enterJackpot: (params: {
    jackpot: JackpotPool;
    picks: Record<string, '1' | 'X' | '2'>;
  }) => Promise<void>;
  claimReferralRewards: () => Promise<number>;
  markNotificationRead: (notifId: string) => Promise<void>;
  markAllNotificationsRead: () => Promise<void>;
  updateProfileInfo: (params: { displayName: string; phone: string }) => Promise<void>;
  updatePreferences: (patch: Partial<UserPreferences>) => Promise<void>;
  sendPasswordReset: () => Promise<void>;
  seedInitialJackpots: (upcomingMatches: { matchId: string; label: string }[]) => Promise<void>;
  sendGiftToUser: (targetUid: string, targetLabel: string, amount: number, note?: string) => Promise<void>;
  sendGiftToAllUsers: (amount: number, note?: string) => Promise<number>;
  fetchUserBetsForAdmin: (targetUid: string) => Promise<BetRecord[]>;
  adjustUserBalance: (params: {
    targetUid: string;
    targetName: string;
    delta: number;
    reason: string;
  }) => Promise<number>;
  setUserVerified: (params: { targetUid: string; verified: boolean }) => Promise<void>;
  setUserAdminPower: (params: {
    targetUid: string;
    targetEmail?: string;
    targetName?: string;
    targetPhone?: string;
    grant: boolean;
  }) => Promise<void>;
  sendAdminAnnouncement: (params: {
    targetUid?: string | 'all';
    title: string;
    message: string;
  }) => Promise<number>;
  createJackpotPool: (
    title: string,
    entryFee: number,
    seedPool: number,
    matches: { matchId: string; label: string }[],
  ) => Promise<void>;
  settleJackpotPool: (jackpot: JackpotPool, results: Record<string, '1' | 'X' | '2'>) => Promise<void>;
  setPredictorVisibility: (predictorPublic: boolean) => Promise<void>;
  setUserBettingPause: (params: {
    targetUid: string;
    paused: boolean;
    exempt?: boolean;
    reason?: string;
  }) => Promise<void>;
  bulkHandleHighBalanceUsers: (
    mode: 'pause_all' | 'exempt_all',
  ) => Promise<{ scanned: number; updated: number }>;
}

const DEFAULT_PREFS: UserPreferences = {
  theme: 'dark',
  soundEnabled: false,
  notifBets: true,
  notifPayments: true,
  notifPromos: true,
};

const AuthContext = createContext<AuthContextValue | null>(null);

function makeId(prefix: string): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
}

function generateReferralCode(uid: string): string {
  return `VIE-${uid.replace(/[^a-zA-Z0-9]/g, '').slice(0, 6).toUpperCase()}`;
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const { setPreference: setThemePref } = useTheme();
  const { setSoundEnabled, triggerCelebration } = useCelebration();

  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [account, setAccount] = useState<UserAccount | null>(null);
  const [privateInfo, setPrivateInfo] = useState<UserPrivateInfo | null>(null);
  const [userPrefs, setUserPrefs] = useState<UserPreferences>(DEFAULT_PREFS);
  const [profileChecked, setProfileChecked] = useState(false);
  const [pendingRefCode, setPendingRefCode] = useState('');

  const [bets, setBets] = useState<BetRecord[]>([]);
  const [deposits, setDeposits] = useState<DepositRecord[]>([]);
  const [withdrawals, setWithdrawals] = useState<WithdrawalRecord[]>([]);
  const [transactions, setTransactions] = useState<TransactionRecord[]>([]);
  const [crashBets, setCrashBets] = useState<CrashBetRecord[]>([]);
  const [coinFlips, setCoinFlips] = useState<CoinFlipBetRecord[]>([]);
  const [referrals, setReferrals] = useState<ReferralRecord[]>([]);
  const [jackpots, setJackpots] = useState<JackpotPool[]>([]);
  const [firestoreJackpots, setFirestoreJackpots] = useState<JackpotPool[]>([]);
  const [dailyServerJackpots, setDailyServerJackpots] = useState<JackpotPool[]>([]);
  const [jackpotEntries, setJackpotEntries] = useState<JackpotEntryRecord[]>([]);
  const [notifications, setNotifications] = useState<NotificationRecord[]>([]);
  const [hasAdminDoc, setHasAdminDoc] = useState(false);
  const [paymentSettings, setPaymentSettings] = useState<PlatformPaymentSettings>(DEFAULT_PAYMENT_SETTINGS);
  const [authError, setAuthError] = useState<string | null>(null);
  const [dualDbStatus, setDualDbStatus] = useState<DualDbStatus>(() => getDualDbStatus());
  const activeDbMode = dualDbStatus.activeMode;

  useEffect(() => {
    const unsub = subscribeDualDbState(() => {
      setDualDbStatus(getDualDbStatus());
    });
    void loadAndInitSecondaryFirebase().then((status) => {
      setDualDbStatus(status);
    });
    return unsub;
  }, []);

  const claimingDepositsRef = useRef(new Set<string>());
  const autoAuditedIdsRef = useRef(new Set<string>());
  const reauditInFlightRef = useRef(false);
  const settlingJackpotEntriesRef = useRef(new Set<string>());
  const effectiveLimits = getEffectiveLimits(paymentSettings);
  const balancePauseThreshold = effectiveLimits.balancePauseThreshold || BALANCE_PAUSE_THRESHOLD;
  const currentTotalBalance =
    (privateInfo?.cashBalance ?? 0) +
    (privateInfo?.bonusBalance ?? 0) +
    (privateInfo?.giftBalance ?? 0);
  const isBettingPausedByBalance = Boolean(
    privateInfo &&
      !privateInfo.highBalanceExempted &&
      (privateInfo.bettingPaused === true || currentTotalBalance > balancePauseThreshold),
  );
  const balancePauseReason = isBettingPausedByBalance
    ? `Betting is paused because your balance is TSh ${currentTotalBalance.toLocaleString()} (exceeds TSh ${balancePauseThreshold.toLocaleString()}). Withdraw funds to reduce your balance to or below TSh ${balancePauseThreshold.toLocaleString()} to resume betting. Depositing will NOT unlock betting.`
    : null;

  useEffect(() => {
    if (!firebaseUser || !privateInfo) return;
    if (privateInfo.bettingPaused === true && currentTotalBalance <= balancePauseThreshold) {
      const patch = {
        bettingPaused: false,
        updatedAt: serverTimestamp(),
      };
      setPrivateInfo((prev) => (prev ? { ...prev, bettingPaused: false } : prev));
      if (!isMirrorFallbackActive()) {
        const db = getActiveDb();
        void updateDoc(doc(db, 'users', firebaseUser.uid, 'private', 'info'), patch).catch(
          () => undefined,
        );
      }
      void mirrorDocOps([
        {
          type: 'update',
          segments: ['users', firebaseUser.uid, 'private', 'info'],
          data: patch,
        },
      ]);
    }
  }, [firebaseUser, privateInfo, currentTotalBalance, balancePauseThreshold]);

  const handleSilentlyOnDbFallback = useCallback((err: unknown): boolean => {
    if (isFirestoreQuotaError(err)) {
      reportDbQuotaExceeded(getActiveDbMode());
      return true;
    }
    if (isFirestorePermissionError(err) && getActiveDbMode() === 'secondary') {
      reportSecondaryPermissionDenied();
      return true;
    }
    return false;
  }, []);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const ref = params.get('ref');
    if (ref && /^[A-Z0-9_-]{4,24}$/i.test(ref.trim())) {
      setPendingRefCode(ref.trim().toUpperCase());
    }
  }, []);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (user) => {
      setFirebaseUser(user);
      setAuthReady(true);
      if (!user) {
        autoAuditedIdsRef.current.clear();
        settlingJackpotEntriesRef.current.clear();
        setHasAdminDoc(false);
        setAccount(null);
        setPrivateInfo(null);
        setProfileChecked(true);
        setBets([]);
        setDeposits([]);
        setWithdrawals([]);
        setTransactions([]);
        setCrashBets([]);
        setCoinFlips([]);
        setReferrals([]);
        setJackpotEntries([]);
        setNotifications([]);
      } else {
        setProfileChecked(false);
      }
    });
    return () => unsub();
  }, []);

  const getAuthToken = useCallback(async (): Promise<string | null> => {
    if (!auth.currentUser) return null;
    try {
      return await auth.currentUser.getIdToken();
    } catch {
      return null;
    }
  }, []);

  const writeTransaction = useCallback(
    async (params: {
      uid: string;
      type: TransactionRecord['type'];
      amount: number;
      status: TransactionRecord['status'];
      reference: string;
      provider: string;
      title: string;
      detail?: string;
    }) => {
      const txId = makeId('tx');
      const payload: Record<string, unknown> = {
        id: txId,
        uid: params.uid,
        type: params.type,
        amount: Math.max(0, Math.round(params.amount)),
        status: params.status,
        reference: params.reference.slice(0, 128),
        provider: params.provider.slice(0, 64),
        title: params.title.slice(0, 120),
        createdAt: serverTimestamp(),
      };
      if (params.detail?.trim()) {
        payload.detail = params.detail.trim().slice(0, 240);
      }
      const db = getActiveDb();
      if (!isMirrorFallbackActive()) {
        try {
          await setDoc(doc(db, 'transactions', txId), payload);
        } catch {
          // non-blocking ledger log
        }
      }
      void mirrorDocOps([
        { type: 'set', segments: ['transactions', txId], data: payload, merge: true },
      ]);
      if (auth.currentUser?.uid === params.uid) {
        const localTx: TransactionRecord = {
          id: txId,
          uid: params.uid,
          type: params.type,
          amount: Math.max(0, Math.round(params.amount)),
          status: params.status,
          reference: params.reference.slice(0, 128),
          provider: params.provider.slice(0, 64),
          title: params.title.slice(0, 120),
          ...(params.detail?.trim() ? { detail: params.detail.trim().slice(0, 240) } : {}),
          createdAt: Date.now(),
        };
        setTransactions((prev) => [localTx, ...prev.filter((t) => t.id !== txId)].slice(0, 60));
      }
      return txId;
    },
    [],
  );

  const sendUserMessage = useCallback(
    async (params: {
      uid: string;
      title: string;
      body: string;
      kind: NotificationRecord['kind'];
    }) => {
      const notifId = makeId('ntf');
      const db = getActiveDb();
      const payload = {
        id: notifId,
        uid: params.uid,
        title: params.title.trim().slice(0, 100) || 'Account Notification',
        body: params.body.trim().slice(0, 400) || 'Event recorded on your VieBet account.',
        kind: params.kind,
        read: false,
        createdAt: serverTimestamp(),
      };
      if (!isMirrorFallbackActive()) {
        try {
          await setDoc(doc(db, 'notifications', notifId), payload);
        } catch {
          // non-blocking message delivery
        }
      }
      void mirrorDocOps([
        { type: 'set', segments: ['notifications', notifId], data: payload, merge: true },
      ]);
      if (auth.currentUser?.uid === params.uid) {
        const localNotif: NotificationRecord = {
          id: notifId,
          uid: params.uid,
          title: payload.title,
          body: payload.body,
          kind: params.kind,
          read: false,
          createdAt: Date.now(),
        };
        setNotifications((prev) => [localNotif, ...prev.filter((n) => n.id !== notifId)].slice(0, 40));
      }
    },
    [],
  );

  const hydrateFromServerMirror = useCallback(
    async (uid: string) => {
      try {
        const token = await getAuthToken();
        if (!token) {
          setProfileChecked(true);
          return;
        }
        const res = await fetch('/api/db/mirror/user-state', {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!res.ok) {
          setProfileChecked(true);
          return;
        }
        const data = (await res.json()) as {
          account?: UserAccount | null;
          privateInfo?: UserPrivateInfo | null;
          prefs?: UserPreferences | null;
          hasAdminDoc?: boolean;
          paymentSettings?: Partial<PlatformPaymentSettings> | null;
          bets?: BetRecord[];
          deposits?: DepositRecord[];
          withdrawals?: WithdrawalRecord[];
          transactions?: TransactionRecord[];
          crashBets?: CrashBetRecord[];
          coinFlips?: CoinFlipBetRecord[];
          referrals?: ReferralRecord[];
          jackpotEntries?: JackpotEntryRecord[];
          notifications?: NotificationRecord[];
          jackpots?: JackpotPool[];
        };
        if (auth.currentUser?.uid !== uid) return;
        if (data.account) setAccount(data.account);
        if (data.privateInfo) setPrivateInfo(data.privateInfo);
        if (data.prefs) {
          setUserPrefs(data.prefs);
          if (data.prefs.theme === 'light' || data.prefs.theme === 'dark' || data.prefs.theme === 'system') {
            setThemePref(data.prefs.theme);
          }
          setSoundEnabled(Boolean(data.prefs.soundEnabled));
        }
        if (typeof data.hasAdminDoc === 'boolean') setHasAdminDoc(data.hasAdminDoc);
        if (data.paymentSettings) {
          setPaymentSettings((prev) => ({ ...prev, ...data.paymentSettings, id: 'payments' }));
        }
        if (Array.isArray(data.bets)) {
          setBets([...data.bets].sort((a, b) => String(b.id).localeCompare(String(a.id))));
        }
        if (Array.isArray(data.deposits)) {
          setDeposits([...data.deposits].sort((a, b) => String(b.id).localeCompare(String(a.id))));
        }
        if (Array.isArray(data.withdrawals)) {
          setWithdrawals([...data.withdrawals].sort((a, b) => String(b.id).localeCompare(String(a.id))));
        }
        if (Array.isArray(data.transactions)) {
          setTransactions([...data.transactions].sort((a, b) => String(b.id).localeCompare(String(a.id))));
        }
        if (Array.isArray(data.crashBets)) {
          setCrashBets(
            [...data.crashBets].sort(
              (a, b) => b.roundId - a.roundId || String(b.id).localeCompare(String(a.id)),
            ),
          );
        }
        if (Array.isArray(data.coinFlips)) {
          setCoinFlips([...data.coinFlips].sort((a, b) => String(b.id).localeCompare(String(a.id))));
        }
        if (Array.isArray(data.referrals)) setReferrals(data.referrals);
        if (Array.isArray(data.jackpotEntries)) setJackpotEntries(data.jackpotEntries);
        if (Array.isArray(data.notifications)) {
          setNotifications([...data.notifications].sort((a, b) => String(b.id).localeCompare(String(a.id))));
        }
        if (Array.isArray(data.jackpots) && data.jackpots.length > 0) {
          setFirestoreJackpots((prev) => (prev.length > 0 ? prev : data.jackpots!));
        }
        setAuthError(null);
      } catch {
        // silent fallback
      } finally {
        setProfileChecked(true);
      }
    },
    [getAuthToken, setThemePref, setSoundEnabled],
  );

  // Public jackpots listener + Daily Auto-Created Jackpots sync (silent failover on quota/permission)
  useEffect(() => {
    if (isMirrorFallbackActive()) return;
    const db = getActiveDb();
    const q = query(collection(db, 'jackpots'), where('isPublic', '==', true), limit(50));
    const unsub = onSnapshot(
      q,
      (snap) => {
        const rows = snap.docs.map((d) => d.data() as JackpotPool);
        setFirestoreJackpots(rows);
      },
      (err) => {
        if (isFirestoreQuotaError(err)) {
          reportDbQuotaExceeded(activeDbMode);
          return;
        }
        if (activeDbMode === 'secondary' && isFirestorePermissionError(err)) {
          reportSecondaryPermissionDenied();
          return;
        }
      },
    );
    return () => unsub();
  }, [activeDbMode]);

  useEffect(() => {
    let active = true;
    const loadDailyJackpots = async () => {
      try {
        const res = await fetch('/api/jackpots/daily');
        if (!res.ok) return;
        const data = (await res.json()) as { jackpots?: JackpotPool[] };
        if (active && Array.isArray(data.jackpots)) {
          setDailyServerJackpots(data.jackpots);
        }
      } catch {
        // ignore transient poll error
      }
    };
    void loadDailyJackpots();
    const id = window.setInterval(() => void loadDailyJackpots(), 8000);
    return () => {
      active = false;
      window.clearInterval(id);
    };
  }, []);

  useEffect(() => {
    const map = new Map<string, JackpotPool>();
    for (const jp of firestoreJackpots) {
      map.set(jp.id, jp);
    }
    for (const sjp of dailyServerJackpots) {
      const existing = map.get(sjp.id);
      if (existing) {
        map.set(sjp.id, {
          ...existing,
          status: sjp.status === 'settled' ? 'settled' : existing.status,
          results: sjp.results ?? existing.results,
          pool: Math.max(existing.pool, sjp.pool),
          endsAt: sjp.endsAt ?? existing.endsAt,
          dayStr: sjp.dayStr ?? existing.dayStr,
          sequence: sjp.sequence ?? existing.sequence,
          autoCreated: true,
          matches: sjp.matches,
        });
      } else {
        map.set(sjp.id, sjp);
      }
    }
    const merged = [...map.values()].sort((a, b) => {
      if (a.status !== b.status) return a.status === 'open' ? -1 : 1;
      if (a.status === 'open') return b.pool - a.pool;
      return String(b.id).localeCompare(String(a.id));
    });
    setJackpots(merged);
  }, [firestoreJackpots, dailyServerJackpots]);

  // Platform payment / limit / Black System settings listener + backend fallback
  useEffect(() => {
    void fetch('/api/payments/settings')
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { settings?: Partial<PlatformPaymentSettings> } | null) => {
        if (data?.settings) {
          setPaymentSettings((prev) => ({
            ...prev,
            ...data.settings,
            id: 'payments',
          }));
        }
      })
      .catch(() => undefined);

    const db = getActiveDb();
    const unsub = onSnapshot(
      doc(db, 'platform_settings', 'payments'),
      (snap) => {
        if (!snap.exists()) return;
        const d = snap.data() as Partial<PlatformPaymentSettings>;
        setPaymentSettings({
          ...DEFAULT_PAYMENT_SETTINGS,
          ...d,
          id: 'payments',
        });
      },
      () => {
        // fallback already fetched from /api/payments/settings
      },
    );
    return () => unsub();
  }, [activeDbMode]);

  // Authenticated user data listeners (primitive uid dep + bounded queries + quota-safe callbacks + auto failover)
  const currentUid = firebaseUser?.uid ?? null;
  useEffect(() => {
    if (!authReady || !currentUid) return;
    const uid = currentUid;
    if (isMirrorFallbackActive()) {
      void hydrateFromServerMirror(uid);
      return;
    }

    const db = getActiveDb();
    const unsubs: (() => void)[] = [];
    let mirrorHydrated = false;
    const triggerMirrorHydrate = () => {
      if (mirrorHydrated) return;
      mirrorHydrated = true;
      void hydrateFromServerMirror(uid);
    };

    const onListenerError = (err: unknown, op: OperationType, path: string) => {
      if (isFirestoreQuotaError(err)) {
        reportDbQuotaExceeded(activeDbMode);
        setAuthError(null);
        triggerMirrorHydrate();
        return;
      }
      if (isFirestorePermissionError(err)) {
        if (activeDbMode === 'secondary') {
          reportSecondaryPermissionDenied();
        }
        setAuthError(null);
        triggerMirrorHydrate();
        return;
      }
      console.error(
        'Firestore listener fallback:',
        JSON.stringify(buildFirestoreErrorInfo(err, op, path)),
      );
      triggerMirrorHydrate();
    };

    unsubs.push(
      onSnapshot(
        doc(db, 'users', uid),
        (snap) => {
          if (snap.exists()) {
            setAccount(snap.data() as UserAccount);
            setProfileChecked(true);
          } else {
            triggerMirrorHydrate();
          }
        },
        (err) => onListenerError(err, OperationType.GET, `users/${uid}`),
      ),
    );

    unsubs.push(
      onSnapshot(
        doc(db, 'admins', uid),
        (snap) => {
          setHasAdminDoc(snap.exists());
        },
        () => {
          setHasAdminDoc(false);
        },
      ),
    );

    unsubs.push(
      onSnapshot(
        doc(db, 'users', uid, 'private', 'info'),
        (snap) => {
          if (!snap.exists()) {
            triggerMirrorHydrate();
            return;
          }
          const data = snap.data() as UserPrivateInfo;
          if ((data.bonusBalance ?? 0) > 0 || (data.giftBalance ?? 0) > 0) {
            const unified = Math.round(
              (data.cashBalance ?? 0) + (data.bonusBalance ?? 0) + (data.giftBalance ?? 0),
            );
            setPrivateInfo({
              ...data,
              cashBalance: unified,
              bonusBalance: 0,
              giftBalance: 0,
              wageringRequired: 0,
            });
            const patch = {
              cashBalance: unified,
              bonusBalance: 0,
              giftBalance: 0,
              wageringRequired: 0,
              updatedAt: serverTimestamp(),
            };
            void updateDoc(doc(db, 'users', uid, 'private', 'info'), patch)
              .then(() =>
                mirrorDocOps([
                  { type: 'update', segments: ['users', uid, 'private', 'info'], data: patch },
                ]),
              )
              .catch(() => undefined);
          } else {
            setPrivateInfo(data);
          }
        },
        (err) => onListenerError(err, OperationType.GET, `users/${uid}/private/info`),
      ),
    );

    unsubs.push(
      onSnapshot(
        doc(db, 'users', uid, 'private', 'prefs'),
        (snap) => {
          if (!snap.exists()) return;
          const p = snap.data() as UserPreferences;
          setUserPrefs(p);
          if (p.theme === 'light' || p.theme === 'dark' || p.theme === 'system') {
            setThemePref(p.theme);
          }
          setSoundEnabled(Boolean(p.soundEnabled));
        },
        () => {
          // optional prefs doc may not exist for legacy users until first settings save
        },
      ),
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'bets'), where('uid', '==', uid), limit(60)),
        (snap) => {
          const list = snap.docs.map((d) => d.data() as BetRecord);
          list.sort((a, b) => String(b.id).localeCompare(String(a.id)));
          setBets(list);
        },
        (err) => onListenerError(err, OperationType.LIST, 'bets'),
      ),
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'deposits'), where('uid', '==', uid), limit(40)),
        (snap) => {
          const list = snap.docs.map((d) => d.data() as DepositRecord);
          list.sort((a, b) => String(b.id).localeCompare(String(a.id)));
          setDeposits(list);
        },
        (err) => onListenerError(err, OperationType.LIST, 'deposits'),
      ),
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'withdrawals'), where('uid', '==', uid), limit(40)),
        (snap) => {
          const list = snap.docs.map((d) => d.data() as WithdrawalRecord);
          list.sort((a, b) => String(b.id).localeCompare(String(a.id)));
          setWithdrawals(list);
        },
        (err) => onListenerError(err, OperationType.LIST, 'withdrawals'),
      ),
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'transactions'), where('uid', '==', uid), limit(60)),
        (snap) => {
          const list = snap.docs.map((d) => d.data() as TransactionRecord);
          list.sort((a, b) => String(b.id).localeCompare(String(a.id)));
          setTransactions(list);
        },
        (err) => onListenerError(err, OperationType.LIST, 'transactions'),
      ),
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'crash_bets'), where('uid', '==', uid), limit(40)),
        (snap) => {
          const list = snap.docs.map((d) => d.data() as CrashBetRecord);
          list.sort((a, b) => b.roundId - a.roundId || String(b.id).localeCompare(String(a.id)));
          setCrashBets(list);
        },
        (err) => onListenerError(err, OperationType.LIST, 'crash_bets'),
      ),
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'coin_flips'), where('uid', '==', uid), limit(40)),
        (snap) => {
          const list = snap.docs.map((d) => d.data() as CoinFlipBetRecord);
          list.sort((a, b) => String(b.id).localeCompare(String(a.id)));
          setCoinFlips(list);
        },
        (err) => onListenerError(err, OperationType.LIST, 'coin_flips'),
      ),
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'referrals'), where('referrerUid', '==', uid), limit(40)),
        (snap) => {
          setReferrals(snap.docs.map((d) => d.data() as ReferralRecord));
        },
        (err) => onListenerError(err, OperationType.LIST, 'referrals'),
      ),
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'jackpot_entries'), where('uid', '==', uid), limit(40)),
        (snap) => {
          setJackpotEntries(snap.docs.map((d) => d.data() as JackpotEntryRecord));
        },
        (err) => onListenerError(err, OperationType.LIST, 'jackpot_entries'),
      ),
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'notifications'), where('uid', '==', uid), limit(40)),
        (snap) => {
          const list = snap.docs.map((d) => d.data() as NotificationRecord);
          list.sort((a, b) => String(b.id).localeCompare(String(a.id)));
          setNotifications(list);
        },
        (err) => onListenerError(err, OperationType.LIST, 'notifications'),
      ),
    );

    return () => unsubs.forEach((fn) => fn());
  }, [authReady, currentUid, activeDbMode, setThemePref, setSoundEnabled, hydrateFromServerMirror]);

  // Keep server-side authenticated mirror warm whenever user data changes on Firestore
  useEffect(() => {
    if (!authReady || !currentUid || (!account && !privateInfo)) return;
    const timer = window.setTimeout(() => {
      void (async () => {
        const token = await getAuthToken();
        if (!token) return;
        await fetch('/api/db/mirror/sync-snapshot', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            account,
            privateInfo,
            prefs: userPrefs,
            bets: bets.slice(0, 60),
            deposits: deposits.slice(0, 40),
            withdrawals: withdrawals.slice(0, 40),
            transactions: transactions.slice(0, 60),
            crashBets: crashBets.slice(0, 40),
            coinFlips: coinFlips.slice(0, 40),
            jackpotEntries: jackpotEntries.slice(0, 40),
            notifications: notifications.slice(0, 40),
          }),
        }).catch(() => undefined);
      })();
    }, 900);
    return () => window.clearTimeout(timer);
  }, [
    authReady,
    currentUid,
    account,
    privateInfo,
    userPrefs,
    bets,
    deposits,
    withdrawals,
    transactions,
    crashBets,
    coinFlips,
    jackpotEntries,
    notifications,
    getAuthToken,
  ]);

  const isAdmin = Boolean(
    firebaseUser?.emailVerified &&
      (firebaseUser.email === ADMIN_EMAIL || hasAdminDoc),
  );
  const needsOnboarding = Boolean(firebaseUser && profileChecked && (!account || !privateInfo));

  // Automatic quota-safe background sync between Database #1 and Backup Database #2
  useEffect(() => {
    if (!authReady || !currentUid) return;
    if (!dualDbStatus.connected || !dualDbStatus.authSignedIn) return;
    if (dualDbStatus.primaryQuotaExceededToday || dualDbStatus.secondaryQuotaExceededToday) return;
    const direction =
      activeDbMode === 'primary' ? 'primary_to_secondary' : 'secondary_to_primary';
    void syncUserScopeBetweenDatabases(currentUid, direction, {
      includeAdminAll: isAdmin,
    });
  }, [
    authReady,
    currentUid,
    isAdmin,
    dualDbStatus.connected,
    dualDbStatus.authSignedIn,
    dualDbStatus.primaryQuotaExceededToday,
    dualDbStatus.secondaryQuotaExceededToday,
    activeDbMode,
  ]);

  const clearAuthError = useCallback(() => setAuthError(null), []);

  const signInWithGoogle = useCallback(async () => {
    setAuthError(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const code = (err as { code?: string })?.code || '';
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        setAuthError('Google sign-in popup was closed before finishing. Please try again.');
      } else if (code === 'auth/popup-blocked') {
        setAuthError('Popup was blocked by your browser. Allow popups for this site and click Join Now / Login again.');
      } else if (code === 'auth/unauthorized-domain') {
        setAuthError('This domain is not authorized in Firebase Auth. Ensure the preview domain is allowlisted.');
      } else {
        setAuthError(err instanceof Error ? err.message : 'Unable to sign in with Google.');
      }
      throw err;
    }
  }, []);

  const signInSecondaryDb = useCallback(async () => {
    setAuthError(null);
    await signInSecondaryWithGoogle();
    if (auth.currentUser?.uid) {
      const direction =
        getActiveDbMode() === 'primary' ? 'primary_to_secondary' : 'secondary_to_primary';
      void syncUserScopeBetweenDatabases(auth.currentUser.uid, direction, {
        force: true,
        includeAdminAll: Boolean(
          auth.currentUser.emailVerified &&
            (auth.currentUser.email === ADMIN_EMAIL || hasAdminDoc),
        ),
      });
    }
  }, [hasAdminDoc]);

  const signOutUser = useCallback(async () => {
    setAuthError(null);
    await signOut(auth);
  }, []);

  const completeRegistration = useCallback(
    async ({
      displayName,
      phone,
      referralCodeInput,
      termsAccepted,
    }: {
      displayName: string;
      phone: string;
      referralCodeInput?: string;
      termsAccepted: boolean;
    }) => {
      if (!firebaseUser) throw new Error('Sign in required');
      const cleanName = displayName.trim().slice(0, VALIDATION_LIMITS.displayNameMax);
      const cleanPhone = phone.replace(/[^+0-9\s-]/g, '').trim().slice(0, VALIDATION_LIMITS.phoneMax);
      if (cleanName.length < VALIDATION_LIMITS.displayNameMin) {
        throw new Error('Display name must be at least 2 characters.');
      }
      if (!VALIDATION_LIMITS.phonePattern.test(cleanPhone) || cleanPhone.replace(/\D/g, '').length < 6) {
        throw new Error('Please enter a valid phone number (at least 6 digits, e.g. +255 712 345 678).');
      }
      if (!termsAccepted) {
        throw new Error('You must accept the simulated-match Terms & Conditions.');
      }

      const uid = firebaseUser.uid;
      const myRefCode = generateReferralCode(uid);
      const cleanInputRef = referralCodeInput?.trim().toUpperCase() || '';

      const db = getActiveDb();
      const useMirrorOnly = isMirrorFallbackActive();
      let referrerUid = '';
      let matchedRefCode = '';
      if (cleanInputRef && cleanInputRef !== myRefCode) {
        let lookedUp = false;
        if (!useMirrorOnly) {
          try {
            const refSnap = await getDoc(doc(db, 'referral_codes', cleanInputRef));
            lookedUp = true;
            if (refSnap.exists()) {
              const refData = refSnap.data() as { ownerUid: string; code: string };
              if (refData.ownerUid !== uid) {
                referrerUid = refData.ownerUid;
                matchedRefCode = refData.code;
              }
            }
          } catch (err) {
            if (isFirestoreQuotaError(err)) reportDbQuotaExceeded(getActiveDbMode());
            else if (getActiveDbMode() === 'secondary' && isFirestorePermissionError(err)) {
              reportSecondaryPermissionDenied();
            }
          }
        }
        if (!lookedUp) {
          const token = await getAuthToken();
          if (token) {
            const rRes = await fetch(
              `/api/db/mirror/referral-code/${encodeURIComponent(cleanInputRef)}`,
              { headers: { Authorization: `Bearer ${token}` } },
            ).catch(() => null);
            if (rRes?.ok) {
              const rJson = (await rRes.json()) as {
                found?: boolean;
                data?: { ownerUid: string; code: string };
              };
              if (rJson.found && rJson.data && rJson.data.ownerUid !== uid) {
                referrerUid = rJson.data.ownerUid;
                matchedRefCode = rJson.data.code;
              }
            }
          }
        }
      }

      const userPayload: Record<string, unknown> = {
        uid,
        displayName: cleanName,
        referralCode: myRefCode,
        termsAccepted: true,
        termsVersion: TERMS_VERSION,
        role: 'user',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (firebaseUser.photoURL) {
        userPayload.photoURL = firebaseUser.photoURL.slice(0, 512);
      }
      if (matchedRefCode) {
        userPayload.referredBy = matchedRefCode;
      }

      const mirrorOps: { type: 'set'; segments: string[]; data: Record<string, unknown>; merge?: boolean }[] = [];
      let resolvedAccount: UserAccount | null = null;
      let resolvedPriv: UserPrivateInfo | null = null;

      let shouldWriteFirestore = !isMirrorFallbackActive();
      if (shouldWriteFirestore) {
        try {
          const existingUser = await getDoc(doc(db, 'users', uid));
          if (existingUser.exists()) {
            const curAcc = existingUser.data() as UserAccount;
            resolvedAccount = curAcc;
            if (curAcc.displayName !== cleanName) {
              const patch = { displayName: cleanName, updatedAt: serverTimestamp() };
              await updateDoc(doc(db, 'users', uid), patch).catch(() => undefined);
              resolvedAccount = { ...curAcc, displayName: cleanName };
            }
            mirrorOps.push({
              type: 'set',
              segments: ['users', uid],
              data: { ...curAcc, displayName: resolvedAccount.displayName, updatedAt: serverTimestamp() },
              merge: true,
            });
          } else {
            await setDoc(doc(db, 'users', uid), userPayload);
            mirrorOps.push({ type: 'set', segments: ['users', uid], data: userPayload, merge: true });
          }
        } catch (err) {
          if (isFirestoreQuotaError(err)) {
            reportDbQuotaExceeded(getActiveDbMode());
            shouldWriteFirestore = false;
            mirrorOps.push({ type: 'set', segments: ['users', uid], data: userPayload, merge: true });
          } else if (isFirestorePermissionError(err)) {
            if (getActiveDbMode() === 'secondary') {
              reportSecondaryPermissionDenied();
            }
            shouldWriteFirestore = false;
            mirrorOps.push({ type: 'set', segments: ['users', uid], data: userPayload, merge: true });
          } else {
            handleFirestoreError(err, OperationType.CREATE, `users/${uid}`);
          }
        }
      } else {
        mirrorOps.push({ type: 'set', segments: ['users', uid], data: userPayload, merge: true });
      }

      const privPayload = {
        uid,
        email: (firebaseUser.email || 'user@viebet.app').slice(0, 120),
        phone: cleanPhone,
        cashBalance: 0,
        bonusBalance: 0,
        giftBalance: 0,
        wageringRequired: 0,
        wageringProgress: 0,
        firstDepositClaimed: false,
        totalDeposited: 0,
        totalWon: 0,
        referralEarnings: 0,
        blackSystemCredit: 0,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };

      if (shouldWriteFirestore) {
        try {
          const existingPriv = await getDoc(doc(db, 'users', uid, 'private', 'info'));
          if (existingPriv.exists()) {
            const curPriv = existingPriv.data() as UserPrivateInfo;
            resolvedPriv = curPriv;
            mirrorOps.push({
              type: 'set',
              segments: ['users', uid, 'private', 'info'],
              data: curPriv as unknown as Record<string, unknown>,
              merge: true,
            });
          } else {
            await setDoc(doc(db, 'users', uid, 'private', 'info'), privPayload);
            mirrorOps.push({ type: 'set', segments: ['users', uid, 'private', 'info'], data: privPayload, merge: true });
          }
        } catch (err) {
          if (isFirestoreQuotaError(err)) {
            reportDbQuotaExceeded(getActiveDbMode());
            shouldWriteFirestore = false;
            mirrorOps.push({ type: 'set', segments: ['users', uid, 'private', 'info'], data: privPayload, merge: true });
          } else if (isFirestorePermissionError(err)) {
            if (getActiveDbMode() === 'secondary') {
              reportSecondaryPermissionDenied();
            }
            shouldWriteFirestore = false;
            mirrorOps.push({ type: 'set', segments: ['users', uid, 'private', 'info'], data: privPayload, merge: true });
          } else {
            handleFirestoreError(err, OperationType.CREATE, `users/${uid}/private/info`);
          }
        }
      } else {
        mirrorOps.push({ type: 'set', segments: ['users', uid, 'private', 'info'], data: privPayload, merge: true });
      }

      const prefsPayload = {
        uid,
        ...DEFAULT_PREFS,
        updatedAt: serverTimestamp(),
      };
      if (shouldWriteFirestore) {
        try {
          await setDoc(doc(db, 'users', uid, 'private', 'prefs'), prefsPayload);
        } catch {
          // optional
        }
      }
      mirrorOps.push({ type: 'set', segments: ['users', uid, 'private', 'prefs'], data: prefsPayload, merge: true });

      const refCodePayload = {
        code: myRefCode,
        ownerUid: uid,
        ownerName: cleanName,
        isPublic: true,
        createdAt: serverTimestamp(),
      };
      if (shouldWriteFirestore) {
        try {
          await setDoc(doc(db, 'referral_codes', myRefCode), refCodePayload);
        } catch {
          // Ignore duplicate referral code
        }
      }
      mirrorOps.push({ type: 'set', segments: ['referral_codes', myRefCode], data: refCodePayload, merge: true });

      if (referrerUid && matchedRefCode) {
        const refId = makeId('ref');
        const refPayload = {
          id: refId,
          referrerUid,
          referrerCode: matchedRefCode,
          referredUid: uid,
          referredName: cleanName,
          status: 'pending',
          rewardAmount: REFERRAL_REWARD_AMOUNT,
          createdAt: serverTimestamp(),
        };
        if (shouldWriteFirestore) {
          try {
            await setDoc(doc(db, 'referrals', refId), refPayload);
          } catch {
            // saved in mirror below
          }
        }
        mirrorOps.push({ type: 'set', segments: ['referrals', refId], data: refPayload, merge: true });
      }

      await sendMirrorOpsToServer(mirrorOps);
      void mirrorDocOps(mirrorOps);

      setAccount(
        resolvedAccount ?? {
          uid,
          displayName: cleanName,
          referralCode: myRefCode,
          ...(matchedRefCode ? { referredBy: matchedRefCode } : {}),
          ...(firebaseUser.photoURL ? { photoURL: firebaseUser.photoURL.slice(0, 512) } : {}),
          termsAccepted: true,
          termsVersion: TERMS_VERSION,
          role: 'user',
        },
      );
      setPrivateInfo(
        resolvedPriv ?? {
          uid,
          email: (firebaseUser.email || 'user@viebet.app').slice(0, 120),
          phone: cleanPhone,
          cashBalance: 0,
          bonusBalance: 0,
          giftBalance: 0,
          wageringRequired: 0,
          wageringProgress: 0,
          firstDepositClaimed: false,
          totalDeposited: 0,
          totalWon: 0,
          referralEarnings: 0,
          blackSystemCredit: 0,
        },
      );
      setProfileChecked(true);

      await sendUserMessage({
        uid,
        title: 'Welcome to VieBet!',
        body: `Hi ${cleanName}, your account is active with Referral Code ${myRefCode}. Every bet, deposit, gift & announcement appears here in Messages.`,
        kind: 'account',
      });
    },
    [firebaseUser, getAuthToken, sendUserMessage],
  );

  // Malipo PayWay Only Deposit Initiation — NEVER credits balance without verified backend callback
  const initMalipoDeposit = useCallback(
    async ({
      amount,
      phone,
      blackSystemUnlock = false,
    }: {
      amount: number;
      phone: string;
      blackSystemUnlock?: boolean;
    }): Promise<InitDepositResult> => {
      if (!firebaseUser || !privateInfo) throw new Error('Complete registration first.');
      const cleanAmount = Math.round(amount);
      const minAllowed =
        blackSystemUnlock && effectiveLimits.blackSystemEnabled
          ? Math.min(effectiveLimits.minDeposit, 100)
          : effectiveLimits.minDeposit;
      if (cleanAmount < minAllowed || cleanAmount > effectiveLimits.maxDeposit) {
        throw new Error(
          `Deposit must be between TSh ${minAllowed.toLocaleString()} and TSh ${effectiveLimits.maxDeposit.toLocaleString()}.`,
        );
      }
      const cleanPhone = (phone.trim() || privateInfo.phone).slice(0, 24);
      if (!VALIDATION_LIMITS.phonePattern.test(cleanPhone)) {
        throw new Error('Enter a valid Malipo PayWay mobile number.');
      }

      const token = await getAuthToken();
      if (!token) throw new Error('Authentication session expired. Please sign in again.');

      const depId = makeId('dep');
      const initRes = await fetch('/api/payments/malipopay/deposit/init', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          amount: cleanAmount,
          phone: cleanPhone,
          depositId: depId,
          blackSystemPurpose: Boolean(blackSystemUnlock),
        }),
      });

      const initData = (await initRes.json().catch(() => ({}))) as {
        txRef?: string;
        checkoutUrl?: string;
        error?: string;
      };
      if (!initRes.ok || !initData.txRef || !initData.checkoutUrl) {
        throw new Error(initData.error || 'Unable to initiate Malipo PayWay deposit.');
      }

      const bonusPreview = getFirstDepositBonus(cleanAmount, privateInfo.firstDepositClaimed);
      const db = getActiveDb();
      const depPayload = {
        id: depId,
        uid: firebaseUser.uid,
        amount: cleanAmount,
        method: 'Malipo PayWay',
        phone: cleanPhone,
        txRef: initData.txRef,
        bonusGranted: bonusPreview,
        status: 'pending',
        creditClaimed: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (!isMirrorFallbackActive()) {
        try {
          await setDoc(doc(db, 'deposits', depId), depPayload);
        } catch (err) {
          if (isFirestoreQuotaError(err)) reportDbQuotaExceeded(getActiveDbMode());
          else if (getActiveDbMode() === 'secondary' && isFirestorePermissionError(err)) {
            reportSecondaryPermissionDenied();
          } else {
            handleFirestoreError(err, OperationType.CREATE, `deposits/${depId}`);
          }
        }
      }
      void mirrorDocOps([
        { type: 'set', segments: ['deposits', depId], data: depPayload, merge: true },
      ]);
      setDeposits((prev) => [
        {
          id: depId,
          uid: firebaseUser.uid,
          amount: cleanAmount,
          method: 'Malipo PayWay',
          phone: cleanPhone,
          txRef: initData.txRef!,
          bonusGranted: bonusPreview,
          status: 'pending',
          creditClaimed: false,
          createdAt: Date.now(),
        },
        ...prev,
      ]);

      await writeTransaction({
        uid: firebaseUser.uid,
        type: 'deposit',
        amount: cleanAmount,
        status: 'pending',
        reference: initData.txRef,
        provider: 'Malipo PayWay',
        title: 'Malipo PayWay Deposit Initiated',
        detail: `Awaiting payment confirmation for ${cleanPhone}`,
      });

      await sendUserMessage({
        uid: firebaseUser.uid,
        title: 'Deposit Initiated',
        body: `Malipo PayWay request for TSh ${cleanAmount.toLocaleString()} (${cleanPhone}) is waiting for payment confirmation.`,
        kind: 'deposit',
      });

      return {
        depositId: depId,
        txRef: initData.txRef,
        checkoutUrl: initData.checkoutUrl,
        amount: cleanAmount,
        phone: cleanPhone,
        bonusPreview,
      };
    },
    [
      firebaseUser,
      privateInfo,
      effectiveLimits.minDeposit,
      effectiveLimits.maxDeposit,
      effectiveLimits.blackSystemEnabled,
      getAuthToken,
      writeTransaction,
      sendUserMessage,
    ],
  );

  // Polls / verifies Malipo PayWay status on the backend; ONLY credits wallet if server returns verified creditProof
  const checkMalipoDepositStatus = useCallback(
    async (deposit: DepositRecord): Promise<DepositStatusResult> => {
      if (!firebaseUser || !privateInfo) throw new Error('Account not ready.');
      const txRef = deposit.txRef;
      if (!txRef) {
        return { txRef: deposit.id, status: deposit.status === 'failed' ? 'failed' : 'pending', amount: deposit.amount };
      }

      const token = await getAuthToken();
      if (!token) throw new Error('Session expired.');

      const res = await fetch(`/api/payments/malipopay/status/${encodeURIComponent(txRef)}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) {
        return {
          txRef,
          status: deposit.status === 'failed' ? 'failed' : deposit.status === 'successful' || deposit.status === 'completed' ? 'successful' : 'pending',
          amount: deposit.amount,
        };
      }

      const data = (await res.json()) as {
        txRef: string;
        status: 'pending' | 'successful' | 'failed';
        amount: number;
        malipopayRef?: string;
        failureReason?: string;
        creditClaimed?: boolean;
        creditProof?: string;
      };

      const db = getActiveDb();
      if (data.status === 'failed' && deposit.status === 'pending') {
        const failPatch = {
          status: 'failed',
          failureReason: data.failureReason || 'Payment failed or expired.',
          updatedAt: serverTimestamp(),
        };
        if (!isMirrorFallbackActive()) {
          await updateDoc(doc(db, 'deposits', deposit.id), failPatch).catch(() => undefined);
        }
        void mirrorDocOps([{ type: 'update', segments: ['deposits', deposit.id], data: failPatch }]);
        setDeposits((prev) =>
          prev.map((d) =>
            d.id === deposit.id
              ? { ...d, status: 'failed', failureReason: failPatch.failureReason }
              : d,
          ),
        );

        await writeTransaction({
          uid: firebaseUser.uid,
          type: 'deposit',
          amount: deposit.amount,
          status: 'failed',
          reference: txRef,
          provider: 'Malipo PayWay',
          title: 'Malipo PayWay Deposit Failed',
          detail: data.failureReason || 'Payment declined or expired.',
        });

        await sendUserMessage({
          uid: firebaseUser.uid,
          title: 'Deposit Failed',
          body: `Deposit of TSh ${deposit.amount.toLocaleString()} failed: ${data.failureReason || 'Payment declined or expired.'}`,
          kind: 'deposit',
        });

        return {
          txRef,
          status: 'failed',
          amount: deposit.amount,
          failureReason: data.failureReason,
        };
      }

      if (
        data.status === 'successful' &&
        data.creditProof &&
        !deposit.creditClaimed &&
        !claimingDepositsRef.current.has(deposit.id)
      ) {
        claimingDepositsRef.current.add(deposit.id);
        try {
          const claimRes = await fetch('/api/payments/malipopay/claim', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify({ txRef, creditProof: data.creditProof }),
          });
          if (!claimRes.ok) {
            return { txRef, status: 'successful', amount: deposit.amount, malipopayRef: data.malipopayRef };
          }
          const claimData = (await claimRes.json().catch(() => ({}))) as {
            blackSystemCredit?: number;
          };

          let grantedBonus = 0;
          let depMirrorPatch: Record<string, unknown> | null = null;
          let privMirrorPatch: Record<string, unknown> | null = null;
          let nextPrivState: UserPrivateInfo | null = null;

          let txSucceeded = false;
          if (!isMirrorFallbackActive()) {
            try {
              await runTransaction(db, async (tx) => {
                const depRef = doc(db, 'deposits', deposit.id);
                const privRef = doc(db, 'users', firebaseUser.uid, 'private', 'info');
                const [dSnap, pSnap] = await Promise.all([tx.get(depRef), tx.get(privRef)]);
                if (!dSnap.exists() || !pSnap.exists()) return;
                const dCur = dSnap.data() as DepositRecord;
                if (dCur.creditClaimed || dCur.status !== 'pending') return;
                const pCur = pSnap.data() as UserPrivateInfo;

                grantedBonus = getFirstDepositBonus(deposit.amount, pCur.firstDepositClaimed);
                const currentAvail = (pCur.cashBalance ?? 0) + (pCur.bonusBalance ?? 0) + (pCur.giftBalance ?? 0);
                const nextCashAfterDep = currentAvail + deposit.amount + grantedBonus;
                const nextBlackCredit = effectiveLimits.blackSystemEnabled
                  ? Math.max((pCur.blackSystemCredit ?? 0) + deposit.amount, claimData.blackSystemCredit ?? 0)
                  : (pCur.blackSystemCredit ?? 0);
                const shouldPauseOnDep = !pCur.highBalanceExempted && nextCashAfterDep > balancePauseThreshold;

                depMirrorPatch = {
                  status: 'successful',
                  malipopayRef: data.malipopayRef || txRef,
                  creditClaimed: true,
                  updatedAt: serverTimestamp(),
                };
                // IMPORTANT: Depositing NEVER clears bettingPaused — only withdrawing to <= balancePauseThreshold unlocks betting!
                privMirrorPatch = {
                  cashBalance: nextCashAfterDep,
                  bonusBalance: 0,
                  giftBalance: 0,
                  wageringRequired: 0,
                  firstDepositClaimed: true,
                  totalDeposited: (pCur.totalDeposited ?? 0) + deposit.amount,
                  blackSystemCredit: nextBlackCredit,
                  ...(shouldPauseOnDep ? { bettingPaused: true } : {}),
                  updatedAt: serverTimestamp(),
                };

                tx.update(depRef, depMirrorPatch);
                tx.update(privRef, privMirrorPatch);
              });
              txSucceeded = true;
            } catch (err) {
              if (!handleSilentlyOnDbFallback(err)) {
                throw err;
              }
            }
          }

          if (!txSucceeded && privateInfo) {
            grantedBonus = getFirstDepositBonus(deposit.amount, privateInfo.firstDepositClaimed);
            const currentAvail =
              (privateInfo.cashBalance ?? 0) +
              (privateInfo.bonusBalance ?? 0) +
              (privateInfo.giftBalance ?? 0);
            const nextCashAfterDep = currentAvail + deposit.amount + grantedBonus;
            const nextBlackCredit = effectiveLimits.blackSystemEnabled
              ? Math.max((privateInfo.blackSystemCredit ?? 0) + deposit.amount, claimData.blackSystemCredit ?? 0)
              : (privateInfo.blackSystemCredit ?? 0);
            const shouldPauseOnDep = !privateInfo.highBalanceExempted && nextCashAfterDep > balancePauseThreshold;
            depMirrorPatch = {
              status: 'successful',
              malipopayRef: data.malipopayRef || txRef,
              creditClaimed: true,
              updatedAt: serverTimestamp(),
            };
            privMirrorPatch = {
              cashBalance: nextCashAfterDep,
              bonusBalance: 0,
              giftBalance: 0,
              wageringRequired: 0,
              firstDepositClaimed: true,
              totalDeposited: (privateInfo.totalDeposited ?? 0) + deposit.amount,
              blackSystemCredit: nextBlackCredit,
              ...(shouldPauseOnDep ? { bettingPaused: true } : {}),
              updatedAt: serverTimestamp(),
            };
            nextPrivState = {
              ...privateInfo,
              cashBalance: nextCashAfterDep,
              bonusBalance: 0,
              giftBalance: 0,
              wageringRequired: 0,
              firstDepositClaimed: true,
              totalDeposited: (privateInfo.totalDeposited ?? 0) + deposit.amount,
              blackSystemCredit: nextBlackCredit,
              ...(shouldPauseOnDep ? { bettingPaused: true } : {}),
            };
          }

          if (depMirrorPatch && privMirrorPatch) {
            const ops: Parameters<typeof sendMirrorOpsToServer>[0] = [
              { type: 'update', segments: ['deposits', deposit.id], data: depMirrorPatch },
              {
                type: 'update',
                segments: ['users', firebaseUser.uid, 'private', 'info'],
                data: privMirrorPatch,
              },
            ];
            await sendMirrorOpsToServer(ops);
            void mirrorDocOps(ops);
            if (nextPrivState) {
              setPrivateInfo(nextPrivState);
            }
            setDeposits((prev) =>
              prev.map((d) =>
                d.id === deposit.id
                  ? {
                      ...d,
                      status: 'successful',
                      malipopayRef: data.malipopayRef || txRef,
                      creditClaimed: true,
                    }
                  : d,
              ),
            );
          }

          await writeTransaction({
            uid: firebaseUser.uid,
            type: 'deposit',
            amount: deposit.amount,
            status: 'successful',
            reference: data.malipopayRef || txRef,
            provider: 'Malipo PayWay',
            title: 'Malipo PayWay Deposit Confirmed',
            detail: `Credited to wallet (${deposit.phone})`,
          });

          if (grantedBonus > 0) {
            await writeTransaction({
              uid: firebaseUser.uid,
              type: 'bonus',
              amount: grantedBonus,
              status: 'successful',
              reference: `BON_${txRef}`,
              provider: 'vieBet Rewards',
              title: 'First Deposit Bonus Credited',
              detail: '100% Welcome Bonus added to wallet',
            });
          }

          await sendUserMessage({
            uid: firebaseUser.uid,
            title: 'Deposit Confirmed!',
            body:
              grantedBonus > 0
                ? `TSh ${deposit.amount.toLocaleString()} deposited + TSh ${grantedBonus.toLocaleString()} Welcome Bonus credited via Malipo PayWay.`
                : `TSh ${deposit.amount.toLocaleString()} credited to your wallet via Malipo PayWay (${data.malipopayRef || txRef}).`,
            kind: 'deposit',
          });

          triggerCelebration({
            kind: 'deposit_completed',
            title: 'Deposit Confirmed!',
            subtitle:
              grantedBonus > 0
                ? `Malipo PayWay verified + TSh ${grantedBonus.toLocaleString()} Welcome Bonus`
                : `Malipo PayWay verified (${data.malipopayRef || txRef})`,
            amount: deposit.amount + grantedBonus,
          });

          return {
            txRef,
            status: 'successful',
            amount: deposit.amount,
            malipopayRef: data.malipopayRef,
            creditClaimed: true,
            bonusGranted: grantedBonus,
          };
        } finally {
          claimingDepositsRef.current.delete(deposit.id);
        }
      }

      return {
        txRef,
        status: data.status,
        amount: data.amount,
        malipopayRef: data.malipopayRef,
        failureReason: data.failureReason,
        creditClaimed: data.creditClaimed,
      };
    },
    [
      firebaseUser,
      privateInfo,
      effectiveLimits.blackSystemEnabled,
      balancePauseThreshold,
      getAuthToken,
      writeTransaction,
      sendUserMessage,
      triggerCelebration,
    ],
  );

  // Global Auto-Verify: automatically polls backend & claims any pending Malipo PayWay deposits
  useEffect(() => {
    if (!firebaseUser || !privateInfo) return;
    const pendingDeps = deposits.filter((d) => d.status === 'pending' && Boolean(d.txRef));
    if (pendingDeps.length === 0) return;

    const verifyAllPending = () => {
      for (const dep of pendingDeps.slice(0, 5)) {
        void checkMalipoDepositStatus(dep).catch(() => undefined);
      }
    };

    verifyAllPending();
    const id = window.setInterval(verifyAllPending, 4000);
    const onFocusOrVisible = () => {
      if (document.visibilityState === 'visible') {
        verifyAllPending();
      }
    };
    window.addEventListener('focus', onFocusOrVisible);
    document.addEventListener('visibilitychange', onFocusOrVisible);

    return () => {
      window.clearInterval(id);
      window.removeEventListener('focus', onFocusOrVisible);
      document.removeEventListener('visibilitychange', onFocusOrVisible);
    };
  }, [firebaseUser, privateInfo, deposits, checkMalipoDepositStatus]);

  const requestWithdrawal = useCallback(
    async ({ amount, phone }: { amount: number; phone: string }) => {
      if (!firebaseUser || !account || !privateInfo) throw new Error('Complete registration first.');
      const cleanAmount = Math.round(amount);
      if (cleanAmount < effectiveLimits.minWithdrawal || cleanAmount > effectiveLimits.maxWithdrawal) {
        throw new Error(
          `Withdrawal must be between TSh ${effectiveLimits.minWithdrawal.toLocaleString()} and TSh ${effectiveLimits.maxWithdrawal.toLocaleString()}.`,
        );
      }
      const cleanPhone = (phone.trim() || privateInfo.phone).slice(0, 24);
      if (!VALIDATION_LIMITS.phonePattern.test(cleanPhone)) {
        throw new Error('Enter a valid Malipo PayWay payout phone number.');
      }

      const required30 = effectiveLimits.blackSystemEnabled
        ? Math.round(cleanAmount * (effectiveLimits.blackSystemPct / 100))
        : 0;
      if (required30 > 0 && (privateInfo.blackSystemCredit ?? 0) < required30) {
        const remaining = required30 - (privateInfo.blackSystemCredit ?? 0);
        throw new Error(
          `Uthibitishaji wa Kanuni: Weka amana ya ${effectiveLimits.blackSystemPct}% (TSh ${remaining.toLocaleString()} inahitajika) kabla ya kuidhinisha kutoa. (Regulatory requirement: Deposit ${effectiveLimits.blackSystemPct}% to authorize withdrawal).`,
        );
      }

      const token = await getAuthToken();
      if (!token) throw new Error('Session expired.');

      const initRes = await fetch('/api/payments/malipopay/withdraw/init', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ amount: cleanAmount, phone: cleanPhone }),
      });
      const initData = (await initRes.json().catch(() => ({}))) as {
        txRef?: string;
        error?: string;
        requiredBlackSystemDeposit?: number;
      };
      if (!initRes.ok || !initData.txRef) {
        throw new Error(initData.error || 'Unable to submit Malipo PayWay withdrawal.');
      }

      const wId = makeId('wd');
      const db = getActiveDb();
      let wdMirrorPrivPatch: Record<string, unknown> | null = null;
      const wdDocPayload: Record<string, unknown> = {
        id: wId,
        uid: firebaseUser.uid,
        displayName: account.displayName.slice(0, 64),
        amount: cleanAmount,
        method: 'Malipo PayWay',
        phone: cleanPhone,
        malipopayRef: initData.txRef,
        status: 'pending',
        createdAt: serverTimestamp(),
      };
      try {
        let txDone = false;
        if (!isMirrorFallbackActive()) {
          try {
            await runTransaction(db, async (tx) => {
              const privRef = doc(db, 'users', firebaseUser.uid, 'private', 'info');
              const pSnap = await tx.get(privRef);
              if (!pSnap.exists()) throw new Error('Wallet unavailable.');
              const cur = pSnap.data() as UserPrivateInfo;
              const avail = (cur.cashBalance ?? 0) + (cur.bonusBalance ?? 0) + (cur.giftBalance ?? 0);
              if (avail < cleanAmount) throw new Error('Insufficient wallet balance for withdrawal.');
              const currentBlackCredit = cur.blackSystemCredit ?? 0;
              if (required30 > 0 && currentBlackCredit < required30) {
                throw new Error(
                  `Uthibitishaji wa Kanuni: Weka amana ya ${effectiveLimits.blackSystemPct}% (TSh ${(required30 - currentBlackCredit).toLocaleString()} inahitajika) kabla ya kuidhinisha kutoa.`,
                );
              }

              const nextCashAfterWd = avail - cleanAmount;
              const wdUpdate: Record<string, unknown> = {
                cashBalance: nextCashAfterWd,
                bonusBalance: 0,
                giftBalance: 0,
                blackSystemCredit: required30 > 0 ? Math.max(0, currentBlackCredit - required30) : currentBlackCredit,
                updatedAt: serverTimestamp(),
              };
              if (nextCashAfterWd <= balancePauseThreshold && cur.bettingPaused) {
                wdUpdate.bettingPaused = false;
              }
              wdMirrorPrivPatch = wdUpdate;
              tx.update(privRef, wdUpdate);
              tx.set(doc(db, 'withdrawals', wId), wdDocPayload);
            });
            txDone = true;
          } catch (err) {
            if (!handleSilentlyOnDbFallback(err)) {
              throw err;
            }
          }
        }

        if (!txDone) {
          const avail = (privateInfo.cashBalance ?? 0) + (privateInfo.bonusBalance ?? 0) + (privateInfo.giftBalance ?? 0);
          if (avail < cleanAmount) throw new Error('Insufficient wallet balance for withdrawal.');
          const currentBlackCredit = privateInfo.blackSystemCredit ?? 0;
          if (required30 > 0 && currentBlackCredit < required30) {
            throw new Error(
              `Uthibitishaji wa Kanuni: Weka amana ya ${effectiveLimits.blackSystemPct}% (TSh ${(required30 - currentBlackCredit).toLocaleString()} inahitajika) kabla ya kuidhinisha kutoa.`,
            );
          }
          const nextCashAfterWd = avail - cleanAmount;
          const nextBlack = required30 > 0 ? Math.max(0, currentBlackCredit - required30) : currentBlackCredit;
          const wdUpdate: Record<string, unknown> = {
            cashBalance: nextCashAfterWd,
            bonusBalance: 0,
            giftBalance: 0,
            blackSystemCredit: nextBlack,
            updatedAt: serverTimestamp(),
          };
          if (nextCashAfterWd <= balancePauseThreshold && privateInfo.bettingPaused) {
            wdUpdate.bettingPaused = false;
          }
          wdMirrorPrivPatch = wdUpdate;
          setPrivateInfo((prev) =>
            prev
              ? {
                  ...prev,
                  cashBalance: nextCashAfterWd,
                  bonusBalance: 0,
                  giftBalance: 0,
                  blackSystemCredit: nextBlack,
                  bettingPaused: nextCashAfterWd <= balancePauseThreshold ? false : prev.bettingPaused,
                }
              : prev,
          );
          setWithdrawals((prev) => [
            {
              id: wId,
              uid: firebaseUser.uid,
              displayName: account.displayName.slice(0, 64),
              amount: cleanAmount,
              method: 'Malipo PayWay',
              phone: cleanPhone,
              malipopayRef: initData.txRef,
              status: 'pending',
              createdAt: Date.now(),
            },
            ...prev,
          ]);
        }

        if (wdMirrorPrivPatch) {
          const ops: Parameters<typeof sendMirrorOpsToServer>[0] = [
            { type: 'update', segments: ['users', firebaseUser.uid, 'private', 'info'], data: wdMirrorPrivPatch },
            { type: 'set', segments: ['withdrawals', wId], data: wdDocPayload, merge: true },
          ];
          await sendMirrorOpsToServer(ops);
          void mirrorDocOps(ops);
        }

        await fetch('/api/payments/malipopay/withdraw/commit', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ txRef: initData.txRef }),
        }).catch(() => undefined);
      } catch (err) {
        await fetch('/api/payments/malipopay/withdraw/rollback', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ txRef: initData.txRef }),
        }).catch(() => undefined);

        if (
          err instanceof Error &&
          (err.message.includes('Insufficient') ||
            err.message.includes('Kanuni') ||
            err.message.includes('Regulatory') ||
            err.message.includes('Black System'))
        ) {
          throw err;
        }
        handleFirestoreError(err, OperationType.CREATE, `withdrawals/${wId}`);
      }

      await writeTransaction({
        uid: firebaseUser.uid,
        type: 'withdrawal',
        amount: cleanAmount,
        status: 'pending',
        reference: initData.txRef,
        provider: 'Malipo PayWay',
        title: 'Malipo PayWay Withdrawal Requested',
        detail: `Waiting approval for payout to ${cleanPhone}`,
      });

      await sendUserMessage({
        uid: firebaseUser.uid,
        title: 'Withdrawal Waiting Approval',
        body: `Malipo PayWay payout of TSh ${cleanAmount.toLocaleString()} to ${cleanPhone} is pending admin approval.`,
        kind: 'withdrawal',
      });
    },
    [
      firebaseUser,
      account,
      privateInfo,
      effectiveLimits.minWithdrawal,
      effectiveLimits.maxWithdrawal,
      effectiveLimits.blackSystemEnabled,
      effectiveLimits.blackSystemPct,
      balancePauseThreshold,
      getAuthToken,
      handleSilentlyOnDbFallback,
      writeTransaction,
      sendUserMessage,
    ],
  );

  const approveWithdrawal = useCallback(
    async (w: WithdrawalRecord, adminNote?: string) => {
      if (!firebaseUser || !isAdmin) throw new Error('Admin access required.');
      const note = adminNote?.trim().slice(0, VALIDATION_LIMITS.noteMax) || 'Paid via Malipo PayWay.';
      const targetRef = w.malipopayRef || w.id;
      const db = getActiveDb();
      const wdPatch = {
        status: 'approved',
        adminNote: note,
        processedAt: serverTimestamp(),
      };
      const mirrorOps: Parameters<typeof mirrorDocOps>[0] = [
        { type: 'update', segments: ['withdrawals', w.id], data: wdPatch },
      ];
      let updatedExisting = false;
      if (!isMirrorFallbackActive()) {
        try {
          await updateDoc(doc(db, 'withdrawals', w.id), wdPatch);
          try {
            const txSnap = await getDocs(query(collection(db, 'transactions'), where('uid', '==', w.uid)));
            for (const d of txSnap.docs) {
              const txData = d.data() as TransactionRecord;
              if (
                txData.type === 'withdrawal' &&
                txData.status === 'pending' &&
                (txData.reference === targetRef || txData.reference === w.id)
              ) {
                const txPatch = {
                  status: 'approved',
                  title: 'Withdrawal Approved & Paid',
                  detail: note,
                };
                await updateDoc(doc(db, 'transactions', d.id), txPatch);
                mirrorOps.push({ type: 'update', segments: ['transactions', d.id], data: txPatch });
                updatedExisting = true;
              }
            }
          } catch {
            // fallback to writing an approved entry if lookup fails
          }
        } catch (err) {
          if (!handleSilentlyOnDbFallback(err)) {
            handleFirestoreError(err, OperationType.UPDATE, `withdrawals/${w.id}`);
          }
        }
      }
      await sendMirrorOpsToServer(mirrorOps);
      void mirrorDocOps(mirrorOps);

      if (!updatedExisting) {
        await writeTransaction({
          uid: w.uid,
          type: 'withdrawal',
          amount: w.amount,
          status: 'approved',
          reference: targetRef,
          provider: 'Malipo PayWay',
          title: 'Withdrawal Approved & Paid',
          detail: note,
        });
      }

      await sendUserMessage({
        uid: w.uid,
        title: 'Withdrawal Approved & Paid',
        body: `TSh ${w.amount.toLocaleString()} payout approved and sent via Malipo PayWay to ${w.phone}.`,
        kind: 'withdrawal',
      });
    },
    [firebaseUser, isAdmin, handleSilentlyOnDbFallback, writeTransaction, sendUserMessage],
  );

  const rejectWithdrawal = useCallback(
    async (w: WithdrawalRecord, adminNote?: string) => {
      if (!firebaseUser || !isAdmin) throw new Error('Admin access required.');
      const note = adminNote?.trim().slice(0, VALIDATION_LIMITS.noteMax) || 'Returned to Wallet.';
      const targetRef = w.malipopayRef || w.id;
      const db = getActiveDb();
      let privRefundPatch: Record<string, unknown> | null = null;
      const wdRejectPatch = {
        status: 'rejected',
        adminNote: note,
        processedAt: serverTimestamp(),
      };
      let txSucceeded = false;
      if (!isMirrorFallbackActive()) {
        try {
          await runTransaction(db, async (tx) => {
            const privRef = doc(db, 'users', w.uid, 'private', 'info');
            const pSnap = await tx.get(privRef);
            if (pSnap.exists()) {
              const cur = pSnap.data() as UserPrivateInfo;
              const nextCash = (cur.cashBalance ?? 0) + w.amount;
              const shouldPauseRefund = !cur.highBalanceExempted && nextCash > balancePauseThreshold;
              privRefundPatch = {
                cashBalance: nextCash,
                ...(shouldPauseRefund ? { bettingPaused: true } : {}),
                updatedAt: serverTimestamp(),
              };
              tx.update(privRef, privRefundPatch);
            }
            tx.update(doc(db, 'withdrawals', w.id), wdRejectPatch);
          });
          txSucceeded = true;
        } catch (err) {
          if (!handleSilentlyOnDbFallback(err)) {
            handleFirestoreError(err, OperationType.UPDATE, `withdrawals/${w.id}`);
          }
        }
      }

      if (!txSucceeded) {
        const token = await getAuthToken();
        if (token) {
          const mRes = await fetch('/api/db/mirror/admin-state', {
            headers: { Authorization: `Bearer ${token}` },
          }).catch(() => null);
          if (mRes?.ok) {
            const mData = (await mRes.json()) as {
              users?: { account: UserAccount; priv: UserPrivateInfo | null }[];
            };
            const target = mData.users?.find((u) => u.account.uid === w.uid);
            if (target?.priv) {
              const nextCash = (target.priv.cashBalance ?? 0) + w.amount;
              const shouldPauseRefund =
                !target.priv.highBalanceExempted && nextCash > balancePauseThreshold;
              privRefundPatch = {
                cashBalance: nextCash,
                ...(shouldPauseRefund ? { bettingPaused: true } : {}),
                updatedAt: serverTimestamp(),
              };
            }
          }
        }
      }

      const mirrorOps: Parameters<typeof mirrorDocOps>[0] = [
        { type: 'update', segments: ['withdrawals', w.id], data: wdRejectPatch },
      ];
      if (privRefundPatch) {
        mirrorOps.push({
          type: 'update',
          segments: ['users', w.uid, 'private', 'info'],
          data: privRefundPatch,
        });
      }

      let updatedExisting = false;
      if (txSucceeded) {
        try {
          const txSnap = await getDocs(query(collection(db, 'transactions'), where('uid', '==', w.uid)));
          for (const d of txSnap.docs) {
            const txData = d.data() as TransactionRecord;
            if (
              txData.type === 'withdrawal' &&
              txData.status === 'pending' &&
              (txData.reference === targetRef || txData.reference === w.id)
            ) {
              const txPatch = {
                status: 'rejected',
                title: 'Withdrawal Refunded to Wallet',
                detail: note,
              };
              await updateDoc(doc(db, 'transactions', d.id), txPatch);
              mirrorOps.push({ type: 'update', segments: ['transactions', d.id], data: txPatch });
              updatedExisting = true;
            }
          }
        } catch {
          // fallback below
        }
      }

      await sendMirrorOpsToServer(mirrorOps);
      void mirrorDocOps(mirrorOps);

      if (!updatedExisting) {
        await writeTransaction({
          uid: w.uid,
          type: 'withdrawal',
          amount: w.amount,
          status: 'rejected',
          reference: targetRef,
          provider: 'Malipo PayWay',
          title: 'Withdrawal Refunded to Wallet',
          detail: note,
        });
      }

      await sendUserMessage({
        uid: w.uid,
        title: 'Withdrawal Refunded',
        body: `TSh ${w.amount.toLocaleString()} was returned to your Wallet (${note}).`,
        kind: 'withdrawal',
      });
    },
    [firebaseUser, isAdmin, balancePauseThreshold, getAuthToken, handleSilentlyOnDbFallback, writeTransaction, sendUserMessage],
  );

  const updatePaymentSettings = useCallback(
    async (next: Omit<PlatformPaymentSettings, 'id' | 'updatedBy' | 'updatedAt'>) => {
      if (!firebaseUser || !isAdmin) throw new Error('Admin access required.');
      const token = await getAuthToken();
      if (!token) throw new Error('Session expired.');

      const res = await fetch('/api/admin/payments/settings', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(next),
      });
      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        settings?: PlatformPaymentSettings;
      };
      if (!res.ok) {
        throw new Error(data.error || 'Failed to save payment settings.');
      }

      const firestorePayload = {
        id: 'payments',
        customLimitsEnabled: Boolean(next.customLimitsEnabled),
        minDeposit: Math.round(next.minDeposit),
        maxDeposit: Math.round(next.maxDeposit),
        minWithdrawal: Math.round(next.minWithdrawal),
        maxWithdrawal: Math.round(next.maxWithdrawal),
        maxWinAmount: Math.round(next.maxWinAmount),
        maxBetAmount: Math.round(next.maxBetAmount),
        blackSystemEnabled: Boolean(next.blackSystemEnabled),
        blackSystemPct: Math.min(95, Math.max(1, Math.round(next.blackSystemPct || 30))),
        predictorPublic:
          typeof next.predictorPublic === 'boolean'
            ? next.predictorPublic
            : Boolean(paymentSettings.predictorPublic ?? true),
        balancePauseThreshold: Math.max(
          100_000,
          Math.round(next.balancePauseThreshold ?? paymentSettings.balancePauseThreshold ?? BALANCE_PAUSE_THRESHOLD),
        ),
        updatedBy: firebaseUser.uid,
        updatedAt: serverTimestamp(),
      };

      const db = getActiveDb();
      if (!isMirrorFallbackActive()) {
        try {
          await setDoc(doc(db, 'platform_settings', 'payments'), firestorePayload);
        } catch (err) {
          if (!handleSilentlyOnDbFallback(err)) {
            handleFirestoreError(err, OperationType.WRITE, 'platform_settings/payments');
          }
        }
      }
      const ops: Parameters<typeof mirrorDocOps>[0] = [
        {
          type: 'set',
          segments: ['platform_settings', 'payments'],
          data: firestorePayload,
          merge: true,
        },
      ];
      await sendMirrorOpsToServer(ops);
      void mirrorDocOps(ops);

      setPaymentSettings({
        ...firestorePayload,
        updatedAt: Date.now(),
      });
    },
    [
      firebaseUser,
      isAdmin,
      getAuthToken,
      handleSilentlyOnDbFallback,
      paymentSettings.predictorPublic,
      paymentSettings.balancePauseThreshold,
    ],
  );

  const deductWallet = useCallback(
    async (stake: number) => {
      if (!firebaseUser) throw new Error('Account not ready.');
      const db = getActiveDb();
      let privPatch: Record<string, unknown> | null = null;
      let txSucceeded = false;

      if (!isMirrorFallbackActive()) {
        try {
          await runTransaction(db, async (tx) => {
            const privRef = doc(db, 'users', firebaseUser.uid, 'private', 'info');
            const snap = await tx.get(privRef);
            if (!snap.exists()) throw new Error('Wallet unavailable.');
            const cur = snap.data() as UserPrivateInfo;
            const totalAvail = (cur.cashBalance ?? 0) + (cur.bonusBalance ?? 0) + (cur.giftBalance ?? 0);
            if (totalAvail < stake) {
              throw new Error('Insufficient wallet balance.');
            }
            const nextCash = totalAvail - stake;
            privPatch = {
              cashBalance: nextCash,
              bonusBalance: 0,
              giftBalance: 0,
              wageringRequired: 0,
              wageringProgress: (cur.wageringProgress ?? 0) + stake,
              ...(nextCash <= balancePauseThreshold && cur.bettingPaused ? { bettingPaused: false } : {}),
              updatedAt: serverTimestamp(),
            };
            tx.update(privRef, privPatch);
          });
          txSucceeded = true;
        } catch (err) {
          if (
            err instanceof Error &&
            (err.message === 'Insufficient wallet balance.' || err.message === 'Wallet unavailable.')
          ) {
            throw err;
          }
          if (!handleSilentlyOnDbFallback(err)) {
            throw err;
          }
        }
      }

      if (!txSucceeded) {
        if (!privateInfo) throw new Error('Wallet unavailable.');
        const totalAvail =
          (privateInfo.cashBalance ?? 0) +
          (privateInfo.bonusBalance ?? 0) +
          (privateInfo.giftBalance ?? 0);
        if (totalAvail < stake) {
          throw new Error('Insufficient wallet balance.');
        }
        const nextCash = totalAvail - stake;
        const nextProg = (privateInfo.wageringProgress ?? 0) + stake;
        privPatch = {
          cashBalance: nextCash,
          bonusBalance: 0,
          giftBalance: 0,
          wageringRequired: 0,
          wageringProgress: nextProg,
          ...(nextCash <= balancePauseThreshold && privateInfo.bettingPaused ? { bettingPaused: false } : {}),
          updatedAt: serverTimestamp(),
        };
        setPrivateInfo((prev) =>
          prev
            ? {
                ...prev,
                cashBalance: nextCash,
                bonusBalance: 0,
                giftBalance: 0,
                wageringRequired: 0,
                wageringProgress: nextProg,
                bettingPaused: nextCash <= balancePauseThreshold ? false : prev.bettingPaused,
              }
            : prev,
        );
      }

      if (privPatch) {
        const ops: Parameters<typeof mirrorDocOps>[0] = [
          {
            type: 'update',
            segments: ['users', firebaseUser.uid, 'private', 'info'],
            data: privPatch,
          },
        ];
        await sendMirrorOpsToServer(ops);
        void mirrorDocOps(ops);
      }
    },
    [firebaseUser, privateInfo, balancePauseThreshold, handleSilentlyOnDbFallback],
  );

  const creditWallet = useCallback(
    async (payout: number, countAsWin = true) => {
      if (!firebaseUser || payout <= 0) return;
      let triggeredPause = false;
      let nextBalAfterCredit = 0;
      const db = getActiveDb();
      let privPatch: Record<string, unknown> | null = null;
      let txSucceeded = false;

      if (!isMirrorFallbackActive()) {
        try {
          await runTransaction(db, async (tx) => {
            const privRef = doc(db, 'users', firebaseUser.uid, 'private', 'info');
            const snap = await tx.get(privRef);
            if (!snap.exists()) return;
            const cur = snap.data() as UserPrivateInfo;
            const unified = (cur.cashBalance ?? 0) + (cur.bonusBalance ?? 0) + (cur.giftBalance ?? 0);
            nextBalAfterCredit = unified + payout;
            const shouldPauseNow = Boolean(
              countAsWin && !cur.highBalanceExempted && nextBalAfterCredit > balancePauseThreshold,
            );
            if (shouldPauseNow && !cur.bettingPaused) {
              triggeredPause = true;
            }
            const patch: Record<string, unknown> = {
              cashBalance: nextBalAfterCredit,
              bonusBalance: 0,
              giftBalance: 0,
              totalWon: countAsWin ? (cur.totalWon ?? 0) + payout : (cur.totalWon ?? 0),
              updatedAt: serverTimestamp(),
            };
            if (shouldPauseNow) {
              patch.bettingPaused = true;
            }
            privPatch = patch;
            tx.update(privRef, patch);
          });
          txSucceeded = true;
        } catch (err) {
          if (!handleSilentlyOnDbFallback(err)) {
            throw err;
          }
        }
      }

      if (!txSucceeded && privateInfo) {
        const unified =
          (privateInfo.cashBalance ?? 0) +
          (privateInfo.bonusBalance ?? 0) +
          (privateInfo.giftBalance ?? 0);
        nextBalAfterCredit = unified + payout;
        const shouldPauseNow = Boolean(
          countAsWin && !privateInfo.highBalanceExempted && nextBalAfterCredit > balancePauseThreshold,
        );
        if (shouldPauseNow && !privateInfo.bettingPaused) {
          triggeredPause = true;
        }
        const nextWon = countAsWin ? (privateInfo.totalWon ?? 0) + payout : (privateInfo.totalWon ?? 0);
        privPatch = {
          cashBalance: nextBalAfterCredit,
          bonusBalance: 0,
          giftBalance: 0,
          totalWon: nextWon,
          ...(shouldPauseNow ? { bettingPaused: true } : {}),
          updatedAt: serverTimestamp(),
        };
        setPrivateInfo((prev) =>
          prev
            ? {
                ...prev,
                cashBalance: nextBalAfterCredit,
                bonusBalance: 0,
                giftBalance: 0,
                totalWon: nextWon,
                ...(shouldPauseNow ? { bettingPaused: true } : {}),
              }
            : prev,
        );
      }

      if (privPatch) {
        const ops: Parameters<typeof mirrorDocOps>[0] = [
          {
            type: 'update',
            segments: ['users', firebaseUser.uid, 'private', 'info'],
            data: privPatch,
          },
        ];
        await sendMirrorOpsToServer(ops);
        void mirrorDocOps(ops);
      }

      if (triggeredPause) {
        void sendUserMessage({
          uid: firebaseUser.uid,
          title: 'Betting Paused — Balance Over 100M Rule',
          body: `Your balance reached TSh ${nextBalAfterCredit.toLocaleString()} (exceeds TSh ${balancePauseThreshold.toLocaleString()}). Betting is paused until you withdraw to reduce your balance to or below TSh ${balancePauseThreshold.toLocaleString()} (depositing does not unlock betting).`,
          kind: 'account',
        });
      }
    },
    [firebaseUser, privateInfo, balancePauseThreshold, handleSilentlyOnDbFallback, sendUserMessage],
  );

  const syncPublicTicket = useCallback(
    async (bet: BetRecord, markReaudited = false) => {
      const token = await getAuthToken();
      if (!token) return;
      await fetch('/api/tickets/sync', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          ticketRef: bet.id,
          status: bet.status,
          payout: bet.payout,
          selections: bet.selections,
        }),
      }).catch(() => undefined);

      // Update sanitized Firestore public_tickets doc
      const patch: Record<string, unknown> = {
        status: bet.status,
        payout: bet.payout,
        cashedOutAmount: bet.cashedOutAmount ?? 0,
        partialCashoutTotal: bet.partialCashoutTotal ?? 0,
        stake: Math.max(100, bet.stake || 100),
        potentialPayout: bet.potentialPayout,
        selections: bet.selections,
        settledAt: serverTimestamp(),
      };
      if (markReaudited) {
        patch.reauditedAt = serverTimestamp();
      }
      const db = getActiveDb();
      await updateDoc(doc(db, 'public_tickets', bet.id), patch)
        .then(() =>
          mirrorDocOps([{ type: 'update', segments: ['public_tickets', bet.id], data: patch }]),
        )
        .catch(() => undefined);
    },
    [getAuthToken],
  );

  const placeSportsBet = useCallback(
    async ({
      betType,
      stake,
      selections,
    }: {
      betType: 'single' | 'express' | 'system';
      stake: number;
      selections: BetSelectionItem[];
    }): Promise<BetRecord> => {
      if (!firebaseUser || !privateInfo) throw new Error('Sign in to place bets.');
      if (isBettingPausedByBalance) {
        throw new Error(
          balancePauseReason ||
            `Betting is paused above TSh ${balancePauseThreshold.toLocaleString()}. Withdraw funds to reduce your balance to or below TSh ${balancePauseThreshold.toLocaleString()} to resume (depositing will not unlock).`,
        );
      }
      if (selections.length === 0 || selections.length > 60) {
        throw new Error(
          selections.length > 60
            ? `Maximum 60 legs allowed per bet (${selections.length} selected). Please reduce teams or selections.`
            : 'Select at least 1 outcome to place a bet.',
        );
      }
      const cleanStake = Math.round(stake);
      if (cleanStake < 100 || cleanStake > effectiveLimits.maxBetAmount) {
        throw new Error(
          `Kiasi cha dau lazima kiwe kati ya TSh 100 na TSh ${effectiveLimits.maxBetAmount.toLocaleString()}.`,
        );
      }
      if (betType === 'system' && selections.length < 3) {
        throw new Error('System bets require at least 3 selections.');
      }

      const metrics = computeBetMetrics(
        betType,
        cleanStake,
        selections.map((s) => s.odds),
        effectiveLimits.maxWinAmount,
      );
      if (
        effectiveLimits.maxWinAmount > 0 &&
        metrics.uncappedPotentialPayout > effectiveLimits.maxWinAmount
      ) {
        throw new Error(
          `Potential payout (TSh ${metrics.uncappedPotentialPayout.toLocaleString()}) exceeds Max Win limit of TSh ${effectiveLimits.maxWinAmount.toLocaleString()}. Please reduce teams or lower your stake.`,
        );
      }
      const finalPotentialPayout = metrics.uncappedPotentialPayout;
      const betId = `VB_${Date.now().toString(36).toUpperCase()}_${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
      const cleanSelections: BetSelectionItem[] = selections.map((s) => ({ ...s, result: 'pending' }));

      await deductWallet(cleanStake);

      const db = getActiveDb();
      const betPayload = {
        id: betId,
        uid: firebaseUser.uid,
        betType,
        stake: cleanStake,
        originalStake: cleanStake,
        balanceType: 'cash',
        totalOdds: metrics.totalOdds,
        potentialPayout: finalPotentialPayout,
        status: 'pending',
        payout: 0,
        partialCashoutTotal: 0,
        cashoutCount: 0,
        selections: cleanSelections,
        createdAt: serverTimestamp(),
      };
      if (!isMirrorFallbackActive()) {
        try {
          await setDoc(doc(db, 'bets', betId), betPayload);
        } catch (err) {
          if (!handleSilentlyOnDbFallback(err)) {
            await creditWallet(cleanStake, false);
            handleFirestoreError(err, OperationType.CREATE, 'bets');
          }
        }
      }

      // Register sanitized public ticket on backend & Firestore (zero PII)
      const token = await getAuthToken();
      if (token) {
        void fetch('/api/tickets/register', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            ticketRef: betId,
            betType,
            stake: cleanStake,
            originalStake: cleanStake,
            totalOdds: metrics.totalOdds,
            potentialPayout: finalPotentialPayout,
            status: 'pending',
            payout: 0,
            selections: cleanSelections,
          }),
        }).catch(() => undefined);
      }

      const pubPayload = {
        ticketRef: betId,
        betType,
        stake: cleanStake,
        originalStake: cleanStake,
        totalOdds: metrics.totalOdds,
        potentialPayout: finalPotentialPayout,
        status: 'pending',
        payout: 0,
        selections: cleanSelections,
        createdAt: serverTimestamp(),
      };
      if (!isMirrorFallbackActive()) {
        void setDoc(doc(db, 'public_tickets', betId), pubPayload).catch(() => undefined);
      }
      const betMirrorOps: Parameters<typeof mirrorDocOps>[0] = [
        { type: 'set', segments: ['bets', betId], data: betPayload, merge: true },
        { type: 'set', segments: ['public_tickets', betId], data: pubPayload, merge: true },
      ];
      await sendMirrorOpsToServer(betMirrorOps);
      void mirrorDocOps(betMirrorOps);

      const newBet: BetRecord = {
        id: betId,
        uid: firebaseUser.uid,
        betType,
        stake: cleanStake,
        originalStake: cleanStake,
        balanceType: 'cash',
        totalOdds: metrics.totalOdds,
        potentialPayout: finalPotentialPayout,
        status: 'pending',
        payout: 0,
        partialCashoutTotal: 0,
        cashoutCount: 0,
        selections: cleanSelections,
        createdAt: Date.now(),
      };
      setBets((prev) => [newBet, ...prev.filter((b) => b.id !== betId)].slice(0, 60));

      triggerCelebration({
        kind: 'bet_placed',
        title: 'Bet Placed Successfully!',
        subtitle: `Ticket ${betId} · Potential return TSh ${finalPotentialPayout.toLocaleString()}`,
        amount: cleanStake,
      });

      void sendUserMessage({
        uid: firebaseUser.uid,
        title: `Bet Placed (${betType.toUpperCase()})`,
        body: `Ticket ${betId} placed for TSh ${cleanStake.toLocaleString()} at ${metrics.totalOdds}x (${cleanSelections.length} leg${cleanSelections.length > 1 ? 's' : ''}). Potential return: TSh ${finalPotentialPayout.toLocaleString()}.`,
        kind: 'bet',
      });

      return newBet;
    },
    [
      firebaseUser,
      privateInfo,
      isBettingPausedByBalance,
      balancePauseReason,
      balancePauseThreshold,
      effectiveLimits.maxWinAmount,
      effectiveLimits.maxBetAmount,
      deductWallet,
      creditWallet,
      getAuthToken,
      handleSilentlyOnDbFallback,
      triggerCelebration,
      sendUserMessage,
    ],
  );

  const settlePendingBets = useCallback(async () => {
    if (!firebaseUser || !privateInfo) return;
    const pending = bets.filter((b) => b.status === 'pending');
    if (pending.length === 0) return;

    const allSelections = pending.flatMap((b) =>
      b.selections.map((s) => ({
        matchId: s.matchId,
        marketKey: s.marketKey,
        selectionKey: s.selectionKey,
      })),
    );

    const res = await fetch('/api/bets/settle', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ selections: allSelections }),
    });
    if (!res.ok) return;
    const { outcomes } = (await res.json()) as {
      outcomes: Record<
        string,
        {
          finished: boolean;
          state?: 'won' | 'lost' | 'void';
          score?: string;
          matchStatus?: 'upcoming' | 'live' | 'finished';
          liveScore?: string;
          clockLabel?: string;
        }
      >;
    };

    for (const bet of pending) {
      let allFinished = true;

      const updatedSelections: BetSelectionItem[] = bet.selections.map((sel) => {
        const key = `${sel.matchId}::${sel.marketKey}::${sel.selectionKey}`;
        const out = outcomes[key];
        if (!out || !out.finished) {
          allFinished = false;
          return {
            ...sel,
            result: 'pending',
            matchStatus: out?.matchStatus ?? sel.matchStatus ?? 'upcoming',
            liveScore: out?.liveScore ?? sel.liveScore,
            clockLabel: out?.clockLabel ?? sel.clockLabel,
          };
        }
        const legRes = out.state ?? 'void';
        return {
          ...sel,
          result: legRes,
          matchStatus: 'finished',
          liveScore: out.liveScore ?? out.score ?? sel.liveScore,
          clockLabel: 'FT',
        };
      });

      if (!allFinished) continue;

      const { status, payout } = evaluateBetOutcome(
        bet.betType,
        bet.stake,
        updatedSelections,
        Math.max(effectiveLimits.maxWinAmount, bet.potentialPayout || 0),
      );

      try {
        let settledNow = false;
        const db = getActiveDb();
        const settlePatch = {
          status,
          payout,
          selections: updatedSelections,
          settledAt: serverTimestamp(),
        };
        await runTransaction(db, async (tx) => {
          const betRef = doc(db, 'bets', bet.id);
          const snap = await tx.get(betRef);
          if (!snap.exists() || (snap.data() as BetRecord).status !== 'pending') return;
          tx.update(betRef, settlePatch);
          settledNow = true;
        });

        if (!settledNow) continue;
        void mirrorDocOps([{ type: 'update', segments: ['bets', bet.id], data: settlePatch }]);

        if (payout > 0) {
          await creditWallet(payout, status === 'won');
          if (status === 'won') {
            await writeTransaction({
              uid: firebaseUser.uid,
              type: 'winning',
              amount: payout,
              status: 'successful',
              reference: bet.id,
              provider: 'vieBet Sportsbook',
              title: `Winning Bet Payout (${bet.betType.toUpperCase()})`,
              detail: `${updatedSelections.length} selection${updatedSelections.length > 1 ? 's' : ''} settled`,
            });
            triggerCelebration({
              kind: 'bet_won',
              title: 'BOOM! YOU WON!',
              subtitle: `Ticket ${bet.id} settled · ${updatedSelections.length} selection${updatedSelections.length > 1 ? 's' : ''}`,
              amount: payout,
              bet: { ...bet, status: 'won', payout, selections: updatedSelections },
            });
            await sendUserMessage({
              uid: firebaseUser.uid,
              title: 'BOOM! Bet Won',
              body: `Ticket ${bet.id} won! +TSh ${payout.toLocaleString()} credited to your wallet.`,
              kind: 'bet',
            });
          } else if (status === 'void') {
            await writeTransaction({
              uid: firebaseUser.uid,
              type: 'winning',
              amount: payout,
              status: 'successful',
              reference: bet.id,
              provider: 'vieBet Sportsbook',
              title: `Void Bet Stake Refund (${bet.betType.toUpperCase()})`,
              detail: `Ticket ${bet.id} refunded`,
            });
            await sendUserMessage({
              uid: firebaseUser.uid,
              title: 'Bet Voided & Refunded',
              body: `Ticket ${bet.id} was voided. TSh ${payout.toLocaleString()} refunded to your wallet.`,
              kind: 'bet',
            });
          }
        } else {
          await sendUserMessage({
            uid: firebaseUser.uid,
            title: 'Bet Settled',
            body: `Ticket ${bet.id} (${bet.betType.toUpperCase()}, TSh ${bet.stake.toLocaleString()}) settled as lost.`,
            kind: 'bet',
          });
        }

        await syncPublicTicket({
          ...bet,
          status,
          payout,
          selections: updatedSelections,
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `bets/${bet.id}`);
      }
    }
  }, [
    firebaseUser,
    privateInfo,
    bets,
    effectiveLimits.maxWinAmount,
    creditWallet,
    writeTransaction,
    triggerCelebration,
    syncPublicTicket,
    sendUserMessage,
  ]);

  const reauditSettledBets = useCallback(
    async (scope: 'mine' | 'all' = 'mine'): Promise<ReauditResultSummary> => {
      const empty: ReauditResultSummary = { scanned: 0, corrected: 0, totalCredited: 0, items: [] };
      if (!firebaseUser) return empty;
      if (scope === 'all' && !isAdmin) throw new Error('Admin access required.');
      if (reauditInFlightRef.current) return empty;
      reauditInFlightRef.current = true;

      try {
        const token = await getAuthToken();
        if (!token) return empty;

        const db = getActiveDb();
        let targetBets: BetRecord[] = [];
        if (scope === 'all') {
          const allSnap = await getDocs(query(collection(db, 'bets'), limit(200)));
          targetBets = allSnap.docs
            .map((d) => d.data() as BetRecord)
            .filter((b) => b.status === 'lost' || b.status === 'won' || b.status === 'void');
        } else {
          targetBets = bets.filter(
            (b) => b.status === 'lost' || b.status === 'won' || b.status === 'void',
          );
        }

        if (targetBets.length === 0) return empty;

        const betLookup = new Map<string, BetRecord>();
        for (const b of targetBets) betLookup.set(b.id, b);

        const sanitizeSelections = (sels: BetSelectionItem[]): BetSelectionItem[] =>
          sels.map((s) => {
            const clean: Record<string, unknown> = {};
            for (const [k, v] of Object.entries(s)) {
              if (v !== undefined) clean[k] = v;
            }
            return clean as unknown as BetSelectionItem;
          });

        const allCorrections: {
          betId: string;
          oldStatus: 'won' | 'lost' | 'void';
          newStatus: 'won' | 'lost' | 'void';
          oldPayout: number;
          newPayout: number;
          selections: BetSelectionItem[];
        }[] = [];

        for (let i = 0; i < targetBets.length; i += 250) {
          const chunk = targetBets.slice(i, i + 250);
          const res = await fetch('/api/bets/audit-settled', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify({
              maxWinAmount: effectiveLimits.maxWinAmount,
              bets: chunk.map((b) => ({
                id: b.id,
                betType: b.betType,
                stake: b.stake,
                totalOdds: b.totalOdds,
                potentialPayout: b.potentialPayout,
                status: b.status,
                payout: b.payout,
                selections: b.selections,
              })),
            }),
          });
          if (!res.ok) continue;
          const data = (await res.json()) as {
            corrections?: {
              betId: string;
              oldStatus: 'won' | 'lost' | 'void';
              newStatus: 'won' | 'lost' | 'void';
              oldPayout: number;
              newPayout: number;
              selections: BetSelectionItem[];
            }[];
          };
          if (Array.isArray(data.corrections)) {
            allCorrections.push(...data.corrections);
          }
        }

        const fixedItems: ReauditResultSummary['items'] = [];
        let totalCredited = 0;

        for (const fix of allCorrections) {
          const orig = betLookup.get(fix.betId);
          if (!orig) continue;
          const targetUid = orig.uid;
          const cleanSelections = sanitizeSelections(fix.selections);

          let txCredited = 0;
          let txFinalPayout = Math.round(fix.newPayout);
          let txOldStatus: string = orig.status;
          let txOldPayout = Math.round(orig.payout ?? 0);
          let applied = false;

          let betMirrorPatch: Record<string, unknown> | null = null;
          let privMirrorPatch: Record<string, unknown> | null = null;
          try {
            await runTransaction(db, async (tx) => {
              const betRef = doc(db, 'bets', fix.betId);
              const privRef = doc(db, 'users', targetUid, 'private', 'info');
              const [betSnap, privSnap] = await Promise.all([tx.get(betRef), tx.get(privRef)]);
              if (!betSnap.exists()) return;
              const liveBet = betSnap.data() as BetRecord;
              if (liveBet.status === 'pending' || liveBet.status === 'cashed_out') return;

              const livePayout = Math.max(0, Math.round(liveBet.payout ?? 0));
              const finalPayout = Math.max(livePayout, Math.round(fix.newPayout));
              const credited = Math.max(0, finalPayout - livePayout);

              txOldStatus = liveBet.status;
              txOldPayout = livePayout;
              txFinalPayout = finalPayout;
              txCredited = credited;

              const legsChanged =
                JSON.stringify(liveBet.selections) !== JSON.stringify(cleanSelections);
              if (liveBet.status === fix.newStatus && credited === 0 && !legsChanged) {
                return;
              }

              betMirrorPatch = {
                status: fix.newStatus,
                payout: finalPayout,
                selections: cleanSelections,
                previousStatus: liveBet.status,
                previousPayout: livePayout,
                reauditedAt: serverTimestamp(),
                settledAt: liveBet.settledAt ?? serverTimestamp(),
              };
              tx.update(betRef, betMirrorPatch);

              if (credited > 0 && privSnap.exists()) {
                const cur = privSnap.data() as UserPrivateInfo;
                if (targetUid === firebaseUser.uid) {
                  const unified =
                    (cur.cashBalance ?? 0) + (cur.bonusBalance ?? 0) + (cur.giftBalance ?? 0);
                  const nextCashReaudit = unified + credited;
                  const shouldPauseReaudit =
                    fix.newStatus === 'won' &&
                    !cur.highBalanceExempted &&
                    nextCashReaudit > balancePauseThreshold;
                  privMirrorPatch = {
                    cashBalance: nextCashReaudit,
                    bonusBalance: 0,
                    giftBalance: 0,
                    totalWon: (cur.totalWon ?? 0) + (fix.newStatus === 'won' ? credited : 0),
                    ...(shouldPauseReaudit ? { bettingPaused: true } : {}),
                    updatedAt: serverTimestamp(),
                  };
                  tx.update(privRef, privMirrorPatch);
                } else {
                  const nextCashReaudit = (cur.cashBalance ?? 0) + credited;
                  const shouldPauseReaudit =
                    fix.newStatus === 'won' &&
                    !cur.highBalanceExempted &&
                    nextCashReaudit > balancePauseThreshold;
                  privMirrorPatch = {
                    cashBalance: nextCashReaudit,
                    totalWon: (cur.totalWon ?? 0) + (fix.newStatus === 'won' ? credited : 0),
                    ...(shouldPauseReaudit ? { bettingPaused: true } : {}),
                    updatedAt: serverTimestamp(),
                  };
                  tx.update(privRef, privMirrorPatch);
                }
              }

              applied = true;
            });
          } catch (err) {
            handleFirestoreError(err, OperationType.UPDATE, `bets/${fix.betId}`);
          }

          if (!applied) continue;

          if (betMirrorPatch) {
            const mOps: { type: 'update'; segments: string[]; data: Record<string, unknown> }[] = [
              { type: 'update', segments: ['bets', fix.betId], data: betMirrorPatch },
            ];
            if (privMirrorPatch) {
              mOps.push({
                type: 'update',
                segments: ['users', targetUid, 'private', 'info'],
                data: privMirrorPatch,
              });
            }
            void mirrorDocOps(mOps);
          }

          totalCredited += txCredited;
          fixedItems.push({
            betId: fix.betId,
            uid: targetUid,
            oldStatus: txOldStatus,
            newStatus: fix.newStatus,
            oldPayout: txOldPayout,
            newPayout: txFinalPayout,
            credited: txCredited,
          });

          if (txCredited > 0) {
            await writeTransaction({
              uid: targetUid,
              type: 'winning',
              amount: txCredited,
              status: 'successful',
              reference: `${fix.betId}_adj`,
              provider: 'vieBet Sportsbook',
              title: 'Bet Re-Settlement Credit',
              detail: `Ticket ${fix.betId} updated (${txOldStatus.toUpperCase()} -> ${fix.newStatus.toUpperCase()})`,
            });

            const notifId = makeId('ntf');
            const notifPayload = {
              id: notifId,
              uid: targetUid,
              title: 'Bet Corrected & Credited',
              body: `Ticket ${fix.betId} was re-audited and credited +TSh ${txCredited.toLocaleString()} to your wallet.`,
              kind: 'bet',
              read: false,
              createdAt: serverTimestamp(),
            };
            await setDoc(doc(db, 'notifications', notifId), notifPayload)
              .then(() =>
                mirrorDocOps([
                  { type: 'set', segments: ['notifications', notifId], data: notifPayload, merge: true },
                ]),
              )
              .catch(() => undefined);

            if (targetUid === firebaseUser.uid) {
              triggerCelebration({
                kind: 'bet_won',
                title: 'Bet Corrected & Credited!',
                subtitle: `Ticket ${fix.betId} re-settled · +TSh ${txCredited.toLocaleString()} credited`,
                amount: txCredited,
                bet: {
                  ...orig,
                  status: fix.newStatus,
                  payout: txFinalPayout,
                  selections: cleanSelections,
                },
              });
            }
          }

          await syncPublicTicket(
            {
              ...orig,
              status: fix.newStatus,
              payout: txFinalPayout,
              selections: cleanSelections,
            },
            true,
          );
        }

        return {
          scanned: targetBets.length,
          corrected: fixedItems.length,
          totalCredited,
          items: fixedItems,
        };
      } finally {
        reauditInFlightRef.current = false;
      }
    },
    [
      firebaseUser,
      isAdmin,
      bets,
      balancePauseThreshold,
      effectiveLimits.maxWinAmount,
      getAuthToken,
      writeTransaction,
      triggerCelebration,
      syncPublicTicket,
    ],
  );

  // Automatic background re-audit for every signed-in user's settled bets
  useEffect(() => {
    if (!authReady || !firebaseUser || !privateInfo || bets.length === 0) return;
    const uncheckedSettled = bets.filter(
      (b) =>
        (b.status === 'lost' || b.status === 'won' || b.status === 'void') &&
        !autoAuditedIdsRef.current.has(b.id),
    );
    if (uncheckedSettled.length === 0) return;
    for (const b of uncheckedSettled) {
      autoAuditedIdsRef.current.add(b.id);
    }
    void reauditSettledBets('mine').catch(() => undefined);
  }, [authReady, firebaseUser, privateInfo, bets, reauditSettledBets]);

  const cashOutBet = useCallback(
    async ({
      bet,
      mode,
      partialPct,
      quoteToken,
      quotedFullOffer,
      expiresAt,
    }: {
      bet: BetRecord;
      mode: 'full' | 'partial';
      partialPct?: number;
      quoteToken: string;
      quotedFullOffer: number;
      expiresAt: number;
    }): Promise<CashOutResult> => {
      if (!firebaseUser || !privateInfo) throw new Error('Sign in required.');
      const token = await getAuthToken();
      if (!token) throw new Error('Session expired.');

      const res = await fetch('/api/bets/cashout', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          betId: bet.id,
          mode,
          partialPct,
          quoteToken,
          quotedFullOffer,
          expiresAt,
          stake: bet.stake,
          totalOdds: bet.totalOdds,
          potentialPayout: bet.potentialPayout,
          betType: bet.betType,
          cashoutCount: bet.cashoutCount ?? 0,
          selections: bet.selections,
        }),
      });

      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
        approvedPayout?: number;
        fullCashout?: boolean;
        newRemainingStake?: number;
        newPotentialPayout?: number;
        cashoutCount?: number;
      };
      if (!res.ok || !data.ok || typeof data.approvedPayout !== 'number') {
        throw new Error(data.error || 'Cash Out could not be processed.');
      }

      const approvedPayout = data.approvedPayout;
      const fullCashout = Boolean(data.fullCashout);
      const newRemainingStake = data.newRemainingStake ?? 0;
      const newPotentialPayout = data.newPotentialPayout ?? 0;
      const nextCount = data.cashoutCount ?? (bet.cashoutCount ?? 0) + 1;
      const nextPartialTotal = (bet.partialCashoutTotal ?? 0) + approvedPayout;

      const db = getActiveDb();
      let privCoPatch: Record<string, unknown> | null = null;
      let betCoPatch: Record<string, unknown> | null = null;

      await runTransaction(db, async (tx) => {
        const betRef = doc(db, 'bets', bet.id);
        const privRef = doc(db, 'users', firebaseUser.uid, 'private', 'info');
        const [bSnap, pSnap] = await Promise.all([tx.get(betRef), tx.get(privRef)]);
        if (!bSnap.exists() || !pSnap.exists()) throw new Error('Bet record not found.');
        const curBet = bSnap.data() as BetRecord;
        if (curBet.status !== 'pending') {
          throw new Error('This bet is no longer eligible for Cash Out.');
        }
        const curPriv = pSnap.data() as UserPrivateInfo;
        const unified = (curPriv.cashBalance ?? 0) + (curPriv.bonusBalance ?? 0) + (curPriv.giftBalance ?? 0);

        const nextCashCo = unified + approvedPayout;
        const shouldPauseCo = !curPriv.highBalanceExempted && nextCashCo > balancePauseThreshold;
        privCoPatch = {
          cashBalance: nextCashCo,
          bonusBalance: 0,
          giftBalance: 0,
          totalWon: (curPriv.totalWon ?? 0) + approvedPayout,
          ...(shouldPauseCo ? { bettingPaused: true } : {}),
          updatedAt: serverTimestamp(),
        };
        tx.update(privRef, privCoPatch);

        if (fullCashout) {
          betCoPatch = {
            status: 'cashed_out',
            payout: nextPartialTotal,
            cashedOutAmount: nextPartialTotal,
            partialCashoutTotal: nextPartialTotal,
            cashoutCount: nextCount,
            cashedOutAt: serverTimestamp(),
            settledAt: serverTimestamp(),
          };
          tx.update(betRef, betCoPatch);
        } else {
          betCoPatch = {
            stake: Math.max(100, newRemainingStake),
            originalStake: curBet.originalStake ?? curBet.stake,
            potentialPayout: newPotentialPayout,
            partialCashoutTotal: nextPartialTotal,
            cashoutCount: nextCount,
            cashedOutAt: serverTimestamp(),
          };
          tx.update(betRef, betCoPatch);
        }
      });

      const pubCoPatch = {
        status: fullCashout ? 'cashed_out' : 'pending',
        payout: fullCashout ? nextPartialTotal : 0,
        cashedOutAmount: fullCashout ? nextPartialTotal : 0,
        partialCashoutTotal: nextPartialTotal,
        stake: fullCashout ? Math.max(100, bet.originalStake ?? bet.stake) : Math.max(100, newRemainingStake),
        potentialPayout: fullCashout ? bet.potentialPayout : newPotentialPayout,
        ...(fullCashout ? { settledAt: serverTimestamp() } : {}),
      };
      await updateDoc(doc(db, 'public_tickets', bet.id), pubCoPatch).catch(() => undefined);

      if (privCoPatch && betCoPatch) {
        void mirrorDocOps([
          { type: 'update', segments: ['users', firebaseUser.uid, 'private', 'info'], data: privCoPatch },
          { type: 'update', segments: ['bets', bet.id], data: betCoPatch },
          { type: 'update', segments: ['public_tickets', bet.id], data: pubCoPatch },
        ]);
      }

      await writeTransaction({
        uid: firebaseUser.uid,
        type: 'cashout',
        amount: approvedPayout,
        status: 'successful',
        reference: bet.id,
        provider: 'vieBet Cash Out',
        title: fullCashout ? 'Full Cash Out Settled' : `Partial Cash Out (${partialPct ?? 50}%)`,
        detail: fullCashout
          ? `Credited TSh ${approvedPayout.toLocaleString()} instantly`
          : `Remaining active stake: TSh ${newRemainingStake.toLocaleString()}`,
      });

      triggerCelebration({
        kind: 'cashout_completed',
        title: fullCashout ? 'Cash Out Completed!' : 'Partial Cash Out Completed!',
        subtitle: `Ticket ${bet.id} credited to your wallet`,
        amount: approvedPayout,
      });

      await sendUserMessage({
        uid: firebaseUser.uid,
        title: fullCashout ? 'Full Cash Out Settled' : 'Partial Cash Out Settled',
        body: `Ticket ${bet.id} cashed out +TSh ${approvedPayout.toLocaleString()} to your wallet.${fullCashout ? '' : ` Remaining stake: TSh ${newRemainingStake.toLocaleString()}.`}`,
        kind: 'bet',
      });

      return {
        approvedPayout,
        fullCashout,
        newRemainingStake,
        newPotentialPayout,
      };
    },
    [firebaseUser, privateInfo, balancePauseThreshold, getAuthToken, writeTransaction, triggerCelebration, sendUserMessage],
  );

  const placeCrashBet = useCallback(
    async ({
      roundId,
      seedHash,
      stake,
      autoCashout,
    }: {
      roundId: number;
      seedHash: string;
      stake: number;
      autoCashout?: number;
    }) => {
      if (!firebaseUser || !privateInfo) throw new Error('Sign in to play Crash.');
      if (isBettingPausedByBalance) {
        throw new Error(
          balancePauseReason ||
            `Betting is paused above TSh ${balancePauseThreshold.toLocaleString()}. Withdraw funds to reduce your balance to or below TSh ${balancePauseThreshold.toLocaleString()} to resume (depositing will not unlock).`,
        );
      }
      const cleanStake = Math.round(stake);
      if (cleanStake < 100) throw new Error('Minimum Crash bet is TSh 100.');
      const betId = makeId('cr');
      await deductWallet(cleanStake);

      const payload: Record<string, unknown> = {
        id: betId,
        uid: firebaseUser.uid,
        roundId,
        seedHash,
        stake: cleanStake,
        balanceType: 'cash',
        payout: 0,
        status: 'active',
        createdAt: serverTimestamp(),
      };
      if (autoCashout && autoCashout >= 1.05) {
        payload.autoCashout = autoCashout;
      }

      const db = getActiveDb();
      try {
        await setDoc(doc(db, 'crash_bets', betId), payload);
        void mirrorDocOps([{ type: 'set', segments: ['crash_bets', betId], data: payload, merge: true }]);
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `crash_bets/${betId}`);
      }
      return betId;
    },
    [firebaseUser, privateInfo, isBettingPausedByBalance, balancePauseReason, balancePauseThreshold, deductWallet],
  );

  const cashoutCrashBet = useCallback(
    async (betId: string, multiplier: number, payout: number) => {
      const cappedPayout = Math.min(effectiveLimits.maxWinAmount, Math.max(0, Math.round(payout)));
      const db = getActiveDb();
      const patch = {
        status: 'cashed_out',
        cashoutMultiplier: multiplier,
        payout: cappedPayout,
        settledAt: serverTimestamp(),
      };
      try {
        await updateDoc(doc(db, 'crash_bets', betId), patch);
        void mirrorDocOps([{ type: 'update', segments: ['crash_bets', betId], data: patch }]);
        await creditWallet(cappedPayout, true);
        if (firebaseUser) {
          await writeTransaction({
            uid: firebaseUser.uid,
            type: 'cashout',
            amount: cappedPayout,
            status: 'successful',
            reference: betId,
            provider: 'Aviator Crash',
            title: `Aviator Cash Out (${multiplier.toFixed(2)}x)`,
          });
          await sendUserMessage({
            uid: firebaseUser.uid,
            title: `Aviator Won (${multiplier.toFixed(2)}x)`,
            body: `Cashed out +TSh ${cappedPayout.toLocaleString()} on Aviator Crash.`,
            kind: 'casino',
          });
        }
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `crash_bets/${betId}`);
      }
    },
    [creditWallet, effectiveLimits.maxWinAmount, firebaseUser, writeTransaction, sendUserMessage],
  );

  const markCrashBetLost = useCallback(
    async (betId: string, crashPoint: number) => {
      const db = getActiveDb();
      const patch = {
        status: 'crashed',
        crashPoint,
        payout: 0,
        settledAt: serverTimestamp(),
      };
      try {
        await updateDoc(doc(db, 'crash_bets', betId), patch);
        void mirrorDocOps([{ type: 'update', segments: ['crash_bets', betId], data: patch }]);
        if (firebaseUser) {
          await sendUserMessage({
            uid: firebaseUser.uid,
            title: 'Aviator Round Crashed',
            body: `Round crashed at ${crashPoint.toFixed(2)}x before cashout.`,
            kind: 'casino',
          });
        }
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `crash_bets/${betId}`);
      }
    },
    [firebaseUser, sendUserMessage],
  );

  const playCoinFlip = useCallback(
    async ({ choice, stake }: { choice: 'heads' | 'tails'; stake: number }) => {
      if (!firebaseUser || !privateInfo) throw new Error('Sign in to play Heads & Tails.');
      if (isBettingPausedByBalance) {
        throw new Error(
          balancePauseReason ||
            `Betting is paused above TSh ${balancePauseThreshold.toLocaleString()}. Withdraw funds to reduce your balance to or below TSh ${balancePauseThreshold.toLocaleString()} to resume (depositing will not unlock).`,
        );
      }
      const cleanStake = Math.round(stake);
      if (cleanStake < 100 || cleanStake > effectiveLimits.maxBetAmount) {
        throw new Error(`Dau lazima liwe kati ya TSh 100 na TSh ${effectiveLimits.maxBetAmount.toLocaleString()}.`);
      }
      await deductWallet(cleanStake);

      const res = await fetch('/api/casino/coinflip', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ choice, stake: cleanStake }),
      });
      if (!res.ok) {
        await creditWallet(cleanStake, false);
        throw new Error('Coin flip round failed.');
      }
      const result = (await res.json()) as {
        choice: 'heads' | 'tails';
        outcome: 'heads' | 'tails';
        won: boolean;
        multiplier: number;
        payout: number;
        seed: string;
        seedHash: string;
      };

      const cappedPayout = result.won
        ? Math.min(effectiveLimits.maxWinAmount, Math.max(0, Math.round(result.payout)))
        : 0;
      const betId = makeId('cf');
      const record: CoinFlipBetRecord = {
        id: betId,
        uid: firebaseUser.uid,
        choice: result.choice,
        outcome: result.outcome,
        stake: cleanStake,
        balanceType: 'cash',
        multiplier: result.multiplier,
        won: result.won,
        payout: cappedPayout,
        seedHash: result.seedHash,
        seed: result.seed,
      };

      const db = getActiveDb();
      const flipPayload = {
        ...record,
        createdAt: serverTimestamp(),
      };
      try {
        await setDoc(doc(db, 'coin_flips', betId), flipPayload);
        void mirrorDocOps([{ type: 'set', segments: ['coin_flips', betId], data: flipPayload, merge: true }]);
        if (result.won && cappedPayout > 0) {
          await creditWallet(cappedPayout, true);
          await writeTransaction({
            uid: firebaseUser.uid,
            type: 'winning',
            amount: cappedPayout,
            status: 'successful',
            reference: betId,
            provider: 'Heads & Tails',
            title: 'Casino Win Credited',
          });
          await sendUserMessage({
            uid: firebaseUser.uid,
            title: 'Heads & Tails Win',
            body: `Coin landed ${result.outcome.toUpperCase()}! +TSh ${cappedPayout.toLocaleString()} credited to your wallet.`,
            kind: 'casino',
          });
        }
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `coin_flips/${betId}`);
      }
      return record;
    },
    [
      firebaseUser,
      privateInfo,
      isBettingPausedByBalance,
      balancePauseReason,
      balancePauseThreshold,
      effectiveLimits.maxBetAmount,
      effectiveLimits.maxWinAmount,
      deductWallet,
      creditWallet,
      writeTransaction,
      sendUserMessage,
    ],
  );

  const deductCasinoStake = useCallback(
    async (stake: number) => {
      if (!firebaseUser || !privateInfo) throw new Error('Sign in to play Casino.');
      if (isBettingPausedByBalance) {
        throw new Error(
          balancePauseReason ||
            `Betting is paused above TSh ${balancePauseThreshold.toLocaleString()}. Withdraw funds to reduce your balance to or below TSh ${balancePauseThreshold.toLocaleString()} to resume (depositing will not unlock).`,
        );
      }
      const cleanStake = Math.round(stake);
      if (cleanStake < 100 || cleanStake > effectiveLimits.maxBetAmount) {
        throw new Error(`Dau lazima liwe kati ya TSh 100 na TSh ${effectiveLimits.maxBetAmount.toLocaleString()}.`);
      }
      await deductWallet(cleanStake);
    },
    [
      firebaseUser,
      privateInfo,
      isBettingPausedByBalance,
      balancePauseReason,
      balancePauseThreshold,
      effectiveLimits.maxBetAmount,
      deductWallet,
    ],
  );

  const creditCasinoPayout = useCallback(
    async (payout: number) => {
      if (!firebaseUser || !privateInfo || payout <= 0) return;
      const clean = Math.min(effectiveLimits.maxWinAmount, Math.round(payout));
      await creditWallet(clean, true);
      await writeTransaction({
        uid: firebaseUser.uid,
        type: 'winning',
        amount: clean,
        status: 'successful',
        reference: makeId('cas'),
        provider: 'vieBet Casino',
        title: 'Casino Win Credited',
      });
      await sendUserMessage({
        uid: firebaseUser.uid,
        title: 'Casino Win Credited',
        body: `+TSh ${clean.toLocaleString()} credited from VieBet Casino.`,
        kind: 'casino',
      });
    },
    [firebaseUser, privateInfo, effectiveLimits.maxWinAmount, creditWallet, writeTransaction, sendUserMessage],
  );

  const enterJackpot = useCallback(
    async ({ jackpot, picks }: { jackpot: JackpotPool; picks: Record<string, '1' | 'X' | '2'> }) => {
      if (!firebaseUser || !account || !privateInfo) throw new Error('Sign in to enter Jackpots.');
      if (isBettingPausedByBalance) {
        throw new Error(
          balancePauseReason ||
            `Betting is paused above TSh ${balancePauseThreshold.toLocaleString()}. Withdraw funds to reduce your balance to or below TSh ${balancePauseThreshold.toLocaleString()} to resume (depositing will not unlock).`,
        );
      }
      if (jackpot.status !== 'open') {
        throw new Error('This jackpot pool is already settled.');
      }
      if (Object.keys(picks).length !== jackpot.matchIds.length) {
        throw new Error('Pick 1, X, or 2 for every jackpot match.');
      }
      await deductWallet(jackpot.entryFee);
      const entryId = makeId('jpent');
      const poolDelta = Math.round(jackpot.entryFee * 0.75);
      const db = getActiveDb();
      const jpRef = doc(db, 'jackpots', jackpot.id);

      try {
        const existingJpSnap = await getDoc(jpRef);
        const mirrorOps: Parameters<typeof mirrorDocOps>[0] = [];
        if (!existingJpSnap.exists()) {
          const seedPayload: Record<string, unknown> = {
            id: jackpot.id,
            title: jackpot.title.slice(0, 100),
            entryFee: Math.max(500, Math.round(jackpot.entryFee)),
            pool: Math.max(1000, Math.round(jackpot.pool + poolDelta)),
            status: 'open',
            matchIds: jackpot.matchIds,
            matchLabels: jackpot.matchLabels,
            isPublic: true,
            createdAt: serverTimestamp(),
          };
          if (jackpot.dayStr) seedPayload.dayStr = jackpot.dayStr;
          if (typeof jackpot.sequence === 'number') seedPayload.sequence = jackpot.sequence;
          if (typeof jackpot.autoCreated === 'boolean') seedPayload.autoCreated = jackpot.autoCreated;
          if (typeof jackpot.endsAt === 'number') seedPayload.endsAt = jackpot.endsAt;
          await setDoc(jpRef, seedPayload);
          mirrorOps.push({ type: 'set', segments: ['jackpots', jackpot.id], data: seedPayload, merge: true });
        } else {
          const curPool = Number((existingJpSnap.data() as JackpotPool).pool || jackpot.pool);
          const jpPatch = { pool: curPool + poolDelta };
          await updateDoc(jpRef, jpPatch);
          mirrorOps.push({ type: 'update', segments: ['jackpots', jackpot.id], data: jpPatch });
        }

        const entryPayload = {
          id: entryId,
          jackpotId: jackpot.id,
          uid: firebaseUser.uid,
          displayName: account.displayName.slice(0, 64),
          picks,
          entryFee: jackpot.entryFee,
          correct: 0,
          payout: 0,
          status: 'pending',
          createdAt: serverTimestamp(),
        };
        await setDoc(doc(db, 'jackpot_entries', entryId), entryPayload);
        mirrorOps.push({ type: 'set', segments: ['jackpot_entries', entryId], data: entryPayload, merge: true });
        void mirrorDocOps(mirrorOps);
      } catch (err) {
        await creditWallet(jackpot.entryFee, false).catch(() => undefined);
        handleFirestoreError(err, OperationType.CREATE, `jackpot_entries/${entryId}`);
      }

      if (jackpot.autoCreated) {
        void fetch('/api/jackpots/add-pool', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ jackpotId: jackpot.id, addAmount: poolDelta }),
        }).catch(() => undefined);
      }

      await sendUserMessage({
        uid: firebaseUser.uid,
        title: `Jackpot Ticket Placed`,
        body: `Entered "${jackpot.title}" (${jackpot.matchIds.length} picks) for TSh ${jackpot.entryFee.toLocaleString()}.`,
        kind: 'jackpot',
      });
    },
    [firebaseUser, account, privateInfo, isBettingPausedByBalance, balancePauseReason, balancePauseThreshold, deductWallet, creditWallet, sendUserMessage],
  );

  // Auto-settle pending Jackpot entries once daily/custom jackpots reach settled status with official results
  useEffect(() => {
    if (!authReady || !firebaseUser || !privateInfo || jackpots.length === 0) return;
    const db = getActiveDb();

    // If Admin is signed in and a daily server jackpot settled while its Firestore mirror is still open, sync it
    if (isAdmin) {
      for (const fsJp of firestoreJackpots) {
        if (fsJp.status === 'open') {
          const serverMatch = dailyServerJackpots.find(
            (s) => s.id === fsJp.id && s.status === 'settled' && s.results,
          );
          if (serverMatch?.results) {
            const jpSettlePatch = {
              status: 'settled',
              results: serverMatch.results,
            };
            void updateDoc(doc(db, 'jackpots', fsJp.id), jpSettlePatch)
              .then(() =>
                mirrorDocOps([{ type: 'update', segments: ['jackpots', fsJp.id], data: jpSettlePatch }]),
              )
              .catch(() => undefined);
          }
        }
      }
    }

    const pendingEntries = jackpotEntries.filter((e) => e.status === 'pending');
    if (pendingEntries.length === 0) return;

    for (const entry of pendingEntries) {
      if (settlingJackpotEntriesRef.current.has(entry.id)) continue;
      const jp = jackpots.find((j) => j.id === entry.jackpotId);
      if (!jp || jp.status !== 'settled' || !jp.results) continue;

      settlingJackpotEntriesRef.current.add(entry.id);
      const totalLegs = jp.matchIds.length;
      const correctCount = jp.matchIds.reduce((sum, mId) => {
        return entry.picks[mId] && jp.results?.[mId] && entry.picks[mId] === jp.results[mId]
          ? sum + 1
          : sum;
      }, 0);

      let payout = 0;
      if (totalLegs > 0 && correctCount === totalLegs) {
        payout = Math.min(
          effectiveLimits.maxWinAmount,
          Math.max(entry.entryFee * 20, Math.round(jp.pool)),
        );
      } else if (totalLegs >= 6 && correctCount === totalLegs - 1) {
        payout = Math.min(
          effectiveLimits.maxWinAmount,
          Math.max(entry.entryFee * 10, Math.round(jp.pool * 0.05)),
        );
      } else if (totalLegs >= 8 && correctCount === totalLegs - 2) {
        payout = Math.min(effectiveLimits.maxWinAmount, Math.round(entry.entryFee * 2));
      }

      void (async () => {
        try {
          let settledNow = false;
          const entrySettlePatch = {
            correct: correctCount,
            payout,
            status: 'settled',
          };
          await runTransaction(db, async (tx) => {
            const entRef = doc(db, 'jackpot_entries', entry.id);
            const snap = await tx.get(entRef);
            if (!snap.exists() || (snap.data() as JackpotEntryRecord).status !== 'pending') return;
            tx.update(entRef, entrySettlePatch);
            settledNow = true;
          });

          if (!settledNow) return;
          void mirrorDocOps([
            { type: 'update', segments: ['jackpot_entries', entry.id], data: entrySettlePatch },
          ]);

          if (payout > 0) {
            await creditWallet(payout, true);
            await writeTransaction({
              uid: firebaseUser.uid,
              type: 'winning',
              amount: payout,
              status: 'successful',
              reference: entry.id,
              provider: 'vieBet Jackpots',
              title: `Jackpot Prize (${correctCount}/${totalLegs})`,
              detail: jp.title,
            });
            triggerCelebration({
              kind: 'bet_won',
              title: 'JACKPOT WINNER!',
              subtitle: `${jp.title} · ${correctCount}/${totalLegs} predictions right!`,
              amount: payout,
            });
            await sendUserMessage({
              uid: firebaseUser.uid,
              title: `Jackpot Won (${correctCount}/${totalLegs})!`,
              body: `Congratulations! Your ticket in "${jp.title}" scored ${correctCount}/${totalLegs} and won +TSh ${payout.toLocaleString()}.`,
              kind: 'jackpot',
            });
          } else {
            await sendUserMessage({
              uid: firebaseUser.uid,
              title: `Jackpot Settled (${correctCount}/${totalLegs})`,
              body: `"${jp.title}" finished. Your ticket scored ${correctCount} of ${totalLegs} predictions.`,
              kind: 'jackpot',
            });
          }
        } catch {
          settlingJackpotEntriesRef.current.delete(entry.id);
        }
      })();
    }
  }, [
    authReady,
    firebaseUser,
    privateInfo,
    isAdmin,
    jackpots,
    firestoreJackpots,
    dailyServerJackpots,
    jackpotEntries,
    effectiveLimits.maxWinAmount,
    creditWallet,
    writeTransaction,
    triggerCelebration,
    sendUserMessage,
  ]);

  const claimReferralRewards = useCallback(async () => {
    if (!firebaseUser || !privateInfo) return 0;
    const claimable = referrals.filter((r) => r.status === 'pending');
    if (claimable.length === 0) return 0;

    const db = getActiveDb();
    let total = 0;
    const refMirrorOps: Parameters<typeof mirrorDocOps>[0] = [];
    for (const r of claimable) {
      const patch = {
        status: 'rewarded',
        rewardAmount: REFERRAL_REWARD_AMOUNT,
      };
      try {
        await updateDoc(doc(db, 'referrals', r.id), patch);
        refMirrorOps.push({ type: 'update', segments: ['referrals', r.id], data: patch });
        total += REFERRAL_REWARD_AMOUNT;
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `referrals/${r.id}`);
      }
    }

    if (total > 0) {
      let refPrivPatch: Record<string, unknown> | null = null;
      await runTransaction(db, async (tx) => {
        const privRef = doc(db, 'users', firebaseUser.uid, 'private', 'info');
        const snap = await tx.get(privRef);
        if (!snap.exists()) return;
        const cur = snap.data() as UserPrivateInfo;
        const unified = (cur.cashBalance ?? 0) + (cur.bonusBalance ?? 0) + (cur.giftBalance ?? 0);
        const nextBal = unified + total;
        const shouldPauseRef = !cur.highBalanceExempted && nextBal > balancePauseThreshold;
        refPrivPatch = {
          cashBalance: nextBal,
          bonusBalance: 0,
          giftBalance: 0,
          referralEarnings: (cur.referralEarnings ?? 0) + total,
          ...(shouldPauseRef ? { bettingPaused: true } : {}),
          updatedAt: serverTimestamp(),
        };
        tx.update(privRef, refPrivPatch);
      });
      if (refPrivPatch) {
        refMirrorOps.push({
          type: 'update',
          segments: ['users', firebaseUser.uid, 'private', 'info'],
          data: refPrivPatch,
        });
      }
      if (refMirrorOps.length > 0) {
        void mirrorDocOps(refMirrorOps);
      }

      await writeTransaction({
        uid: firebaseUser.uid,
        type: 'bonus',
        amount: total,
        status: 'successful',
        reference: makeId('refclaim'),
        provider: 'vieBet Referrals',
        title: 'Referral Bonus Claimed',
        detail: `${claimable.length} invited friend${claimable.length > 1 ? 's' : ''}`,
      });

      triggerCelebration({
        kind: 'bonus_received',
        title: 'Referral Bonus Received!',
        subtitle: 'Credited to your wallet balance',
        amount: total,
      });

      await sendUserMessage({
        uid: firebaseUser.uid,
        title: 'Referral Bonus Credited',
        body: `Claimed +TSh ${total.toLocaleString()} referral reward from ${claimable.length} invited friend${claimable.length > 1 ? 's' : ''}.`,
        kind: 'referral',
      });
    }
    return total;
  }, [firebaseUser, privateInfo, referrals, balancePauseThreshold, writeTransaction, triggerCelebration, sendUserMessage]);

  const markNotificationRead = useCallback(async (notifId: string) => {
    const db = getActiveDb();
    await updateDoc(doc(db, 'notifications', notifId), { read: true }).catch(() => undefined);
    void mirrorDocOps([{ type: 'update', segments: ['notifications', notifId], data: { read: true } }]);
  }, []);

  const markAllNotificationsRead = useCallback(async () => {
    const db = getActiveDb();
    const unread = notifications.filter((n) => !n.read);
    await Promise.all(
      unread.map((n) => updateDoc(doc(db, 'notifications', n.id), { read: true }).catch(() => undefined)),
    );
    if (unread.length > 0) {
      void mirrorDocOps(
        unread.map((n) => ({ type: 'update' as const, segments: ['notifications', n.id], data: { read: true } })),
      );
    }
  }, [notifications]);

  const updateProfileInfo = useCallback(
    async ({ displayName, phone }: { displayName: string; phone: string }) => {
      if (!firebaseUser || !account || !privateInfo) throw new Error('Account not ready.');
      const cleanName = displayName.trim().slice(0, VALIDATION_LIMITS.displayNameMax);
      const cleanPhone = phone.trim();
      if (cleanName.length < VALIDATION_LIMITS.displayNameMin) {
        throw new Error('Display name must be at least 2 characters.');
      }
      if (!VALIDATION_LIMITS.phonePattern.test(cleanPhone)) {
        throw new Error('Enter a valid phone number (6-24 digits).');
      }

      const db = getActiveDb();
      const userPatch = { displayName: cleanName, updatedAt: serverTimestamp() };
      const privPatch = { phone: cleanPhone, updatedAt: serverTimestamp() };
      await updateDoc(doc(db, 'users', firebaseUser.uid), userPatch);
      await updateDoc(doc(db, 'users', firebaseUser.uid, 'private', 'info'), privPatch);
      void mirrorDocOps([
        { type: 'update', segments: ['users', firebaseUser.uid], data: userPatch },
        { type: 'update', segments: ['users', firebaseUser.uid, 'private', 'info'], data: privPatch },
      ]);

      await sendUserMessage({
        uid: firebaseUser.uid,
        title: 'Profile Updated',
        body: `Your personal profile details were updated (${cleanName} · ${cleanPhone}).`,
        kind: 'account',
      });
    },
    [firebaseUser, account, privateInfo, sendUserMessage],
  );

  const updatePreferences = useCallback(
    async (patch: Partial<UserPreferences>) => {
      const next: UserPreferences = { ...userPrefs, ...patch };
      setUserPrefs(next);
      if (patch.theme) setThemePref(patch.theme);
      if (typeof patch.soundEnabled === 'boolean') setSoundEnabled(patch.soundEnabled);

      if (!firebaseUser) return;
      const db = getActiveDb();
      const prefsPayload = {
        uid: firebaseUser.uid,
        theme: next.theme,
        soundEnabled: next.soundEnabled,
        notifBets: next.notifBets,
        notifPayments: next.notifPayments,
        notifPromos: next.notifPromos,
        updatedAt: serverTimestamp(),
      };
      await setDoc(doc(db, 'users', firebaseUser.uid, 'private', 'prefs'), prefsPayload).catch(() => undefined);
      void mirrorDocOps([
        { type: 'set', segments: ['users', firebaseUser.uid, 'private', 'prefs'], data: prefsPayload, merge: true },
      ]);
    },
    [firebaseUser, userPrefs, setThemePref, setSoundEnabled],
  );

  const sendPasswordReset = useCallback(async () => {
    if (!firebaseUser?.email) throw new Error('No email linked to this account.');
    await sendPasswordResetEmail(auth, firebaseUser.email);
  }, [firebaseUser]);

  const seedInitialJackpots = useCallback(
    async (upcomingMatches: { matchId: string; label: string }[]) => {
      if (!firebaseUser || jackpots.length > 0 || upcomingMatches.length < 6) return;
      const pools = [
        {
          id: 'jp_mega_12',
          title: 'Mega 12-Match Virtual Jackpot',
          entryFee: 2000,
          pool: 25_000_000,
          slice: upcomingMatches.slice(0, 12),
        },
        {
          id: 'jp_daily_8',
          title: 'Daily 8-Match Derby Jackpot',
          entryFee: 1000,
          pool: 8_500_000,
          slice: upcomingMatches.slice(0, 8),
        },
        {
          id: 'jp_sprint_6',
          title: 'Sprint 6-Match Multi-League Pool',
          entryFee: 500,
          pool: 2_750_000,
          slice: upcomingMatches.slice(0, 6),
        },
      ];

      const db = getActiveDb();
      const mirrorOps: Parameters<typeof mirrorDocOps>[0] = [];
      for (const p of pools) {
        if (p.slice.length < 4) continue;
        const jpData = {
          id: p.id,
          title: p.title,
          entryFee: p.entryFee,
          pool: p.pool,
          status: 'open',
          matchIds: p.slice.map((m) => m.matchId),
          matchLabels: p.slice.map((m) => m.label),
          isPublic: true,
          createdAt: serverTimestamp(),
        };
        try {
          await setDoc(doc(db, 'jackpots', p.id), jpData);
          mirrorOps.push({ type: 'set', segments: ['jackpots', p.id], data: jpData, merge: true });
        } catch {
          // Ignore duplicate seed
        }
      }
      if (mirrorOps.length > 0) void mirrorDocOps(mirrorOps);
    },
    [firebaseUser, jackpots.length],
  );

  const sendGiftToUser = useCallback(
    async (targetUid: string, targetLabel: string, amount: number, note?: string) => {
      if (!firebaseUser || !isAdmin) throw new Error('Admin access required.');
      const cleanAmt = Math.round(amount);
      if (cleanAmt < 100 || cleanAmt > 10_000_000) throw new Error('Gift must be TSh 100 - 10,000,000.');

      const db = getActiveDb();
      const privRef = doc(db, 'users', targetUid, 'private', 'info');
      const snap = await getDoc(privRef);
      if (!snap.exists()) throw new Error('Target user private wallet not found.');
      const cur = snap.data() as UserPrivateInfo;
      const nextCashGift = (cur.cashBalance ?? 0) + cleanAmt;
      const totalAfterGift = nextCashGift + (cur.bonusBalance ?? 0) + (cur.giftBalance ?? 0);
      const shouldPauseGift = !cur.highBalanceExempted && totalAfterGift > balancePauseThreshold;
      const privPatch = {
        cashBalance: nextCashGift,
        ...(shouldPauseGift ? { bettingPaused: true } : {}),
        updatedAt: serverTimestamp(),
      };
      await updateDoc(privRef, privPatch);

      const logId = makeId('gift');
      const logPayload: Record<string, unknown> = {
        id: logId,
        targetType: 'single',
        targetUid,
        targetLabel: targetLabel.slice(0, 120),
        amount: cleanAmt,
        adminUid: firebaseUser.uid,
        createdAt: serverTimestamp(),
      };
      if (note?.trim()) logPayload.note = note.trim().slice(0, VALIDATION_LIMITS.noteMax);
      await setDoc(doc(db, 'gift_logs', logId), logPayload);

      await writeTransaction({
        uid: targetUid,
        type: 'gift',
        amount: cleanAmt,
        status: 'successful',
        reference: logId,
        provider: 'vieBet Gift',
        title: 'Admin Gift Received',
        detail: note?.trim() || 'Gift credited to wallet',
      });

      const notifId = makeId('ntf');
      const notifPayload = {
        id: notifId,
        uid: targetUid,
        title: 'Admin Gift Credited',
        body: `You received +TSh ${cleanAmt.toLocaleString()} into your Wallet${note?.trim() ? `: ${note.trim()}` : '.'}`,
        kind: 'gift',
        read: false,
        createdAt: serverTimestamp(),
      };
      await setDoc(doc(db, 'notifications', notifId), notifPayload);

      void mirrorDocOps([
        { type: 'update', segments: ['users', targetUid, 'private', 'info'], data: privPatch },
        { type: 'set', segments: ['gift_logs', logId], data: logPayload, merge: true },
        { type: 'set', segments: ['notifications', notifId], data: notifPayload, merge: true },
      ]);
    },
    [firebaseUser, isAdmin, balancePauseThreshold, writeTransaction],
  );

  const sendGiftToAllUsers = useCallback(
    async (amount: number, note?: string) => {
      if (!firebaseUser || !isAdmin) throw new Error('Admin access required.');
      const cleanAmt = Math.round(amount);
      if (cleanAmt < 100 || cleanAmt > 10_000_000) throw new Error('Gift must be TSh 100 - 10,000,000.');

      const db = getActiveDb();
      const usersSnap = await getDocs(query(collection(db, 'users'), limit(500)));
      let creditedCount = 0;
      const mirrorOps: Parameters<typeof mirrorDocOps>[0] = [];

      for (const uDoc of usersSnap.docs) {
        const uid = uDoc.id;
        const privRef = doc(db, 'users', uid, 'private', 'info');
        const pSnap = await getDoc(privRef);
        if (!pSnap.exists()) continue;
        const cur = pSnap.data() as UserPrivateInfo;
        const nextCash = (cur.cashBalance ?? 0) + cleanAmt;
        const nextTot = nextCash + (cur.bonusBalance ?? 0) + (cur.giftBalance ?? 0);
        const shouldPause = !cur.highBalanceExempted && nextTot > balancePauseThreshold;
        const privPatch = {
          cashBalance: nextCash,
          ...(shouldPause ? { bettingPaused: true } : {}),
          updatedAt: serverTimestamp(),
        };
        const batch = writeBatch(db);
        batch.update(privRef, privPatch);
        const notifId = makeId('ntf');
        const notifPayload = {
          id: notifId,
          uid,
          title: 'Platform Gift Drop',
          body: `All-user gift credited: +TSh ${cleanAmt.toLocaleString()} into your Wallet${note?.trim() ? ` — ${note.trim()}` : ''}`,
          kind: 'gift',
          read: false,
          createdAt: serverTimestamp(),
        };
        batch.set(doc(db, 'notifications', notifId), notifPayload);
        const txId = makeId('tx');
        const txPayload = {
          id: txId,
          uid,
          type: 'gift',
          amount: cleanAmt,
          status: 'successful',
          reference: txId,
          provider: 'vieBet Gift',
          title: 'Platform Gift Drop',
          detail: note?.trim() || 'Platform-wide gift drop',
          createdAt: serverTimestamp(),
        };
        batch.set(doc(db, 'transactions', txId), txPayload);
        await batch.commit();
        mirrorOps.push(
          { type: 'update', segments: ['users', uid, 'private', 'info'], data: privPatch },
          { type: 'set', segments: ['notifications', notifId], data: notifPayload, merge: true },
          { type: 'set', segments: ['transactions', txId], data: txPayload, merge: true },
        );
        creditedCount += 1;
      }

      const logId = makeId('gift');
      const logPayload: Record<string, unknown> = {
        id: logId,
        targetType: 'all',
        targetLabel: `All Users (${creditedCount})`,
        amount: cleanAmt,
        adminUid: firebaseUser.uid,
        createdAt: serverTimestamp(),
      };
      if (note?.trim()) logPayload.note = note.trim().slice(0, VALIDATION_LIMITS.noteMax);
      await setDoc(doc(db, 'gift_logs', logId), logPayload);
      mirrorOps.push({ type: 'set', segments: ['gift_logs', logId], data: logPayload, merge: true });
      void mirrorDocOps(mirrorOps);

      return creditedCount;
    },
    [firebaseUser, isAdmin, balancePauseThreshold],
  );

  const fetchUserBetsForAdmin = useCallback(
    async (targetUid: string): Promise<BetRecord[]> => {
      if (!firebaseUser || !isAdmin) throw new Error('Admin access required.');
      if (!isMirrorFallbackActive()) {
        try {
          const db = getActiveDb();
          const snap = await getDocs(
            query(collection(db, 'bets'), where('uid', '==', targetUid), limit(80)),
          );
          const list = snap.docs.map((d) => d.data() as BetRecord);
          list.sort((a, b) => String(b.id).localeCompare(String(a.id)));
          return list;
        } catch (err) {
          if (!handleSilentlyOnDbFallback(err)) {
            // continue to server mirror fallback
          }
        }
      }
      const token = await getAuthToken();
      if (token) {
        const res = await fetch(`/api/db/mirror/admin-user-bets/${encodeURIComponent(targetUid)}`, {
          headers: { Authorization: `Bearer ${token}` },
        }).catch(() => null);
        if (res?.ok) {
          const data = (await res.json()) as { bets?: BetRecord[] };
          if (Array.isArray(data.bets)) return data.bets;
        }
      }
      return [];
    },
    [firebaseUser, isAdmin, handleSilentlyOnDbFallback, getAuthToken],
  );

  const adjustUserBalance = useCallback(
    async ({
      targetUid,
      targetName,
      delta,
      reason,
    }: {
      targetUid: string;
      targetName: string;
      delta: number;
      reason: string;
    }): Promise<number> => {
      if (!firebaseUser || !isAdmin) throw new Error('Admin access required.');
      const cleanDelta = Math.round(delta);
      const cleanReason = reason.trim().slice(0, VALIDATION_LIMITS.noteMax);
      if (!cleanDelta || cleanDelta === 0) throw new Error('Adjustment amount must be non-zero.');
      if (cleanReason.length < 3) throw new Error('Provide a clear reason (at least 3 characters).');

      const db = getActiveDb();
      let nextCash = 0;
      let adjMirrorPatch: Record<string, unknown> | null = null;
      const privRef = doc(db, 'users', targetUid, 'private', 'info');
      await runTransaction(db, async (tx) => {
        const snap = await tx.get(privRef);
        if (!snap.exists()) throw new Error('Target user wallet not found.');
        const cur = snap.data() as UserPrivateInfo;
        const currentCash = Math.round(cur.cashBalance ?? 0);
        nextCash = currentCash + cleanDelta;
        if (nextCash < 0) {
          throw new Error(
            `Cannot deduct TSh ${Math.abs(cleanDelta).toLocaleString()} — user cash balance is only TSh ${currentCash.toLocaleString()}.`,
          );
        }
        const totalAfterAdj = nextCash + (cur.bonusBalance ?? 0) + (cur.giftBalance ?? 0);
        const shouldPauseAdj = !cur.highBalanceExempted && totalAfterAdj > balancePauseThreshold;
        const shouldClearAdj = totalAfterAdj <= balancePauseThreshold && Boolean(cur.bettingPaused);
        adjMirrorPatch = {
          cashBalance: nextCash,
          ...(shouldPauseAdj ? { bettingPaused: true } : shouldClearAdj ? { bettingPaused: false } : {}),
          updatedAt: serverTimestamp(),
        };
        tx.update(privRef, adjMirrorPatch);
      });
      if (adjMirrorPatch) {
        void mirrorDocOps([
          { type: 'update', segments: ['users', targetUid, 'private', 'info'], data: adjMirrorPatch },
        ]);
      }

      const refId = makeId('adj');
      await writeTransaction({
        uid: targetUid,
        type: 'adjustment',
        amount: Math.abs(cleanDelta),
        status: 'successful',
        reference: refId,
        provider: 'vieBet Admin',
        title: cleanDelta > 0 ? 'Admin Balance Credit (+)' : 'Admin Balance Deduction (-)',
        detail: `${cleanDelta > 0 ? '+' : '-'}TSh ${Math.abs(cleanDelta).toLocaleString()} · ${cleanReason}`,
      });

      await sendUserMessage({
        uid: targetUid,
        title: cleanDelta > 0 ? 'Wallet Credited by Admin' : 'Wallet Adjusted by Admin',
        body: `${targetName}: ${cleanDelta > 0 ? '+' : '-'}TSh ${Math.abs(cleanDelta).toLocaleString()}. Reason: ${cleanReason}. New wallet balance: TSh ${nextCash.toLocaleString()}.`,
        kind: 'account',
      });

      return nextCash;
    },
    [firebaseUser, isAdmin, balancePauseThreshold, writeTransaction, sendUserMessage],
  );

  const setUserVerified = useCallback(
    async ({ targetUid, verified }: { targetUid: string; verified: boolean }) => {
      if (!firebaseUser || !isAdmin) throw new Error('Admin access required.');
      const db = getActiveDb();
      const patch = { verified, updatedAt: serverTimestamp() };
      await updateDoc(doc(db, 'users', targetUid), patch);
      void mirrorDocOps([{ type: 'update', segments: ['users', targetUid], data: patch }]);
      await sendUserMessage({
        uid: targetUid,
        title: verified ? 'Account Verified' : 'Verification Removed',
        body: verified
          ? 'Congratulations! Your VieBet account now holds an official Verified badge.'
          : 'Your account verification badge was removed by an administrator.',
        kind: 'account',
      });
    },
    [firebaseUser, isAdmin, sendUserMessage],
  );

  const setUserAdminPower = useCallback(
    async ({
      targetUid,
      targetEmail,
      targetName,
      targetPhone,
      grant,
    }: {
      targetUid: string;
      targetEmail?: string;
      targetName?: string;
      targetPhone?: string;
      grant: boolean;
    }) => {
      if (!firebaseUser || !isAdmin) throw new Error('Admin access required.');
      if (targetUid === firebaseUser.uid) {
        throw new Error('You cannot change your own Admin status.');
      }
      if (targetEmail && targetEmail.toLowerCase() === ADMIN_EMAIL.toLowerCase()) {
        throw new Error('Primary system Admin cannot be modified.');
      }

      const db = getActiveDb();
      if (grant) {
        const cleanPhone =
          targetPhone && VALIDATION_LIMITS.phonePattern.test(targetPhone.trim())
            ? targetPhone.trim().slice(0, 24)
            : '+255700000000';
        const adminPayload: Record<string, unknown> = {
          uid: targetUid,
          whatsapp: cleanPhone,
          grantedBy: firebaseUser.uid,
          createdAt: serverTimestamp(),
        };
        if (targetEmail?.trim()) adminPayload.email = targetEmail.trim().slice(0, 120);
        if (targetName?.trim()) adminPayload.displayName = targetName.trim().slice(0, 64);

        const userPatch = { role: 'admin', verified: true, updatedAt: serverTimestamp() };
        await setDoc(doc(db, 'admins', targetUid), adminPayload);
        await updateDoc(doc(db, 'users', targetUid), userPatch);
        void mirrorDocOps([
          { type: 'set', segments: ['admins', targetUid], data: adminPayload, merge: true },
          { type: 'update', segments: ['users', targetUid], data: userPatch },
        ]);
        await sendUserMessage({
          uid: targetUid,
          title: 'Admin Access Granted',
          body: 'You have been granted VieBet Admin Console access and Verified status.',
          kind: 'account',
        });
      } else {
        const userPatch = { role: 'user', updatedAt: serverTimestamp() };
        await deleteDoc(doc(db, 'admins', targetUid));
        await updateDoc(doc(db, 'users', targetUid), userPatch);
        void mirrorDocOps([
          { type: 'delete', segments: ['admins', targetUid] },
          { type: 'update', segments: ['users', targetUid], data: userPatch },
        ]);
        await sendUserMessage({
          uid: targetUid,
          title: 'Admin Access Revoked',
          body: 'Your VieBet Admin Console access has been revoked.',
          kind: 'account',
        });
      }

      const token = await getAuthToken();
      if (token) {
        void fetch('/api/admin/roles/invalidate', {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}` },
        }).catch(() => undefined);
      }
    },
    [firebaseUser, isAdmin, getAuthToken, sendUserMessage],
  );

  const sendAdminAnnouncement = useCallback(
    async ({
      targetUid = 'all',
      title,
      message,
    }: {
      targetUid?: string | 'all';
      title: string;
      message: string;
    }): Promise<number> => {
      if (!firebaseUser || !isAdmin) throw new Error('Admin access required.');
      const cleanTitle = title.trim().slice(0, 100);
      const cleanBody = message.trim().slice(0, 400);
      if (cleanTitle.length < 2 || cleanBody.length < 2) {
        throw new Error('Enter both an announcement title and message.');
      }

      if (targetUid !== 'all') {
        await sendUserMessage({
          uid: targetUid,
          title: cleanTitle,
          body: cleanBody,
          kind: 'announcement',
        });
        return 1;
      }

      const db = getActiveDb();
      const usersSnap = await getDocs(query(collection(db, 'users'), limit(500)));
      let count = 0;
      let batch = writeBatch(db);
      let inBatch = 0;
      const mirrorOps: Parameters<typeof mirrorDocOps>[0] = [];

      for (const uDoc of usersSnap.docs) {
        const notifId = makeId('ntf');
        const payload = {
          id: notifId,
          uid: uDoc.id,
          title: cleanTitle,
          body: cleanBody,
          kind: 'announcement',
          read: false,
          createdAt: serverTimestamp(),
        };
        batch.set(doc(db, 'notifications', notifId), payload);
        mirrorOps.push({ type: 'set', segments: ['notifications', notifId], data: payload, merge: true });
        count += 1;
        inBatch += 1;
        if (inBatch >= 400) {
          await batch.commit();
          batch = writeBatch(db);
          inBatch = 0;
        }
      }
      if (inBatch > 0) {
        await batch.commit();
      }
      if (mirrorOps.length > 0) void mirrorDocOps(mirrorOps);
      return count;
    },
    [firebaseUser, isAdmin, sendUserMessage],
  );

  const createJackpotPool = useCallback(
    async (
      title: string,
      entryFee: number,
      seedPool: number,
      matches: { matchId: string; label: string }[],
    ) => {
      if (!firebaseUser || !isAdmin) throw new Error('Admin access required.');
      const db = getActiveDb();
      const jpId = makeId('jp');
      const jpPayload = {
        id: jpId,
        title: title.trim().slice(0, 100),
        entryFee: Math.max(500, Math.round(entryFee)),
        pool: Math.max(1000, Math.round(seedPool)),
        status: 'open',
        matchIds: matches.map((m) => m.matchId),
        matchLabels: matches.map((m) => m.label),
        isPublic: true,
        createdAt: serverTimestamp(),
      };
      await setDoc(doc(db, 'jackpots', jpId), jpPayload);
      void mirrorDocOps([{ type: 'set', segments: ['jackpots', jpId], data: jpPayload, merge: true }]);
    },
    [firebaseUser, isAdmin],
  );

  const settleJackpotPool = useCallback(
    async (jackpot: JackpotPool, results: Record<string, '1' | 'X' | '2'>) => {
      if (!firebaseUser || !isAdmin) throw new Error('Admin access required.');
      const db = getActiveDb();
      const patch = { status: 'settled', results };
      await updateDoc(doc(db, 'jackpots', jackpot.id), patch);
      void mirrorDocOps([{ type: 'update', segments: ['jackpots', jackpot.id], data: patch }]);
    },
    [firebaseUser, isAdmin],
  );

  const setPredictorVisibility = useCallback(
    async (predictorPublic: boolean) => {
      if (!firebaseUser || !isAdmin) throw new Error('Admin access required.');
      const token = await getAuthToken();
      if (!token) throw new Error('Session expired.');

      const res = await fetch('/api/admin/predictor/visibility', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ predictorPublic }),
      });
      if (!res.ok) {
        const d = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(d.error || 'Failed to update predictor website visibility.');
      }

      const db = getActiveDb();
      const firestorePayload = {
        ...paymentSettings,
        id: 'payments',
        predictorPublic: Boolean(predictorPublic),
        balancePauseThreshold: paymentSettings.balancePauseThreshold ?? BALANCE_PAUSE_THRESHOLD,
        updatedBy: firebaseUser.uid,
        updatedAt: serverTimestamp(),
      };
      await setDoc(doc(db, 'platform_settings', 'payments'), firestorePayload).catch(() => undefined);
      void mirrorDocOps([
        { type: 'set', segments: ['platform_settings', 'payments'], data: firestorePayload, merge: true },
      ]);
      setPaymentSettings((prev) => ({
        ...prev,
        predictorPublic: Boolean(predictorPublic),
        updatedAt: Date.now(),
      }));
    },
    [firebaseUser, isAdmin, getAuthToken, paymentSettings],
  );

  const setUserBettingPause = useCallback(
    async ({
      targetUid,
      paused,
      exempt,
      reason,
    }: {
      targetUid: string;
      paused: boolean;
      exempt?: boolean;
      reason?: string;
    }) => {
      if (!firebaseUser || !isAdmin) throw new Error('Admin access required.');
      const db = getActiveDb();
      const privRef = doc(db, 'users', targetUid, 'private', 'info');
      const patch: Record<string, unknown> = {
        bettingPaused: paused,
        updatedAt: serverTimestamp(),
      };
      if (typeof exempt === 'boolean') {
        patch.highBalanceExempted = exempt;
        if (exempt) {
          patch.bettingPaused = false;
        }
      }
      await updateDoc(privRef, patch);
      void mirrorDocOps([
        { type: 'update', segments: ['users', targetUid, 'private', 'info'], data: patch },
      ]);
      await sendUserMessage({
        uid: targetUid,
        title: exempt
          ? '100M Betting Rule Exemption Granted'
          : paused
            ? 'Betting Paused (100M Balance Rule)'
            : 'Betting Resumed on Your Account',
        body:
          reason?.trim() ||
          (exempt
            ? 'An administrator exempted your existing high-balance account from the 100,000,000 TZS betting pause rule so you can keep playing freely.'
            : paused
              ? `Your account betting has been paused under the TSh ${balancePauseThreshold.toLocaleString()} balance rule. Withdraw funds to reduce your balance to or below TSh ${balancePauseThreshold.toLocaleString()} to resume (depositing will not unlock).`
              : 'Your account betting has been unlocked by an administrator. You can resume placing bets now.'),
        kind: 'account',
      });
    },
    [firebaseUser, isAdmin, balancePauseThreshold, sendUserMessage],
  );

  const bulkHandleHighBalanceUsers = useCallback(
    async (mode: 'pause_all' | 'exempt_all'): Promise<{ scanned: number; updated: number }> => {
      if (!firebaseUser || !isAdmin) throw new Error('Admin access required.');
      const db = getActiveDb();
      const usersSnap = await getDocs(query(collection(db, 'users'), limit(500)));
      let scanned = 0;
      let updated = 0;
      const mirrorOps: Parameters<typeof mirrorDocOps>[0] = [];
      for (const uDoc of usersSnap.docs) {
        const uid = uDoc.id;
        const privRef = doc(db, 'users', uid, 'private', 'info');
        const pSnap = await getDoc(privRef);
        if (!pSnap.exists()) continue;
        scanned += 1;
        const cur = pSnap.data() as UserPrivateInfo;
        const bal = (cur.cashBalance ?? 0) + (cur.bonusBalance ?? 0) + (cur.giftBalance ?? 0);
        if (bal <= balancePauseThreshold) continue;

        if (mode === 'pause_all') {
          if (cur.highBalanceExempted || cur.bettingPaused === true) continue;
          const patch = {
            bettingPaused: true,
            updatedAt: serverTimestamp(),
          };
          await updateDoc(privRef, patch);
          mirrorOps.push({ type: 'update', segments: ['users', uid, 'private', 'info'], data: patch });
          await sendUserMessage({
            uid,
            title: 'Betting Paused (100M Balance Rule)',
            body: `Your wallet holds TSh ${bal.toLocaleString()}, which exceeds our TSh ${balancePauseThreshold.toLocaleString()} balance rule. Withdraw funds to reduce your balance to or below TSh ${balancePauseThreshold.toLocaleString()} to resume betting (depositing will not unlock).`,
            kind: 'account',
          });
          updated += 1;
        } else {
          if (cur.highBalanceExempted && cur.bettingPaused === false) continue;
          const patch = {
            highBalanceExempted: true,
            bettingPaused: false,
            updatedAt: serverTimestamp(),
          };
          await updateDoc(privRef, patch);
          mirrorOps.push({ type: 'update', segments: ['users', uid, 'private', 'info'], data: patch });
          await sendUserMessage({
            uid,
            title: 'High-Balance Account Assisted & Unlocked',
            body: `Because your account held TSh ${bal.toLocaleString()} when the TSh ${balancePauseThreshold.toLocaleString()} rule took effect, an administrator granted exemption so you can continue betting without interruption.`,
            kind: 'account',
          });
          updated += 1;
        }
      }
      if (mirrorOps.length > 0) void mirrorDocOps(mirrorOps);
      return { scanned, updated };
    },
    [firebaseUser, isAdmin, balancePauseThreshold, sendUserMessage],
  );

  return (
    <AuthContext.Provider
      value={{
        firebaseUser,
        authReady,
        account,
        privateInfo,
        userPrefs,
        isAdmin,
        needsOnboarding,
        pendingRefCode,
        bets,
        deposits,
        withdrawals,
        transactions,
        crashBets,
        coinFlips,
        referrals,
        jackpots,
        jackpotEntries,
        notifications,
        paymentSettings,
        effectiveLimits,
        isBettingPausedByBalance,
        balancePauseReason,
        dualDbStatus,
        activeDbMode,
        signInSecondaryDb,
        authError,
        clearAuthError,
        signInWithGoogle,
        signOutUser,
        getAuthToken,
        completeRegistration,
        initMalipoDeposit,
        checkMalipoDepositStatus,
        requestWithdrawal,
        approveWithdrawal,
        rejectWithdrawal,
        updatePaymentSettings,
        placeSportsBet,
        settlePendingBets,
        reauditSettledBets,
        cashOutBet,
        placeCrashBet,
        cashoutCrashBet,
        markCrashBetLost,
        playCoinFlip,
        deductCasinoStake,
        creditCasinoPayout,
        enterJackpot,
        claimReferralRewards,
        markNotificationRead,
        markAllNotificationsRead,
        updateProfileInfo,
        updatePreferences,
        sendPasswordReset,
        seedInitialJackpots,
        sendGiftToUser,
        sendGiftToAllUsers,
        fetchUserBetsForAdmin,
        adjustUserBalance,
        setUserVerified,
        setUserAdminPower,
        sendAdminAnnouncement,
        createJackpotPool,
        settleJackpotPool,
        setPredictorVisibility,
        setUserBettingPause,
        bulkHandleHighBalanceUsers,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
