import { ShopCloudSession } from '../firebase';
import {
  AuditLogEntry,
  CartItem,
  CashClosingRecord,
  ClinicalAppointment,
  Customer,
  CustomMedicine,
  DeliveryOrderStatus,
  DigitalPrescription,
  HeldPosCart,
  HomeDeliveryOrder,
  InventoryItem,
  PriceAlert,
  PriceWatch,
  PublicQueueChamberSummary,
  PurchaseCartItem,
  PurchaseOrderRecord,
  ShopExpense,
  ShopProfile,
  StaffAttendanceRecord,
  StaffMember,
  StockTransferRecord,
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
  expenses?: ShopExpense[];
  stockTransfers?: StockTransferRecord[];
  purchaseOrders?: PurchaseOrderRecord[];
  attendance?: StaffAttendanceRecord[];
  appointments?: ClinicalAppointment[];
  prescriptions?: DigitalPrescription[];
  heldCarts?: HeldPosCart[];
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

function notifyUnauthorizedIf401(res: Response): void {
  if (res.status === 401 && typeof window !== 'undefined' && inMemoryAuthToken) {
    clearInMemoryAuthToken();
    window.dispatchEvent(new CustomEvent('pharmacy-auth-expired'));
  }
}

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
  } catch (err) {
    console.warn('saveIndexedDbSnapshot warning:', err);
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
      } catch (err) {
        console.warn('loadIndexedDbSnapshot tx warning:', err);
        clearTimeout(timer);
        resolve(null);
      }
    });
  } catch (err) {
    console.warn('loadIndexedDbSnapshot warning:', err);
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
  } catch (err) {
    console.warn('fetchAuthBootstrapStatus warning:', err);
  }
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
 * Fetch sanitized registered users & staff from authenticated backend server
 */
export async function fetchGlobalCloudUsers(): Promise<GlobalCloudUser[]> {
  try {
    const srvRes = await fetchWithTimeout(`${getApiBaseUrl()}/api/auth/users`, {
      method: 'GET',
      headers: { Accept: 'application/json', ...getAuthHeaders() },
      cache: 'no-store',
    }, 2500);
    notifyUnauthorizedIf401(srvRes);
    if (srvRes.ok) {
      const srvJson = await srvRes.json();
      if (srvJson?.ok && Array.isArray(srvJson.users)) {
        return (srvJson.users as GlobalCloudUser[]).map(stripUserSecrets);
      }
    }
  } catch (err) {
    console.warn('fetchGlobalCloudUsers warning:', err);
  }
  return [];
}

/**
 * Register or update a user in the primary server (server hashes password via scrypt)
 */
export async function registerGlobalCloudUser(
  newUser: GlobalCloudUser & { password?: string }
): Promise<boolean> {
  const { password, ...publicUser } = newUser;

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
    notifyUnauthorizedIf401(srvRes);
    if (!srvRes.ok) {
      const errJson = await srvRes.json().catch(() => null);
      if (srvRes.status === 400 || srvRes.status === 401 || srvRes.status === 403) {
        throw new Error(errJson?.error || 'অ্যাকাউন্ট নিবন্ধন অনুমোদিত নয়');
      }
      return false;
    }
    return true;
  } catch (err) {
    if (err instanceof Error && (err.message.includes('নূন্যতম') || err.message.includes('অ্যাডমিন') || err.message.includes('অনুমোদিত'))) {
      throw err;
    }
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

export async function fetchServerShopRegistrations(): Promise<Record<string, unknown>[]> {
  try {
    const srvRes = await fetchWithTimeout(`${getApiBaseUrl()}/api/shop-registrations`, {
      cache: 'no-store',
      headers: { ...getAuthHeaders() },
    }, 2500);
    notifyUnauthorizedIf401(srvRes);
    if (srvRes.ok) {
      const json = await srvRes.json();
      const list = Array.isArray(json?.registrations) ? json.registrations : [];
      return list.map(stripUserSecrets).sort((a: Record<string, unknown>, b: Record<string, unknown>) =>
        Number(b.registeredAtMs || 0) - Number(a.registeredAtMs || 0)
      );
    }
  } catch (err) {
    console.warn('fetchServerShopRegistrations warning:', err);
  }
  return [];
}

export async function upsertServerShopRegistration(reg: Record<string, unknown>): Promise<void> {
  const cleanReg = stripUserSecrets(reg || {});
  try {
    const res = await fetchWithTimeout(`${getApiBaseUrl()}/api/shop-registrations`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
      body: JSON.stringify({ registration: cleanReg }),
    }, 2500);
    notifyUnauthorizedIf401(res);
  } catch (err) {
    console.warn('upsertServerShopRegistration warning:', err);
  }
}

