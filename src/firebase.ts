import { initializeApp } from 'firebase/app';
import {
  createUserWithEmailAndPassword,
  getAuth,
  GoogleAuthProvider,
  signInAnonymously,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
} from 'firebase/auth';
import {
  doc,
  getDoc,
  getDocFromServer,
  getFirestore,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  serverTimestamp,
  setDoc,
} from 'firebase/firestore';
import { clearInMemoryAuthToken, getAuthHeaders, loginViaServerApi } from './utils/persistentStorage';

interface FirebaseAppletConfig {
  apiKey?: string;
  authDomain?: string;
  projectId?: string;
  storageBucket?: string;
  messagingSenderId?: string;
  appId?: string;
  measurementId?: string;
  firestoreDatabaseId?: string;
}

const localConfigModules = import.meta.glob<{ default: FirebaseAppletConfig }>(
  '../firebase-applet-config.json',
  { eager: true }
);
const localFileConfig = localConfigModules['../firebase-applet-config.json']?.default;

const firebaseConfig: FirebaseAppletConfig = {
  apiKey: localFileConfig?.apiKey || import.meta.env.VITE_FIREBASE_API_KEY || '',
  authDomain: localFileConfig?.authDomain || import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || '',
  projectId: localFileConfig?.projectId || import.meta.env.VITE_FIREBASE_PROJECT_ID || '',
  storageBucket: localFileConfig?.storageBucket || import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || '',
  messagingSenderId:
    localFileConfig?.messagingSenderId || import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || '',
  appId: localFileConfig?.appId || import.meta.env.VITE_FIREBASE_APP_ID || '',
  measurementId: localFileConfig?.measurementId || import.meta.env.VITE_FIREBASE_MEASUREMENT_ID || '',
  firestoreDatabaseId:
    localFileConfig?.firestoreDatabaseId || import.meta.env.VITE_FIREBASE_DATABASE_ID || undefined,
};

export const isFirebaseConfigured = Boolean(
  firebaseConfig.apiKey && firebaseConfig.projectId
);

const effectiveSdkConfig: FirebaseAppletConfig = isFirebaseConfigured
  ? firebaseConfig
  : {
      apiKey: 'offline-local-mode',
      authDomain: 'localhost',
      projectId: 'offline-local-mode',
      appId: '1:000000000000:web:0000000000000000000000',
    };

const app = initializeApp(effectiveSdkConfig);

function initDb() {
  const dbId = isFirebaseConfigured ? firebaseConfig.firestoreDatabaseId : undefined;
  try {
    return dbId
      ? initializeFirestore(
          app,
          {
            localCache: persistentLocalCache({
              tabManager: persistentMultipleTabManager(),
            }),
          },
          dbId
        )
      : initializeFirestore(app, {
          localCache: persistentLocalCache({
            tabManager: persistentMultipleTabManager(),
          }),
        });
  } catch {
    return dbId ? getFirestore(app, dbId) : getFirestore(app);
  }
}

export const db = initDb();
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();

export interface ShopCloudSession {
  uid: string;
  shopId?: string;
  email: string;
  displayName: string;
  shopName: string;
  phone: string;
  operatorRole: string; // 'owner' | 'staff'
  staffId?: string;
  loggedInAt: number;
}

export const SHOP_CLOUD_SESSION_KEY = 'iqbal_pharmacy_cloud_session_v1';
export const EXPLICIT_LOGOUT_KEY = 'iqbal_pharmacy_explicit_logout_v1';
export const LOGGED_OUT_FLAG_KEY = 'iqbal_pharmacy_is_logged_out_v1';

export const DEFAULT_SHOP_CLOUD_SESSION: ShopCloudSession = {
  uid: 'shop_iqbal_mhakbor2001_gmail_com',
  shopId: 'shop_iqbal_pharmacy',
  email: 'mhakbor2001@gmail.com',
  displayName: 'ইকবাল মাহমুদ (Owner)',
  shopName: 'ইকবাল ফার্মেসী',
  phone: '01812-358839',
  operatorRole: 'owner',
  staffId: 'staff-owner-1',
  loggedInAt: Date.now(),
};

