import { ShopCloudSession } from '../firebase';
import {
  AuditLogEntry,
  CartItem,
  CashClosingRecord,
  Customer,
  CustomMedicine,
  DeliveryOrderStatus,
  HomeDeliveryOrder,
  InventoryItem,
  PriceAlert,
  PriceWatch,
  PurchaseCartItem,
  ShopProfile,
  StaffMember,
  SupplierPharmacy,
  SyncSnapshotRecord,
  Transaction,
} from '../types';

export interface PharmacyPersistentState {
  shopProfile: ShopProfile;
  inventory: InventoryItem[];
  customers: Customer[];
  transactions: Transaction[];
  staffList: StaffMember[];
  customMedicines: CustomMedicine[];
  priceWatches: PriceWatch[];
  priceAlerts: PriceAlert[];
  supplierPharmacies?: SupplierPharmacy[];
  auditLogs?: AuditLogEntry[];
  cashClosings?: CashClosingRecord[];
  deliveryOrders?: HomeDeliveryOrder[];
  deletedIds: string[];
  posCart: CartItem[];
  purchaseCart: PurchaseCartItem[];
  cloudSession?: ShopCloudSession | null;
  serverRevision?: number;
  updatedAtMs: number;
}

export interface GlobalCloudUser {
  id: string;
  uid?: string;
  shopId?: string;
  staffId?: string;
  ownerId?: string;
  phone: string;
  email: string;
  name: string;
  displayName?: string;
  ownerName?: string;
  shopName?: string;
  role?: string;
  roleTitle?: string;
  operatorRole?: string;
  status?: string;
  isApproved?: boolean;
  hasPassword?: boolean;
  updatedAtMs: number;
}

export interface AuthBootstrapStatus {
  needsBootstrap: boolean;
  hasOwnerAccount: boolean;
  envPasscodeConfigured: boolean;
}

// Strict in-memory JWT storage (never persisted to localStorage or sessionStorage)
let inMemoryAuthToken: string | null = null;

export function setInMemoryAuthToken(token: string | null): void {
  inMemoryAuthToken = token && token.trim() ? token.trim() : null;
}

export function getInMemoryAuthToken(): string | null {
  return inMemoryAuthToken;
}

export function clearInMemoryAuthToken(): void {
  inMemoryAuthToken = null;
}

export function getAuthHeaders(): Record<string, string> {
  return inMemoryAuthToken ? { Authorization: `Bearer ${inMemoryAuthToken}` } : {};
}

function stripUserSecrets<T extends Record<string, any>>(user: T): Omit<T, 'password' | 'passwordHash'> {
  const { password: _p, passwordHash: _ph, ...safe } = user;
  return safe;
}

function stripStaffSecrets(staffList: StaffMember[] | undefined): StaffMember[] {
  if (!Array.isArray(staffList)) return [];
  return staffList.map((st) => {
    const { password, ...rest } = st;
    return {
      ...rest,
      hasPassword: Boolean(st.hasPassword || password),
    };
  });
}

const IDB_NAME = 'iqbal_pharmacy_idb_v1';
const IDB_STORE = 'snapshots';
const IDB_KEY = 'latest_pharmacy_state';

// Universal Cross-Device Cloud Sync Endpoints (Works on any device, IP, and domain like iqbal-pharmacy.pages.dev)
const GLOBAL_CLOUD_OBJ_ID = 'ff808181a09d98f701a1b66f2a8d5cf6';
const GLOBAL_CLOUD_URL = `https://api.restful-api.dev/objects/${GLOBAL_CLOUD_OBJ_ID}`;

export function getApiBaseUrl(): string {
  if (typeof window === 'undefined') return '';
  const hostname = window.location.hostname;
  if (hostname === 'localhost' || hostname === '127.0.0.1' || hostname.endsWith('.run.app')) {
    return '';
  }
  return 'https://ais-pre-gftser6y7eip7eqqokrgd4-145385287677.asia-southeast1.run.app';
}

