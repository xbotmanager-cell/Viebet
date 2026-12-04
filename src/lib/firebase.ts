import { initializeApp } from 'firebase/app';
import { GoogleAuthProvider, getAuth } from 'firebase/auth';
import { doc, getDocFromServer, getFirestore } from 'firebase/firestore';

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
export const CURRENCY = 'TZS';
export const ADMIN_EMAIL = 'zbunnymd@gmail.com';
export const TERMS_VERSION = 'v1.0-simulated';
export const REFERRAL_REWARD_AMOUNT = 5000;
export const MALIPOPAY_URL = 'https://app.malipopay.co.tz/pay/payviebet';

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
