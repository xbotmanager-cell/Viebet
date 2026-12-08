import { deleteApp, getApps, initializeApp, type FirebaseApp } from 'firebase/app';
import {
  GoogleAuthProvider,
  getAuth,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type Auth,
  type User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  getFirestore,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Firestore,
} from 'firebase/firestore';
import { isFirestorePermissionError, isFirestoreQuotaError, primaryAuth, primaryDb } from './firebase';

export interface SecondaryFirebaseConfig {
  apiKey: string;
  authDomain: string;
  projectId: string;
  appId: string;
  firestoreDatabaseId: string;
  storageBucket?: string;
  messagingSenderId?: string;
  oAuthClientId?: string;
}

export const DEFAULT_SECONDARY_FIREBASE_CONFIG: SecondaryFirebaseConfig = {
  projectId: 'ai-studio-applet-webapp-813d0',
  appId: '1:1013207397893:web:f25500242b563137d58e6c',
  apiKey: 'AIzaSyCRVX1dZOVDszoE7xicgElk5AhIGr0DVK0',
  authDomain: 'ai-studio-applet-webapp-813d0.firebaseapp.com',
  firestoreDatabaseId: 'ai-studio-e740ac59-6c83-4958-9324-7f2c95fad57d',
  storageBucket: 'ai-studio-applet-webapp-813d0.firebasestorage.app',
  messagingSenderId: '1013207397893',
  oAuthClientId: '1013207397893-lu27d5dcj2di21h4cdlddjbugatiuifv.apps.googleusercontent.com',
};

export type DbMode = 'primary' | 'secondary';
export type FailoverPolicy = 'auto' | 'primary' | 'secondary';

export interface MirrorOp {
  type: 'set' | 'update' | 'delete';
  segments: string[];
  data?: Record<string, unknown>;
  merge?: boolean;
}

export interface DualDbStatus {
  configured: boolean;
  connected: boolean;
  isHardcodedDefault: boolean;
  authSignedIn: boolean;
  authEmail: string | null;
  authUid: string | null;
  activeMode: DbMode;
  policy: FailoverPolicy;
  primaryQuotaExceededToday: boolean;
  secondaryQuotaExceededToday: boolean;
  autoSyncRunning: boolean;
  lastAutoSyncAt: number | null;
  lastAutoSyncSummary: string | null;
  config: SecondaryFirebaseConfig | null;
}

const SECONDARY_APP_NAME = 'viebet-secondary';
const POLICY_STORAGE_KEY = 'viebet_db_policy_v1';
const QUOTA_STORAGE_KEY = 'viebet_db_quota_day_v1';
const CONFIG_CACHE_KEY = 'viebet_secondary_cfg_v1';
const USER_AUTOSYNC_CACHE_KEY = 'viebet_user_autosync_v1';
const ADMIN_AUTOSYNC_DAY_KEY = 'viebet_admin_full_autosync_v1';
const SEC_PERM_DENIED_SESSION_KEY = 'viebet_sec_perm_denied_v1';
const USER_AUTOSYNC_COOLDOWN_MS = 20 * 60 * 1000;

const MIRROR_TOP_COLLECTIONS = [
  'platform_settings',
  'jackpots',
  'admins',
  'users',
  'bets',
  'deposits',
  'withdrawals',
  'transactions',
  'crash_bets',
  'coin_flips',
  'referrals',
  'jackpot_entries',
  'gift_logs',
  'notifications',
  'public_tickets',
] as const;

let secondaryApp: FirebaseApp | null = null;
let secondaryDb: Firestore | null = null;
let secondaryAuth: Auth | null = null;
let secondaryUser: User | null = null;
let secondaryAuthUnsub: (() => void) | null = null;
let activeSecondaryConfig: SecondaryFirebaseConfig | null = DEFAULT_SECONDARY_FIREBASE_CONFIG;
let policyState: FailoverPolicy = loadStoredPolicy();
let secondaryPermDenied = loadSecondaryPermDenied();
let autoSyncRunning = false;
let lastAutoSyncAt: number | null = null;
let lastAutoSyncSummary: string | null = null;

function loadSecondaryPermDenied(): boolean {
  try {
    return sessionStorage.getItem(SEC_PERM_DENIED_SESSION_KEY) === '1';
  } catch {
    return false;
  }
}

export function reportSecondaryPermissionDenied(): boolean {
  const prevActive = getActiveDbMode();
  secondaryPermDenied = true;
  try {
    sessionStorage.setItem(SEC_PERM_DENIED_SESSION_KEY, '1');
  } catch {
    // ignore
  }
  notify();
  return prevActive !== getActiveDbMode();
}