export function loadSavedShopCloudSession(): ShopCloudSession | null {
  try {
    if (
      localStorage.getItem(LOGGED_OUT_FLAG_KEY) === '1' ||
      sessionStorage.getItem(EXPLICIT_LOGOUT_KEY) === '1'
    ) {
      return null;
    }
    const raw = localStorage.getItem(SHOP_CLOUD_SESSION_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as ShopCloudSession;
      if (parsed && parsed.uid && (parsed.email || parsed.phone)) return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

export function saveShopCloudSession(session: ShopCloudSession | null): void {
  try {
    const prevRaw = localStorage.getItem(SHOP_CLOUD_SESSION_KEY);
    const newRaw = session ? JSON.stringify(session) : null;
    if (newRaw === prevRaw) {
      return;
    }
    if (!session || newRaw === null) {
      localStorage.removeItem(SHOP_CLOUD_SESSION_KEY);
      localStorage.setItem(LOGGED_OUT_FLAG_KEY, '1');
      sessionStorage.setItem(EXPLICIT_LOGOUT_KEY, '1');
    } else {
      localStorage.removeItem(LOGGED_OUT_FLAG_KEY);
      sessionStorage.removeItem(EXPLICIT_LOGOUT_KEY);
      localStorage.setItem(SHOP_CLOUD_SESSION_KEY, newRaw);
    }
    window.dispatchEvent(
      new StorageEvent('storage', {
        key: SHOP_CLOUD_SESSION_KEY,
        newValue: newRaw,
      })
    );
  } catch {
    // ignore storage errors
  }
}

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
  path: string | null
): void {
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
  console.warn('Firestore Sync Notice: ', JSON.stringify(errInfo));
}

export function withAsyncTimeout<T>(
  promise: Promise<T>,
  timeoutMs: number,
  fallback: T
): Promise<T> {
  const effectiveMs =
    typeof navigator !== 'undefined' && navigator.onLine === false
      ? Math.min(timeoutMs, 200)
      : timeoutMs;
  let timer: ReturnType<typeof setTimeout> | undefined;
  return Promise.race([
    promise.catch(() => fallback),
    new Promise<T>((resolve) => {
      timer = setTimeout(() => resolve(fallback), effectiveMs);
    }),
  ]).finally(() => {
    if (timer) clearTimeout(timer);
  });
}

export function fireAndRaceFirestoreWrite(
  writePromise: Promise<unknown>,
  operationType: OperationType,
  path: string | null,
  timeoutMs = 1200
): Promise<void> {
  if (!isFirebaseConfigured) {
    writePromise.catch(() => {});
    return Promise.resolve();
  }
  const effectiveMs =
    typeof navigator !== 'undefined' && navigator.onLine === false
      ? 50
      : timeoutMs;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const guarded = writePromise.catch((err) => {
    handleFirestoreError(err, operationType, path);
  });
  return Promise.race([
    guarded.then(() => undefined),
    new Promise<void>((resolve) => {
      timer = setTimeout(() => resolve(), effectiveMs);
    }),
  ]).finally(() => {
    if (timer) clearTimeout(timer);
  });
}

export function fireAndRaceFirestoreWrites(
  writes: Array<{ promise: Promise<unknown>; operationType: OperationType; path: string | null }>,
  timeoutMs = 1200
): Promise<void> {
  if (writes.length === 0) return Promise.resolve();
  if (!isFirebaseConfigured) {
    writes.forEach((w) => w.promise.catch(() => {}));
    return Promise.resolve();
  }
  const effectiveMs =
    typeof navigator !== 'undefined' && navigator.onLine === false
      ? 50
      : timeoutMs;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const all = Promise.allSettled(
    writes.map((w) =>
      w.promise.catch((err) => {
        handleFirestoreError(err, w.operationType, w.path);
      })
    )
  );
  return Promise.race([
    all.then(() => undefined),
    new Promise<void>((resolve) => {
      timer = setTimeout(() => resolve(), effectiveMs);
    }),
  ]).finally(() => {
    if (timer) clearTimeout(timer);
  });
}

function getAuthApiBase(): string {
  if (typeof window === 'undefined') return '';
  const hostname = window.location.hostname;
  if (hostname === 'localhost' || hostname === '127.0.0.1' || hostname.endsWith('.run.app')) {
    return '';
  }
  return 'https://ais-pre-gftser6y7eip7eqqokrgd4-145385287677.asia-southeast1.run.app';
}

function fetchAuthWithTimeout(url: string, options: RequestInit = {}, timeoutMs = 2500): Promise<Response> {
  const controller = new AbortController();
  const id = setTimeout(() => controller.abort(), timeoutMs);
  return fetch(url, { ...options, signal: controller.signal }).finally(() => clearTimeout(id));
}

async function testConnection() {
  if (!isFirebaseConfigured) return;
  try {
    await withAsyncTimeout(getDocFromServer(doc(db, 'test', 'connection')), 3000, null);
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.warn('Operating in offline-first cache mode.');
    }
  }
}

testConnection();

export async function signInShopCloudAccount(params?: {
  email?: string;
  password?: string;
  displayName?: string;
  shopName?: string;
  phone?: string;
  operatorRole?: string;
  staffId?: string;
}): Promise<ShopCloudSession> {
  const rawInput = (params?.email || '').trim();
  const cleanEmail = rawInput.includes('@')
    ? rawInput.toLowerCase()
    : `${rawInput.replace(/[^a-zA-Z0-9]/g, '') || 'iqbalpharmacy'}@iqbalpharmacy.bd`;
  const cleanPassword = params?.password ? params.password.trim() : '';

  if (!rawInput || !cleanPassword) {
    throw new Error('অনুগ্রহ করে মোবাইল নম্বর বা ইমেইল এবং পাসওয়ার্ড দিন!');
  }

  let displayName = (params?.displayName || 'ইকবাল মাহমুদ (Owner)').trim();
  let shopName = (params?.shopName || 'ইকবাল ফার্মেসী').trim();
  let resolvedPhone = (params?.phone || '').trim();
  let operatorRole = (params?.operatorRole || 'owner').trim();
  let staffId = params?.staffId;
  let firebaseUid = '';
  let resolvedEmail = cleanEmail;
  let resolvedShopId = '';

  // 1. Primary authentication via backend scrypt + signed JWT
  const serverAuthResult = await loginViaServerApi(rawInput, cleanPassword);
  if (serverAuthResult?.user) {
    const u = serverAuthResult.user;
    firebaseUid = u.uid || u.ownerId || u.id || 'shop_owner_default';
    resolvedEmail = u.email || cleanEmail;
    resolvedPhone = u.phone || resolvedPhone || rawInput;
    displayName = u.displayName || u.ownerName || u.name || displayName;
    shopName = u.shopName || shopName;
    operatorRole = u.operatorRole || (u.role === 'owner' || u.roleTitle === 'owner' ? 'owner' : 'staff');
    staffId = u.staffId || u.id || staffId;
    resolvedShopId = u.shopId || '';
  } else if (isFirebaseConfigured) {
    // 2. Fallback to Firebase Auth email/password verification if backend server was unreachable
    try {
      if (auth.currentUser && auth.currentUser.email !== cleanEmail) {
        await withAsyncTimeout(signOut(auth), 1200, undefined);
      }
      const cred = await Promise.race([
        signInWithEmailAndPassword(auth, cleanEmail, cleanPassword),
        new Promise<never>((_, reject) => setTimeout(() => reject(new Error('auth-timeout')), 3000)),
      ]);
      firebaseUid = cred.user.uid;
      resolvedEmail = cred.user.email || cleanEmail;
      displayName = cred.user.displayName || displayName;
    } catch (err: unknown) {
      const errCode = (err as { code?: string })?.code;
      if (errCode === 'auth/wrong-password' || errCode === 'auth/invalid-credential') {
        throw new Error('ভুল পাসওয়ার্ড! অনুগ্রহ করে সঠিক পাসওয়ার্ড দিন।');
      }
      if (errCode === 'auth/user-not-found') {
        throw new Error('এই মোবাইল বা ইমেইলে কোনো একাউন্ট পাওয়া যায়নি!');
      }
      throw new Error('সার্ভারে লগইন যাচাই করা যায়নি। সঠিক তথ্য দিয়ে পুনরায় চেষ্টা করুন।');
    }
  } else {
    throw new Error('সার্ভারে লগইন যাচাই করা যায়নি। সঠিক তথ্য দিয়ে পুনরায় চেষ্টা করুন।');
  }

  // Ensure Firebase client has an active connection if needed for Firestore sync
  if (isFirebaseConfigured && !auth.currentUser) {
    await withAsyncTimeout(signInAnonymously(auth), 1500, null);
  }

  const resolvedDigits = (resolvedPhone || rawInput).replace(/[^0-9]/g, '');
  const resolvedBd11 = resolvedDigits.length >= 10 ? '0' + resolvedDigits.slice(-10) : resolvedDigits;
  const isMasterResolved =
    resolvedEmail.toLowerCase() === 'mhakbor2001@gmail.com' ||
    resolvedEmail.toLowerCase() === 'iqbalmahmud498@gmail.com' ||
    resolvedBd11 === '01629845006' ||
    resolvedBd11 === '01812358839';

  const finalShopId =
    resolvedShopId ||
    (isMasterResolved
      ? 'shop_iqbal_pharmacy'
      : resolvedBd11.length >= 6
      ? `shop_${resolvedBd11}`
      : `shop_${resolvedEmail.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 32)}`);

  const session: ShopCloudSession = {
    uid: firebaseUid || 'shop_owner_default',
    shopId: finalShopId,
    email: resolvedEmail,
    displayName,
    shopName,
    phone: resolvedPhone || '01812-358839',
    operatorRole,
    staffId,
    loggedInAt: Date.now(),
  };

  saveShopCloudSession(session);
  return session;
}

export async function registerNewShopOwnerAccount(params: {
  shopName: string;
  ownerName: string;
  email: string;
  phone: string;
  password: string;
  autoSaveSession?: boolean;
}): Promise<ShopCloudSession> {
  const rawEmail = (params.email || '').trim();
  const phone = (params.phone || '').trim();
  const cleanPhoneDigits = phone.replace(/[^0-9]/g, '');
  const isValidEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawEmail);
  const cleanEmail = isValidEmail
    ? rawEmail.toLowerCase()
    : `${cleanPhoneDigits || 'owner'}@iqbalpharmacy.bd`;
  const cleanPassword = params.password.trim();
  const displayName = params.ownerName.trim() || 'দোকান মালিক (Owner)';
  const shopName = params.shopName.trim() || 'ইকবাল ফার্মেসী';

  if (cleanPassword.length < 6) {
    throw new Error('পাসওয়ার্ড নূন্যতম ৬ অক্ষরের হতে হবে!');
  }
  if (!cleanPhoneDigits && !isValidEmail && !rawEmail) {
    throw new Error('অনুগ্রহ করে সঠিক মোবাইল নম্বর অথবা ইমেইল প্রদান করুন!');
  }

  let existingOwnerId = '';
  let existingStaffId = '';
  const safeEmailKey = cleanEmail.replace(/[^a-zA-Z0-9_-]/g, '_');
  const bd11 = cleanPhoneDigits.length >= 10 ? '0' + cleanPhoneDigits.slice(-10) : cleanPhoneDigits;
  const deterministicStaffId = cleanPhoneDigits.length >= 6
    ? `staff_owner_${bd11}`
    : `staff_owner_${safeEmailKey.slice(0, 32)}`;
  const deterministicOwnerUid = cleanPhoneDigits.length >= 6
    ? `shop_owner_${bd11}`
    : `shop_owner_${safeEmailKey.slice(0, 32)}`;

  if (isFirebaseConfigured && cleanPhoneDigits) {
    const snap = await withAsyncTimeout(
      getDoc(doc(db, 'registered_users', `user_phone_${cleanPhoneDigits}`)),
      1200,
      null
    );
    if (snap && snap.exists()) {
      const ex = snap.data();
      existingOwnerId = ex?.ownerId || '';
      existingStaffId = ex?.staffId || '';
    }
  }

  const timeoutPromise = (ms: number) =>
    new Promise<never>((_, reject) => setTimeout(() => reject(new Error('timeout')), ms));

  let firebaseUid = existingOwnerId;
  if (!firebaseUid && isFirebaseConfigured) {
    try {
      const cred = await Promise.race([
        createUserWithEmailAndPassword(auth, cleanEmail, cleanPassword),
        timeoutPromise(typeof navigator !== 'undefined' && navigator.onLine === false ? 100 : 1800),
      ]);
      firebaseUid = cred.user.uid;
      updateProfile(cred.user, { displayName }).catch(() => {});
    } catch (err: unknown) {
      const errorCode = (err as { code?: string })?.code;
      if (errorCode === 'auth/email-already-in-use') {
        try {
          const cred = await Promise.race([
            signInWithEmailAndPassword(auth, cleanEmail, cleanPassword),
            timeoutPromise(typeof navigator !== 'undefined' && navigator.onLine === false ? 100 : 1500),
          ]);
          firebaseUid = cred.user.uid;
        } catch {
          firebaseUid = deterministicOwnerUid;
        }
      } else if (errorCode === 'auth/weak-password') {
        throw new Error('পাসওয়ার্ড নূন্যতম ৬ অক্ষরের হতে হবে!');
      } else {
        firebaseUid = deterministicOwnerUid;
      }
    }
  }

  const finalOwnerUid = firebaseUid || deterministicOwnerUid;
  const finalStaffId = existingStaffId || deterministicStaffId;
  const isMasterAccount =
    cleanEmail === 'mhakbor2001@gmail.com' ||
    cleanEmail === 'iqbalmahmud498@gmail.com' ||
    bd11 === '01629845006' ||
    bd11 === '01812358839';
  const targetShopId = isMasterAccount
    ? 'shop_iqbal_pharmacy'
    : cleanPhoneDigits.length >= 6
    ? `shop_${bd11}`
    : `shop_${safeEmailKey.slice(0, 32)}`;
  const scopedStaffDocId = `${targetShopId}_${finalStaffId}`;

  // Register on primary server (server hashes password with scrypt; never store plaintext password anywhere)
  const srvRes = await fetchAuthWithTimeout(`${getAuthApiBase()}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
    body: JSON.stringify({
      phone,
      email: cleanEmail,
      password: cleanPassword,
      name: displayName,
      shopName,
      shopId: targetShopId,
      role: 'owner',
    }),
  }, 3000).catch(() => null);

  if (srvRes && !srvRes.ok) {
    const errJson = await srvRes.json().catch(() => null);
    if (srvRes.status === 400 || srvRes.status === 401 || srvRes.status === 403) {
      throw new Error(errJson?.error || 'নতুন শপ একাউন্ট নিবন্ধন অনুমোদিত নয়');
    }
  }

  // Persist sanitized user & staff profile metadata (NO plaintext password) to Firestore
  if (isFirebaseConfigured) {
    try {
      const userDocData = {
        ownerId: finalOwnerUid,
        shopId: targetShopId,
        staffId: finalStaffId,
        email: cleanEmail,
        phone,
        ownerName: displayName,
        name: displayName,
        shopName,
        hasPassword: true,
        role: 'owner',
        roleTitle: 'owner',
        status: isMasterAccount ? 'approved' : 'pending_approval',
        isApproved: isMasterAccount,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        updatedAtMs: Date.now(),
      };

      const staffDocData = {
        id: finalStaffId,
        shopId: targetShopId,
        ownerId: finalOwnerUid,
        name: isMasterAccount ? 'Owner' : displayName,
        roleTitle: 'owner',
        isMandatoryOwner: true,
        phone,
        email: cleanEmail,
        hasPassword: true,
        shift: 'সারাদিন (মূল তত্ত্বাবধান)',
        counterName: 'কাউন্টার ১ (Owner)',
        active: true,
        updatedAtMs: Date.now(),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };

      const writePromises: Promise<any>[] = [];
      if (cleanPhoneDigits) {
        writePromises.push(setDoc(doc(db, 'registered_users', `user_phone_${cleanPhoneDigits}`), userDocData, { merge: true }));
      }
      writePromises.push(setDoc(doc(db, 'registered_users', `user_email_${safeEmailKey}`), userDocData, { merge: true }));
      writePromises.push(setDoc(doc(db, 'staff', scopedStaffDocId), staffDocData, { merge: true }));
      await withAsyncTimeout(Promise.allSettled(writePromises), 1000, null);
    } catch (cloudErr) {
      console.warn('Failed to save sanitized metadata to Firestore:', cloudErr);
    }
  }

  const session: ShopCloudSession = {
    uid: finalOwnerUid,
    shopId: targetShopId,
    email: cleanEmail,
    displayName: `${displayName} (Owner)`,
    shopName,
    phone,
    operatorRole: 'owner',
    staffId: finalStaffId,
    loggedInAt: Date.now(),
  };

  if (params.autoSaveSession !== false) {
    saveShopCloudSession(session);
  } else if (isFirebaseConfigured) {
    await withAsyncTimeout(signOut(auth), 1000, undefined).catch(() => {});
  }
  return session;
}

export async function signInWithGoogle(): Promise<ShopCloudSession> {
  if (!isFirebaseConfigured) {
    throw new Error('Firebase কনফিগারেশন পাওয়া যায়নি। অনুগ্রহ করে মোবাইল নম্বর/ইমেইল ও পাসওয়ার্ড দিয়ে লগইন করুন।');
  }
  try {
    const res = await signInWithPopup(auth, googleProvider);
    const email = (res.user.email || '').toLowerCase();
    const isMasterEmail =
      email === 'mhakbor2001@gmail.com' ||
      email === 'iqbalmahmud498@gmail.com';
    const safeKey = email.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 32);
    const session: ShopCloudSession = {
      uid: res.user.uid,
      shopId: isMasterEmail ? 'shop_iqbal_pharmacy' : `shop_${safeKey}`,
      email,
      displayName: res.user.displayName || (isMasterEmail ? 'ইকবাল মাহমুদ (Owner)' : 'দোকান মালিক (Owner)'),
      shopName: isMasterEmail ? 'ইকবাল ফার্মেসী' : 'ফার্মেসী',
      phone: isMasterEmail ? '01812-358839' : '',
      operatorRole: 'owner',
      loggedInAt: Date.now(),
    };
    saveShopCloudSession(session);
    return session;
  } catch {
    throw new Error('Google লগইন সম্পন্ন হয়নি। অনুগ্রহ করে মোবাইল নম্বর/ইমেইল ও পাসওয়ার্ড দিয়ে লগইন করুন।');
  }
}

export async function logOutUser() {
  clearInMemoryAuthToken();
  saveShopCloudSession(null);
  try {
    localStorage.removeItem('pharma_local_registered_owners');
    localStorage.setItem(LOGGED_OUT_FLAG_KEY, '1');
    sessionStorage.setItem(EXPLICIT_LOGOUT_KEY, '1');
  } catch {
    // ignore
  }
  if (isFirebaseConfigured) {
    await withAsyncTimeout(signOut(auth), 1500, undefined);
  }
}

export function sanitizeString(val: string | undefined | null, maxLen: number, fallback = 'N/A'): string {
  const trimmed = (val || '').trim();
  if (!trimmed) return fallback.slice(0, maxLen);
  return trimmed.slice(0, maxLen);
}

export function sanitizeNumber(val: number | string | null | undefined, min = 0, max = 100000000): number {
  const num = Number(val);
  if (typeof num !== 'number' || Number.isNaN(num) || !Number.isFinite(num)) return min;
  return Math.min(max, Math.max(min, num));
}