export function fetchWithTimeout(url: string, options: RequestInit = {}, timeoutMs = 2500): Promise<Response> {
  const controller = new AbortController();
  const id = setTimeout(() => controller.abort(), timeoutMs);
  return fetch(url, { ...options, signal: controller.signal }).finally(() => clearTimeout(id));
}

function openIdb(): Promise<IDBDatabase | null> {
  if (typeof window === 'undefined' || !('indexedDB' in window)) {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        resolve(null);
      }
    }, 1500);
    try {
      const req = window.indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          db.createObjectStore(IDB_STORE);
        }
      };
      req.onsuccess = () => {
        clearTimeout(timer);
        if (!settled) {
          settled = true;
          resolve(req.result);
        }
      };
      req.onerror = () => {
        clearTimeout(timer);
        if (!settled) {
          settled = true;
          resolve(null);
        }
      };
      req.onblocked = () => {
        clearTimeout(timer);
        if (!settled) {
          settled = true;
          resolve(null);
        }
      };
    } catch {
      clearTimeout(timer);
      if (!settled) {
        settled = true;
        resolve(null);
      }
    }
  });
}

export async function saveIndexedDbSnapshot(state: PharmacyPersistentState): Promise<void> {
  try {
    const db = await openIdb();
    if (!db) return;
    const cleanState: PharmacyPersistentState = {
      ...state,
      staffList: stripStaffSecrets(state.staffList),
    };
    await new Promise<void>((resolve) => {
      const timer = setTimeout(() => resolve(), 1500);
      try {
        const tx = db.transaction(IDB_STORE, 'readwrite');
        const store = tx.objectStore(IDB_STORE);
        store.put(cleanState, IDB_KEY);
        tx.oncomplete = () => {
          clearTimeout(timer);
          resolve();
        };
        tx.onerror = () => {
          clearTimeout(timer);
          resolve();
        };
        tx.onabort = () => {
          clearTimeout(timer);
          resolve();
        };
      } catch {
        clearTimeout(timer);
        resolve();
      }
    });
  } catch {
    // ignore IDB errors
  }
}

export async function loadIndexedDbSnapshot(): Promise<PharmacyPersistentState | null> {
  try {
    const db = await openIdb();
    if (!db) return null;
    return await new Promise<PharmacyPersistentState | null>((resolve) => {
      const timer = setTimeout(() => resolve(null), 1500);
      try {
        const tx = db.transaction(IDB_STORE, 'readonly');
        const store = tx.objectStore(IDB_STORE);
        const getReq = store.get(IDB_KEY);
        getReq.onsuccess = () => {
          clearTimeout(timer);
          const res = getReq.result as PharmacyPersistentState | undefined;
          resolve(res && typeof res === 'object' ? res : null);
        };
        getReq.onerror = () => {
          clearTimeout(timer);
          resolve(null);
        };
      } catch {
        clearTimeout(timer);
        resolve(null);
      }
    });
  } catch {
    return null;
  }
}

export async function fetchAuthBootstrapStatus(): Promise<AuthBootstrapStatus> {
  try {
    const res = await fetchWithTimeout(`${getApiBaseUrl()}/api/auth/bootstrap-status`, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      cache: 'no-store',
    }, 2500);
    if (res.ok) {
      const json = await res.json();
      return {
        needsBootstrap: Boolean(json?.needsBootstrap),
        hasOwnerAccount: Boolean(json?.hasOwnerAccount),
        envPasscodeConfigured: Boolean(json?.envPasscodeConfigured),
      };
    }
  } catch {}
  return { needsBootstrap: false, hasOwnerAccount: true, envPasscodeConfigured: false };
}

export async function bootstrapAdminAccount(params: {
  phone: string;
  email: string;
  password: string;
  name: string;
  shopName: string;
}): Promise<{ user: GlobalCloudUser; token: string }> {
  const res = await fetchWithTimeout(`${getApiBaseUrl()}/api/auth/bootstrap-admin`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  }, 4000);
  const json = await res.json().catch(() => null);
  if (!res.ok || !json?.ok) {
    throw new Error(json?.error || 'প্রথম অ্যাডমিন সেটআপ সম্পন্ন হয়নি।');
  }
  if (json.token) {
    setInMemoryAuthToken(json.token);
  }
  return { user: json.user as GlobalCloudUser, token: String(json.token || '') };
}