export function clearSecondaryPermissionDenied() {
  secondaryPermDenied = false;
  try {
    sessionStorage.removeItem(SEC_PERM_DENIED_SESSION_KEY);
  } catch {
    // ignore
  }
  notify();
}

const listeners = new Set<() => void>();

function notify() {
  for (const cb of listeners) {
    try {
      cb();
    } catch {
      // ignore subscriber failure
    }
  }
}

export function getPacificDateKey(): string {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Los_Angeles',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date());
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

function loadStoredPolicy(): FailoverPolicy {
  try {
    const raw = localStorage.getItem(POLICY_STORAGE_KEY);
    if (raw === 'primary' || raw === 'secondary' || raw === 'auto') {
      return raw;
    }
  } catch {
    // ignore storage errors
  }
  return 'auto';
}

interface QuotaDayState {
  day: string;
  primary?: boolean;
  secondary?: boolean;
}

function loadQuotaState(): QuotaDayState {
  const today = getPacificDateKey();
  try {
    const raw = localStorage.getItem(QUOTA_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as QuotaDayState;
      if (parsed && parsed.day === today) {
        return parsed;
      }
    }
  } catch {
    // ignore
  }
  return { day: today };
}

function saveQuotaState(state: QuotaDayState) {
  try {
    localStorage.setItem(QUOTA_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // ignore
  }
}

export function isQuotaExhaustedToday(which: DbMode): boolean {
  const q = loadQuotaState();
  return Boolean(q[which]);
}

export function clearQuotaFlagsToday() {
  saveQuotaState({ day: getPacificDateKey(), primary: false, secondary: false });
  secondaryPermDenied = false;
  try {
    sessionStorage.removeItem(SEC_PERM_DENIED_SESSION_KEY);
  } catch {
    // ignore
  }
  notify();
}

export function getEnvSecondaryConfig(): SecondaryFirebaseConfig | null {
  const apiKey = (import.meta.env.VITE_SECONDARY_FIREBASE_API_KEY || '').trim();
  const projectId = (import.meta.env.VITE_SECONDARY_FIREBASE_PROJECT_ID || '').trim();
  const appId = (import.meta.env.VITE_SECONDARY_FIREBASE_APP_ID || '').trim();
  const authDomain = (
    import.meta.env.VITE_SECONDARY_FIREBASE_AUTH_DOMAIN ||
    (projectId ? `${projectId}.firebaseapp.com` : '')
  ).trim();
  const firestoreDatabaseId = (
    import.meta.env.VITE_SECONDARY_FIREBASE_DATABASE_ID || '(default)'
  ).trim();
  if (!apiKey || !projectId || !appId || !authDomain) {
    return null;
  }
  return {
    apiKey,
    authDomain,
    projectId,
    appId,
    firestoreDatabaseId: firestoreDatabaseId || '(default)',
  };
}

function isSameConfig(
  a: SecondaryFirebaseConfig | null,
  b: SecondaryFirebaseConfig | null,
): boolean {
  if (!a || !b) return false;
  return (
    a.apiKey === b.apiKey &&
    a.projectId === b.projectId &&
    a.appId === b.appId &&
    a.authDomain === b.authDomain &&
    (a.firestoreDatabaseId || '(default)') === (b.firestoreDatabaseId || '(default)')
  );
}

export async function initSecondaryFirebase(
  config: SecondaryFirebaseConfig | null,
): Promise<boolean> {
  if (!config || !config.apiKey || !config.projectId || !config.appId || !config.authDomain) {
    await teardownSecondaryFirebase();
    return false;
  }

  const normalized: SecondaryFirebaseConfig = {
    apiKey: config.apiKey.trim(),
    authDomain: config.authDomain.trim(),
    projectId: config.projectId.trim(),
    appId: config.appId.trim(),
    firestoreDatabaseId: (config.firestoreDatabaseId || '(default)').trim() || '(default)',
    storageBucket: (config.storageBucket || `${config.projectId.trim()}.firebasestorage.app`).trim(),
    messagingSenderId: config.messagingSenderId?.trim() || '',
  };

  if (secondaryDb && secondaryApp && isSameConfig(activeSecondaryConfig, normalized)) {
    return true;
  }

  await teardownSecondaryFirebase();

  try {
    const existing = getApps().find((a) => a.name === SECONDARY_APP_NAME);
    if (existing) {
      await deleteApp(existing).catch(() => undefined);
    }
    const app = initializeApp(
      {
        apiKey: normalized.apiKey,
        authDomain: normalized.authDomain,
        projectId: normalized.projectId,
        appId: normalized.appId,
        storageBucket: normalized.storageBucket,
        messagingSenderId: normalized.messagingSenderId,
      },
      SECONDARY_APP_NAME,
    );
    const dbInstance = getFirestore(app, normalized.firestoreDatabaseId);
    const authInstance = getAuth(app);

    secondaryApp = app;
    secondaryDb = dbInstance;
    secondaryAuth = authInstance;
    activeSecondaryConfig = normalized;

    try {
      localStorage.setItem(CONFIG_CACHE_KEY, JSON.stringify(normalized));
    } catch {
      // ignore
    }

    secondaryAuthUnsub = onAuthStateChanged(authInstance, (user) => {
      secondaryUser = user;
      if (user) {
        clearSecondaryPermissionDenied();
      }
      notify();
    });

    notify();
    return true;
  } catch (err) {
    console.error('Failed to initialize secondary Firebase:', err);
    await teardownSecondaryFirebase();
    return false;
  }
}

export async function teardownSecondaryFirebase(): Promise<void> {
  if (secondaryAuthUnsub) {
    secondaryAuthUnsub();
    secondaryAuthUnsub = null;
  }
  secondaryUser = null;
  secondaryDb = null;
  secondaryAuth = null;
  activeSecondaryConfig = null;
  if (secondaryApp) {
    const target = secondaryApp;
    secondaryApp = null;
    await deleteApp(target).catch(() => undefined);
  }
  notify();
}

export async function loadAndInitSecondaryFirebase(): Promise<DualDbStatus> {
  const envCfg = getEnvSecondaryConfig();
  let initialCfg: SecondaryFirebaseConfig = envCfg || DEFAULT_SECONDARY_FIREBASE_CONFIG;

  if (!envCfg) {
    try {
      const cached = localStorage.getItem(CONFIG_CACHE_KEY);
      if (cached) {
        const parsed = JSON.parse(cached) as SecondaryFirebaseConfig;
        if (parsed?.apiKey && parsed?.projectId && parsed?.appId && parsed?.authDomain) {
          initialCfg = parsed;
        }
      }
    } catch {
      // ignore cache parse errors and keep hardcoded secondary config
    }
  }

  await initSecondaryFirebase(initialCfg);

  try {
    const res = await fetch('/api/db/failover-config');
    if (res.ok) {
      const data = (await res.json()) as {
        configured?: boolean;
        config?: SecondaryFirebaseConfig | null;
        failoverMode?: FailoverPolicy;
      };
      if (
        data.failoverMode === 'auto' ||
        data.failoverMode === 'primary' ||
        data.failoverMode === 'secondary'
      ) {
        policyState = data.failoverMode;
        try {
          localStorage.setItem(POLICY_STORAGE_KEY, policyState);
        } catch {
          // ignore
        }
      }
      if (data.configured && data.config) {
        await initSecondaryFirebase(data.config);
      } else {
        await initSecondaryFirebase(envCfg || DEFAULT_SECONDARY_FIREBASE_CONFIG);
      }
    }
  } catch {
    // offline / fallback to already-initialized hardcoded or env config
  }

  return getDualDbStatus();
}

export function getFailoverPolicy(): FailoverPolicy {
  return policyState;
}

export function setFailoverPolicy(policy: FailoverPolicy) {
  policyState = policy;
  try {
    localStorage.setItem(POLICY_STORAGE_KEY, policy);
  } catch {
    // ignore
  }
  notify();
}

export function isSecondaryClientUsable(): boolean {
  return Boolean(secondaryDb && !isQuotaExhaustedToday('secondary') && !secondaryPermDenied);
}

export function isMirrorFallbackActive(): boolean {
  const mode = getActiveDbMode();
  if (mode === 'primary' && isQuotaExhaustedToday('primary')) {
    return true;
  }
  if (mode === 'secondary' && !isSecondaryClientUsable()) {
    return true;
  }
  return false;
}

export function getActiveDbMode(): DbMode {
  if (policyState === 'secondary' && isSecondaryClientUsable()) {
    return 'secondary';
  }
  if (policyState === 'primary') {
    return 'primary';
  }
  // Auto policy: fail over silently to secondary Firestore only if it is usable and permitted
  if (isQuotaExhaustedToday('primary') && isSecondaryClientUsable()) {
    return 'secondary';
  }
  return 'primary';
}

export function getActiveDb(): Firestore {
  return getActiveDbMode() === 'secondary' && secondaryDb ? secondaryDb : primaryDb;
}

export function getSecondaryDbInstance(): Firestore | null {
  return secondaryDb;
}

export function getSecondaryAuthInstance(): Auth | null {
  return secondaryAuth;
}

export function getStandbyDb(): Firestore | null {
  const active = getActiveDbMode();
  if (active === 'primary') {
    if (isSecondaryClientUsable()) return secondaryDb;
    return null;
  }
  if (!isQuotaExhaustedToday('primary')) return primaryDb;
  return null;
}

export function getDualDbStatus(): DualDbStatus {
  const cfg = activeSecondaryConfig || DEFAULT_SECONDARY_FIREBASE_CONFIG;
  return {
    configured: Boolean(cfg),
    connected: Boolean(secondaryDb),
    isHardcodedDefault: isSameConfig(cfg, DEFAULT_SECONDARY_FIREBASE_CONFIG),
    authSignedIn: Boolean(secondaryUser),
    authEmail: secondaryUser?.email ?? null,
    authUid: secondaryUser?.uid ?? null,
    activeMode: getActiveDbMode(),
    policy: policyState,
    primaryQuotaExceededToday: isQuotaExhaustedToday('primary'),
    secondaryQuotaExceededToday: isQuotaExhaustedToday('secondary'),
    autoSyncRunning,
    lastAutoSyncAt,
    lastAutoSyncSummary,
    config: cfg,
  };
}

export function subscribeDualDbState(cb: () => void): () => void {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}

export function reportDbQuotaExceeded(which: DbMode): boolean {
  const prevActive = getActiveDbMode();
  const state = loadQuotaState();
  state[which] = true;
  saveQuotaState(state);

  const nextActive = getActiveDbMode();
  notify();
  return prevActive !== nextActive;
}

export async function signInSecondaryWithGoogle(): Promise<User | null> {
  if (!secondaryAuth) {
    throw new Error('Secondary Firebase project is not configured yet.');
  }
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  const cred = await signInWithPopup(secondaryAuth, provider);
  secondaryUser = cred.user;
  notify();
  return cred.user;
}

export async function signOutSecondary(): Promise<void> {
  if (!secondaryAuth) return;
  await signOut(secondaryAuth);
  secondaryUser = null;
  notify();
}

function docFromSegments(dbInstance: Firestore, segments: string[]) {
  if (segments.length < 2 || segments.length % 2 !== 0) {
    throw new Error(`Invalid Firestore document path segments: ${segments.join('/')}`);
  }
  const [first, ...rest] = segments;
  return doc(dbInstance, first, ...rest);
}

function stripUndefinedDeep(value: unknown): unknown {
  if (value === undefined) return undefined;
  if (value === null || typeof value !== 'object') return value;
  if (Array.isArray(value)) {
    return value.map((item) => stripUndefinedDeep(item)).filter((item) => item !== undefined);
  }
  // Preserve Firestore sentinel / Timestamp / Date objects intact
  const proto = Object.getPrototypeOf(value);
  if (proto !== Object.prototype && proto !== null) {
    return value;
  }
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    const cleaned = stripUndefinedDeep(v);
    if (cleaned !== undefined) {
      out[k] = cleaned;
    }
  }
  return out;
}

function canWriteToStandby(standby: Firestore): boolean {
  if (standby === secondaryDb) {
    return Boolean(secondaryAuth?.currentUser);
  }
  return Boolean(primaryAuth.currentUser);
}

function serializeValueForJsonMirror(value: unknown): unknown {
  if (value === undefined) return undefined;
  if (value === null || typeof value !== 'object') return value;
  if (Array.isArray(value)) {
    return value.map((item) => serializeValueForJsonMirror(item)).filter((item) => item !== undefined);
  }
  const maybeSentinel = value as { _methodName?: unknown; toMillis?: () => number };
  if (typeof maybeSentinel._methodName === 'string' && maybeSentinel._methodName.includes('serverTimestamp')) {
    return { __serverTimestamp: true };
  }
  if (typeof maybeSentinel.toMillis === 'function') {
    return maybeSentinel.toMillis();
  }
  if (value instanceof Date) {
    return value.getTime();
  }
  const proto = Object.getPrototypeOf(value);
  if (proto !== Object.prototype && proto !== null) {
    return { __serverTimestamp: true };
  }
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    const cleaned = serializeValueForJsonMirror(v);
    if (cleaned !== undefined) {
      out[k] = cleaned;
    }
  }
  return out;
}