export async function updateServerShopRegistrationStatus(
  regId: string,
  status: 'approved' | 'rejected' | 'pending_approval',
  actionBy = 'Admin'
): Promise<void> {
  try {
    const res = await fetchWithTimeout(`${getApiBaseUrl()}/api/shop-registrations/${encodeURIComponent(regId)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
      body: JSON.stringify({ status, actionBy }),
    }, 2500);
    notifyUnauthorizedIf401(res);
  } catch (err) {
    console.warn('updateServerShopRegistrationStatus warning:', err);
  }
}

/**
 * Fetches the unified persistent state from authenticated Express backend.
 */
export async function fetchServerPharmacyState(): Promise<{
  hasData: boolean;
  updatedAtMs: number;
  serverRevision?: number;
  state: PharmacyPersistentState | null;
}> {
  try {
    if (!inMemoryAuthToken) {
      return { hasData: false, updatedAtMs: 0, serverRevision: 0, state: null };
    }
    const serverUrl = `${getApiBaseUrl()}/api/pharmacy-state`;
    const res = await fetchWithTimeout(serverUrl, {
      method: 'GET',
      headers: { Accept: 'application/json', ...getAuthHeaders() },
      cache: 'no-store',
    }, 2500);
    notifyUnauthorizedIf401(res);
    if (res.ok) {
      const data = await res.json();
      if (data && data.hasData && data.state) {
        return {
          hasData: true,
          updatedAtMs: data.updatedAtMs || 0,
          serverRevision: data.serverRevision || 0,
          state: {
            ...(data.state as PharmacyPersistentState),
            staffList: stripStaffSecrets(data.state.staffList),
          },
        };
      }
    }
  } catch (err) {
    console.warn('fetchServerPharmacyState warning:', err);
  }

  return { hasData: false, updatedAtMs: 0, serverRevision: 0, state: null };
}

/**
 * Push persistent state across devices via authenticated server API.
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

  if (!inMemoryAuthToken) {
    return payloadState;
  }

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
    notifyUnauthorizedIf401(res);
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
  } catch (err) {
    console.warn('pushServerPharmacyState warning:', err);
  }

  return payloadState;
}

export async function fetchAuditLogs(): Promise<AuditLogEntry[]> {
  try {
    const res = await fetchWithTimeout(`${getApiBaseUrl()}/api/audit-logs`, {
      headers: { Accept: 'application/json', ...getAuthHeaders() },
      cache: 'no-store',
    }, 2500);
    notifyUnauthorizedIf401(res);
    if (res.ok) {
      const json = await res.json();
      return Array.isArray(json?.logs) ? (json.logs as AuditLogEntry[]) : [];
    }
  } catch (err) {
    console.warn('fetchAuditLogs warning:', err);
  }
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
    notifyUnauthorizedIf401(res);
    if (res.ok) {
      const json = await res.json();
      return Array.isArray(json?.logs) ? (json.logs as AuditLogEntry[]) : [];
    }
  } catch (err) {
    console.warn('postAuditLog warning:', err);
  }
  return [];
}

export async function fetchCashClosings(): Promise<CashClosingRecord[]> {
  try {
    const res = await fetchWithTimeout(`${getApiBaseUrl()}/api/cash-closings`, {
      headers: { Accept: 'application/json', ...getAuthHeaders() },
      cache: 'no-store',
    }, 2500);
    notifyUnauthorizedIf401(res);
    if (res.ok) {
      const json = await res.json();
      return Array.isArray(json?.closings) ? (json.closings as CashClosingRecord[]) : [];
    }
  } catch (err) {
    console.warn('fetchCashClosings warning:', err);
  }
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
  notifyUnauthorizedIf401(res);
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
    notifyUnauthorizedIf401(res);
    if (res.ok) {
      const json = await res.json();
      return Array.isArray(json?.snapshots) ? (json.snapshots as SyncSnapshotRecord[]) : [];
    }
  } catch (err) {
    console.warn('fetchSnapshots warning:', err);
  }
  return [];
}

export async function restoreSnapshot(snapshotId: string): Promise<PharmacyPersistentState | null> {
  const res = await fetchWithTimeout(`${getApiBaseUrl()}/api/snapshots/restore`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
    body: JSON.stringify({ snapshotId }),
  }, 4000);
  notifyUnauthorizedIf401(res);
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
    notifyUnauthorizedIf401(res);
    if (res.ok) {
      const json = await res.json();
      return Array.isArray(json?.orders) ? (json.orders as HomeDeliveryOrder[]) : [];
    }
  } catch (err) {
    console.warn('fetchDeliveryOrders warning:', err);
  }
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
  notifyUnauthorizedIf401(res);
  const json = await res.json().catch(() => null);
  if (!res.ok || !json?.ok) {
    throw new Error(json?.error || 'ডেলিভারি স্ট্যাটাস আপডেট করা যায়নি');
  }
  return {
    order: (json.order as HomeDeliveryOrder) || null,
    orders: Array.isArray(json.orders) ? (json.orders as HomeDeliveryOrder[]) : [],
  };
}

export async function fetchPublicQueueSummary(dateStr?: string): Promise<PublicQueueChamberSummary[]> {
  try {
    const qs = dateStr ? `?date=${encodeURIComponent(dateStr)}` : '';
    const res = await fetchWithTimeout(`${getApiBaseUrl()}/api/public-queue${qs}`, {
      headers: { Accept: 'application/json' },
      cache: 'no-store',
    }, 3000);
    if (res.ok) {
      const json = await res.json();
      return Array.isArray(json?.summaries) ? (json.summaries as PublicQueueChamberSummary[]) : [];
    }
  } catch {
    // ignore offline fallback
  }
  return [];
}

export async function submitPublicAppointment(payload: {
  shopId?: string;
  chamber: ClinicalAppointment['chamber'];
  dateStr: string;
  patientName: string;
  patientPhone: string;
  patientAge?: string;
  complaint?: string;
  visitType?: 'chamber' | 'telehealth';
  telehealthMethod?: 'whatsapp' | 'google_meet' | 'zoom';
  timeSlot?: string;
  paymentMethod?: 'cash' | 'bkash' | 'nagad';
  paymentTxId?: string;
  feeBdt?: number;
}): Promise<ClinicalAppointment> {
  const res = await fetchWithTimeout(`${getApiBaseUrl()}/api/public-appointments`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  }, 5000);
  const json = await res.json().catch(() => null);
  if (!res.ok || !json?.ok || !json?.appointment) {
    throw new Error(json?.error || 'সিরিয়াল বুকিং সম্পন্ন করা যায়নি');
  }
  return json.appointment as ClinicalAppointment;
}

export async function fetchServerAppointments(): Promise<ClinicalAppointment[]> {
  try {
    const res = await fetchWithTimeout(`${getApiBaseUrl()}/api/appointments`, {
      headers: { Accept: 'application/json', ...getAuthHeaders() },
      cache: 'no-store',
    }, 2500);
    notifyUnauthorizedIf401(res);
    if (res.ok) {
      const json = await res.json();
      return Array.isArray(json?.appointments) ? (json.appointments as ClinicalAppointment[]) : [];
    }
  } catch {
    // ignore
  }
  return [];
}

export async function updateServerAppointment(
  id: string,
  patch: {
    status?: ClinicalAppointment['status'];
    paymentVerified?: boolean;
    meetingLink?: string;
  }
): Promise<ClinicalAppointment | null> {
  try {
    const res = await fetchWithTimeout(`${getApiBaseUrl()}/api/appointments/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
      body: JSON.stringify(patch),
    }, 3000);
    notifyUnauthorizedIf401(res);
    if (res.ok) {
      const json = await res.json();
      return (json?.appointment as ClinicalAppointment) || null;
    }
  } catch {
    // ignore
  }
  return null;
}