/**
 * Fetch all registered users from the multi-device global cloud database (without credentials)
 */
export async function fetchGlobalCloudUsers(): Promise<GlobalCloudUser[]> {
  try {
    const srvRes = await fetchWithTimeout(`${getApiBaseUrl()}/api/auth/users`, {
      method: 'GET',
      headers: { Accept: 'application/json', ...getAuthHeaders() },
      cache: 'no-store',
    }, 2500);
    if (srvRes.ok) {
      const srvJson = await srvRes.json();
      if (srvJson?.ok && Array.isArray(srvJson.users) && srvJson.users.length > 0) {
        return (srvJson.users as GlobalCloudUser[]).map(stripUserSecrets);
      }
    }
  } catch {}

  try {
    const res = await fetchWithTimeout(GLOBAL_CLOUD_URL, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      cache: 'no-store',
    }, 2500);
    if (!res.ok) return [];
    const json = await res.json();
    const data = json?.data;
    if (data && Array.isArray(data.users)) {
      return (data.users as GlobalCloudUser[]).map(stripUserSecrets);
    }
    return [];
  } catch {
    return [];
  }
}

/**
 * Register or update a user in the primary server (with transient password hashing) and sanitized metadata mirror
 */
export async function registerGlobalCloudUser(
  newUser: GlobalCloudUser & { password?: string }
): Promise<boolean> {
  const { password, ...publicUser } = newUser;

  // 1. Always persist to primary backend server first (server hashes password via scrypt)
  try {
    const srvUrl = `${getApiBaseUrl()}/api/auth/register`;
    const srvRes = await fetchWithTimeout(srvUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
      body: JSON.stringify({
        shopId: publicUser.shopId,
        phone: publicUser.phone,
        email: publicUser.email,
        ...(password ? { password } : {}),
        name: publicUser.name || publicUser.ownerName,
        shopName: publicUser.shopName,
        role: publicUser.role || 'owner',
      }),
    }, 3000);
    if (!srvRes.ok) {
      const errJson = await srvRes.json().catch(() => null);
      if (srvRes.status === 400 || srvRes.status === 403) {
        throw new Error(errJson?.error || 'অ্যাকাউন্ট নিবন্ধন অনুমোদিত নয়');
      }
    }
  } catch (err) {
    if (err instanceof Error && (err.message.includes('নূন্যতম') || err.message.includes('অ্যাডমিন') || err.message.includes('অনুমোদিত'))) {
      throw err;
    }
  }

  // 2. Sync sanitized user metadata (never passwords/hashes) to backup mirror
  try {
    const currentUsers = await fetchGlobalCloudUsers();
    const cleanDigits = (publicUser.phone || '').replace(/[^0-9]/g, '');
    const cleanEmail = (publicUser.email || '').toLowerCase().trim();
    const sanitizedEntry = stripUserSecrets({ ...publicUser, hasPassword: Boolean(password || publicUser.hasPassword) });

    const existingIdx = currentUsers.findIndex((u) => {
      const uDigits = (u.phone || '').replace(/[^0-9]/g, '');
      const uEmail = (u.email || '').toLowerCase().trim();
      return (
        (cleanDigits.length >= 6 && (uDigits === cleanDigits || uDigits.endsWith(cleanDigits) || cleanDigits.endsWith(uDigits))) ||
        (cleanEmail && uEmail && uEmail === cleanEmail) ||
        (publicUser.id && u.id === publicUser.id)
      );
    });

    if (existingIdx >= 0) {
      currentUsers[existingIdx] = stripUserSecrets({ ...currentUsers[existingIdx], ...sanitizedEntry });
    } else {
      currentUsers.push(sanitizedEntry);
    }

    let existingData: Record<string, any> = {};
    try {
      const gRes = await fetchWithTimeout(GLOBAL_CLOUD_URL, { cache: 'no-store' }, 2500);
      if (gRes.ok) {
        const gJson = await gRes.json();
        existingData = gJson?.data || {};
      }
    } catch {}

    const payload = {
      name: 'iqbal_pharmacy_global_db_v1',
      data: {
        ...existingData,
        users: currentUsers.map(stripUserSecrets),
        updatedAtMs: Date.now(),
      },
    };

    const putRes = await fetchWithTimeout(GLOBAL_CLOUD_URL, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }, 2500);

    return putRes.ok;
  } catch (err) {
    console.warn('registerGlobalCloudUser error:', err);
    return false;
  }
}

