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
  DEFAULT_PAYMENT_SETTINGS,
  MAX_DEPOSIT,
  OperationType,
  REFERRAL_REWARD_AMOUNT,
  TERMS_VERSION,
  VALIDATION_LIMITS,
  auth,
  db,
  getEffectiveLimits,
  googleProvider,
  handleFirestoreError,
} from '../lib/firebase';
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

  const claimingDepositsRef = useRef(new Set<string>());
  const autoAuditedIdsRef = useRef(new Set<string>());
  const reauditInFlightRef = useRef(false);
  const settlingJackpotEntriesRef = useRef(new Set<string>());
  const effectiveLimits = getEffectiveLimits(paymentSettings);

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
      try {
        await setDoc(doc(db, 'transactions', txId), payload);
      } catch {
        // non-blocking ledger log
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
      try {
        await setDoc(doc(db, 'notifications', notifId), {
          id: notifId,
          uid: params.uid,
          title: params.title.trim().slice(0, 100) || 'Account Notification',
          body: params.body.trim().slice(0, 400) || 'Event recorded on your VieBet account.',
          kind: params.kind,
          read: false,
          createdAt: serverTimestamp(),
        });
      } catch {
        // non-blocking message delivery
      }
    },
    [],
  );

  // Public jackpots listener + Daily Auto-Created Jackpots sync
  useEffect(() => {
    const q = query(collection(db, 'jackpots'), where('isPublic', '==', true));
    const unsub = onSnapshot(
      q,
      (snap) => {
        const rows = snap.docs.map((d) => d.data() as JackpotPool);
        setFirestoreJackpots(rows);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'jackpots'),
    );
    return () => unsub();
  }, []);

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
  }, []);

  // Authenticated user data listeners
  useEffect(() => {
    if (!authReady || !firebaseUser) return;
    const uid = firebaseUser.uid;
    const unsubs: (() => void)[] = [];

    unsubs.push(
      onSnapshot(
        doc(db, 'users', uid),
        (snap) => {
          setAccount(snap.exists() ? (snap.data() as UserAccount) : null);
          setProfileChecked(true);
        },
        (err) => handleFirestoreError(err, OperationType.GET, `users/${uid}`),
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
            setPrivateInfo(null);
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
            void updateDoc(doc(db, 'users', uid, 'private', 'info'), {
              cashBalance: unified,
              bonusBalance: 0,
              giftBalance: 0,
              wageringRequired: 0,
              updatedAt: serverTimestamp(),
            }).catch(() => undefined);
          } else {
            setPrivateInfo(data);
          }
        },
        (err) => handleFirestoreError(err, OperationType.GET, `users/${uid}/private/info`),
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
        query(collection(db, 'bets'), where('uid', '==', uid)),
        (snap) => {
          const list = snap.docs.map((d) => d.data() as BetRecord);
          list.sort((a, b) => String(b.id).localeCompare(String(a.id)));
          setBets(list);
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'bets'),
      ),
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'deposits'), where('uid', '==', uid)),
        (snap) => {
          const list = snap.docs.map((d) => d.data() as DepositRecord);
          list.sort((a, b) => String(b.id).localeCompare(String(a.id)));
          setDeposits(list);
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'deposits'),
      ),
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'withdrawals'), where('uid', '==', uid)),
        (snap) => {
          const list = snap.docs.map((d) => d.data() as WithdrawalRecord);
          list.sort((a, b) => String(b.id).localeCompare(String(a.id)));
          setWithdrawals(list);
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'withdrawals'),
      ),
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'transactions'), where('uid', '==', uid)),
        (snap) => {
          const list = snap.docs.map((d) => d.data() as TransactionRecord);
          list.sort((a, b) => String(b.id).localeCompare(String(a.id)));
          setTransactions(list);
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'transactions'),
      ),
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'crash_bets'), where('uid', '==', uid)),
        (snap) => {
          const list = snap.docs.map((d) => d.data() as CrashBetRecord);
          list.sort((a, b) => b.roundId - a.roundId || String(b.id).localeCompare(String(a.id)));
          setCrashBets(list);
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'crash_bets'),
      ),
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'coin_flips'), where('uid', '==', uid)),
        (snap) => {
          const list = snap.docs.map((d) => d.data() as CoinFlipBetRecord);
          list.sort((a, b) => String(b.id).localeCompare(String(a.id)));
          setCoinFlips(list);
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'coin_flips'),
      ),
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'referrals'), where('referrerUid', '==', uid)),
        (snap) => {
          setReferrals(snap.docs.map((d) => d.data() as ReferralRecord));
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'referrals'),
      ),
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'jackpot_entries'), where('uid', '==', uid)),
        (snap) => {
          setJackpotEntries(snap.docs.map((d) => d.data() as JackpotEntryRecord));
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'jackpot_entries'),
      ),
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'notifications'), where('uid', '==', uid)),
        (snap) => {
          const list = snap.docs.map((d) => d.data() as NotificationRecord);
          list.sort((a, b) => String(b.id).localeCompare(String(a.id)));
          setNotifications(list);
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'notifications'),
      ),
    );

    return () => unsubs.forEach((fn) => fn());
  }, [authReady, firebaseUser, setThemePref, setSoundEnabled]);

  const isAdmin = Boolean(
    firebaseUser?.emailVerified &&
      (firebaseUser.email === ADMIN_EMAIL || hasAdminDoc),
  );
  const needsOnboarding = Boolean(firebaseUser && profileChecked && (!account || !privateInfo));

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

      let referrerUid = '';
      let matchedRefCode = '';
      if (cleanInputRef && cleanInputRef !== myRefCode) {
        try {
          const refSnap = await getDoc(doc(db, 'referral_codes', cleanInputRef));
          if (refSnap.exists()) {
            const refData = refSnap.data() as { ownerUid: string; code: string };
            if (refData.ownerUid !== uid) {
              referrerUid = refData.ownerUid;
              matchedRefCode = refData.code;
            }
          }
        } catch (err) {
          handleFirestoreError(err, OperationType.GET, `referral_codes/${cleanInputRef}`);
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

      try {
        await setDoc(doc(db, 'users', uid), userPayload);
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `users/${uid}`);
      }

      try {
        await setDoc(doc(db, 'users', uid, 'private', 'info'), {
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
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `users/${uid}/private/info`);
      }

      try {
        await setDoc(doc(db, 'users', uid, 'private', 'prefs'), {
          uid,
          ...DEFAULT_PREFS,
          updatedAt: serverTimestamp(),
        });
      } catch {
        // optional
      }

      try {
        await setDoc(doc(db, 'referral_codes', myRefCode), {
          code: myRefCode,
          ownerUid: uid,
          ownerName: cleanName,
          isPublic: true,
          createdAt: serverTimestamp(),
        });
      } catch {
        // Ignore duplicate referral code
      }

      if (referrerUid && matchedRefCode) {
        const refId = makeId('ref');
        try {
          await setDoc(doc(db, 'referrals', refId), {
            id: refId,
            referrerUid,
            referrerCode: matchedRefCode,
            referredUid: uid,
            referredName: cleanName,
            status: 'pending',
            rewardAmount: REFERRAL_REWARD_AMOUNT,
            createdAt: serverTimestamp(),
          });
        } catch (err) {
          handleFirestoreError(err, OperationType.CREATE, `referrals/${refId}`);
        }
      }

      await sendUserMessage({
        uid,
        title: 'Welcome to VieBet!',
        body: `Hi ${cleanName}, your account is active with Referral Code ${myRefCode}. Every bet, deposit, gift & announcement appears here in Messages.`,
        kind: 'account',
      });
    },
    [firebaseUser, sendUserMessage],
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
      try {
        await setDoc(doc(db, 'deposits', depId), {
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
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `deposits/${depId}`);
      }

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

      if (data.status === 'failed' && deposit.status === 'pending') {
        await updateDoc(doc(db, 'deposits', deposit.id), {
          status: 'failed',
          failureReason: data.failureReason || 'Payment failed or expired.',
          updatedAt: serverTimestamp(),
        }).catch(() => undefined);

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
            const nextBlackCredit = effectiveLimits.blackSystemEnabled
              ? Math.max((pCur.blackSystemCredit ?? 0) + deposit.amount, claimData.blackSystemCredit ?? 0)
              : (pCur.blackSystemCredit ?? 0);

            tx.update(depRef, {
              status: 'successful',
              malipopayRef: data.malipopayRef || txRef,
              creditClaimed: true,
              updatedAt: serverTimestamp(),
            });
            tx.update(privRef, {
              cashBalance: currentAvail + deposit.amount + grantedBonus,
              bonusBalance: 0,
              giftBalance: 0,
              wageringRequired: 0,
              firstDepositClaimed: true,
              totalDeposited: (pCur.totalDeposited ?? 0) + deposit.amount,
              blackSystemCredit: nextBlackCredit,
              updatedAt: serverTimestamp(),
            });
          });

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

          tx.update(privRef, {
            cashBalance: avail - cleanAmount,
            bonusBalance: 0,
            giftBalance: 0,
            blackSystemCredit: required30 > 0 ? Math.max(0, currentBlackCredit - required30) : currentBlackCredit,
            updatedAt: serverTimestamp(),
          });
          tx.set(doc(db, 'withdrawals', wId), {
            id: wId,
            uid: firebaseUser.uid,
            displayName: account.displayName.slice(0, 64),
            amount: cleanAmount,
            method: 'Malipo PayWay',
            phone: cleanPhone,
            malipopayRef: initData.txRef,
            status: 'pending',
            createdAt: serverTimestamp(),
          });
        });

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
      getAuthToken,
      writeTransaction,
      sendUserMessage,
    ],
  );

  const approveWithdrawal = useCallback(
    async (w: WithdrawalRecord, adminNote?: string) => {
      if (!firebaseUser || !isAdmin) throw new Error('Admin access required.');
      const note = adminNote?.trim().slice(0, VALIDATION_LIMITS.noteMax) || 'Paid via Malipo PayWay.';
      const targetRef = w.malipopayRef || w.id;
      try {
        await updateDoc(doc(db, 'withdrawals', w.id), {
          status: 'approved',
          adminNote: note,
          processedAt: serverTimestamp(),
        });

        // Update original pending withdrawal transaction(s) in-place so Statements reflect 'approved'
        let updatedExisting = false;
        try {
          const txSnap = await getDocs(query(collection(db, 'transactions'), where('uid', '==', w.uid)));
          for (const d of txSnap.docs) {
            const txData = d.data() as TransactionRecord;
            if (
              txData.type === 'withdrawal' &&
              txData.status === 'pending' &&
              (txData.reference === targetRef || txData.reference === w.id)
            ) {
              await updateDoc(doc(db, 'transactions', d.id), {
                status: 'approved',
                title: 'Withdrawal Approved & Paid',
                detail: note,
              });
              updatedExisting = true;
            }
          }
        } catch {
          // fallback to writing an approved entry if lookup fails
        }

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
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `withdrawals/${w.id}`);
      }
    },
    [firebaseUser, isAdmin, writeTransaction, sendUserMessage],
  );

  const rejectWithdrawal = useCallback(
    async (w: WithdrawalRecord, adminNote?: string) => {
      if (!firebaseUser || !isAdmin) throw new Error('Admin access required.');
      const note = adminNote?.trim().slice(0, VALIDATION_LIMITS.noteMax) || 'Returned to Wallet.';
      const targetRef = w.malipopayRef || w.id;
      try {
        await runTransaction(db, async (tx) => {
          const privRef = doc(db, 'users', w.uid, 'private', 'info');
          const pSnap = await tx.get(privRef);
          if (pSnap.exists()) {
            const cur = pSnap.data() as UserPrivateInfo;
            tx.update(privRef, {
              cashBalance: (cur.cashBalance ?? 0) + w.amount,
              updatedAt: serverTimestamp(),
            });
          }
          tx.update(doc(db, 'withdrawals', w.id), {
            status: 'rejected',
            adminNote: note,
            processedAt: serverTimestamp(),
          });
        });

        let updatedExisting = false;
        try {
          const txSnap = await getDocs(query(collection(db, 'transactions'), where('uid', '==', w.uid)));
          for (const d of txSnap.docs) {
            const txData = d.data() as TransactionRecord;
            if (
              txData.type === 'withdrawal' &&
              txData.status === 'pending' &&
              (txData.reference === targetRef || txData.reference === w.id)
            ) {
              await updateDoc(doc(db, 'transactions', d.id), {
                status: 'rejected',
                title: 'Withdrawal Refunded to Wallet',
                detail: note,
              });
              updatedExisting = true;
            }
          }
        } catch {
          // fallback below
        }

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
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `withdrawals/${w.id}`);
      }
    },
    [firebaseUser, isAdmin, writeTransaction, sendUserMessage],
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
        updatedBy: firebaseUser.uid,
        updatedAt: serverTimestamp(),
      };

      try {
        await setDoc(doc(db, 'platform_settings', 'payments'), firestorePayload);
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, 'platform_settings/payments');
      }

      setPaymentSettings({
        ...firestorePayload,
        updatedAt: Date.now(),
      });
    },
    [firebaseUser, isAdmin, getAuthToken],
  );

  const deductWallet = useCallback(
    async (stake: number) => {
      if (!firebaseUser) throw new Error('Account not ready.');
      await runTransaction(db, async (tx) => {
        const privRef = doc(db, 'users', firebaseUser.uid, 'private', 'info');
        const snap = await tx.get(privRef);
        if (!snap.exists()) throw new Error('Wallet unavailable.');
        const cur = snap.data() as UserPrivateInfo;
        const totalAvail = (cur.cashBalance ?? 0) + (cur.bonusBalance ?? 0) + (cur.giftBalance ?? 0);
        if (totalAvail < stake) {
          throw new Error('Insufficient wallet balance.');
        }
        tx.update(privRef, {
          cashBalance: totalAvail - stake,
          bonusBalance: 0,
          giftBalance: 0,
          wageringRequired: 0,
          wageringProgress: (cur.wageringProgress ?? 0) + stake,
          updatedAt: serverTimestamp(),
        });
      });
    },
    [firebaseUser],
  );

  const creditWallet = useCallback(
    async (payout: number, countAsWin = true) => {
      if (!firebaseUser || payout <= 0) return;
      await runTransaction(db, async (tx) => {
        const privRef = doc(db, 'users', firebaseUser.uid, 'private', 'info');
        const snap = await tx.get(privRef);
        if (!snap.exists()) return;
        const cur = snap.data() as UserPrivateInfo;
        const unified = (cur.cashBalance ?? 0) + (cur.bonusBalance ?? 0) + (cur.giftBalance ?? 0);
        tx.update(privRef, {
          cashBalance: unified + payout,
          bonusBalance: 0,
          giftBalance: 0,
          totalWon: countAsWin ? (cur.totalWon ?? 0) + payout : (cur.totalWon ?? 0),
          updatedAt: serverTimestamp(),
        });
      });
    },
    [firebaseUser],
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
      await updateDoc(doc(db, 'public_tickets', bet.id), patch).catch(() => undefined);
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

      try {
        await setDoc(doc(db, 'bets', betId), {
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
        });
      } catch (err) {
        await creditWallet(cleanStake, false);
        handleFirestoreError(err, OperationType.CREATE, 'bets');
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

      void setDoc(doc(db, 'public_tickets', betId), {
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
      }).catch(() => undefined);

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
      };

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
      effectiveLimits.maxWinAmount,
      effectiveLimits.maxBetAmount,
      deductWallet,
      creditWallet,
      getAuthToken,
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
        await runTransaction(db, async (tx) => {
          const betRef = doc(db, 'bets', bet.id);
          const snap = await tx.get(betRef);
          if (!snap.exists() || (snap.data() as BetRecord).status !== 'pending') return;
          tx.update(betRef, {
            status,
            payout,
            selections: updatedSelections,
            settledAt: serverTimestamp(),
          });
          settledNow = true;
        });

        if (!settledNow) continue;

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

        let targetBets: BetRecord[] = [];
        if (scope === 'all') {
          const allSnap = await getDocs(collection(db, 'bets'));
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

              tx.update(betRef, {
                status: fix.newStatus,
                payout: finalPayout,
                selections: cleanSelections,
                previousStatus: liveBet.status,
                previousPayout: livePayout,
                reauditedAt: serverTimestamp(),
                settledAt: liveBet.settledAt ?? serverTimestamp(),
              });

              if (credited > 0 && privSnap.exists()) {
                const cur = privSnap.data() as UserPrivateInfo;
                if (targetUid === firebaseUser.uid) {
                  const unified =
                    (cur.cashBalance ?? 0) + (cur.bonusBalance ?? 0) + (cur.giftBalance ?? 0);
                  tx.update(privRef, {
                    cashBalance: unified + credited,
                    bonusBalance: 0,
                    giftBalance: 0,
                    totalWon: (cur.totalWon ?? 0) + (fix.newStatus === 'won' ? credited : 0),
                    updatedAt: serverTimestamp(),
                  });
                } else {
                  tx.update(privRef, {
                    cashBalance: (cur.cashBalance ?? 0) + credited,
                    totalWon: (cur.totalWon ?? 0) + (fix.newStatus === 'won' ? credited : 0),
                    updatedAt: serverTimestamp(),
                  });
                }
              }

              applied = true;
            });
          } catch (err) {
            handleFirestoreError(err, OperationType.UPDATE, `bets/${fix.betId}`);
          }

          if (!applied) continue;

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
            await setDoc(doc(db, 'notifications', notifId), {
              id: notifId,
              uid: targetUid,
              title: 'Bet Corrected & Credited',
              body: `Ticket ${fix.betId} was re-audited and credited +TSh ${txCredited.toLocaleString()} to your wallet.`,
              kind: 'bet',
              read: false,
              createdAt: serverTimestamp(),
            }).catch(() => undefined);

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

        tx.update(privRef, {
          cashBalance: unified + approvedPayout,
          bonusBalance: 0,
          giftBalance: 0,
          totalWon: (curPriv.totalWon ?? 0) + approvedPayout,
          updatedAt: serverTimestamp(),
        });

        if (fullCashout) {
          tx.update(betRef, {
            status: 'cashed_out',
            payout: nextPartialTotal,
            cashedOutAmount: nextPartialTotal,
            partialCashoutTotal: nextPartialTotal,
            cashoutCount: nextCount,
            cashedOutAt: serverTimestamp(),
            settledAt: serverTimestamp(),
          });
        } else {
          tx.update(betRef, {
            stake: Math.max(100, newRemainingStake),
            originalStake: curBet.originalStake ?? curBet.stake,
            potentialPayout: newPotentialPayout,
            partialCashoutTotal: nextPartialTotal,
            cashoutCount: nextCount,
            cashedOutAt: serverTimestamp(),
          });
        }
      });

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

      await updateDoc(doc(db, 'public_tickets', bet.id), {
        status: fullCashout ? 'cashed_out' : 'pending',
        payout: fullCashout ? nextPartialTotal : 0,
        cashedOutAmount: fullCashout ? nextPartialTotal : 0,
        partialCashoutTotal: nextPartialTotal,
        stake: fullCashout ? Math.max(100, bet.originalStake ?? bet.stake) : Math.max(100, newRemainingStake),
        potentialPayout: fullCashout ? bet.potentialPayout : newPotentialPayout,
        ...(fullCashout ? { settledAt: serverTimestamp() } : {}),
      }).catch(() => undefined);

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
    [firebaseUser, privateInfo, getAuthToken, writeTransaction, triggerCelebration, sendUserMessage],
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

      try {
        await setDoc(doc(db, 'crash_bets', betId), payload);
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `crash_bets/${betId}`);
      }
      return betId;
    },
    [firebaseUser, privateInfo, deductWallet],
  );

  const cashoutCrashBet = useCallback(
    async (betId: string, multiplier: number, payout: number) => {
      const cappedPayout = Math.min(effectiveLimits.maxWinAmount, Math.max(0, Math.round(payout)));
      try {
        await updateDoc(doc(db, 'crash_bets', betId), {
          status: 'cashed_out',
          cashoutMultiplier: multiplier,
          payout: cappedPayout,
          settledAt: serverTimestamp(),
        });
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
      try {
        await updateDoc(doc(db, 'crash_bets', betId), {
          status: 'crashed',
          crashPoint,
          payout: 0,
          settledAt: serverTimestamp(),
        });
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

      try {
        await setDoc(doc(db, 'coin_flips', betId), {
          ...record,
          createdAt: serverTimestamp(),
        });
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
      const cleanStake = Math.round(stake);
      if (cleanStake < 100 || cleanStake > effectiveLimits.maxBetAmount) {
        throw new Error(`Dau lazima liwe kati ya TSh 100 na TSh ${effectiveLimits.maxBetAmount.toLocaleString()}.`);
      }
      await deductWallet(cleanStake);
    },
    [firebaseUser, privateInfo, effectiveLimits.maxBetAmount, deductWallet],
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
      if (jackpot.status !== 'open') {
        throw new Error('This jackpot pool is already settled.');
      }
      if (Object.keys(picks).length !== jackpot.matchIds.length) {
        throw new Error('Pick 1, X, or 2 for every jackpot match.');
      }
      await deductWallet(jackpot.entryFee);
      const entryId = makeId('jpent');
      const poolDelta = Math.round(jackpot.entryFee * 0.75);
      const jpRef = doc(db, 'jackpots', jackpot.id);

      try {
        const existingJpSnap = await getDoc(jpRef);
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
        } else {
          const curPool = Number((existingJpSnap.data() as JackpotPool).pool || jackpot.pool);
          await updateDoc(jpRef, {
            pool: curPool + poolDelta,
          });
        }

        await setDoc(doc(db, 'jackpot_entries', entryId), {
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
        });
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
    [firebaseUser, account, privateInfo, deductWallet, creditWallet, sendUserMessage],
  );

  // Auto-settle pending Jackpot entries once daily/custom jackpots reach settled status with official results
  useEffect(() => {
    if (!authReady || !firebaseUser || !privateInfo || jackpots.length === 0) return;

    // If Admin is signed in and a daily server jackpot settled while its Firestore mirror is still open, sync it
    if (isAdmin) {
      for (const fsJp of firestoreJackpots) {
        if (fsJp.status === 'open') {
          const serverMatch = dailyServerJackpots.find(
            (s) => s.id === fsJp.id && s.status === 'settled' && s.results,
          );
          if (serverMatch?.results) {
            void updateDoc(doc(db, 'jackpots', fsJp.id), {
              status: 'settled',
              results: serverMatch.results,
            }).catch(() => undefined);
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
          await runTransaction(db, async (tx) => {
            const entRef = doc(db, 'jackpot_entries', entry.id);
            const snap = await tx.get(entRef);
            if (!snap.exists() || (snap.data() as JackpotEntryRecord).status !== 'pending') return;
            tx.update(entRef, {
              correct: correctCount,
              payout,
              status: 'settled',
            });
            settledNow = true;
          });

          if (!settledNow) return;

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

    let total = 0;
    for (const r of claimable) {
      try {
        await updateDoc(doc(db, 'referrals', r.id), {
          status: 'rewarded',
          rewardAmount: REFERRAL_REWARD_AMOUNT,
        });
        total += REFERRAL_REWARD_AMOUNT;
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `referrals/${r.id}`);
      }
    }

    if (total > 0) {
      await runTransaction(db, async (tx) => {
        const privRef = doc(db, 'users', firebaseUser.uid, 'private', 'info');
        const snap = await tx.get(privRef);
        if (!snap.exists()) return;
        const cur = snap.data() as UserPrivateInfo;
        const unified = (cur.cashBalance ?? 0) + (cur.bonusBalance ?? 0) + (cur.giftBalance ?? 0);
        tx.update(privRef, {
          cashBalance: unified + total,
          bonusBalance: 0,
          giftBalance: 0,
          referralEarnings: (cur.referralEarnings ?? 0) + total,
          updatedAt: serverTimestamp(),
        });
      });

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
  }, [firebaseUser, privateInfo, referrals, writeTransaction, triggerCelebration, sendUserMessage]);

  const markNotificationRead = useCallback(async (notifId: string) => {
    await updateDoc(doc(db, 'notifications', notifId), { read: true }).catch(() => undefined);
  }, []);

  const markAllNotificationsRead = useCallback(async () => {
    const unread = notifications.filter((n) => !n.read);
    await Promise.all(
      unread.map((n) => updateDoc(doc(db, 'notifications', n.id), { read: true }).catch(() => undefined)),
    );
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

      await updateDoc(doc(db, 'users', firebaseUser.uid), {
        displayName: cleanName,
        updatedAt: serverTimestamp(),
      });
      await updateDoc(doc(db, 'users', firebaseUser.uid, 'private', 'info'), {
        phone: cleanPhone,
        updatedAt: serverTimestamp(),
      });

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
      await setDoc(doc(db, 'users', firebaseUser.uid, 'private', 'prefs'), {
        uid: firebaseUser.uid,
        theme: next.theme,
        soundEnabled: next.soundEnabled,
        notifBets: next.notifBets,
        notifPayments: next.notifPayments,
        notifPromos: next.notifPromos,
        updatedAt: serverTimestamp(),
      }).catch(() => undefined);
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

      for (const p of pools) {
        if (p.slice.length < 4) continue;
        try {
          await setDoc(doc(db, 'jackpots', p.id), {
            id: p.id,
            title: p.title,
            entryFee: p.entryFee,
            pool: p.pool,
            status: 'open',
            matchIds: p.slice.map((m) => m.matchId),
            matchLabels: p.slice.map((m) => m.label),
            isPublic: true,
            createdAt: serverTimestamp(),
          });
        } catch {
          // Ignore duplicate seed
        }
      }
    },
    [firebaseUser, jackpots.length],
  );

  const sendGiftToUser = useCallback(
    async (targetUid: string, targetLabel: string, amount: number, note?: string) => {
      if (!firebaseUser || !isAdmin) throw new Error('Admin access required.');
      const cleanAmt = Math.round(amount);
      if (cleanAmt < 100 || cleanAmt > 10_000_000) throw new Error('Gift must be TSh 100 - 10,000,000.');

      const privRef = doc(db, 'users', targetUid, 'private', 'info');
      const snap = await getDoc(privRef);
      if (!snap.exists()) throw new Error('Target user private wallet not found.');
      const cur = snap.data() as UserPrivateInfo;

      await updateDoc(privRef, {
        cashBalance: (cur.cashBalance ?? 0) + cleanAmt,
        updatedAt: serverTimestamp(),
      });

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
      await setDoc(doc(db, 'notifications', notifId), {
        id: notifId,
        uid: targetUid,
        title: 'Admin Gift Credited',
        body: `You received +TSh ${cleanAmt.toLocaleString()} into your Wallet${note?.trim() ? `: ${note.trim()}` : '.'}`,
        kind: 'gift',
        read: false,
        createdAt: serverTimestamp(),
      });
    },
    [firebaseUser, isAdmin, writeTransaction],
  );

  const sendGiftToAllUsers = useCallback(
    async (amount: number, note?: string) => {
      if (!firebaseUser || !isAdmin) throw new Error('Admin access required.');
      const cleanAmt = Math.round(amount);
      if (cleanAmt < 100 || cleanAmt > 10_000_000) throw new Error('Gift must be TSh 100 - 10,000,000.');

      const usersSnap = await getDocs(collection(db, 'users'));
      let creditedCount = 0;

      for (const uDoc of usersSnap.docs) {
        const uid = uDoc.id;
        const privRef = doc(db, 'users', uid, 'private', 'info');
        const pSnap = await getDoc(privRef);
        if (!pSnap.exists()) continue;
        const cur = pSnap.data() as UserPrivateInfo;
        const batch = writeBatch(db);
        batch.update(privRef, {
          cashBalance: (cur.cashBalance ?? 0) + cleanAmt,
          updatedAt: serverTimestamp(),
        });
        const notifId = makeId('ntf');
        batch.set(doc(db, 'notifications', notifId), {
          id: notifId,
          uid,
          title: 'Platform Gift Drop',
          body: `All-user gift credited: +TSh ${cleanAmt.toLocaleString()} into your Wallet${note?.trim() ? ` — ${note.trim()}` : ''}`,
          kind: 'gift',
          read: false,
          createdAt: serverTimestamp(),
        });
        const txId = makeId('tx');
        batch.set(doc(db, 'transactions', txId), {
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
        });
        await batch.commit();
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

      return creditedCount;
    },
    [firebaseUser, isAdmin],
  );

  const fetchUserBetsForAdmin = useCallback(
    async (targetUid: string): Promise<BetRecord[]> => {
      if (!firebaseUser || !isAdmin) throw new Error('Admin access required.');
      const snap = await getDocs(query(collection(db, 'bets'), where('uid', '==', targetUid)));
      const list = snap.docs.map((d) => d.data() as BetRecord);
      list.sort((a, b) => String(b.id).localeCompare(String(a.id)));
      return list;
    },
    [firebaseUser, isAdmin],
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

      let nextCash = 0;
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
        tx.update(privRef, {
          cashBalance: nextCash,
          updatedAt: serverTimestamp(),
        });
      });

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
    [firebaseUser, isAdmin, writeTransaction, sendUserMessage],
  );

  const setUserVerified = useCallback(
    async ({ targetUid, verified }: { targetUid: string; verified: boolean }) => {
      if (!firebaseUser || !isAdmin) throw new Error('Admin access required.');
      await updateDoc(doc(db, 'users', targetUid), {
        verified,
        updatedAt: serverTimestamp(),
      });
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

        await setDoc(doc(db, 'admins', targetUid), adminPayload);
        await updateDoc(doc(db, 'users', targetUid), {
          role: 'admin',
          verified: true,
          updatedAt: serverTimestamp(),
        });
        await sendUserMessage({
          uid: targetUid,
          title: 'Admin Access Granted',
          body: 'You have been granted VieBet Admin Console access and Verified status.',
          kind: 'account',
        });
      } else {
        await deleteDoc(doc(db, 'admins', targetUid));
        await updateDoc(doc(db, 'users', targetUid), {
          role: 'user',
          updatedAt: serverTimestamp(),
        });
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

      const usersSnap = await getDocs(collection(db, 'users'));
      let count = 0;
      let batch = writeBatch(db);
      let inBatch = 0;

      for (const uDoc of usersSnap.docs) {
        const notifId = makeId('ntf');
        batch.set(doc(db, 'notifications', notifId), {
          id: notifId,
          uid: uDoc.id,
          title: cleanTitle,
          body: cleanBody,
          kind: 'announcement',
          read: false,
          createdAt: serverTimestamp(),
        });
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
      const jpId = makeId('jp');
      await setDoc(doc(db, 'jackpots', jpId), {
        id: jpId,
        title: title.trim().slice(0, 100),
        entryFee: Math.max(500, Math.round(entryFee)),
        pool: Math.max(1000, Math.round(seedPool)),
        status: 'open',
        matchIds: matches.map((m) => m.matchId),
        matchLabels: matches.map((m) => m.label),
        isPublic: true,
        createdAt: serverTimestamp(),
      });
    },
    [firebaseUser, isAdmin],
  );

  const settleJackpotPool = useCallback(
    async (jackpot: JackpotPool, results: Record<string, '1' | 'X' | '2'>) => {
      if (!firebaseUser || !isAdmin) throw new Error('Admin access required.');
      await updateDoc(doc(db, 'jackpots', jackpot.id), {
        status: 'settled',
        results,
      });
    },
    [firebaseUser, isAdmin],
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