export async function sendMirrorOpsToServer(ops: MirrorOp[]): Promise<boolean> {
  if (ops.length === 0 || !primaryAuth.currentUser) return false;
  try {
    const token = await primaryAuth.currentUser.getIdToken();
    if (!token) return false;
    const jsonOps = ops.slice(0, 400).map((op) => ({
      type: op.type,
      segments: op.segments,
      merge: op.merge,
      data: op.data
        ? (serializeValueForJsonMirror(op.data) as Record<string, unknown>)
        : undefined,
    }));
    const res = await fetch('/api/db/mirror/ops', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ ops: jsonOps }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

/**
 * Mirrors document mutations asynchronously to the standby Firestore database AND
 * silently to the authenticated server-side backup mirror. Never throws or blocks UX.
 */
export async function mirrorDocOps(ops: MirrorOp[]): Promise<void> {
  if (ops.length === 0) return;

  // Always mirror silently to verified server backup store
  void sendMirrorOpsToServer(ops);

  const standby = getStandbyDb();
  if (!standby || !canWriteToStandby(standby)) return;

  try {
    if (ops.length === 1) {
      const op = ops[0];
      const ref = docFromSegments(standby, op.segments);
      if (op.type === 'delete') {
        await deleteDoc(ref);
      } else if (op.type === 'update') {
        const cleaned = (stripUndefinedDeep(op.data ?? {}) as Record<string, unknown>) || {};
        await updateDoc(ref, cleaned).catch(async () => {
          // If the document didn't exist yet on standby, create it via set(merge: true)
          await setDoc(ref, cleaned, { merge: true });
        });
      } else {
        const cleaned = (stripUndefinedDeep(op.data ?? {}) as Record<string, unknown>) || {};
        if (op.merge) {
          await setDoc(ref, cleaned, { merge: true });
        } else {
          await setDoc(ref, cleaned);
        }
      }
      return;
    }

    const batch = writeBatch(standby);
    for (const op of ops.slice(0, 400)) {
      const ref = docFromSegments(standby, op.segments);
      if (op.type === 'delete') {
        batch.delete(ref);
      } else if (op.type === 'update') {
        const cleaned = (stripUndefinedDeep(op.data ?? {}) as Record<string, unknown>) || {};
        batch.set(ref, cleaned, { merge: true });
      } else {
        const cleaned = (stripUndefinedDeep(op.data ?? {}) as Record<string, unknown>) || {};
        if (op.merge !== false) {
          batch.set(ref, cleaned, { merge: true });
        } else {
          batch.set(ref, cleaned);
        }
      }
    }
    await batch.commit();
  } catch (err) {
    if (isFirestoreQuotaError(err)) {
      const standbyMode: DbMode = standby === secondaryDb ? 'secondary' : 'primary';
      reportDbQuotaExceeded(standbyMode);
    } else if (standby === secondaryDb && isFirestorePermissionError(err)) {
      reportSecondaryPermissionDenied();
    }
    // Non-blocking background mirror
  }
}

function normalizeDocForDst(
  rawData: Record<string, unknown>,
  dstMode: DbMode,
): Record<string, unknown> {
  const cleaned = (stripUndefinedDeep(rawData) as Record<string, unknown>) || {};
  if (dstMode === 'primary' && Object.prototype.hasOwnProperty.call(cleaned, 'updatedAt')) {
    cleaned.updatedAt = serverTimestamp();
  }
  return cleaned;
}

export async function syncAllBetweenDatabases(
  direction: 'primary_to_secondary' | 'secondary_to_primary',
  onProgress?: (info: string) => void,
): Promise<{ collections: Record<string, number>; totalDocs: number; errors: string[] }> {
  if (!secondaryDb || !secondaryAuth) {
    throw new Error('Connect and configure Secondary Firebase Account #2 first.');
  }

  const srcDb = direction === 'primary_to_secondary' ? primaryDb : secondaryDb;
  const dstDb = direction === 'primary_to_secondary' ? secondaryDb : primaryDb;
  const dstMode: DbMode = direction === 'primary_to_secondary' ? 'secondary' : 'primary';
  const srcMode: DbMode = direction === 'primary_to_secondary' ? 'primary' : 'secondary';

  if (dstMode === 'secondary' && !secondaryAuth.currentUser) {
    throw new Error('Sign into Secondary Firebase Account #2 (Admin Google Account) first before syncing.');
  }
  if (dstMode === 'primary' && !primaryAuth.currentUser) {
    throw new Error('Sign into Primary Firebase Account first before syncing.');
  }

  const counts: Record<string, number> = {};
  const errors: string[] = [];
  let totalDocs = 0;

  for (const colName of MIRROR_TOP_COLLECTIONS) {
    onProgress?.(`Reading ${colName} from ${srcMode === 'primary' ? 'Database 1' : 'Database 2'}...`);
    try {
      const snap = await getDocs(query(collection(srcDb, colName), limit(500)));
      counts[colName] = 0;

      let batch = writeBatch(dstDb);
      let inBatch = 0;

      const flushBatch = async () => {
        if (inBatch === 0) return;
        await batch.commit();
        batch = writeBatch(dstDb);
        inBatch = 0;
      };

      for (const d of snap.docs) {
        const cleaned = normalizeDocForDst(d.data() as Record<string, unknown>, dstMode);
        batch.set(doc(dstDb, colName, d.id), cleaned, { merge: true });
        inBatch += 1;
        counts[colName] += 1;
        totalDocs += 1;

        if (colName === 'users') {
          try {
            const infoSnap = await getDoc(doc(srcDb, 'users', d.id, 'private', 'info'));
            if (infoSnap.exists()) {
              const cleanedInfo = normalizeDocForDst(
                infoSnap.data() as Record<string, unknown>,
                dstMode,
              );
              batch.set(doc(dstDb, 'users', d.id, 'private', 'info'), cleanedInfo, {
                merge: true,
              });
              inBatch += 1;
              totalDocs += 1;
              counts['users_private'] = (counts['users_private'] ?? 0) + 1;
            }
            const prefsSnap = await getDoc(doc(srcDb, 'users', d.id, 'private', 'prefs'));
            if (prefsSnap.exists()) {
              const cleanedPrefs = normalizeDocForDst(
                prefsSnap.data() as Record<string, unknown>,
                dstMode,
              );
              batch.set(doc(dstDb, 'users', d.id, 'private', 'prefs'), cleanedPrefs, {
                merge: true,
              });
              inBatch += 1;
              totalDocs += 1;
              counts['users_prefs'] = (counts['users_prefs'] ?? 0) + 1;
            }
          } catch (subErr) {
            errors.push(
              `users/${d.id}/private: ${subErr instanceof Error ? subErr.message : String(subErr)}`,
            );
          }
        }

        if (inBatch >= 300) {
          await flushBatch();
        }
      }
      await flushBatch();
      onProgress?.(`Synced ${counts[colName]} doc(s) in ${colName}`);
    } catch (err) {
      if (isFirestoreQuotaError(err)) {
        reportDbQuotaExceeded(
          String(err).toLowerCase().includes('read') ? srcMode : dstMode,
        );
        errors.push(`${colName}: Firestore daily quota reached during sync.`);
        break;
      }
      errors.push(`${colName}: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  return { collections: counts, totalDocs, errors };
}

function shouldRunUserAutoSync(uid: string, direction: 'primary_to_secondary' | 'secondary_to_primary'): boolean {
  const today = getPacificDateKey();
  try {
    const raw = localStorage.getItem(USER_AUTOSYNC_CACHE_KEY);
    if (!raw) return true;
    const parsed = JSON.parse(raw) as {
      uid?: string;
      day?: string;
      direction?: string;
      ts?: number;
    };
    if (
      parsed.uid === uid &&
      parsed.day === today &&
      parsed.direction === direction &&
      typeof parsed.ts === 'number' &&
      Date.now() - parsed.ts < USER_AUTOSYNC_COOLDOWN_MS
    ) {
      return false;
    }
  } catch {
    // ignore storage errors
  }
  return true;
}

function recordUserAutoSync(uid: string, direction: 'primary_to_secondary' | 'secondary_to_primary') {
  try {
    localStorage.setItem(
      USER_AUTOSYNC_CACHE_KEY,
      JSON.stringify({
        uid,
        day: getPacificDateKey(),
        direction,
        ts: Date.now(),
      }),
    );
  } catch {
    // ignore
  }
}

export function canRunAdminAutoSyncToday(direction: 'primary_to_secondary' | 'secondary_to_primary'): boolean {
  const today = getPacificDateKey();
  try {
    const raw = localStorage.getItem(ADMIN_AUTOSYNC_DAY_KEY);
    if (!raw) return true;
    const parsed = JSON.parse(raw) as { day?: string; direction?: string };
    return !(parsed.day === today && parsed.direction === direction);
  } catch {
    return true;
  }
}

export function markAdminAutoSyncDoneToday(direction: 'primary_to_secondary' | 'secondary_to_primary') {
  try {
    localStorage.setItem(
      ADMIN_AUTOSYNC_DAY_KEY,
      JSON.stringify({ day: getPacificDateKey(), direction, ts: Date.now() }),
    );
  } catch {
    // ignore
  }
}

/**
 * Automatically mirrors the signed-in user's account, wallet, bets, transactions,
 * jackpots & platform settings between Primary and Secondary DBs with quota-safe cooldown.
 */
export async function syncUserScopeBetweenDatabases(
  uid: string,
  direction: 'primary_to_secondary' | 'secondary_to_primary',
  options?: { force?: boolean; includeAdminAll?: boolean },
): Promise<{ syncedDocs: number; skipped?: boolean }> {
  if (!secondaryDb || !secondaryAuth) return { syncedDocs: 0, skipped: true };
  const srcMode: DbMode = direction === 'primary_to_secondary' ? 'primary' : 'secondary';
  const dstMode: DbMode = direction === 'primary_to_secondary' ? 'secondary' : 'primary';

  if (isQuotaExhaustedToday(srcMode) || isQuotaExhaustedToday(dstMode)) {
    return { syncedDocs: 0, skipped: true };
  }
  if (dstMode === 'secondary' && !secondaryAuth.currentUser) {
    return { syncedDocs: 0, skipped: true };
  }
  if (dstMode === 'primary' && !primaryAuth.currentUser) {
    return { syncedDocs: 0, skipped: true };
  }
  if (!options?.force && !shouldRunUserAutoSync(uid, direction)) {
    return { syncedDocs: 0, skipped: true };
  }

  const srcDb = srcMode === 'primary' ? primaryDb : secondaryDb;
  const dstDb = dstMode === 'primary' ? primaryDb : secondaryDb;

  autoSyncRunning = true;
  notify();

  let syncedDocs = 0;
  try {
    let batch = writeBatch(dstDb);
    let inBatch = 0;
    const enqueue = (segments: string[], data: Record<string, unknown>) => {
      const ref = docFromSegments(dstDb, segments);
      batch.set(ref, normalizeDocForDst(data, dstMode), { merge: true });
      inBatch += 1;
      syncedDocs += 1;
    };
    const flush = async () => {
      if (inBatch === 0) return;
      await batch.commit();
      batch = writeBatch(dstDb);
      inBatch = 0;
    };

    const singleDocs: string[][] = [
      ['users', uid],
      ['users', uid, 'private', 'info'],
      ['users', uid, 'private', 'prefs'],
    ];
    if (dstMode === 'secondary' && options?.includeAdminAll) {
      singleDocs.push(['platform_settings', 'payments']);
      singleDocs.push(['admins', uid]);
    }

    for (const segs of singleDocs) {
      try {
        const snap = await getDoc(docFromSegments(srcDb, segs));
        if (snap.exists()) {
          enqueue(segs, snap.data() as Record<string, unknown>);
        }
      } catch (err) {
        if (isFirestoreQuotaError(err)) throw err;
      }
    }

    const userOwnedCollections = [
      'bets',
      'deposits',
      'withdrawals',
      'transactions',
      'crash_bets',
      'coin_flips',
      'jackpot_entries',
      'notifications',
    ] as const;

    for (const colName of userOwnedCollections) {
      try {
        const snap = await getDocs(
          query(collection(srcDb, colName), where('uid', '==', uid), limit(50)),
        );
        for (const d of snap.docs) {
          enqueue([colName, d.id], d.data() as Record<string, unknown>);
          if (inBatch >= 250) await flush();
        }
      } catch (err) {
        if (isFirestoreQuotaError(err)) throw err;
      }
    }

    try {
      const refSnap = await getDocs(
        query(collection(srcDb, 'referrals'), where('referrerUid', '==', uid), limit(30)),
      );
      for (const d of refSnap.docs) {
        enqueue(['referrals', d.id], d.data() as Record<string, unknown>);
        if (inBatch >= 250) await flush();
      }
    } catch (err) {
      if (isFirestoreQuotaError(err)) throw err;
    }

    try {
      const jpSnap = await getDocs(
        query(collection(srcDb, 'jackpots'), where('isPublic', '==', true), limit(25)),
      );
      for (const d of jpSnap.docs) {
        enqueue(['jackpots', d.id], d.data() as Record<string, unknown>);
        if (inBatch >= 250) await flush();
      }
    } catch (err) {
      if (isFirestoreQuotaError(err)) throw err;
    }

    await flush();
    recordUserAutoSync(uid, direction);

    if (options?.includeAdminAll && canRunAdminAutoSyncToday(direction)) {
      const fullRes = await syncAllBetweenDatabases(direction);
      syncedDocs += fullRes.totalDocs;
      markAdminAutoSyncDoneToday(direction);
    }

    lastAutoSyncAt = Date.now();
    lastAutoSyncSummary = `Auto-synced ${syncedDocs} doc(s) (${srcMode === 'primary' ? 'DB 1 → DB 2' : 'DB 2 → DB 1'})`;
    return { syncedDocs };
  } catch (err) {
    if (isFirestoreQuotaError(err)) {
      reportDbQuotaExceeded(
        String(err).toLowerCase().includes('read') ? srcMode : dstMode,
      );
    }
    return { syncedDocs };
  } finally {
    autoSyncRunning = false;
    notify();
  }
}

export const SECONDARY_FIRESTORE_RULES_TEMPLATE = `rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /{document=**} {
      allow read, write: if false;
    }

    function isSignedIn() {
      return request.auth != null && request.auth.token.email_verified == true;
    }

    function isAdmin() {
      return isSignedIn() && (
        request.auth.token.email == 'zbunnymd@gmail.com' ||
        exists(/databases/$(database)/documents/admins/$(request.auth.uid))
      );
    }

    function isOwnerOrEmailOwner(targetUid) {
      return isSignedIn() && (
        request.auth.uid == targetUid ||
        (
          exists(/databases/$(database)/documents/users/$(targetUid)/private/info) &&
          get(/databases/$(database)/documents/users/$(targetUid)/private/info).data.email == request.auth.token.email
        )
      );
    }

    match /admins/{uid} {
      allow get: if isSignedIn() && (request.auth.uid == uid || isAdmin());
      allow list, write: if isAdmin();
    }

    match /users/{uid} {
      allow get: if isSignedIn();
      allow list: if isAdmin();
      allow create, update: if isOwnerOrEmailOwner(uid) || isAdmin();
      allow delete: if isAdmin();

      match /private/info {
        allow get: if isSignedIn() && (
          request.auth.uid == uid ||
          isAdmin() ||
          (resource != null && resource.data.email == request.auth.token.email)
        );
        allow list: if isAdmin();
        allow create, update: if isAdmin() || (
          isSignedIn() && (
            request.auth.uid == uid ||
            (resource != null && resource.data.email == request.auth.token.email)
          )
        );
        allow delete: if isAdmin();
      }

      match /private/prefs {
        allow read, write: if isOwnerOrEmailOwner(uid) || isAdmin();
      }
    }

    match /{path=**}/private/{docId} {
      allow read: if isSignedIn() && (
        isAdmin() ||
        resource.data.email == request.auth.token.email
      );
    }

    match /platform_settings/{docId} {
      allow get, list: if true;
      allow write: if isAdmin();
    }

    match /jackpots/{jpId} {
      allow get, list: if true;
      allow create, update: if isSignedIn();
      allow delete: if isAdmin();
    }

    match /public_tickets/{ticketId} {
      allow get, list: if true;
      allow write: if isSignedIn();
    }

    match /bets/{docId} {
      allow read: if isAdmin() || isOwnerOrEmailOwner(resource.data.uid);
      allow create: if isAdmin() || isOwnerOrEmailOwner(request.resource.data.uid);
      allow update: if isAdmin() || isOwnerOrEmailOwner(resource.data.uid);
      allow delete: if isAdmin();
    }

    match /deposits/{docId} {
      allow read: if isAdmin() || isOwnerOrEmailOwner(resource.data.uid);
      allow create: if isAdmin() || isOwnerOrEmailOwner(request.resource.data.uid);
      allow update: if isAdmin() || isOwnerOrEmailOwner(resource.data.uid);
      allow delete: if isAdmin();
    }

    match /withdrawals/{docId} {
      allow read: if isAdmin() || isOwnerOrEmailOwner(resource.data.uid);
      allow create: if isAdmin() || isOwnerOrEmailOwner(request.resource.data.uid);
      allow update: if isAdmin();
      allow delete: if isAdmin();
    }

    match /transactions/{docId} {
      allow read: if isAdmin() || isOwnerOrEmailOwner(resource.data.uid);
      allow create: if isAdmin() || isOwnerOrEmailOwner(request.resource.data.uid);
      allow update, delete: if isAdmin();
    }

    match /crash_bets/{docId} {
      allow read: if isAdmin() || isOwnerOrEmailOwner(resource.data.uid);
      allow create: if isAdmin() || isOwnerOrEmailOwner(request.resource.data.uid);
      allow update: if isAdmin() || isOwnerOrEmailOwner(resource.data.uid);
      allow delete: if isAdmin();
    }

    match /coin_flips/{docId} {
      allow read: if isAdmin() || isOwnerOrEmailOwner(resource.data.uid);
      allow create: if isAdmin() || isOwnerOrEmailOwner(request.resource.data.uid);
      allow update, delete: if isAdmin();
    }

    match /referrals/{docId} {
      allow read: if isAdmin() || isOwnerOrEmailOwner(resource.data.referrerUid);
      allow create: if isSignedIn();
      allow update, delete: if isAdmin();
    }

    match /jackpot_entries/{docId} {
      allow read: if isAdmin() || isOwnerOrEmailOwner(resource.data.uid);
      allow create: if isAdmin() || isOwnerOrEmailOwner(request.resource.data.uid);
      allow update: if isAdmin() || isOwnerOrEmailOwner(resource.data.uid);
      allow delete: if isAdmin();
    }

    match /notifications/{docId} {
      allow read: if isAdmin() || isOwnerOrEmailOwner(resource.data.uid);
      allow create: if isAdmin() || isOwnerOrEmailOwner(request.resource.data.uid);
      allow update: if isAdmin() || isOwnerOrEmailOwner(resource.data.uid);
      allow delete: if isAdmin();
    }

    match /gift_logs/{docId} {
      allow read, write: if isAdmin();
    }
  }
}`;