/**
 * Direct backend authentication via scrypt + signed JWT (stored in memory)
 */
export async function loginViaServerApi(
  ident: string,
  password: string
): Promise<{ user: GlobalCloudUser; token: string } | null> {
  const url = `${getApiBaseUrl()}/api/auth/login`;
  const res = await fetchWithTimeout(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ident, password }),
  }, 3500);

  if (!res.ok) {
    const errData = await res.json().catch(() => null);
    if (res.status === 400 || res.status === 401 || res.status === 403 || res.status === 404) {
      throw new Error(errData?.error || 'লগইন অনুমোদিত নয়! সঠিক মোবাইল নম্বর ও পাসওয়ার্ড দিন।');
    }
    return null;
  }

  const json = await res.json();
  if (json?.token) {
    setInMemoryAuthToken(json.token);
  }
  if (!json?.user) return null;
  return {
    user: stripUserSecrets(json.user) as GlobalCloudUser,
    token: String(json.token || ''),
  };
}

export async function changePasswordViaServerApi(
  currentPassword: string,
  newPassword: string
): Promise<void> {
  const res = await fetchWithTimeout(`${getApiBaseUrl()}/api/auth/change-password`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
    body: JSON.stringify({ currentPassword, newPassword }),
  }, 3000);
  const json = await res.json().catch(() => null);
  if (!res.ok || !json?.ok) {
    throw new Error(json?.error || 'পাসওয়ার্ড পরিবর্তন করা যায়নি');
  }
}

export async function fetchServerShopRegistrations(): Promise<any[]> {
  const merged = new Map<string, any>();
  const addItems = (list: any[]) => {
    if (!Array.isArray(list)) return;
    for (const r of list) {
      if (!r || !r.id) continue;
      const cleanR = stripUserSecrets(r);
      const prev = merged.get(r.id);
      const rTs = cleanR.updatedAtMs || cleanR.approvedAtMs || cleanR.cancelledAtMs || cleanR.registeredAtMs || 0;
      const pTs = prev?.updatedAtMs || prev?.approvedAtMs || prev?.cancelledAtMs || prev?.registeredAtMs || 0;
      if (!prev || rTs >= pTs) {
        merged.set(r.id, cleanR);
      }
    }
  };

  try {
    const srvRes = await fetchWithTimeout(`${getApiBaseUrl()}/api/shop-registrations`, {
      cache: 'no-store',
      headers: { ...getAuthHeaders() },
    }, 2500);
    if (srvRes.ok) {
      const json = await srvRes.json();
      addItems(json?.registrations || []);
    }
  } catch {}

  try {
    const gRes = await fetchWithTimeout(GLOBAL_CLOUD_URL, { cache: 'no-store' }, 2500);
    if (gRes.ok) {
      const gJson = await gRes.json();
      addItems(gJson?.data?.shopRegistrations || []);
    }
  } catch {}

  return Array.from(merged.values()).sort((a, b) => (b.registeredAtMs || 0) - (a.registeredAtMs || 0));
}

