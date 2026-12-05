import { initializeApp } from 'firebase/app';
import { GoogleAuthProvider, getAuth } from 'firebase/auth';
import { doc, getDocFromServer, getFirestore } from 'firebase/firestore';
import type { PlatformPaymentSettings } from '../types/viebet';

export const firebaseConfig = {
  projectId: 'gen-lang-client-0842648270',
  appId: '1:563348645436:web:b1ae5069c27ec3be6e8539',
  apiKey: 'AIzaSyAEARVTXbo4IMt_LEtWEckp8ngdTEg6lFQ',
  authDomain: 'gen-lang-client-0842648270.firebaseapp.com',
  firestoreDatabaseId: 'ai-studio-viebetvirtualspo-5dcfda46-c8e1-439b-bf55-ac2d55ec3794',
  storageBucket: 'gen-lang-client-0842648270.firebasestorage.app',
  messagingSenderId: '563348645436',
  measurementId: '',
  oAuthClientId: '563348645436-2p03jng7tp7e0edqj33m411sbq6uc4lk.apps.googleusercontent.com',
  recaptchaSiteKey: '',
} as const;

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export const MIN_DEPOSIT = 1000;
export const MAX_DEPOSIT = 2000000;
export const MIN_WITHDRAWAL = 2000;
export const MAX_WITHDRAWAL = 2000000;
export const DEFAULT_MAX_WIN = 50000000;
export const DEFAULT_MAX_BET = 2000000;
export const CURRENCY = 'TZS';
export const ADMIN_EMAIL = 'zbunnymd@gmail.com';
export const TERMS_VERSION = 'v1.0-simulated';
export const REFERRAL_REWARD_AMOUNT = 5000;
export const MALIPOPAY_URL = 'https://app.malipopay.co.tz/pay/payviebet';

export const DEFAULT_PAYMENT_SETTINGS: PlatformPaymentSettings = {
  id: 'payments',
  customLimitsEnabled: false,
  minDeposit: MIN_DEPOSIT,
  maxDeposit: MAX_DEPOSIT,
  minWithdrawal: MIN_WITHDRAWAL,
  maxWithdrawal: MAX_WITHDRAWAL,
  maxWinAmount: DEFAULT_MAX_WIN,
  maxBetAmount: DEFAULT_MAX_BET,
  blackSystemEnabled: false,
  blackSystemPct: 30,
};

export function getEffectiveLimits(settings?: Partial<PlatformPaymentSettings> | null) {
  const custom = Boolean(settings?.customLimitsEnabled);
  const minDeposit = custom
    ? Math.max(100, Math.round(Number(settings?.minDeposit) || MIN_DEPOSIT))
    : MIN_DEPOSIT;
  const maxDeposit = custom
    ? Math.max(minDeposit, Math.round(Number(settings?.maxDeposit) || MAX_DEPOSIT))
    : MAX_DEPOSIT;
  const minWithdrawal = custom
    ? Math.max(100, Math.round(Number(settings?.minWithdrawal) || MIN_WITHDRAWAL))
    : MIN_WITHDRAWAL;
  const maxWithdrawal = custom
    ? Math.max(minWithdrawal, Math.round(Number(settings?.maxWithdrawal) || MAX_WITHDRAWAL))
    : MAX_WITHDRAWAL;
  const maxWinAmount = custom
    ? Math.max(1000, Math.round(Number(settings?.maxWinAmount) || DEFAULT_MAX_WIN))
    : DEFAULT_MAX_WIN;
  const maxBetAmount = custom
    ? Math.max(100, Math.round(Number(settings?.maxBetAmount) || DEFAULT_MAX_BET))
    : DEFAULT_MAX_BET;
  return {
    customLimitsEnabled: custom,
    minDeposit,
    maxDeposit,
    minWithdrawal,
    maxWithdrawal,
    maxWinAmount,
    maxBetAmount,
    blackSystemEnabled: Boolean(settings?.blackSystemEnabled),
    blackSystemPct: Math.min(95, Math.max(1, Math.round(Number(settings?.blackSystemPct) || 30))),
  };
}

export const VALIDATION_LIMITS = {
  idPattern: /^[a-zA-Z0-9_-]+$/,
  phonePattern: /^[+0-9\s-]{6,24}$/,
  referralCodePattern: /^[A-Z0-9_-]+$/,
  displayNameMin: 2,
  displayNameMax: 64,
  phoneMin: 6,
  phoneMax: 24,
  noteMax: 240,
} as const;

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null,
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error:', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export async function testConnection(): Promise<boolean> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    return true;
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
    return false;
  }
}

void testConnection();
