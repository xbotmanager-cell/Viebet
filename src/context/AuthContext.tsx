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
  buildCombinations,
  computeBetMetrics,
  computeVatBreakdown,
  getFirstDepositBonus,
  getWinBonusPercent,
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
  markAllNotificationsRead: () => Promise<void>;
  updateProfileInfo: (params: { displayName: string; phone: string }) => Promise<void>;
  updatePreferences: (patch: Partial<UserPreferences>) => Promise<void>;
  sendPasswordReset: () => Promise<void>;
  seedInitialJackpots: (upcomingMatches: { matchId: string; label: string }[]) => Promise<void>;
  sendGiftToUser: (targetUid: string, targetLabel: string, amount: number, note?: string) => Promise<void>;
  sendGiftToAllUsers: (amount: number, note?: string) => Promise<number>;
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
  const [jackpotEntries, setJackpotEntries] = useState<JackpotEntryRecord[]>([]);
  const [notifications, setNotifications] = useState<NotificationRecord[]>([]);
  const [paymentSettings, setPaymentSettings] = useState<PlatformPaymentSettings>(DEFAULT_PAYMENT_SETTINGS);
  const [authError, setAuthError] = useState<string | null>(null);

  const claimingDepositsRef = useRef(new Set<string>());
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

  // Public jackpots listener
  useEffect(() => {
    const q = query(collection(db, 'jackpots'), where('isPublic', '==', true));
    const unsub = onSnapshot(
      q,
      (snap) => {
        const rows = snap.docs.map((d) => d.data() as JackpotPool);
        rows.sort((a, b) => (a.status === b.status ? b.pool - a.pool : a.status === 'open' ? -1 : 1));
        setJackpots(rows);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'jackpots'),
    );
    return () => unsub();
  }, []);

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

  const isAdmin = Boolean(firebaseUser?.email === ADMIN_EMAIL && firebaseUser?.emailVerified);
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
    },
    [firebaseUser],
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
          `Black System Mode: Deposit ${effectiveLimits.blackSystemPct}% (TSh ${remaining.toLocaleString()} more needed) before withdrawing.`,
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
              `Black System Mode: Deposit ${effectiveLimits.blackSystemPct}% (TSh ${(required30 - currentBlackCredit).toLocaleString()} more needed) first.`,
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
          (err.message.includes('Insufficient') || err.message.includes('Black System'))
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

      const notifId = makeId('ntf');
      try {
        await setDoc(doc(db, 'notifications', notifId), {
          id: notifId,
          uid: firebaseUser.uid,
          title: 'Withdrawal Waiting Approval',
          body: `Malipo PayWay payout of TSh ${cleanAmount.toLocaleString()} to ${cleanPhone} is pending approval.`,
          kind: 'deposit',
          read: false,
          createdAt: serverTimestamp(),
        });
      } catch {
        // non-blocking
      }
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

        const notifId = makeId('ntf');
        await setDoc(doc(db, 'notifications', notifId), {
          id: notifId,
          uid: w.uid,
          title: 'Withdrawal Approved & Paid',
          body: `TSh ${w.amount.toLocaleString()} payout sent via Malipo PayWay to ${w.phone}.`,
          kind: 'deposit',
          read: false,
          createdAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `withdrawals/${w.id}`);
      }
    },
    [firebaseUser, isAdmin, writeTransaction],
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

        const notifId = makeId('ntf');
        await setDoc(doc(db, 'notifications', notifId), {
          id: notifId,
          uid: w.uid,
          title: 'Withdrawal Refunded',
          body: `TSh ${w.amount.toLocaleString()} returned to your Wallet (${note}).`,
          kind: 'deposit',
          read: false,
          createdAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `withdrawals/${w.id}`);
      }
    },
    [firebaseUser, isAdmin, writeTransaction],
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
    async (bet: BetRecord) => {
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
      await updateDoc(doc(db, 'public_tickets', bet.id), {
        status: bet.status,
        payout: bet.payout,
        cashedOutAmount: bet.cashedOutAmount ?? 0,
        partialCashoutTotal: bet.partialCashoutTotal ?? 0,
        stake: Math.max(100, bet.stake || 100),
        potentialPayout: bet.potentialPayout,
        selections: bet.selections,
        settledAt: serverTimestamp(),
      }).catch(() => undefined);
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
      if (selections.length === 0 || selections.length > 20) {
        throw new Error('Select 1 to 20 outcomes.');
      }
      const cleanStake = Math.round(stake);
      if (cleanStake < 100) throw new Error('Minimum stake is TSh 100.');
      if (betType === 'system' && selections.length < 3) {
        throw new Error('System bets require at least 3 selections.');
      }

      const metrics = computeBetMetrics(
        betType,
        cleanStake,
        selections.map((s) => s.odds),
        effectiveLimits.maxWinAmount,
      );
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
          potentialPayout: metrics.potentialPayout,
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
            potentialPayout: metrics.potentialPayout,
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
        potentialPayout: metrics.potentialPayout,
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
        potentialPayout: metrics.potentialPayout,
        status: 'pending',
        payout: 0,
        partialCashoutTotal: 0,
        cashoutCount: 0,
        selections: cleanSelections,
      };

      triggerCelebration({
        kind: 'bet_placed',
        title: 'Bet Placed Successfully!',
        subtitle: `Ticket ${betId} · Potential return TSh ${metrics.potentialPayout.toLocaleString()}`,
        amount: cleanStake,
      });

      return newBet;
    },
    [
      firebaseUser,
      privateInfo,
      effectiveLimits.maxWinAmount,
      deductWallet,
      creditWallet,
      getAuthToken,
      triggerCelebration,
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
      let anyLost = false;
      let effectiveOdds = 1;
      let wonCount = 0;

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
        const legRes = out.state ?? 'lost';
        if (legRes === 'lost') anyLost = true;
        else if (legRes === 'won') {
          effectiveOdds *= sel.odds;
          wonCount += 1;
        }
        return {
          ...sel,
          result: legRes,
          matchStatus: 'finished',
          liveScore: out.liveScore ?? out.score ?? sel.liveScore,
          clockLabel: 'FT',
        };
      });

      if (!allFinished) continue;

      let status: 'won' | 'lost' | 'void' = 'lost';
      let payout = 0;

      if (bet.betType === 'system' && updatedSelections.length >= 3) {
        const systemK = Math.max(2, updatedSelections.length - 1);
        const combos = buildCombinations(updatedSelections, systemK);
        const comboStake = bet.stake / Math.max(1, combos.length);
        let sysPayout = 0;
        let winningCombos = 0;
        for (const combo of combos) {
          if (combo.some((l) => l.result === 'lost')) continue;
          const comboMult = combo.reduce((acc, l) => acc * (l.result === 'void' ? 1 : l.odds), 1);
          sysPayout += comboStake * comboMult;
          winningCombos += 1;
        }
        if (winningCombos > 0) {
          status = 'won';
          payout = Math.min(
            effectiveLimits.maxWinAmount,
            computeVatBreakdown(bet.stake, Math.round(sysPayout)).netPayout,
          );
        }
      } else if (!anyLost) {
        if (wonCount === 0) {
          status = 'void';
          payout = bet.stake;
        } else {
          status = 'won';
          const winBonusPct = bet.betType === 'express' ? getWinBonusPercent(wonCount) : 0;
          const grossPayout = Math.round(bet.stake * effectiveOdds * (1 + winBonusPct / 100));
          payout = Math.min(
            effectiveLimits.maxWinAmount,
            computeVatBreakdown(bet.stake, grossPayout).netPayout,
          );
        }
      }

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
          }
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
  ]);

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

      return {
        approvedPayout,
        fullCashout,
        newRemainingStake,
        newPotentialPayout,
      };
    },
    [firebaseUser, privateInfo, getAuthToken, writeTransaction, triggerCelebration],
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
        }
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `crash_bets/${betId}`);
      }
    },
    [creditWallet, effectiveLimits.maxWinAmount, firebaseUser, writeTransaction],
  );

  const markCrashBetLost = useCallback(async (betId: string, crashPoint: number) => {
    try {
      await updateDoc(doc(db, 'crash_bets', betId), {
        status: 'crashed',
        crashPoint,
        payout: 0,
        settledAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `crash_bets/${betId}`);
    }
  }, []);

  const playCoinFlip = useCallback(
    async ({ choice, stake }: { choice: 'heads' | 'tails'; stake: number }) => {
      if (!firebaseUser || !privateInfo) throw new Error('Sign in to play Heads & Tails.');
      const cleanStake = Math.round(stake);
      if (cleanStake < 100 || cleanStake > MAX_DEPOSIT) {
        throw new Error('Stake must be between TSh 100 and TSh 2,000,000.');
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
        }
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `coin_flips/${betId}`);
      }
      return record;
    },
    [firebaseUser, privateInfo, effectiveLimits.maxWinAmount, deductWallet, creditWallet, writeTransaction],
  );

  const deductCasinoStake = useCallback(
    async (stake: number) => {
      if (!firebaseUser || !privateInfo) throw new Error('Sign in to play Casino.');
      const cleanStake = Math.round(stake);
      if (cleanStake < 100 || cleanStake > MAX_DEPOSIT) {
        throw new Error('Stake must be between TSh 100 and TSh 2,000,000.');
      }
      await deductWallet(cleanStake);
    },
    [firebaseUser, privateInfo, deductWallet],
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
    },
    [firebaseUser, privateInfo, effectiveLimits.maxWinAmount, creditWallet, writeTransaction],
  );

  const enterJackpot = useCallback(
    async ({ jackpot, picks }: { jackpot: JackpotPool; picks: Record<string, '1' | 'X' | '2'> }) => {
      if (!firebaseUser || !account || !privateInfo) throw new Error('Sign in to enter Jackpots.');
      if (Object.keys(picks).length !== jackpot.matchIds.length) {
        throw new Error('Pick 1, X, or 2 for every jackpot match.');
      }
      await deductWallet(jackpot.entryFee);
      const entryId = makeId('jpent');
      try {
        await setDoc(doc(db, 'jackpot_entries', entryId), {
          id: entryId,
          jackpotId: jackpot.id,
          uid: firebaseUser.uid,
          displayName: account.displayName,
          picks,
          entryFee: jackpot.entryFee,
          correct: 0,
          payout: 0,
          status: 'pending',
          createdAt: serverTimestamp(),
        });
        await updateDoc(doc(db, 'jackpots', jackpot.id), {
          pool: jackpot.pool + Math.round(jackpot.entryFee * 0.75),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `jackpot_entries/${entryId}`);
      }
    },
    [firebaseUser, account, privateInfo, deductWallet],
  );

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
    }
    return total;
  }, [firebaseUser, privateInfo, referrals, writeTransaction, triggerCelebration]);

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
    },
    [firebaseUser, account, privateInfo],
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
        cashOutBet,
        placeCrashBet,
        cashoutCrashBet,
        markCrashBetLost,
        playCoinFlip,
        deductCasinoStake,
        creditCasinoPayout,
        enterJackpot,
        claimReferralRewards,
        markAllNotificationsRead,
        updateProfileInfo,
        updatePreferences,
        sendPasswordReset,
        seedInitialJackpots,
        sendGiftToUser,
        sendGiftToAllUsers,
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