export async function upsertServerShopRegistration(reg: any): Promise<void> {
  const cleanReg = stripUserSecrets(reg || {});
  try {
    await fetchWithTimeout(`${getApiBaseUrl()}/api/shop-registrations`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
      body: JSON.stringify({ registration: cleanReg }),
    }, 2500).catch(() => {});
  } catch {}

  try {
    const gRes = await fetchWithTimeout(GLOBAL_CLOUD_URL, { cache: 'no-store' }, 2500);
    let existingData: Record<string, any> = {};
    if (gRes.ok) {
      const gJson = await gRes.json();
      existingData = gJson?.data || {};
    }
    const existingRegs: any[] = Array.isArray(existingData.shopRegistrations) ? [...existingData.shopRegistrations] : [];
    const idx = existingRegs.findIndex((r) => r.id === cleanReg.id);
    if (idx >= 0) {
      existingRegs[idx] = stripUserSecrets({ ...existingRegs[idx], ...cleanReg });
    } else {
      existingRegs.unshift(cleanReg);
    }
    await fetchWithTimeout(GLOBAL_CLOUD_URL, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'iqbal_pharmacy_global_db_v1',
        data: {
          ...existingData,
          shopRegistrations: existingRegs.map(stripUserSecrets),
          updatedAtMs: Date.now(),
        },
      }),
    }, 2500).catch(() => {});
  } catch {}
}