export interface AiPrescriptionItem {
  brandName: string;
  strength?: string;
  dosageForm?: string;
  dosageInstruction?: string;
  durationDays?: number;
  suggestedQty?: number;
}

export async function readPrescriptionViaAi(imageDataUrl: string): Promise<AiPrescriptionItem[]> {
  const res = await fetchWithTimeout(`${getApiBaseUrl()}/api/ai/read-prescription`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
    body: JSON.stringify({ image: imageDataUrl }),
  }, 20000);
  notifyUnauthorizedIf401(res);
  const json = await res.json().catch(() => null);
  if (!res.ok || !json?.ok) {
    throw new Error(json?.error || 'প্রেসক্রিপশন স্ক্যান করা যায়নি।');
  }
  return Array.isArray(json.items) ? (json.items as AiPrescriptionItem[]) : [];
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
        expenses: Array.isArray(candidate.expenses) ? candidate.expenses : [],
        stockTransfers: Array.isArray(candidate.stockTransfers) ? candidate.stockTransfers : [],
        purchaseOrders: Array.isArray(candidate.purchaseOrders) ? candidate.purchaseOrders : [],
        attendance: Array.isArray(candidate.attendance) ? candidate.attendance : [],
        appointments: Array.isArray(candidate.appointments) ? candidate.appointments : [],
        heldCarts: Array.isArray(candidate.heldCarts) ? candidate.heldCarts : [],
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
  } catch (err) {
    console.warn('parsePharmacyBackupJson warning:', err);
    return null;
  }
}