export async function updateServerShopRegistrationStatus(
  regId: string,
  status: 'approved' | 'rejected' | 'pending_approval',
  actionBy = '01629845006 / mhakbor2001@gmail.com'
): Promise<void> {
  const nowMs = Date.now();
  const isApproved = status === 'approved';
  try {
    await fetchWithTimeout(`${getApiBaseUrl()}/api/shop-registrations/${encodeURIComponent(regId)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
      body: JSON.stringify({ status, actionBy }),
    }, 2500).catch(() => {});
  } catch {}

  try {
    const gRes = await fetchWithTimeout(GLOBAL_CLOUD_URL, { cache: 'no-store' }, 2500);
    if (gRes.ok) {
      const gJson = await gRes.json();
      const existingData = gJson?.data || {};
      const existingRegs: any[] = Array.isArray(existingData.shopRegistrations) ? [...existingData.shopRegistrations] : [];
      const existingUsers: any[] = Array.isArray(existingData.users) ? [...existingData.users] : [];
      let matchedReg: any = null;
      const nextRegs = existingRegs.map((r) => {
        if (r.id !== regId) return stripUserSecrets(r);
        matchedReg = stripUserSecrets({
          ...r,
          status,
          isApproved,
          ...(isApproved ? { approvedAtMs: nowMs, approvedBy: actionBy } : { cancelledAtMs: nowMs, cancelledBy: actionBy }),
          updatedAtMs: nowMs,
        });
        return matchedReg;
      });
      const nextUsers = matchedReg
        ? existingUsers.map((u) => {
            const uD = String(u.phone || '').replace(/[^0-9]/g, '');
            const rD = String(matchedReg.phone || '').replace(/[^0-9]/g, '');
            const pMatch = rD.length >= 6 && (uD === rD || uD.endsWith(rD.slice(-10)));
            const eMatch = matchedReg.email && String(u.email || '').toLowerCase() === String(matchedReg.email).toLowerCase();
            return stripUserSecrets(pMatch || eMatch ? { ...u, status, isApproved, updatedAtMs: nowMs } : u);
          })
        : existingUsers.map(stripUserSecrets);

      await fetchWithTimeout(GLOBAL_CLOUD_URL, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: 'iqbal_pharmacy_global_db_v1',
          data: {
            ...existingData,
            shopRegistrations: nextRegs,
            users: nextUsers,
            updatedAtMs: nowMs,
          },
        }),
      }, 2500).catch(() => {});
    }
  } catch {}
}

/**
 * Fetches the unified persistent state across devices.
 * Checks Express server first for authoritative revision, plus cross-device cloud DB.
 */
export async function fetchServerPharmacyState(): Promise<{
  hasData: boolean;
  updatedAtMs: number;
  serverRevision?: number;
  state: PharmacyPersistentState | null;
}> {
  let globalCloudState: PharmacyPersistentState | null = null;
  let globalUpdatedAtMs = 0;

  try {
    const cloudRes = await fetchWithTimeout(GLOBAL_CLOUD_URL, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      cache: 'no-store',
    }, 2500);
    if (cloudRes.ok) {
      const cloudJson = await cloudRes.json();
      const cData = cloudJson?.data;
      if (cData && cData.state && Array.isArray(cData.state.inventory)) {
        globalCloudState = {
          ...(cData.state as PharmacyPersistentState),
          staffList: stripStaffSecrets(cData.state.staffList),
        };
        globalUpdatedAtMs = cData.updatedAtMs || globalCloudState.updatedAtMs || Date.now();
      }
    }
  } catch (e) {
    console.warn('Global cloud fetch notice:', e);
  }

  let serverState: PharmacyPersistentState | null = null;
  let serverUpdatedAtMs = 0;
  let serverRevision = 0;
  try {
    const serverUrl = `${getApiBaseUrl()}/api/pharmacy-state`;
    const res = await fetchWithTimeout(serverUrl, {
      method: 'GET',
      headers: { Accept: 'application/json', ...getAuthHeaders() },
      cache: 'no-store',
    }, 2500);
    if (res.ok) {
      const data = await res.json();
      if (data && data.hasData && data.state) {
        serverState = {
          ...(data.state as PharmacyPersistentState),
          staffList: stripStaffSecrets(data.state.staffList),
        };
        serverUpdatedAtMs = data.updatedAtMs || 0;
        serverRevision = data.serverRevision || 0;
      }
    }
  } catch {
    // ignore
  }

  if (serverState && (!globalCloudState || serverUpdatedAtMs >= globalUpdatedAtMs)) {
    return {
      hasData: true,
      updatedAtMs: serverUpdatedAtMs,
      serverRevision,
      state: serverState,
    };
  }

  if (globalCloudState) {
    return {
      hasData: true,
      updatedAtMs: globalUpdatedAtMs,
      serverRevision,
      state: globalCloudState,
    };
  }

  return { hasData: false, updatedAtMs: 0, serverRevision: 0, state: null };
}

/**
 * Push persistent state across devices.
 * Strips all staff secrets before writing anywhere.
 */
export async function pushServerPharmacyState(
  state: PharmacyPersistentState,
  mode: 'merge' | 'overwrite' = 'merge',
  unmarkedIds: string[] = []
): Promise<PharmacyPersistentState | null> {
  const payloadState: PharmacyPersistentState = {
    ...state,
    staffList: stripStaffSecrets(state.staffList),
    cloudSession: null,
  };

  // 1. Write to universal multi-device cloud database in background with strict timeout
  (async () => {
    try {
      let existingUsers: any[] = [];
      try {
        const curRes = await fetchWithTimeout(GLOBAL_CLOUD_URL, { cache: 'no-store' }, 2000);
        if (curRes.ok) {
          const curJson = await curRes.json();
          existingUsers = Array.isArray(curJson?.data?.users)
            ? curJson.data.users.map(stripUserSecrets)
            : [];
        }
      } catch {}

      const cloudPayload = {
        name: 'iqbal_pharmacy_global_db_v1',
        data: {
          state: payloadState,
          users: existingUsers,
          updatedAtMs: Date.now(),
        },
      };

      await fetchWithTimeout(GLOBAL_CLOUD_URL, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(cloudPayload),
      }, 2500).catch(() => {});
    } catch (err) {
      console.warn('Global cloud push notice:', err);
    }
  })();

  // 2. Write to Express server endpoint (authenticated via Bearer JWT)
  try {
    const serverUrl = `${getApiBaseUrl()}/api/pharmacy-state`;
    const res = await fetchWithTimeout(serverUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
      body: JSON.stringify({
        state: payloadState,
        mode,
        unmarkedIds,
      }),
    }, 3000);
    if (res.ok) {
      const data = await res.json();
      if (data?.state) {
        return {
          ...(data.state as PharmacyPersistentState),
          serverRevision: data.serverRevision,
        };
      }
      return payloadState;
    }
  } catch {
    // ignore
  }

  return payloadState;
}

export async function fetchAuditLogs(): Promise<AuditLogEntry[]> {
  try {
    const res = await fetchWithTimeout(`${getApiBaseUrl()}/api/audit-logs`, {
      headers: { Accept: 'application/json', ...getAuthHeaders() },
      cache: 'no-store',
    }, 2500);
    if (res.ok) {
      const json = await res.json();
      return Array.isArray(json?.logs) ? (json.logs as AuditLogEntry[]) : [];
    }
  } catch {}
  return [];
}

export async function postAuditLog(
  entry: Omit<AuditLogEntry, 'id' | 'timestampMs'> & { id?: string; timestampMs?: number }
): Promise<AuditLogEntry[]> {
  try {
    const res = await fetchWithTimeout(`${getApiBaseUrl()}/api/audit-logs`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
      body: JSON.stringify({ entry }),
    }, 2500);
    if (res.ok) {
      const json = await res.json();
      return Array.isArray(json?.logs) ? (json.logs as AuditLogEntry[]) : [];
    }
  } catch {}
  return [];
}

export async function fetchCashClosings(): Promise<CashClosingRecord[]> {
  try {
    const res = await fetchWithTimeout(`${getApiBaseUrl()}/api/cash-closings`, {
      headers: { Accept: 'application/json', ...getAuthHeaders() },
      cache: 'no-store',
    }, 2500);
    if (res.ok) {
      const json = await res.json();
      return Array.isArray(json?.closings) ? (json.closings as CashClosingRecord[]) : [];
    }
  } catch {}
  return [];
}

export async function postCashClosing(
  closing: Omit<CashClosingRecord, 'id' | 'closedAtMs'> & { id?: string; closedAtMs?: number }
): Promise<{ closing: CashClosingRecord | null; closings: CashClosingRecord[] }> {
  const res = await fetchWithTimeout(`${getApiBaseUrl()}/api/cash-closing`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
    body: JSON.stringify({ closing }),
  }, 3000);
  const json = await res.json().catch(() => null);
  if (!res.ok || !json?.ok) {
    throw new Error(json?.error || 'ক্যাশ ক্লোজিং সংরক্ষণ করা যায়নি');
  }
  return {
    closing: (json.closing as CashClosingRecord) || null,
    closings: Array.isArray(json.closings) ? (json.closings as CashClosingRecord[]) : [],
  };
}

export async function fetchSnapshots(): Promise<SyncSnapshotRecord[]> {
  try {
    const res = await fetchWithTimeout(`${getApiBaseUrl()}/api/snapshots`, {
      headers: { Accept: 'application/json', ...getAuthHeaders() },
      cache: 'no-store',
    }, 2500);
    if (res.ok) {
      const json = await res.json();
      return Array.isArray(json?.snapshots) ? (json.snapshots as SyncSnapshotRecord[]) : [];
    }
  } catch {}
  return [];
}

export async function restoreSnapshot(snapshotId: string): Promise<PharmacyPersistentState | null> {
  const res = await fetchWithTimeout(`${getApiBaseUrl()}/api/snapshots/restore`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
    body: JSON.stringify({ snapshotId }),
  }, 4000);
  const json = await res.json().catch(() => null);
  if (!res.ok || !json?.ok || !json?.state) {
    throw new Error(json?.error || 'স্ন্যাপশট রিস্টোর করা যায়নি');
  }
  return {
    ...(json.state as PharmacyPersistentState),
    serverRevision: json.serverRevision,
  };
}

export async function fetchDeliveryOrders(): Promise<HomeDeliveryOrder[]> {
  try {
    const res = await fetchWithTimeout(`${getApiBaseUrl()}/api/delivery-orders`, {
      headers: { Accept: 'application/json', ...getAuthHeaders() },
      cache: 'no-store',
    }, 2500);
    if (res.ok) {
      const json = await res.json();
      return Array.isArray(json?.orders) ? (json.orders as HomeDeliveryOrder[]) : [];
    }
  } catch {}
  return [];
}

export async function submitPublicDeliveryOrder(order: {
  shopId?: string;
  customerName: string;
  customerPhone: string;
  deliveryAddress: string;
  requestedItemsText: string;
  notes?: string;
  prescriptionImageDataUrl?: string;
}): Promise<HomeDeliveryOrder> {
  const res = await fetchWithTimeout(`${getApiBaseUrl()}/api/delivery-orders`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(order),
  }, 5000);
  const json = await res.json().catch(() => null);
  if (!res.ok || !json?.ok || !json?.order) {
    throw new Error(json?.error || 'হোম ডেলিভারি অর্ডার পাঠানো যায়নি');
  }
  return json.order as HomeDeliveryOrder;
}

export async function updateDeliveryOrderStatus(
  orderId: string,
  status?: DeliveryOrderStatus,
  convertedInvoiceNo?: string
): Promise<{ order: HomeDeliveryOrder | null; orders: HomeDeliveryOrder[] }> {
  const res = await fetchWithTimeout(`${getApiBaseUrl()}/api/delivery-orders/${encodeURIComponent(orderId)}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
    body: JSON.stringify({ status, convertedInvoiceNo }),
  }, 3000);
  const json = await res.json().catch(() => null);
  if (!res.ok || !json?.ok) {
    throw new Error(json?.error || 'ডেলিভারি স্ট্যাটাস আপডেট করা যায়নি');
  }
  return {
    order: (json.order as HomeDeliveryOrder) || null,
    orders: Array.isArray(json.orders) ? (json.orders as HomeDeliveryOrder[]) : [],
  };
}

export function downloadPharmacyBackupJson(state: PharmacyPersistentState): void {
  const cleanState: PharmacyPersistentState = {
    ...state,
    staffList: stripStaffSecrets(state.staffList),
    cloudSession: null,
  };
  const payload = {
    app: 'ইকবাল ফার্মেসী (Iqbal Pharmacy)',
    exportedAt: new Date().toISOString(),
    version: 4,
    state: cleanState,
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], {
    type: 'application/json;charset=utf-8',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  const dateStr = new Date().toISOString().slice(0, 10);
  link.href = url;
  link.download = `iqbal-pharmacy-backup-${dateStr}.json`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function parsePharmacyBackupJson(rawText: string): PharmacyPersistentState | null {
  try {
    const parsed = JSON.parse(rawText);
    if (!parsed || typeof parsed !== 'object') return null;
    const candidate = parsed.state && typeof parsed.state === 'object' ? parsed.state : parsed;
    if (
      Array.isArray(candidate.inventory) &&
      Array.isArray(candidate.transactions) &&
      Array.isArray(candidate.customers)
    ) {
      return {
        shopProfile: candidate.shopProfile,
        inventory: candidate.inventory,
        customers: candidate.customers,
        transactions: candidate.transactions,
        staffList: stripStaffSecrets(Array.isArray(candidate.staffList) ? candidate.staffList : []),
        customMedicines: Array.isArray(candidate.customMedicines) ? candidate.customMedicines : [],
        priceWatches: Array.isArray(candidate.priceWatches) ? candidate.priceWatches : [],
        priceAlerts: Array.isArray(candidate.priceAlerts) ? candidate.priceAlerts : [],
        supplierPharmacies: Array.isArray(candidate.supplierPharmacies) ? candidate.supplierPharmacies : [],
        auditLogs: Array.isArray(candidate.auditLogs) ? candidate.auditLogs : [],
        cashClosings: Array.isArray(candidate.cashClosings) ? candidate.cashClosings : [],
        deliveryOrders: Array.isArray(candidate.deliveryOrders) ? candidate.deliveryOrders : [],
        deletedIds: Array.isArray(candidate.deletedIds) ? candidate.deletedIds : [],
        posCart: Array.isArray(candidate.posCart) ? candidate.posCart : [],
        purchaseCart: Array.isArray(candidate.purchaseCart) ? candidate.purchaseCart : [],
        cloudSession: null,
        updatedAtMs: Date.now(),
      };
    }
    return null;
  } catch {
    return null;
  }
}
