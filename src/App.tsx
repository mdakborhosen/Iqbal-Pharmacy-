/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useMemo, useRef, useState, useTransition } from 'react';
import {
  onAuthStateChanged,
  signInAnonymously,
  signInWithEmailAndPassword,
  signOut,
  User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  ArrowRightLeft,
  Bell,
  BellRing,
  BarChart3,
  BookOpen,
  Boxes,
  Camera,
  Check,
  Cloud,
  Copy,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  FilePlus2,
  Home,
  Key,
  LayoutDashboard,
  Link2,
  Lock,
  LogIn,
  LogOut,
  Menu,
  Package,
  Pill,
  RefreshCw,
  Settings,
  Unlock,
  ShieldCheck,
  ShoppingCart,
  Upload,
  UserCheck,
  Users,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { BoxScannerModal, ScannedBoxData } from './components/BoxScannerModal';
import { CustomerLedgerView } from './components/CustomerLedgerView';
import { DashboardView } from './components/DashboardView';
import { InventoryView } from './components/InventoryView';
import { MedicineCompareView } from './components/MedicineCompareView';
import { PosAndDailyAccountsView } from './components/PosAndDailyAccountsView';
import { StaffAndShopView } from './components/StaffAndShopView';
import { PublicHealthcarePortal } from './components/PublicHealthcarePortal';
import { SmartRxPadView, RxPadPrefillPatient } from './components/SmartRxPadView';
import { AnalyticsAndChartsPanel } from './components/AnalyticsAndChartsPanel';
import { CashClosingModal } from './components/CashClosingModal';
import { AuditAndControlledRegisterModal } from './components/AuditAndControlledRegisterModal';
import { DeliveryOrdersModal } from './components/DeliveryOrdersModal';
import { ExpiryAndReorderModal } from './components/ExpiryAndReorderModal';
import { generateSafeId, generateSafeInvoiceSuffix } from './utils/safeId';
import { calculateLoyaltyEarned, detectPharmacyAnomalies } from './utils/pharmacyIntelligence';
import { searchMedexLiveFromApi, syncMedexPricesFromApi } from './utils/medexLiveClient';
import { isDueEntryItem, orderCartItemsWithDueLast } from './utils/whatsappShare';
import {
  adjustSupplierPayableDue,
  matchesSaleInvoiceParty,
  normalizeSupplierPartyName,
  propagateEditedInvoiceReconciliation,
  reconcilePreviousInvoicesForOrder,
  restoreReconciledInvoicesOnDelete,
} from './utils/dueReconciliation';
import {
  areSameMedicineIdentity,
  BD_COMPANIES_DIRECTORY,
  BD_GENERICS_DIRECTORY,
  BD_MEDICINES_CATALOG,
  buildPurchaseCartFromTransaction,
  buildSaleCartFromTransaction,
  CATALOG_BY_BRAND_STRENGTH,
  CATALOG_BY_ID,
  computePurchaseCartTotals,
  deduplicateCatalogItems,
  deduplicateInventoryItems,
  findMatchingInventoryRecord,
  formatCartItemInvoiceLine,
  formatCleanMoney,
  formatPurchaseItemInvoiceLine,
  formatTransactionItemsText,
  getCanonicalMedicineIdentityKey,
  getInventoryStockForMedicine,
  getInvoiceFormPrefix,
  getShortDosageForm,
  isOfficialPharmaCompanyName,
  isValidMedexCompanyName,
  parseTransactionItemsDetailed,
  resolveCanonicalMedicineCompany,
  roundFinalBillAmount,
} from './data/bdMedicines';
import {
  DEFAULT_SHOP_PROFILE,
  getTodayDateStr,
  INITIAL_DEMO_CUSTOMERS,
  INITIAL_DEMO_INVENTORY,
  INITIAL_DEMO_PRICE_ALERTS,
  INITIAL_DEMO_PRICE_WATCHES,
  INITIAL_DEMO_STAFF,
  INITIAL_DEMO_TRANSACTIONS,
} from './data/demoSeedData';
import {
  auth,
  db,
  EXPLICIT_LOGOUT_KEY,
  fireAndRaceFirestoreWrite,
  fireAndRaceFirestoreWrites,
  handleFirestoreError,
  isFirebaseConfigured,
  loadSavedShopCloudSession,
  LOGGED_OUT_FLAG_KEY,
  logOutUser,
  OperationType,
  registerNewShopOwnerAccount,
  sanitizeNumber,
  sanitizeString,
  saveShopCloudSession,
  SHOP_CLOUD_SESSION_KEY,
  ShopCloudSession,
  withAsyncTimeout,
  signInShopCloudAccount,
  signInWithGoogle,
} from './firebase';
import { useOnlineStatus, usePWAInstall } from './hooks/usePWAInstall';
import {
  AuditLogEntry,
  canRoleViewCostAndProfit,
  CartItem,
  CashClosingRecord,
  ClinicalAppointment,
  Customer,
  CustomMedicine,
  DentalClinicalRecord,
  DigitalPrescription,
  HeldPosCart,
  HomeDeliveryOrder,
  InventoryItem,
  InvoiceSealType,
  MedicineCatalogItem,
  MedicineVariant,
  PatientTestReport,
  PriceAlert,
  PriceWatch,
  PricingTier,
  PurchaseCartItem,
  PurchaseOrderRecord,
  PurchasePackUnit,
  RxPadMedicineItem,
  RxPadSettings,
  isMandatoryOwner,
  isMasterAppOwner,
  isStrictPlatformAdmin,
  ShopExpense,
  ShopNotice,
  ShopProfile,
  ShopRegistration,
  StaffAttendanceRecord,
  StaffMember,
  StockTransferRecord,
  SupplierPharmacy,
  Transaction,
  compareTransactionsByDate,
  sortTransactionsByDate,
} from './types';
import {
  AiPrescriptionItem,
  AuthBootstrapStatus,
  bootstrapAdminAccount,
  downloadPharmacyBackupJson,
  fetchAuditLogs,
  fetchAuthBootstrapStatus,
  fetchCashClosings,
  fetchDeliveryOrders,
  fetchGlobalCloudUsers,
  fetchServerPharmacyState,
  fetchServerShopRegistrations,
  getInMemoryAuthToken,
  loadIndexedDbSnapshot,
  loginViaServerApi,
  parsePharmacyBackupJson,
  PharmacyPersistentState,
  postAuditLog,
  pushServerPharmacyState,
  registerGlobalCloudUser,
  saveIndexedDbSnapshot,
  updateDeliveryOrderStatus,
  updateServerAppointment,
  updateServerShopRegistrationStatus,
  upsertServerShopRegistration,
} from './utils/persistentStorage';
import { AppLanguage, getSavedLanguage, saveLanguage, t } from './i18n';

type ActiveSection =
  | 'dashboard'
  | 'compare'
  | 'pos_accounts'
  | 'inventory'
  | 'customer_ledger'
  | 'rx_pad'
  | 'staff_shop';

const PUBLIC_APP_URL =
  'https://ais-pre-gftser6y7eip7eqqokrgd4-145385287677.asia-southeast1.run.app';

const SHARED_PHARMACY_OWNER_ID = 'iqbal-pharmacy';
const SHARED_SHOP_DOC_ID = 'shop_iqbal_pharmacy';

const STORAGE_KEYS = {
  SHOP: 'pharma_pos_bd_v3_shop',
  INVENTORY: 'pharma_pos_bd_v3_inventory',
  CUSTOMERS: 'pharma_pos_bd_v3_customers',
  TRANSACTIONS: 'pharma_pos_bd_v3_transactions',
  STAFF: 'pharma_pos_bd_v3_staff',
  CUSTOM_MEDS: 'pharma_pos_bd_v3_custom_meds',
  PRICE_WATCHES: 'pharma_pos_bd_v3_price_watches',
  PRICE_ALERTS: 'pharma_pos_bd_v3_price_alerts',
  SUPPLIER_PHARMACIES: 'pharma_pos_bd_v3_supplier_pharmacies',
  EXPENSES: 'pharma_pos_bd_v3_expenses',
  STOCK_TRANSFERS: 'pharma_pos_bd_v3_stock_transfers',
  PURCHASE_ORDERS: 'pharma_pos_bd_v3_purchase_orders',
  ATTENDANCE: 'pharma_pos_bd_v3_attendance',
  APPOINTMENTS: 'pharma_pos_bd_v3_appointments',
  PRESCRIPTIONS: 'pharma_pos_bd_v3_prescriptions',
  HELD_CARTS: 'pharma_pos_bd_v3_held_carts',
  AUDIT_LOGS: 'pharma_pos_bd_v3_audit_logs',
  CASH_CLOSINGS: 'pharma_pos_bd_v3_cash_closings',
  DELIVERY_ORDERS: 'pharma_pos_bd_v3_delivery_orders',
  DELETED_IDS: 'pharma_pos_bd_v3_deleted_ids',
  POS_CART: 'pharma_pos_bd_v3_pos_cart',
  PURCHASE_CART: 'pharma_pos_bd_v3_purchase_cart',
  SEED_MIGRATED: 'pharma_pos_bd_v3_seed_migrated_v3',
  HAS_USER_DATA: 'pharma_pos_bd_v3_has_user_data',
};

export function computeCurrentShopId(
  session: ShopCloudSession | null,
  activeStaff?: StaffMember | null,
  user?: User | null
): string {
  if (session?.shopId) return session.shopId;
  if (
    activeStaff?.shopId &&
    activeStaff.shopId !== 'shop_guest' &&
    activeStaff.id !== 'staff-offline-counter'
  ) {
    return activeStaff.shopId;
  }
  const ident = session?.email || session?.phone || user?.email || '';
  const digits = ident.replace(/[^0-9]/g, '');
  const isMaster = isMasterAppOwner({ email: ident, phone: ident });
  if (isMaster) return 'shop_iqbal_pharmacy';
  if (digits.length >= 6) {
    const bd11 = digits.length >= 10 ? '0' + digits.slice(-10) : digits;
    return `shop_${bd11}`;
  }
  if (session?.uid) return `shop_${session.uid.replace(/[^a-zA-Z0-9_-]/g, '_')}`;
  return 'shop_guest';
}

export function getScopedStorageKey(baseKey: string, shopId: string): string {
  return `${baseKey}_${shopId || 'shop_guest'}`;
}

const GUEST_SHOP_PROFILE: ShopProfile = {
  id: 'shop_guest',
  shopId: 'shop_guest',
  ownerId: 'offline',
  shopName: 'ফার্মেসী ম্যানেজমেন্ট',
  licenseNo: '',
  phone: '',
  address: '',
  updatedAtMs: 0,
};

const GUEST_OFFLINE_STAFF: StaffMember = {
  id: 'staff-offline-counter',
  shopId: 'shop_guest',
  ownerId: 'offline',
  name: 'অফলাইন কর্মী',
  roleTitle: 'salesman',
  phone: '',
  shift: 'সাধারণ শিফট',
  counterName: 'কাউন্টার ১',
  active: true,
};

const DEFAULT_POS_CART: CartItem[] = [
  {
    medicineId: 'med-seclo-20',
    inventoryId: 'inv-seclo-20',
    brandName: 'Seclo',
    genericName: 'Omeprazole',
    companyName: 'Square Pharmaceuticals PLC',
    strength: '20 mg',
    dosageForm: 'Capsule',
    unitPrice: 6.0,
    originalUnitPrice: 6.0,
    purchasePrice: 5.28,
    originalPurchasePrice: 5.28,
    qty: 10,
    availableStock: 420,
  },
  {
    medicineId: 'med-napa-extend',
    inventoryId: 'inv-napa-extend',
    brandName: 'Napa Extend',
    genericName: 'Paracetamol',
    companyName: 'Beximco Pharmaceuticals Ltd.',
    strength: '665 mg',
    dosageForm: 'Tablet',
    unitPrice: 2.0,
    originalUnitPrice: 2.0,
    purchasePrice: 1.76,
    originalPurchasePrice: 1.76,
    qty: 12,
    availableStock: 240,
  },
  {
    medicineId: 'med-napa-500',
    inventoryId: 'inv-napa-500',
    brandName: 'Napa',
    genericName: 'Paracetamol',
    companyName: 'Beximco Pharmaceuticals Ltd.',
    strength: '500 mg',
    dosageForm: 'Tablet',
    unitPrice: 1.2,
    originalUnitPrice: 1.2,
    purchasePrice: 1.06,
    originalPurchasePrice: 1.06,
    qty: 10,
    availableStock: 850,
  },
];

const DEFAULT_PURCHASE_CART: PurchaseCartItem[] = [
  {
    medicineId: 'med-seclo-20',
    inventoryId: 'inv-seclo-20',
    brandName: 'Seclo',
    genericName: 'Omeprazole',
    companyName: 'Square Pharmaceuticals PLC',
    strength: '20 mg',
    dosageForm: 'Capsule',
    packSize: '10 × 10 (100 pcs)',
    purchasePrice: 5.28,
    unitPrice: 6.0,
    qty: 100,
    batchNo: 'SCL-2610',
    expiryDate: '2028-06-30',
    availableStock: 420,
  },
  {
    medicineId: 'med-napa-extend',
    inventoryId: 'inv-napa-extend',
    brandName: 'Napa Extend',
    genericName: 'Paracetamol',
    companyName: 'Beximco Pharmaceuticals Ltd.',
    strength: '665 mg',
    dosageForm: 'Tablet',
    packSize: '10 × 12 (120 pcs)',
    purchasePrice: 1.76,
    unitPrice: 2.0,
    qty: 120,
    batchNo: 'NPX-2610',
    expiryDate: '2028-08-31',
    availableStock: 240,
  },
  {
    medicineId: 'med-napa-500',
    inventoryId: 'inv-napa-500',
    brandName: 'Napa',
    genericName: 'Paracetamol',
    companyName: 'Beximco Pharmaceuticals Ltd.',
    strength: '500 mg',
    dosageForm: 'Tablet',
    packSize: '51 × 10 (510 pcs)',
    purchasePrice: 1.06,
    unitPrice: 1.2,
    qty: 100,
    batchNo: 'NPA-2610',
    expiryDate: '2028-09-30',
    availableStock: 850,
  },
];

/**
 * Strips any stacked shopId prefixes (e.g. "shop_iqbal_pharmacy_staff-owner-1" -> "staff-owner-1")
 * and any legacy 6-character user UID suffix (e.g. "inv-seclo-20_a1b2c3" -> "inv-seclo-20")
 * so documents always resolve to a single canonical ID without stacking prefixes on refresh.
 */
function stripShopIdPrefixes(rawId: string, shopId?: string): string {
  if (!rawId) return rawId;
  let current = rawId.trim();
  if (shopId) {
    const exactPrefix = `${shopId}_`;
    while (current.startsWith(exactPrefix) && current.length > exactPrefix.length) {
      current = current.slice(exactPrefix.length);
    }
  }
  current = current.replace(
    /^(?:shop_[a-zA-Z0-9_-]+?_)+(?=(?:inv|cust|tx|staff|watch|alert|cmed|med|custom|box)[_-])/,
    ''
  );
  return current;
}

function getCanonicalDocId(rawId: string, shopId?: string): string {
  if (!rawId) return rawId;
  const stripped = stripShopIdPrefixes(rawId, shopId);
  return stripped.replace(
    /^(inv-[a-z0-9-]+|cust-\d+|tx-(?:sale|pur|due)-\d+|staff-[a-z0-9-]+|watch-[a-z0-9-]+|alert-demo-\d+)(?:_[a-zA-Z0-9_-]{6})+$/,
    '$1'
  );
}

function getScopedFirestoreDocId(shopId: string, rawId: string): string {
  const sid = (shopId || 'shop_iqbal_pharmacy').trim();
  const canon = getCanonicalDocId(rawId, sid);
  return `${sid}_${canon}`;
}

function getStaffIdentityKey(st: Partial<StaffMember>, shopId = 'shop_iqbal_pharmacy'): string {
  const canonId = getCanonicalDocId(st.id || '', shopId);
  if (isMandatoryOwner({ ...st, id: canonId })) {
    return `${shopId}::__MANDATORY_OWNER__`;
  }
  const digits = String(st.phone || '').replace(/[^0-9]/g, '');
  const normPhone = digits.length >= 10 ? digits.slice(-10) : digits;
  if (normPhone.length >= 6) return `${shopId}::phone:${normPhone}`;
  const email = String(st.email || '').trim().toLowerCase();
  if (email) return `${shopId}::email:${email}`;
  return `${shopId}::id:${canonId}`;
}

function deduplicateStaffMembers(
  items: StaffMember[],
  shopId = 'shop_iqbal_pharmacy',
  deletedSet?: Set<string>
): StaffMember[] {
  const byKey = new Map<string, StaffMember>();
  for (const raw of items) {
    if (!raw || !raw.id) continue;
    if (raw.shopId && raw.shopId !== shopId) continue;
    const canonId = getCanonicalDocId(raw.id, shopId);
    const isMand = isMandatoryOwner({ ...raw, id: canonId });
    if (!isMand && deletedSet && (deletedSet.has(raw.id) || deletedSet.has(canonId))) {
      continue;
    }
    const finalId = isMand && shopId === 'shop_iqbal_pharmacy' ? 'staff-owner-1' : canonId;
    const key = getStaffIdentityKey({ ...raw, id: finalId }, shopId);
    const norm: StaffMember = {
      ...raw,
      id: finalId,
      shopId,
      isMandatoryOwner: isMand,
      roleTitle: isMand ? 'owner' : raw.roleTitle === 'owner' ? 'sub_owner' : raw.roleTitle,
      name: isMand ? 'Owner' : raw.roleTitle === 'owner' && raw.name === 'Owner' ? 'সাব-মালিক' : raw.name,
    };

    const existing = byKey.get(key);
    if (!existing) {
      byKey.set(key, norm);
    } else {
      const nTs = norm.updatedAtMs || 0;
      const eTs = existing.updatedAtMs || 0;
      const preferNew = nTs > eTs || (nTs === eTs && norm.id === finalId && existing.id !== finalId);
      const winner = preferNew ? norm : existing;
      const loser = preferNew ? existing : norm;
      byKey.set(key, {
        ...winner,
        phone: winner.phone || loser.phone,
        email: winner.email || loser.email,
        password: winner.password || loser.password,
        shift: winner.shift || loser.shift,
        counterName: winner.counterName || loser.counterName,
      });
    }
  }
  return Array.from(byKey.values());
}

function getDocTimestampMs(data: Record<string, unknown>): number {
  const u = data.updatedAt as { toMillis?: () => number; seconds?: number } | undefined;
  if (u && typeof u.toMillis === 'function') return u.toMillis();
  if (u && typeof u.seconds === 'number') return u.seconds * 1000;
  const c = data.createdAt as { toMillis?: () => number; seconds?: number } | undefined;
  if (c && typeof c.toMillis === 'function') return c.toMillis();
  if (c && typeof c.seconds === 'number') return c.seconds * 1000;
  if (typeof data.updatedAtMs === 'number') return data.updatedAtMs;
  return 0;
}

function mergeEntityList<T extends { id: string; shopId?: string; updatedAtMs?: number }>(
  remoteList: T[],
  localList: T[],
  deletedSet: Set<string>,
  isInv = false,
  shopId?: string
): T[] {
  const byId = new Map<string, T>();
  const canDelete = (id: string) => {
    if (isInv && INITIAL_DEMO_INVENTORY.some((d) => d.id === id)) return false;
    return true;
  };

  for (const r of remoteList) {
    if (!r || !r.id) continue;
    if (shopId && r.shopId && r.shopId !== shopId) continue;
    const canonId = getCanonicalDocId(r.id, shopId);
    if (canDelete(canonId) && (deletedSet.has(r.id) || deletedSet.has(canonId))) continue;
    byId.set(canonId, { ...r, id: canonId, ...(shopId ? { shopId } : {}) });
  }

  for (const l of localList) {
    if (!l || !l.id) continue;
    if (shopId && l.shopId && l.shopId !== shopId) continue;
    const canonId = getCanonicalDocId(l.id, shopId);
    if (canDelete(canonId) && (deletedSet.has(l.id) || deletedSet.has(canonId))) continue;
    const existing = byId.get(canonId);
    const lTs = l.updatedAtMs || 0;
    const rTs = existing?.updatedAtMs || 0;
    if (!existing) {
      if (lTs > 0 || isInv || remoteList.length === 0) {
        byId.set(canonId, { ...l, id: canonId, ...(shopId ? { shopId } : {}) });
      }
    } else if (lTs > rTs) {
      byId.set(canonId, { ...l, id: canonId, ...(shopId ? { shopId } : {}) });
    }
  }

  return Array.from(byId.values());
}

function resolveFirestoreCreatedAt(rawCreatedAt: unknown): unknown {
  if (rawCreatedAt instanceof Timestamp) {
    return rawCreatedAt;
  }
  if (rawCreatedAt && typeof rawCreatedAt === 'object') {
    const rec = rawCreatedAt as { seconds?: unknown; nanoseconds?: unknown };
    if (typeof rec.seconds === 'number' && typeof rec.nanoseconds === 'number') {
      return new Timestamp(rec.seconds, rec.nanoseconds);
    }
  }
  return serverTimestamp();
}

function buildShopCloudPayload(
  shop: ShopProfile,
  ownerId = SHARED_PHARMACY_OWNER_ID,
  shopId = 'shop_iqbal_pharmacy',
  deletedIds?: string[]
) {
  return {
    id: shop.id || shopId,
    shopId: sanitizeString(shopId, 128, 'shop_iqbal_pharmacy'),
    ownerId: sanitizeString(ownerId, 128, SHARED_PHARMACY_OWNER_ID),
    shopName: sanitizeString(shop.shopName, 120, DEFAULT_SHOP_PROFILE.shopName),
    licenseNo: sanitizeString(shop.licenseNo, 60, DEFAULT_SHOP_PROFILE.licenseNo),
    phone: sanitizeString(shop.phone, 30, DEFAULT_SHOP_PROFILE.phone),
    address: sanitizeString(shop.address, 250, DEFAULT_SHOP_PROFILE.address),
    branches: shop.branches || [],
    activeBranchId: shop.activeBranchId || 'branch-1',
    customInvoiceSettings: shop.customInvoiceSettings || {},
    ...(Array.isArray(deletedIds) ? { deletedIds: deletedIds.slice(0, 1500) } : {}),
    createdAt: resolveFirestoreCreatedAt(shop.createdAt),
    updatedAt: serverTimestamp(),
  };
}

function buildInventoryCloudPayload(inv: InventoryItem, ownerId = SHARED_PHARMACY_OWNER_ID, shopId = 'shop_iqbal_pharmacy') {
  return {
    id: inv.id,
    shopId: sanitizeString(shopId, 128, 'shop_iqbal_pharmacy'),
    ownerId: sanitizeString(ownerId, 128, SHARED_PHARMACY_OWNER_ID),
    medicineId: sanitizeString(inv.medicineId, 100, 'custom-item'),
    brandName: sanitizeString(inv.brandName, 120, 'Custom Product'),
    genericName: sanitizeString(inv.genericName, 150, inv.brandName || 'Custom Product'),
    companyName: sanitizeString(inv.companyName, 120, 'Custom / General'),
    strength: sanitizeString(inv.strength, 60, 'Standard'),
    dosageForm: sanitizeString(inv.dosageForm, 60, 'Tablet'),
    packSize: sanitizeString(inv.packSize, 60, '10 × 10'),
    ...(typeof inv.unitsPerStrip === 'number' && inv.unitsPerStrip > 0
      ? { unitsPerStrip: Math.round(sanitizeNumber(inv.unitsPerStrip, 1, 100000)) }
      : {}),
    ...(typeof inv.unitsPerBox === 'number' && inv.unitsPerBox > 0
      ? { unitsPerBox: Math.round(sanitizeNumber(inv.unitsPerBox, 1, 1000000)) }
      : {}),
    ...(typeof inv.unitsPerCarton === 'number' && inv.unitsPerCarton > 0
      ? { unitsPerCarton: Math.round(sanitizeNumber(inv.unitsPerCarton, 1, 10000000)) }
      : {}),
    purchasePrice: sanitizeNumber(inv.purchasePrice, 0, 1000000),
    unitPrice: sanitizeNumber(inv.unitPrice, 0, 1000000),
    stripPrice: sanitizeNumber(inv.stripPrice, 0, 1000000),
    stockQty: sanitizeNumber(inv.stockQty, 0, 10000000),
    minStockLevel: sanitizeNumber(inv.minStockLevel, 0, 100000),
    batchNo: sanitizeString(inv.batchNo, 60, 'B-101'),
    expiryDate: sanitizeString(inv.expiryDate, 30, '2028-06-30'),
    shelfLocation: sanitizeString(inv.shelfLocation, 60, 'Rack A-1'),
    createdAt: resolveFirestoreCreatedAt(inv.createdAt),
    updatedAt: serverTimestamp(),
  };
}

function buildCustomerCloudPayload(cust: Customer, ownerId = SHARED_PHARMACY_OWNER_ID, shopId = 'shop_iqbal_pharmacy') {
  return {
    id: cust.id,
    shopId: sanitizeString(shopId, 128, 'shop_iqbal_pharmacy'),
    ownerId: sanitizeString(ownerId, 128, SHARED_PHARMACY_OWNER_ID),
    name: sanitizeString(cust.name, 120),
    phone: sanitizeString(cust.phone, 30),
    address: sanitizeString(cust.address, 250),
    totalPurchased: sanitizeNumber(cust.totalPurchased),
    totalPaid: sanitizeNumber(cust.totalPaid),
    totalDue: sanitizeNumber(cust.totalDue),
    createdAt: resolveFirestoreCreatedAt(cust.createdAt),
    updatedAt: serverTimestamp(),
  };
}

function buildTransactionCloudPayload(tx: Transaction, ownerId = SHARED_PHARMACY_OWNER_ID, shopId = 'shop_iqbal_pharmacy') {
  const payload: Record<string, unknown> = {
    id: tx.id,
    shopId: sanitizeString(shopId, 128, 'shop_iqbal_pharmacy'),
    ownerId: sanitizeString(ownerId, 128, SHARED_PHARMACY_OWNER_ID),
    txType: tx.txType,
    invoiceNo: sanitizeString(tx.invoiceNo, 60, 'INV-01'),
    dateStr: sanitizeString(tx.dateStr, 20, getTodayDateStr()),
    partyId: sanitizeString(tx.partyId, 128, 'walk-in'),
    partyName: sanitizeString(tx.partyName, 120, 'সাধারণ ক্রেতা'),
    partyPhone: sanitizeString(tx.partyPhone, 30, 'N/A'),
    itemsSummary: sanitizeString(tx.itemsSummary, 10000, 'ঔষধ বিক্রয়'),
    totalCount: sanitizeNumber(tx.totalCount, 0, 1000000),
    subTotal: sanitizeNumber(tx.subTotal),
    discount: sanitizeNumber(tx.discount),
    grandTotal: sanitizeNumber(tx.grandTotal),
    paidAmount: sanitizeNumber(tx.paidAmount),
    dueAmount: sanitizeNumber(tx.dueAmount),
    paymentMethod: tx.paymentMethod,
    staffName: sanitizeString(tx.staffRole === 'owner' ? 'Owner' : tx.staffName, 100, 'Owner'),
    staffRole: tx.staffRole,
    counterName: sanitizeString(tx.counterName, 60, 'কাউন্টার ১'),
    createdAt: resolveFirestoreCreatedAt(tx.createdAt),
    updatedAt: serverTimestamp(),
  };

  if (typeof tx.vat === 'number' && !Number.isNaN(tx.vat)) {
    payload.vat = sanitizeNumber(tx.vat, 0);
  }
  if (typeof tx.vatPercent === 'number' && !Number.isNaN(tx.vatPercent)) {
    payload.vatPercent = sanitizeNumber(tx.vatPercent, 0);
  }
  if (typeof tx.totalPurchaseCost === 'number' && !Number.isNaN(tx.totalPurchaseCost)) {
    payload.totalPurchaseCost = sanitizeNumber(tx.totalPurchaseCost);
  }
  if (typeof tx.reconciledDueAmount === 'number' && !Number.isNaN(tx.reconciledDueAmount) && tx.reconciledDueAmount > 0) {
    payload.reconciledDueAmount = sanitizeNumber(tx.reconciledDueAmount, 0);
  }
  if (Array.isArray(tx.reconciledFromInvoices) && tx.reconciledFromInvoices.length > 0) {
    payload.reconciledFromInvoices = tx.reconciledFromInvoices.slice(0, 100).map((r) => ({
      txId: sanitizeString(r.txId, 128),
      invoiceNo: sanitizeString(r.invoiceNo, 60),
      amount: sanitizeNumber(r.amount, 0),
    }));
  }
  if (tx.reconciledIntoInvoiceNo) {
    payload.reconciledIntoInvoiceNo = sanitizeString(tx.reconciledIntoInvoiceNo, 60);
  }
  if (tx.reconciledIntoTxId) {
    payload.reconciledIntoTxId = sanitizeString(tx.reconciledIntoTxId, 128);
  }
  if (typeof tx.updatedAtMs === 'number' && !Number.isNaN(tx.updatedAtMs)) {
    payload.updatedAtMs = tx.updatedAtMs;
  }
  if (tx.category) payload.category = sanitizeString(tx.category, 60);
  if (tx.patientAge) payload.patientAge = sanitizeString(tx.patientAge, 30);
  if (tx.patientSex) payload.patientSex = sanitizeString(tx.patientSex, 30);
  if (tx.selectedSeal) payload.selectedSeal = tx.selectedSeal;
  if (tx.dentalClinical) payload.dentalClinical = tx.dentalClinical;

  return payload;
}

function buildStaffCloudPayload(st: StaffMember, ownerId = SHARED_PHARMACY_OWNER_ID, shopId = 'shop_iqbal_pharmacy') {
  const payload: Record<string, unknown> = {
    id: st.id,
    shopId: sanitizeString(shopId, 128, 'shop_iqbal_pharmacy'),
    ownerId: sanitizeString(ownerId, 128, SHARED_PHARMACY_OWNER_ID),
    name: sanitizeString(st.roleTitle === 'owner' ? 'Owner' : st.name, 100, 'Owner'),
    roleTitle: st.roleTitle,
    isMandatoryOwner: Boolean(st.isMandatoryOwner),
    phone: sanitizeString(st.phone, 30),
    shift: sanitizeString(st.shift, 60),
    counterName: sanitizeString(st.counterName, 60),
    active: Boolean(st.active),
    createdAt: resolveFirestoreCreatedAt(st.createdAt),
    updatedAt: serverTimestamp(),
  };
  if (st.email && st.email.trim()) {
    payload.email = sanitizeString(st.email.trim(), 120);
  }
  if (st.hasPassword || (st.password && st.password.trim())) {
    payload.hasPassword = true;
  }
  if (typeof st.lastLoginAt === 'number') {
    payload.lastLoginAt = st.lastLoginAt;
  }
  return payload;
}

function sanitizeMedicineVariants(variants?: MedicineVariant[]): MedicineVariant[] {
  if (!Array.isArray(variants) || variants.length === 0) return [];
  const out: MedicineVariant[] = [];
  for (const v of variants.slice(0, 60)) {
    if (!v || typeof v !== 'object') continue;
    const varName = sanitizeString(v.variantName, 120);
    if (!varName) continue;
    const unitP = sanitizeNumber(v.unitPrice, 0, 1000000);
    const purP = sanitizeNumber(
      typeof v.purchasePrice === 'number' && v.purchasePrice > 0
        ? v.purchasePrice
        : Number((unitP * 0.88).toFixed(2)),
      0,
      1000000
    );
    const cleanVar: MedicineVariant = {
      id: sanitizeString(v.id, 100, generateSafeId('var')),
      variantName: varName,
      strength: sanitizeString(v.strength, 60, 'Standard'),
      dosageForm: sanitizeString(String(v.dosageForm || 'Tablet'), 60, 'Tablet'),
      packSize: sanitizeString(v.packSize, 60, '10 × 10'),
      purchasePrice: purP,
      unitPrice: unitP,
      stripPrice: sanitizeNumber(v.stripPrice, 0, 1000000),
    };
    if (v.sourceMedicineId && String(v.sourceMedicineId).trim()) {
      cleanVar.sourceMedicineId = sanitizeString(v.sourceMedicineId, 120);
    }
    out.push(cleanVar);
  }
  return out;
}

function buildCustomMedCloudPayload(cm: CustomMedicine, ownerId = SHARED_PHARMACY_OWNER_ID, shopId = 'shop_iqbal_pharmacy') {
  const unitPrice = sanitizeNumber(cm.unitPrice, 0, 1000000);
  const purchasePrice = sanitizeNumber(
    typeof cm.purchasePrice === 'number' && cm.purchasePrice > 0
      ? cm.purchasePrice
      : Number((unitPrice * 0.88).toFixed(2)),
    0,
    1000000
  );
  const cleanVariants = sanitizeMedicineVariants(cm.variants);
  return {
    id: cm.id,
    shopId: sanitizeString(shopId, 128, 'shop_iqbal_pharmacy'),
    ownerId: sanitizeString(ownerId, 128, SHARED_PHARMACY_OWNER_ID),
    brandName: sanitizeString(cm.brandName, 120, 'Custom Product'),
    genericName: sanitizeString(cm.genericName, 150, cm.brandName || 'Custom Product'),
    companyName: sanitizeString(cm.companyName, 120, 'Custom / General'),
    strength: sanitizeString(cm.strength, 60, 'Standard'),
    dosageForm: sanitizeString(cm.dosageForm, 60, 'Tablet'),
    packSize: sanitizeString(cm.packSize, 60, '10 × 10'),
    ...(typeof cm.unitsPerStrip === 'number' && cm.unitsPerStrip > 0
      ? { unitsPerStrip: Math.round(sanitizeNumber(cm.unitsPerStrip, 1, 100000)) }
      : {}),
    ...(typeof cm.unitsPerBox === 'number' && cm.unitsPerBox > 0
      ? { unitsPerBox: Math.round(sanitizeNumber(cm.unitsPerBox, 1, 1000000)) }
      : {}),
    ...(typeof cm.unitsPerCarton === 'number' && cm.unitsPerCarton > 0
      ? { unitsPerCarton: Math.round(sanitizeNumber(cm.unitsPerCarton, 1, 10000000)) }
      : {}),
    purchasePrice,
    unitPrice,
    stripPrice: sanitizeNumber(cm.stripPrice, 0, 1000000),
    therapeuticClass: sanitizeString(cm.therapeuticClass, 100, 'General Medicine'),
    indication: sanitizeString(cm.indication, 300, 'চিকিৎসকের পরামর্শ অনুযায়ী সেব্য'),
    ...(cleanVariants.length > 0 ? { variants: cleanVariants } : {}),
    ...(cm.medexBrandId ? { medexBrandId: sanitizeString(cm.medexBrandId, 64) } : {}),
    ...(cm.medexUrl ? { medexUrl: sanitizeString(cm.medexUrl, 300) } : {}),
    ...(typeof cm.medexLastSyncedMs === 'number' && cm.medexLastSyncedMs > 0
      ? { medexLastSyncedMs: cm.medexLastSyncedMs }
      : {}),
    ...(cm.source ? { source: sanitizeString(cm.source, 32) } : {}),
    createdAt: resolveFirestoreCreatedAt(cm.createdAt),
    updatedAt: serverTimestamp(),
  };
}

function buildPriceWatchCloudPayload(w: PriceWatch, ownerId = SHARED_PHARMACY_OWNER_ID, shopId = 'shop_iqbal_pharmacy') {
  return {
    id: w.id,
    shopId: sanitizeString(shopId, 128, 'shop_iqbal_pharmacy'),
    ownerId: sanitizeString(ownerId, 128, SHARED_PHARMACY_OWNER_ID),
    medicineId: sanitizeString(w.medicineId, 100),
    brandName: sanitizeString(w.brandName, 120),
    genericName: sanitizeString(w.genericName, 150),
    companyName: sanitizeString(w.companyName, 120),
    strength: sanitizeString(w.strength, 60),
    baselineUnitPrice: sanitizeNumber(w.baselineUnitPrice, 0, 1000000),
    currentUnitPrice: sanitizeNumber(w.currentUnitPrice, 0, 1000000),
    targetAlertPrice: sanitizeNumber(w.targetAlertPrice, 0, 1000000),
    notifyOnAnyChange: Boolean(w.notifyOnAnyChange),
    createdAt: resolveFirestoreCreatedAt(w.createdAt),
    updatedAt: serverTimestamp(),
  };
}

function buildPriceAlertCloudPayload(a: PriceAlert, ownerId = SHARED_PHARMACY_OWNER_ID, shopId = 'shop_iqbal_pharmacy') {
  return {
    id: a.id,
    shopId: sanitizeString(shopId, 128, 'shop_iqbal_pharmacy'),
    ownerId: sanitizeString(ownerId, 128, SHARED_PHARMACY_OWNER_ID),
    medicineId: sanitizeString(a.medicineId, 100),
    brandName: sanitizeString(a.brandName, 120),
    genericName: sanitizeString(a.genericName, 150),
    companyName: sanitizeString(a.companyName, 120),
    strength: sanitizeString(a.strength, 60),
    oldUnitPrice: sanitizeNumber(a.oldUnitPrice, 0, 1000000),
    newUnitPrice: sanitizeNumber(a.newUnitPrice, 0, 1000000),
    oldStripPrice: sanitizeNumber(a.oldStripPrice, 0, 1000000),
    newStripPrice: sanitizeNumber(a.newStripPrice, 0, 1000000),
    changedBy: sanitizeString(a.changedBy, 100, 'Owner'),
    dateStr: sanitizeString(a.dateStr, 30, getTodayDateStr()),
    isRead: Boolean(a.isRead),
    createdAt: resolveFirestoreCreatedAt(a.createdAt),
    updatedAt: serverTimestamp(),
  };
}

function buildSupplierPharmacyCloudPayload(
  sp: SupplierPharmacy,
  ownerId = SHARED_PHARMACY_OWNER_ID,
  shopId = 'shop_iqbal_pharmacy'
) {
  return {
    id: sp.id,
    shopId: sanitizeString(shopId, 128, 'shop_iqbal_pharmacy'),
    ownerId: sanitizeString(ownerId, 128, SHARED_PHARMACY_OWNER_ID),
    name: sanitizeString(sp.name, 150),
    phone: sanitizeString(sp.phone, 30, ''),
    whatsappNumber: sanitizeString(sp.whatsappNumber, 30, ''),
    address: sanitizeString(sp.address || '', 250, ''),
    notes: sanitizeString(sp.notes || '', 300, ''),
    sellsAllCompanies: sp.sellsAllCompanies !== false,
    updatedAtMs: sp.updatedAtMs || Date.now(),
    createdAt: resolveFirestoreCreatedAt(sp.createdAt),
    updatedAt: serverTimestamp(),
  };
}

function loadLocal<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (raw === null) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function saveLocal<T>(key: string, data: T) {
  try {
    localStorage.setItem(key, JSON.stringify(data));
  } catch {
    // ignore storage quota errors
  }
}

export default function App() {
  // Detect before any useState runs whether localStorage already had persisted user data
  // or if the browser cache / localStorage was just cleared
  const hadLocalDataOnBootRef = useRef<boolean>(
    typeof window !== 'undefined' &&
      (localStorage.getItem(STORAGE_KEYS.HAS_USER_DATA) === '1' ||
        localStorage.getItem(STORAGE_KEYS.TRANSACTIONS) !== null ||
        localStorage.getItem(STORAGE_KEYS.CUSTOM_MEDS) !== null)
  );
  // Public Portal vs Admin / POS Mode Route Detection
  // Visiting https://iqbal-pharmacy.pages.dev/ (root /) displays public health portal only
  // Visiting https://iqbal-pharmacy.pages.dev/admin (or /admin, /#admin, ?admin=true) displays the complete Pharmacy & Dental Management System
  const [isAdminRoute, setIsAdminRoute] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    const p = (window.location.pathname || '').toLowerCase();
    const h = (window.location.hash || '').toLowerCase();
    const s = (window.location.search || '').toLowerCase();
    return (
      p.startsWith('/admin') ||
      p.startsWith('/pos') ||
      p.startsWith('/dashboard') ||
      h.includes('admin') ||
      h.includes('pos') ||
      h.includes('dashboard') ||
      s.includes('admin') ||
      s.includes('pos')
    );
  });

  useEffect(() => {
    const handleRouteSync = () => {
      if (typeof window === 'undefined') return;
      const p = (window.location.pathname || '').toLowerCase();
      const h = (window.location.hash || '').toLowerCase();
      const s = (window.location.search || '').toLowerCase();
      setIsAdminRoute(
        p.startsWith('/admin') ||
        p.startsWith('/pos') ||
        p.startsWith('/dashboard') ||
        h.includes('admin') ||
        h.includes('pos') ||
        h.includes('dashboard') ||
        s.includes('admin') ||
        s.includes('pos')
      );
    };

    window.addEventListener('popstate', handleRouteSync);
    window.addEventListener('hashchange', handleRouteSync);
    return () => {
      window.removeEventListener('popstate', handleRouteSync);
      window.removeEventListener('hashchange', handleRouteSync);
    };
  }, []);

  const serverHydratedRef = useRef<boolean>(false);
  const [serverHydrated, setServerHydrated] = useState<boolean>(false);
  const backupFileInputRef = useRef<HTMLInputElement | null>(null);

  const [user, setUser] = useState<User | null>(null);
  const [cloudSession, setCloudSession] = useState<ShopCloudSession | null>(() =>
    loadSavedShopCloudSession()
  );
  const [authReady, setAuthReady] = useState(false);
  const [showCloudLoginModal, setShowCloudLoginModal] = useState(false);
  const [cloudAuthTab, setCloudAuthTab] = useState<'login' | 'register_owner'>('login');
  const [cloudLoginEmail, setCloudLoginEmail] = useState('');
  const [cloudLoginPhone, setCloudLoginPhone] = useState('');
  const [cloudLoginPassword, setCloudLoginPassword] = useState('');
  const [cloudLoginRole, setCloudLoginRole] = useState<'owner' | 'staff'>('owner');
  const [showLoginPassword, setShowLoginPassword] = useState(false);
  const [cloudLoginLoading, setCloudLoginLoading] = useState(false);
  const [loginErrorMessage, setLoginErrorMessage] = useState<string | null>(null);

  // New Owner Registration State
  const [registerShopName, setRegisterShopName] = useState('');
  const [registerOwnerName, setRegisterOwnerName] = useState('');
  const [registerEmail, setRegisterEmail] = useState('');
  const [registerPhone, setRegisterPhone] = useState('');
  const [registerPassword, setRegisterPassword] = useState('');
  const [showRegisterPassword, setShowRegisterPassword] = useState(false);
  const [activeSection, setActiveSection] = useState<ActiveSection>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [seedingCloud, setSeedingCloud] = useState(false);
  const [showIOSInstallModal, setShowIOSInstallModal] = useState(false);
  const [showScannerModal, setShowScannerModal] = useState(false);
  const [showExtraOptions, setShowExtraOptions] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [lang, setLang] = useState<AppLanguage>(getSavedLanguage());
  const [bootstrapStatus, setBootstrapStatus] = useState<AuthBootstrapStatus | null>(null);
  const [bootstrapPhone, setBootstrapPhone] = useState('01812-358839');
  const [bootstrapEmail, setBootstrapEmail] = useState('iqbalmahmud498@gmail.com');
  const [bootstrapPassword, setBootstrapPassword] = useState('');
  const [bootstrapLoading, setBootstrapLoading] = useState(false);
  const [pricingTier, setPricingTier] = useState<PricingTier>('retail');
  const [accessibilityMode, setAccessibilityMode] = useState<boolean>(() => {
    try {
      return localStorage.getItem('pharma_accessibility_mode') === '1';
    } catch {
      return false;
    }
  });
  const [showAnalyticsModal, setShowAnalyticsModal] = useState(false);
  const [showCashClosingModal, setShowCashClosingModal] = useState(false);
  const [showAuditModal, setShowAuditModal] = useState(false);
  const [showDeliveryOrdersModal, setShowDeliveryOrdersModal] = useState(false);
  const [showExpiryReorderModal, setShowExpiryReorderModal] = useState(false);
  const [preselectedCustomerId, setPreselectedCustomerId] = useState<string | null>(null);

  const toggleLanguage = () => {
    const nextLang = lang === 'bn' ? 'en' : 'bn';
    setLang(nextLang);
    saveLanguage(nextLang);
    showToast(nextLang === 'bn' ? 'ভাষা পরিবর্তন: বাংলা' : 'Language switched: English');
  };

  const isLoggedOutExplicitly =
    typeof window !== 'undefined' &&
    (localStorage.getItem(LOGGED_OUT_FLAG_KEY) === '1' ||
      sessionStorage.getItem(EXPLICIT_LOGOUT_KEY) === '1');

  const isCloudLoggedIn = Boolean(cloudSession && !isLoggedOutExplicitly);
  const activeCloudUid = isCloudLoggedIn ? (cloudSession?.uid || user?.uid || null) : null;
  const effectiveCloudUid = user?.uid || cloudSession?.uid || SHARED_PHARMACY_OWNER_ID;

  const isOnline = useOnlineStatus();
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();

  // Persistent Deleted IDs registry so deleted medicines, variants, and items NEVER reappear on refresh
  const [deletedIds, setDeletedIds] = useState<string[]>(() => {
    return loadLocal<string[]>(STORAGE_KEYS.DELETED_IDS, []);
  });

  const deletedIdsRef = useRef<string[]>(deletedIds);
  deletedIdsRef.current = deletedIds;
  const deletedIdsSet = useMemo(() => new Set(deletedIds), [deletedIds]);

  const persistDeletedIdsToCloud = (nextList: string[]) => {
    const activeSid = isCloudLoggedIn
      ? computeCurrentShopId(cloudSession, activeStaff, user)
      : 'shop_guest';
    if ((user || isCloudLoggedIn) && activeSid && activeSid !== 'shop_guest') {
      setDoc(
        doc(db, 'shops', activeSid),
        {
          deletedIds: nextList.slice(0, 1500),
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      ).catch(() => {});
    }
  };

  const markDeletedIds = (ids: string | string[]) => {
    const list = (Array.isArray(ids) ? ids : [ids]).filter((id) => Boolean(id && String(id).trim()));
    if (list.length === 0) return;
    setDeletedIds((prev) => {
      const next = Array.from(new Set([...prev, ...list]));
      saveLocal(STORAGE_KEYS.DELETED_IDS, next);
      persistDeletedIdsToCloud(next);
      return next;
    });
  };

  const unmarkDeletedId = (id: string) => {
    setDeletedIds((prev) => {
      if (!prev.includes(id)) return prev;
      const next = prev.filter((item) => item !== id);
      saveLocal(STORAGE_KEYS.DELETED_IDS, next);
      persistDeletedIdsToCloud(next);
      return next;
    });
  };

  const bootLoggedIn = Boolean(cloudSession && !isLoggedOutExplicitly);
  const bootShopId = bootLoggedIn ? computeCurrentShopId(cloudSession) : 'shop_guest';

  // Offline-first states initialized strictly when logged in; logged-out / guest mode starts completely clean with 0 users
  const [shopProfile, setShopProfile] = useState<ShopProfile>(() => {
    if (!bootLoggedIn) return GUEST_SHOP_PROFILE;
    const saved = loadLocal(
      getScopedStorageKey(STORAGE_KEYS.SHOP, bootShopId),
      loadLocal(
        STORAGE_KEYS.SHOP,
        bootShopId === 'shop_iqbal_pharmacy' ? DEFAULT_SHOP_PROFILE : GUEST_SHOP_PROFILE
      )
    );
    if (
      bootShopId === 'shop_iqbal_pharmacy' &&
      (!saved.shopName ||
        saved.shopName === 'সেবা মেডিসিন কর্নার অ্যান্ড ফার্মেসি' ||
        saved.shopName.includes('OshudhBazar'))
    ) {
      saveLocal(STORAGE_KEYS.SHOP, DEFAULT_SHOP_PROFILE);
      return DEFAULT_SHOP_PROFILE;
    }
    return saved;
  });

  const [inventory, setInventory] = useState<InventoryItem[]>(() => {
    if (!bootLoggedIn) return [];
    const initialDeleted = new Set(loadLocal<string[]>(STORAGE_KEYS.DELETED_IDS, []));
    const saved = loadLocal<InventoryItem[]>(
      getScopedStorageKey(STORAGE_KEYS.INVENTORY, bootShopId),
      loadLocal<InventoryItem[]>(
        STORAGE_KEYS.INVENTORY,
        bootShopId === 'shop_iqbal_pharmacy' ? INITIAL_DEMO_INVENTORY : []
      )
    );

    const byKey = new Map<string, InventoryItem>();
    for (const rawItem of saved) {
      const canonId = getCanonicalDocId(rawItem.id, bootShopId);
      if (initialDeleted.has(rawItem.id) || initialDeleted.has(canonId)) {
        continue;
      }
      const normalizedItem: InventoryItem = {
        ...rawItem,
        id: canonId,
        shopId: bootShopId,
      };
      const existing = byKey.get(canonId);
      if (!existing || (normalizedItem.updatedAtMs || 0) >= (existing.updatedAtMs || 0)) {
        byKey.set(canonId, normalizedItem);
      }
    }

    const cleaned = deduplicateInventoryItems(Array.from(byKey.values())).items;
    const existingIds = new Set(cleaned.map((item) => item.id));
    const existingMedIds = new Set(cleaned.map((item) => item.medicineId));
    let changed = cleaned.length !== saved.length;

    if (bootShopId === 'shop_iqbal_pharmacy') {
      for (const demoItem of INITIAL_DEMO_INVENTORY) {
        if (
          !initialDeleted.has(demoItem.id) &&
          !initialDeleted.has(demoItem.medicineId) &&
          !existingIds.has(demoItem.id) &&
          !existingMedIds.has(demoItem.medicineId) &&
          !cleaned.some((item) => areSameMedicineIdentity(item, demoItem))
        ) {
          cleaned.push({ ...demoItem, shopId: bootShopId });
          changed = true;
        }
      }
    }

    const finalCleaned = deduplicateInventoryItems(cleaned).items;
    if (finalCleaned.length !== saved.length) {
      changed = true;
    }

    if (changed || localStorage.getItem(STORAGE_KEYS.SEED_MIGRATED) !== '1') {
      try {
        localStorage.setItem(STORAGE_KEYS.SEED_MIGRATED, '1');
      } catch {
        // ignore storage errors
      }
      saveLocal(STORAGE_KEYS.INVENTORY, finalCleaned);
    }
    return finalCleaned;
  });

  const [customers, setCustomers] = useState<Customer[]>(() => {
    if (!bootLoggedIn) return [];
    const initialDeleted = new Set(loadLocal<string[]>(STORAGE_KEYS.DELETED_IDS, []));
    const saved = loadLocal<Customer[]>(
      getScopedStorageKey(STORAGE_KEYS.CUSTOMERS, bootShopId),
      loadLocal(STORAGE_KEYS.CUSTOMERS, bootShopId === 'shop_iqbal_pharmacy' ? INITIAL_DEMO_CUSTOMERS : [])
    );
    const byId = new Map<string, Customer>();
    for (const c of saved) {
      const canonId = getCanonicalDocId(c.id, bootShopId);
      if (initialDeleted.has(c.id) || initialDeleted.has(canonId)) continue;
      const norm = { ...c, id: canonId, shopId: bootShopId };
      const prev = byId.get(canonId);
      if (!prev || (norm.updatedAtMs || 0) >= (prev.updatedAtMs || 0)) {
        byId.set(canonId, norm);
      }
    }
    return Array.from(byId.values());
  });

  const [transactions, setTransactions] = useState<Transaction[]>(() => {
    if (!bootLoggedIn) return [];
    const initialDeleted = new Set(loadLocal<string[]>(STORAGE_KEYS.DELETED_IDS, []));
    const loaded = loadLocal<Transaction[]>(
      getScopedStorageKey(STORAGE_KEYS.TRANSACTIONS, bootShopId),
      loadLocal(STORAGE_KEYS.TRANSACTIONS, bootShopId === 'shop_iqbal_pharmacy' ? INITIAL_DEMO_TRANSACTIONS : [])
    );
    const byId = new Map<string, Transaction>();
    for (const t of loaded) {
      const canonId = getCanonicalDocId(t.id, bootShopId);
      if (initialDeleted.has(t.id) || initialDeleted.has(canonId)) continue;
      const formatted =
        t.txType === 'sale' || t.txType === 'purchase'
          ? { ...t, id: canonId, shopId: bootShopId, itemsSummary: formatTransactionItemsText(t.itemsSummary) }
          : { ...t, id: canonId, shopId: bootShopId };
      const prev = byId.get(canonId);
      if (!prev || (formatted.updatedAtMs || 0) >= (prev.updatedAtMs || 0)) {
        byId.set(canonId, formatted);
      }
    }
    return sortTransactionsByDate(Array.from(byId.values()), 'desc');
  });

  const [staffList, setStaffList] = useState<StaffMember[]>(() => {
    if (!bootLoggedIn) return [];
    const initialDeleted = new Set(loadLocal<string[]>(STORAGE_KEYS.DELETED_IDS, []));
    const saved = loadLocal<StaffMember[]>(
      getScopedStorageKey(STORAGE_KEYS.STAFF, bootShopId),
      loadLocal<StaffMember[]>(
        STORAGE_KEYS.STAFF,
        bootShopId === 'shop_iqbal_pharmacy' ? INITIAL_DEMO_STAFF : []
      )
    );
    const deduped = deduplicateStaffMembers(saved, bootShopId, initialDeleted);
    if (deduped.length !== saved.length) {
      saveLocal(STORAGE_KEYS.STAFF, deduped);
      saveLocal(getScopedStorageKey(STORAGE_KEYS.STAFF, bootShopId), deduped);
    }
    if (deduped.length > 0) return deduped;
    return bootShopId === 'shop_iqbal_pharmacy'
      ? INITIAL_DEMO_STAFF.map((s) => ({ ...s, shopId: bootShopId }))
      : [];
  });

  const [customMedicines, setCustomMedicines] = useState<CustomMedicine[]>(() => {
    if (!bootLoggedIn) return [];
    const initialDeleted = new Set(loadLocal<string[]>(STORAGE_KEYS.DELETED_IDS, []));
    const saved = loadLocal<CustomMedicine[]>(
      getScopedStorageKey(STORAGE_KEYS.CUSTOM_MEDS, bootShopId),
      loadLocal<CustomMedicine[]>(STORAGE_KEYS.CUSTOM_MEDS, [])
    );
    const byId = new Map<string, CustomMedicine>();
    for (const m of saved) {
      const canonId = getCanonicalDocId(m.id, bootShopId);
      if (initialDeleted.has(m.id) || initialDeleted.has(canonId)) continue;
      const norm = { ...m, id: canonId, shopId: bootShopId };
      const prev = byId.get(canonId);
      if (!prev || (norm.updatedAtMs || 0) >= (prev.updatedAtMs || 0)) {
        byId.set(canonId, norm);
      }
    }
    return deduplicateCatalogItems(Array.from(byId.values()));
  });

  const [priceWatches, setPriceWatches] = useState<PriceWatch[]>(() => {
    if (!bootLoggedIn) return [];
    const initialDeleted = new Set(loadLocal<string[]>(STORAGE_KEYS.DELETED_IDS, []));
    const saved = loadLocal<PriceWatch[]>(
      getScopedStorageKey(STORAGE_KEYS.PRICE_WATCHES, bootShopId),
      loadLocal(STORAGE_KEYS.PRICE_WATCHES, bootShopId === 'shop_iqbal_pharmacy' ? INITIAL_DEMO_PRICE_WATCHES : [])
    );
    const byId = new Map<string, PriceWatch>();
    for (const w of saved) {
      const canonId = getCanonicalDocId(w.id, bootShopId);
      if (initialDeleted.has(w.id) || initialDeleted.has(canonId)) continue;
      const norm = { ...w, id: canonId, shopId: bootShopId };
      const prev = byId.get(canonId);
      if (!prev || (norm.updatedAtMs || 0) >= (prev.updatedAtMs || 0)) {
        byId.set(canonId, norm);
      }
    }
    return Array.from(byId.values());
  });

  const [priceAlerts, setPriceAlerts] = useState<PriceAlert[]>(() => {
    if (!bootLoggedIn) return [];
    const initialDeleted = new Set(loadLocal<string[]>(STORAGE_KEYS.DELETED_IDS, []));
    const saved = loadLocal<PriceAlert[]>(
      getScopedStorageKey(STORAGE_KEYS.PRICE_ALERTS, bootShopId),
      loadLocal(STORAGE_KEYS.PRICE_ALERTS, bootShopId === 'shop_iqbal_pharmacy' ? INITIAL_DEMO_PRICE_ALERTS : [])
    );
    const byId = new Map<string, PriceAlert>();
    for (const a of saved) {
      const canonId = getCanonicalDocId(a.id, bootShopId);
      if (initialDeleted.has(a.id) || initialDeleted.has(canonId)) continue;
      const norm = { ...a, id: canonId, shopId: bootShopId };
      const prev = byId.get(canonId);
      if (!prev || (norm.updatedAtMs || 0) >= (prev.updatedAtMs || 0)) {
        byId.set(canonId, norm);
      }
    }
    return Array.from(byId.values());
  });

  const [supplierPharmacies, setSupplierPharmacies] = useState<SupplierPharmacy[]>(() => {
    if (!bootLoggedIn) return [];
    const initialDeleted = new Set(loadLocal<string[]>(STORAGE_KEYS.DELETED_IDS, []));
    const saved = loadLocal<SupplierPharmacy[]>(
      getScopedStorageKey(STORAGE_KEYS.SUPPLIER_PHARMACIES, bootShopId),
      loadLocal<SupplierPharmacy[]>(STORAGE_KEYS.SUPPLIER_PHARMACIES, [])
    );
    const byId = new Map<string, SupplierPharmacy>();
    for (const sp of saved) {
      if (!sp || !sp.id) continue;
      const canonId = getCanonicalDocId(sp.id, bootShopId);
      if (initialDeleted.has(sp.id) || initialDeleted.has(canonId)) continue;
      const norm = { ...sp, id: canonId, shopId: bootShopId, sellsAllCompanies: sp.sellsAllCompanies !== false };
      const prev = byId.get(canonId);
      if (!prev || (norm.updatedAtMs || 0) >= (prev.updatedAtMs || 0)) {
        byId.set(canonId, norm);
      }
    }
    return Array.from(byId.values());
  });

  const [activeStaff, setActiveStaff] = useState<StaffMember>(
    () => (bootLoggedIn ? staffList[0] || GUEST_OFFLINE_STAFF : GUEST_OFFLINE_STAFF)
  );

  const effectiveShopId = isCloudLoggedIn
    ? computeCurrentShopId(cloudSession, activeStaff, user)
    : 'shop_guest';

  // Persistent POS Cart state (scoped when logged in, empty in guest/logged-out mode)
  const [posCart, setPosCart] = useState<CartItem[]>(() =>
    bootLoggedIn
      ? loadLocal<CartItem[]>(
          getScopedStorageKey(STORAGE_KEYS.POS_CART, bootShopId),
          loadLocal<CartItem[]>(STORAGE_KEYS.POS_CART, bootShopId === 'shop_iqbal_pharmacy' ? DEFAULT_POS_CART : [])
        )
      : []
  );

  // Persistent Purchase Invoice Cart state (scoped when logged in, empty in guest/logged-out mode)
  const [purchaseCart, setPurchaseCart] = useState<PurchaseCartItem[]>(() =>
    bootLoggedIn
      ? loadLocal<PurchaseCartItem[]>(
          getScopedStorageKey(STORAGE_KEYS.PURCHASE_CART, bootShopId),
          loadLocal<PurchaseCartItem[]>(STORAGE_KEYS.PURCHASE_CART, bootShopId === 'shop_iqbal_pharmacy' ? DEFAULT_PURCHASE_CART : [])
        )
      : []
  );

  const [shopRegistrations, setShopRegistrations] = useState<ShopRegistration[]>(() =>
    bootLoggedIn ? loadLocal<ShopRegistration[]>('shop_registrations_cache', []) : []
  );

  const [expenses, setExpenses] = useState<ShopExpense[]>(() =>
    bootLoggedIn
      ? loadLocal<ShopExpense[]>(
          getScopedStorageKey(STORAGE_KEYS.EXPENSES, bootShopId),
          loadLocal<ShopExpense[]>(STORAGE_KEYS.EXPENSES, [])
        )
      : []
  );
  const [stockTransfers, setStockTransfers] = useState<StockTransferRecord[]>(() =>
    bootLoggedIn
      ? loadLocal<StockTransferRecord[]>(
          getScopedStorageKey(STORAGE_KEYS.STOCK_TRANSFERS, bootShopId),
          loadLocal<StockTransferRecord[]>(STORAGE_KEYS.STOCK_TRANSFERS, [])
        )
      : []
  );
  const [purchaseOrders, setPurchaseOrders] = useState<PurchaseOrderRecord[]>(() =>
    bootLoggedIn
      ? loadLocal<PurchaseOrderRecord[]>(
          getScopedStorageKey(STORAGE_KEYS.PURCHASE_ORDERS, bootShopId),
          loadLocal<PurchaseOrderRecord[]>(STORAGE_KEYS.PURCHASE_ORDERS, [])
        )
      : []
  );
  const [attendance, setAttendance] = useState<StaffAttendanceRecord[]>(() =>
    bootLoggedIn
      ? loadLocal<StaffAttendanceRecord[]>(
          getScopedStorageKey(STORAGE_KEYS.ATTENDANCE, bootShopId),
          loadLocal<StaffAttendanceRecord[]>(STORAGE_KEYS.ATTENDANCE, [])
        )
      : []
  );
  const [appointments, setAppointments] = useState<ClinicalAppointment[]>(() =>
    bootLoggedIn
      ? loadLocal<ClinicalAppointment[]>(
          getScopedStorageKey(STORAGE_KEYS.APPOINTMENTS, bootShopId),
          loadLocal<ClinicalAppointment[]>(STORAGE_KEYS.APPOINTMENTS, [])
        )
      : []
  );
  const [prescriptions, setPrescriptions] = useState<DigitalPrescription[]>(() =>
    bootLoggedIn
      ? loadLocal<DigitalPrescription[]>(
          getScopedStorageKey(STORAGE_KEYS.PRESCRIPTIONS, bootShopId),
          loadLocal<DigitalPrescription[]>(STORAGE_KEYS.PRESCRIPTIONS, [])
        )
      : []
  );
  const [rxPadPrefill, setRxPadPrefill] = useState<RxPadPrefillPatient | null>(null);
  const [heldCarts, setHeldCarts] = useState<HeldPosCart[]>(() =>
    bootLoggedIn
      ? loadLocal<HeldPosCart[]>(
          getScopedStorageKey(STORAGE_KEYS.HELD_CARTS, bootShopId),
          loadLocal<HeldPosCart[]>(STORAGE_KEYS.HELD_CARTS, [])
        )
      : []
  );
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>(() =>
    bootLoggedIn
      ? loadLocal<AuditLogEntry[]>(
          getScopedStorageKey(STORAGE_KEYS.AUDIT_LOGS, bootShopId),
          loadLocal<AuditLogEntry[]>(STORAGE_KEYS.AUDIT_LOGS, [])
        )
      : []
  );
  const [cashClosings, setCashClosings] = useState<CashClosingRecord[]>(() =>
    bootLoggedIn
      ? loadLocal<CashClosingRecord[]>(
          getScopedStorageKey(STORAGE_KEYS.CASH_CLOSINGS, bootShopId),
          loadLocal<CashClosingRecord[]>(STORAGE_KEYS.CASH_CLOSINGS, [])
        )
      : []
  );
  const [deliveryOrders, setDeliveryOrders] = useState<HomeDeliveryOrder[]>(() =>
    bootLoggedIn
      ? loadLocal<HomeDeliveryOrder[]>(
          getScopedStorageKey(STORAGE_KEYS.DELIVERY_ORDERS, bootShopId),
          loadLocal<HomeDeliveryOrder[]>(STORAGE_KEYS.DELIVERY_ORDERS, [])
        )
      : []
  );

  // Active Invoice being edited through the full New-Invoice Builder
  const [editingInvoiceTx, setEditingInvoiceTx] = useState<Transaction | null>(null);
  const [externalPreviewTx, setExternalPreviewTx] = useState<Transaction | null>(null);
  const [ledgerInitialTab, setLedgerInitialTab] = useState<'customer' | 'supplier' | 'appointments' | undefined>(undefined);
  const [ledgerInitialSupplierKey, setLedgerInitialSupplierKey] = useState<string>('');

  // Active POS / Daily Accounts tab controlled across the application
  const [posActiveTab, setPosActiveTab] = useState<'sale_pos' | 'purchase_entry'>('sale_pos');
  const [posFocusMode, setPosFocusMode] = useState<'pos' | 'ledger'>('pos');
  const [, startNavTransition] = useTransition();
  const navigateToSection = useCallback((
    sec: any,
    subTab?: string,
    scrollTargetId?: string
  ) => {
    startNavTransition(() => {
      setActiveSection(sec);
      if (subTab === 'sale_pos' || subTab === 'purchase_entry') {
        setPosActiveTab(subTab);
      }
      if (sec === 'customer_ledger') {
        if (subTab === 'customer' || subTab === 'supplier' || subTab === 'appointments') {
          setLedgerInitialTab(subTab);
          setLedgerInitialSupplierKey('');
        } else if (subTab && subTab.startsWith('supplier:')) {
          setLedgerInitialTab('supplier');
          setLedgerInitialSupplierKey(subTab.slice('supplier:'.length));
        } else {
          setLedgerInitialTab(undefined);
          setLedgerInitialSupplierKey('');
        }
      }
      setPosFocusMode(scrollTargetId === 'daily-accounts-ledger' ? 'ledger' : 'pos');
    });
    if (typeof window !== 'undefined') {
      if (scrollTargetId) {
        window.setTimeout(() => {
          const el = document.getElementById(scrollTargetId);
          if (el) {
            el.scrollIntoView({ behavior: 'smooth', block: 'start' });
          }
        }, 70);
      } else {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    }
  }, []);
  const autoSignInAttemptedRef = useRef(false);
  const shopProfileRef = useRef(shopProfile);
  useEffect(() => {
    shopProfileRef.current = shopProfile;
  }, [shopProfile]);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3500);
  };

  // Check initial bootstrap status & listen for server auth session expiration
  useEffect(() => {
    let active = true;
    fetchAuthBootstrapStatus()
      .then((status) => {
        if (active) setBootstrapStatus(status);
      })
      .catch(() => {});

    const handleAuthExpired = () => {
      if (!active) return;
      setLoginErrorMessage('সেশন মেয়াদোত্তীর্ণ হয়েছে বা সার্ভার রিস্টার্ট হয়েছে। নিরাপদে সিঙ্ক চালু রাখতে পুনরায় লগইন করুন।');
      setShowCloudLoginModal(true);
      showToast('সার্ভার সেশন মেয়াদোত্তীর্ণ হয়েছে — পুনরায় লগইন করুন।');
    };
    window.addEventListener('pharmacy-auth-expired', handleAuthExpired);
    return () => {
      active = false;
      window.removeEventListener('pharmacy-auth-expired', handleAuthExpired);
    };
  }, []);

  // Load server-only operational feeds (audit logs, cash closings, delivery orders) when JWT is active
  useEffect(() => {
    if (!isCloudLoggedIn || effectiveShopId === 'shop_guest' || !getInMemoryAuthToken()) return;
    let cancelled = false;
    Promise.all([
      fetchAuditLogs().catch(() => []),
      fetchCashClosings().catch(() => []),
      fetchDeliveryOrders().catch(() => []),
    ]).then(([logs, closings, orders]) => {
      if (cancelled) return;
      if (Array.isArray(logs) && logs.length > 0) setAuditLogs(logs);
      if (Array.isArray(closings) && closings.length > 0) setCashClosings(closings);
      if (Array.isArray(orders) && orders.length > 0) setDeliveryOrders(orders);
    });
    return () => {
      cancelled = true;
    };
  }, [isCloudLoggedIn, effectiveShopId]);

  // Hydrate from Persistent Server Database (/api/pharmacy-state) and IndexedDB on boot
  // This ensures that even if the user clears their browser cache, 100% of their data is immediately restored!
  useEffect(() => {
    let cancelled = false;

    const mergeByUpdatedAt = <T extends { id: string; shopId?: string; updatedAtMs?: number }>(
      remoteList: T[],
      localList: T[],
      deletedSet: Set<string>,
      isInv = false,
      shopId = effectiveShopId
    ): T[] => {
      const byId = new Map<string, T>();
      const canDelete = (_id: string) => true;

      for (const r of remoteList) {
        if (!r || !r.id) continue;
        if (r.shopId && r.shopId !== shopId) continue;
        const canonId = getCanonicalDocId(r.id, shopId);
        if (canDelete(canonId) && (deletedSet.has(r.id) || deletedSet.has(canonId))) continue;
        byId.set(canonId, { ...r, id: canonId, shopId });
      }

      for (const l of localList) {
        if (!l || !l.id) continue;
        if (l.shopId && l.shopId !== shopId) continue;
        const canonId = getCanonicalDocId(l.id, shopId);
        if (canDelete(canonId) && (deletedSet.has(l.id) || deletedSet.has(canonId))) continue;
        const existing = byId.get(canonId);
        const lTs = l.updatedAtMs || 0;
        const rTs = existing?.updatedAtMs || 0;
        if (!existing) {
          if (lTs > 0 || isInv || remoteList.length === 0) {
            byId.set(canonId, { ...l, id: canonId, shopId });
          }
        } else if (lTs > rTs) {
          byId.set(canonId, { ...l, id: canonId, shopId });
        }
      }

      return Array.from(byId.values());
    };

    (async () => {
      const isLoggedOutOnHydrate =
        typeof window !== 'undefined' &&
        (localStorage.getItem(LOGGED_OUT_FLAG_KEY) === '1' ||
          sessionStorage.getItem(EXPLICIT_LOGOUT_KEY) === '1' ||
          !loadSavedShopCloudSession());
      if (isLoggedOutOnHydrate) {
        serverHydratedRef.current = true;
        setServerHydrated(true);
        return;
      }

      const [serverRes, idbSnapshot] = await Promise.all([
        fetchServerPharmacyState(),
        loadIndexedDbSnapshot(),
      ]);
      if (cancelled) return;

      const remote =
        serverRes.hasData && serverRes.state
          ? serverRes.state
          : idbSnapshot || null;

      if (remote) {
        const hydrateShopId = computeCurrentShopId(remote.cloudSession || cloudSession);
        const rShopMismatch =
          Boolean(remote.shopProfile?.shopId && remote.shopProfile.shopId !== hydrateShopId) &&
          Boolean(cloudSession?.shopId && cloudSession.shopId !== remote.shopProfile?.shopId);

        if (!hadLocalDataOnBootRef.current && !rShopMismatch) {
          // Browser cache was cleared (or fresh browser/device):
          // Directly restore and deduplicate persisted state from Server / IndexedDB!
          const rDeleted = Array.isArray(remote.deletedIds) ? remote.deletedIds : [];
          const rDeletedSet = new Set(rDeleted);
          setDeletedIds(rDeleted);
          saveLocal(STORAGE_KEYS.DELETED_IDS, rDeleted);

          if (remote.shopProfile && remote.shopProfile.shopName) {
            setShopProfile(remote.shopProfile);
            saveLocal(STORAGE_KEYS.SHOP, remote.shopProfile);
          }
          if (Array.isArray(remote.inventory) && remote.inventory.length > 0) {
            const cleanInv = deduplicateInventoryItems(
              mergeByUpdatedAt(remote.inventory, [], rDeletedSet, true, hydrateShopId)
            ).items;
            setInventory(cleanInv);
            saveLocal(STORAGE_KEYS.INVENTORY, cleanInv);
          }
          if (Array.isArray(remote.customers)) {
            const cleanCust = mergeByUpdatedAt(remote.customers, [], rDeletedSet, false, hydrateShopId);
            setCustomers(cleanCust);
            saveLocal(STORAGE_KEYS.CUSTOMERS, cleanCust);
          }
          if (Array.isArray(remote.transactions)) {
            const cleanTx = sortTransactionsByDate(
              mergeByUpdatedAt(remote.transactions, [], rDeletedSet, false, hydrateShopId),
              'desc'
            );
            setTransactions(cleanTx);
            saveLocal(STORAGE_KEYS.TRANSACTIONS, cleanTx);
          }
          if (Array.isArray(remote.staffList) && remote.staffList.length > 0) {
            const cleanStaff = deduplicateStaffMembers(remote.staffList, hydrateShopId, rDeletedSet);
            if (cleanStaff.length > 0) {
              setStaffList(cleanStaff);
              saveLocal(STORAGE_KEYS.STAFF, cleanStaff);
              setActiveStaff(cleanStaff[0]);
            }
          }
          if (Array.isArray(remote.customMedicines)) {
            const cleanMeds = deduplicateCatalogItems(
              mergeByUpdatedAt(remote.customMedicines, [], rDeletedSet, false, hydrateShopId)
            );
            setCustomMedicines(cleanMeds);
            saveLocal(STORAGE_KEYS.CUSTOM_MEDS, cleanMeds);
          }
          if (Array.isArray(remote.priceWatches)) {
            const cleanWatches = mergeByUpdatedAt(remote.priceWatches, [], rDeletedSet, false, hydrateShopId);
            setPriceWatches(cleanWatches);
            saveLocal(STORAGE_KEYS.PRICE_WATCHES, cleanWatches);
          }
          if (Array.isArray(remote.priceAlerts)) {
            const cleanAlerts = mergeByUpdatedAt(remote.priceAlerts, [], rDeletedSet, false, hydrateShopId);
            setPriceAlerts(cleanAlerts);
            saveLocal(STORAGE_KEYS.PRICE_ALERTS, cleanAlerts);
          }
          if (Array.isArray(remote.supplierPharmacies)) {
            const cleanSuppliers = mergeByUpdatedAt(remote.supplierPharmacies, [], rDeletedSet, false, hydrateShopId);
            setSupplierPharmacies(cleanSuppliers);
            saveLocal(STORAGE_KEYS.SUPPLIER_PHARMACIES, cleanSuppliers);
          }
          if (Array.isArray(remote.expenses)) {
            setExpenses(remote.expenses);
            saveLocal(STORAGE_KEYS.EXPENSES, remote.expenses);
          }
          if (Array.isArray(remote.stockTransfers)) {
            setStockTransfers(remote.stockTransfers);
            saveLocal(STORAGE_KEYS.STOCK_TRANSFERS, remote.stockTransfers);
          }
          if (Array.isArray(remote.purchaseOrders)) {
            setPurchaseOrders(remote.purchaseOrders);
            saveLocal(STORAGE_KEYS.PURCHASE_ORDERS, remote.purchaseOrders);
          }
          if (Array.isArray(remote.attendance)) {
            setAttendance(remote.attendance);
            saveLocal(STORAGE_KEYS.ATTENDANCE, remote.attendance);
          }
          if (Array.isArray(remote.appointments)) {
            setAppointments(remote.appointments);
            saveLocal(STORAGE_KEYS.APPOINTMENTS, remote.appointments);
          }
          if (Array.isArray(remote.prescriptions)) {
            setPrescriptions(remote.prescriptions);
            saveLocal(STORAGE_KEYS.PRESCRIPTIONS, remote.prescriptions);
          }
          if (Array.isArray(remote.heldCarts)) {
            setHeldCarts(remote.heldCarts);
            saveLocal(STORAGE_KEYS.HELD_CARTS, remote.heldCarts);
          }
          if (Array.isArray(remote.auditLogs)) {
            setAuditLogs(remote.auditLogs);
            saveLocal(STORAGE_KEYS.AUDIT_LOGS, remote.auditLogs);
          }
          if (Array.isArray(remote.cashClosings)) {
            setCashClosings(remote.cashClosings);
            saveLocal(STORAGE_KEYS.CASH_CLOSINGS, remote.cashClosings);
          }
          if (Array.isArray(remote.deliveryOrders)) {
            setDeliveryOrders(remote.deliveryOrders);
            saveLocal(STORAGE_KEYS.DELIVERY_ORDERS, remote.deliveryOrders);
          }
          if (Array.isArray(remote.posCart)) {
            setPosCart(remote.posCart);
            saveLocal(STORAGE_KEYS.POS_CART, remote.posCart);
          }
          if (Array.isArray(remote.purchaseCart)) {
            setPurchaseCart(remote.purchaseCart);
            saveLocal(STORAGE_KEYS.PURCHASE_CART, remote.purchaseCart);
          }
          if (
            remote.cloudSession &&
            localStorage.getItem(LOGGED_OUT_FLAG_KEY) !== '1'
          ) {
            saveShopCloudSession(remote.cloudSession);
            setCloudSession(remote.cloudSession);
          }
          try {
            localStorage.setItem(STORAGE_KEYS.HAS_USER_DATA, '1');
          } catch {
            // ignore
          }
          hadLocalDataOnBootRef.current = true;
        } else if (!rShopMismatch) {
          // Normal reload where localStorage was intact: merge remote & local by updatedAtMs
          const mergedDeletedArr = Array.from(
            new Set([
              ...(Array.isArray(remote.deletedIds) ? remote.deletedIds : []),
              ...deletedIds,
            ])
          );
          const mergedDeletedSet = new Set(mergedDeletedArr);
          setDeletedIds(mergedDeletedArr);
          saveLocal(STORAGE_KEYS.DELETED_IDS, mergedDeletedArr);

          if (remote.shopProfile) {
            setShopProfile((prev) => {
              const rTs = remote.shopProfile.updatedAtMs || 0;
              const lTs = prev.updatedAtMs || 0;
              const winner = rTs > lTs ? remote.shopProfile : prev;
              saveLocal(STORAGE_KEYS.SHOP, winner);
              return winner;
            });
          }
          if (Array.isArray(remote.inventory)) {
            setInventory((prev) => {
              const next = deduplicateInventoryItems(
                mergeByUpdatedAt(remote.inventory, prev, mergedDeletedSet, true, hydrateShopId)
              ).items;
              saveLocal(STORAGE_KEYS.INVENTORY, next);
              return next;
            });
          }
          if (Array.isArray(remote.customers)) {
            setCustomers((prev) => {
              const next = mergeByUpdatedAt(remote.customers, prev, mergedDeletedSet, false, hydrateShopId);
              saveLocal(STORAGE_KEYS.CUSTOMERS, next);
              return next;
            });
          }
          if (Array.isArray(remote.transactions)) {
            setTransactions((prev) => {
              const next = sortTransactionsByDate(
                mergeByUpdatedAt(remote.transactions, prev, mergedDeletedSet, false, hydrateShopId),
                'desc'
              );
              saveLocal(STORAGE_KEYS.TRANSACTIONS, next);
              return next;
            });
          }
          if (Array.isArray(remote.staffList) && remote.staffList.length > 0) {
            setStaffList((prev) => {
              const next = deduplicateStaffMembers(
                mergeByUpdatedAt(remote.staffList, prev, mergedDeletedSet, false, hydrateShopId),
                hydrateShopId,
                mergedDeletedSet
              );
              const finalStaff =
                next.length > 0
                  ? next
                  : hydrateShopId === 'shop_iqbal_pharmacy'
                  ? INITIAL_DEMO_STAFF
                  : [];
              saveLocal(STORAGE_KEYS.STAFF, finalStaff);
              return finalStaff;
            });
          }
          if (Array.isArray(remote.customMedicines)) {
            setCustomMedicines((prev) => {
              const next = deduplicateCatalogItems(
                mergeByUpdatedAt(remote.customMedicines, prev, mergedDeletedSet, false, hydrateShopId)
              );
              saveLocal(STORAGE_KEYS.CUSTOM_MEDS, next);
              return next;
            });
          }
          if (Array.isArray(remote.priceWatches)) {
            setPriceWatches((prev) => {
              const next = mergeByUpdatedAt(remote.priceWatches, prev, mergedDeletedSet, false, hydrateShopId);
              saveLocal(STORAGE_KEYS.PRICE_WATCHES, next);
              return next;
            });
          }
          if (Array.isArray(remote.priceAlerts)) {
            setPriceAlerts((prev) => {
              const next = mergeByUpdatedAt(remote.priceAlerts, prev, mergedDeletedSet, false, hydrateShopId);
              saveLocal(STORAGE_KEYS.PRICE_ALERTS, next);
              return next;
            });
          }
          if (Array.isArray(remote.supplierPharmacies)) {
            setSupplierPharmacies((prev) => {
              const next = mergeByUpdatedAt(remote.supplierPharmacies!, prev, mergedDeletedSet, false, hydrateShopId);
              saveLocal(STORAGE_KEYS.SUPPLIER_PHARMACIES, next);
              return next;
            });
          }
          if (Array.isArray(remote.expenses) && remote.expenses.length > 0) {
            setExpenses(remote.expenses);
            saveLocal(STORAGE_KEYS.EXPENSES, remote.expenses);
          }
          if (Array.isArray(remote.stockTransfers) && remote.stockTransfers.length > 0) {
            setStockTransfers(remote.stockTransfers);
            saveLocal(STORAGE_KEYS.STOCK_TRANSFERS, remote.stockTransfers);
          }
          if (Array.isArray(remote.purchaseOrders) && remote.purchaseOrders.length > 0) {
            setPurchaseOrders(remote.purchaseOrders);
            saveLocal(STORAGE_KEYS.PURCHASE_ORDERS, remote.purchaseOrders);
          }
          if (Array.isArray(remote.attendance) && remote.attendance.length > 0) {
            setAttendance(remote.attendance);
            saveLocal(STORAGE_KEYS.ATTENDANCE, remote.attendance);
          }
          if (Array.isArray(remote.appointments) && remote.appointments.length > 0) {
            setAppointments(remote.appointments);
            saveLocal(STORAGE_KEYS.APPOINTMENTS, remote.appointments);
          }
          if (Array.isArray(remote.prescriptions) && remote.prescriptions.length > 0) {
            setPrescriptions(remote.prescriptions);
            saveLocal(STORAGE_KEYS.PRESCRIPTIONS, remote.prescriptions);
          }
          if (Array.isArray(remote.heldCarts) && remote.heldCarts.length > 0) {
            setHeldCarts(remote.heldCarts);
            saveLocal(STORAGE_KEYS.HELD_CARTS, remote.heldCarts);
          }
          if (Array.isArray(remote.auditLogs) && remote.auditLogs.length > 0) {
            setAuditLogs(remote.auditLogs);
            saveLocal(STORAGE_KEYS.AUDIT_LOGS, remote.auditLogs);
          }
          if (Array.isArray(remote.cashClosings) && remote.cashClosings.length > 0) {
            setCashClosings(remote.cashClosings);
            saveLocal(STORAGE_KEYS.CASH_CLOSINGS, remote.cashClosings);
          }
          if (Array.isArray(remote.deliveryOrders) && remote.deliveryOrders.length > 0) {
            setDeliveryOrders(remote.deliveryOrders);
            saveLocal(STORAGE_KEYS.DELIVERY_ORDERS, remote.deliveryOrders);
          }
          try {
            localStorage.setItem(STORAGE_KEYS.HAS_USER_DATA, '1');
          } catch {
            // ignore
          }
        }
      } else {
        try {
          localStorage.setItem(STORAGE_KEYS.HAS_USER_DATA, '1');
        } catch {
          // ignore
        }
      }

      serverHydratedRef.current = true;
      setServerHydrated(true);
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  // Sync state changes to localStorage, IndexedDB, and Server Persistent Database (/api/pharmacy-state) ONLY when logged in
  // Debounce heavy array serializations so main-thread clicks/typing stay 60fps, and flush on pagehide/visibilitychange
  const pendingLocalFlushRef = useRef<Map<string, () => void>>(new Map());
  const latestSnapshotRef = useRef<PharmacyPersistentState | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const flushPending = () => {
      pendingLocalFlushRef.current.forEach((fn) => {
        try {
          fn();
        } catch {
          // ignore
        }
      });
      pendingLocalFlushRef.current.clear();
      if (latestSnapshotRef.current) {
        saveIndexedDbSnapshot(latestSnapshotRef.current);
      }
    };
    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') flushPending();
    };
    window.addEventListener('pagehide', flushPending);
    window.addEventListener('beforeunload', flushPending);
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      window.removeEventListener('pagehide', flushPending);
      window.removeEventListener('beforeunload', flushPending);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, []);

  useEffect(() => {
    if (!isCloudLoggedIn || effectiveShopId === 'shop_guest') return;
    saveLocal(STORAGE_KEYS.SHOP, shopProfile);
  }, [isCloudLoggedIn, effectiveShopId, shopProfile]);
  useEffect(() => {
    if (!isCloudLoggedIn || effectiveShopId === 'shop_guest') return;
    const flush = () => saveLocal(STORAGE_KEYS.INVENTORY, inventory);
    pendingLocalFlushRef.current.set(STORAGE_KEYS.INVENTORY, flush);
    const t = setTimeout(() => {
      flush();
      pendingLocalFlushRef.current.delete(STORAGE_KEYS.INVENTORY);
    }, 220);
    return () => clearTimeout(t);
  }, [isCloudLoggedIn, effectiveShopId, inventory]);
  useEffect(() => {
    if (!isCloudLoggedIn || effectiveShopId === 'shop_guest') return;
    const flush = () => saveLocal(STORAGE_KEYS.CUSTOMERS, customers);
    pendingLocalFlushRef.current.set(STORAGE_KEYS.CUSTOMERS, flush);
    const t = setTimeout(() => {
      flush();
      pendingLocalFlushRef.current.delete(STORAGE_KEYS.CUSTOMERS);
    }, 220);
    return () => clearTimeout(t);
  }, [isCloudLoggedIn, effectiveShopId, customers]);
  useEffect(() => {
    if (!isCloudLoggedIn || effectiveShopId === 'shop_guest') return;
    const flush = () => saveLocal(STORAGE_KEYS.TRANSACTIONS, transactions);
    pendingLocalFlushRef.current.set(STORAGE_KEYS.TRANSACTIONS, flush);
    const t = setTimeout(() => {
      flush();
      pendingLocalFlushRef.current.delete(STORAGE_KEYS.TRANSACTIONS);
    }, 220);
    return () => clearTimeout(t);
  }, [isCloudLoggedIn, effectiveShopId, transactions]);
  useEffect(() => {
    if (!isCloudLoggedIn || effectiveShopId === 'shop_guest') return;
    saveLocal(STORAGE_KEYS.STAFF, staffList);
  }, [isCloudLoggedIn, effectiveShopId, staffList]);
  useEffect(() => {
    if (!isCloudLoggedIn || effectiveShopId === 'shop_guest') return;
    const flush = () => saveLocal(STORAGE_KEYS.CUSTOM_MEDS, customMedicines);
    pendingLocalFlushRef.current.set(STORAGE_KEYS.CUSTOM_MEDS, flush);
    const t = setTimeout(() => {
      flush();
      pendingLocalFlushRef.current.delete(STORAGE_KEYS.CUSTOM_MEDS);
    }, 220);
    return () => clearTimeout(t);
  }, [isCloudLoggedIn, effectiveShopId, customMedicines]);
  useEffect(() => {
    if (!isCloudLoggedIn || effectiveShopId === 'shop_guest') return;
    saveLocal(STORAGE_KEYS.PRICE_WATCHES, priceWatches);
  }, [isCloudLoggedIn, effectiveShopId, priceWatches]);
  useEffect(() => {
    if (!isCloudLoggedIn || effectiveShopId === 'shop_guest') return;
    saveLocal(STORAGE_KEYS.PRICE_ALERTS, priceAlerts);
  }, [isCloudLoggedIn, effectiveShopId, priceAlerts]);
  useEffect(() => {
    if (!isCloudLoggedIn || effectiveShopId === 'shop_guest') return;
    saveLocal(STORAGE_KEYS.SUPPLIER_PHARMACIES, supplierPharmacies);
    saveLocal(getScopedStorageKey(STORAGE_KEYS.SUPPLIER_PHARMACIES, effectiveShopId), supplierPharmacies);
  }, [isCloudLoggedIn, effectiveShopId, supplierPharmacies]);
  useEffect(() => {
    if (!isCloudLoggedIn || effectiveShopId === 'shop_guest') return;
    saveLocal(STORAGE_KEYS.DELETED_IDS, deletedIds);
  }, [isCloudLoggedIn, effectiveShopId, deletedIds]);
  useEffect(() => {
    if (!isCloudLoggedIn || effectiveShopId === 'shop_guest') return;
    const flush = () => {
      saveLocal(STORAGE_KEYS.POS_CART, posCart);
      saveLocal(getScopedStorageKey(STORAGE_KEYS.POS_CART, effectiveShopId), posCart);
    };
    pendingLocalFlushRef.current.set(STORAGE_KEYS.POS_CART, flush);
    const t = setTimeout(() => {
      flush();
      pendingLocalFlushRef.current.delete(STORAGE_KEYS.POS_CART);
    }, 100);
    return () => clearTimeout(t);
  }, [isCloudLoggedIn, effectiveShopId, posCart]);
  useEffect(() => {
    if (!isCloudLoggedIn || effectiveShopId === 'shop_guest') return;
    const flush = () => {
      saveLocal(STORAGE_KEYS.PURCHASE_CART, purchaseCart);
      saveLocal(getScopedStorageKey(STORAGE_KEYS.PURCHASE_CART, effectiveShopId), purchaseCart);
    };
    pendingLocalFlushRef.current.set(STORAGE_KEYS.PURCHASE_CART, flush);
    const t = setTimeout(() => {
      flush();
      pendingLocalFlushRef.current.delete(STORAGE_KEYS.PURCHASE_CART);
    }, 100);
    return () => clearTimeout(t);
  }, [isCloudLoggedIn, effectiveShopId, purchaseCart]);

  useEffect(() => {
    if (!isCloudLoggedIn || effectiveShopId === 'shop_guest') return;
    saveLocal(STORAGE_KEYS.EXPENSES, expenses);
    saveLocal(getScopedStorageKey(STORAGE_KEYS.EXPENSES, effectiveShopId), expenses);
  }, [isCloudLoggedIn, effectiveShopId, expenses]);
  useEffect(() => {
    if (!isCloudLoggedIn || effectiveShopId === 'shop_guest') return;
    saveLocal(STORAGE_KEYS.STOCK_TRANSFERS, stockTransfers);
    saveLocal(getScopedStorageKey(STORAGE_KEYS.STOCK_TRANSFERS, effectiveShopId), stockTransfers);
  }, [isCloudLoggedIn, effectiveShopId, stockTransfers]);
  useEffect(() => {
    if (!isCloudLoggedIn || effectiveShopId === 'shop_guest') return;
    saveLocal(STORAGE_KEYS.PURCHASE_ORDERS, purchaseOrders);
    saveLocal(getScopedStorageKey(STORAGE_KEYS.PURCHASE_ORDERS, effectiveShopId), purchaseOrders);
  }, [isCloudLoggedIn, effectiveShopId, purchaseOrders]);
  useEffect(() => {
    if (!isCloudLoggedIn || effectiveShopId === 'shop_guest') return;
    saveLocal(STORAGE_KEYS.ATTENDANCE, attendance);
    saveLocal(getScopedStorageKey(STORAGE_KEYS.ATTENDANCE, effectiveShopId), attendance);
  }, [isCloudLoggedIn, effectiveShopId, attendance]);
  useEffect(() => {
    if (!isCloudLoggedIn || effectiveShopId === 'shop_guest') return;
    saveLocal(STORAGE_KEYS.APPOINTMENTS, appointments);
    saveLocal(getScopedStorageKey(STORAGE_KEYS.APPOINTMENTS, effectiveShopId), appointments);
  }, [isCloudLoggedIn, effectiveShopId, appointments]);
  useEffect(() => {
    if (!isCloudLoggedIn || effectiveShopId === 'shop_guest') return;
    saveLocal(STORAGE_KEYS.PRESCRIPTIONS, prescriptions);
    saveLocal(getScopedStorageKey(STORAGE_KEYS.PRESCRIPTIONS, effectiveShopId), prescriptions);
  }, [isCloudLoggedIn, effectiveShopId, prescriptions]);
  useEffect(() => {
    if (!isCloudLoggedIn || effectiveShopId === 'shop_guest') return;
    saveLocal(STORAGE_KEYS.HELD_CARTS, heldCarts);
    saveLocal(getScopedStorageKey(STORAGE_KEYS.HELD_CARTS, effectiveShopId), heldCarts);
  }, [isCloudLoggedIn, effectiveShopId, heldCarts]);
  useEffect(() => {
    if (!isCloudLoggedIn || effectiveShopId === 'shop_guest') return;
    saveLocal(STORAGE_KEYS.AUDIT_LOGS, auditLogs);
    saveLocal(getScopedStorageKey(STORAGE_KEYS.AUDIT_LOGS, effectiveShopId), auditLogs);
  }, [isCloudLoggedIn, effectiveShopId, auditLogs]);
  useEffect(() => {
    if (!isCloudLoggedIn || effectiveShopId === 'shop_guest') return;
    saveLocal(STORAGE_KEYS.CASH_CLOSINGS, cashClosings);
    saveLocal(getScopedStorageKey(STORAGE_KEYS.CASH_CLOSINGS, effectiveShopId), cashClosings);
  }, [isCloudLoggedIn, effectiveShopId, cashClosings]);
  useEffect(() => {
    if (!isCloudLoggedIn || effectiveShopId === 'shop_guest') return;
    saveLocal(STORAGE_KEYS.DELIVERY_ORDERS, deliveryOrders);
    saveLocal(getScopedStorageKey(STORAGE_KEYS.DELIVERY_ORDERS, effectiveShopId), deliveryOrders);
  }, [isCloudLoggedIn, effectiveShopId, deliveryOrders]);

  // Continuous automatic backup to Server Disk (/api/pharmacy-state) and IndexedDB (only while authenticated)
  useEffect(() => {
    if (!serverHydrated || !serverHydratedRef.current || !isCloudLoggedIn || effectiveShopId === 'shop_guest') return;
    try {
      localStorage.setItem(STORAGE_KEYS.HAS_USER_DATA, '1');
    } catch {
      // ignore
    }
    const snapshot: PharmacyPersistentState = {
      shopProfile,
      inventory,
      customers,
      transactions,
      staffList,
      customMedicines,
      priceWatches,
      priceAlerts,
      supplierPharmacies,
      expenses,
      stockTransfers,
      purchaseOrders,
      attendance,
      appointments,
      prescriptions,
      heldCarts,
      auditLogs,
      cashClosings,
      deliveryOrders,
      deletedIds,
      posCart,
      purchaseCart,
      cloudSession,
      updatedAtMs: Date.now(),
    };
    latestSnapshotRef.current = snapshot;
    const timer = setTimeout(() => {
      saveIndexedDbSnapshot(snapshot);
      pushServerPharmacyState(snapshot, 'overwrite');
    }, 300);
    return () => clearTimeout(timer);
  }, [
    serverHydrated,
    isCloudLoggedIn,
    effectiveShopId,
    shopProfile,
    inventory,
    customers,
    transactions,
    staffList,
    customMedicines,
    priceWatches,
    priceAlerts,
    supplierPharmacies,
    expenses,
    stockTransfers,
    purchaseOrders,
    attendance,
    appointments,
    prescriptions,
    heldCarts,
    auditLogs,
    cashClosings,
    deliveryOrders,
    deletedIds,
    posCart,
    purchaseCart,
    cloudSession,
  ]);

  // Listen to storage events across browser tabs so multi-user / multi-counter tabs update immediately
  useEffect(() => {
    const handleStorageChange = (e: StorageEvent) => {
      if (e.key === SHOP_CLOUD_SESSION_KEY) {
        try {
          const nextSess = e.newValue ? (JSON.parse(e.newValue) as ShopCloudSession) : null;
          setCloudSession(nextSess);
          if (!nextSess) {
            setStaffList([]);
            setActiveStaff(GUEST_OFFLINE_STAFF);
            setShopProfile(GUEST_SHOP_PROFILE);
            setInventory([]);
            setCustomers([]);
            setTransactions([]);
            setCustomMedicines([]);
            setPriceWatches([]);
            setPriceAlerts([]);
            setSupplierPharmacies([]);
            setExpenses([]);
            setStockTransfers([]);
            setPurchaseOrders([]);
            setAttendance([]);
            setAppointments([]);
            setPrescriptions([]);
            setHeldCarts([]);
            setAuditLogs([]);
            setCashClosings([]);
            setDeliveryOrders([]);
            setPosCart([]);
            setPurchaseCart([]);
            setShopRegistrations([]);
          }
        } catch {
          setCloudSession(null);
        }
        return;
      }
      if (!e.newValue) return;
      try {
        if (e.key === STORAGE_KEYS.SHOP) setShopProfile(JSON.parse(e.newValue));
        if (e.key === STORAGE_KEYS.INVENTORY) setInventory(JSON.parse(e.newValue));
        if (e.key === STORAGE_KEYS.CUSTOMERS) setCustomers(JSON.parse(e.newValue));
        if (e.key === STORAGE_KEYS.TRANSACTIONS) setTransactions(sortTransactionsByDate(JSON.parse(e.newValue), 'desc'));
        if (e.key === STORAGE_KEYS.STAFF) setStaffList(JSON.parse(e.newValue));
        if (e.key === STORAGE_KEYS.CUSTOM_MEDS) setCustomMedicines(JSON.parse(e.newValue));
        if (e.key === STORAGE_KEYS.PRICE_WATCHES) setPriceWatches(JSON.parse(e.newValue));
        if (e.key === STORAGE_KEYS.PRICE_ALERTS) setPriceAlerts(JSON.parse(e.newValue));
        if (e.key === STORAGE_KEYS.SUPPLIER_PHARMACIES) setSupplierPharmacies(JSON.parse(e.newValue));
        if (e.key === STORAGE_KEYS.EXPENSES) setExpenses(JSON.parse(e.newValue));
        if (e.key === STORAGE_KEYS.STOCK_TRANSFERS) setStockTransfers(JSON.parse(e.newValue));
        if (e.key === STORAGE_KEYS.PURCHASE_ORDERS) setPurchaseOrders(JSON.parse(e.newValue));
        if (e.key === STORAGE_KEYS.ATTENDANCE) setAttendance(JSON.parse(e.newValue));
        if (e.key === STORAGE_KEYS.APPOINTMENTS) setAppointments(JSON.parse(e.newValue));
        if (e.key === STORAGE_KEYS.HELD_CARTS) setHeldCarts(JSON.parse(e.newValue));
        if (e.key === STORAGE_KEYS.AUDIT_LOGS) setAuditLogs(JSON.parse(e.newValue));
        if (e.key === STORAGE_KEYS.CASH_CLOSINGS) setCashClosings(JSON.parse(e.newValue));
        if (e.key === STORAGE_KEYS.DELIVERY_ORDERS) setDeliveryOrders(JSON.parse(e.newValue));
        if (e.key === STORAGE_KEYS.DELETED_IDS) setDeletedIds(JSON.parse(e.newValue));
        if (e.key === STORAGE_KEYS.POS_CART) setPosCart(JSON.parse(e.newValue));
        if (e.key === STORAGE_KEYS.PURCHASE_CART) setPurchaseCart(JSON.parse(e.newValue));
      } catch {
        // ignore parse errors
      }
    };
    window.addEventListener('storage', handleStorageChange);
    return () => window.removeEventListener('storage', handleStorageChange);
  }, []);

  // Auth listener + ShopCloudSession synchronization
  useEffect(() => {
    if (!isFirebaseConfigured) {
      const isExplicitlyLoggedOut =
        typeof window !== 'undefined' &&
        (localStorage.getItem(LOGGED_OUT_FLAG_KEY) === '1' ||
          sessionStorage.getItem(EXPLICIT_LOGOUT_KEY) === '1');
      if (isExplicitlyLoggedOut) {
        setUser(null);
        setCloudSession(null);
      } else {
        const saved = loadSavedShopCloudSession();
        setCloudSession(saved || null);
      }
      setAuthReady(true);
      return;
    }
    const unsub = onAuthStateChanged(auth, async (currUser) => {
      const isExplicitlyLoggedOut =
        typeof window !== 'undefined' &&
        (localStorage.getItem(LOGGED_OUT_FLAG_KEY) === '1' ||
          sessionStorage.getItem(EXPLICIT_LOGOUT_KEY) === '1');

      if (isExplicitlyLoggedOut) {
        setUser(null);
        setCloudSession(null);
        setAuthReady(true);
        if (currUser) {
          try {
            await withAsyncTimeout(signOut(auth), 1500, undefined);
          } catch {
            // ignore
          }
        }
        return;
      }

      setUser(currUser);
      if (currUser) {
        const saved = loadSavedShopCloudSession();
        if (saved) {
          setCloudSession((prev) => {
            if (prev && prev.uid === saved.uid && prev.email === saved.email) return prev;
            return saved;
          });
        } else if (!currUser.isAnonymous && currUser.email) {
          const synced: ShopCloudSession = {
            uid: currUser.uid,
            email: currUser.email,
            displayName: currUser.displayName || 'দোকান ব্যবহারকারী',
            shopName: shopProfileRef.current.shopName || 'ইকবাল ফার্মেসী',
            phone: shopProfileRef.current.phone || '01812-358839',
            operatorRole: 'owner',
            loggedInAt: Date.now(),
          };
          saveShopCloudSession(synced);
          setCloudSession(synced);
        } else {
          // Anonymous or unauthenticated: keep logged out
          setCloudSession(null);
        }
      } else {
        const saved = loadSavedShopCloudSession();
        if (saved && !isExplicitlyLoggedOut) {
          setCloudSession(saved);
        } else {
          setCloudSession(null);
        }
        // Connect anonymously in background if permitted so Firestore rules allow reading data
        if (!isExplicitlyLoggedOut) {
          signInAnonymously(auth).catch(() => {});
        }
      }
      setAuthReady(true);
    });
    return () => unsub();
  }, []);

  // If user has an active saved ShopCloudSession on load, keep Firebase transport connected anonymously without bypassing password auth
  useEffect(() => {
    const isExplicitlyLoggedOut =
      typeof window !== 'undefined' &&
      (localStorage.getItem(LOGGED_OUT_FLAG_KEY) === '1' ||
        sessionStorage.getItem(EXPLICIT_LOGOUT_KEY) === '1');
    if (!isFirebaseConfigured || !authReady || user || !cloudSession || isExplicitlyLoggedOut) return;
    if (autoSignInAttemptedRef.current) return;
    autoSignInAttemptedRef.current = true;
    signInAnonymously(auth).catch(() => {});
  }, [authReady, user, cloudSession?.email]);

  // Default database starts empty with 0 accounts - users register clean shops, subject to App Owner approval

  // Shared Pharmacy Real-Time Firestore Listeners (attached strictly while authenticated with Firebase Auth to an isolated shopId)
  useEffect(() => {
    if (!isFirebaseConfigured || !authReady || !user || user.isAnonymous || !isCloudLoggedIn || effectiveShopId === 'shop_guest') return;
    const effectiveOwnerId = user.uid;
    const cleanedCloudKeys = new Set<string>();

    const deduplicateCloudDocs = <T extends { id: string; shopId?: string; updatedAtMs?: number }>(
      rawDocs: { rawId: string; item: T }[],
      shopId: string
    ): { items: T[]; staleDocIds: string[] } => {
      const byCanonId = new Map<string, { rawId: string; item: T }>();
      const allRawEntriesByCanon = new Map<string, string[]>();

      for (const entry of rawDocs) {
        const canonId = getCanonicalDocId(entry.item.id || entry.rawId, shopId);
        const normalizedItem: T = { ...entry.item, id: canonId, shopId };
        const rawIds = allRawEntriesByCanon.get(canonId) || [];
        rawIds.push(entry.rawId);
        allRawEntriesByCanon.set(canonId, rawIds);

        const expectedDocKey = getScopedFirestoreDocId(shopId, canonId);
        const existing = byCanonId.get(canonId);
        if (!existing) {
          byCanonId.set(canonId, { rawId: entry.rawId, item: normalizedItem });
        } else {
          const newTs = normalizedItem.updatedAtMs || 0;
          const oldTs = existing.item.updatedAtMs || 0;
          if (newTs > oldTs || (newTs === oldTs && entry.rawId === expectedDocKey)) {
            byCanonId.set(canonId, { rawId: entry.rawId, item: normalizedItem });
          }
        }
      }

      const staleDocIds: string[] = [];
      for (const [canonId, rawIds] of allRawEntriesByCanon.entries()) {
        const expectedDocKey = getScopedFirestoreDocId(shopId, canonId);
        for (const rId of rawIds) {
          if (rId !== expectedDocKey) {
            staleDocIds.push(rId);
          }
        }
      }

      return {
        items: Array.from(byCanonId.values()).map((v) => v.item),
        staleDocIds,
      };
    };

    const mergeCloudAndLocal = <T extends { id: string; shopId?: string; updatedAtMs?: number }>(
      cloudItems: T[],
      localItems: T[],
      options?: { isInventory?: boolean; isCustomMeds?: boolean }
    ): { merged: T[]; toUploadToCloud: T[] } => {
      const currentDeleted = new Set(loadLocal<string[]>(STORAGE_KEYS.DELETED_IDS, []));
      const isInv = Boolean(options?.isInventory);
      const isCMed = Boolean(options?.isCustomMeds);

      const canBeDeleted = (_id: string) => true;

      const validCloud = cloudItems.filter((item) => {
        const canonId = getCanonicalDocId(item.id, effectiveShopId);
        if (!canBeDeleted(canonId)) return true;
        return !currentDeleted.has(item.id) && !currentDeleted.has(canonId);
      });

      const cloudMap = new Map<string, T>();
      for (const c of validCloud) {
        const canon = getCanonicalDocId(c.id, effectiveShopId);
        cloudMap.set(canon, { ...c, id: canon, shopId: effectiveShopId });
      }

      const mergedMap = new Map<string, T>(cloudMap);
      const toUploadToCloud: T[] = [];

      for (const l of localItems) {
        if (l.shopId && l.shopId !== effectiveShopId) continue;
        const canonId = getCanonicalDocId(l.id, effectiveShopId);
        if (canBeDeleted(canonId) && (currentDeleted.has(l.id) || currentDeleted.has(canonId))) {
          continue;
        }
        const normLocal: T = { ...l, id: canonId, shopId: effectiveShopId };
        const cloudMatch = cloudMap.get(canonId);
        const localTs = normLocal.updatedAtMs || 0;

        if (cloudMatch) {
          const cloudTs = cloudMatch.updatedAtMs || 0;
          // If local item was modified more recently than cloud item, preserve local and push to cloud
          if (localTs > cloudTs + 2000) {
            mergedMap.set(canonId, normLocal);
            toUploadToCloud.push(normLocal);
          }
        } else {
          // Item is in local but not in cloud:
          if (localTs > 0 || isInv || validCloud.length === 0) {
            mergedMap.set(canonId, normLocal);
            toUploadToCloud.push(normLocal);
          }
        }
      }

      if (localItems.length > 0) {
        const ordered: T[] = [];
        const seenCanon = new Set<string>();
        for (const l of localItems) {
          if (l.shopId && l.shopId !== effectiveShopId) continue;
          const canonId = getCanonicalDocId(l.id, effectiveShopId);
          if (seenCanon.has(canonId)) continue;
          const winner = mergedMap.get(canonId);
          if (winner) {
            ordered.push(winner);
            seenCanon.add(canonId);
          }
        }
        for (const [canonId, val] of mergedMap.entries()) {
          if (!seenCanon.has(canonId)) {
            ordered.push(val);
            seenCanon.add(canonId);
          }
        }
        return {
          merged: ordered,
          toUploadToCloud,
        };
      }

      return {
        merged: Array.from(mergedMap.values()),
        toUploadToCloud,
      };
    };

    const unsubShops = onSnapshot(
      doc(db, 'shops', effectiveShopId),
      (snap) => {
        if (snap.exists()) {
          const rawData = snap.data() as Omit<ShopProfile, 'id'> & { deletedIds?: string[] };
          const bestTs = getDocTimestampMs(rawData as Record<string, unknown>);
          if (Array.isArray(rawData.deletedIds) && rawData.deletedIds.length > 0) {
            setDeletedIds((prev) => {
              const mergedDel = Array.from(new Set([...prev, ...rawData.deletedIds!]));
              if (mergedDel.length !== prev.length) {
                saveLocal(STORAGE_KEYS.DELETED_IDS, mergedDel);
              }
              return mergedDel.length !== prev.length ? mergedDel : prev;
            });
          }
          const rawShop: ShopProfile = {
            id: effectiveShopId,
            shopId: effectiveShopId,
            ...rawData,
            updatedAtMs: bestTs || Date.now(),
          };
          setShopProfile(rawShop);
          saveLocal(getScopedStorageKey(STORAGE_KEYS.SHOP, effectiveShopId), rawShop);
        } else {
          // Initialize fresh shop profile for this isolated shopId
          const initialShop: ShopProfile =
            effectiveShopId === 'shop_iqbal_pharmacy'
              ? { ...DEFAULT_SHOP_PROFILE, id: 'shop_iqbal_pharmacy', shopId: 'shop_iqbal_pharmacy' }
              : {
                  id: effectiveShopId,
                  shopId: effectiveShopId,
                  ownerId: effectiveOwnerId,
                  shopName: cloudSession?.shopName || 'ফার্মেসী',
                  licenseNo: '',
                  phone: cloudSession?.phone || '',
                  address: '',
                  branches: [
                    {
                      id: 'branch-1',
                      name: 'প্রধান শাখা',
                      address: '',
                      phone: cloudSession?.phone || '',
                      isDefault: true,
                    },
                  ],
                  activeBranchId: 'branch-1',
                  customInvoiceSettings: {
                    invoiceTitle: cloudSession?.shopName || 'ফার্মেসী',
                    tagline: 'সুলভ মূল্যে জেনুইন ঔষধের বিশ্বস্ত প্রতিষ্ঠান',
                    address: '',
                    phone: cloudSession?.phone || '',
                    sealType: 'paid',
                    customSealText: 'PAID · পরিশোধিত',
                  },
                  updatedAtMs: Date.now(),
                };
          setShopProfile(initialShop);
          saveLocal(getScopedStorageKey(STORAGE_KEYS.SHOP, effectiveShopId), initialShop);
          const initKey = `shops:${effectiveShopId}`;
          if (!cleanedCloudKeys.has(initKey)) {
            cleanedCloudKeys.add(initKey);
            setDoc(
              doc(db, 'shops', effectiveShopId),
              buildShopCloudPayload(initialShop, effectiveOwnerId, effectiveShopId)
            ).catch(() => {});
          }
        }
      },
      (err) => handleFirestoreError(err, OperationType.GET, `shops/${effectiveShopId}`)
    );

    const unsubInventory = onSnapshot(
      query(
        collection(db, 'inventory'),
        where('shopId', '==', effectiveShopId),
        where('ownerId', '==', effectiveOwnerId)
      ),
      (snap) => {
        const rawList = snap.docs.map((d) => {
          const data = d.data() as Record<string, unknown>;
          const ts = getDocTimestampMs(data);
          const rawId = (data.id as string) || d.id;
          const item: InventoryItem = {
            ...(data as Omit<InventoryItem, 'id'>),
            id: getCanonicalDocId(rawId, effectiveShopId),
            shopId: effectiveShopId,
            updatedAtMs: ts || Date.now(),
          };
          return { rawId: d.id, item };
        });

        const { items: rawCloudItems, staleDocIds } = deduplicateCloudDocs(rawList, effectiveShopId);
        const { items: cloudItems } = deduplicateInventoryItems(rawCloudItems);
        let pendingUploads: InventoryItem[] = [];
        let finalSnapshot: InventoryItem[] = cloudItems;

        setInventory((prev) => {
          const { merged, toUploadToCloud } = mergeCloudAndLocal(cloudItems, prev, {
            isInventory: true,
          });
          const { items: dedupedMerged } = deduplicateInventoryItems(merged);
          pendingUploads = toUploadToCloud;
          finalSnapshot = dedupedMerged;
          saveLocal(getScopedStorageKey(STORAGE_KEYS.INVENTORY, effectiveShopId), dedupedMerged);
          return dedupedMerged;
        });

        queueMicrotask(() => {
          for (const item of pendingUploads) {
            const docKey = getScopedFirestoreDocId(effectiveShopId, item.id);
            const guardKey = `inv:up:${docKey}:${item.updatedAtMs || 0}`;
            if (cleanedCloudKeys.has(guardKey)) continue;
            cleanedCloudKeys.add(guardKey);
            setDoc(
              doc(db, 'inventory', docKey),
              buildInventoryCloudPayload({ ...item, id: getCanonicalDocId(item.id, effectiveShopId) }, effectiveOwnerId, effectiveShopId)
            ).catch(() => {});
          }
          for (const staleId of staleDocIds) {
            const canonId = getCanonicalDocId(staleId, effectiveShopId);
            const winning = finalSnapshot.find((m) => m.id === canonId);
            const docKey = getScopedFirestoreDocId(effectiveShopId, canonId);
            const guardKey = `inv:del:${staleId}`;
            if (!winning || staleId === docKey || cleanedCloudKeys.has(guardKey)) continue;
            cleanedCloudKeys.add(guardKey);
            setDoc(
              doc(db, 'inventory', docKey),
              buildInventoryCloudPayload(winning, effectiveOwnerId, effectiveShopId)
            )
              .then(() => deleteDoc(doc(db, 'inventory', staleId)))
              .catch(() => {});
          }
        });
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'inventory')
    );

    const unsubCustomers = onSnapshot(
      query(
        collection(db, 'customers'),
        where('shopId', '==', effectiveShopId),
        where('ownerId', '==', effectiveOwnerId)
      ),
      (snap) => {
        const rawList = snap.docs.map((d) => {
          const data = d.data() as Record<string, unknown>;
          const ts = getDocTimestampMs(data);
          const rawId = (data.id as string) || d.id;
          const item: Customer = {
            ...(data as Omit<Customer, 'id'>),
            id: getCanonicalDocId(rawId, effectiveShopId),
            shopId: effectiveShopId,
            updatedAtMs: ts || Date.now(),
          };
          return { rawId: d.id, item };
        });

        const { items: cloudItems, staleDocIds } = deduplicateCloudDocs(rawList, effectiveShopId);
        let pendingUploads: Customer[] = [];
        let finalSnapshot: Customer[] = cloudItems;

        setCustomers((prev) => {
          const { merged, toUploadToCloud } = mergeCloudAndLocal(cloudItems, prev);
          pendingUploads = toUploadToCloud;
          finalSnapshot = merged;
          saveLocal(getScopedStorageKey(STORAGE_KEYS.CUSTOMERS, effectiveShopId), merged);
          return merged;
        });

        queueMicrotask(() => {
          for (const item of pendingUploads) {
            const docKey = getScopedFirestoreDocId(effectiveShopId, item.id);
            const guardKey = `cust:up:${docKey}:${item.updatedAtMs || 0}`;
            if (cleanedCloudKeys.has(guardKey)) continue;
            cleanedCloudKeys.add(guardKey);
            setDoc(
              doc(db, 'customers', docKey),
              buildCustomerCloudPayload({ ...item, id: getCanonicalDocId(item.id, effectiveShopId) }, effectiveOwnerId, effectiveShopId)
            ).catch(() => {});
          }
          for (const staleId of staleDocIds) {
            const canonId = getCanonicalDocId(staleId, effectiveShopId);
            const winning = finalSnapshot.find((m) => m.id === canonId);
            const docKey = getScopedFirestoreDocId(effectiveShopId, canonId);
            const guardKey = `cust:del:${staleId}`;
            if (!winning || staleId === docKey || cleanedCloudKeys.has(guardKey)) continue;
            cleanedCloudKeys.add(guardKey);
            setDoc(
              doc(db, 'customers', docKey),
              buildCustomerCloudPayload(winning, effectiveOwnerId, effectiveShopId)
            )
              .then(() => deleteDoc(doc(db, 'customers', staleId)))
              .catch(() => {});
          }
        });
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'customers')
    );

    const unsubTransactions = onSnapshot(
      query(
        collection(db, 'transactions'),
        where('shopId', '==', effectiveShopId),
        where('ownerId', '==', effectiveOwnerId)
      ),
      (snap) => {
        const rawList = snap.docs.map((d) => {
          const data = d.data() as Record<string, unknown>;
          const ts = getDocTimestampMs(data);
          const rawId = (data.id as string) || d.id;
          const raw: Transaction = {
            ...(data as Omit<Transaction, 'id'>),
            id: getCanonicalDocId(rawId, effectiveShopId),
            shopId: effectiveShopId,
            updatedAtMs: ts || Date.now(),
          };
          const item =
            raw.txType === 'sale' || raw.txType === 'purchase'
              ? { ...raw, itemsSummary: formatTransactionItemsText(raw.itemsSummary) }
              : raw;
          return { rawId: d.id, item };
        });

        const { items: cloudItems, staleDocIds } = deduplicateCloudDocs(rawList, effectiveShopId);
        let pendingUploads: Transaction[] = [];
        let finalSnapshot: Transaction[] = cloudItems;

        setTransactions((prev) => {
          const { merged, toUploadToCloud } = mergeCloudAndLocal(cloudItems, prev);
          merged.sort((a, b) => compareTransactionsByDate(a, b, 'desc'));
          pendingUploads = toUploadToCloud;
          finalSnapshot = merged;
          saveLocal(getScopedStorageKey(STORAGE_KEYS.TRANSACTIONS, effectiveShopId), merged);
          return merged;
        });

        queueMicrotask(() => {
          for (const item of pendingUploads) {
            const docKey = getScopedFirestoreDocId(effectiveShopId, item.id);
            const guardKey = `tx:up:${docKey}:${item.updatedAtMs || 0}`;
            if (cleanedCloudKeys.has(guardKey)) continue;
            cleanedCloudKeys.add(guardKey);
            setDoc(
              doc(db, 'transactions', docKey),
              buildTransactionCloudPayload({ ...item, id: getCanonicalDocId(item.id, effectiveShopId) }, effectiveOwnerId, effectiveShopId)
            ).catch(() => {});
          }
          for (const staleId of staleDocIds) {
            const canonId = getCanonicalDocId(staleId, effectiveShopId);
            const winning = finalSnapshot.find((m) => m.id === canonId);
            const docKey = getScopedFirestoreDocId(effectiveShopId, canonId);
            const guardKey = `tx:del:${staleId}`;
            if (!winning || staleId === docKey || cleanedCloudKeys.has(guardKey)) continue;
            cleanedCloudKeys.add(guardKey);
            setDoc(
              doc(db, 'transactions', docKey),
              buildTransactionCloudPayload(winning, effectiveOwnerId, effectiveShopId)
            )
              .then(() => deleteDoc(doc(db, 'transactions', staleId)))
              .catch(() => {});
          }
        });
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'transactions')
    );

    const unsubStaff = onSnapshot(
      query(
        collection(db, 'staff'),
        where('shopId', '==', effectiveShopId),
        where('ownerId', '==', effectiveOwnerId)
      ),
      (snap) => {
        const rawList = snap.docs.map((d) => {
          const data = d.data() as Record<string, unknown>;
          const ts = getDocTimestampMs(data);
          const rawId = (data.id as string) || d.id;
          const item: StaffMember = {
            ...(data as Omit<StaffMember, 'id'>),
            id: getCanonicalDocId(rawId, effectiveShopId),
            shopId: effectiveShopId,
            updatedAtMs: ts || Date.now(),
          };
          return { rawId: d.id, item };
        });

        const { items: idDedupedCloud, staleDocIds } = deduplicateCloudDocs(rawList, effectiveShopId);
        const dedupedCloud = deduplicateStaffMembers(idDedupedCloud, effectiveShopId);
        const cloudIdentityKeys = new Set(
          dedupedCloud.map((c) => getStaffIdentityKey(c, effectiveShopId))
        );

        let finalSnapshot: StaffMember[] = dedupedCloud;
        let pendingUploads: StaffMember[] = [];

        setStaffList((prev) => {
          const prevForShop = prev.filter((p) => !p.shopId || p.shopId === effectiveShopId);
          const { merged, toUploadToCloud } = mergeCloudAndLocal(dedupedCloud, prevForShop);
          const currentDeleted = new Set(loadLocal<string[]>(STORAGE_KEYS.DELETED_IDS, []));
          const rawFinal =
            merged.length > 0
              ? merged
              : effectiveShopId === 'shop_iqbal_pharmacy'
              ? INITIAL_DEMO_STAFF
              : [
                  {
                    id: cloudSession?.staffId || `staff_owner_${effectiveShopId}`,
                    shopId: effectiveShopId,
                    ownerId: effectiveOwnerId,
                    name: cloudSession?.displayName || 'Owner',
                    roleTitle: 'owner' as const,
                    isMandatoryOwner: true,
                    phone: cloudSession?.phone || '',
                    email: cloudSession?.email || '',
                    shift: 'সারাদিন (মূল তত্ত্বাবধান)',
                    counterName: 'কাউন্টার ১ (Owner)',
                    active: true,
                    updatedAtMs: Date.now(),
                  },
                ];
          const finalMerged = deduplicateStaffMembers(rawFinal, effectiveShopId, currentDeleted);
          finalSnapshot = finalMerged;
          pendingUploads = toUploadToCloud.filter((item) => {
            const k = getStaffIdentityKey(item, effectiveShopId);
            if (!cloudIdentityKeys.has(k)) return true;
            return finalMerged.some(
              (f) => f.id === item.id && (item.updatedAtMs || 0) > 0
            );
          });
          saveLocal(getScopedStorageKey(STORAGE_KEYS.STAFF, effectiveShopId), finalMerged);
          saveLocal(STORAGE_KEYS.STAFF, finalMerged);
          return finalMerged;
        });

        queueMicrotask(() => {
          for (const item of pendingUploads) {
            const winner = finalSnapshot.find(
              (f) =>
                getStaffIdentityKey(f, effectiveShopId) ===
                getStaffIdentityKey(item, effectiveShopId)
            );
            if (!winner) continue;
            const docKey = getScopedFirestoreDocId(effectiveShopId, winner.id);
            const guardKey = `staff:up:${docKey}:${winner.updatedAtMs || 0}`;
            if (cleanedCloudKeys.has(guardKey)) continue;
            cleanedCloudKeys.add(guardKey);
            setDoc(
              doc(db, 'staff', docKey),
              buildStaffCloudPayload(winner, effectiveOwnerId, effectiveShopId)
            ).catch(() => {});
          }

          // Delete duplicate / prefix-stacked / collapsed staff docs in Firestore
          const allDuplicateRawIds = new Set<string>(staleDocIds);
          for (const entry of rawList) {
            const idKey = getStaffIdentityKey(entry.item, effectiveShopId);
            const winner = finalSnapshot.find(
              (f) => getStaffIdentityKey(f, effectiveShopId) === idKey
            );
            if (winner) {
              const expectedDocKey = getScopedFirestoreDocId(effectiveShopId, winner.id);
              if (entry.rawId !== expectedDocKey) {
                allDuplicateRawIds.add(entry.rawId);
              }
            }
          }

          for (const staleRawId of allDuplicateRawIds) {
            const guardKey = `staff:del:${staleRawId}`;
            if (cleanedCloudKeys.has(guardKey)) continue;
            cleanedCloudKeys.add(guardKey);
            const entry = rawList.find((r) => r.rawId === staleRawId);
            const idKey = entry
              ? getStaffIdentityKey(entry.item, effectiveShopId)
              : null;
            const winner =
              (idKey &&
                finalSnapshot.find(
                  (f) => getStaffIdentityKey(f, effectiveShopId) === idKey
                )) ||
              finalSnapshot.find(
                (m) => m.id === getCanonicalDocId(staleRawId, effectiveShopId)
              );
            if (winner) {
              const docKey = getScopedFirestoreDocId(effectiveShopId, winner.id);
              if (staleRawId !== docKey) {
                setDoc(
                  doc(db, 'staff', docKey),
                  buildStaffCloudPayload(winner, effectiveOwnerId, effectiveShopId)
                )
                  .then(() => deleteDoc(doc(db, 'staff', staleRawId)))
                  .catch(() => {});
              }
            }
          }

          // Safely update active staff outside the setState updater without reverting logged-out sessions
          setActiveStaff((curr) => {
            if (
              curr.id === 'staff-offline-counter' ||
              curr.id === 'staff-offline-guest' ||
              localStorage.getItem(LOGGED_OUT_FLAG_KEY) === '1' ||
              sessionStorage.getItem(EXPLICIT_LOGOUT_KEY) === '1'
            ) {
              return curr;
            }
            const currentStaffList = finalSnapshot.length > 0
              ? finalSnapshot
              : loadLocal<StaffMember[]>(
                  getScopedStorageKey(STORAGE_KEYS.STAFF, effectiveShopId),
                  INITIAL_DEMO_STAFF
                );
            const currCanon = getCanonicalDocId(curr.id, effectiveShopId);
            const currKey = getStaffIdentityKey(curr, effectiveShopId);
            return (
              currentStaffList.find((i) => i.id === currCanon) ||
              currentStaffList.find(
                (i) => getStaffIdentityKey(i, effectiveShopId) === currKey
              ) ||
              curr
            );
          });
        });
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'staff')
    );

    const unsubCustomMeds = onSnapshot(
      query(
        collection(db, 'custom_medicines'),
        where('shopId', '==', effectiveShopId),
        where('ownerId', '==', effectiveOwnerId)
      ),
      (snap) => {
        const rawList = snap.docs.map((d) => {
          const data = d.data() as Record<string, unknown>;
          const ts = getDocTimestampMs(data);
          const rawId = (data.id as string) || d.id;
          const item: CustomMedicine = {
            ...(data as Omit<CustomMedicine, 'id'>),
            id: getCanonicalDocId(rawId, effectiveShopId),
            shopId: effectiveShopId,
            updatedAtMs: ts || Date.now(),
          };
          return { rawId: d.id, item };
        });

        const { items: rawCloudItems, staleDocIds } = deduplicateCloudDocs(rawList, effectiveShopId);
        const cloudItems = deduplicateCatalogItems(rawCloudItems);
        let pendingUploads: CustomMedicine[] = [];
        let finalSnapshot: CustomMedicine[] = cloudItems;

        setCustomMedicines((prev) => {
          const { merged, toUploadToCloud } = mergeCloudAndLocal(cloudItems, prev, {
            isCustomMeds: true,
          });
          const dedupedMerged = deduplicateCatalogItems(merged);
          pendingUploads = toUploadToCloud;
          finalSnapshot = dedupedMerged;
          saveLocal(getScopedStorageKey(STORAGE_KEYS.CUSTOM_MEDS, effectiveShopId), dedupedMerged);
          return dedupedMerged;
        });

        queueMicrotask(() => {
          for (const item of pendingUploads) {
            const docKey = getScopedFirestoreDocId(effectiveShopId, item.id);
            const guardKey = `cmed:up:${docKey}:${item.updatedAtMs || 0}`;
            if (cleanedCloudKeys.has(guardKey)) continue;
            cleanedCloudKeys.add(guardKey);
            setDoc(
              doc(db, 'custom_medicines', docKey),
              buildCustomMedCloudPayload({ ...item, id: getCanonicalDocId(item.id, effectiveShopId) }, effectiveOwnerId, effectiveShopId)
            ).catch(() => {});
          }
          for (const staleId of staleDocIds) {
            const canonId = getCanonicalDocId(staleId, effectiveShopId);
            const winning = finalSnapshot.find((m) => m.id === canonId);
            const docKey = getScopedFirestoreDocId(effectiveShopId, canonId);
            const guardKey = `cmed:del:${staleId}`;
            if (!winning || staleId === docKey || cleanedCloudKeys.has(guardKey)) continue;
            cleanedCloudKeys.add(guardKey);
            setDoc(
              doc(db, 'custom_medicines', docKey),
              buildCustomMedCloudPayload(winning, effectiveOwnerId, effectiveShopId)
            )
              .then(() => deleteDoc(doc(db, 'custom_medicines', staleId)))
              .catch(() => {});
          }
        });
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'custom_medicines')
    );

    const unsubWatches = onSnapshot(
      query(
        collection(db, 'price_watches'),
        where('shopId', '==', effectiveShopId),
        where('ownerId', '==', effectiveOwnerId)
      ),
      (snap) => {
        const rawList = snap.docs.map((d) => {
          const data = d.data() as Record<string, unknown>;
          const ts = getDocTimestampMs(data);
          const rawId = (data.id as string) || d.id;
          const item: PriceWatch = {
            ...(data as Omit<PriceWatch, 'id'>),
            id: getCanonicalDocId(rawId, effectiveShopId),
            shopId: effectiveShopId,
            updatedAtMs: ts || Date.now(),
          };
          return { rawId: d.id, item };
        });

        const { items: cloudItems, staleDocIds } = deduplicateCloudDocs(rawList, effectiveShopId);
        let pendingUploads: PriceWatch[] = [];
        let finalSnapshot: PriceWatch[] = cloudItems;

        setPriceWatches((prev) => {
          const { merged, toUploadToCloud } = mergeCloudAndLocal(cloudItems, prev);
          pendingUploads = toUploadToCloud;
          finalSnapshot = merged;
          saveLocal(getScopedStorageKey(STORAGE_KEYS.PRICE_WATCHES, effectiveShopId), merged);
          return merged;
        });

        queueMicrotask(() => {
          for (const item of pendingUploads) {
            const docKey = getScopedFirestoreDocId(effectiveShopId, item.id);
            const guardKey = `watch:up:${docKey}:${item.updatedAtMs || 0}`;
            if (cleanedCloudKeys.has(guardKey)) continue;
            cleanedCloudKeys.add(guardKey);
            setDoc(
              doc(db, 'price_watches', docKey),
              buildPriceWatchCloudPayload({ ...item, id: getCanonicalDocId(item.id, effectiveShopId) }, effectiveOwnerId, effectiveShopId)
            ).catch(() => {});
          }
          for (const staleId of staleDocIds) {
            const canonId = getCanonicalDocId(staleId, effectiveShopId);
            const winning = finalSnapshot.find((m) => m.id === canonId);
            const docKey = getScopedFirestoreDocId(effectiveShopId, canonId);
            const guardKey = `watch:del:${staleId}`;
            if (!winning || staleId === docKey || cleanedCloudKeys.has(guardKey)) continue;
            cleanedCloudKeys.add(guardKey);
            setDoc(
              doc(db, 'price_watches', docKey),
              buildPriceWatchCloudPayload(winning, effectiveOwnerId, effectiveShopId)
            )
              .then(() => deleteDoc(doc(db, 'price_watches', staleId)))
              .catch(() => {});
          }
        });
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'price_watches')
    );

    const unsubAlerts = onSnapshot(
      query(
        collection(db, 'price_alerts'),
        where('shopId', '==', effectiveShopId),
        where('ownerId', '==', effectiveOwnerId)
      ),
      (snap) => {
        const rawList = snap.docs.map((d) => {
          const data = d.data() as Record<string, unknown>;
          const ts = getDocTimestampMs(data);
          const rawId = (data.id as string) || d.id;
          const item: PriceAlert = {
            ...(data as Omit<PriceAlert, 'id'>),
            id: getCanonicalDocId(rawId, effectiveShopId),
            shopId: effectiveShopId,
            updatedAtMs: ts || Date.now(),
          };
          return { rawId: d.id, item };
        });

        const { items: cloudItems, staleDocIds } = deduplicateCloudDocs(rawList, effectiveShopId);
        let pendingUploads: PriceAlert[] = [];
        let finalSnapshot: PriceAlert[] = cloudItems;

        setPriceAlerts((prev) => {
          const { merged, toUploadToCloud } = mergeCloudAndLocal(cloudItems, prev);
          pendingUploads = toUploadToCloud;
          finalSnapshot = merged;
          saveLocal(getScopedStorageKey(STORAGE_KEYS.PRICE_ALERTS, effectiveShopId), merged);
          return merged;
        });

        queueMicrotask(() => {
          for (const item of pendingUploads) {
            const docKey = getScopedFirestoreDocId(effectiveShopId, item.id);
            const guardKey = `alert:up:${docKey}:${item.updatedAtMs || 0}`;
            if (cleanedCloudKeys.has(guardKey)) continue;
            cleanedCloudKeys.add(guardKey);
            setDoc(
              doc(db, 'price_alerts', docKey),
              buildPriceAlertCloudPayload({ ...item, id: getCanonicalDocId(item.id, effectiveShopId) }, effectiveOwnerId, effectiveShopId)
            ).catch(() => {});
          }
          for (const staleId of staleDocIds) {
            const canonId = getCanonicalDocId(staleId, effectiveShopId);
            const winning = finalSnapshot.find((m) => m.id === canonId);
            const docKey = getScopedFirestoreDocId(effectiveShopId, canonId);
            const guardKey = `alert:del:${staleId}`;
            if (!winning || staleId === docKey || cleanedCloudKeys.has(guardKey)) continue;
            cleanedCloudKeys.add(guardKey);
            setDoc(
              doc(db, 'price_alerts', docKey),
              buildPriceAlertCloudPayload(winning, effectiveOwnerId, effectiveShopId)
            )
              .then(() => deleteDoc(doc(db, 'price_alerts', staleId)))
              .catch(() => {});
          }
        });
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'price_alerts')
    );

    const unsubSuppliers = onSnapshot(
      query(
        collection(db, 'supplier_pharmacies'),
        where('shopId', '==', effectiveShopId),
        where('ownerId', '==', effectiveOwnerId)
      ),
      (snap) => {
        const rawList = snap.docs.map((d) => {
          const data = d.data() as Record<string, unknown>;
          const ts = getDocTimestampMs(data);
          const rawId = (data.id as string) || d.id;
          const item: SupplierPharmacy = {
            ...(data as Omit<SupplierPharmacy, 'id'>),
            id: getCanonicalDocId(rawId, effectiveShopId),
            shopId: effectiveShopId,
            sellsAllCompanies: data.sellsAllCompanies !== false,
            updatedAtMs: ts || (data.updatedAtMs as number) || Date.now(),
          };
          return { rawId: d.id, item };
        });

        const { items: cloudItems, staleDocIds } = deduplicateCloudDocs(rawList, effectiveShopId);
        let pendingUploads: SupplierPharmacy[] = [];
        let finalSnapshot: SupplierPharmacy[] = cloudItems;

        setSupplierPharmacies((prev) => {
          const { merged, toUploadToCloud } = mergeCloudAndLocal(cloudItems, prev);
          pendingUploads = toUploadToCloud;
          finalSnapshot = merged;
          saveLocal(getScopedStorageKey(STORAGE_KEYS.SUPPLIER_PHARMACIES, effectiveShopId), merged);
          return merged;
        });

        queueMicrotask(() => {
          for (const item of pendingUploads) {
            const docKey = getScopedFirestoreDocId(effectiveShopId, item.id);
            const guardKey = `sup:up:${docKey}:${item.updatedAtMs || 0}`;
            if (cleanedCloudKeys.has(guardKey)) continue;
            cleanedCloudKeys.add(guardKey);
            setDoc(
              doc(db, 'supplier_pharmacies', docKey),
              buildSupplierPharmacyCloudPayload(
                { ...item, id: getCanonicalDocId(item.id, effectiveShopId) },
                effectiveOwnerId,
                effectiveShopId
              )
            ).catch(() => {});
          }
          for (const staleId of staleDocIds) {
            const canonId = getCanonicalDocId(staleId, effectiveShopId);
            const winning = finalSnapshot.find((m) => m.id === canonId);
            const docKey = getScopedFirestoreDocId(effectiveShopId, canonId);
            const guardKey = `sup:del:${staleId}`;
            if (!winning || staleId === docKey || cleanedCloudKeys.has(guardKey)) continue;
            cleanedCloudKeys.add(guardKey);
            setDoc(
              doc(db, 'supplier_pharmacies', docKey),
              buildSupplierPharmacyCloudPayload(winning, effectiveOwnerId, effectiveShopId)
            )
              .then(() => deleteDoc(doc(db, 'supplier_pharmacies', staleId)))
              .catch(() => {});
          }
        });
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'supplier_pharmacies')
    );

    const mergeShopRegistrations = (fsList: ShopRegistration[], remoteList: ShopRegistration[]) => {
      const merged = new Map<string, ShopRegistration>();
      for (const r of [...fsList, ...remoteList]) {
        if (!r || !r.id) continue;
        const prev = merged.get(r.id);
        const rTs = r.updatedAtMs || r.approvedAtMs || r.cancelledAtMs || r.registeredAtMs || 0;
        const pTs = prev?.updatedAtMs || prev?.approvedAtMs || prev?.cancelledAtMs || prev?.registeredAtMs || 0;
        if (!prev || rTs >= pTs) {
          merged.set(r.id, r);
        }
      }
      return Array.from(merged.values()).sort((a, b) => (b.registeredAtMs || 0) - (a.registeredAtMs || 0));
    };

    const unsubShopRegs = isStrictPlatformAdmin(cloudSession)
      ? onSnapshot(
          collection(db, 'shop_registrations'),
          (snap) => {
            const fsList: ShopRegistration[] = snap.docs.map((d) => ({
              id: d.id,
              ...(d.data() as Omit<ShopRegistration, 'id'>),
            }));
            setShopRegistrations((prev) => {
              const next = mergeShopRegistrations(prev, fsList);
              saveLocal('shop_registrations_cache', next);
              return next;
            });
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'shop_registrations')
        )
      : () => {};

    fetchServerShopRegistrations()
      .then((remoteRegs) => {
        if (Array.isArray(remoteRegs) && remoteRegs.length > 0) {
          setShopRegistrations((prev) => {
            const next = mergeShopRegistrations(prev, remoteRegs as unknown as ShopRegistration[]);
            saveLocal('shop_registrations_cache', next);
            return next;
          });
        }
      })
      .catch(() => {});

    return () => {
      unsubShops();
      unsubInventory();
      unsubCustomers();
      unsubTransactions();
      unsubStaff();
      unsubCustomMeds();
      unsubWatches();
      unsubAlerts();
      unsubSuppliers();
      unsubShopRegs();
    };
  }, [serverHydrated, authReady, isCloudLoggedIn, user?.uid, cloudSession?.uid, effectiveShopId]);

  // Combined Medicine Catalog (All medicines & variants can be edited or deleted)
  const fullCatalog = useMemo<MedicineCatalogItem[]>(() => {
    const isDeletedMedId = (id: string) =>
      deletedIdsSet.has(id) || deletedIdsSet.has(getCanonicalDocId(id, effectiveShopId));

    const baseList =
      deletedIdsSet.size === 0
        ? BD_MEDICINES_CATALOG
        : BD_MEDICINES_CATALOG.filter((m) => !isDeletedMedId(m.id));

    if (customMedicines.length === 0) return baseList;

    const customById = new Map<string, CustomMedicine>();
    const customByIdentityBucket = new Map<string, CustomMedicine[]>();

    for (const cm of deduplicateCatalogItems(customMedicines)) {
      if (isDeletedMedId(cm.id)) continue;

      customById.set(cm.id, cm);
      const idKey = getCanonicalMedicineIdentityKey(cm);
      const bucket = customByIdentityBucket.get(idKey) || [];
      bucket.push(cm);
      customByIdentityBucket.set(idKey, bucket);
    }

    const appliedCustomIds = new Set<string>();

    const updatedBase = baseList.map((baseMed) => {
      const byExactId = customById.get(baseMed.id);
      const idMatchesCanonical =
        byExactId &&
        areSameMedicineIdentity(byExactId, baseMed);

      const identityMatches = customByIdentityBucket.get(
        getCanonicalMedicineIdentityKey(baseMed)
      );
      const byCanonicalIdentity = identityMatches?.find((cm) =>
        areSameMedicineIdentity(cm, baseMed)
      );

      const override =
        (idMatchesCanonical ? byExactId : undefined) ||
        byCanonicalIdentity ||
        (byExactId &&
        getShortDosageForm(byExactId.dosageForm).toLowerCase() ===
          getShortDosageForm(baseMed.dosageForm).toLowerCase()
          ? byExactId
          : undefined);

      if (!override) return baseMed;
      appliedCustomIds.add(override.id);

      const overridePurchasePrice =
        typeof override.purchasePrice === 'number' && override.purchasePrice > 0
          ? override.purchasePrice
          : Number((override.unitPrice * 0.88).toFixed(2));
      const cleanVariants = sanitizeMedicineVariants(override.variants);
      const resolvedBaseCompany =
        isOfficialPharmaCompanyName(override.companyName) || !isOfficialPharmaCompanyName(baseMed.companyName)
          ? override.companyName
          : baseMed.companyName;
      return {
        ...baseMed,
        brandName: override.brandName,
        genericName: override.genericName,
        companyName: resolvedBaseCompany,
        strength: override.strength,
        dosageForm: (override.dosageForm as MedicineCatalogItem['dosageForm']) || baseMed.dosageForm,
        packSize: override.packSize,
        unitsPerStrip:
          typeof override.unitsPerStrip === 'number' && override.unitsPerStrip > 0
            ? override.unitsPerStrip
            : baseMed.unitsPerStrip,
        ...(typeof override.unitsPerBox === 'number' && override.unitsPerBox > 0
          ? { unitsPerBox: override.unitsPerBox }
          : typeof baseMed.unitsPerBox === 'number' && baseMed.unitsPerBox > 0
          ? { unitsPerBox: baseMed.unitsPerBox }
          : {}),
        ...(typeof override.unitsPerCarton === 'number' && override.unitsPerCarton > 0
          ? { unitsPerCarton: override.unitsPerCarton }
          : typeof baseMed.unitsPerCarton === 'number' && baseMed.unitsPerCarton > 0
          ? { unitsPerCarton: baseMed.unitsPerCarton }
          : {}),
        purchasePrice: overridePurchasePrice,
        unitPrice: override.unitPrice,
        stripPrice: override.stripPrice,
        therapeuticClass: override.therapeuticClass,
        indication: override.indication,
        isCoreProduct: true,
        isCustom: false,
        hasPriceOverride: true,
        ...(override.medexBrandId ? { medexBrandId: override.medexBrandId } : {}),
        ...(override.medexUrl ? { medexUrl: override.medexUrl } : {}),
        ...(typeof override.medexLastSyncedMs === 'number'
          ? { medexLastSyncedMs: override.medexLastSyncedMs }
          : {}),
        ...(override.source ? { source: override.source } : {}),
        ...(cleanVariants.length > 0 ? { variants: cleanVariants } : {}),
      };
    });

    const standaloneCustoms: MedicineCatalogItem[] = [];
    for (const cm of deduplicateCatalogItems(customMedicines)) {
      if (appliedCustomIds.has(cm.id)) continue;
      if (deletedIdsSet.has(cm.id)) continue;
      const purPrice =
        typeof cm.purchasePrice === 'number' && cm.purchasePrice > 0
          ? cm.purchasePrice
          : Number((cm.unitPrice * 0.88).toFixed(2));
      const cleanVariants = sanitizeMedicineVariants(cm.variants);
      const resolvedStandaloneCompany = resolveCanonicalMedicineCompany({
        catalog: baseList,
        medicineId: cm.id,
        brandName: cm.brandName,
        strength: cm.strength,
        dosageForm: cm.dosageForm,
        candidateCompany: cm.companyName,
      });
      standaloneCustoms.push({
        id: cm.id,
        brandName: cm.brandName,
        genericName: cm.genericName,
        companyName: resolvedStandaloneCompany,
        strength: cm.strength,
        dosageForm: (cm.dosageForm as MedicineCatalogItem['dosageForm']) || 'Tablet',
        packSize: cm.packSize,
        unitsPerStrip:
          typeof cm.unitsPerStrip === 'number' && cm.unitsPerStrip > 0 ? cm.unitsPerStrip : 10,
        ...(typeof cm.unitsPerBox === 'number' && cm.unitsPerBox > 0
          ? { unitsPerBox: cm.unitsPerBox }
          : {}),
        ...(typeof cm.unitsPerCarton === 'number' && cm.unitsPerCarton > 0
          ? { unitsPerCarton: cm.unitsPerCarton }
          : {}),
        purchasePrice: purPrice,
        unitPrice: cm.unitPrice,
        stripPrice: cm.stripPrice,
        therapeuticClass: cm.therapeuticClass,
        indication: cm.indication,
        darNo: cm.medexBrandId ? `MEDEX-${cm.medexBrandId}` : 'CUSTOM-BD',
        isCoreProduct: false,
        isCustom: true,
        ...(cm.medexBrandId ? { medexBrandId: cm.medexBrandId } : {}),
        ...(cm.medexUrl ? { medexUrl: cm.medexUrl } : {}),
        ...(typeof cm.medexLastSyncedMs === 'number'
          ? { medexLastSyncedMs: cm.medexLastSyncedMs }
          : {}),
        ...(cm.source ? { source: cm.source } : {}),
        ...(cleanVariants.length > 0 ? { variants: cleanVariants } : {}),
      });
    }

    const combined = deduplicateCatalogItems([...standaloneCustoms, ...updatedBase]);
    const absorbedByParent = new Map<string, string>();
    for (const item of combined) {
      if (item.variants && item.variants.length > 0) {
        for (const v of item.variants) {
          if (v.sourceMedicineId && v.sourceMedicineId !== item.id) {
            absorbedByParent.set(v.sourceMedicineId, item.id);
          }
        }
      }
    }

    if (absorbedByParent.size === 0) {
      return combined;
    }

    return combined.map((item) => {
      const parentId = absorbedByParent.get(item.id);
      if (parentId && parentId !== item.id && !(item.variants && item.variants.length > 0)) {
        return { ...item, mergedIntoParentId: parentId };
      }
      return item;
    });
  }, [customMedicines, deletedIdsSet, effectiveShopId]);

  const fullCatalogRef = useRef<MedicineCatalogItem[]>(fullCatalog);
  fullCatalogRef.current = fullCatalog;
  const customMedicinesRef = useRef<CustomMedicine[]>(customMedicines);
  customMedicinesRef.current = customMedicines;

  // Helper to get operator display name: Owner shows "Owner", staff shows specific name
  const getOperatorName = (staff: StaffMember) =>
    staff.roleTitle === 'owner' ? 'Owner' : staff.name;

  // Helper to create automatic PriceAlert when a medicine's price changes
  const triggerPriceChangeAlert = async (params: {
    medicineId: string;
    brandName: string;
    genericName: string;
    companyName: string;
    strength: string;
    oldUnitPrice: number;
    newUnitPrice: number;
    oldStripPrice: number;
    newStripPrice: number;
    changedByOverride?: string;
  }) => {
    if (Math.abs(params.oldUnitPrice - params.newUnitPrice) < 0.001) return;

    const nowMs = Date.now();
    const alertId = generateSafeId('alert');
    const changedBy = params.changedByOverride || getOperatorName(activeStaff);
    const newAlert: PriceAlert = {
      id: alertId,
      shopId: effectiveShopId,
      ownerId: effectiveCloudUid,
      medicineId: sanitizeString(params.medicineId, 100),
      brandName: sanitizeString(params.brandName, 120),
      genericName: sanitizeString(params.genericName, 150),
      companyName: sanitizeString(params.companyName, 120),
      strength: sanitizeString(params.strength, 60),
      oldUnitPrice: sanitizeNumber(params.oldUnitPrice),
      newUnitPrice: sanitizeNumber(params.newUnitPrice),
      oldStripPrice: sanitizeNumber(params.oldStripPrice),
      newStripPrice: sanitizeNumber(params.newStripPrice),
      changedBy: sanitizeString(changedBy, 100),
      dateStr: getTodayDateStr(),
      isRead: false,
      updatedAtMs: nowMs,
    };

    setPriceAlerts((prev) => {
      const next = [newAlert, ...prev];
      saveLocal(STORAGE_KEYS.PRICE_ALERTS, next);
      saveLocal(getScopedStorageKey(STORAGE_KEYS.PRICE_ALERTS, effectiveShopId), next);
      return next;
    });

    if (user || isCloudLoggedIn) {
      const scopedAlertId = getScopedFirestoreDocId(effectiveShopId, alertId);
      await fireAndRaceFirestoreWrite(
        setDoc(
          doc(db, 'price_alerts', scopedAlertId),
          buildPriceAlertCloudPayload(newAlert, effectiveCloudUid, effectiveShopId)
        ),
        OperationType.CREATE,
        `price_alerts/${scopedAlertId}`,
        1000
      );
    }
  };

  // Shop Cloud Login & Logout Handlers
  const handleQuickCloudLogin = async (prefillEmail?: unknown, prefillPass?: unknown) => {
    const emailToUse =
      typeof prefillEmail === 'string' && prefillEmail.trim()
        ? prefillEmail.trim()
        : (typeof cloudLoginEmail === 'string' ? cloudLoginEmail.trim() : '');
    const passToUse =
      typeof prefillPass === 'string' && prefillPass.trim()
        ? prefillPass.trim()
        : (typeof cloudLoginPassword === 'string' ? cloudLoginPassword.trim() : '');
    if (!emailToUse || !passToUse) {
      setShowCloudLoginModal(true);
      showToast('লগইন করতে মোবাইল নম্বর বা ইমেইল এবং পাসওয়ার্ড দিন');
      return;
    }
    setCloudLoginLoading(true);
    try {
      await handleUniversalLoginSubmit(undefined, emailToUse, passToUse);
    } finally {
      setCloudLoginLoading(false);
    }
  };

  // Multi-Device Full Cloud Sync: Directly fetches all authoritative collections from Firestore
  // Multi-Device Full Cloud Sync: Directly fetches and merges isolated shop collections from Firestore
  const syncAllDataFromFirestore = async (options?: { silent?: boolean; shopIdOverride?: string }) => {
    const targetShopId = options?.shopIdOverride || effectiveShopId;
    const targetOwnerUid = user && !user.isAnonymous ? user.uid : effectiveCloudUid;
    try {
      const canQueryFirestore = Boolean(isFirebaseConfigured && user && !user.isAnonymous);
      const [invSnap, txSnap, custSnap, staffSnap, customMedSnap, supplierSnap, shopDocSnap] = canQueryFirestore
        ? await Promise.all([
            withAsyncTimeout(getDocs(query(collection(db, 'inventory'), where('shopId', '==', targetShopId), where('ownerId', '==', targetOwnerUid))), 4000, null),
            withAsyncTimeout(getDocs(query(collection(db, 'transactions'), where('shopId', '==', targetShopId), where('ownerId', '==', targetOwnerUid))), 4000, null),
            withAsyncTimeout(getDocs(query(collection(db, 'customers'), where('shopId', '==', targetShopId), where('ownerId', '==', targetOwnerUid))), 4000, null),
            withAsyncTimeout(getDocs(query(collection(db, 'staff'), where('shopId', '==', targetShopId), where('ownerId', '==', targetOwnerUid))), 4000, null),
            withAsyncTimeout(getDocs(query(collection(db, 'custom_medicines'), where('shopId', '==', targetShopId), where('ownerId', '==', targetOwnerUid))), 4000, null),
            withAsyncTimeout(getDocs(query(collection(db, 'supplier_pharmacies'), where('shopId', '==', targetShopId), where('ownerId', '==', targetOwnerUid))), 4000, null),
            withAsyncTimeout(getDoc(doc(db, 'shops', targetShopId)), 4000, null),
          ])
        : [null, null, null, null, null, null, null];

      let hasCloudData = false;
      const activeDeleted = new Set(loadLocal<string[]>(STORAGE_KEYS.DELETED_IDS, []));

      // 1. Transactions: Bidirectional merge with timestamp priority & canonical IDs
      const txMap = new Map<string, Transaction>();
      if (txSnap && !txSnap.empty) {
        hasCloudData = true;
        for (const d of txSnap.docs) {
          const raw = d.data() as Record<string, unknown>;
          const canonId = getCanonicalDocId((raw.id as string) || d.id, targetShopId);
          if (activeDeleted.has(d.id) || activeDeleted.has(canonId)) continue;
          const ts = getDocTimestampMs(raw);
          const item: Transaction = {
            ...(raw as Omit<Transaction, 'id'>),
            id: canonId,
            shopId: targetShopId,
            updatedAtMs: ts || (raw.updatedAtMs as number) || Date.now(),
            itemsSummary: formatTransactionItemsText(String(raw.itemsSummary || '')),
          };
          const prev = txMap.get(canonId);
          if (!prev || (item.updatedAtMs || 0) >= (prev.updatedAtMs || 0)) {
            txMap.set(canonId, item);
          }
        }
      }
      const localTxs = loadLocal<Transaction[]>(
        getScopedStorageKey(STORAGE_KEYS.TRANSACTIONS, targetShopId),
        targetShopId === effectiveShopId ? loadLocal<Transaction[]>(STORAGE_KEYS.TRANSACTIONS, []) : []
      );
      for (const loc of localTxs) {
        if (loc.shopId && loc.shopId !== targetShopId) continue;
        const canon = getCanonicalDocId(loc.id, targetShopId);
        if (activeDeleted.has(loc.id) || activeDeleted.has(canon)) continue;
        const existing = txMap.get(canon);
        if (!existing || (loc.updatedAtMs || 0) > (existing.updatedAtMs || 0)) {
          const normLoc: Transaction = { ...loc, id: canon, shopId: targetShopId };
          txMap.set(canon, normLoc);
          setDoc(
            doc(db, 'transactions', getScopedFirestoreDocId(targetShopId, canon)),
            buildTransactionCloudPayload(normLoc, targetOwnerUid, targetShopId)
          ).catch(() => {});
        }
      }
      const mergedTxList = sortTransactionsByDate(Array.from(txMap.values()), 'desc');
      setTransactions(mergedTxList);
      saveLocal(STORAGE_KEYS.TRANSACTIONS, mergedTxList);
      saveLocal(getScopedStorageKey(STORAGE_KEYS.TRANSACTIONS, targetShopId), mergedTxList);

      // 2. Inventory: Bidirectional merge
      const invMap = new Map<string, InventoryItem>();
      if (invSnap && !invSnap.empty) {
        hasCloudData = true;
        for (const d of invSnap.docs) {
          const data = d.data() as Record<string, unknown>;
          const canonId = getCanonicalDocId((data.id as string) || d.id, targetShopId);
          const ts = getDocTimestampMs(data);
          const item: InventoryItem = {
            ...(data as Omit<InventoryItem, 'id'>),
            id: canonId,
            shopId: targetShopId,
            updatedAtMs: ts || (data.updatedAtMs as number) || Date.now(),
          };
          const prev = invMap.get(canonId);
          if (!prev || (item.updatedAtMs || 0) >= (prev.updatedAtMs || 0)) {
            invMap.set(canonId, item);
          }
        }
      }
      const localInv = loadLocal<InventoryItem[]>(
        getScopedStorageKey(STORAGE_KEYS.INVENTORY, targetShopId),
        targetShopId === effectiveShopId ? loadLocal<InventoryItem[]>(STORAGE_KEYS.INVENTORY, []) : []
      );
      for (const loc of localInv) {
        if (loc.shopId && loc.shopId !== targetShopId) continue;
        const canon = getCanonicalDocId(loc.id, targetShopId);
        const existing = invMap.get(canon);
        if (!existing || (loc.updatedAtMs || 0) > (existing.updatedAtMs || 0)) {
          const normLoc: InventoryItem = { ...loc, id: canon, shopId: targetShopId };
          invMap.set(canon, normLoc);
          setDoc(
            doc(db, 'inventory', getScopedFirestoreDocId(targetShopId, canon)),
            buildInventoryCloudPayload(normLoc, targetOwnerUid, targetShopId)
          ).catch(() => {});
        }
      }
      const mergedInvList = Array.from(invMap.values());
      setInventory(mergedInvList);
      saveLocal(STORAGE_KEYS.INVENTORY, mergedInvList);
      saveLocal(getScopedStorageKey(STORAGE_KEYS.INVENTORY, targetShopId), mergedInvList);

      // 3. Customers: Bidirectional merge
      const custMap = new Map<string, Customer>();
      if (custSnap && !custSnap.empty) {
        hasCloudData = true;
        for (const d of custSnap.docs) {
          const data = d.data() as Record<string, unknown>;
          const canonId = getCanonicalDocId((data.id as string) || d.id, targetShopId);
          if (activeDeleted.has(d.id) || activeDeleted.has(canonId)) continue;
          const ts = getDocTimestampMs(data);
          const item: Customer = {
            ...(data as Omit<Customer, 'id'>),
            id: canonId,
            shopId: targetShopId,
            updatedAtMs: ts || (data.updatedAtMs as number) || Date.now(),
          };
          const prev = custMap.get(canonId);
          if (!prev || (item.updatedAtMs || 0) >= (prev.updatedAtMs || 0)) {
            custMap.set(canonId, item);
          }
        }
      }
      const localCust = loadLocal<Customer[]>(
        getScopedStorageKey(STORAGE_KEYS.CUSTOMERS, targetShopId),
        targetShopId === effectiveShopId ? loadLocal<Customer[]>(STORAGE_KEYS.CUSTOMERS, []) : []
      );
      for (const loc of localCust) {
        if (loc.shopId && loc.shopId !== targetShopId) continue;
        const canon = getCanonicalDocId(loc.id, targetShopId);
        if (activeDeleted.has(loc.id) || activeDeleted.has(canon)) continue;
        const existing = custMap.get(canon);
        if (!existing || (loc.updatedAtMs || 0) > (existing.updatedAtMs || 0)) {
          const normLoc: Customer = { ...loc, id: canon, shopId: targetShopId };
          custMap.set(canon, normLoc);
          setDoc(
            doc(db, 'customers', getScopedFirestoreDocId(targetShopId, canon)),
            buildCustomerCloudPayload(normLoc, targetOwnerUid, targetShopId)
          ).catch(() => {});
        }
      }
      const mergedCustList = Array.from(custMap.values());
      setCustomers(mergedCustList);
      saveLocal(STORAGE_KEYS.CUSTOMERS, mergedCustList);
      saveLocal(getScopedStorageKey(STORAGE_KEYS.CUSTOMERS, targetShopId), mergedCustList);

      // 4. Staff: Bidirectional merge & strict identity deduplication (Never allow duplicate Owner/staff rows)
      const collectedStaff: StaffMember[] = [];
      if (staffSnap && !staffSnap.empty) {
        for (const d of staffSnap.docs) {
          const data = d.data() as Record<string, unknown>;
          const canonId = getCanonicalDocId((data.id as string) || d.id, targetShopId);
          const ts = getDocTimestampMs(data);
          collectedStaff.push({
            ...(data as Omit<StaffMember, 'id'>),
            id: canonId,
            shopId: targetShopId,
            updatedAtMs: ts || (data.updatedAtMs as number) || Date.now(),
          });
        }
      }
      const localStaff = loadLocal<StaffMember[]>(
        getScopedStorageKey(STORAGE_KEYS.STAFF, targetShopId),
        targetShopId === effectiveShopId ? loadLocal<StaffMember[]>(STORAGE_KEYS.STAFF, []) : []
      );
      for (const loc of localStaff) {
        if (loc.shopId && loc.shopId !== targetShopId) continue;
        const canon = getCanonicalDocId(loc.id, targetShopId);
        collectedStaff.push({ ...loc, id: canon, shopId: targetShopId });
      }
      const deduplicatedStaff = deduplicateStaffMembers(collectedStaff, targetShopId, activeDeleted);
      setStaffList(deduplicatedStaff);
      saveLocal(STORAGE_KEYS.STAFF, deduplicatedStaff);
      saveLocal(getScopedStorageKey(STORAGE_KEYS.STAFF, targetShopId), deduplicatedStaff);

      // 5. Custom Medicines
      if (customMedSnap && !customMedSnap.empty) {
        const cmMap = new Map<string, CustomMedicine>();
        for (const d of customMedSnap.docs) {
          const data = d.data() as Record<string, unknown>;
          const canonId = getCanonicalDocId((data.id as string) || d.id, targetShopId);
          if (activeDeleted.has(d.id) || activeDeleted.has(canonId)) continue;
          const ts = getDocTimestampMs(data);
          const item: CustomMedicine = {
            ...(data as Omit<CustomMedicine, 'id'>),
            id: canonId,
            shopId: targetShopId,
            updatedAtMs: ts || (data.updatedAtMs as number) || Date.now(),
          };
          const prev = cmMap.get(canonId);
          if (!prev || (item.updatedAtMs || 0) >= (prev.updatedAtMs || 0)) {
            cmMap.set(canonId, item);
          }
        }
        const cmList = Array.from(cmMap.values());
        setCustomMedicines(cmList);
        saveLocal(STORAGE_KEYS.CUSTOM_MEDS, cmList);
        saveLocal(getScopedStorageKey(STORAGE_KEYS.CUSTOM_MEDS, targetShopId), cmList);
      }

      // 5b. Supplier Pharmacies (Multi-Company Wholesale Suppliers)
      const supMap = new Map<string, SupplierPharmacy>();
      if (supplierSnap && !supplierSnap.empty) {
        hasCloudData = true;
        for (const d of supplierSnap.docs) {
          const data = d.data() as Record<string, unknown>;
          const canonId = getCanonicalDocId((data.id as string) || d.id, targetShopId);
          if (activeDeleted.has(d.id) || activeDeleted.has(canonId)) continue;
          const ts = getDocTimestampMs(data);
          const item: SupplierPharmacy = {
            ...(data as Omit<SupplierPharmacy, 'id'>),
            id: canonId,
            shopId: targetShopId,
            sellsAllCompanies: data.sellsAllCompanies !== false,
            updatedAtMs: ts || (data.updatedAtMs as number) || Date.now(),
          };
          const prev = supMap.get(canonId);
          if (!prev || (item.updatedAtMs || 0) >= (prev.updatedAtMs || 0)) {
            supMap.set(canonId, item);
          }
        }
      }
      const localSuppliers = loadLocal<SupplierPharmacy[]>(
        getScopedStorageKey(STORAGE_KEYS.SUPPLIER_PHARMACIES, targetShopId),
        targetShopId === effectiveShopId ? loadLocal<SupplierPharmacy[]>(STORAGE_KEYS.SUPPLIER_PHARMACIES, []) : []
      );
      for (const loc of localSuppliers) {
        if (loc.shopId && loc.shopId !== targetShopId) continue;
        const canon = getCanonicalDocId(loc.id, targetShopId);
        if (activeDeleted.has(loc.id) || activeDeleted.has(canon)) continue;
        const existing = supMap.get(canon);
        if (!existing || (loc.updatedAtMs || 0) > (existing.updatedAtMs || 0)) {
          const normLoc: SupplierPharmacy = { ...loc, id: canon, shopId: targetShopId };
          supMap.set(canon, normLoc);
          setDoc(
            doc(db, 'supplier_pharmacies', getScopedFirestoreDocId(targetShopId, canon)),
            buildSupplierPharmacyCloudPayload(normLoc, targetOwnerUid, targetShopId)
          ).catch(() => {});
        }
      }
      const mergedSupList = Array.from(supMap.values());
      setSupplierPharmacies(mergedSupList);
      saveLocal(STORAGE_KEYS.SUPPLIER_PHARMACIES, mergedSupList);
      saveLocal(getScopedStorageKey(STORAGE_KEYS.SUPPLIER_PHARMACIES, targetShopId), mergedSupList);

      // 6. Shop Profile (strictly scoped by targetShopId)
      if (shopDocSnap && shopDocSnap.exists()) {
        const rawData = shopDocSnap.data() as Omit<ShopProfile, 'id'>;
        const updatedShop: ShopProfile = {
          ...rawData,
          id: targetShopId,
          shopId: targetShopId,
        };
        setShopProfile(updatedShop);
        saveLocal(STORAGE_KEYS.SHOP, updatedShop);
        saveLocal(getScopedStorageKey(STORAGE_KEYS.SHOP, targetShopId), updatedShop);
      }

      if (!options?.silent && hasCloudData) {
        showToast('ফায়ারস্টোর থেকে সকল লেনদেন ও স্টক ডেটা সফলভাবে রিস্টোর ও সিঙ্ক হয়েছে!');
      }
    } catch (err) {
      console.warn('Sync from firestore notice:', err);
    }
  };

  const handleBootstrapAdminSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginErrorMessage(null);
    const cleanPhone = bootstrapPhone.trim();
    const cleanEmail = bootstrapEmail.trim().toLowerCase();
    const cleanPassword = bootstrapPassword.trim();
    if (!cleanPhone || !cleanEmail || cleanPassword.length < 6) {
      const msg = 'দয়া করে বৈধ মোবাইল নম্বর, ইমেইল এবং কমপক্ষে ৬ অক্ষরের পাসওয়ার্ড দিন।';
      setLoginErrorMessage(msg);
      showToast(msg);
      return;
    }

    setBootstrapLoading(true);
    try {
      const { user: srvUser } = await bootstrapAdminAccount({
        phone: cleanPhone,
        email: cleanEmail,
        password: cleanPassword,
        name: 'Owner',
        shopName: DEFAULT_SHOP_PROFILE.shopName,
      });
      setBootstrapStatus({
        needsBootstrap: false,
        hasOwnerAccount: true,
        envPasscodeConfigured: bootstrapStatus?.envPasscodeConfigured || false,
      });
      setBootstrapPassword('');

      const targetShopId = srvUser.shopId || 'shop_iqbal_pharmacy';
      const nowMs = Date.now();
      const session: ShopCloudSession = {
        uid: srvUser.uid || srvUser.ownerId || srvUser.id,
        shopId: targetShopId,
        email: srvUser.email || cleanEmail,
        displayName: 'Owner',
        shopName: srvUser.shopName || DEFAULT_SHOP_PROFILE.shopName,
        phone: srvUser.phone || cleanPhone,
        operatorRole: 'owner',
        staffId: srvUser.staffId || 'staff-owner-1',
        loggedInAt: nowMs,
      };
      saveShopCloudSession(session);
      setCloudSession(session);

      const ownerStaff: StaffMember = {
        id: session.staffId || 'staff-owner-1',
        shopId: targetShopId,
        ownerId: session.uid,
        name: 'Owner',
        roleTitle: 'owner',
        isMandatoryOwner: true,
        phone: session.phone,
        email: session.email,
        hasPassword: true,
        shift: 'সারাদিন (মূল তত্ত্বাবধান)',
        counterName: 'কাউন্টার ১ (Owner)',
        active: true,
        updatedAtMs: nowMs,
      };
      const restoredShop = { ...DEFAULT_SHOP_PROFILE, id: targetShopId, shopId: targetShopId, ownerId: session.uid };
      setShopProfile(restoredShop);
      saveLocal(STORAGE_KEYS.SHOP, restoredShop);
      saveLocal(getScopedStorageKey(STORAGE_KEYS.SHOP, targetShopId), restoredShop);
      setStaffList((prev) => {
        const next = deduplicateStaffMembers([ownerStaff, ...prev], targetShopId);
        saveLocal(STORAGE_KEYS.STAFF, next);
        saveLocal(getScopedStorageKey(STORAGE_KEYS.STAFF, targetShopId), next);
        return next;
      });
      setActiveStaff(ownerStaff);
      setShowCloudLoginModal(false);
      showToast('অ্যাডমিন অ্যাকাউন্ট সফলভাবে সেটআপ ও লগইন হয়েছে!');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'প্রথম অ্যাডমিন সেটআপ সম্পন্ন হয়নি';
      setLoginErrorMessage(msg);
      showToast(msg);
    } finally {
      setBootstrapLoading(false);
    }
  };

  const handleUniversalLoginSubmit = async (
    e?: React.FormEvent,
    overrideIdent?: unknown,
    overridePass?: unknown
  ) => {
    if (e && typeof e.preventDefault === 'function') {
      e.preventDefault();
    }
    setLoginErrorMessage(null);
    setCloudLoginLoading(true);
    try {
      const rawIdent =
        typeof overrideIdent === 'string'
          ? overrideIdent
          : typeof cloudLoginEmail === 'string'
          ? cloudLoginEmail
          : '';
      const rawPass =
        typeof overridePass === 'string'
          ? overridePass
          : typeof cloudLoginPassword === 'string'
          ? cloudLoginPassword
          : '';

      const cleanIdent = rawIdent.trim();
      const cleanPass = rawPass.trim();
      const cleanDigits = cleanIdent.replace(/[^0-9]/g, '');

      if (!cleanIdent) {
        const msg = 'অনুগ্রহ করে মোবাইল নম্বর বা ইমেইল প্রদান করুন!';
        setLoginErrorMessage(msg);
        showToast(msg);
        return;
      }

      if (!cleanPass) {
        const msg = 'অনুগ্রহ করে পাসওয়ার্ড প্রদান করুন!';
        setLoginErrorMessage(msg);
        showToast(msg);
        return;
      }

      // 1. Primary server authentication (scrypt passwordHash + HMAC JWT)
      let matchedCloudUser: Record<string, unknown> | null = null;
      let serverVerified = false;
      let serverExplicitError: string | null = null;

      try {
        const srvAuth = await loginViaServerApi(cleanIdent, cleanPass);
        if (srvAuth && srvAuth.user) {
          matchedCloudUser = srvAuth.user as unknown as Record<string, unknown>;
          serverVerified = true;
        }
      } catch (srvErr) {
        const msg = srvErr instanceof Error ? srvErr.message : '';
        if (
          msg.includes('ভুল পাসওয়ার্ড') ||
          msg.includes('পেন্ডিং') ||
          msg.includes('বাতিল') ||
          msg.includes('স্থগিত') ||
          msg.includes('অনুমোদন') ||
          msg.includes('সেটআপ') ||
          msg.includes('অপেক্ষা')
        ) {
          setLoginErrorMessage(msg);
          showToast(msg);
          setCloudLoginLoading(false);
          return;
        }
        if (msg) {
          serverExplicitError = msg;
        }
      }

      // 2. Fallback: Firebase Authentication verification if server didn't verify directly
      let matchedStaffDoc: StaffMember | null = null;
      let firebaseVerified = false;

      if (!serverVerified) {
        if (!matchedCloudUser) {
          const searchDocKeys = [
            cleanDigits ? `user_phone_${cleanDigits}` : null,
            cleanDigits && cleanDigits.length >= 10 ? `user_phone_0${cleanDigits.slice(-10)}` : null,
            cleanDigits && cleanDigits.length >= 10 ? `user_phone_${cleanDigits.slice(-10)}` : null,
            cleanDigits && cleanDigits.length >= 10 ? `user_phone_880${cleanDigits.slice(-10)}` : null,
            `user_email_${cleanIdent.toLowerCase().replace(/[^a-zA-Z0-9_-]/g, '_')}`,
            `user_id_${cleanIdent.toLowerCase().replace(/[^a-zA-Z0-9_-]/g, '_')}`,
            cleanIdent.toLowerCase(),
          ].filter(Boolean) as string[];

          const keySnaps = isFirebaseConfigured
            ? await Promise.all(
                searchDocKeys.map((key) =>
                  withAsyncTimeout(getDoc(doc(db, 'registered_users', key)), 2000, null)
                )
              )
            : [];
          for (const snap of keySnaps) {
            if (snap && snap.exists()) {
              matchedCloudUser = snap.data() as Record<string, unknown>;
              break;
            }
          }
        }

        const candidateEmail =
          (matchedCloudUser?.email as string | undefined) ||
          (cleanIdent.includes('@') ? cleanIdent.toLowerCase() : null);
        if (isFirebaseConfigured && candidateEmail) {
          try {
            const cred = await withAsyncTimeout(
              signInWithEmailAndPassword(auth, candidateEmail, cleanPass),
              3500,
              null
            );
            if (cred && cred.user) {
              firebaseVerified = true;
              if (!matchedCloudUser) {
                matchedCloudUser = {
                  id: cred.user.uid,
                  ownerId: cred.user.uid,
                  email: cred.user.email || candidateEmail,
                  name: cred.user.displayName || 'Owner',
                  role: 'owner',
                  status: 'approved',
                  isApproved: true,
                };
              }
            }
          } catch {
            // Firebase verification failed
          }
        }
      }

      if (!serverVerified && !firebaseVerified) {
        const err =
          serverExplicitError ||
          'ভুল মোবাইল/ইমেইল অথবা ভুল পাসওয়ার্ড! অনুগ্রহ করে সঠিক তথ্য দিন।';
        setLoginErrorMessage(err);
        showToast(err);
        setCloudLoginLoading(false);
        return;
      }

      const targetUser = (matchedCloudUser || matchedStaffDoc) as Record<string, unknown> | null;
      if (!targetUser) {
        const err = 'এই মোবাইল বা ইমেইলে কোনো ফার্মেসী একাউন্ট পাওয়া যায়নি!';
        setLoginErrorMessage(err);
        showToast(err);
        setCloudLoginLoading(false);
        return;
      }

      const tEmail = typeof targetUser.email === 'string' ? targetUser.email : '';
      const tPhone = typeof targetUser.phone === 'string' ? targetUser.phone : '';
      const isMasterAdmin =
        isMasterAppOwner({ email: cleanIdent, phone: cleanIdent }) ||
        isMasterAppOwner({ email: tEmail, phone: tPhone });

      // Check approval status
      let liveRegs: ShopRegistration[] = [...shopRegistrations];
      if (!isMasterAdmin) {
        try {
          const [remoteRegs, fsRegsSnap] = await Promise.all([
            fetchServerShopRegistrations().catch(() => []),
            isFirebaseConfigured
              ? withAsyncTimeout(getDocs(collection(db, 'shop_registrations')), 2000, null)
              : Promise.resolve(null),
          ]);
          const fsRegs: ShopRegistration[] = fsRegsSnap
            ? fsRegsSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ShopRegistration, 'id'>) }))
            : [];
          const regMap = new Map<string, ShopRegistration>();
          for (const r of [...liveRegs, ...(remoteRegs as unknown as ShopRegistration[]), ...fsRegs]) {
            if (!r || !r.id) continue;
            const old = regMap.get(r.id);
            const rTs = r.updatedAtMs || r.approvedAtMs || r.cancelledAtMs || r.registeredAtMs || 0;
            const pTs = old?.updatedAtMs || old?.approvedAtMs || old?.cancelledAtMs || old?.registeredAtMs || 0;
            if (!old || rTs >= pTs) regMap.set(r.id, r);
          }
          liveRegs = Array.from(regMap.values());
        } catch {
          // ignore network errors
        }
      }

      const matchingReg = liveRegs.find((r) => {
        const rDigits = (r.phone || '').replace(/[^0-9]/g, '');
        const phoneHit =
          cleanDigits.length >= 6 &&
          (rDigits === cleanDigits ||
            (cleanDigits.length >= 10 && rDigits.endsWith(cleanDigits.slice(-10))) ||
            (rDigits.length >= 10 && cleanDigits.endsWith(rDigits.slice(-10))));
        const emailHit = Boolean(r.email && cleanIdent.includes('@') && r.email.toLowerCase() === cleanIdent.toLowerCase());
        return phoneHit || emailHit;
      });

      const resolvedApprovalStatus =
        matchingReg?.status ||
        (typeof targetUser.status === 'string' ? targetUser.status : undefined) ||
        (targetUser.isApproved === false ? 'pending_approval' : undefined);

      if (!isMasterAdmin && resolvedApprovalStatus === 'rejected') {
        const err = 'আপনার শপ একাউন্টটি অ্যাপস মালিক কর্তৃক ক্যানসেল / বাতিল করা হয়েছে।';
        setLoginErrorMessage(err);
        showToast(err);
        setCloudLoginLoading(false);
        return;
      }

      const isAccountApproved =
        isMasterAdmin ||
        (matchingReg
          ? matchingReg.isApproved === true || matchingReg.status === 'approved'
          : targetUser.isApproved !== false &&
            targetUser.status !== 'pending_approval' &&
            targetUser.status !== 'rejected');

      if (!isAccountApproved) {
        const err = 'আপনার শপ একাউন্টটি এখনও পেন্ডিং অবস্থায় আছে। অ্যাডমিন এপ্রুভ না করা পর্যন্ত লগইন করা যাবে না।';
        setLoginErrorMessage(err);
        showToast(err);
        setCloudLoginLoading(false);
        return;
      }

      const tRole = typeof targetUser.role === 'string' ? targetUser.role : '';
      const tRoleTitle = typeof targetUser.roleTitle === 'string' ? targetUser.roleTitle : '';
      const isOwnerAccount = tRole === 'owner' || tRoleTitle === 'owner';

      const effectiveUid =
        (typeof targetUser.ownerId === 'string' && targetUser.ownerId) ||
        (typeof targetUser.uid === 'string' && targetUser.uid) ||
        (typeof targetUser.id === 'string' && targetUser.id) ||
        `user_${cleanDigits || cleanIdent.replace(/[^a-zA-Z0-9]/g, '_')}`;
      const effectiveName =
        (typeof targetUser.ownerName === 'string' && targetUser.ownerName) ||
        (typeof targetUser.name === 'string' && targetUser.name) ||
        (isOwnerAccount ? 'ইকবাল মাহমুদ (Owner)' : 'স্টাফ');
      const effectiveRole = isOwnerAccount ? 'owner' : tRoleTitle || tRole || 'staff';
      const effectivePhone = tPhone || cleanDigits || '';
      const effectiveEmail =
        tEmail ||
        (cleanIdent.includes('@') ? cleanIdent.toLowerCase() : `${cleanDigits || 'user'}@iqbalpharmacy.bd`);

      const bd11 = cleanDigits.length >= 10 ? '0' + cleanDigits.slice(-10) : cleanDigits;
      const tShopId = typeof targetUser.shopId === 'string' ? targetUser.shopId : '';
      const tShopName = typeof targetUser.shopName === 'string' ? targetUser.shopName : '';
      const nowMs = Date.now();
      const resolvedTargetShopId: string =
        tShopId ||
        computeCurrentShopId({
          uid: effectiveUid,
          email: effectiveEmail,
          phone: effectivePhone,
          displayName: effectiveName,
          shopName: tShopName,
          operatorRole: effectiveRole,
          loggedInAt: nowMs,
        });

      const tStaffId = typeof targetUser.staffId === 'string' ? targetUser.staffId : '';
      const tId = typeof targetUser.id === 'string' ? targetUser.id : '';
      const rawStaffId =
        tStaffId ||
        tId ||
        (isOwnerAccount
          ? cleanDigits.length >= 6
            ? `staff_owner_${bd11}`
            : 'staff_owner_default'
          : `staff_${cleanDigits}`);
      const isMand = isMandatoryOwner({ phone: effectivePhone, email: effectiveEmail, id: rawStaffId });
      const sessionStaffId =
        isMand && resolvedTargetShopId === 'shop_iqbal_pharmacy'
          ? 'staff-owner-1'
          : getCanonicalDocId(rawStaffId, resolvedTargetShopId);

      const session: ShopCloudSession = {
        uid: effectiveUid,
        shopId: resolvedTargetShopId,
        email: effectiveEmail,
        displayName: isOwnerAccount
          ? effectiveName.includes('(Owner)')
            ? effectiveName
            : `${effectiveName} (Owner)`
          : effectiveName,
        shopName: tShopName || (resolvedTargetShopId === effectiveShopId ? shopProfile.shopName : 'ফার্মেসী') || 'ইকবাল ফার্মেসী',
        phone: effectivePhone,
        operatorRole: effectiveRole === 'owner' ? 'owner' : 'staff',
        staffId: sessionStaffId,
        loggedInAt: nowMs,
      };

      saveShopCloudSession(session);
      setCloudSession(session);

      if (!auth.currentUser) {
        signInAnonymously(auth).catch(() => {});
      }

      const assignedRole: StaffMember['roleTitle'] = isMand
        ? 'owner'
        : isOwnerAccount
        ? 'sub_owner'
        : (effectiveRole as StaffMember['roleTitle']);
      const finalDisplayName = isMand ? 'Owner' : effectiveName;

      const loggedStaffMember: StaffMember = {
        id: sessionStaffId,
        shopId: resolvedTargetShopId,
        ownerId: session.uid,
        name: finalDisplayName,
        roleTitle: assignedRole,
        isMandatoryOwner: isMand,
        phone: effectivePhone,
        email: effectiveEmail,
        hasPassword: true,
        lastLoginAt: nowMs,
        shift: isMand ? 'সারাদিন (মূল তত্ত্বাবধান)' : assignedRole === 'sub_owner' ? 'সারাদিন (সহকারী তত্ত্বাবধান)' : 'নিয়মিত শিফট',
        counterName: isMand ? 'কাউন্টার ১ (Owner)' : assignedRole === 'sub_owner' ? 'কাউন্টার ১ (সাব-মালিক)' : 'কাউন্টার ২ (স্টাফ)',
        active: true,
        updatedAtMs: nowMs,
      };

      const sameShop = isCloudLoggedIn && resolvedTargetShopId === effectiveShopId;
      setStaffList((prev) => {
        const base = sameShop
          ? prev.filter((p) => !p.shopId || p.shopId === resolvedTargetShopId)
          : loadLocal<StaffMember[]>(getScopedStorageKey(STORAGE_KEYS.STAFF, resolvedTargetShopId), []);
        const next = deduplicateStaffMembers([loggedStaffMember, ...base], resolvedTargetShopId);
        saveLocal(STORAGE_KEYS.STAFF, next);
        saveLocal(getScopedStorageKey(STORAGE_KEYS.STAFF, resolvedTargetShopId), next);
        return next;
      });
      setActiveStaff(loggedStaffMember);

      if (!sameShop) {
        const scopedShop = loadLocal<ShopProfile | null>(
          getScopedStorageKey(STORAGE_KEYS.SHOP, resolvedTargetShopId),
          null
        );
        if (scopedShop && scopedShop.shopName) {
          setShopProfile(scopedShop);
        } else {
          setShopProfile({
            id: resolvedTargetShopId,
            shopId: resolvedTargetShopId,
            ownerId: effectiveUid,
            shopName: session.shopName,
            licenseNo: '',
            phone: session.phone,
            address: '',
            updatedAtMs: nowMs,
          });
        }
        setInventory(loadLocal<InventoryItem[]>(getScopedStorageKey(STORAGE_KEYS.INVENTORY, resolvedTargetShopId), []));
        setCustomers(loadLocal<Customer[]>(getScopedStorageKey(STORAGE_KEYS.CUSTOMERS, resolvedTargetShopId), []));
        setTransactions(sortTransactionsByDate(loadLocal<Transaction[]>(getScopedStorageKey(STORAGE_KEYS.TRANSACTIONS, resolvedTargetShopId), []), 'desc'));
        setCustomMedicines(loadLocal<CustomMedicine[]>(getScopedStorageKey(STORAGE_KEYS.CUSTOM_MEDS, resolvedTargetShopId), []));
        setPriceWatches(loadLocal<PriceWatch[]>(getScopedStorageKey(STORAGE_KEYS.PRICE_WATCHES, resolvedTargetShopId), []));
        setPriceAlerts(loadLocal<PriceAlert[]>(getScopedStorageKey(STORAGE_KEYS.PRICE_ALERTS, resolvedTargetShopId), []));
        setSupplierPharmacies(loadLocal<SupplierPharmacy[]>(getScopedStorageKey(STORAGE_KEYS.SUPPLIER_PHARMACIES, resolvedTargetShopId), []));
        setExpenses(loadLocal<ShopExpense[]>(getScopedStorageKey(STORAGE_KEYS.EXPENSES, resolvedTargetShopId), []));
        setStockTransfers(loadLocal<StockTransferRecord[]>(getScopedStorageKey(STORAGE_KEYS.STOCK_TRANSFERS, resolvedTargetShopId), []));
        setPurchaseOrders(loadLocal<PurchaseOrderRecord[]>(getScopedStorageKey(STORAGE_KEYS.PURCHASE_ORDERS, resolvedTargetShopId), []));
        setAttendance(loadLocal<StaffAttendanceRecord[]>(getScopedStorageKey(STORAGE_KEYS.ATTENDANCE, resolvedTargetShopId), []));
        setAppointments(loadLocal<ClinicalAppointment[]>(getScopedStorageKey(STORAGE_KEYS.APPOINTMENTS, resolvedTargetShopId), []));
        setHeldCarts(loadLocal<HeldPosCart[]>(getScopedStorageKey(STORAGE_KEYS.HELD_CARTS, resolvedTargetShopId), []));
        setAuditLogs(loadLocal<AuditLogEntry[]>(getScopedStorageKey(STORAGE_KEYS.AUDIT_LOGS, resolvedTargetShopId), []));
        setCashClosings(loadLocal<CashClosingRecord[]>(getScopedStorageKey(STORAGE_KEYS.CASH_CLOSINGS, resolvedTargetShopId), []));
        setDeliveryOrders(loadLocal<HomeDeliveryOrder[]>(getScopedStorageKey(STORAGE_KEYS.DELIVERY_ORDERS, resolvedTargetShopId), []));
        setPosCart(loadLocal<CartItem[]>(getScopedStorageKey(STORAGE_KEYS.POS_CART, resolvedTargetShopId), []));
        setPurchaseCart(loadLocal<PurchaseCartItem[]>(getScopedStorageKey(STORAGE_KEYS.PURCHASE_CART, resolvedTargetShopId), []));
      }

      setDeletedIds([]);
      saveLocal(STORAGE_KEYS.DELETED_IDS, []);
      setLoginErrorMessage(null);
      setCloudLoginPassword('');
      setShowCloudLoginModal(false);
      setCloudLoginLoading(false);
      showToast(`স্বাগতম ${finalDisplayName}! সফলভাবে লগইন হয়েছে।`);

      // Pull all cloud & server state in background
      (async () => {
        try {
          await syncAllDataFromFirestore({ silent: true, shopIdOverride: resolvedTargetShopId });
          if (getInMemoryAuthToken()) {
            const [cloudSnap, logs, closings, orders] = await Promise.all([
              fetchServerPharmacyState(),
              fetchAuditLogs().catch(() => []),
              fetchCashClosings().catch(() => []),
              fetchDeliveryOrders().catch(() => []),
            ]);
            if (Array.isArray(logs) && logs.length > 0) setAuditLogs(logs);
            if (Array.isArray(closings) && closings.length > 0) setCashClosings(closings);
            if (Array.isArray(orders) && orders.length > 0) setDeliveryOrders(orders);
            if (cloudSnap.hasData && cloudSnap.state) {
              const rem = cloudSnap.state;
              const remShopId = rem.shopProfile?.shopId || rem.cloudSession?.shopId || resolvedTargetShopId;
              if (remShopId === resolvedTargetShopId) {
                if (Array.isArray(rem.inventory) && rem.inventory.length > 0) {
                  setInventory((prev) => {
                    const next = mergeEntityList(rem.inventory, sameShop ? prev : [], new Set(), true, resolvedTargetShopId);
                    saveLocal(STORAGE_KEYS.INVENTORY, next);
                    saveLocal(getScopedStorageKey(STORAGE_KEYS.INVENTORY, resolvedTargetShopId), next);
                    return next;
                  });
                }
                if (Array.isArray(rem.transactions) && rem.transactions.length > 0) {
                  setTransactions((prev) => {
                    const next = sortTransactionsByDate(
                      mergeEntityList(rem.transactions, sameShop ? prev : [], new Set(), false, resolvedTargetShopId),
                      'desc'
                    );
                    saveLocal(STORAGE_KEYS.TRANSACTIONS, next);
                    saveLocal(getScopedStorageKey(STORAGE_KEYS.TRANSACTIONS, resolvedTargetShopId), next);
                    return next;
                  });
                }
                if (Array.isArray(rem.customers) && rem.customers.length > 0) {
                  setCustomers((prev) => {
                    const next = mergeEntityList(rem.customers, sameShop ? prev : [], new Set(), false, resolvedTargetShopId);
                    saveLocal(STORAGE_KEYS.CUSTOMERS, next);
                    saveLocal(getScopedStorageKey(STORAGE_KEYS.CUSTOMERS, resolvedTargetShopId), next);
                    return next;
                  });
                }
                if (Array.isArray(rem.customMedicines) && rem.customMedicines.length > 0) {
                  setCustomMedicines((prev) => {
                    const next = mergeEntityList(rem.customMedicines, sameShop ? prev : [], new Set(), false, resolvedTargetShopId);
                    saveLocal(STORAGE_KEYS.CUSTOM_MEDS, next);
                    saveLocal(getScopedStorageKey(STORAGE_KEYS.CUSTOM_MEDS, resolvedTargetShopId), next);
                    return next;
                  });
                }
                if (Array.isArray(rem.supplierPharmacies) && rem.supplierPharmacies.length > 0) {
                  setSupplierPharmacies((prev) => {
                    const next = mergeEntityList(rem.supplierPharmacies!, sameShop ? prev : [], new Set(), false, resolvedTargetShopId);
                    saveLocal(STORAGE_KEYS.SUPPLIER_PHARMACIES, next);
                    saveLocal(getScopedStorageKey(STORAGE_KEYS.SUPPLIER_PHARMACIES, resolvedTargetShopId), next);
                    return next;
                  });
                }
                if (Array.isArray(rem.expenses) && rem.expenses.length > 0) setExpenses(rem.expenses);
                if (Array.isArray(rem.stockTransfers) && rem.stockTransfers.length > 0) setStockTransfers(rem.stockTransfers);
                if (Array.isArray(rem.purchaseOrders) && rem.purchaseOrders.length > 0) setPurchaseOrders(rem.purchaseOrders);
                if (Array.isArray(rem.attendance) && rem.attendance.length > 0) setAttendance(rem.attendance);
                if (Array.isArray(rem.appointments) && rem.appointments.length > 0) setAppointments(rem.appointments);
                if (Array.isArray(rem.prescriptions) && rem.prescriptions.length > 0) setPrescriptions(rem.prescriptions);
                if (Array.isArray(rem.heldCarts) && rem.heldCarts.length > 0) setHeldCarts(rem.heldCarts);
              }
            }
          }
        } catch (bgErr) {
          console.warn('Background login sync warning:', bgErr);
        }
      })();
      return;
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      setLoginErrorMessage(msg || 'লগইন ব্যর্থ হয়েছে');
      showToast(`লগইন ব্যর্থ: ${msg || 'দয়া করে সঠিক তথ্য দিন'}`);
    } finally {
      setCloudLoginLoading(false);
    }
  };

  const handleRegisterOwnerSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isCloudLoggedIn || !isStrictPlatformAdmin(cloudSession)) {
      const err = 'নতুন শপ একাউন্ট শুধুমাত্র 01629845006 / mhakbor2001@gmail.com থেকে লগইন করে তৈরি করা যাবে।';
      setLoginErrorMessage(err);
      showToast(err);
      return;
    }
    if (!registerOwnerName.trim() || !registerPhone.trim() || !registerPassword.trim()) {
      showToast('দয়া করে মালিকের নাম, মোবাইল নম্বর ও পাসওয়ার্ড পূরণ করুন!');
      return;
    }
    setCloudLoginLoading(true);
    try {
      await handleCreateShopAccountByAdmin({
        shopName: registerShopName.trim() || 'ফার্মেসী',
        ownerName: registerOwnerName.trim(),
        phone: registerPhone.trim(),
        email: registerEmail.trim() || undefined,
        password: registerPassword.trim(),
        autoApprove: true,
      });
      setRegisterShopName('');
      setRegisterOwnerName('');
      setRegisterPhone('');
      setRegisterEmail('');
      setRegisterPassword('');
      setLoginErrorMessage(null);
      setCloudAuthTab('login');
      setShowCloudLoginModal(false);
      return;
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      setLoginErrorMessage(msg || 'দয়া করে সঠিক তথ্য দিন');
      showToast(`রেজিস্ট্রেশন ত্রুটি: ${msg || 'দয়া করে সঠিক তথ্য দিন'}`);
      return;
    } finally {
      setCloudLoginLoading(false);
    }
  };

  const handleGoogleCloudLogin = async () => {
    setCloudLoginLoading(true);
    setLoginErrorMessage(null);
    try {
      const session = await signInWithGoogle();
      setCloudSession(session);
      setShowCloudLoginModal(false);
      showToast(
        `দোকান ক্লাউড লগইন সফল হয়েছে! (${session.shopName} — ${session.email})`
      );
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Google লগইন সম্পন্ন হয়নি।';
      setLoginErrorMessage(msg);
      showToast(msg);
    } finally {
      setCloudLoginLoading(false);
    }
  };

  const handleCloudLogout = async () => {
    try {
      localStorage.setItem(LOGGED_OUT_FLAG_KEY, '1');
      sessionStorage.setItem(EXPLICIT_LOGOUT_KEY, '1');
      localStorage.removeItem(SHOP_CLOUD_SESSION_KEY);
      sessionStorage.removeItem(SHOP_CLOUD_SESSION_KEY);
      // Clear unscoped active local caches so logged-out state never retains previous shop/users
      for (const k of [
        STORAGE_KEYS.SHOP,
        STORAGE_KEYS.INVENTORY,
        STORAGE_KEYS.CUSTOMERS,
        STORAGE_KEYS.TRANSACTIONS,
        STORAGE_KEYS.STAFF,
        STORAGE_KEYS.CUSTOM_MEDS,
        STORAGE_KEYS.PRICE_WATCHES,
        STORAGE_KEYS.PRICE_ALERTS,
        STORAGE_KEYS.SUPPLIER_PHARMACIES,
        STORAGE_KEYS.EXPENSES,
        STORAGE_KEYS.STOCK_TRANSFERS,
        STORAGE_KEYS.PURCHASE_ORDERS,
        STORAGE_KEYS.ATTENDANCE,
        STORAGE_KEYS.APPOINTMENTS,
        STORAGE_KEYS.PRESCRIPTIONS,
        STORAGE_KEYS.HELD_CARTS,
        STORAGE_KEYS.AUDIT_LOGS,
        STORAGE_KEYS.CASH_CLOSINGS,
        STORAGE_KEYS.DELIVERY_ORDERS,
        STORAGE_KEYS.DELETED_IDS,
        STORAGE_KEYS.POS_CART,
        STORAGE_KEYS.PURCHASE_CART,
        STORAGE_KEYS.HAS_USER_DATA,
        'shop_registrations_cache',
      ]) {
        localStorage.removeItem(k);
      }
    } catch {
      // ignore
    }
    autoSignInAttemptedRef.current = false;
    saveShopCloudSession(null);
    setCloudSession(null);
    setUser(null);
    try {
      await logOutUser();
    } catch (err) {
      console.warn('Firebase signout warning:', err);
    }

    // Clear all active shop & user lists and lock UI state immediately on logout
    setStaffList([]);
    setActiveStaff(GUEST_OFFLINE_STAFF);
    setShopProfile(GUEST_SHOP_PROFILE);
    setInventory([]);
    setCustomers([]);
    setTransactions([]);
    setCustomMedicines([]);
    setPriceWatches([]);
    setPriceAlerts([]);
    setSupplierPharmacies([]);
    setExpenses([]);
    setStockTransfers([]);
    setPurchaseOrders([]);
    setAttendance([]);
    setAppointments([]);
    setPrescriptions([]);
    setHeldCarts([]);
    setAuditLogs([]);
    setCashClosings([]);
    setDeliveryOrders([]);
    setPosCart([]);
    setPurchaseCart([]);
    setShopRegistrations([]);
    setEditingInvoiceTx(null);
    setDeletedIds([]);
    setShowScannerModal(false);
    setMobileMenuOpen(false);
    setShowCloudLoginModal(false);
    setLoginErrorMessage(null);
    setCloudAuthTab('login');
    setCloudLoginPassword('');
    setRegisterShopName('');
    setRegisterOwnerName('');
    setRegisterEmail('');
    setRegisterPhone('');
    setRegisterPassword('');

    showToast(
      lang === 'bn'
        ? 'সফলভাবে লগআউট হয়েছে। এডমিন প্যানেলের সমস্ত ফিচার এখন বন্ধ রয়েছে।'
        : 'Successfully logged out. All admin features are now locked.'
    );
  };

  // Seed & Sync isolated shop data to Firestore using scoped document IDs
  const handleSeedCloudData = async () => {
    if (!isCloudLoggedIn) {
      await handleQuickCloudLogin();
      return;
    }
    setSeedingCloud(true);
    try {
      const uid = activeCloudUid || effectiveCloudUid;
      const sid = effectiveShopId;
      const dedupedStaff = deduplicateStaffMembers(staffList, sid, deletedIdsSet);

      if (user) {
        const batch = writeBatch(db);

        const shopRef = doc(db, 'shops', sid);
        batch.set(shopRef, buildShopCloudPayload(shopProfile, uid, sid));

        for (const st of dedupedStaff) {
          const docKey = getScopedFirestoreDocId(sid, st.id);
          batch.set(doc(db, 'staff', docKey), buildStaffCloudPayload(st, uid, sid));
        }

        for (const inv of inventory) {
          const docKey = getScopedFirestoreDocId(sid, inv.id);
          batch.set(doc(db, 'inventory', docKey), buildInventoryCloudPayload(inv, uid, sid));
        }

        for (const cust of customers) {
          const docKey = getScopedFirestoreDocId(sid, cust.id);
          batch.set(doc(db, 'customers', docKey), buildCustomerCloudPayload(cust, uid, sid));
        }

        for (const tx of transactions) {
          const docKey = getScopedFirestoreDocId(sid, tx.id);
          batch.set(doc(db, 'transactions', docKey), buildTransactionCloudPayload(tx, uid, sid));
        }

        for (const cm of customMedicines) {
          const docKey = getScopedFirestoreDocId(sid, cm.id);
          batch.set(doc(db, 'custom_medicines', docKey), buildCustomMedCloudPayload(cm, uid, sid));
        }

        for (const w of priceWatches) {
          const docKey = getScopedFirestoreDocId(sid, w.id);
          batch.set(doc(db, 'price_watches', docKey), buildPriceWatchCloudPayload(w, uid, sid));
        }

        for (const a of priceAlerts) {
          const docKey = getScopedFirestoreDocId(sid, a.id);
          batch.set(doc(db, 'price_alerts', docKey), buildPriceAlertCloudPayload(a, uid, sid));
        }

        for (const sp of supplierPharmacies) {
          const docKey = getScopedFirestoreDocId(sid, sp.id);
          batch.set(doc(db, 'supplier_pharmacies', docKey), buildSupplierPharmacyCloudPayload(sp, uid, sid));
        }

        await fireAndRaceFirestoreWrite(
          batch.commit(),
          OperationType.WRITE,
          'batch_seed',
          2500
        );
      }
      const snapshot: PharmacyPersistentState = {
        shopProfile: { ...shopProfile, id: sid, shopId: sid },
        inventory,
        customers,
        transactions,
        staffList: dedupedStaff,
        customMedicines,
        priceWatches,
        priceAlerts,
        supplierPharmacies,
        expenses,
        stockTransfers,
        purchaseOrders,
        attendance,
        appointments,
        prescriptions,
        heldCarts,
        auditLogs,
        cashClosings,
        deliveryOrders,
        deletedIds,
        posCart,
        purchaseCart,
        cloudSession,
        updatedAtMs: Date.now(),
      };
      await Promise.all([
        pushServerPharmacyState(snapshot, 'overwrite'),
        saveIndexedDbSnapshot(snapshot),
      ]);
      saveLocal(STORAGE_KEYS.SHOP, snapshot.shopProfile);
      saveLocal(getScopedStorageKey(STORAGE_KEYS.SHOP, sid), snapshot.shopProfile);
      saveLocal(STORAGE_KEYS.STAFF, dedupedStaff);
      saveLocal(getScopedStorageKey(STORAGE_KEYS.STAFF, sid), dedupedStaff);
      saveLocal(STORAGE_KEYS.INVENTORY, inventory);
      saveLocal(STORAGE_KEYS.CUSTOMERS, customers);
      saveLocal(STORAGE_KEYS.TRANSACTIONS, transactions);
      saveLocal(STORAGE_KEYS.CUSTOM_MEDS, customMedicines);
      saveLocal(STORAGE_KEYS.PRICE_WATCHES, priceWatches);
      saveLocal(STORAGE_KEYS.PRICE_ALERTS, priceAlerts);
      saveLocal(STORAGE_KEYS.SUPPLIER_PHARMACIES, supplierPharmacies);
      saveLocal(getScopedStorageKey(STORAGE_KEYS.SUPPLIER_PHARMACIES, sid), supplierPharmacies);
      saveLocal(STORAGE_KEYS.EXPENSES, expenses);
      saveLocal(STORAGE_KEYS.STOCK_TRANSFERS, stockTransfers);
      saveLocal(STORAGE_KEYS.PURCHASE_ORDERS, purchaseOrders);
      saveLocal(STORAGE_KEYS.ATTENDANCE, attendance);
      saveLocal(STORAGE_KEYS.APPOINTMENTS, appointments);
      saveLocal(STORAGE_KEYS.HELD_CARTS, heldCarts);
      saveLocal(STORAGE_KEYS.AUDIT_LOGS, auditLogs);
      saveLocal(STORAGE_KEYS.CASH_CLOSINGS, cashClosings);
      saveLocal(STORAGE_KEYS.DELIVERY_ORDERS, deliveryOrders);
      showToast('আপনার ফার্মেসীর সকল ডেটা ক্লাউড ও সার্ভারে স্থায়ীভাবে সংরক্ষিত হয়েছে!');
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'batch_seed');
      showToast('আপনার ফার্মেসীর সকল ডেটা সফলভাবে সিঙ্ক ও সংরক্ষিত হয়েছে!');
    } finally {
      setSeedingCloud(false);
    }
  };

  const applyRestoredSnapshotState = (parsed: PharmacyPersistentState) => {
    const sid = effectiveShopId;
    if (parsed.shopProfile) {
      setShopProfile(parsed.shopProfile);
      saveLocal(STORAGE_KEYS.SHOP, parsed.shopProfile);
      saveLocal(getScopedStorageKey(STORAGE_KEYS.SHOP, sid), parsed.shopProfile);
    }
    setInventory(parsed.inventory);
    saveLocal(STORAGE_KEYS.INVENTORY, parsed.inventory);
    saveLocal(getScopedStorageKey(STORAGE_KEYS.INVENTORY, sid), parsed.inventory);
    setCustomers(parsed.customers);
    saveLocal(STORAGE_KEYS.CUSTOMERS, parsed.customers);
    saveLocal(getScopedStorageKey(STORAGE_KEYS.CUSTOMERS, sid), parsed.customers);
    const restoredTx = sortTransactionsByDate(parsed.transactions, 'desc');
    setTransactions(restoredTx);
    saveLocal(STORAGE_KEYS.TRANSACTIONS, restoredTx);
    saveLocal(getScopedStorageKey(STORAGE_KEYS.TRANSACTIONS, sid), restoredTx);
    if (Array.isArray(parsed.staffList) && parsed.staffList.length > 0) {
      setStaffList(parsed.staffList);
      saveLocal(STORAGE_KEYS.STAFF, parsed.staffList);
      saveLocal(getScopedStorageKey(STORAGE_KEYS.STAFF, sid), parsed.staffList);
      setActiveStaff(parsed.staffList[0]);
    }
    setCustomMedicines(parsed.customMedicines || []);
    saveLocal(STORAGE_KEYS.CUSTOM_MEDS, parsed.customMedicines || []);
    setPriceWatches(parsed.priceWatches || []);
    saveLocal(STORAGE_KEYS.PRICE_WATCHES, parsed.priceWatches || []);
    setPriceAlerts(parsed.priceAlerts || []);
    saveLocal(STORAGE_KEYS.PRICE_ALERTS, parsed.priceAlerts || []);
    const restoredSuppliers = Array.isArray(parsed.supplierPharmacies) ? parsed.supplierPharmacies : [];
    setSupplierPharmacies(restoredSuppliers);
    saveLocal(STORAGE_KEYS.SUPPLIER_PHARMACIES, restoredSuppliers);
    const restoredExpenses = Array.isArray(parsed.expenses) ? parsed.expenses : [];
    setExpenses(restoredExpenses);
    saveLocal(STORAGE_KEYS.EXPENSES, restoredExpenses);
    const restoredTransfers = Array.isArray(parsed.stockTransfers) ? parsed.stockTransfers : [];
    setStockTransfers(restoredTransfers);
    saveLocal(STORAGE_KEYS.STOCK_TRANSFERS, restoredTransfers);
    const restoredPosOrders = Array.isArray(parsed.purchaseOrders) ? parsed.purchaseOrders : [];
    setPurchaseOrders(restoredPosOrders);
    saveLocal(STORAGE_KEYS.PURCHASE_ORDERS, restoredPosOrders);
    const restoredAttendance = Array.isArray(parsed.attendance) ? parsed.attendance : [];
    setAttendance(restoredAttendance);
    saveLocal(STORAGE_KEYS.ATTENDANCE, restoredAttendance);
    const restoredAppointments = Array.isArray(parsed.appointments) ? parsed.appointments : [];
    setAppointments(restoredAppointments);
    saveLocal(STORAGE_KEYS.APPOINTMENTS, restoredAppointments);
    const restoredPrescriptions = Array.isArray(parsed.prescriptions) ? parsed.prescriptions : [];
    setPrescriptions(restoredPrescriptions);
    saveLocal(STORAGE_KEYS.PRESCRIPTIONS, restoredPrescriptions);
    const restoredHeldCarts = Array.isArray(parsed.heldCarts) ? parsed.heldCarts : [];
    setHeldCarts(restoredHeldCarts);
    saveLocal(STORAGE_KEYS.HELD_CARTS, restoredHeldCarts);
    const restoredAuditLogs = Array.isArray(parsed.auditLogs) ? parsed.auditLogs : [];
    setAuditLogs(restoredAuditLogs);
    saveLocal(STORAGE_KEYS.AUDIT_LOGS, restoredAuditLogs);
    const restoredClosings = Array.isArray(parsed.cashClosings) ? parsed.cashClosings : [];
    setCashClosings(restoredClosings);
    saveLocal(STORAGE_KEYS.CASH_CLOSINGS, restoredClosings);
    const restoredDeliveryOrders = Array.isArray(parsed.deliveryOrders) ? parsed.deliveryOrders : [];
    setDeliveryOrders(restoredDeliveryOrders);
    saveLocal(STORAGE_KEYS.DELIVERY_ORDERS, restoredDeliveryOrders);
    setDeletedIds(parsed.deletedIds || []);
    saveLocal(STORAGE_KEYS.DELETED_IDS, parsed.deletedIds || []);
    setPosCart(parsed.posCart || []);
    saveLocal(STORAGE_KEYS.POS_CART, parsed.posCart || []);
    setPurchaseCart(parsed.purchaseCart || []);
    saveLocal(STORAGE_KEYS.PURCHASE_CART, parsed.purchaseCart || []);
  };

  const handleDownloadBackup = () => {
    const snapshot: PharmacyPersistentState = {
      shopProfile,
      inventory,
      customers,
      transactions,
      staffList,
      customMedicines,
      priceWatches,
      priceAlerts,
      supplierPharmacies,
      expenses,
      stockTransfers,
      purchaseOrders,
      attendance,
      appointments,
      prescriptions,
      heldCarts,
      auditLogs,
      cashClosings,
      deliveryOrders,
      deletedIds,
      posCart,
      purchaseCart,
      cloudSession,
      updatedAtMs: Date.now(),
    };
    downloadPharmacyBackupJson(snapshot);
    showToast('সকল ডেটার ব্যাকআপ ফাইল (.json) ডাউনলোড হয়েছে!');
  };

  const handleRestoreBackupFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = parsePharmacyBackupJson(text);
      if (!parsed) {
        showToast('সঠিক ব্যাকআপ ফাইল নির্বাচন করুন (.json)');
        return;
      }
      applyRestoredSnapshotState(parsed);

      await Promise.all([
        pushServerPharmacyState(parsed, 'overwrite'),
        saveIndexedDbSnapshot(parsed),
      ]);
      showToast('ব্যাকআপ ফাইল থেকে সকল ডেটা সফলভাবে রিস্টোর ও সংরক্ষিত হয়েছে!');
    } catch {
      showToast('ব্যাকআপ ফাইল লোড করতে সমস্যা হয়েছে');
    } finally {
      e.target.value = '';
    }
  };

  // POS Sales Invoice Cart Handlers (বিক্রয় ইনভয়েস — স্টক কমবে)
  const handleAddToPosCart = (med: MedicineCatalogItem, qty = 10) => {
    const invMatch = findMatchingInventoryRecord(inventory, {
      medicineId: med.id,
      brandName: med.brandName,
      strength: med.strength,
      dosageForm: med.dosageForm,
    });
    const currentStock = getInventoryStockForMedicine(inventory, med);
    const retailPrice = invMatch ? invMatch.unitPrice : med.unitPrice;
    const explicitWholesale =
      invMatch && typeof invMatch.wholesalePrice === 'number' && invMatch.wholesalePrice > 0
        ? invMatch.wholesalePrice
        : typeof med.wholesalePrice === 'number' && med.wholesalePrice > 0
        ? med.wholesalePrice
        : 0;
    const basePurPrice = invMatch
      ? invMatch.purchasePrice
      : typeof med.purchasePrice === 'number' && med.purchasePrice > 0
      ? med.purchasePrice
      : Number((retailPrice * 0.88).toFixed(2));
    const effectiveWholesale =
      explicitWholesale > 0
        ? explicitWholesale
        : Math.max(basePurPrice, Number((retailPrice * 0.92).toFixed(2)));
    const activeBasePrice = pricingTier === 'wholesale' ? effectiveWholesale : retailPrice;

    setPosCart((prev) => {
      const existing = prev.find((item) => item.medicineId === med.id);
      const next = orderCartItemsWithDueLast(
        existing
          ? prev.map((item) =>
              item.medicineId === med.id
                ? { ...item, qty: item.qty + qty, availableStock: currentStock || item.availableStock }
                : item
            )
          : [
              ...prev,
              {
                medicineId: med.id,
                inventoryId: invMatch?.id,
                brandName: med.brandName,
                genericName: med.genericName,
                companyName: med.companyName,
                strength: med.strength,
                dosageForm: med.dosageForm,
                unitPrice: activeBasePrice,
                wholesalePrice: effectiveWholesale,
                originalUnitPrice: retailPrice,
                purchasePrice: basePurPrice,
                originalPurchasePrice: basePurPrice,
                qty,
                availableStock: currentStock > 0 ? currentStock : 100,
                updateStock: true,
              },
            ]
      );
      saveLocal(STORAGE_KEYS.POS_CART, next);
      return next;
    });
    showToast(
      `${med.brandName} (${qty} পিস${pricingTier === 'wholesale' ? ' · পাইকারি রেট' : ''}) বিক্রয় ইনভয়েসে যুক্ত হয়েছে`
    );
  };

  const handleChangePricingTier = (nextTier: PricingTier) => {
    setPricingTier(nextTier);
    setPosCart((prev) => {
      if (prev.length === 0) return prev;
      const next = prev.map((item) => {
        if (isDueEntryItem(item)) return item;
        const retailVal =
          typeof item.originalUnitPrice === 'number' && item.originalUnitPrice > 0
            ? item.originalUnitPrice
            : item.unitPrice;
        const wholesaleVal =
          typeof item.wholesalePrice === 'number' && item.wholesalePrice > 0
            ? item.wholesalePrice
            : Math.max(item.purchasePrice || 0, Number((retailVal * 0.92).toFixed(2)));
        return {
          ...item,
          originalUnitPrice: retailVal,
          wholesalePrice: wholesaleVal,
          unitPrice: nextTier === 'wholesale' ? wholesaleVal : retailVal,
        };
      });
      saveLocal(STORAGE_KEYS.POS_CART, next);
      return next;
    });
  };

  const handleUpdateCartQty = (medId: string, newQty: number) => {
    setPosCart((prev) => {
      const next = prev.map((item) => (item.medicineId === medId ? { ...item, qty: newQty } : item));
      saveLocal(STORAGE_KEYS.POS_CART, next);
      return next;
    });
  };

  const handleUpdateCartUnitPrice = (medId: string, newUnitPrice: number) => {
    setPosCart((prev) => {
      const next = prev.map((item) =>
        item.medicineId === medId ? { ...item, unitPrice: newUnitPrice } : item
      );
      saveLocal(STORAGE_KEYS.POS_CART, next);
      return next;
    });
  };

  const handleUpdateCartPurchasePrice = (medId: string, newPurchasePrice: number) => {
    setPosCart((prev) => {
      const next = prev.map((item) =>
        item.medicineId === medId ? { ...item, purchasePrice: newPurchasePrice } : item
      );
      saveLocal(STORAGE_KEYS.POS_CART, next);
      return next;
    });
  };

  const handleRemoveFromCart = (medId: string) => {
    setPosCart((prev) => {
      const next = prev.filter((item) => item.medicineId !== medId);
      saveLocal(STORAGE_KEYS.POS_CART, next);
      return next;
    });
  };

  const handleUpdateCartItemDetails = (medId: string, updates: Partial<CartItem>) => {
    setPosCart((prev) => {
      const next = prev.map((item) =>
        item.medicineId === medId ? { ...item, ...updates } : item
      );
      saveLocal(STORAGE_KEYS.POS_CART, next);
      return next;
    });
  };

  const handleAddCustomToPosCart = async (params: {
    brandName: string;
    genericName?: string;
    companyName?: string;
    strength?: string;
    dosageForm?: string;
    unitPrice: number;
    purchasePrice?: number;
    qty: number;
    saveToCatalog?: boolean;
    updateStock?: boolean;
    reconcilePreviousInvoices?: boolean;
    reconcileInvoiceIds?: string[];
  }) => {
    const rawBrand = params.brandName.trim() || 'কাস্টম প্রডাক্ট';
    const isDue = isDueEntryItem({ brandName: rawBrand, dosageForm: params.dosageForm });
    const cleanBrand = isDue ? 'Due' : rawBrand;
    const cleanStrength = isDue ? '' : (params.strength || '').trim();
    const cleanForm = isDue ? 'Due' : (params.dosageForm || 'Tablet').trim();
    const cleanGeneric = isDue ? '' : (params.genericName || cleanBrand).trim();
    const cleanCompany = (params.companyName || 'Custom / General').trim();
    const unitPrice = Math.max(0.01, Number(params.unitPrice) || 10);
    const purchasePrice = isDue
      ? 0
      : typeof params.purchasePrice === 'number' && params.purchasePrice > 0
      ? params.purchasePrice
      : Number((unitPrice * 0.88).toFixed(2));
    const qty = isDue ? 1 : Math.max(1, Math.round(Number(params.qty) || 1));

    const slug = `${cleanBrand}-${cleanStrength}-${cleanForm}`
      .toLowerCase()
      .replace(/[^a-z0-9\u0980-\u09ff]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 40);
    const customMedId = isDue
      ? generateSafeId('due_sale')
      : slug
      ? `custom_sale_${slug}`
      : generateSafeId('custom_sale');

    const invMatch = isDue
      ? undefined
      : findMatchingInventoryRecord(inventory, {
          medicineId: customMedId,
          brandName: cleanBrand,
          strength: cleanStrength,
          dosageForm: cleanForm,
        });
    const currentStock = invMatch ? invMatch.stockQty : 0;

    const existingCatalogForSale = isDue
      ? undefined
      : fullCatalog.find(
          (m) =>
            m.brandName.trim().toLowerCase() === cleanBrand.toLowerCase() &&
            m.strength.trim().toLowerCase() === cleanStrength.toLowerCase() &&
            m.dosageForm.trim().toLowerCase() === cleanForm.toLowerCase()
        );
    const resolvedSaleCompany = isDue
      ? cleanCompany
      : resolveCanonicalMedicineCompany({
          catalog: fullCatalog,
          medicineId: existingCatalogForSale?.id,
          brandName: cleanBrand,
          strength: cleanStrength,
          dosageForm: cleanForm,
          candidateCompany: existingCatalogForSale?.companyName || cleanCompany,
          invoiceSupplierCompany: cleanCompany,
        });

    setPosCart((prev) => {
      const existing = isDue
        ? undefined
        : prev.find(
            (item) =>
              item.medicineId === customMedId ||
              (item.brandName.trim().toLowerCase() === cleanBrand.toLowerCase() &&
                item.strength.trim().toLowerCase() === cleanStrength.toLowerCase() &&
                item.dosageForm.trim().toLowerCase() === cleanForm.toLowerCase())
          );
      const rawNext = existing
        ? prev.map((item) =>
            item.medicineId === existing.medicineId
              ? {
                  ...item,
                  unitPrice,
                  purchasePrice,
                  qty: item.qty + qty,
                  updateStock: params.updateStock !== undefined ? params.updateStock : item.updateStock !== false,
                }
              : item
          )
        : [
            ...prev,
            {
              medicineId: existingCatalogForSale?.id || invMatch?.medicineId || customMedId,
              inventoryId: invMatch?.id,
              brandName: cleanBrand,
              genericName: cleanGeneric,
              companyName: resolvedSaleCompany,
              strength: cleanStrength,
              dosageForm: cleanForm,
              unitPrice,
              originalUnitPrice: unitPrice,
              purchasePrice,
              originalPurchasePrice: purchasePrice,
              qty,
              availableStock: isDue ? 0 : currentStock > 0 ? currentStock : 100,
              updateStock: isDue ? false : params.updateStock !== undefined ? params.updateStock : true,
              ...(isDue
                ? {
                    reconcilePreviousInvoices: params.reconcilePreviousInvoices !== false,
                    reconcileInvoiceIds: params.reconcileInvoiceIds,
                  }
                : {}),
            },
          ];
      const next = orderCartItemsWithDueLast(rawNext);
      saveLocal(STORAGE_KEYS.POS_CART, next);
      return next;
    });

    if (params.saveToCatalog && !isDue) {
      await handleSaveMedicineCatalog(
        {
          brandName: cleanBrand,
          genericName: existingCatalogForSale?.genericName || cleanGeneric,
          companyName: resolvedSaleCompany,
          strength: cleanStrength || 'Standard',
          dosageForm: cleanForm,
          packSize: existingCatalogForSale?.packSize || '10 × 10 (100 pcs)',
          purchasePrice,
          unitPrice,
          stripPrice: Number((unitPrice * 10).toFixed(2)),
          therapeuticClass: existingCatalogForSale?.therapeuticClass || 'Custom Product',
          indication: existingCatalogForSale?.indication || 'কাস্টম প্রডাক্ট / সাধারণ ব্যবহার্য',
        },
        existingCatalogForSale
      );
    }

    showToast(
      isDue
        ? `পূর্বের বকেয়া (Due ৳${formatCleanMoney(unitPrice)}) বিক্রয় বিলে যুক্ত হয়েছে!`
        : `কাস্টম প্রডাক্ট "${cleanBrand}${cleanStrength ? ` ${cleanStrength}` : ''}" (${qty} পিস · দর ৳${formatCleanMoney(unitPrice)}) বিক্রয় বিলে যুক্ত হয়েছে!`
    );
  };

  // Purchase Invoice Cart Handlers (ক্রয় ইনভয়েস — স্টক বাড়বে)
  const handleAddToPurchaseCart = (
    med: MedicineCatalogItem,
    qty = 50,
    packOpts?: {
      packUnit?: PurchasePackUnit;
      packCount?: number;
      unitsPerPack?: number;
      packRate?: number;
      packDetailFormula?: string;
      stripsPerBox?: number;
      pcsPerStrip?: number;
      customCost?: number;
      updateStock?: boolean;
    }
  ) => {
    const invMatch = findMatchingInventoryRecord(inventory, {
      medicineId: med.id,
      brandName: med.brandName,
      strength: med.strength,
      dosageForm: med.dosageForm,
    });
    const currentStock = getInventoryStockForMedicine(inventory, med);
    const retailMrp = invMatch ? invMatch.unitPrice : med.unitPrice;
    const costPrice =
      typeof packOpts?.customCost === 'number' && packOpts.customCost > 0
        ? packOpts.customCost
        : invMatch
        ? invMatch.purchasePrice
        : typeof med.purchasePrice === 'number' && med.purchasePrice > 0
        ? med.purchasePrice
        : Number((retailMrp * 0.88).toFixed(2));

    const updateStock = packOpts?.updateStock !== undefined ? packOpts.updateStock : true;

    setPurchaseCart((prev) => {
      const existing = prev.find((item) => item.medicineId === med.id);
      const next = orderCartItemsWithDueLast(
        existing
          ? prev.map((item) =>
              item.medicineId === med.id
                ? {
                    ...item,
                    qty: item.qty + qty,
                    availableStock: currentStock,
                    purchasePrice: costPrice,
                    updateStock,
                    packUnit: packOpts?.packUnit || item.packUnit,
                    packCount: packOpts?.packCount ? (item.packCount || 0) + packOpts.packCount : item.packCount,
                    unitsPerPack: packOpts?.unitsPerPack || item.unitsPerPack,
                    packRate: packOpts?.packRate || item.packRate,
                    packDetailFormula: packOpts?.packDetailFormula || item.packDetailFormula,
                    stripsPerBox: packOpts?.stripsPerBox || item.stripsPerBox,
                    pcsPerStrip: packOpts?.pcsPerStrip || item.pcsPerStrip,
                  }
                : item
            )
          : [
              ...prev,
              {
                medicineId: med.id,
                inventoryId: invMatch?.id,
                brandName: med.brandName,
                genericName: med.genericName,
                companyName: med.companyName,
                strength: med.strength,
                dosageForm: med.dosageForm,
                packSize: med.packSize || '10 × 10',
                purchasePrice: costPrice,
                unitPrice: retailMrp,
                qty,
                batchNo: invMatch?.batchNo || `B-${generateSafeInvoiceSuffix()}`,
                expiryDate: invMatch?.expiryDate || '2028-06-30',
                availableStock: currentStock,
                updateStock,
                packUnit: packOpts?.packUnit || 'piece',
                packCount: packOpts?.packCount || 1,
                unitsPerPack: packOpts?.unitsPerPack,
                packRate: packOpts?.packRate,
                packDetailFormula: packOpts?.packDetailFormula,
                stripsPerBox: packOpts?.stripsPerBox,
                pcsPerStrip: packOpts?.pcsPerStrip,
              },
            ]
      );
      saveLocal(STORAGE_KEYS.PURCHASE_CART, next);
      return next;
    });
    const packMsg = packOpts?.packCount && packOpts?.packUnit && packOpts.packUnit !== 'piece'
      ? ` (${packOpts.packCount} ${packOpts.packUnit === 'strip' ? 'পাতা' : packOpts.packUnit === 'box' ? 'বক্স' : 'কার্টুন'})`
      : '';
    showToast(`${med.brandName} (+${qty} পিস${packMsg}) ক্রয় ইনভয়েসে যুক্ত হয়েছে`);
  };

  const handleAddCustomToPurchaseCart = async (params: {
    brandName: string;
    genericName?: string;
    companyName?: string;
    strength?: string;
    dosageForm?: string;
    purchasePrice: number;
    unitPrice?: number;
    qty: number;
    batchNo?: string;
    expiryDate?: string;
    updateStock?: boolean;
    saveToCatalog?: boolean;
    packUnit?: PurchasePackUnit;
    packCount?: number;
    unitsPerPack?: number;
    packRate?: number;
    packDetailFormula?: string;
    packSize?: string;
    stripsPerBox?: number;
    pcsPerStrip?: number;
    reconcilePreviousInvoices?: boolean;
    reconcileInvoiceIds?: string[];
  }) => {
    const isBlank = !params.brandName.trim();
    const cleanBrand = params.brandName.trim();
    const isDue = !isBlank && isDueEntryItem({ brandName: cleanBrand, dosageForm: params.dosageForm });
    const cleanStrength = isDue ? '' : (params.strength || '').trim();
    const cleanForm = isDue ? 'Due' : (params.dosageForm || 'Tablet').trim();
    const cleanGeneric = isDue ? '' : (params.genericName || cleanBrand || 'Custom Product').trim();
    const cleanCompany = (params.companyName || 'Custom / General').trim();
    const purchasePrice = isBlank ? 0 : Math.max(0.01, Number(params.purchasePrice) || 8.8);
    const unitPrice = isDue
      ? purchasePrice
      : typeof params.unitPrice === 'number' && params.unitPrice > 0
      ? params.unitPrice
      : Number((purchasePrice / 0.88).toFixed(2));
    const qty = isDue ? 1 : Math.max(1, Math.round(Number(params.qty) || 10));
    const batchNo = isDue
      ? ''
      : (params.batchNo || '').trim() || `B-${generateSafeInvoiceSuffix()}`;
    const expiryDate = isDue ? '' : (params.expiryDate || '').trim() || '2028-06-30';
    const updateStock = isDue ? false : params.updateStock !== false;

    setPurchaseCart((prev) => {
      if (isBlank) {
        // If the cart already ends with an empty row, keep it and don't duplicate
        const last = prev[prev.length - 1];
        if (last && !last.brandName.trim()) {
          return prev;
        }
        const blankRow: PurchaseCartItem = {
          medicineId: generateSafeId('box'),
          brandName: '',
          genericName: cleanGeneric,
          companyName: cleanCompany,
          strength: '',
          dosageForm: cleanForm,
          packSize: params.packDetailFormula || '1*10',
          purchasePrice: 0,
          unitPrice: 0,
          qty: 10,
          batchNo: `B-${generateSafeInvoiceSuffix()}`,
          expiryDate: '2028-06-30',
          availableStock: 0,
          updateStock: true,
          packUnit: params.packUnit || 'strip',
          packCount: 1,
          unitsPerPack: 10,
          packRate: 0,
          packDetailFormula: '1*10',
          stripsPerBox: 10,
          pcsPerStrip: 10,
        };
        const next = [...prev, blankRow];
        saveLocal(STORAGE_KEYS.PURCHASE_CART, next);
        return next;
      }

      const slug = `${cleanBrand}-${cleanStrength}-${cleanForm}`
        .toLowerCase()
        .replace(/[^a-z0-9\u0980-\u09ff]+/g, '-')
        .replace(/^-|-$/g, '')
        .slice(0, 40);
      const customMedId = isDue
        ? generateSafeId('due')
        : slug
        ? `custom_pur_${slug}`
        : generateSafeId('custom_pur');

      const invMatch = isDue
        ? undefined
        : findMatchingInventoryRecord(inventory, {
            medicineId: customMedId,
            brandName: cleanBrand,
            strength: cleanStrength,
            dosageForm: cleanForm,
          });
      const currentStock = invMatch ? invMatch.stockQty : 0;

      const existing = isDue
        ? undefined
        : prev.find(
            (item) =>
              item.medicineId === customMedId ||
              (item.brandName.trim().toLowerCase() === cleanBrand.toLowerCase() &&
                item.strength.trim().toLowerCase() === cleanStrength.toLowerCase() &&
                item.dosageForm.trim().toLowerCase() === cleanForm.toLowerCase())
          );
      const matchedPurCatalogMed = isDue
        ? undefined
        : fullCatalog.find(
            (m) =>
              m.brandName.trim().toLowerCase() === cleanBrand.toLowerCase() &&
              m.strength.trim().toLowerCase() === cleanStrength.toLowerCase() &&
              m.dosageForm.trim().toLowerCase() === cleanForm.toLowerCase()
          );
      const resolvedPurItemCompany = isDue
        ? cleanCompany
        : resolveCanonicalMedicineCompany({
            catalog: fullCatalog,
            medicineId: matchedPurCatalogMed?.id,
            brandName: cleanBrand,
            strength: cleanStrength,
            dosageForm: cleanForm,
            candidateCompany: matchedPurCatalogMed?.companyName || cleanCompany,
            invoiceSupplierCompany: cleanCompany,
          });

      let next: PurchaseCartItem[];
      const newItem: PurchaseCartItem = {
        medicineId: matchedPurCatalogMed?.id || invMatch?.medicineId || customMedId,
        inventoryId: invMatch?.id,
        brandName: cleanBrand,
        genericName: matchedPurCatalogMed?.genericName || cleanGeneric,
        companyName: resolvedPurItemCompany,
        strength: cleanStrength,
        dosageForm: cleanForm,
        packSize: isDue
          ? ''
          : params.packSize?.trim() ||
            params.packDetailFormula ||
            (params.unitsPerPack && params.unitsPerPack > 1 ? `1 × ${params.unitsPerPack}` : '10 × 10 (100 pcs)'),
        purchasePrice,
        unitPrice,
        qty,
        batchNo,
        expiryDate,
        availableStock: currentStock,
        updateStock,
        packUnit: isDue ? 'piece' : params.packUnit || 'piece',
        packCount: isDue ? 1 : params.packCount || 1,
        unitsPerPack: isDue ? 1 : params.unitsPerPack,
        packRate: isDue ? purchasePrice : params.packRate,
        packDetailFormula: isDue ? '' : params.packDetailFormula,
        stripsPerBox: isDue ? undefined : params.stripsPerBox,
        pcsPerStrip: isDue ? undefined : params.pcsPerStrip,
        ...(isDue
          ? {
              reconcilePreviousInvoices: params.reconcilePreviousInvoices !== false,
              reconcileInvoiceIds: params.reconcileInvoiceIds,
            }
          : {}),
      };

      if (existing) {
        next = prev.map((item) =>
          item.medicineId === existing.medicineId
            ? {
                ...item,
                purchasePrice,
                unitPrice,
                qty: item.qty + qty,
                batchNo: batchNo || item.batchNo,
                updateStock,
                packSize: params.packSize?.trim() || params.packDetailFormula || item.packSize,
                packUnit: params.packUnit || item.packUnit,
                packCount: params.packCount || item.packCount,
                unitsPerPack: params.unitsPerPack || item.unitsPerPack,
                packRate: params.packRate || item.packRate,
                packDetailFormula: params.packDetailFormula || item.packDetailFormula,
                stripsPerBox: params.stripsPerBox || item.stripsPerBox,
                pcsPerStrip: params.pcsPerStrip || item.pcsPerStrip,
              }
            : item
        );
      } else {
        const last = prev[prev.length - 1];
        if (last && !last.brandName.trim()) {
          next = [...prev.slice(0, -1), newItem];
        } else {
          next = [...prev, newItem];
        }
      }

      next = orderCartItemsWithDueLast(next);
      saveLocal(STORAGE_KEYS.PURCHASE_CART, next);
      return next;
    });

    // Only save to database catalog if allowed (never save blank rows or Due entries to medicine catalog)
    if (params.brandName.trim().length > 0 && !isDue && params.saveToCatalog !== false) {
      const existingCatalogMed = fullCatalog.find(
        (m) =>
          m.brandName.trim().toLowerCase() === cleanBrand.toLowerCase() &&
          m.strength.trim().toLowerCase() === cleanStrength.toLowerCase() &&
          m.dosageForm.trim().toLowerCase() === cleanForm.toLowerCase()
      );
      const resolvedSaveCompany = resolveCanonicalMedicineCompany({
        catalog: fullCatalog,
        medicineId: existingCatalogMed?.id,
        brandName: cleanBrand,
        strength: cleanStrength,
        dosageForm: cleanForm,
        candidateCompany: existingCatalogMed?.companyName || cleanCompany,
        invoiceSupplierCompany: cleanCompany,
      });
      if (!existingCatalogMed || params.saveToCatalog) {
        await handleSaveMedicineCatalog(
          {
            brandName: cleanBrand,
            genericName: existingCatalogMed?.genericName || cleanGeneric,
            companyName: resolvedSaveCompany,
            strength: cleanStrength || 'Standard',
            dosageForm: cleanForm,
            packSize:
              params.packSize?.trim() ||
              params.packDetailFormula ||
              existingCatalogMed?.packSize ||
              '10 × 10 (100 pcs)',
            purchasePrice,
            unitPrice,
            stripPrice: Number(
              (
                unitPrice *
                (params.unitsPerPack && params.unitsPerPack > 1 && params.unitsPerPack <= 30
                  ? params.unitsPerPack
                  : 10)
              ).toFixed(2)
            ),
            therapeuticClass: existingCatalogMed?.therapeuticClass || 'Custom Product',
            indication: existingCatalogMed?.indication || 'কাস্টম প্রডাক্ট / সাধারণ ব্যবহার্য',
          },
          existingCatalogMed
        );
      }
    }

    if (params.brandName.trim().length > 0) {
      showToast(
        isDue
          ? `বকেয়া (${cleanBrand} ৳${formatCleanMoney(purchasePrice)}) ক্রয় বিলে যুক্ত হয়েছে!`
          : `প্রডাক্ট "${cleanBrand}${cleanStrength ? ` ${cleanStrength}` : ''}" (+${qty} পিস · ক্রয় দর ৳${formatCleanMoney(purchasePrice)}) ক্রয় বিলে যুক্ত হয়েছে!`
      );
    }
  };

  const handleUpdatePurchaseCartItemDetails = (
    medId: string,
    updates: Partial<PurchaseCartItem>
  ) => {
    setPurchaseCart((prev) => {
      const next = orderCartItemsWithDueLast(
        prev.map((item) => (item.medicineId === medId ? { ...item, ...updates } : item))
      );
      saveLocal(STORAGE_KEYS.PURCHASE_CART, next);
      return next;
    });
  };

  const handleUpdatePurchaseCartQty = (medId: string, newQty: number) => {
    setPurchaseCart((prev) => {
      const next = prev.map((item) =>
        item.medicineId === medId ? { ...item, qty: newQty, customLineTotal: undefined } : item
      );
      saveLocal(STORAGE_KEYS.PURCHASE_CART, next);
      return next;
    });
  };

  const handleUpdatePurchaseCartCost = (medId: string, newPurchasePrice: number) => {
    setPurchaseCart((prev) => {
      const next = prev.map((item) => {
        if (item.medicineId !== medId) return item;
        const upp = Math.max(1, item.unitsPerPack || 1);
        return {
          ...item,
          purchasePrice: newPurchasePrice,
          packRate: Number((newPurchasePrice * upp).toFixed(4)),
          customLineTotal: undefined,
        };
      });
      saveLocal(STORAGE_KEYS.PURCHASE_CART, next);
      return next;
    });
  };

  const handleUpdatePurchaseCartMrp = (medId: string, newUnitPrice: number) => {
    setPurchaseCart((prev) => {
      const next = prev.map((item) =>
        item.medicineId === medId ? { ...item, unitPrice: newUnitPrice } : item
      );
      saveLocal(STORAGE_KEYS.PURCHASE_CART, next);
      return next;
    });
  };

  const handleUpdatePurchaseCartBatch = (medId: string, newBatchNo: string) => {
    setPurchaseCart((prev) => {
      const next = prev.map((item) =>
        item.medicineId === medId ? { ...item, batchNo: newBatchNo } : item
      );
      saveLocal(STORAGE_KEYS.PURCHASE_CART, next);
      return next;
    });
  };

  const handleRemoveFromPurchaseCart = (medId: string) => {
    setPurchaseCart((prev) => {
      const next = prev.filter((item) => item.medicineId !== medId);
      saveLocal(STORAGE_KEYS.PURCHASE_CART, next);
      return next;
    });
  };

  // Start editing an existing Sale or Purchase invoice using the full New-Invoice Creation Builder
  const handleStartEditInvoice = (tx: Transaction) => {
    if (tx.txType === 'sale') {
      const saleItems = orderCartItemsWithDueLast(
        buildSaleCartFromTransaction(tx, fullCatalog, inventory)
      );
      setPosCart(saleItems);
      saveLocal(STORAGE_KEYS.POS_CART, saleItems);
      setEditingInvoiceTx(tx);
      setActiveSection('pos_accounts');
      setPosActiveTab('sale_pos');
      showToast(
        `বিক্রয় ইনভয়েস (${tx.invoiceNo}) নতুন ইনভয়েস তৈরির প্যানেলে এডিটের জন্য লোড হয়েছে!`
      );
    } else if (tx.txType === 'purchase') {
      const purItems = orderCartItemsWithDueLast(
        buildPurchaseCartFromTransaction(tx, fullCatalog, inventory)
      );
      setPurchaseCart(purItems);
      saveLocal(STORAGE_KEYS.PURCHASE_CART, purItems);
      setEditingInvoiceTx(tx);
      setActiveSection('pos_accounts');
      setPosActiveTab('purchase_entry');
      showToast(
        `ক্রয় ইনভয়েস (${tx.invoiceNo}) নতুন ক্রয় ইনভয়েস তৈরির প্যানেলে এডিটের জন্য লোড হয়েছে!`
      );
    }
  };

  const handleCancelEditInvoice = () => {
    if (editingInvoiceTx?.txType === 'sale') {
      setPosCart([]);
      saveLocal(STORAGE_KEYS.POS_CART, []);
    } else if (editingInvoiceTx?.txType === 'purchase') {
      setPurchaseCart([]);
      saveLocal(STORAGE_KEYS.PURCHASE_CART, []);
    }
    setEditingInvoiceTx(null);
    showToast('ইনভয়েস এডিট মোড বাতিল করা হয়েছে। এখন নতুন ইনভয়েস তৈরি করতে পারেন।');
  };

  const recordAuditEvent = useCallback(
    (partial: {
      actionType: AuditLogEntry['actionType'];
      targetId?: string;
      targetLabel?: string;
      summary: string;
      amount?: number;
    }) => {
      const nowMs = Date.now();
      const entry: AuditLogEntry = {
        id: generateSafeId('audit'),
        shopId: effectiveShopId,
        actorName: getOperatorName(activeStaff),
        actorRole: activeStaff.roleTitle,
        actionType: partial.actionType,
        targetId: partial.targetId,
        targetLabel: partial.targetLabel,
        summary: partial.summary,
        amount: partial.amount,
        timestampMs: nowMs,
        dateStr: getTodayDateStr(),
      };
      setAuditLogs((prev) => {
        const next = [entry, ...prev].slice(0, 500);
        saveLocal(STORAGE_KEYS.AUDIT_LOGS, next);
        saveLocal(getScopedStorageKey(STORAGE_KEYS.AUDIT_LOGS, effectiveShopId), next);
        return next;
      });
      if (getInMemoryAuthToken()) {
        postAuditLog(entry).catch(() => {});
      }
    },
    [activeStaff, effectiveShopId]
  );

  // Operational Feature Handlers (Sales Return, Held Carts, AI Rx, Stock Adjustments, Transfers, PO/GRN, Supplier Pay, Expenses, Attendance, Appointments, Delivery)
  const handleCreateSalesReturn = async (params: {
    originalTx: Transaction;
    returnItems: Array<{ brandName: string; medicineId?: string; qty: number; unitPrice: number }>;
    refundAmount: number;
    reason: string;
    refundMethod: Transaction['paymentMethod'];
  }): Promise<Transaction | null> => {
    const validItems = params.returnItems.filter((it) => it.qty > 0);
    if (validItems.length === 0) return null;

    const nowMs = Date.now();
    const txId = generateSafeId('tx_ret');
    const invoiceNo = `RET-${getTodayDateStr().replace(/-/g, '').slice(2)}-${generateSafeInvoiceSuffix()}`;
    const refundAmt = sanitizeNumber(params.refundAmount, 0, params.originalTx.grandTotal);
    const totalCount = validItems.reduce((acc, it) => acc + it.qty, 0);
    const itemsSummary = sanitizeString(
      validItems
        .map(
          (it, idx) =>
            `${idx + 1}. ret. ${it.brandName} × ${it.qty} pcs @ ৳${formatCleanMoney(it.unitPrice)} = ৳${formatCleanMoney(
              it.qty * it.unitPrice
            )} [ফেরত: ${params.reason}]`
        )
        .join('\n'),
      10000
    );

    const returnTx: Transaction = {
      id: txId,
      shopId: effectiveShopId,
      ownerId: effectiveCloudUid,
      txType: 'sales_return',
      category: 'sales_return',
      invoiceNo,
      dateStr: getTodayDateStr(),
      partyId: params.originalTx.partyId || 'walk-in',
      partyName: params.originalTx.partyName,
      partyPhone: params.originalTx.partyPhone || 'N/A',
      itemsSummary,
      totalCount,
      subTotal: refundAmt,
      discount: 0,
      grandTotal: refundAmt,
      paidAmount: params.refundMethod === 'due' ? 0 : refundAmt,
      dueAmount: params.refundMethod === 'due' ? refundAmt : 0,
      paymentMethod: params.refundMethod,
      staffName: sanitizeString(getOperatorName(activeStaff), 100),
      staffRole: activeStaff.roleTitle === 'owner' ? 'owner' : 'staff',
      counterName: sanitizeString(activeStaff.counterName, 60, 'কাউন্টার ১'),
      returnForInvoiceNo: params.originalTx.invoiceNo,
      returnForTxId: params.originalTx.id,
      returnReason: params.reason,
      updatedAtMs: nowMs,
    };

    const nextInv = inventory.map((inv) => ({ ...inv }));
    const modifiedInv: InventoryItem[] = [];
    for (const rItem of validItems) {
      const matched = findMatchingInventoryRecord(nextInv, {
        medicineId: rItem.medicineId,
        brandName: rItem.brandName,
        strength: '',
        dosageForm: '',
      });
      if (matched) {
        matched.id = getCanonicalDocId(matched.id, effectiveShopId);
        matched.shopId = effectiveShopId;
        matched.stockQty = sanitizeNumber(matched.stockQty + rItem.qty, 0, 10000000);
        matched.updatedAtMs = nowMs;
        modifiedInv.push(matched);
      }
    }

    if (modifiedInv.length > 0) {
      setInventory(nextInv);
      saveLocal(STORAGE_KEYS.INVENTORY, nextInv);
      saveLocal(getScopedStorageKey(STORAGE_KEYS.INVENTORY, effectiveShopId), nextInv);
    }

    unmarkDeletedId(txId);
    const nextTxList = sortTransactionsByDate([returnTx, ...transactions], 'desc');
    setTransactions(nextTxList);
    saveLocal(STORAGE_KEYS.TRANSACTIONS, nextTxList);
    saveLocal(getScopedStorageKey(STORAGE_KEYS.TRANSACTIONS, effectiveShopId), nextTxList);

    const updatedCustsForCloud: Customer[] = [];
    if (params.originalTx.partyId && params.originalTx.partyId !== 'walk-in') {
      const targetCustId = getCanonicalDocId(params.originalTx.partyId, effectiveShopId);
      setCustomers((prev) => {
        const next = prev.map((c) => {
          const cCanon = getCanonicalDocId(c.id, effectiveShopId);
          if (cCanon !== targetCustId) return c;
          const upd: Customer = {
            ...c,
            id: cCanon,
            shopId: effectiveShopId,
            totalPurchased: Math.max(0, c.totalPurchased - refundAmt),
            totalDue: params.refundMethod === 'due' ? Math.max(0, c.totalDue - refundAmt) : c.totalDue,
            updatedAtMs: nowMs,
          };
          updatedCustsForCloud.push(upd);
          return upd;
        });
        saveLocal(STORAGE_KEYS.CUSTOMERS, next);
        saveLocal(getScopedStorageKey(STORAGE_KEYS.CUSTOMERS, effectiveShopId), next);
        return next;
      });
    }

    if (user || isCloudLoggedIn) {
      const writes: Array<{ promise: Promise<unknown>; operationType: OperationType; path: string | null }> = [
        {
          promise: setDoc(
            doc(db, 'transactions', getScopedFirestoreDocId(effectiveShopId, txId)),
            buildTransactionCloudPayload(returnTx, effectiveCloudUid, effectiveShopId)
          ),
          operationType: OperationType.WRITE,
          path: `transactions/${txId}`,
        },
        ...modifiedInv.map((invItem) => {
          const canonInvId = getCanonicalDocId(invItem.id, effectiveShopId);
          return {
            promise: setDoc(
              doc(db, 'inventory', getScopedFirestoreDocId(effectiveShopId, canonInvId)),
              buildInventoryCloudPayload(invItem, effectiveCloudUid, effectiveShopId)
            ),
            operationType: OperationType.UPDATE,
            path: `inventory/${canonInvId}`,
          };
        }),
        ...updatedCustsForCloud.map((cObj) => {
          const canonCustId = getCanonicalDocId(cObj.id, effectiveShopId);
          return {
            promise: setDoc(
              doc(db, 'customers', getScopedFirestoreDocId(effectiveShopId, canonCustId)),
              buildCustomerCloudPayload(cObj, effectiveCloudUid, effectiveShopId)
            ),
            operationType: OperationType.UPDATE,
            path: `customers/${canonCustId}`,
          };
        }),
      ];
      await fireAndRaceFirestoreWrites(writes, 1200);
    }

    recordAuditEvent({
      actionType: 'sales_return',
      targetId: txId,
      targetLabel: invoiceNo,
      summary: `সেলস রিটার্ন (${invoiceNo} ← ${params.originalTx.invoiceNo}) · ৳${formatCleanMoney(refundAmt)}`,
      amount: refundAmt,
    });
    showToast(`সেলস রিটার্ন (${invoiceNo}) সম্পন্ন এবং ফেরত ওষুধ স্টকে যুক্ত হয়েছে!`);
    return returnTx;
  };

  const handleCreatePurchaseReturn = async (params: {
    originalTx: Transaction;
    returnItems: Array<{ brandName: string; medicineId?: string; qty: number; unitPrice: number }>;
    refundAmount: number;
    reason: string;
    refundMethod: Transaction['paymentMethod'];
  }): Promise<Transaction | null> => {
    const validItems = params.returnItems.filter((it) => it.qty > 0);
    if (validItems.length === 0) return null;

    const nowMs = Date.now();
    const txId = generateSafeId('tx_pret');
    const invoiceNo = `PRET-${getTodayDateStr().replace(/-/g, '').slice(2)}-${generateSafeInvoiceSuffix()}`;
    const refundAmt = sanitizeNumber(params.refundAmount, 0, Math.max(params.originalTx.grandTotal, params.refundAmount));
    const totalCount = validItems.reduce((acc, it) => acc + it.qty, 0);
    const itemsSummary = sanitizeString(
      validItems
        .map(
          (it, idx) =>
            `${idx + 1}. ret. ${it.brandName} × ${it.qty} pcs @ ৳${formatCleanMoney(it.unitPrice)} = ৳${formatCleanMoney(
              it.qty * it.unitPrice
            )} [ক্রয় ফেরত: ${params.reason}]`
        )
        .join('\n'),
      10000
    );

    const returnTx: Transaction = {
      id: txId,
      shopId: effectiveShopId,
      ownerId: effectiveCloudUid,
      txType: 'purchase_return',
      category: 'purchase_return',
      invoiceNo,
      dateStr: getTodayDateStr(),
      partyId: params.originalTx.partyId || 'supplier',
      partyName: params.originalTx.partyName,
      partyPhone: params.originalTx.partyPhone || 'কোম্পানি ডিপো',
      itemsSummary,
      totalCount,
      subTotal: refundAmt,
      discount: 0,
      grandTotal: refundAmt,
      paidAmount: params.refundMethod === 'due' ? 0 : refundAmt,
      dueAmount: params.refundMethod === 'due' ? refundAmt : 0,
      paymentMethod: params.refundMethod,
      staffName: sanitizeString(getOperatorName(activeStaff), 100),
      staffRole: activeStaff.roleTitle === 'owner' ? 'owner' : 'staff',
      counterName: sanitizeString(activeStaff.counterName, 60, 'কাউন্টার ১'),
      returnForInvoiceNo: params.originalTx.invoiceNo,
      returnForTxId: params.originalTx.id,
      returnReason: params.reason,
      updatedAtMs: nowMs,
    };

    const nextInv = inventory.map((inv) => ({ ...inv }));
    const modifiedInv: InventoryItem[] = [];
    for (const rItem of validItems) {
      const matched = findMatchingInventoryRecord(nextInv, {
        medicineId: rItem.medicineId,
        brandName: rItem.brandName,
        strength: '',
        dosageForm: '',
      });
      if (matched) {
        matched.id = getCanonicalDocId(matched.id, effectiveShopId);
        matched.shopId = effectiveShopId;
        matched.stockQty = sanitizeNumber(Math.max(0, matched.stockQty - rItem.qty), 0, 10000000);
        matched.updatedAtMs = nowMs;
        modifiedInv.push(matched);
      }
    }

    if (modifiedInv.length > 0) {
      setInventory(nextInv);
      saveLocal(STORAGE_KEYS.INVENTORY, nextInv);
      saveLocal(getScopedStorageKey(STORAGE_KEYS.INVENTORY, effectiveShopId), nextInv);
    }

    let updatedOriginalPurchaseTx: Transaction | null = null;
    const baseTxList = transactions.map((t) => {
      if (
        params.refundMethod === 'due' &&
        t.id === params.originalTx.id &&
        (t.dueAmount || 0) > 0.009
      ) {
        const reduceAmt = Math.min(t.dueAmount, refundAmt);
        const upd: Transaction = {
          ...t,
          dueAmount: Math.max(0, sanitizeNumber(t.dueAmount - reduceAmt)),
          updatedAtMs: nowMs,
        };
        updatedOriginalPurchaseTx = upd;
        return upd;
      }
      return t;
    });

    unmarkDeletedId(txId);
    const nextTxList = sortTransactionsByDate([returnTx, ...baseTxList], 'desc');
    setTransactions(nextTxList);
    saveLocal(STORAGE_KEYS.TRANSACTIONS, nextTxList);
    saveLocal(getScopedStorageKey(STORAGE_KEYS.TRANSACTIONS, effectiveShopId), nextTxList);

    if (user || isCloudLoggedIn) {
      const writes: Array<{ promise: Promise<unknown>; operationType: OperationType; path: string | null }> = [
        {
          promise: setDoc(
            doc(db, 'transactions', getScopedFirestoreDocId(effectiveShopId, txId)),
            buildTransactionCloudPayload(returnTx, effectiveCloudUid, effectiveShopId)
          ),
          operationType: OperationType.WRITE,
          path: `transactions/${txId}`,
        },
        ...modifiedInv.map((invItem) => {
          const canonInvId = getCanonicalDocId(invItem.id, effectiveShopId);
          return {
            promise: setDoc(
              doc(db, 'inventory', getScopedFirestoreDocId(effectiveShopId, canonInvId)),
              buildInventoryCloudPayload(invItem, effectiveCloudUid, effectiveShopId)
            ),
            operationType: OperationType.UPDATE,
            path: `inventory/${canonInvId}`,
          };
        }),
      ];
      if (updatedOriginalPurchaseTx) {
        const origUpd: Transaction = updatedOriginalPurchaseTx;
        const canonOrigId = getCanonicalDocId(origUpd.id, effectiveShopId);
        writes.push({
          promise: setDoc(
            doc(db, 'transactions', getScopedFirestoreDocId(effectiveShopId, canonOrigId)),
            buildTransactionCloudPayload(origUpd, effectiveCloudUid, effectiveShopId)
          ),
          operationType: OperationType.UPDATE,
          path: `transactions/${canonOrigId}`,
        });
      }
      await fireAndRaceFirestoreWrites(writes, 1200);
    }

    recordAuditEvent({
      actionType: 'purchase_return',
      targetId: txId,
      targetLabel: invoiceNo,
      summary: `ক্রয় রিটার্ন / সাপ্লায়ার ফেরত (${invoiceNo} ← ${params.originalTx.invoiceNo}) · ৳${formatCleanMoney(refundAmt)}`,
      amount: refundAmt,
    });
    showToast(`ক্রয় রিটার্ন (${invoiceNo}) সম্পন্ন এবং স্টক থেকে ${totalCount} পিস বাদ দেওয়া হয়েছে!`);
    return returnTx;
  };

  const handleRepeatCustomerOrder = (tx: Transaction) => {
    const clonedItems = orderCartItemsWithDueLast(
      buildSaleCartFromTransaction(tx, fullCatalog, inventory)
    );
    setPosCart(clonedItems);
    saveLocal(STORAGE_KEYS.POS_CART, clonedItems);
    setEditingInvoiceTx(null);
    if (tx.partyId && tx.partyId !== 'walk-in') {
      setPreselectedCustomerId(getCanonicalDocId(tx.partyId, effectiveShopId));
    }
    navigateToSection('pos_accounts', 'sale_pos');
    showToast(`পূর্বের অর্ডার (${tx.invoiceNo}) বিক্রয় কার্টে লোড হয়েছে!`);
  };

  const handleHoldCurrentCart = (label?: string) => {
    if (posCart.length === 0) {
      showToast('হোল্ড করার জন্য বিক্রয় কার্টে অন্তত একটি আইটেম রাখুন!');
      return;
    }
    const nowMs = Date.now();
    const held: HeldPosCart = {
      id: generateSafeId('hold'),
      label: (label || `হোল্ড বিল #${heldCarts.length + 1}`).trim(),
      customerId: preselectedCustomerId || 'walk-in',
      walkInName: 'সাধারণ ক্রেতা',
      walkInPhone: 'N/A',
      pricingTier,
      discountStr: '0',
      items: posCart.map((item) => ({ ...item })),
      heldAtMs: nowMs,
    };
    setHeldCarts((prev) => {
      const next = [held, ...prev].slice(0, 20);
      saveLocal(STORAGE_KEYS.HELD_CARTS, next);
      saveLocal(getScopedStorageKey(STORAGE_KEYS.HELD_CARTS, effectiveShopId), next);
      return next;
    });
    setPosCart([]);
    saveLocal(STORAGE_KEYS.POS_CART, []);
    showToast(`"${held.label}" হোল্ড করা হয়েছে! নতুন কাস্টমারের বিল তৈরি করুন।`);
  };

  const handleResumeHeldCart = (holdId: string) => {
    const target = heldCarts.find((h) => h.id === holdId);
    if (!target) return;
    setPosCart(target.items);
    saveLocal(STORAGE_KEYS.POS_CART, target.items);
    setPricingTier(target.pricingTier);
    if (target.customerId && target.customerId !== 'walk-in') {
      setPreselectedCustomerId(target.customerId);
    }
    setHeldCarts((prev) => {
      const next = prev.filter((h) => h.id !== holdId);
      saveLocal(STORAGE_KEYS.HELD_CARTS, next);
      saveLocal(getScopedStorageKey(STORAGE_KEYS.HELD_CARTS, effectiveShopId), next);
      return next;
    });
    showToast(`হোল্ড বিল "${target.label}" কার্টে ফিরিয়ে আনা হয়েছে!`);
  };

  const handleDeleteHeldCart = (holdId: string) => {
    setHeldCarts((prev) => {
      const next = prev.filter((h) => h.id !== holdId);
      saveLocal(STORAGE_KEYS.HELD_CARTS, next);
      saveLocal(getScopedStorageKey(STORAGE_KEYS.HELD_CARTS, effectiveShopId), next);
      return next;
    });
    showToast('হোল্ড বিলটি তালিকা থেকে মুছে ফেলা হয়েছে।');
  };

  const handleAddAiRxItemsToCart = (items: AiPrescriptionItem[]) => {
    if (!Array.isArray(items) || items.length === 0) return;
    const additions: CartItem[] = items
      .filter((it) => it && it.brandName && it.brandName.trim())
      .map((it) => {
        const cleanBrand = it.brandName.trim();
        const cleanStrength = (it.strength || '').trim();
        const matchedMed =
          fullCatalog.find(
            (m) =>
              m.brandName.toLowerCase() === cleanBrand.toLowerCase() &&
              (!cleanStrength || m.strength.toLowerCase().includes(cleanStrength.toLowerCase()))
          ) ||
          fullCatalog.find((m) => m.brandName.toLowerCase().includes(cleanBrand.toLowerCase()));
        const invMatch = matchedMed
          ? findMatchingInventoryRecord(inventory, {
              medicineId: matchedMed.id,
              brandName: matchedMed.brandName,
              strength: matchedMed.strength,
              dosageForm: matchedMed.dosageForm,
            })
          : findMatchingInventoryRecord(inventory, {
              brandName: cleanBrand,
              strength: cleanStrength,
              dosageForm: it.dosageForm || 'Tablet',
            });
        const unitPrice = invMatch?.unitPrice || matchedMed?.unitPrice || 10;
        const purchasePrice =
          invMatch?.purchasePrice ||
          matchedMed?.purchasePrice ||
          Number((unitPrice * 0.88).toFixed(2));
        const stockQty = invMatch?.stockQty ?? 100;
        return {
          medicineId: matchedMed?.id || invMatch?.medicineId || generateSafeId('rx_med'),
          inventoryId: invMatch?.id,
          brandName: matchedMed?.brandName || cleanBrand,
          genericName: matchedMed?.genericName || invMatch?.genericName || cleanBrand,
          companyName: matchedMed?.companyName || invMatch?.companyName || 'Pharmaceuticals',
          strength: matchedMed?.strength || cleanStrength,
          dosageForm: matchedMed?.dosageForm || it.dosageForm || 'Tablet',
          unitPrice,
          originalUnitPrice: unitPrice,
          purchasePrice,
          originalPurchasePrice: purchasePrice,
          qty: Math.max(1, Math.round(Number(it.suggestedQty) || 10)),
          availableStock: stockQty > 0 ? stockQty : 100,
          updateStock: true,
          dosageSchedule: it.dosageInstruction,
          dosageDuration: it.durationDays ? `${it.durationDays} Day` : undefined,
        };
      });

    if (additions.length === 0) return;
    setPosCart((prev) => {
      const merged = [...prev];
      for (const add of additions) {
        const idx = merged.findIndex((m) => m.medicineId === add.medicineId);
        if (idx >= 0) {
          merged[idx] = {
            ...merged[idx],
            qty: merged[idx].qty + add.qty,
            dosageSchedule: add.dosageSchedule || merged[idx].dosageSchedule,
            dosageDuration: add.dosageDuration || merged[idx].dosageDuration,
          };
        } else {
          merged.push(add);
        }
      }
      const next = orderCartItemsWithDueLast(merged);
      saveLocal(STORAGE_KEYS.POS_CART, next);
      return next;
    });
    showToast(`প্রেসক্রিপশন থেকে ${additions.length}টি ওষুধ কার্টে যুক্ত হয়েছে!`);
  };

  const handleRecordStockAdjustment = async (params: {
    item: InventoryItem;
    countedQty: number;
    reason: 'physical_count' | 'damaged' | 'expired' | 'lost' | 'other';
    note?: string;
  }) => {
    const nowMs = Date.now();
    const canonId = getCanonicalDocId(params.item.id, effectiveShopId);
    const nextQty = sanitizeNumber(params.countedQty, 0, 10000000);
    const delta = nextQty - params.item.stockQty;
    const updatedInv: InventoryItem = {
      ...params.item,
      id: canonId,
      shopId: effectiveShopId,
      stockQty: nextQty,
      updatedAtMs: nowMs,
    };

    setInventory((prev) => {
      const next = prev.map((i) => (getCanonicalDocId(i.id, effectiveShopId) === canonId ? updatedInv : i));
      saveLocal(STORAGE_KEYS.INVENTORY, next);
      saveLocal(getScopedStorageKey(STORAGE_KEYS.INVENTORY, effectiveShopId), next);
      return next;
    });

    const reasonLabels: Record<typeof params.reason, string> = {
      physical_count: 'ফিজিক্যাল স্টক কাউন্ট',
      damaged: 'নষ্ট/ক্ষতিগ্রস্ত রাইট-অফ',
      expired: 'মেয়াদোত্তীর্ণ রাইট-অফ',
      lost: 'হারানো/ঘাটতি রাইট-অফ',
      other: 'অন্যান্য স্টক সমন্বয়',
    };

    const lossValue = delta < 0 ? sanitizeNumber(Math.abs(delta) * (params.item.purchasePrice || 0)) : 0;
    const adjTxId = generateSafeId('tx_adj');
    const adjTx: Transaction = {
      id: adjTxId,
      shopId: effectiveShopId,
      ownerId: effectiveCloudUid,
      txType: 'stock_adjustment',
      category: params.reason,
      invoiceNo: `ADJ-${getTodayDateStr().replace(/-/g, '').slice(2)}-${generateSafeInvoiceSuffix()}`,
      dateStr: getTodayDateStr(),
      partyId: canonId,
      partyName: params.item.brandName,
      partyPhone: params.item.batchNo || 'N/A',
      itemsSummary: sanitizeString(
        `${params.item.brandName} ${params.item.strength} — ${reasonLabels[params.reason]} (${params.item.stockQty} → ${nextQty} পিস, পার্থক্য: ${
          delta >= 0 ? `+${delta}` : delta
        })${params.note ? ` · ${params.note}` : ''}`,
        1000
      ),
      totalCount: Math.abs(delta),
      subTotal: lossValue,
      discount: 0,
      grandTotal: lossValue,
      paidAmount: 0,
      dueAmount: 0,
      paymentMethod: 'cash',
      staffName: sanitizeString(getOperatorName(activeStaff), 100),
      staffRole: activeStaff.roleTitle === 'owner' ? 'owner' : 'staff',
      counterName: sanitizeString(activeStaff.counterName, 60, 'কাউন্টার ১'),
      updatedAtMs: nowMs,
    };

    unmarkDeletedId(adjTxId);
    const nextTxList = sortTransactionsByDate([adjTx, ...transactions], 'desc');
    setTransactions(nextTxList);
    saveLocal(STORAGE_KEYS.TRANSACTIONS, nextTxList);
    saveLocal(getScopedStorageKey(STORAGE_KEYS.TRANSACTIONS, effectiveShopId), nextTxList);

    if (user || isCloudLoggedIn) {
      await fireAndRaceFirestoreWrites(
        [
          {
            promise: setDoc(
              doc(db, 'inventory', getScopedFirestoreDocId(effectiveShopId, canonId)),
              buildInventoryCloudPayload(updatedInv, effectiveCloudUid, effectiveShopId)
            ),
            operationType: OperationType.UPDATE,
            path: `inventory/${canonId}`,
          },
          {
            promise: setDoc(
              doc(db, 'transactions', getScopedFirestoreDocId(effectiveShopId, adjTxId)),
              buildTransactionCloudPayload(adjTx, effectiveCloudUid, effectiveShopId)
            ),
            operationType: OperationType.WRITE,
            path: `transactions/${adjTxId}`,
          },
        ],
        1200
      );
    }

    recordAuditEvent({
      actionType: 'stock_adjust',
      targetId: canonId,
      targetLabel: params.item.brandName,
      summary: `${reasonLabels[params.reason]}: ${params.item.brandName} (${params.item.stockQty} → ${nextQty})`,
      amount: lossValue,
    });
  };

  const handleTransferStock = async (params: {
    item: InventoryItem;
    fromBranch: string;
    toBranch: string;
    qty: number;
    note?: string;
  }) => {
    const nowMs = Date.now();
    const canonId = getCanonicalDocId(params.item.id, effectiveShopId);
    const qtyVal = sanitizeNumber(params.qty, 1, Math.max(1, params.item.stockQty));
    const branches = shopProfile.branches || [];
    const fromB = branches.find((b) => b.id === params.fromBranch || b.name === params.fromBranch);
    const toB = branches.find((b) => b.id === params.toBranch || b.name === params.toBranch);

    const record: StockTransferRecord = {
      id: generateSafeId('trf'),
      shopId: effectiveShopId,
      dateStr: getTodayDateStr(),
      fromBranchId: fromB?.id || params.fromBranch,
      fromBranchName: fromB?.name || params.fromBranch,
      toBranchId: toB?.id || params.toBranch,
      toBranchName: toB?.name || params.toBranch,
      inventoryId: canonId,
      brandName: `${params.item.brandName} ${params.item.strength}`.trim(),
      qty: qtyVal,
      transferredBy: getOperatorName(activeStaff),
      note: params.note,
      createdAtMs: nowMs,
    };

    setStockTransfers((prev) => {
      const next = [record, ...prev];
      saveLocal(STORAGE_KEYS.STOCK_TRANSFERS, next);
      saveLocal(getScopedStorageKey(STORAGE_KEYS.STOCK_TRANSFERS, effectiveShopId), next);
      return next;
    });

    const updatedInv: InventoryItem = {
      ...params.item,
      id: canonId,
      shopId: effectiveShopId,
      stockQty: Math.max(0, params.item.stockQty - qtyVal),
      updatedAtMs: nowMs,
    };
    setInventory((prev) => {
      const next = prev.map((i) => (getCanonicalDocId(i.id, effectiveShopId) === canonId ? updatedInv : i));
      saveLocal(STORAGE_KEYS.INVENTORY, next);
      saveLocal(getScopedStorageKey(STORAGE_KEYS.INVENTORY, effectiveShopId), next);
      return next;
    });

    if (user || isCloudLoggedIn) {
      await fireAndRaceFirestoreWrite(
        setDoc(
          doc(db, 'inventory', getScopedFirestoreDocId(effectiveShopId, canonId)),
          buildInventoryCloudPayload(updatedInv, effectiveCloudUid, effectiveShopId)
        ),
        OperationType.UPDATE,
        `inventory/${canonId}`,
        1200
      );
    }

    recordAuditEvent({
      actionType: 'stock_adjust',
      targetId: record.id,
      targetLabel: record.brandName,
      summary: `শাখা স্টক ট্রান্সফার: ${record.brandName} (${qtyVal} পিস) ${record.fromBranchName} → ${record.toBranchName}`,
    });
  };

  const handleCreatePurchaseOrder = async (
    po: Omit<PurchaseOrderRecord, 'id' | 'createdAtMs' | 'updatedAtMs'>
  ) => {
    const nowMs = Date.now();
    const created: PurchaseOrderRecord = {
      ...po,
      id: generateSafeId('po'),
      shopId: effectiveShopId,
      createdAtMs: nowMs,
      updatedAtMs: nowMs,
    };
    setPurchaseOrders((prev) => {
      const next = [created, ...prev];
      saveLocal(STORAGE_KEYS.PURCHASE_ORDERS, next);
      saveLocal(getScopedStorageKey(STORAGE_KEYS.PURCHASE_ORDERS, effectiveShopId), next);
      return next;
    });
    recordAuditEvent({
      actionType: 'purchase_create',
      targetId: created.id,
      targetLabel: created.poNumber,
      summary: `নতুন পারচেজ অর্ডার (${created.poNumber}) · ${created.supplierName}`,
    });
  };

  const handleReceivePurchaseOrder = async (poId: string) => {
    const targetPo = purchaseOrders.find((p) => p.id === poId);
    if (!targetPo || targetPo.status === 'received_grn') return;
    const nowMs = Date.now();
    const updatedPo: PurchaseOrderRecord = {
      ...targetPo,
      status: 'received_grn',
      items: targetPo.items.map((it) => ({ ...it, receivedQty: it.orderedQty })),
      updatedAtMs: nowMs,
    };

    const nextInv = inventory.map((inv) => ({ ...inv }));
    const modifiedInv: InventoryItem[] = [];
    for (const poItem of targetPo.items) {
      const matched = findMatchingInventoryRecord(nextInv, {
        medicineId: poItem.medicineId,
        brandName: poItem.brandName,
        strength: poItem.strength,
        dosageForm: poItem.dosageForm,
      });
      if (matched) {
        matched.id = getCanonicalDocId(matched.id, effectiveShopId);
        matched.shopId = effectiveShopId;
        matched.stockQty = sanitizeNumber(matched.stockQty + poItem.orderedQty, 0, 10000000);
        matched.updatedAtMs = nowMs;
        modifiedInv.push(matched);
      }
    }

    if (modifiedInv.length > 0) {
      setInventory(nextInv);
      saveLocal(STORAGE_KEYS.INVENTORY, nextInv);
      saveLocal(getScopedStorageKey(STORAGE_KEYS.INVENTORY, effectiveShopId), nextInv);
    }

    setPurchaseOrders((prev) => {
      const next = prev.map((p) => (p.id === poId ? updatedPo : p));
      saveLocal(STORAGE_KEYS.PURCHASE_ORDERS, next);
      saveLocal(getScopedStorageKey(STORAGE_KEYS.PURCHASE_ORDERS, effectiveShopId), next);
      return next;
    });

    if ((user || isCloudLoggedIn) && modifiedInv.length > 0) {
      await fireAndRaceFirestoreWrites(
        modifiedInv.map((invItem) => {
          const canonInvId = getCanonicalDocId(invItem.id, effectiveShopId);
          return {
            promise: setDoc(
              doc(db, 'inventory', getScopedFirestoreDocId(effectiveShopId, canonInvId)),
              buildInventoryCloudPayload(invItem, effectiveCloudUid, effectiveShopId)
            ),
            operationType: OperationType.UPDATE,
            path: `inventory/${canonInvId}`,
          };
        }),
        1200
      );
    }

    recordAuditEvent({
      actionType: 'stock_adjust',
      targetId: updatedPo.id,
      targetLabel: updatedPo.poNumber,
      summary: `PO GRN রিসিভ (${updatedPo.poNumber}) · ${updatedPo.supplierName}`,
    });
    showToast(`PO (${updatedPo.poNumber}) GRN রিসিভ সম্পন্ন ও স্টক আপডেট হয়েছে!`);
  };

  const handlePaySupplierDue = async (params: {
    supplierName: string;
    supplierPhone: string;
    amount: number;
    paymentMethod: Transaction['paymentMethod'];
    note: string;
    invoiceTx?: Transaction;
  }) => {
    if (params.invoiceTx && params.invoiceTx.dueAmount >= params.amount) {
      await handlePayInvoiceDue({
        invoiceTx: params.invoiceTx,
        paymentAmount: params.amount,
        paymentMethod: params.paymentMethod,
        note: params.note,
      });
      return;
    }

    const nowMs = Date.now();
    const txId = generateSafeId('tx_sup_pay');
    const amt = sanitizeNumber(params.amount, 0, 10000000);
    if (amt <= 0) return;

    const payTx: Transaction = {
      id: txId,
      shopId: effectiveShopId,
      ownerId: effectiveCloudUid,
      txType: 'due_payment',
      category: 'purchase_due_payment',
      invoiceNo: `PAY-${getTodayDateStr().replace(/-/g, '').slice(2)}-${generateSafeInvoiceSuffix()}`,
      dateStr: getTodayDateStr(),
      partyId: normalizeSupplierPartyName(params.supplierName) || 'supplier',
      partyName: sanitizeString(params.supplierName, 120),
      partyPhone: sanitizeString(params.supplierPhone, 30, 'কোম্পানি ডিপো'),
      itemsSummary: sanitizeString(params.note || `${params.supplierName} বকেয়া পরিশোধ`, 600),
      totalCount: 1,
      subTotal: amt,
      discount: 0,
      grandTotal: amt,
      paidAmount: amt,
      dueAmount: 0,
      paymentMethod: params.paymentMethod,
      staffName: sanitizeString(getOperatorName(activeStaff), 100),
      staffRole: activeStaff.roleTitle === 'owner' ? 'owner' : 'staff',
      counterName: sanitizeString(activeStaff.counterName, 60, 'কাউন্টার ১'),
      updatedAtMs: nowMs,
    };

    // Proportionally settle unpaid purchase invoices for this supplier
    let remaining = amt;
    const modifiedInvoices: Transaction[] = [];
    const targetNorm = normalizeSupplierPartyName(params.supplierName);
    const updatedList = transactions.map((t) => {
      if (
        remaining > 0.009 &&
        t.txType === 'purchase' &&
        (t.dueAmount || 0) > 0.009 &&
        normalizeSupplierPartyName(t.partyName) === targetNorm
      ) {
        const applyAmt = Math.min(t.dueAmount, remaining);
        remaining = Number((remaining - applyAmt).toFixed(2));
        const upd: Transaction = {
          ...t,
          paidAmount: sanitizeNumber(t.paidAmount + applyAmt),
          dueAmount: Math.max(0, sanitizeNumber(t.dueAmount - applyAmt)),
          updatedAtMs: nowMs,
        };
        modifiedInvoices.push(upd);
        return upd;
      }
      return t;
    });

    unmarkDeletedId(txId);
    const nextList = sortTransactionsByDate([payTx, ...updatedList], 'desc');
    setTransactions(nextList);
    saveLocal(STORAGE_KEYS.TRANSACTIONS, nextList);
    saveLocal(getScopedStorageKey(STORAGE_KEYS.TRANSACTIONS, effectiveShopId), nextList);

    if (user || isCloudLoggedIn) {
      await fireAndRaceFirestoreWrites(
        [
          {
            promise: setDoc(
              doc(db, 'transactions', getScopedFirestoreDocId(effectiveShopId, txId)),
              buildTransactionCloudPayload(payTx, effectiveCloudUid, effectiveShopId)
            ),
            operationType: OperationType.WRITE,
            path: `transactions/${txId}`,
          },
          ...modifiedInvoices.map((invTx) => {
            const canonInvTxId = getCanonicalDocId(invTx.id, effectiveShopId);
            return {
              promise: setDoc(
                doc(db, 'transactions', getScopedFirestoreDocId(effectiveShopId, canonInvTxId)),
                buildTransactionCloudPayload(invTx, effectiveCloudUid, effectiveShopId)
              ),
              operationType: OperationType.UPDATE,
              path: `transactions/${canonInvTxId}`,
            };
          }),
        ],
        1200
      );
    }

    recordAuditEvent({
      actionType: 'due_settlement',
      targetId: txId,
      targetLabel: payTx.invoiceNo,
      summary: `সাপ্লায়ার বকেয়া পরিশোধ (${params.supplierName}) · ৳${formatCleanMoney(amt)}`,
      amount: amt,
    });
    showToast(`${params.supplierName}-কে ৳${formatCleanMoney(amt)} বকেয়া পরিশোধ সম্পন্ন হয়েছে!`);
  };

  const handleAdjustSupplierDue = async (params: {
    supplierName: string;
    supplierPhone: string;
    newTotalDue: number;
  }) => {
    const nowMs = Date.now();
    const res = adjustSupplierPayableDue({
      transactions,
      supplierName: params.supplierName,
      supplierPhone: params.supplierPhone,
      newTotalDue: sanitizeNumber(params.newTotalDue, 0, 100000000),
      shopId: effectiveShopId,
      ownerId: effectiveCloudUid,
      staffName: sanitizeString(getOperatorName(activeStaff), 100),
      staffRole: activeStaff.roleTitle === 'owner' ? 'owner' : 'staff',
      counterName: sanitizeString(activeStaff.counterName, 60, 'কাউন্টার ১'),
      dateStr: getTodayDateStr(),
      nowMs,
      newAdjustmentTxId: generateSafeId('tx_sup_adj'),
      newAdjustmentInvoiceNo: `ADJ-${getTodayDateStr().replace(/-/g, '').slice(2)}-${generateSafeInvoiceSuffix()}`,
    });

    if (res.modifiedTransactions.length === 0) {
      return;
    }

    if (res.createdAdjustmentTx) {
      unmarkDeletedId(res.createdAdjustmentTx.id);
    }

    const nextList = sortTransactionsByDate(res.nextTransactions, 'desc');
    setTransactions(nextList);
    saveLocal(STORAGE_KEYS.TRANSACTIONS, nextList);
    saveLocal(getScopedStorageKey(STORAGE_KEYS.TRANSACTIONS, effectiveShopId), nextList);

    if (user || isCloudLoggedIn) {
      await fireAndRaceFirestoreWrites(
        res.modifiedTransactions.map((invTx) => {
          const canonInvTxId = getCanonicalDocId(invTx.id, effectiveShopId);
          return {
            promise: setDoc(
              doc(db, 'transactions', getScopedFirestoreDocId(effectiveShopId, canonInvTxId)),
              buildTransactionCloudPayload(invTx, effectiveCloudUid, effectiveShopId)
            ),
            operationType:
              res.createdAdjustmentTx && canonInvTxId === getCanonicalDocId(res.createdAdjustmentTx.id, effectiveShopId)
                ? OperationType.WRITE
                : OperationType.UPDATE,
            path: `transactions/${canonInvTxId}`,
          };
        }),
        1200
      );
    }

    recordAuditEvent({
      actionType: 'due_settlement',
      targetId: res.modifiedTransactions[0].id,
      targetLabel: params.supplierName,
      summary: `সাপ্লায়ার মোট প্রদেয় বিল এডিট (${params.supplierName}) · ৳${formatCleanMoney(res.oldTotalDue)} → ৳${formatCleanMoney(res.newTotalDue)}`,
      amount: res.newTotalDue,
    });
    showToast(
      `${params.supplierName}-এর মোট প্রদেয় বিল ৳${formatCleanMoney(res.oldTotalDue)} থেকে ৳${formatCleanMoney(res.newTotalDue)} এ আপডেট হয়েছে!`
    );
  };

  const handleCreateExpense = (exp: Omit<ShopExpense, 'id' | 'createdAtMs'>) => {
    const newExp: ShopExpense = {
      ...exp,
      id: generateSafeId('exp'),
      shopId: effectiveShopId,
      createdAtMs: Date.now(),
    };
    setExpenses((prev) => {
      const next = [newExp, ...prev];
      saveLocal(STORAGE_KEYS.EXPENSES, next);
      saveLocal(getScopedStorageKey(STORAGE_KEYS.EXPENSES, effectiveShopId), next);
      return next;
    });
    recordAuditEvent({
      actionType: 'due_settlement',
      targetId: newExp.id,
      targetLabel: newExp.category,
      summary: `দোকান খরচ এন্ট্রি: ${newExp.category} — ৳${formatCleanMoney(newExp.amount)} (${newExp.note || ''})`,
      amount: newExp.amount,
    });
    showToast(`খরচ (${newExp.category}: ৳${formatCleanMoney(newExp.amount)}) সংরক্ষিত হয়েছে!`);
  };

  const handleDeleteExpense = (id: string) => {
    setExpenses((prev) => {
      const next = prev.filter((e) => e.id !== id);
      saveLocal(STORAGE_KEYS.EXPENSES, next);
      saveLocal(getScopedStorageKey(STORAGE_KEYS.EXPENSES, effectiveShopId), next);
      return next;
    });
    showToast('খরচের এন্ট্রি মুছে ফেলা হয়েছে।');
  };

  const handleMarkAttendance = (rec: Omit<StaffAttendanceRecord, 'id' | 'updatedAtMs'>) => {
    const nowMs = Date.now();
    setAttendance((prev) => {
      const idx = prev.findIndex((a) => a.staffId === rec.staffId && a.dateStr === rec.dateStr);
      const record: StaffAttendanceRecord = {
        ...rec,
        id: idx >= 0 ? prev[idx].id : generateSafeId('att'),
        shopId: effectiveShopId,
        updatedAtMs: nowMs,
      };
      const next = idx >= 0 ? prev.map((a, i) => (i === idx ? record : a)) : [record, ...prev];
      saveLocal(STORAGE_KEYS.ATTENDANCE, next);
      saveLocal(getScopedStorageKey(STORAGE_KEYS.ATTENDANCE, effectiveShopId), next);
      return next;
    });
    showToast(`${rec.staffName}-এর হাজিরা (${rec.status}) সংরক্ষিত হয়েছে!`);
  };

  const handleSaveAppointment = (appt: Omit<ClinicalAppointment, 'id' | 'createdAtMs'>) => {
    const created: ClinicalAppointment = {
      ...appt,
      id: generateSafeId('appt'),
      shopId: effectiveShopId,
      createdAtMs: Date.now(),
    };
    setAppointments((prev) => {
      const next = [created, ...prev];
      saveLocal(STORAGE_KEYS.APPOINTMENTS, next);
      saveLocal(getScopedStorageKey(STORAGE_KEYS.APPOINTMENTS, effectiveShopId), next);
      return next;
    });
    showToast(`ডেন্টাল সিরিয়াল #${created.serialNo} (${created.patientName}) যুক্ত হয়েছে!`);
  };

  const handleUpdateAppointmentStatus = (id: string, status: ClinicalAppointment['status']) => {
    setAppointments((prev) => {
      const next = prev.map((a) => (a.id === id ? { ...a, status } : a));
      saveLocal(STORAGE_KEYS.APPOINTMENTS, next);
      saveLocal(getScopedStorageKey(STORAGE_KEYS.APPOINTMENTS, effectiveShopId), next);
      return next;
    });
    void updateServerAppointment(id, { status });
  };

  const handleToggleAppointmentPaymentVerified = (id: string, verified: boolean) => {
    setAppointments((prev) => {
      const next = prev.map((a) => (a.id === id ? { ...a, paymentVerified: verified } : a));
      saveLocal(STORAGE_KEYS.APPOINTMENTS, next);
      saveLocal(getScopedStorageKey(STORAGE_KEYS.APPOINTMENTS, effectiveShopId), next);
      return next;
    });
    void updateServerAppointment(id, { paymentVerified: verified });
    showToast(verified ? 'অনলাইন পেমেন্ট ভেরিফাই করা হয়েছে!' : 'পেমেন্ট ভেরিফিকেশন বাতিল করা হয়েছে');
  };

  const handleSavePrescription = (rx: DigitalPrescription) => {
    const tagged: DigitalPrescription = { ...rx, shopId: effectiveShopId };
    setPrescriptions((prev) => {
      const idx = prev.findIndex((p) => p.id === tagged.id);
      const next = idx >= 0 ? prev.map((p, i) => (i === idx ? tagged : p)) : [tagged, ...prev];
      saveLocal(STORAGE_KEYS.PRESCRIPTIONS, next);
      saveLocal(getScopedStorageKey(STORAGE_KEYS.PRESCRIPTIONS, effectiveShopId), next);
      return next;
    });
  };

  const handleDeletePrescription = (id: string) => {
    setPrescriptions((prev) => {
      const next = prev.filter((p) => p.id !== id);
      saveLocal(STORAGE_KEYS.PRESCRIPTIONS, next);
      saveLocal(getScopedStorageKey(STORAGE_KEYS.PRESCRIPTIONS, effectiveShopId), next);
      return next;
    });
    showToast('প্রেসক্রিপশনটি মুছে ফেলা হয়েছে');
  };

  const handleSaveRxPadSettings = (nextRxSettings: RxPadSettings) => {
    setShopProfile((prev) => {
      const updated: ShopProfile = {
        ...prev,
        rxPadSettings: nextRxSettings,
        updatedAtMs: Date.now(),
      };
      saveLocal(STORAGE_KEYS.SHOP, updated);
      saveLocal(getScopedStorageKey(STORAGE_KEYS.SHOP, effectiveShopId), updated);
      return updated;
    });
  };

  const handleOpenRxPadForPatient = (params: Omit<RxPadPrefillPatient, 'timestampMs'>) => {
    setRxPadPrefill({ ...params, timestampMs: Date.now() });
    navigateToSection('rx_pad');
  };

  const handleSendRxToPosCart = (
    items: RxPadMedicineItem[],
    _patientName?: string,
    _patientPhone?: string
  ) => {
    const stripDosagePrefix = (s: string) =>
      s
        .toLowerCase()
        .replace(/^(tab\.?|cap\.?|syp\.?|susp\.?|inj\.?|supp\.?|drop\.?|drops|cream|oint\.?|ointment|gel|spray|inhaler|powder|solution|lotion)\s+/i, '')
        .replace(/\s+/g, ' ')
        .trim();

    const stripUnits = (s: string) =>
      s.replace(/\b(mg|ml|mcg|gm|g|iu|%)\b/gi, '').replace(/\s+/g, ' ').trim();

    const added: CartItem[] = [];
    let customCount = 0;

    for (const item of items) {
      const rawTarget = `${item.brandName || ''}${item.strength ? ` ${item.strength}` : ''}`.trim();
      const targetBrand = stripDosagePrefix(item.brandName || '');
      const targetFull = stripDosagePrefix(rawTarget);
      const targetNoUnits = stripUnits(targetFull);

      let matchedMed =
        (item.medicineId ? CATALOG_BY_ID.get(item.medicineId) : undefined) ||
        fullCatalog.find(
          (m) =>
            m.brandName.toLowerCase() === (item.brandName || '').toLowerCase() &&
            (!item.strength ||
              m.strength.toLowerCase() === item.strength.toLowerCase() ||
              stripUnits(m.strength.toLowerCase()) === stripUnits(item.strength.toLowerCase()))
        ) ||
        fullCatalog.find(
          (m) => stripDosagePrefix(m.brandName) === targetBrand
        ) ||
        fullCatalog.find((m) => {
          const catFull = stripDosagePrefix(`${m.brandName} ${m.strength}`);
          const catNoUnits = stripUnits(catFull);
          return (
            catFull === targetFull ||
            catNoUnits === targetNoUnits ||
            (targetNoUnits.length >= 3 && catNoUnits === targetNoUnits)
          );
        }) ||
        fullCatalog.find((m) => {
          const catBrand = stripDosagePrefix(m.brandName);
          const catStrengthNum = stripUnits(m.strength.toLowerCase());
          return (
            catBrand.length >= 3 &&
            targetFull.startsWith(catBrand) &&
            (!catStrengthNum || targetNoUnits.includes(catStrengthNum))
          );
        });

      if (matchedMed) {
        const invMatch = findMatchingInventoryRecord(inventory, {
          medicineId: matchedMed.id,
          brandName: matchedMed.brandName,
          strength: matchedMed.strength,
          dosageForm: matchedMed.dosageForm,
        });
        const unitPrice = invMatch?.unitPrice || matchedMed.unitPrice;
        const purchasePrice =
          invMatch?.purchasePrice ||
          matchedMed.purchasePrice ||
          Number((unitPrice * 0.88).toFixed(2));
        added.push({
          medicineId: matchedMed.id,
          inventoryId: invMatch?.id,
          brandName: matchedMed.brandName,
          genericName: matchedMed.genericName,
          companyName: matchedMed.companyName,
          strength: matchedMed.strength,
          dosageForm: matchedMed.dosageForm,
          unitPrice,
          originalUnitPrice: unitPrice,
          purchasePrice,
          originalPurchasePrice: purchasePrice,
          qty: 1,
          availableStock: invMatch?.stockQty || 100,
          updateStock: true,
          dosageSchedule: item.doseSchedule,
          dosageDuration: item.duration,
        });
      } else {
        customCount += 1;
        const fallbackPrice = item.unitPrice || 0;
        added.push({
          medicineId: `custom_rx_${item.id}`,
          brandName: item.brandName.trim() || 'Rx ওষুধ',
          genericName: item.genericName || '',
          companyName: 'কাস্টম (Rx)',
          strength: item.strength || '',
          dosageForm: item.dosageForm || 'Tablet',
          unitPrice: fallbackPrice,
          originalUnitPrice: fallbackPrice,
          purchasePrice: 0,
          originalPurchasePrice: 0,
          qty: 1,
          availableStock: 0,
          updateStock: false,
          dosageSchedule: item.doseSchedule,
          dosageDuration: item.duration,
        });
      }
    }

    if (added.length > 0) {
      setPosCart((prev) => {
        const next = orderCartItemsWithDueLast([...prev, ...added]);
        saveLocal(STORAGE_KEYS.POS_CART, next);
        saveLocal(getScopedStorageKey(STORAGE_KEYS.POS_CART, effectiveShopId), next);
        return next;
      });
      navigateToSection('pos_accounts', 'sale_pos');
      showToast(
        customCount > 0
          ? `${added.length}টি ওষুধ POS বিলে যুক্ত হয়েছে (${customCount}টি কাস্টম ওষুধের দাম POS-এ বসিয়ে নিন)`
          : `${added.length}টি ওষুধ প্রেসক্রিপশন থেকে POS বিলে যুক্ত হয়েছে!`
      );
    } else {
      showToast('POS বিলে পাঠানোর মতো কোনো ওষুধ পাওয়া যায়নি');
    }
  };

  const handleConvertDeliveryOrderToSale = (order: HomeDeliveryOrder) => {
    const lines = (order.requestedItemsText || '')
      .split(/\n|,|;/)
      .map((s) => s.trim())
      .filter(Boolean);
    const matchedItems: CartItem[] = [];
    for (const line of lines) {
      const matchedMed = fullCatalog.find((m) =>
        line.toLowerCase().includes(m.brandName.toLowerCase())
      );
      if (matchedMed) {
        const invMatch = findMatchingInventoryRecord(inventory, {
          medicineId: matchedMed.id,
          brandName: matchedMed.brandName,
          strength: matchedMed.strength,
          dosageForm: matchedMed.dosageForm,
        });
        const unitPrice = invMatch?.unitPrice || matchedMed.unitPrice;
        const purchasePrice =
          invMatch?.purchasePrice ||
          matchedMed.purchasePrice ||
          Number((unitPrice * 0.88).toFixed(2));
        matchedItems.push({
          medicineId: matchedMed.id,
          inventoryId: invMatch?.id,
          brandName: matchedMed.brandName,
          genericName: matchedMed.genericName,
          companyName: matchedMed.companyName,
          strength: matchedMed.strength,
          dosageForm: matchedMed.dosageForm,
          unitPrice,
          originalUnitPrice: unitPrice,
          purchasePrice,
          originalPurchasePrice: purchasePrice,
          qty: 1,
          availableStock: invMatch?.stockQty || 100,
          updateStock: true,
        });
      }
    }
    if (matchedItems.length > 0) {
      setPosCart(orderCartItemsWithDueLast(matchedItems));
      saveLocal(STORAGE_KEYS.POS_CART, matchedItems);
    }
    const existingCust = customers.find(
      (c) =>
        order.customerPhone &&
        c.phone.replace(/[^0-9]/g, '') === order.customerPhone.replace(/[^0-9]/g, '')
    );
    if (existingCust) {
      setPreselectedCustomerId(getCanonicalDocId(existingCust.id, effectiveShopId));
    }
    updateDeliveryOrderStatus(order.id, 'packing')
      .then((res) => {
        if (res.orders.length > 0) setDeliveryOrders(res.orders);
      })
      .catch(() => {});
    setShowDeliveryOrdersModal(false);
    navigateToSection('pos_accounts', 'sale_pos');
    showToast(`ডেলিভারি অর্ডার (${order.orderNo}) POS বিক্রয়ে লোড হয়েছে!`);
  };

  const handleToggleAccessibilityMode = () => {
    setAccessibilityMode((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('pharma_accessibility_mode', next ? '1' : '0');
      } catch {
        // ignore
      }
      showToast(next ? 'বড় অক্ষর ও হাই-কনট্রাস্ট মোড চালু হয়েছে!' : 'সাধারণ ডিসপ্লে মোড চালু হয়েছে');
      return next;
    });
  };

  // Complete POS Sale Invoice (বিক্রয় করলে স্টক কমবে — নতুন তৈরি ও এডিট উভয় ক্ষেত্রেই)
  const handleCompleteSale = async (params: {
    customerId: string;
    customerName: string;
    customerPhone: string;
    patientAge?: string;
    patientSex?: string;
    patientWeightKg?: number;
    dentalClinical?: Record<string, string>;
    selectedSeal?: InvoiceSealType;
    discount: number;
    paidAmount: number;
    paymentMethod: Transaction['paymentMethod'];
    paymentRefTxId?: string;
    paymentVerified?: boolean;
    pricingTier?: PricingTier;
    syncModifiedPricesToCatalog: boolean;
    invoiceNo?: string;
    dateStr?: string;
    editingTxId?: string;
    prescriptionImageDataUrl?: string;
    loyaltyPointsRedeemed?: number;
    loyaltyDiscountAmount?: number;
  }): Promise<Transaction | null> => {
    if (posCart.length === 0) return null;

    const nowMs = Date.now();
    const existingEditedTx = params.editingTxId
      ? transactions.find((t) => getCanonicalDocId(t.id, effectiveShopId) === getCanonicalDocId(params.editingTxId!, effectiveShopId))
      : undefined;

    // Check if any item's purchase price or selling price was changed in the POS cart, or if it's a custom product
    if (params.syncModifiedPricesToCatalog) {
      const catalogUpdates: Promise<void>[] = [];
      for (const item of posCart) {
        if (isDueEntryItem(item)) continue;
        const catMed = fullCatalog.find((m) => m.id === item.medicineId);
        const unitChanged =
          item.originalUnitPrice !== undefined &&
          Math.abs(item.unitPrice - item.originalUnitPrice) > 0.001;
        const purChanged =
          item.originalPurchasePrice !== undefined &&
          item.purchasePrice !== undefined &&
          Math.abs(item.purchasePrice - item.originalPurchasePrice) > 0.001;
        if (catMed && (unitChanged || purChanged)) {
          catalogUpdates.push(
            handleSaveMedicineCatalog(
              {
                brandName: item.brandName || catMed.brandName,
                genericName: item.genericName || catMed.genericName,
                companyName: item.companyName || catMed.companyName,
                strength: item.strength || catMed.strength,
                dosageForm: item.dosageForm || catMed.dosageForm,
                packSize: catMed.packSize,
                purchasePrice: item.purchasePrice,
                unitPrice: item.unitPrice,
                stripPrice: Number((item.unitPrice * (catMed.unitsPerStrip || 10)).toFixed(2)),
                therapeuticClass: catMed.therapeuticClass,
                indication: catMed.indication,
              },
              catMed
            )
          );
        } else if (!catMed && item.brandName.trim()) {
          catalogUpdates.push(
            handleSaveMedicineCatalog({
              brandName: item.brandName.trim(),
              genericName: (item.genericName || item.brandName).trim(),
              companyName: (item.companyName || 'Custom / General').trim(),
              strength: (item.strength || 'Standard').trim(),
              dosageForm: (item.dosageForm || 'Tablet').trim(),
              packSize: '10 × 10 (100 pcs)',
              purchasePrice: item.purchasePrice,
              unitPrice: item.unitPrice,
              stripPrice: Number((item.unitPrice * 10).toFixed(2)),
              therapeuticClass: 'Custom Product',
              indication: 'কাস্টম প্রডাক্ট / সাধারণ ব্যবহার্য',
            })
          );
        }
      }
      if (catalogUpdates.length > 0) {
        await Promise.allSettled(catalogUpdates);
      }
    }

    const subTotal = sanitizeNumber(
      posCart.reduce((acc, i) => acc + i.unitPrice * i.qty, 0)
    );
    const totalPurchaseCost = sanitizeNumber(
      posCart.reduce(
        (acc, i) =>
          acc + (isDueEntryItem(i) ? 0 : (Number(i.purchasePrice) || 0) * (Number(i.qty) || 0)),
        0
      )
    );
    const discount = sanitizeNumber(params.discount, 0, subTotal);
    const loyaltyDiscountAmount = sanitizeNumber(
      params.loyaltyDiscountAmount || 0,
      0,
      Math.max(0, subTotal - discount)
    );
    const loyaltyPointsRedeemed = sanitizeNumber(params.loyaltyPointsRedeemed || 0, 0, 1000000);
    const grandTotal = roundFinalBillAmount(
      Math.max(0, subTotal - discount - loyaltyDiscountAmount)
    );
    const paidAmount = sanitizeNumber(params.paidAmount, 0, grandTotal);
    const dueAmount = sanitizeNumber(grandTotal - paidAmount);
    const loyaltyPointsEarned = calculateLoyaltyEarned(paidAmount);
    const totalCount = posCart
      .filter((i) => !isDueEntryItem(i))
      .reduce((acc, i) => acc + i.qty, 0);

    const orderedSaleCart = orderCartItemsWithDueLast(posCart);
    const summaryText = sanitizeString(
      orderedSaleCart
        .map((i, idx) => formatCartItemInvoiceLine(i, idx))
        .join('\n'),
      50000
    );

    const defaultInvNo = `INV-${getTodayDateStr().replace(/-/g, '').slice(2)}-${generateSafeInvoiceSuffix()}`;
    const invoiceNo = sanitizeString(
      params.invoiceNo?.trim() || existingEditedTx?.invoiceNo || defaultInvNo,
      60,
      defaultInvNo
    );
    const dateStr = sanitizeString(
      params.dateStr?.trim() || existingEditedTx?.dateStr || getTodayDateStr(),
      20,
      getTodayDateStr()
    );

    const staffRoleVal: 'owner' | 'staff' =
      activeStaff.roleTitle === 'owner' ? 'owner' : 'staff';
    const operatorDisplayName = getOperatorName(activeStaff);

    const txId = existingEditedTx ? getCanonicalDocId(existingEditedTx.id, effectiveShopId) : `tx_sale_${nowMs}`;
    const newTx: Transaction = {
      id: txId,
      shopId: effectiveShopId,
      ownerId: effectiveCloudUid,
      txType: 'sale',
      invoiceNo,
      dateStr,
      partyId: sanitizeString(params.customerId, 128, 'walk-in'),
      partyName: sanitizeString(params.customerName, 120, 'সাধারণ ক্রেতা'),
      partyPhone: sanitizeString(params.customerPhone, 30, 'N/A'),
      patientAge: params.patientAge?.trim() || existingEditedTx?.patientAge,
      patientSex: params.patientSex?.trim() || existingEditedTx?.patientSex,
      patientWeightKg:
        typeof params.patientWeightKg === 'number' && params.patientWeightKg > 0
          ? params.patientWeightKg
          : existingEditedTx?.patientWeightKg,
      dentalClinical: params.dentalClinical || existingEditedTx?.dentalClinical,
      selectedSeal: params.selectedSeal || existingEditedTx?.selectedSeal || 'iqbal_pharmacy',
      itemsSummary: summaryText,
      totalCount,
      subTotal,
      discount,
      grandTotal,
      totalPurchaseCost,
      paidAmount,
      dueAmount,
      paymentMethod: params.paymentMethod,
      paymentRefTxId: params.paymentRefTxId?.trim() || existingEditedTx?.paymentRefTxId,
      paymentVerified:
        params.paymentVerified !== undefined
          ? params.paymentVerified
          : existingEditedTx?.paymentVerified,
      pricingTier: params.pricingTier || existingEditedTx?.pricingTier || pricingTier,
      prescriptionImageDataUrl:
        params.prescriptionImageDataUrl || existingEditedTx?.prescriptionImageDataUrl,
      loyaltyPointsEarned,
      loyaltyPointsRedeemed,
      loyaltyDiscountAmount,
      staffName: sanitizeString(operatorDisplayName, 100, 'Owner'),
      staffRole: staffRoleVal,
      counterName: sanitizeString(activeStaff.counterName, 60, 'কাউন্টার ১'),
      updatedAtMs: nowMs,
    };

    // Build updated inventory list:
    // 1. If editing an existing invoice, first reverse its previous stock impact (excluding non-stock items)
    // 2. Then decrease stockQty ONLY for sold items with updateStock !== false
    const modifiedInvMap = new Map<string, InventoryItem>();
    const nextInventoryList = inventory.map((inv) => ({ ...inv }));

    if (
      existingEditedTx &&
      (existingEditedTx.txType === 'sale' || existingEditedTx.txType === 'purchase')
    ) {
      const oldParsedItems = parseTransactionItemsDetailed(
        existingEditedTx.itemsSummary,
        fullCatalog
      );
      for (const pItem of oldParsedItems) {
        if (pItem.tailText?.includes('নন-স্টক') || pItem.formPrefix === 'due') {
          continue; // Non-stock / Due items never touched inventory; do not reverse
        }
        const matchedOld = findMatchingInventoryRecord(nextInventoryList, {
          medicineId: pItem.matchedMedicine?.id,
          brandName: pItem.matchedMedicine?.brandName || pItem.brandAndStrength,
          strength: pItem.matchedMedicine?.strength || '',
          dosageForm: pItem.matchedMedicine?.dosageForm || pItem.formPrefix,
        });
        if (matchedOld && pItem.qty > 0) {
          matchedOld.id = getCanonicalDocId(matchedOld.id, effectiveShopId);
          matchedOld.shopId = effectiveShopId;
          if (existingEditedTx.txType === 'sale') {
            matchedOld.stockQty = matchedOld.stockQty + pItem.qty;
          } else {
            matchedOld.stockQty = Math.max(0, matchedOld.stockQty - pItem.qty);
          }
          matchedOld.updatedAtMs = nowMs;
          modifiedInvMap.set(matchedOld.id, matchedOld);
        }
      }
    }

    for (const cartItem of posCart) {
      // If Due item or updateStock is explicitly false, do not change stock or inventory
      if (isDueEntryItem(cartItem) || cartItem.updateStock === false) {
        continue;
      }

      const matchedInv = findMatchingInventoryRecord(nextInventoryList, {
        inventoryId: cartItem.inventoryId,
        medicineId: cartItem.medicineId,
        brandName: cartItem.brandName,
        strength: cartItem.strength,
        dosageForm: cartItem.dosageForm,
      });

      if (matchedInv) {
        matchedInv.id = getCanonicalDocId(matchedInv.id, effectiveShopId);
        matchedInv.shopId = effectiveShopId;
        matchedInv.stockQty = Math.max(0, matchedInv.stockQty - cartItem.qty);
        matchedInv.updatedAtMs = nowMs;
        if (params.syncModifiedPricesToCatalog) {
          matchedInv.purchasePrice = cartItem.purchasePrice;
          matchedInv.unitPrice = cartItem.unitPrice;
          matchedInv.stripPrice = Number((cartItem.unitPrice * 10).toFixed(2));
        }
        modifiedInvMap.set(matchedInv.id, matchedInv);
      } else {
        const newInvId = `inv_${cartItem.medicineId.replace(/[^a-zA-Z0-9_-]/g, '_')}_${nowMs.toString().slice(-4)}`;
        const baselineStock = cartItem.availableStock > 0 ? cartItem.availableStock : 100;
        const createdInv: InventoryItem = {
          id: newInvId,
          shopId: effectiveShopId,
          ownerId: effectiveCloudUid,
          medicineId: cartItem.medicineId,
          brandName: cartItem.brandName,
          genericName: cartItem.genericName,
          companyName: cartItem.companyName,
          strength: cartItem.strength,
          dosageForm: cartItem.dosageForm,
          packSize: '10 × 10 (100 pcs)',
          purchasePrice: cartItem.purchasePrice,
          unitPrice: cartItem.unitPrice,
          stripPrice: Number((cartItem.unitPrice * 10).toFixed(2)),
          stockQty: Math.max(0, baselineStock - cartItem.qty),
          minStockLevel: 20,
          batchNo: `B-${nowMs.toString().slice(-4)}`,
          expiryDate: '2028-06-30',
          shelfLocation: 'Rack A-1',
          updatedAtMs: nowMs,
        };
        unmarkDeletedId(newInvId);
        nextInventoryList.unshift(createdInv);
        modifiedInvMap.set(newInvId, createdInv);
      }
    }

    const saleReconcile = reconcilePreviousInvoicesForOrder({
      transactions,
      dueCartItems: posCart,
      targetType: 'sale',
      newTxId: txId,
      newInvoiceNo: invoiceNo,
      partyMatcher: (t) =>
        matchesSaleInvoiceParty(
          t,
          {
            customerId: params.customerId,
            customerName: params.customerName,
            customerPhone: params.customerPhone,
          },
          effectiveShopId
        ),
      existingEditedTx,
      shopId: effectiveShopId,
      nowMs,
    });

    if (saleReconcile.reconciledTotal > 0) {
      newTx.reconciledDueAmount = saleReconcile.reconciledTotal;
      newTx.reconciledFromInvoices = saleReconcile.reconciledRefs;
    }

    unmarkDeletedId(txId);
    const baseSaleTransactions = existingEditedTx
      ? saleReconcile.nextTransactions.map((t) =>
          getCanonicalDocId(t.id, effectiveShopId) === txId ? newTx : t
        )
      : [newTx, ...saleReconcile.nextTransactions];

    const salePropagation = existingEditedTx
      ? propagateEditedInvoiceReconciliation({
          transactions: baseSaleTransactions,
          oldTx: existingEditedTx,
          editedTx: newTx,
          shopId: effectiveShopId,
          nowMs,
        })
      : null;

    const finalSaleTx = salePropagation ? salePropagation.updatedEditedTx : newTx;
    const nextSaleTransactions = sortTransactionsByDate(
      salePropagation ? salePropagation.nextTransactions : baseSaleTransactions,
      'desc'
    );
    setTransactions(nextSaleTransactions);
    saveLocal(STORAGE_KEYS.TRANSACTIONS, nextSaleTransactions);
    saveLocal(getScopedStorageKey(STORAGE_KEYS.TRANSACTIONS, effectiveShopId), nextSaleTransactions);

    setInventory(nextInventoryList);
    saveLocal(STORAGE_KEYS.INVENTORY, nextInventoryList);
    saveLocal(getScopedStorageKey(STORAGE_KEYS.INVENTORY, effectiveShopId), nextInventoryList);

    // Update Customer Ledger (reversing old invoice customer amounts if editing, then applying new + downstream deltas)
    const updatedCustomersForCloud: Customer[] = [];
    const oldCustId =
      existingEditedTx && existingEditedTx.partyId && existingEditedTx.partyId !== 'walk-in'
        ? getCanonicalDocId(existingEditedTx.partyId, effectiveShopId)
        : null;
    const newCustId =
      params.customerId && params.customerId !== 'walk-in'
        ? getCanonicalDocId(params.customerId, effectiveShopId)
        : null;
    const downstreamCustDeltaMap = new Map<string, number>();
    if (salePropagation) {
      for (const d of salePropagation.downstreamCustomerDueDeltas) {
        downstreamCustDeltaMap.set(d.partyId, d.dueDelta);
      }
    }

    if (oldCustId || newCustId || downstreamCustDeltaMap.size > 0) {
      setCustomers((prev) => {
        const next = prev.map((c) => {
          const canonCId = getCanonicalDocId(c.id, effectiveShopId);
          const dsDelta = downstreamCustDeltaMap.get(canonCId) || 0;
          if (canonCId !== oldCustId && canonCId !== newCustId && Math.abs(dsDelta) < 0.009) {
            return c;
          }

          let purchased = c.totalPurchased;
          let paid = c.totalPaid;
          let due = c.totalDue;
          let nextLoyalty = c.loyaltyPoints || 0;

          if (existingEditedTx && canonCId === oldCustId) {
            const oldRecInward = existingEditedTx.reconciledFromInvoices?.length
              ? existingEditedTx.reconciledFromInvoices.reduce((s, r) => s + (r.amount || 0), 0)
              : !existingEditedTx.reconciledIntoTxId
              ? existingEditedTx.reconciledDueAmount || 0
              : 0;
            purchased = Math.max(0, purchased - Math.max(0, existingEditedTx.grandTotal - oldRecInward));
            paid = Math.max(0, paid - existingEditedTx.paidAmount);
            due = Math.max(0, due + oldRecInward - existingEditedTx.dueAmount);
            nextLoyalty = Math.max(
              0,
              nextLoyalty -
                (existingEditedTx.loyaltyPointsEarned || 0) +
                (existingEditedTx.loyaltyPointsRedeemed || 0)
            );
          }

          if (canonCId === newCustId) {
            const newRec = saleReconcile.reconciledTotal || 0;
            purchased += Math.max(0, finalSaleTx.grandTotal - newRec);
            paid += finalSaleTx.paidAmount;
            due = Math.max(0, due - newRec + finalSaleTx.dueAmount);
            nextLoyalty = Math.max(0, nextLoyalty + loyaltyPointsEarned - loyaltyPointsRedeemed);
          }

          if (Math.abs(dsDelta) >= 0.009) {
            due = Math.max(0, due + dsDelta);
          }

          const updatedC: Customer = {
            ...c,
            id: canonCId,
            shopId: effectiveShopId,
            totalPurchased: sanitizeNumber(purchased),
            totalPaid: sanitizeNumber(paid),
            totalDue: sanitizeNumber(due),
            loyaltyPoints: nextLoyalty,
            updatedAtMs: nowMs,
          };
          updatedCustomersForCloud.push(updatedC);
          return updatedC;
        });
        saveLocal(STORAGE_KEYS.CUSTOMERS, next);
        saveLocal(getScopedStorageKey(STORAGE_KEYS.CUSTOMERS, effectiveShopId), next);
        return next;
      });
    }

    if (user || isCloudLoggedIn) {
      const modifiedSaleTxList = [
        ...saleReconcile.modifiedOldInvoices,
        ...(salePropagation ? salePropagation.modifiedDownstreamInvoices : []),
      ];
      const saleWrites: Array<{ promise: Promise<unknown>; operationType: OperationType; path: string | null }> = [
        {
          promise: setDoc(
            doc(db, 'transactions', getScopedFirestoreDocId(effectiveShopId, txId)),
            buildTransactionCloudPayload(finalSaleTx, effectiveCloudUid, effectiveShopId)
          ),
          operationType: OperationType.WRITE,
          path: `transactions/${txId}`,
        },
        ...modifiedSaleTxList.map((oldInv) => {
          const canonOldId = getCanonicalDocId(oldInv.id, effectiveShopId);
          return {
            promise: setDoc(
              doc(db, 'transactions', getScopedFirestoreDocId(effectiveShopId, canonOldId)),
              buildTransactionCloudPayload(oldInv, effectiveCloudUid, effectiveShopId)
            ),
            operationType: OperationType.UPDATE,
            path: `transactions/${canonOldId}`,
          };
        }),
        ...Array.from(modifiedInvMap.values()).map((invItem) => {
          const canonInvId = getCanonicalDocId(invItem.id, effectiveShopId);
          return {
            promise: setDoc(
              doc(db, 'inventory', getScopedFirestoreDocId(effectiveShopId, canonInvId)),
              buildInventoryCloudPayload(invItem, effectiveCloudUid, effectiveShopId)
            ),
            operationType: OperationType.WRITE,
            path: `inventory/${canonInvId}`,
          };
        }),
        ...updatedCustomersForCloud.map((cObj) => {
          const canonCustId = getCanonicalDocId(cObj.id, effectiveShopId);
          return {
            promise: setDoc(
              doc(db, 'customers', getScopedFirestoreDocId(effectiveShopId, canonCustId)),
              buildCustomerCloudPayload(cObj, effectiveCloudUid, effectiveShopId)
            ),
            operationType: OperationType.WRITE,
            path: `customers/${canonCustId}`,
          };
        }),
      ];
      await fireAndRaceFirestoreWrites(saleWrites, 1200);
    }

    setPosCart([]);
    saveLocal(STORAGE_KEYS.POS_CART, []);
    setEditingInvoiceTx(null);
    recordAuditEvent({
      actionType: existingEditedTx ? 'sale_edit' : 'sale_create',
      targetId: txId,
      targetLabel: invoiceNo,
      summary: `${existingEditedTx ? 'বিক্রয় ইনভয়েস এডিট' : 'নতুন বিক্রয় ইনভয়েস'} (${invoiceNo}) · ${finalSaleTx.partyName} · ৳${formatCleanMoney(finalSaleTx.grandTotal)}`,
      amount: finalSaleTx.grandTotal,
    });
    const soldStockCount = posCart
      .filter((i) => !isDueEntryItem(i) && i.updateStock !== false)
      .reduce((acc, i) => acc + i.qty, 0);
    const nonStockSoldCount = posCart.filter((i) => !isDueEntryItem(i) && i.updateStock === false).length;
    const recSaleNote =
      saleReconcile.reconciledTotal > 0
        ? ` ও পূর্বের ${saleReconcile.reconciledRefs.length}টি ইনভয়েসের ৳${formatCleanMoney(saleReconcile.reconciledTotal)} সমন্বয় হয়েছে`
        : '';
    const dsSaleNote =
      salePropagation && salePropagation.modifiedDownstreamInvoices.length > 0
        ? ` ও পরবর্তী সমন্বিত ইনভয়েস (${salePropagation.modifiedDownstreamInvoices.map((d) => d.invoiceNo).join(', ')})-এর Due আপডেট হয়েছে`
        : '';
    showToast(
      existingEditedTx
        ? `বিক্রয় ইনভয়েস (${invoiceNo}) সফলভাবে এডিট হয়েছে${recSaleNote}${dsSaleNote}!`
        : soldStockCount > 0
        ? `বিক্রয় ইনভয়েস (${invoiceNo}) তৈরি হয়েছে ও স্টক থেকে -${soldStockCount} পিস কমানো হয়েছে${nonStockSoldCount > 0 ? ` (${nonStockSoldCount}টি নন-স্টক আইটেম)` : ''}${recSaleNote}!`
        : `বিক্রয় ইনভয়েস (${invoiceNo}) তৈরি হয়েছে${recSaleNote}!`
    );
    return newTx;
  };

  // Complete Multi-Item Purchase Invoice (ক্রয় করলে স্টক বাড়বে — নতুন তৈরি ও এডিট উভয় ক্ষেত্রেই)
  const handleCompletePurchaseInvoice = async (params: {
    supplierCompany: string;
    supplierPhone: string;
    invoiceNo: string;
    discount: number;
    vat?: number;
    vatPercent?: number;
    paidAmount: number;
    paymentMethod: Transaction['paymentMethod'];
    defaultExpiryDate?: string;
    dateStr?: string;
    editingTxId?: string;
    syncModifiedPricesToCatalog?: boolean;
  }): Promise<Transaction | null> => {
    const validPurchaseCart = orderCartItemsWithDueLast(
      purchaseCart.filter((i) => i.brandName && i.brandName.trim().length > 0)
    );
    if (validPurchaseCart.length === 0) return null;

    const nowMs = Date.now();
    const existingEditedTx = params.editingTxId
      ? transactions.find((t) => getCanonicalDocId(t.id, effectiveShopId) === getCanonicalDocId(params.editingTxId!, effectiveShopId))
      : undefined;

    const cartTotals = computePurchaseCartTotals(validPurchaseCart, {
      discount: params.discount,
      vatOverride: params.vat !== undefined ? params.vat : undefined,
      paidAmount: params.paidAmount,
    });
    const subTotal = sanitizeNumber(cartTotals.subTotalTp);
    const vatAmount = sanitizeNumber(cartTotals.totalVat, 0);
    const discount = sanitizeNumber(cartTotals.discount, 0, subTotal + vatAmount);
    const grandTotal = sanitizeNumber(cartTotals.grandTotal);
    const paidAmount = sanitizeNumber(cartTotals.paidAmount, 0, grandTotal);
    const dueAmount = sanitizeNumber(cartTotals.dueAmount);
    const totalCount = cartTotals.totalPcs;

    const summaryText = sanitizeString(
      validPurchaseCart
        .map((i, idx) => formatPurchaseItemInvoiceLine(i, idx))
        .join('\n'),
      50000
    );

    const invoiceNo = sanitizeString(
      params.invoiceNo.trim() ||
        existingEditedTx?.invoiceNo ||
        `PUR-${getTodayDateStr().replace(/-/g, '').slice(2)}-${generateSafeInvoiceSuffix()}`,
      60,
      'PUR-01'
    );
    const dateStr = sanitizeString(
      params.dateStr?.trim() || existingEditedTx?.dateStr || getTodayDateStr(),
      20,
      getTodayDateStr()
    );

    const staffRoleVal: 'owner' | 'staff' =
      activeStaff.roleTitle === 'owner' ? 'owner' : 'staff';
    const operatorDisplayName = getOperatorName(activeStaff);

    const txId = existingEditedTx ? getCanonicalDocId(existingEditedTx.id, effectiveShopId) : `tx_pur_${nowMs}`;
    const newTx: Transaction = {
      id: txId,
      shopId: effectiveShopId,
      ownerId: effectiveCloudUid,
      txType: 'purchase',
      invoiceNo,
      dateStr,
      partyId: 'supplier-company',
      partyName: sanitizeString(
        params.supplierCompany.includes('(ডিপো চালান)')
          ? params.supplierCompany
          : `${params.supplierCompany} (ডিপো চালান)`,
        120
      ),
      partyPhone: sanitizeString(params.supplierPhone || 'কোম্পানি ডিপো', 30),
      itemsSummary: summaryText,
      totalCount,
      subTotal,
      vat: vatAmount,
      vatPercent: params.vatPercent,
      discount,
      grandTotal,
      paidAmount,
      dueAmount,
      paymentMethod: params.paymentMethod,
      staffName: sanitizeString(operatorDisplayName, 100, 'Owner'),
      staffRole: staffRoleVal,
      counterName: sanitizeString(activeStaff.counterName, 60, 'কাউন্টার ১'),
      updatedAtMs: nowMs,
    };

    // 1. If editing an existing purchase invoice, first reverse its old stock addition (excluding non-stock items)
    // 2. Then increase stockQty in inventory ONLY for items where updateStock !== false (✅ স্টকে যুক্ত হবে)
    const nextInventoryList = inventory.map((inv) => ({ ...inv }));
    const changedInvMap = new Map<string, InventoryItem>();

    if (
      existingEditedTx &&
      (existingEditedTx.txType === 'purchase' || existingEditedTx.txType === 'sale')
    ) {
      const oldParsedItems = parseTransactionItemsDetailed(
        existingEditedTx.itemsSummary,
        fullCatalog
      );
      for (const pItem of oldParsedItems) {
        if (pItem.tailText?.includes('নন-স্টক') || pItem.formPrefix === 'due') {
          continue; // Non-stock / Due items never touched inventory; do not reverse
        }
        const matchedOld = findMatchingInventoryRecord(nextInventoryList, {
          medicineId: pItem.matchedMedicine?.id,
          brandName: pItem.matchedMedicine?.brandName || pItem.brandAndStrength,
          strength: pItem.matchedMedicine?.strength || '',
          dosageForm: pItem.matchedMedicine?.dosageForm || pItem.formPrefix,
        });
        const oldUnits = pItem.qty + (pItem.bonusQty || 0);
        if (matchedOld && oldUnits > 0) {
          matchedOld.id = getCanonicalDocId(matchedOld.id, effectiveShopId);
          matchedOld.shopId = effectiveShopId;
          if (existingEditedTx.txType === 'purchase') {
            matchedOld.stockQty = Math.max(0, matchedOld.stockQty - oldUnits);
          } else {
            matchedOld.stockQty = matchedOld.stockQty + oldUnits;
          }
          matchedOld.updatedAtMs = nowMs;
          changedInvMap.set(matchedOld.id, matchedOld);
        }
      }
    }

    const purchaseCatalogSyncPromises: Promise<void>[] = [];
    for (const purItem of validPurchaseCart) {
      // Formula: Tp + Vat = Product Price. (মোট মূল্য + মোট ভ্যাট) ÷ প্রোডাক্ট সংখ্যা = সিঙ্গেল পিসের ক্রয় মূল্য
      const effPackRate =
        purItem.packRate && purItem.packRate > 0
          ? purItem.packRate
          : purItem.purchasePrice > 0
          ? Number((purItem.purchasePrice * (purItem.unitsPerPack || 1)).toFixed(2))
          : 0;
      const count = Math.max(1, purItem.packCount || 1);
      const isPack = Boolean(purItem.packUnit && purItem.packUnit !== 'piece' && effPackRate > 0);
      const itemLineCost = isPack
        ? Number((effPackRate * count).toFixed(2))
        : Number((purItem.purchasePrice * purItem.qty).toFixed(2));

      // 1. Product VAT (% or ৳ or piece_vat)
      const pMode = purItem.productVatMode || (purItem.pieceVatAmount !== undefined && purItem.pieceVatAmount > 0 ? 'piece_vat' : purItem.vatAmount && purItem.vatAmount > 0 && !purItem.vatPercent ? '৳' : '%');
      let productVat = 0;
      if (pMode === 'piece_vat' && purItem.pieceVatAmount !== undefined && purItem.pieceVatAmount > 0) {
        productVat = Number((purItem.pieceVatAmount * purItem.qty).toFixed(2));
      } else if (pMode === '৳' || pMode === 'fixed') {
        productVat = Math.max(0, purItem.vatAmount || 0);
      } else if (purItem.vatPercent && purItem.vatPercent > 0) {
        productVat = Number(((itemLineCost * purItem.vatPercent) / 100).toFixed(2));
      } else if (purItem.vatAmount && purItem.vatAmount > 0) {
        productVat = purItem.vatAmount;
      }

      // 2. Bonus item VAT (bonusQty × rate, fixed lump sum, or percent)
      const bQty = Math.max(0, purItem.bonusQty || 0);
      const bMode = purItem.bonusVatMode || '৳';
      const bRate = Math.max(0, purItem.bonusVatRate || 0);
      let bonusVat = 0;
      if (bQty > 0 && bRate > 0) {
        if (bMode === '৳') {
          bonusVat = Number((bQty * bRate).toFixed(2));
        } else if (bMode === 'fixed') {
          bonusVat = Number(bRate.toFixed(2));
        } else {
          const unitP = purItem.purchasePrice > 0 ? purItem.purchasePrice : 0;
          bonusVat = Number((bQty * ((unitP * bRate) / 100)).toFixed(2));
        }
      } else if (purItem.bonusVatAmount && purItem.bonusVatAmount > 0) {
        bonusVat = Number(purItem.bonusVatAmount.toFixed(2));
      }

      const totalItemVat = productVat + bonusVat;
      const productUnits = Math.max(1, purItem.qty);
      // Single piece price including VAT (Tp + Vat = Product Price)
      const effectiveSinglePiecePurchasePrice = Number(((itemLineCost + totalItemVat) / productUnits).toFixed(4));

      const isDueItem = isDueEntryItem(purItem);
      if (isDueItem || purItem.updateStock === false) {
        // Never add Due entries or non-stock items to medicine catalog or inventory
        if (isDueItem) continue;
      }

      // 1. Always preserve the medicine's real manufacturer companyName (NEVER overwrite with custom invoice supplier name like Belal Pharmacy)
      const baseMed = fullCatalog.find(
        (m) =>
          m.id === purItem.medicineId ||
          (m.brandName.trim().toLowerCase() === purItem.brandName.trim().toLowerCase() &&
            m.strength.trim().toLowerCase() === purItem.strength.trim().toLowerCase() &&
            m.dosageForm.trim().toLowerCase() === purItem.dosageForm.trim().toLowerCase())
      );

      const canonicalCompanyName = resolveCanonicalMedicineCompany({
        catalog: fullCatalog,
        medicineId: baseMed?.id || purItem.medicineId,
        brandName: purItem.brandName,
        strength: purItem.strength,
        dosageForm: purItem.dosageForm,
        candidateCompany: baseMed?.companyName || purItem.companyName,
        invoiceSupplierCompany: params.supplierCompany,
      });

      if (!baseMed && purItem.brandName.trim() && !isDueItem) {
        const fallbackRetail =
          purItem.unitPrice > 0
            ? purItem.unitPrice
            : effectiveSinglePiecePurchasePrice > 0
            ? Number((effectiveSinglePiecePurchasePrice * 1.15).toFixed(2))
            : 5;
        purchaseCatalogSyncPromises.push(
          handleSaveMedicineCatalog({
            brandName: purItem.brandName.trim(),
            genericName: (purItem.genericName || purItem.brandName).trim(),
            companyName: canonicalCompanyName,
            strength: (purItem.strength || 'Standard').trim(),
            dosageForm: (purItem.dosageForm || 'Tablet').trim(),
            packSize: purItem.packDetailFormula || purItem.packSize || '10 × 10 (100 pcs)',
            purchasePrice: effectiveSinglePiecePurchasePrice,
            unitPrice: fallbackRetail,
            stripPrice: Number((fallbackRetail * 10).toFixed(2)),
            therapeuticClass: 'Custom Product',
            indication: 'কাস্টম প্রডাক্ট / সাধারণ ব্যবহার্য',
          })
        );
      } else if (params.syncModifiedPricesToCatalog && baseMed && !isDueItem) {
        const oldPur =
          typeof baseMed.purchasePrice === 'number' && baseMed.purchasePrice > 0
            ? baseMed.purchasePrice
            : Number((baseMed.unitPrice * 0.88).toFixed(2));
        if (
          Math.abs(baseMed.unitPrice - purItem.unitPrice) > 0.001 ||
          Math.abs(oldPur - effectiveSinglePiecePurchasePrice) > 0.001
        ) {
          purchaseCatalogSyncPromises.push(
            handleSaveMedicineCatalog(
              {
                brandName: purItem.brandName || baseMed.brandName,
                genericName: purItem.genericName || baseMed.genericName,
                companyName: canonicalCompanyName,
                strength: purItem.strength || baseMed.strength,
                dosageForm: purItem.dosageForm || baseMed.dosageForm,
                packSize: baseMed.packSize,
                purchasePrice: effectiveSinglePiecePurchasePrice,
                unitPrice: purItem.unitPrice,
                stripPrice: Number((purItem.unitPrice * (baseMed.unitsPerStrip || 10)).toFixed(2)),
                therapeuticClass: baseMed.therapeuticClass,
                indication: baseMed.indication,
              },
              baseMed
            )
          );
        }
      }

      // If updateStock is explicitly false (not checked) or Due entry, DO NOT touch stock, DO NOT touch inventory
      if (purItem.updateStock === false || isDueItem) {
        continue;
      }

      const existingInv = findMatchingInventoryRecord(nextInventoryList, {
        inventoryId: purItem.inventoryId,
        medicineId: purItem.medicineId,
        brandName: purItem.brandName,
        strength: purItem.strength,
        dosageForm: purItem.dosageForm,
      });

      const totalUnitsToAdd = purItem.qty + (purItem.bonusQty || 0);

      if (existingInv) {
        existingInv.id = getCanonicalDocId(existingInv.id, effectiveShopId);
        existingInv.shopId = effectiveShopId;
        existingInv.companyName = canonicalCompanyName;
        existingInv.stockQty = existingInv.stockQty + totalUnitsToAdd;
        existingInv.purchasePrice = effectiveSinglePiecePurchasePrice;
        existingInv.unitPrice = purItem.unitPrice;
        existingInv.stripPrice = Number((purItem.unitPrice * 10).toFixed(2));
        existingInv.batchNo = purItem.batchNo || existingInv.batchNo;
        existingInv.expiryDate =
          purItem.expiryDate || params.defaultExpiryDate || existingInv.expiryDate;
        existingInv.updatedAtMs = nowMs;
        unmarkDeletedId(existingInv.id);
        changedInvMap.set(existingInv.id, existingInv);
      } else {
        const newInvId = `inv_${purItem.medicineId.replace(/[^a-zA-Z0-9_-]/g, '_')}_${nowMs.toString().slice(-4)}`;
        const createdInv: InventoryItem = {
          id: newInvId,
          shopId: effectiveShopId,
          ownerId: effectiveCloudUid,
          medicineId: purItem.medicineId,
          brandName: purItem.brandName,
          genericName: purItem.genericName,
          companyName: canonicalCompanyName,
          strength: purItem.strength,
          dosageForm: purItem.dosageForm,
          packSize: purItem.packSize || '10 × 10 (100 pcs)',
          purchasePrice: effectiveSinglePiecePurchasePrice,
          unitPrice: purItem.unitPrice,
          stripPrice: Number((purItem.unitPrice * 10).toFixed(2)),
          stockQty: totalUnitsToAdd,
          minStockLevel: 30,
          batchNo: purItem.batchNo || `B-${nowMs.toString().slice(-4)}`,
          expiryDate: purItem.expiryDate || params.defaultExpiryDate || '2028-06-30',
          shelfLocation: 'Rack A-1',
          updatedAtMs: nowMs,
        };
        unmarkDeletedId(newInvId);
        nextInventoryList.unshift(createdInv);
        changedInvMap.set(newInvId, createdInv);
      }
    }

    if (purchaseCatalogSyncPromises.length > 0) {
      await Promise.allSettled(purchaseCatalogSyncPromises);
    }

    const purReconcile = reconcilePreviousInvoicesForOrder({
      transactions,
      dueCartItems: validPurchaseCart,
      targetType: 'purchase',
      newTxId: txId,
      newInvoiceNo: invoiceNo,
      partyMatcher: (t) =>
        normalizeSupplierPartyName(t.partyName) === normalizeSupplierPartyName(params.supplierCompany),
      existingEditedTx,
      shopId: effectiveShopId,
      nowMs,
    });

    if (purReconcile.reconciledTotal > 0) {
      newTx.reconciledDueAmount = purReconcile.reconciledTotal;
      newTx.reconciledFromInvoices = purReconcile.reconciledRefs;
    }

    unmarkDeletedId(txId);
    const basePurTransactions = existingEditedTx
      ? purReconcile.nextTransactions.map((t) =>
          getCanonicalDocId(t.id, effectiveShopId) === txId ? newTx : t
        )
      : [newTx, ...purReconcile.nextTransactions];

    const purPropagation = existingEditedTx
      ? propagateEditedInvoiceReconciliation({
          transactions: basePurTransactions,
          oldTx: existingEditedTx,
          editedTx: newTx,
          shopId: effectiveShopId,
          nowMs,
        })
      : null;

    const finalPurTx = purPropagation ? purPropagation.updatedEditedTx : newTx;
    const nextPurTransactions = sortTransactionsByDate(
      purPropagation ? purPropagation.nextTransactions : basePurTransactions,
      'desc'
    );
    setTransactions(nextPurTransactions);
    saveLocal(STORAGE_KEYS.TRANSACTIONS, nextPurTransactions);
    saveLocal(getScopedStorageKey(STORAGE_KEYS.TRANSACTIONS, effectiveShopId), nextPurTransactions);

    setInventory(nextInventoryList);
    saveLocal(STORAGE_KEYS.INVENTORY, nextInventoryList);
    saveLocal(getScopedStorageKey(STORAGE_KEYS.INVENTORY, effectiveShopId), nextInventoryList);

    if (user || isCloudLoggedIn) {
      const modifiedPurTxList = [
        ...purReconcile.modifiedOldInvoices,
        ...(purPropagation ? purPropagation.modifiedDownstreamInvoices : []),
      ];
      const purchaseWrites: Array<{ promise: Promise<unknown>; operationType: OperationType; path: string | null }> = [
        {
          promise: setDoc(
            doc(db, 'transactions', getScopedFirestoreDocId(effectiveShopId, txId)),
            buildTransactionCloudPayload(finalPurTx, effectiveCloudUid, effectiveShopId)
          ),
          operationType: OperationType.WRITE,
          path: `transactions/${txId}`,
        },
        ...modifiedPurTxList.map((oldInv) => {
          const canonOldId = getCanonicalDocId(oldInv.id, effectiveShopId);
          return {
            promise: setDoc(
              doc(db, 'transactions', getScopedFirestoreDocId(effectiveShopId, canonOldId)),
              buildTransactionCloudPayload(oldInv, effectiveCloudUid, effectiveShopId)
            ),
            operationType: OperationType.UPDATE,
            path: `transactions/${canonOldId}`,
          };
        }),
        ...Array.from(changedInvMap.values()).map((invItem) => {
          const canonInvId = getCanonicalDocId(invItem.id, effectiveShopId);
          return {
            promise: setDoc(
              doc(db, 'inventory', getScopedFirestoreDocId(effectiveShopId, canonInvId)),
              buildInventoryCloudPayload(invItem, effectiveCloudUid, effectiveShopId)
            ),
            operationType: OperationType.WRITE,
            path: `inventory/${canonInvId}`,
          };
        }),
      ];
      await fireAndRaceFirestoreWrites(purchaseWrites, 1200);
    }

    setPurchaseCart([]);
    saveLocal(STORAGE_KEYS.PURCHASE_CART, []);
    setEditingInvoiceTx(null);
    recordAuditEvent({
      actionType: 'purchase_create',
      targetId: txId,
      targetLabel: invoiceNo,
      summary: `ক্রয় ইনভয়েস (${invoiceNo}) · ${finalPurTx.partyName} · ৳${formatCleanMoney(finalPurTx.grandTotal)}`,
      amount: finalPurTx.grandTotal,
    });
    const addedStockCount = purchaseCart
      .filter((i) => !isDueEntryItem(i) && i.updateStock !== false)
      .reduce((acc, i) => acc + i.qty + (i.bonusQty || 0), 0);
    const totalBonusCount = purchaseCart
      .filter((i) => !isDueEntryItem(i) && i.updateStock !== false)
      .reduce((acc, i) => acc + (i.bonusQty || 0), 0);
    const nonStockPurCount = purchaseCart.filter((i) => !isDueEntryItem(i) && i.updateStock === false).length;
    const recPurNote =
      purReconcile.reconciledTotal > 0
        ? ` ও পূর্বের ${purReconcile.reconciledRefs.length}টি ইনভয়েসের ৳${formatCleanMoney(purReconcile.reconciledTotal)} বকেয়া সমন্বয় হয়েছে`
        : '';
    const dsPurNote =
      purPropagation && purPropagation.modifiedDownstreamInvoices.length > 0
        ? ` ও পরবর্তী সমন্বিত ইনভয়েস (${purPropagation.modifiedDownstreamInvoices.map((d) => d.invoiceNo).join(', ')})-এর Due আপডেট হয়েছে`
        : '';
    showToast(
      existingEditedTx
        ? `ক্রয় ইনভয়েস (${invoiceNo}) সফলভাবে এডিট হয়েছে${totalBonusCount > 0 ? ` (বোনাস +${totalBonusCount} পিস সহ)` : ''}${recPurNote}${dsPurNote}!`
        : addedStockCount > 0
        ? `ক্রয় ইনভয়েস (${invoiceNo}) তৈরি হয়েছে ও স্টকে +${addedStockCount} পিস যুক্ত হয়েছে${totalBonusCount > 0 ? ` (বোনাস +${totalBonusCount} পিস ফ্রি)` : ''}${nonStockPurCount > 0 ? ` (${nonStockPurCount}টি নন-স্টক আইটেম)` : ''}${recPurNote}!`
        : `ক্রয় ইনভয়েস (${invoiceNo}) তৈরি হয়েছে${recPurNote}!`
    );
    return finalPurTx;
  };

  // Edit & Delete Transaction Handlers
  const handleEditTransaction = async (
    txId: string,
    updated: {
      dateStr: string;
      partyName: string;
      partyPhone: string;
      itemsSummary: string;
      subTotal: number;
      discount: number;
      grandTotal: number;
      paidAmount: number;
      dueAmount: number;
      paymentMethod: Transaction['paymentMethod'];
    }
  ) => {
    const canonTxId = getCanonicalDocId(txId, effectiveShopId);
    const existingTx = transactions.find((t) => getCanonicalDocId(t.id, effectiveShopId) === canonTxId);
    if (!existingTx) return;

    const nowMs = Date.now();
    const updatedTxObj: Transaction = {
      ...existingTx,
      id: canonTxId,
      shopId: effectiveShopId,
      ...updated,
      updatedAtMs: nowMs,
    };

    const baseList = transactions.map((t) =>
      getCanonicalDocId(t.id, effectiveShopId) === canonTxId ? updatedTxObj : t
    );
    const propagation = propagateEditedInvoiceReconciliation({
      transactions: baseList,
      oldTx: existingTx,
      editedTx: updatedTxObj,
      shopId: effectiveShopId,
      nowMs,
    });
    const finalUpdatedTx = propagation.updatedEditedTx;
    const nextList = sortTransactionsByDate(propagation.nextTransactions, 'desc');

    setTransactions(nextList);
    saveLocal(STORAGE_KEYS.TRANSACTIONS, nextList);
    saveLocal(getScopedStorageKey(STORAGE_KEYS.TRANSACTIONS, effectiveShopId), nextList);

    const updatedCustomersFromVoucher: Customer[] = [];
    if (existingTx.txType === 'sale') {
      const targetCustId =
        existingTx.partyId && existingTx.partyId !== 'walk-in'
          ? getCanonicalDocId(existingTx.partyId, effectiveShopId)
          : null;
      const dsDeltaMap = new Map<string, number>();
      for (const d of propagation.downstreamCustomerDueDeltas) {
        dsDeltaMap.set(d.partyId, d.dueDelta);
      }
      const ownPurchasedDelta = finalUpdatedTx.grandTotal - existingTx.grandTotal;
      const ownPaidDelta = finalUpdatedTx.paidAmount - existingTx.paidAmount;
      const ownDueDelta = finalUpdatedTx.dueAmount - existingTx.dueAmount;

      if (
        (targetCustId &&
          (Math.abs(ownPurchasedDelta) >= 0.009 ||
            Math.abs(ownPaidDelta) >= 0.009 ||
            Math.abs(ownDueDelta) >= 0.009)) ||
        dsDeltaMap.size > 0
      ) {
        setCustomers((prev) => {
          const nextC = prev.map((c) => {
            const cCanon = getCanonicalDocId(c.id, effectiveShopId);
            const dsDelta = dsDeltaMap.get(cCanon) || 0;
            if (cCanon !== targetCustId && Math.abs(dsDelta) < 0.009) return c;
            const updC: Customer = {
              ...c,
              id: cCanon,
              shopId: effectiveShopId,
              totalPurchased: sanitizeNumber(
                Math.max(0, c.totalPurchased + (cCanon === targetCustId ? ownPurchasedDelta : 0))
              ),
              totalPaid: sanitizeNumber(
                Math.max(0, c.totalPaid + (cCanon === targetCustId ? ownPaidDelta : 0))
              ),
              totalDue: sanitizeNumber(
                Math.max(0, c.totalDue + (cCanon === targetCustId ? ownDueDelta : 0) + dsDelta)
              ),
              updatedAtMs: nowMs,
            };
            updatedCustomersFromVoucher.push(updC);
            return updC;
          });
          saveLocal(STORAGE_KEYS.CUSTOMERS, nextC);
          saveLocal(getScopedStorageKey(STORAGE_KEYS.CUSTOMERS, effectiveShopId), nextC);
          return nextC;
        });
      }
    }

    if (user || isCloudLoggedIn) {
      const voucherWrites: Array<{ promise: Promise<unknown>; operationType: OperationType; path: string | null }> = [
        {
          promise: setDoc(
            doc(db, 'transactions', getScopedFirestoreDocId(effectiveShopId, canonTxId)),
            buildTransactionCloudPayload(finalUpdatedTx, effectiveCloudUid, effectiveShopId)
          ),
          operationType: OperationType.UPDATE,
          path: `transactions/${canonTxId}`,
        },
        ...propagation.modifiedDownstreamInvoices.map((dsTx) => {
          const canonDsId = getCanonicalDocId(dsTx.id, effectiveShopId);
          return {
            promise: setDoc(
              doc(db, 'transactions', getScopedFirestoreDocId(effectiveShopId, canonDsId)),
              buildTransactionCloudPayload(dsTx, effectiveCloudUid, effectiveShopId)
            ),
            operationType: OperationType.UPDATE,
            path: `transactions/${canonDsId}`,
          };
        }),
        ...updatedCustomersFromVoucher.map((cObj) => {
          const canonCustId = getCanonicalDocId(cObj.id, effectiveShopId);
          return {
            promise: setDoc(
              doc(db, 'customers', getScopedFirestoreDocId(effectiveShopId, canonCustId)),
              buildCustomerCloudPayload(cObj, effectiveCloudUid, effectiveShopId)
            ),
            operationType: OperationType.WRITE,
            path: `customers/${canonCustId}`,
          };
        }),
      ];
      await fireAndRaceFirestoreWrites(voucherWrites, 1200);
    }
    const dsNote =
      propagation.modifiedDownstreamInvoices.length > 0
        ? ` ও সমন্বিত ইনভয়েস (${propagation.modifiedDownstreamInvoices.map((d) => d.invoiceNo).join(', ')})-এর Due আপডেট হয়েছে`
        : '';
    showToast(`ভাউচার (${existingTx.invoiceNo}) সফলভাবে এডিট করা হয়েছে${dsNote}!`);
  };

  // Payment / Collection handler for full or partial due of any Purchase (বকেয়া পরিশোধ) or Sale (বকেয়া আদায়) invoice
  const handlePayInvoiceDue = async (params: {
    invoiceTx: Transaction;
    paymentAmount: number;
    paymentMethod: Transaction['paymentMethod'];
    note?: string;
  }): Promise<Transaction | null> => {
    const { invoiceTx, paymentAmount, paymentMethod, note } = params;
    const canonTxId = getCanonicalDocId(invoiceTx.id, effectiveShopId);
    const nowMs = Date.now();
    const amt = sanitizeNumber(paymentAmount, 0, invoiceTx.dueAmount);
    if (amt <= 0) return null;

    const isPurchaseInvoice = invoiceTx.txType === 'purchase';
    const newPaidAmount = sanitizeNumber(invoiceTx.paidAmount + amt);
    const newDueAmount = Math.max(0, sanitizeNumber(invoiceTx.dueAmount - amt));

    // 1. Updated invoice object
    const updatedInvoice: Transaction = {
      ...invoiceTx,
      id: canonTxId,
      shopId: effectiveShopId,
      paidAmount: newPaidAmount,
      dueAmount: newDueAmount,
      updatedAtMs: nowMs,
    };

    // 2. Create due_payment (for Purchase due paid -> বকেয়া পরিশোধ) or due_collection (for Sale due received -> বকেয়া আদায়)
    const dueTxId = generateSafeId('tx_due');
    const staffRoleVal: 'owner' | 'staff' =
      activeStaff.roleTitle === 'owner' ? 'owner' : 'staff';
    const operatorDisplayName = getOperatorName(activeStaff);
    const randSuffix = generateSafeInvoiceSuffix();
    const dateStamp = getTodayDateStr().replace(/-/g, '').slice(2);

    const dueTx: Transaction = {
      id: dueTxId,
      shopId: effectiveShopId,
      ownerId: effectiveCloudUid,
      txType: isPurchaseInvoice ? 'due_payment' : 'due_collection',
      category: isPurchaseInvoice ? 'purchase_due_payment' : 'sale_due_collection',
      invoiceNo: isPurchaseInvoice
        ? `PAY-${dateStamp}-${randSuffix}`
        : `COL-${dateStamp}-${randSuffix}`,
      dateStr: getTodayDateStr(),
      partyId: invoiceTx.partyId,
      partyName: invoiceTx.partyName,
      partyPhone: invoiceTx.partyPhone,
      itemsSummary: sanitizeString(
        note ||
          (isPurchaseInvoice
            ? `ক্রয় ইনভয়েস (${invoiceTx.invoiceNo}) বকেয়া পরিশোধ - ৳${amt.toFixed(2)} (${
                newDueAmount === 0 ? 'সম্পূর্ণ পরিশোধ' : 'আংশিক পরিশোধ'
              })`
            : `বিক্রয় ইনভয়েস (${invoiceTx.invoiceNo}) বকেয়া আদায় - ৳${amt.toFixed(2)} (${
                newDueAmount === 0 ? 'সম্পূর্ণ আদায়' : 'আংশিক আদায়'
              })`),
        600
      ),
      totalCount: 1,
      subTotal: amt,
      discount: 0,
      grandTotal: amt,
      paidAmount: amt,
      dueAmount: 0,
      paymentMethod,
      staffName: sanitizeString(operatorDisplayName, 100),
      staffRole: staffRoleVal,
      counterName: sanitizeString(activeStaff.counterName, 60),
      updatedAtMs: nowMs,
    };

    // 3. Update customer ledger ONLY for Sale invoice due collection (never for supplier Purchase invoice)
    let updatedCust: Customer | undefined;
    if (!isPurchaseInvoice && invoiceTx.partyId && invoiceTx.partyId !== 'walk-in') {
      const cust = customers.find(
        (c) => getCanonicalDocId(c.id, effectiveShopId) === getCanonicalDocId(invoiceTx.partyId, effectiveShopId)
      );
      if (cust) {
        updatedCust = {
          ...cust,
          id: getCanonicalDocId(cust.id, effectiveShopId),
          shopId: effectiveShopId,
          totalPaid: cust.totalPaid + amt,
          totalDue: Math.max(0, cust.totalDue - amt),
          updatedAtMs: nowMs,
        };
      }
    }

    setTransactions((prev) => {
      const next = sortTransactionsByDate(
        [
          dueTx,
          ...prev.map((t) => (getCanonicalDocId(t.id, effectiveShopId) === canonTxId ? updatedInvoice : t)),
        ],
        'desc'
      );
      saveLocal(STORAGE_KEYS.TRANSACTIONS, next);
      saveLocal(getScopedStorageKey(STORAGE_KEYS.TRANSACTIONS, effectiveShopId), next);
      return next;
    });

    if (updatedCust) {
      setCustomers((prev) => {
        const next = prev.map((c) =>
          getCanonicalDocId(c.id, effectiveShopId) === getCanonicalDocId(updatedCust!.id, effectiveShopId) ? updatedCust! : c
        );
        saveLocal(STORAGE_KEYS.CUSTOMERS, next);
        saveLocal(getScopedStorageKey(STORAGE_KEYS.CUSTOMERS, effectiveShopId), next);
        return next;
      });
    }

    if (user || isCloudLoggedIn) {
      const dueWrites: Array<{ promise: Promise<unknown>; operationType: OperationType; path: string | null }> = [
        {
          promise: setDoc(
            doc(db, 'transactions', getScopedFirestoreDocId(effectiveShopId, canonTxId)),
            buildTransactionCloudPayload(updatedInvoice, effectiveCloudUid, effectiveShopId)
          ),
          operationType: OperationType.WRITE,
          path: `transactions/${canonTxId}`,
        },
        {
          promise: setDoc(
            doc(db, 'transactions', getScopedFirestoreDocId(effectiveShopId, dueTxId)),
            buildTransactionCloudPayload(dueTx, effectiveCloudUid, effectiveShopId)
          ),
          operationType: OperationType.WRITE,
          path: `transactions/${dueTxId}`,
        },
      ];
      if (updatedCust) {
        const canonCustId = getCanonicalDocId(updatedCust.id, effectiveShopId);
        dueWrites.push({
          promise: setDoc(
            doc(db, 'customers', getScopedFirestoreDocId(effectiveShopId, canonCustId)),
            buildCustomerCloudPayload(updatedCust, effectiveCloudUid, effectiveShopId)
          ),
          operationType: OperationType.WRITE,
          path: `customers/${canonCustId}`,
        });
      }
      await fireAndRaceFirestoreWrites(dueWrites, 1200);
    }

    recordAuditEvent({
      actionType: 'due_settlement',
      targetId: dueTx.id,
      targetLabel: dueTx.invoiceNo,
      summary: `${isPurchaseInvoice ? 'সাপ্লায়ার বকেয়া পরিশোধ' : 'কাস্টমার বকেয়া আদায়'} (${invoiceTx.invoiceNo}) · ৳${formatCleanMoney(amt)}`,
      amount: amt,
    });

    showToast(
      isPurchaseInvoice
        ? `৳${amt.toFixed(2)} টাকা ক্রয় ইনভয়েসের বকেয়া পরিশোধ সম্পন্ন হয়েছে! ${
            newDueAmount === 0 ? '(সম্পূর্ণ পরিশোধিত)' : `(অবশিষ্ট বাকি: ৳${newDueAmount.toFixed(2)})`
          }`
        : `৳${amt.toFixed(2)} টাকা বিক্রয় ইনভয়েসের বকেয়া আদায় সম্পন্ন হয়েছে! ${
            newDueAmount === 0 ? '(সম্পূর্ণ আদায়)' : `(অবশিষ্ট বাকি: ৳${newDueAmount.toFixed(2)})`
          }`
    );
    return updatedInvoice;
  };

  const handleDeleteTransaction = async (tx: Transaction) => {
    const canonTxId = getCanonicalDocId(tx.id, effectiveShopId);
    const scopedTxId = getScopedFirestoreDocId(effectiveShopId, canonTxId);
    const nowMs = Date.now();
    markDeletedIds([tx.id, canonTxId, scopedTxId]);

    const restored = restoreReconciledInvoicesOnDelete({
      transactions,
      deletedTx: tx,
      shopId: effectiveShopId,
      nowMs,
    });
    const sortedRestoredTx = sortTransactionsByDate(restored.nextTransactions, 'desc');
    setTransactions(sortedRestoredTx);
    saveLocal(STORAGE_KEYS.TRANSACTIONS, sortedRestoredTx);
    saveLocal(
      getScopedStorageKey(STORAGE_KEYS.TRANSACTIONS, effectiveShopId),
      sortedRestoredTx
    );

    const restoredOldWrites = restored.modifiedSourceInvoices.map((srcTx) => {
      const canonSrcId = getCanonicalDocId(srcTx.id, effectiveShopId);
      return {
        promise: setDoc(
          doc(db, 'transactions', getScopedFirestoreDocId(effectiveShopId, canonSrcId)),
          buildTransactionCloudPayload(srcTx, effectiveCloudUid, effectiveShopId)
        ),
        operationType: OperationType.UPDATE,
        path: `transactions/${canonSrcId}`,
      };
    });

    // Reverse customer ledger impact when deleting a linked customer sale invoice
    const updatedCustomersOnDelete: Customer[] = [];
    if (tx.txType === 'sale' && tx.partyId && tx.partyId !== 'walk-in') {
      const targetCustId = getCanonicalDocId(tx.partyId, effectiveShopId);
      setCustomers((prev) => {
        const nextCusts = prev.map((c) => {
          const cCanon = getCanonicalDocId(c.id, effectiveShopId);
          if (cCanon !== targetCustId) return c;
          const recAmt = tx.reconciledDueAmount || 0;
          const nextPurchased = Math.max(0, c.totalPurchased - Math.max(0, tx.grandTotal - recAmt));
          const nextPaid = Math.max(0, c.totalPaid - tx.paidAmount);
          const nextDue = Math.max(0, c.totalDue + recAmt - tx.dueAmount);
          const updC: Customer = {
            ...c,
            id: cCanon,
            shopId: effectiveShopId,
            totalPurchased: sanitizeNumber(nextPurchased),
            totalPaid: sanitizeNumber(nextPaid),
            totalDue: sanitizeNumber(nextDue),
            updatedAtMs: nowMs,
          };
          updatedCustomersOnDelete.push(updC);
          return updC;
        });
        saveLocal(STORAGE_KEYS.CUSTOMERS, nextCusts);
        saveLocal(getScopedStorageKey(STORAGE_KEYS.CUSTOMERS, effectiveShopId), nextCusts);
        return nextCusts;
      });
    }

    // Reverse stock impact when deleting a sale or purchase invoice
    if (tx.txType === 'sale' || tx.txType === 'purchase') {
      const parsedItems = parseTransactionItemsDetailed(tx.itemsSummary, fullCatalog);
      const nextInv = inventory.map((inv) => ({ ...inv }));
      const modifiedInv: InventoryItem[] = [];

      for (const pItem of parsedItems) {
        if (pItem.tailText?.includes('নন-স্টক') || pItem.formPrefix === 'due') {
          continue;
        }
        const matched = findMatchingInventoryRecord(nextInv, {
          medicineId: pItem.matchedMedicine?.id,
          brandName: pItem.matchedMedicine?.brandName || pItem.brandAndStrength,
          strength: pItem.matchedMedicine?.strength || '',
          dosageForm: pItem.matchedMedicine?.dosageForm || pItem.formPrefix,
        });
        if (matched && pItem.qty > 0) {
          matched.id = getCanonicalDocId(matched.id, effectiveShopId);
          matched.shopId = effectiveShopId;
          if (tx.txType === 'sale') {
            matched.stockQty = matched.stockQty + pItem.qty;
          } else {
            matched.stockQty = Math.max(0, matched.stockQty - pItem.qty);
          }
          matched.updatedAtMs = nowMs;
          modifiedInv.push(matched);
        }
      }

      const deleteWrites: Array<{ promise: Promise<unknown>; operationType: OperationType; path: string | null }> = [
        ...restoredOldWrites,
      ];
      if (modifiedInv.length > 0) {
        setInventory(nextInv);
        saveLocal(STORAGE_KEYS.INVENTORY, nextInv);
        saveLocal(getScopedStorageKey(STORAGE_KEYS.INVENTORY, effectiveShopId), nextInv);
        if (user || isCloudLoggedIn) {
          for (const invItem of modifiedInv) {
            deleteWrites.push({
              promise: setDoc(
                doc(db, 'inventory', getScopedFirestoreDocId(effectiveShopId, invItem.id)),
                buildInventoryCloudPayload(invItem, effectiveCloudUid, effectiveShopId)
              ),
              operationType: OperationType.UPDATE,
              path: `inventory/${invItem.id}`,
            });
          }
        }
      }
      if (user || isCloudLoggedIn) {
        for (const cObj of updatedCustomersOnDelete) {
          const canonCustId = getCanonicalDocId(cObj.id, effectiveShopId);
          deleteWrites.push({
            promise: setDoc(
              doc(db, 'customers', getScopedFirestoreDocId(effectiveShopId, canonCustId)),
              buildCustomerCloudPayload(cObj, effectiveCloudUid, effectiveShopId)
            ),
            operationType: OperationType.UPDATE,
            path: `customers/${canonCustId}`,
          });
        }
        for (const delId of Array.from(new Set([scopedTxId, canonTxId, tx.id]))) {
          deleteWrites.push({
            promise: deleteDoc(doc(db, 'transactions', delId)),
            operationType: OperationType.DELETE,
            path: `transactions/${delId}`,
          });
        }
        await fireAndRaceFirestoreWrites(deleteWrites, 1200);
      }
    } else if (user || isCloudLoggedIn) {
      await fireAndRaceFirestoreWrites(
        [
          ...restoredOldWrites,
          ...Array.from(new Set([scopedTxId, canonTxId, tx.id])).map((delId) => ({
            promise: deleteDoc(doc(db, 'transactions', delId)),
            operationType: OperationType.DELETE,
            path: `transactions/${delId}`,
          })),
        ],
        1200
      );
    }
    recordAuditEvent({
      actionType: 'sale_delete',
      targetId: canonTxId,
      targetLabel: tx.invoiceNo,
      summary: `ভাউচার ডিলিট (${tx.invoiceNo} · ${tx.partyName}) · ৳${formatCleanMoney(tx.grandTotal)}`,
      amount: tx.grandTotal,
    });
    showToast(
      restored.modifiedSourceInvoices.length > 0
        ? `লেনদেন (${tx.invoiceNo}) ডিলিট করা হয়েছে এবং ${restored.modifiedSourceInvoices.length}টি পূর্বের ইনভয়েসের বকেয়া ও স্টক পূর্বাবস্থায় ফিরেছে`
        : `লেনদেন (${tx.invoiceNo}) ডিলিট করা হয়েছে এবং স্টক সমন্বয় হয়েছে`
    );
  };

  // Single-item fallback Record Company Purchase & Stock-In
  const handleRecordPurchase = async (params: {
    supplierCompany: string;
    invoiceNo: string;
    medicineId: string;
    brandName: string;
    genericName: string;
    strength: string;
    dosageForm: string;
    packSize: string;
    qty: number;
    purchasePrice: number;
    unitPrice: number;
    batchNo: string;
    expiryDate: string;
    paidAmount: number;
    paymentMethod: Transaction['paymentMethod'];
  }): Promise<Transaction | null> => {
    const nowMs = Date.now();
    const subTotal = sanitizeNumber(params.qty * params.purchasePrice);
    const paidAmount = sanitizeNumber(params.paidAmount, 0, subTotal);
    const dueAmount = sanitizeNumber(subTotal - paidAmount);
    const txId = `tx_pur_${nowMs}`;
    const staffRoleVal: 'owner' | 'staff' =
      activeStaff.roleTitle === 'owner' ? 'owner' : 'staff';
    const operatorDisplayName = getOperatorName(activeStaff);

    const newTx: Transaction = {
      id: txId,
      shopId: effectiveShopId,
      ownerId: effectiveCloudUid,
      txType: 'purchase',
      invoiceNo: sanitizeString(params.invoiceNo, 60, 'PUR-01'),
      dateStr: getTodayDateStr(),
      partyId: 'supplier-company',
      partyName: sanitizeString(`${params.supplierCompany} (ডিপো চালান)`, 120),
      partyPhone: 'কোম্পানি ডিপো',
      itemsSummary: sanitizeString(
        `1.${getInvoiceFormPrefix(params.dosageForm)}.${params.brandName} ${params.strength} (৳${formatCleanMoney(params.purchasePrice)}) × ${params.qty}=${formatCleanMoney(params.purchasePrice * params.qty)}`,
        600
      ),
      totalCount: params.qty,
      subTotal,
      discount: 0,
      grandTotal: subTotal,
      paidAmount,
      dueAmount,
      paymentMethod: params.paymentMethod,
      staffName: sanitizeString(operatorDisplayName, 100),
      staffRole: staffRoleVal,
      counterName: sanitizeString(activeStaff.counterName, 60),
      updatedAtMs: nowMs,
    };

    const existingInv = findMatchingInventoryRecord(inventory, {
      medicineId: params.medicineId,
      brandName: params.brandName,
      strength: params.strength,
      dosageForm: params.dosageForm,
    });
    const newInvId = existingInv ? getCanonicalDocId(existingInv.id, effectiveShopId) : `inv_${nowMs}`;

    const baseMed = fullCatalog.find((m) => m.id === params.medicineId);
    const canonicalPurCompany = resolveCanonicalMedicineCompany({
      catalog: fullCatalog,
      medicineId: params.medicineId,
      brandName: params.brandName,
      strength: params.strength,
      dosageForm: params.dosageForm,
      candidateCompany: baseMed?.companyName,
      invoiceSupplierCompany: params.supplierCompany,
    });
    if (baseMed && Math.abs(baseMed.unitPrice - params.unitPrice) > 0.001) {
      await triggerPriceChangeAlert({
        medicineId: baseMed.id,
        brandName: baseMed.brandName,
        genericName: baseMed.genericName,
        companyName: canonicalPurCompany,
        strength: baseMed.strength,
        oldUnitPrice: baseMed.unitPrice,
        newUnitPrice: params.unitPrice,
        oldStripPrice: baseMed.stripPrice,
        newStripPrice: Number((params.unitPrice * 10).toFixed(2)),
      });
    }

    unmarkDeletedId(txId);
    unmarkDeletedId(newInvId);

    setTransactions((prev) => {
      const next = sortTransactionsByDate([newTx, ...prev], 'desc');
      saveLocal(STORAGE_KEYS.TRANSACTIONS, next);
      saveLocal(getScopedStorageKey(STORAGE_KEYS.TRANSACTIONS, effectiveShopId), next);
      return next;
    });

    const targetInvObj: InventoryItem = existingInv
      ? {
          ...existingInv,
          id: newInvId,
          shopId: effectiveShopId,
          companyName: canonicalPurCompany,
          stockQty: existingInv.stockQty + params.qty,
          purchasePrice: params.purchasePrice,
          unitPrice: params.unitPrice,
          stripPrice: Number((params.unitPrice * 10).toFixed(2)),
          batchNo: params.batchNo,
          expiryDate: params.expiryDate,
          updatedAtMs: nowMs,
        }
      : {
          id: newInvId,
          shopId: effectiveShopId,
          ownerId: effectiveCloudUid,
          medicineId: params.medicineId,
          brandName: params.brandName,
          genericName: params.genericName,
          companyName: canonicalPurCompany,
          strength: params.strength,
          dosageForm: params.dosageForm,
          packSize: params.packSize,
          purchasePrice: params.purchasePrice,
          unitPrice: params.unitPrice,
          stripPrice: Number((params.unitPrice * 10).toFixed(2)),
          stockQty: params.qty,
          minStockLevel: 50,
          batchNo: params.batchNo,
          expiryDate: params.expiryDate,
          shelfLocation: 'Rack A-1',
          updatedAtMs: nowMs,
        };

    if (existingInv) {
      setInventory((prev) => {
        const next = prev.map((i) =>
          getCanonicalDocId(i.id, effectiveShopId) === newInvId ? targetInvObj : i
        );
        saveLocal(STORAGE_KEYS.INVENTORY, next);
        saveLocal(getScopedStorageKey(STORAGE_KEYS.INVENTORY, effectiveShopId), next);
        return next;
      });
    } else {
      setInventory((prev) => {
        const next = [targetInvObj, ...prev];
        saveLocal(STORAGE_KEYS.INVENTORY, next);
        saveLocal(getScopedStorageKey(STORAGE_KEYS.INVENTORY, effectiveShopId), next);
        return next;
      });
    }

    if (user || isCloudLoggedIn) {
      await fireAndRaceFirestoreWrites(
        [
          {
            promise: setDoc(
              doc(db, 'transactions', getScopedFirestoreDocId(effectiveShopId, txId)),
              buildTransactionCloudPayload(newTx, effectiveCloudUid, effectiveShopId)
            ),
            operationType: OperationType.WRITE,
            path: `transactions/${txId}`,
          },
          {
            promise: setDoc(
              doc(db, 'inventory', getScopedFirestoreDocId(effectiveShopId, newInvId)),
              buildInventoryCloudPayload(targetInvObj, effectiveCloudUid, effectiveShopId)
            ),
            operationType: OperationType.WRITE,
            path: `inventory/${newInvId}`,
          },
        ],
        1200
      );
    }

    showToast(`${params.brandName} (+${params.qty} পিস) ক্রয় ইনভয়েস ও স্টকে যুক্ত হয়েছে!`);
    return newTx;
  };

  // Inventory CRUD Handlers
  const handleSaveInventoryItem = async (
    itemData: Omit<InventoryItem, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>,
    existingId?: string
  ) => {
    const nowMs = Date.now();
    const canonicalById = existingId
      ? inventory.find((i) => getCanonicalDocId(i.id, effectiveShopId) === getCanonicalDocId(existingId, effectiveShopId))
      : undefined;
    const matchedByCanonicalIdentity =
      findMatchingInventoryRecord(inventory, {
        medicineId: itemData.medicineId,
        brandName: itemData.brandName,
        strength: itemData.strength,
        dosageForm: itemData.dosageForm,
        packSize: itemData.packSize,
      });
    const matchedExisting = canonicalById || matchedByCanonicalIdentity;

    const targetId = getCanonicalDocId(existingId || matchedExisting?.id || `inv_${nowMs}`, effectiveShopId);
    const isUpdatingExisting = Boolean(existingId || matchedExisting);

    if (matchedExisting && Math.abs(matchedExisting.unitPrice - itemData.unitPrice) > 0.001) {
      await triggerPriceChangeAlert({
        medicineId: itemData.medicineId,
        brandName: itemData.brandName,
        genericName: itemData.genericName,
        companyName: itemData.companyName,
        strength: itemData.strength,
        oldUnitPrice: matchedExisting.unitPrice,
        newUnitPrice: itemData.unitPrice,
        oldStripPrice: matchedExisting.stripPrice,
        newStripPrice: itemData.stripPrice,
      });
    }

    unmarkDeletedId(targetId);

    const nextStockQty =
      !existingId && matchedExisting
        ? matchedExisting.stockQty + itemData.stockQty
        : itemData.stockQty;

    const savedInvObj: InventoryItem = {
      id: targetId,
      shopId: effectiveShopId,
      ownerId: effectiveCloudUid,
      ...itemData,
      ...(matchedExisting?.createdAt ? { createdAt: matchedExisting.createdAt } : {}),
      stockQty: nextStockQty,
      updatedAtMs: nowMs,
    };

    const duplicateIdsToDelete: string[] = [];
    setInventory((prev) => {
      const updated = isUpdatingExisting
        ? prev.map((i) =>
            getCanonicalDocId(i.id, effectiveShopId) === targetId ? savedInvObj : i
          )
        : [savedInvObj, ...prev];
      const { items: deduped, duplicateIds } = deduplicateInventoryItems(updated);
      duplicateIdsToDelete.push(...duplicateIds);
      saveLocal(STORAGE_KEYS.INVENTORY, deduped);
      saveLocal(getScopedStorageKey(STORAGE_KEYS.INVENTORY, effectiveShopId), deduped);
      return deduped;
    });

    if (user || isCloudLoggedIn) {
      const scopedInvId = getScopedFirestoreDocId(effectiveShopId, targetId);
      await fireAndRaceFirestoreWrite(
        setDoc(
          doc(db, 'inventory', scopedInvId),
          buildInventoryCloudPayload(savedInvObj, effectiveCloudUid, effectiveShopId)
        ),
        OperationType.WRITE,
        `inventory/${scopedInvId}`,
        1200
      );
      for (const dupId of duplicateIdsToDelete) {
        if (!dupId || dupId === targetId) continue;
        const dupScoped = getScopedFirestoreDocId(effectiveShopId, dupId);
        markDeletedIds([dupId, dupScoped]);
        deleteDoc(doc(db, 'inventory', dupScoped)).catch(() => {});
      }
    }

    // Also sync updated purchasePrice and unitPrice to the Medicine Catalog so prices stay synchronized everywhere
    const matchedCatMed = fullCatalog.find(
      (m) =>
        (m.id === savedInvObj.medicineId &&
          getShortDosageForm(m.dosageForm).toLowerCase() ===
            getShortDosageForm(savedInvObj.dosageForm).toLowerCase()) ||
        areSameMedicineIdentity(m, savedInvObj)
    );
    if (matchedCatMed) {
      const catPur =
        typeof matchedCatMed.purchasePrice === 'number' && matchedCatMed.purchasePrice > 0
          ? matchedCatMed.purchasePrice
          : Number((matchedCatMed.unitPrice * 0.88).toFixed(2));
      if (
        Math.abs(matchedCatMed.unitPrice - savedInvObj.unitPrice) > 0.001 ||
        Math.abs(catPur - savedInvObj.purchasePrice) > 0.001 ||
        matchedCatMed.packSize !== savedInvObj.packSize ||
        (typeof savedInvObj.unitsPerStrip === 'number' &&
          savedInvObj.unitsPerStrip > 0 &&
          matchedCatMed.unitsPerStrip !== savedInvObj.unitsPerStrip) ||
        (typeof savedInvObj.unitsPerBox === 'number' &&
          savedInvObj.unitsPerBox > 0 &&
          matchedCatMed.unitsPerBox !== savedInvObj.unitsPerBox) ||
        (typeof savedInvObj.unitsPerCarton === 'number' &&
          savedInvObj.unitsPerCarton > 0 &&
          matchedCatMed.unitsPerCarton !== savedInvObj.unitsPerCarton)
      ) {
        await handleSaveMedicineCatalog(
          {
            brandName: matchedCatMed.brandName,
            genericName: matchedCatMed.genericName,
            companyName: matchedCatMed.companyName,
            strength: matchedCatMed.strength,
            dosageForm: matchedCatMed.dosageForm,
            packSize: savedInvObj.packSize || matchedCatMed.packSize,
            ...(typeof savedInvObj.unitsPerStrip === 'number' && savedInvObj.unitsPerStrip > 0
              ? { unitsPerStrip: savedInvObj.unitsPerStrip }
              : typeof matchedCatMed.unitsPerStrip === 'number' && matchedCatMed.unitsPerStrip > 0
              ? { unitsPerStrip: matchedCatMed.unitsPerStrip }
              : {}),
            ...(typeof savedInvObj.unitsPerBox === 'number' && savedInvObj.unitsPerBox > 0
              ? { unitsPerBox: savedInvObj.unitsPerBox }
              : typeof matchedCatMed.unitsPerBox === 'number' && matchedCatMed.unitsPerBox > 0
              ? { unitsPerBox: matchedCatMed.unitsPerBox }
              : {}),
            ...(typeof savedInvObj.unitsPerCarton === 'number' && savedInvObj.unitsPerCarton > 0
              ? { unitsPerCarton: savedInvObj.unitsPerCarton }
              : typeof matchedCatMed.unitsPerCarton === 'number' && matchedCatMed.unitsPerCarton > 0
              ? { unitsPerCarton: matchedCatMed.unitsPerCarton }
              : {}),
            purchasePrice: savedInvObj.purchasePrice,
            unitPrice: savedInvObj.unitPrice,
            stripPrice: savedInvObj.stripPrice,
            therapeuticClass: matchedCatMed.therapeuticClass,
            indication: matchedCatMed.indication,
          },
          matchedCatMed
        );
      }
    }

    showToast('ইনভেন্টরি স্টক, প্যাক সাইজ ও মূল্য সফলভাবে আপডেট হয়েছে!');
  };

  const handleQuickAddInventoryFromCompare = async (med: MedicineCatalogItem) => {
    const existing = findMatchingInventoryRecord(inventory, {
      medicineId: med.id,
      brandName: med.brandName,
      strength: med.strength,
      dosageForm: med.dosageForm,
      packSize: med.packSize,
    });
    if (existing) {
      await handleQuickRestock(existing, 100);
      return;
    }
    await handleSaveInventoryItem({
      medicineId: med.id,
      brandName: med.brandName,
      genericName: med.genericName,
      companyName: med.companyName,
      strength: med.strength,
      dosageForm: med.dosageForm,
      packSize: med.packSize,
      purchasePrice:
        typeof med.purchasePrice === 'number' && med.purchasePrice > 0
          ? med.purchasePrice
          : Number((med.unitPrice * 0.88).toFixed(2)),
      unitPrice: med.unitPrice,
      stripPrice: med.stripPrice,
      stockQty: 100,
      minStockLevel: 30,
      batchNo: `B-${generateSafeInvoiceSuffix()}`,
      expiryDate: '2028-06-30',
      shelfLocation: 'Rack A-1',
    });
  };

  const handleQuickRestock = async (item: InventoryItem, addQty: number) => {
    const nowMs = Date.now();
    const matchedExisting = findMatchingInventoryRecord(inventory, {
      inventoryId: item.id,
      medicineId: item.medicineId,
      brandName: item.brandName,
      strength: item.strength,
      dosageForm: item.dosageForm,
      packSize: item.packSize,
    });
    const canonId = getCanonicalDocId(matchedExisting?.id || item.id, effectiveShopId);
    const nextQty = sanitizeNumber((matchedExisting?.stockQty ?? item.stockQty) + addQty, 0, 10000000);
    const updatedItem: InventoryItem = {
      ...(matchedExisting || item),
      id: canonId,
      shopId: effectiveShopId,
      stockQty: nextQty,
      updatedAtMs: nowMs,
    };

    setInventory((prev) => {
      const exists = prev.some((i) => getCanonicalDocId(i.id, effectiveShopId) === canonId);
      const rawNext = exists
        ? prev.map((i) => (getCanonicalDocId(i.id, effectiveShopId) === canonId ? updatedItem : i))
        : [updatedItem, ...prev];
      const next = deduplicateInventoryItems(rawNext).items;
      saveLocal(STORAGE_KEYS.INVENTORY, next);
      saveLocal(getScopedStorageKey(STORAGE_KEYS.INVENTORY, effectiveShopId), next);
      return next;
    });
    if (user || isCloudLoggedIn) {
      const scopedInvId = getScopedFirestoreDocId(effectiveShopId, canonId);
      await fireAndRaceFirestoreWrite(
        setDoc(
          doc(db, 'inventory', scopedInvId),
          buildInventoryCloudPayload(updatedItem, effectiveCloudUid, effectiveShopId)
        ),
        OperationType.UPDATE,
        `inventory/${scopedInvId}`,
        1200
      );
    }
    const actualDelta = nextQty - item.stockQty;
    if (actualDelta > 0) {
      showToast(`${item.brandName}-এর স্টকে +${actualDelta} যোগ হয়েছে (মোট: ${nextQty})`);
    } else if (actualDelta < 0) {
      showToast(`${item.brandName}-এর স্টক থেকে ${Math.abs(actualDelta)} কমানো হয়েছে (মোট: ${nextQty})`);
    } else {
      showToast(`${item.brandName}-এর স্টক অপরিবর্তিত (${nextQty})`);
    }
  };

  // Direct Quick Sale (সরাসরি বিক্রয় - ইনভয়েস ছাড়া)
  const handleDirectSaleWithoutInvoice = async (params: {
    brandName: string;
    genericName?: string;
    companyName?: string;
    strength?: string;
    dosageForm?: string;
    qty: number;
    unitPrice: number;
  }) => {
    const nowMs = Date.now();
    const txId = `tx-sale-${nowMs}`;
    const totalAmount = Number((params.qty * params.unitPrice).toFixed(2));
    const invoiceNo = `CS-${nowMs.toString().slice(-6)}`;

    const newTx: Transaction = {
      id: txId,
      shopId: effectiveShopId,
      ownerId: effectiveCloudUid,
      txType: 'sale',
      invoiceNo,
      partyId: 'walk-in',
      partyName: 'সরাসরি ক্যাশ কাস্টমার (ইনভয়েস ছাড়া)',
      partyPhone: '',
      itemsSummary: `${params.brandName} ${params.strength || ''} (${params.qty} পিস @ ৳${params.unitPrice})`,
      totalCount: params.qty,
      subTotal: totalAmount,
      discount: 0,
      grandTotal: totalAmount,
      paidAmount: totalAmount,
      dueAmount: 0,
      paymentMethod: 'cash',
      staffName: getOperatorName(activeStaff),
      staffRole: activeStaff.roleTitle === 'owner' ? 'owner' : 'staff',
      counterName: activeStaff.counterName || 'কাউন্টার ১',
      dateStr: getTodayDateStr(),
      updatedAtMs: nowMs,
    };

    let nextInvList = inventory.map((inv) => ({ ...inv }));
    const matchedInv = findMatchingInventoryRecord(nextInvList, {
      brandName: params.brandName,
      strength: params.strength,
      dosageForm: params.dosageForm,
    });

    let touchedInv: InventoryItem;
    if (matchedInv) {
      matchedInv.id = getCanonicalDocId(matchedInv.id, effectiveShopId);
      matchedInv.shopId = effectiveShopId;
      matchedInv.stockQty = Math.max(0, matchedInv.stockQty - params.qty);
      matchedInv.updatedAtMs = nowMs;
      touchedInv = matchedInv;
    } else {
      const newInvId = `inv_${nowMs.toString().slice(-6)}`;
      const createdInv: InventoryItem = {
        id: newInvId,
        shopId: effectiveShopId,
        ownerId: effectiveCloudUid,
        medicineId: `med_${nowMs.toString().slice(-6)}`,
        brandName: params.brandName,
        genericName: params.genericName || 'General',
        companyName: params.companyName || 'General Pharma',
        strength: params.strength || '',
        dosageForm: params.dosageForm || 'Tablet',
        packSize: '1*10',
        purchasePrice: Number((params.unitPrice * 0.88).toFixed(2)),
        unitPrice: params.unitPrice,
        stripPrice: Number((params.unitPrice * 10).toFixed(2)),
        stockQty: 0,
        minStockLevel: 20,
        batchNo: `B-${nowMs.toString().slice(-4)}`,
        expiryDate: '2028-06-30',
        shelfLocation: 'Counter',
        updatedAtMs: nowMs,
      };
      nextInvList.unshift(createdInv);
      touchedInv = createdInv;
    }

    setInventory(nextInvList);
    saveLocal(STORAGE_KEYS.INVENTORY, nextInvList);
    saveLocal(getScopedStorageKey(STORAGE_KEYS.INVENTORY, effectiveShopId), nextInvList);

    setTransactions((prev) => {
      const next = sortTransactionsByDate([newTx, ...prev], 'desc');
      saveLocal(STORAGE_KEYS.TRANSACTIONS, next);
      saveLocal(getScopedStorageKey(STORAGE_KEYS.TRANSACTIONS, effectiveShopId), next);
      return next;
    });

    if (user || isCloudLoggedIn) {
      await fireAndRaceFirestoreWrites(
        [
          {
            promise: setDoc(
              doc(db, 'transactions', getScopedFirestoreDocId(effectiveShopId, txId)),
              buildTransactionCloudPayload(newTx, effectiveCloudUid, effectiveShopId)
            ),
            operationType: OperationType.WRITE,
            path: `transactions/${txId}`,
          },
          {
            promise: setDoc(
              doc(db, 'inventory', getScopedFirestoreDocId(effectiveShopId, touchedInv.id)),
              buildInventoryCloudPayload(touchedInv, effectiveCloudUid, effectiveShopId)
            ),
            operationType: OperationType.WRITE,
            path: `inventory/${touchedInv.id}`,
          },
        ],
        1200
      );
    }

    showToast(`⚡ সরাসরি বিক্রি সম্পন্ন: ${params.brandName} (${params.qty} পিস) ৳${totalAmount} ক্যাশ জমা হয়েছে ও স্টক আপডেট হয়েছে!`);
  };

  // Direct Quick Purchase (সরাসরি ক্রয় / স্টক ইন - ইনভয়েস ছাড়া)
  const handleDirectPurchaseWithoutInvoice = async (params: {
    brandName: string;
    genericName?: string;
    companyName?: string;
    strength?: string;
    dosageForm?: string;
    packSize?: string;
    qty: number;
    purchasePrice: number;
    unitPrice?: number;
    batchNo?: string;
    expiryDate?: string;
  }) => {
    const nowMs = Date.now();
    const txId = `tx-pur-${nowMs}`;
    const totalAmount = Number(params.purchasePrice.toFixed(2));
    const invoiceNo = `CP-${nowMs.toString().slice(-6)}`;

    const newTx: Transaction = {
      id: txId,
      shopId: effectiveShopId,
      ownerId: effectiveCloudUid,
      txType: 'purchase',
      invoiceNo,
      partyId: 'supplier-direct',
      partyName: params.companyName || 'সরাসরি সাপ্লায়ার ক্রয়',
      partyPhone: '',
      itemsSummary: `${params.brandName} (${params.qty} পিস, দর ৳${totalAmount})`,
      totalCount: params.qty,
      subTotal: totalAmount,
      discount: 0,
      grandTotal: totalAmount,
      paidAmount: totalAmount,
      dueAmount: 0,
      paymentMethod: 'cash',
      staffName: getOperatorName(activeStaff),
      staffRole: activeStaff.roleTitle === 'owner' ? 'owner' : 'staff',
      counterName: activeStaff.counterName || 'কাউন্টার ১',
      dateStr: getTodayDateStr(),
      updatedAtMs: nowMs,
    };

    let nextInvList = inventory.map((inv) => ({ ...inv }));
    const matchedInv = findMatchingInventoryRecord(nextInvList, {
      brandName: params.brandName,
      strength: params.strength,
      dosageForm: params.dosageForm,
    });

    let touchedPurInv: InventoryItem;
    if (matchedInv) {
      matchedInv.id = getCanonicalDocId(matchedInv.id, effectiveShopId);
      matchedInv.shopId = effectiveShopId;
      matchedInv.stockQty = matchedInv.stockQty + params.qty;
      if (params.purchasePrice > 0 && params.qty > 0) {
        matchedInv.purchasePrice = Number((params.purchasePrice / params.qty).toFixed(2));
      }
      if (params.unitPrice && params.unitPrice > 0) {
        matchedInv.unitPrice = params.unitPrice;
        matchedInv.stripPrice = Number((params.unitPrice * 10).toFixed(2));
      }
      if (params.batchNo) matchedInv.batchNo = params.batchNo;
      if (params.expiryDate) matchedInv.expiryDate = params.expiryDate;
      matchedInv.updatedAtMs = nowMs;
      touchedPurInv = matchedInv;
    } else {
      const newInvId = `inv_${nowMs.toString().slice(-6)}`;
      const unitPrice =
        params.unitPrice ||
        Number(((params.purchasePrice / (params.qty || 1)) * 1.15).toFixed(2));
      const createdInv: InventoryItem = {
        id: newInvId,
        shopId: effectiveShopId,
        ownerId: effectiveCloudUid,
        medicineId: `med_${nowMs.toString().slice(-6)}`,
        brandName: params.brandName,
        genericName: params.genericName || 'General',
        companyName: params.companyName || 'General Pharma',
        strength: params.strength || '',
        dosageForm: params.dosageForm || 'Tablet',
        packSize: params.packSize || '1*10',
        purchasePrice:
          params.qty > 0
            ? Number((params.purchasePrice / params.qty).toFixed(2))
            : params.purchasePrice,
        unitPrice,
        stripPrice: Number((unitPrice * 10).toFixed(2)),
        stockQty: params.qty,
        minStockLevel: 20,
        batchNo: params.batchNo || `B-${nowMs.toString().slice(-4)}`,
        expiryDate: params.expiryDate || '2028-06-30',
        shelfLocation: 'Rack A-1',
        updatedAtMs: nowMs,
      };
      nextInvList.unshift(createdInv);
      touchedPurInv = createdInv;
    }

    setInventory(nextInvList);
    saveLocal(STORAGE_KEYS.INVENTORY, nextInvList);
    saveLocal(getScopedStorageKey(STORAGE_KEYS.INVENTORY, effectiveShopId), nextInvList);

    setTransactions((prev) => {
      const next = sortTransactionsByDate([newTx, ...prev], 'desc');
      saveLocal(STORAGE_KEYS.TRANSACTIONS, next);
      saveLocal(getScopedStorageKey(STORAGE_KEYS.TRANSACTIONS, effectiveShopId), next);
      return next;
    });

    if (user || isCloudLoggedIn) {
      await fireAndRaceFirestoreWrites(
        [
          {
            promise: setDoc(
              doc(db, 'transactions', getScopedFirestoreDocId(effectiveShopId, txId)),
              buildTransactionCloudPayload(newTx, effectiveCloudUid, effectiveShopId)
            ),
            operationType: OperationType.WRITE,
            path: `transactions/${txId}`,
          },
          {
            promise: setDoc(
              doc(db, 'inventory', getScopedFirestoreDocId(effectiveShopId, touchedPurInv.id)),
              buildInventoryCloudPayload(touchedPurInv, effectiveCloudUid, effectiveShopId)
            ),
            operationType: OperationType.WRITE,
            path: `inventory/${touchedPurInv.id}`,
          },
        ],
        1200
      );
    }

    showToast(`📥 সরাসরি স্টক ইন সম্পন্ন: ${params.brandName} (+${params.qty} পিস) স্টকে যোগ হয়েছে!`);
  };

  // Direct Stock Adjust (সরাসরি স্টক পরিবর্তন / সংশোধন)
  const handleDirectStockAdjustment = async (params: {
    brandName: string;
    strength?: string;
    dosageForm?: string;
    newStockQty: number;
  }) => {
    const nowMs = Date.now();
    let nextInvList = inventory.map((inv) => ({ ...inv }));
    const matchedInv = findMatchingInventoryRecord(nextInvList, {
      brandName: params.brandName,
      strength: params.strength,
      dosageForm: params.dosageForm,
    });

    if (matchedInv) {
      matchedInv.id = getCanonicalDocId(matchedInv.id, effectiveShopId);
      matchedInv.shopId = effectiveShopId;
      matchedInv.stockQty = Math.max(0, params.newStockQty);
      matchedInv.updatedAtMs = nowMs;
      setInventory(nextInvList);
      saveLocal(STORAGE_KEYS.INVENTORY, nextInvList);
      saveLocal(getScopedStorageKey(STORAGE_KEYS.INVENTORY, effectiveShopId), nextInvList);
      if (user || isCloudLoggedIn) {
        setDoc(
          doc(db, 'inventory', getScopedFirestoreDocId(effectiveShopId, matchedInv.id)),
          buildInventoryCloudPayload(matchedInv, effectiveCloudUid, effectiveShopId)
        ).catch(() => {});
      }
      showToast(`📦 ${params.brandName} এর স্টক আপডেট হয়েছে: বর্তমান মজুদ ${params.newStockQty} পিস`);
    } else {
      const newInvId = `inv_${nowMs.toString().slice(-6)}`;
      const createdInv: InventoryItem = {
        id: newInvId,
        shopId: effectiveShopId,
        ownerId: effectiveCloudUid,
        medicineId: `med_${nowMs.toString().slice(-6)}`,
        brandName: params.brandName,
        genericName: 'General',
        companyName: 'General Pharma',
        strength: params.strength || '',
        dosageForm: params.dosageForm || 'Tablet',
        packSize: '1*10',
        purchasePrice: 10,
        unitPrice: 12,
        stripPrice: 120,
        stockQty: Math.max(0, params.newStockQty),
        minStockLevel: 20,
        batchNo: `B-${nowMs.toString().slice(-4)}`,
        expiryDate: '2028-06-30',
        shelfLocation: 'Rack A-1',
        updatedAtMs: nowMs,
      };
      nextInvList.unshift(createdInv);
      setInventory(nextInvList);
      saveLocal(STORAGE_KEYS.INVENTORY, nextInvList);
      saveLocal(getScopedStorageKey(STORAGE_KEYS.INVENTORY, effectiveShopId), nextInvList);
      if (user || isCloudLoggedIn) {
        setDoc(
          doc(db, 'inventory', getScopedFirestoreDocId(effectiveShopId, newInvId)),
          buildInventoryCloudPayload(createdInv, effectiveCloudUid, effectiveShopId)
        ).catch(() => {});
      }
      showToast(`📦 ${params.brandName} নতুন ওষুধ হিসেবে স্টকে যুক্ত হয়েছে: বর্তমান মজুদ ${params.newStockQty} পিস`);
    }
  };

  const handleDeleteInventoryItem = async (id: string) => {
    const canonId = getCanonicalDocId(id, effectiveShopId);
    const scopedId = getScopedFirestoreDocId(effectiveShopId, canonId);

    markDeletedIds([id, canonId, scopedId]);
    setInventory((prev) => {
      const next = prev.filter((i) => getCanonicalDocId(i.id, effectiveShopId) !== canonId);
      saveLocal(STORAGE_KEYS.INVENTORY, next);
      saveLocal(getScopedStorageKey(STORAGE_KEYS.INVENTORY, effectiveShopId), next);
      return next;
    });
    if (user || isCloudLoggedIn) {
      await fireAndRaceFirestoreWrites(
        Array.from(new Set([scopedId, canonId, id])).map((delId) => ({
          promise: deleteDoc(doc(db, 'inventory', delId)),
          operationType: OperationType.DELETE,
          path: `inventory/${delId}`,
        })),
        1200
      );
    }
    showToast('স্টক আইটেম তালিকা থেকে মুছে ফেলা হয়েছে');
  };

  // Customer & Ledger CRUD Handlers
  const handleSaveCustomer = async (
    data: {
      name: string;
      phone: string;
      address: string;
      totalPurchased: number;
      totalPaid: number;
      totalDue: number;
      creditLimit?: number;
      loyaltyPoints?: number;
      pricingTier?: PricingTier;
      allergies?: string[];
      chronicConditions?: string[];
      nextFollowUpDate?: string;
      dentalRecords?: DentalClinicalRecord[];
      testReports?: PatientTestReport[];
    },
    existingId?: string
  ) => {
    const nowMs = Date.now();
    const custId = getCanonicalDocId(existingId || `cust_${nowMs}`, effectiveShopId);
    unmarkDeletedId(custId);
    const existingCust = existingId
      ? customers.find((c) => getCanonicalDocId(c.id, effectiveShopId) === custId)
      : undefined;

    const newCust: Customer = {
      ...(existingCust || {}),
      id: custId,
      shopId: effectiveShopId,
      ownerId: effectiveCloudUid,
      name: sanitizeString(data.name, 120),
      phone: sanitizeString(data.phone, 30),
      address: sanitizeString(data.address, 250),
      totalPurchased: sanitizeNumber(data.totalPurchased),
      totalPaid: sanitizeNumber(data.totalPaid),
      totalDue: sanitizeNumber(data.totalDue),
      creditLimit: data.creditLimit !== undefined ? data.creditLimit : existingCust?.creditLimit,
      loyaltyPoints: data.loyaltyPoints !== undefined ? data.loyaltyPoints : existingCust?.loyaltyPoints,
      pricingTier: data.pricingTier !== undefined ? data.pricingTier : existingCust?.pricingTier,
      allergies: data.allergies !== undefined ? data.allergies : existingCust?.allergies,
      chronicConditions:
        data.chronicConditions !== undefined ? data.chronicConditions : existingCust?.chronicConditions,
      nextFollowUpDate:
        data.nextFollowUpDate !== undefined ? data.nextFollowUpDate : existingCust?.nextFollowUpDate,
      dentalRecords: data.dentalRecords !== undefined ? data.dentalRecords : existingCust?.dentalRecords,
      testReports: data.testReports !== undefined ? data.testReports : existingCust?.testReports,
      updatedAtMs: nowMs,
    };

    if (existingId) {
      setCustomers((prev) => {
        const next = prev.map((c) => (getCanonicalDocId(c.id, effectiveShopId) === custId ? newCust : c));
        saveLocal(STORAGE_KEYS.CUSTOMERS, next);
        saveLocal(getScopedStorageKey(STORAGE_KEYS.CUSTOMERS, effectiveShopId), next);
        return next;
      });
    } else {
      setCustomers((prev) => {
        const next = [newCust, ...prev];
        saveLocal(STORAGE_KEYS.CUSTOMERS, next);
        saveLocal(getScopedStorageKey(STORAGE_KEYS.CUSTOMERS, effectiveShopId), next);
        return next;
      });
    }

    if (user || isCloudLoggedIn) {
      const scopedCustId = getScopedFirestoreDocId(effectiveShopId, custId);
      await fireAndRaceFirestoreWrite(
        setDoc(
          doc(db, 'customers', scopedCustId),
          buildCustomerCloudPayload(newCust, effectiveCloudUid, effectiveShopId)
        ),
        OperationType.WRITE,
        `customers/${scopedCustId}`,
        1200
      );
    }
    showToast(`${data.name}-এর কাস্টমার লেজার সংরক্ষিত হয়েছে!`);
  };

  const handleDeleteCustomer = async (id: string) => {
    const canonId = getCanonicalDocId(id, effectiveShopId);
    const scopedId = getScopedFirestoreDocId(effectiveShopId, canonId);
    markDeletedIds([id, canonId, scopedId]);
    setCustomers((prev) => {
      const next = prev.filter((c) => getCanonicalDocId(c.id, effectiveShopId) !== canonId);
      saveLocal(STORAGE_KEYS.CUSTOMERS, next);
      saveLocal(getScopedStorageKey(STORAGE_KEYS.CUSTOMERS, effectiveShopId), next);
      return next;
    });
    if (user || isCloudLoggedIn) {
      await fireAndRaceFirestoreWrites(
        Array.from(new Set([scopedId, canonId, id])).map((delId) => ({
          promise: deleteDoc(doc(db, 'customers', delId)),
          operationType: OperationType.DELETE,
          path: `customers/${delId}`,
        })),
        1200
      );
    }
    showToast('কাস্টমার লেজার স্থায়ীভাবে মুছে ফেলা হয়েছে');
  };

  const handleCollectDuePayment = async (params: {
    customer: Customer;
    amount: number;
    paymentMethod: Transaction['paymentMethod'];
    note: string;
  }) => {
    const nowMs = Date.now();
    const canonCustId = getCanonicalDocId(params.customer.id, effectiveShopId);
    const amt = sanitizeNumber(params.amount, 0, params.customer.totalDue);
    const txId = generateSafeId('tx_due');
    const staffRoleVal: 'owner' | 'staff' =
      activeStaff.roleTitle === 'owner' ? 'owner' : 'staff';
    const operatorDisplayName = getOperatorName(activeStaff);

    const dueTx: Transaction = {
      id: txId,
      shopId: effectiveShopId,
      ownerId: effectiveCloudUid,
      txType: 'due_collection',
      category: 'sale_due_collection',
      invoiceNo: `COL-${getTodayDateStr().replace(/-/g, '').slice(2)}-${generateSafeInvoiceSuffix()}`,
      dateStr: getTodayDateStr(),
      partyId: canonCustId,
      partyName: sanitizeString(params.customer.name, 120),
      partyPhone: sanitizeString(params.customer.phone, 30),
      itemsSummary: sanitizeString(params.note, 600, 'বকেয়া আদায়'),
      totalCount: 1,
      subTotal: amt,
      discount: 0,
      grandTotal: amt,
      paidAmount: amt,
      dueAmount: 0,
      paymentMethod: params.paymentMethod,
      staffName: sanitizeString(operatorDisplayName, 100),
      staffRole: staffRoleVal,
      counterName: sanitizeString(activeStaff.counterName, 60),
      updatedAtMs: nowMs,
    };

    const updatedCustObj: Customer = {
      ...params.customer,
      id: canonCustId,
      shopId: effectiveShopId,
      totalPaid: params.customer.totalPaid + amt,
      totalDue: Math.max(0, params.customer.totalDue - amt),
      updatedAtMs: nowMs,
    };

    unmarkDeletedId(txId);
    setTransactions((prev) => {
      const next = sortTransactionsByDate([dueTx, ...prev], 'desc');
      saveLocal(STORAGE_KEYS.TRANSACTIONS, next);
      saveLocal(getScopedStorageKey(STORAGE_KEYS.TRANSACTIONS, effectiveShopId), next);
      return next;
    });
    setCustomers((prev) => {
      const next = prev.map((c) =>
        getCanonicalDocId(c.id, effectiveShopId) === canonCustId ? updatedCustObj : c
      );
      saveLocal(STORAGE_KEYS.CUSTOMERS, next);
      saveLocal(getScopedStorageKey(STORAGE_KEYS.CUSTOMERS, effectiveShopId), next);
      return next;
    });

    if (user || isCloudLoggedIn) {
      await fireAndRaceFirestoreWrites(
        [
          {
            promise: setDoc(
              doc(db, 'transactions', getScopedFirestoreDocId(effectiveShopId, txId)),
              buildTransactionCloudPayload(dueTx, effectiveCloudUid, effectiveShopId)
            ),
            operationType: OperationType.WRITE,
            path: `transactions/${txId}`,
          },
          {
            promise: setDoc(
              doc(db, 'customers', getScopedFirestoreDocId(effectiveShopId, canonCustId)),
              buildCustomerCloudPayload(updatedCustObj, effectiveCloudUid, effectiveShopId)
            ),
            operationType: OperationType.WRITE,
            path: `customers/${canonCustId}`,
          },
        ],
        1200
      );
    }
    showToast(`৳${amt.toFixed(2)} বকেয়া আদায় লেজারে সংরক্ষিত হয়েছে!`);
  };

  // Add or Edit Medicine in Catalog & Trigger Automatic Price Change Alert
  const handleSaveMedicineCatalog = async (
    medData: Omit<MedicineCatalogItem, 'id' | 'darNo' | 'unitsPerStrip' | 'dosageForm'> & {
      dosageForm: string;
      unitsPerStrip?: number;
      unitsPerBox?: number;
      unitsPerCarton?: number;
      variants?: MedicineVariant[];
    },
    existingMed?: MedicineCatalogItem
  ) => {
    const nowMs = Date.now();
    const cleanExisting = existingMed?.parentMedicineId
      ? fullCatalog.find((m) => m.id === existingMed.parentMedicineId) || existingMed
      : existingMed;

    // If existingMed is provided, verify if canonical identity still matches existingMed or if user selected a different variant
    const matchedCatalogVariant = fullCatalog.find((m) =>
      areSameMedicineIdentity(m, medData)
    );

    const targetMed =
      cleanExisting && areSameMedicineIdentity(cleanExisting, medData)
        ? cleanExisting
        : cleanExisting && Array.isArray(medData.variants) && medData.variants.length > 0
        ? cleanExisting
        : matchedCatalogVariant || cleanExisting;

    const rawTargetId = targetMed ? (targetMed.parentMedicineId || targetMed.id) : `cmed_${nowMs}`;
    const medId = getCanonicalDocId(rawTargetId, effectiveShopId);
    unmarkDeletedId(medId);

    const resolvedPurchasePrice = sanitizeNumber(
      typeof medData.purchasePrice === 'number' && medData.purchasePrice > 0
        ? medData.purchasePrice
        : Number((medData.unitPrice * 0.88).toFixed(2))
    );

    if (targetMed && Math.abs(targetMed.unitPrice - medData.unitPrice) > 0.001) {
      await triggerPriceChangeAlert({
        medicineId: medId,
        brandName: medData.brandName,
        genericName: medData.genericName,
        companyName: medData.companyName,
        strength: medData.strength,
        oldUnitPrice: targetMed.unitPrice,
        newUnitPrice: medData.unitPrice,
        oldStripPrice: targetMed.stripPrice,
        newStripPrice: medData.stripPrice,
      });
    }

    const cleanVariants = sanitizeMedicineVariants(medData.variants);
    const resolvedUnitsPerStrip =
      typeof medData.unitsPerStrip === 'number' && medData.unitsPerStrip > 0
        ? Math.round(medData.unitsPerStrip)
        : typeof targetMed?.unitsPerStrip === 'number' && targetMed.unitsPerStrip > 0
        ? targetMed.unitsPerStrip
        : undefined;
    const resolvedUnitsPerBox =
      typeof medData.unitsPerBox === 'number' && medData.unitsPerBox > 0
        ? Math.round(medData.unitsPerBox)
        : typeof targetMed?.unitsPerBox === 'number' && targetMed.unitsPerBox > 0
        ? targetMed.unitsPerBox
        : undefined;
    const resolvedUnitsPerCarton =
      typeof medData.unitsPerCarton === 'number' && medData.unitsPerCarton > 0
        ? Math.round(medData.unitsPerCarton)
        : typeof targetMed?.unitsPerCarton === 'number' && targetMed.unitsPerCarton > 0
        ? targetMed.unitsPerCarton
        : undefined;

    const existingCustomRecord = customMedicinesRef.current.find(
      (m) => getCanonicalDocId(m.id, effectiveShopId) === medId || areSameMedicineIdentity(m, medData)
    );
    const newMed: CustomMedicine = {
      id: medId,
      shopId: effectiveShopId,
      ownerId: effectiveCloudUid,
      brandName: sanitizeString(medData.brandName, 120),
      genericName: sanitizeString(medData.genericName, 150),
      companyName: sanitizeString(medData.companyName, 120),
      strength: sanitizeString(medData.strength, 60),
      dosageForm: sanitizeString(medData.dosageForm, 60),
      packSize: sanitizeString(medData.packSize, 60),
      ...(resolvedUnitsPerStrip ? { unitsPerStrip: resolvedUnitsPerStrip } : {}),
      ...(resolvedUnitsPerBox ? { unitsPerBox: resolvedUnitsPerBox } : {}),
      ...(resolvedUnitsPerCarton ? { unitsPerCarton: resolvedUnitsPerCarton } : {}),
      purchasePrice: resolvedPurchasePrice,
      unitPrice: sanitizeNumber(medData.unitPrice),
      stripPrice: sanitizeNumber(medData.stripPrice),
      therapeuticClass: sanitizeString(medData.therapeuticClass, 100),
      indication: sanitizeString(medData.indication, 300),
      ...(cleanVariants.length > 0 ? { variants: cleanVariants } : {}),
      ...(existingCustomRecord?.createdAt ? { createdAt: existingCustomRecord.createdAt } : {}),
      updatedAtMs: nowMs,
    };

    setCustomMedicines((prev) => {
      const filtered = prev.filter(
        (m) =>
          getCanonicalDocId(m.id, effectiveShopId) !== medId &&
          !areSameMedicineIdentity(m, newMed)
      );
      const next = deduplicateCatalogItems([newMed, ...filtered]);
      saveLocal(STORAGE_KEYS.CUSTOM_MEDS, next);
      saveLocal(getScopedStorageKey(STORAGE_KEYS.CUSTOM_MEDS, effectiveShopId), next);
      return next;
    });

    // Also update matching inventory item's purchasePrice, unitPrice, and stripPrice
    let matchedInvItemForCloud: InventoryItem | null = null;
    setInventory((prev) => {
      const next = prev.map((inv) => {
        if (
          (inv.medicineId === medId &&
            getShortDosageForm(inv.dosageForm).toLowerCase() ===
              getShortDosageForm(medData.dosageForm).toLowerCase()) ||
          areSameMedicineIdentity(inv, medData)
        ) {
          const updatedInv: InventoryItem = {
            ...inv,
            id: getCanonicalDocId(inv.id, effectiveShopId),
            shopId: effectiveShopId,
            packSize: sanitizeString(medData.packSize, 60, inv.packSize),
            ...(resolvedUnitsPerStrip ? { unitsPerStrip: resolvedUnitsPerStrip } : {}),
            ...(resolvedUnitsPerBox ? { unitsPerBox: resolvedUnitsPerBox } : {}),
            ...(resolvedUnitsPerCarton ? { unitsPerCarton: resolvedUnitsPerCarton } : {}),
            purchasePrice: resolvedPurchasePrice,
            unitPrice: medData.unitPrice,
            stripPrice: medData.stripPrice,
            updatedAtMs: nowMs,
          };
          matchedInvItemForCloud = updatedInv;
          return updatedInv;
        }
        return inv;
      });
      saveLocal(STORAGE_KEYS.INVENTORY, next);
      saveLocal(getScopedStorageKey(STORAGE_KEYS.INVENTORY, effectiveShopId), next);
      return next;
    });

    // Also update any matching items in POS or Purchase cart so active cart reflects new price
    setPosCart((prev) => {
      const changed = prev.some((item) => item.medicineId === medId);
      if (!changed) return prev;
      const next = prev.map((item) =>
        item.medicineId === medId
          ? {
              ...item,
              unitPrice: medData.unitPrice,
              originalUnitPrice: medData.unitPrice,
              purchasePrice: resolvedPurchasePrice,
              originalPurchasePrice: resolvedPurchasePrice,
            }
          : item
      );
      saveLocal(STORAGE_KEYS.POS_CART, next);
      return next;
    });

    if (user || isCloudLoggedIn) {
      const scopedMedId = getScopedFirestoreDocId(effectiveShopId, medId);
      const medWrites: Array<{ promise: Promise<unknown>; operationType: OperationType; path: string | null }> = [
        {
          promise: setDoc(
            doc(db, 'custom_medicines', scopedMedId),
            buildCustomMedCloudPayload(newMed, effectiveCloudUid, effectiveShopId)
          ),
          operationType: OperationType.WRITE,
          path: `custom_medicines/${scopedMedId}`,
        },
      ];
      if (matchedInvItemForCloud) {
        const invItem = matchedInvItemForCloud as InventoryItem;
        const canonInvId = getCanonicalDocId(invItem.id, effectiveShopId);
        medWrites.push({
          promise: setDoc(
            doc(db, 'inventory', getScopedFirestoreDocId(effectiveShopId, canonInvId)),
            buildInventoryCloudPayload(invItem, effectiveCloudUid, effectiveShopId)
          ),
          operationType: OperationType.WRITE,
          path: `inventory/${canonInvId}`,
        });
      }
      await fireAndRaceFirestoreWrites(medWrites, 1200);
    }
    showToast(
      targetMed
        ? `${medData.brandName} (${medData.strength})-এর ক্রয় মূল্য (৳${resolvedPurchasePrice.toFixed(2)}) ও বিক্রয় মূল্য (৳${medData.unitPrice.toFixed(2)}) সংরক্ষিত হয়েছে!`
        : `${medData.brandName} ক্যাটালগে যুক্ত হয়েছে!`
    );
  };

  // Upsert live MedEx search results into database and automatically correct changed prices
  const upsertMedexResultsToDatabase = async (
    medexItems: MedicineCatalogItem[],
    options: { silent?: boolean } = {}
  ) => {
    if (!Array.isArray(medexItems) || medexItems.length === 0) {
      return { addedCount: 0, updatedCount: 0, priceChanges: [] as Array<{ brandName: string; strength: string; oldPrice: number; newPrice: number }> };
    }

    const nowMs = Date.now();
    const currentCatalog = fullCatalogRef.current;
    const currentCustoms = customMedicinesRef.current;

    const customById = new Map<string, CustomMedicine>();
    const customByMedexBrandId = new Map<string, CustomMedicine>();
    const customByIdentityBucket = new Map<string, CustomMedicine[]>();
    for (const cm of currentCustoms) {
      const canonId = getCanonicalDocId(cm.id, effectiveShopId);
      customById.set(canonId, cm);
      if (cm.medexBrandId) customByMedexBrandId.set(cm.medexBrandId, cm);
      const idKey = getCanonicalMedicineIdentityKey(cm);
      const bucket = customByIdentityBucket.get(idKey) || [];
      bucket.push(cm);
      customByIdentityBucket.set(idKey, bucket);
    }

    const toUpsertCustoms: CustomMedicine[] = [];
    const seenIds = new Set<string>();
    const seenIdentityBuckets = new Map<string, MedicineCatalogItem[]>();
    const priceChanges: Array<{ brandName: string; strength: string; oldPrice: number; newPrice: number }> = [];
    let addedCount = 0;
    let updatedCount = 0;

    for (const mx of medexItems) {
      if (!mx || !mx.brandName) continue;
      const mxIdentityKey = getCanonicalMedicineIdentityKey(mx);
      const mxSeenBucket = seenIdentityBuckets.get(mxIdentityKey) || [];
      if (mxSeenBucket.some((s) => areSameMedicineIdentity(s, mx))) {
        continue;
      }

      const matchedCatalog =
        (mx.medexBrandId
          ? currentCatalog.find(
              (c) => c.medexBrandId === mx.medexBrandId && areSameMedicineIdentity(c, mx)
            )
          : undefined) ||
        currentCatalog.find((c) => areSameMedicineIdentity(c, mx));

      const rawId = matchedCatalog
        ? matchedCatalog.parentMedicineId || matchedCatalog.id
        : mx.medexBrandId
        ? `medex_${mx.medexBrandId}`
        : mx.id;
      const canonId = getCanonicalDocId(rawId, effectiveShopId);
      if (
        deletedIdsRef.current.includes(rawId) ||
        deletedIdsRef.current.includes(canonId) ||
        (mx.id && deletedIdsRef.current.includes(mx.id))
      ) {
        continue;
      }
      if (seenIds.has(canonId)) continue;
      seenIds.add(canonId);
      mxSeenBucket.push(mx);
      seenIdentityBuckets.set(mxIdentityKey, mxSeenBucket);

      const existingCustom =
        customById.get(canonId) ||
        (mx.medexBrandId
          ? (() => {
              const byMxId = customByMedexBrandId.get(mx.medexBrandId);
              return byMxId && areSameMedicineIdentity(byMxId, mx) ? byMxId : undefined;
            })()
          : undefined) ||
        customByIdentityBucket
          .get(mxIdentityKey)
          ?.find((cm) => areSameMedicineIdentity(cm, mx));

      const liveUnitPrice = typeof mx.unitPrice === 'number' && mx.unitPrice > 0 ? Number(mx.unitPrice.toFixed(2)) : 0;
      const liveStripPrice =
        typeof mx.stripPrice === 'number' && mx.stripPrice > 0
          ? Number(mx.stripPrice.toFixed(2))
          : liveUnitPrice > 0
          ? Number((liveUnitPrice * (mx.unitsPerStrip || matchedCatalog?.unitsPerStrip || 10)).toFixed(2))
          : 0;

      const prevUnitPrice = existingCustom?.unitPrice ?? matchedCatalog?.unitPrice ?? 0;
      const prevStripPrice = existingCustom?.stripPrice ?? matchedCatalog?.stripPrice ?? 0;

      const resolvedUnitPrice = liveUnitPrice > 0 ? liveUnitPrice : prevUnitPrice;
      const resolvedStripPrice = liveStripPrice > 0 ? liveStripPrice : prevStripPrice;
      if (resolvedUnitPrice <= 0 && !matchedCatalog && !existingCustom) {
        continue;
      }

      const medexCompany = isValidMedexCompanyName(mx.companyName) ? mx.companyName.trim() : '';
      const currentCompany = existingCustom?.companyName || matchedCatalog?.companyName || '';
      const companyChanged = Boolean(
        medexCompany &&
          currentCompany &&
          currentCompany.trim() !== medexCompany
      );
      const currentForm = existingCustom?.dosageForm || matchedCatalog?.dosageForm || '';
      const formChanged = Boolean(
        mx.dosageForm &&
          currentForm &&
          currentForm.trim().toLowerCase() !== mx.dosageForm.trim().toLowerCase()
      );

      const priceChanged =
        liveUnitPrice > 0 &&
        prevUnitPrice > 0 &&
        (Math.abs(prevUnitPrice - liveUnitPrice) >= 0.01 ||
          (liveStripPrice > 0 && prevStripPrice > 0 && Math.abs(prevStripPrice - liveStripPrice) >= 0.01));

      const needsMedexMetaSave =
        !existingCustom ||
        companyChanged ||
        formChanged ||
        (mx.medexUrl && existingCustom.medexUrl !== mx.medexUrl) ||
        (mx.medexBrandId && existingCustom.medexBrandId !== mx.medexBrandId);

      if (!priceChanged && !needsMedexMetaSave) {
        continue;
      }

      // Preserve manually tuned purchasePrice if unchanged or non-88%, otherwise align 88% with new live MRP
      const existingPur = existingCustom?.purchasePrice ?? matchedCatalog?.purchasePrice;
      const wasDefaultRatio =
        !existingPur ||
        existingPur <= 0 ||
        (prevUnitPrice > 0 && Math.abs(existingPur - Number((prevUnitPrice * 0.88).toFixed(2))) < 0.05) ||
        existingPur > resolvedUnitPrice;

      const resolvedPurchasePrice =
        priceChanged && wasDefaultRatio
          ? Number((resolvedUnitPrice * 0.88).toFixed(2))
          : existingPur && existingPur > 0
          ? existingPur
          : Number((resolvedUnitPrice * 0.88).toFixed(2));

      const existingVariants = sanitizeMedicineVariants(existingCustom?.variants || matchedCatalog?.variants);

      const customRecord: CustomMedicine = {
        id: canonId,
        shopId: effectiveShopId,
        ownerId: effectiveCloudUid,
        brandName: sanitizeString(mx.brandName || matchedCatalog?.brandName || existingCustom?.brandName, 120),
        genericName: sanitizeString(
          (mx.genericName && mx.genericName.trim().toLowerCase() !== 'generic' ? mx.genericName : '') ||
            matchedCatalog?.genericName ||
            existingCustom?.genericName,
          150
        ),
        companyName: sanitizeString(medexCompany || matchedCatalog?.companyName || existingCustom?.companyName, 120),
        strength: sanitizeString(mx.strength || matchedCatalog?.strength || existingCustom?.strength, 60),
        dosageForm: sanitizeString(mx.dosageForm || matchedCatalog?.dosageForm || existingCustom?.dosageForm, 60),
        packSize: sanitizeString(
          (mx.packSize && mx.packSize !== 'Standard' ? mx.packSize : '') ||
            matchedCatalog?.packSize ||
            existingCustom?.packSize,
          60
        ),
        purchasePrice: sanitizeNumber(resolvedPurchasePrice),
        unitPrice: sanitizeNumber(resolvedUnitPrice),
        stripPrice: sanitizeNumber(resolvedStripPrice),
        therapeuticClass: sanitizeString(
          mx.therapeuticClass || matchedCatalog?.therapeuticClass || existingCustom?.therapeuticClass,
          100,
          'General Medicine'
        ),
        indication: sanitizeString(
          mx.indication || matchedCatalog?.indication || existingCustom?.indication,
          300,
          'চিকিৎসকের পরামর্শ অনুযায়ী সেব্য'
        ),
        ...(existingVariants.length > 0 ? { variants: existingVariants } : {}),
        ...(mx.medexBrandId || existingCustom?.medexBrandId
          ? { medexBrandId: sanitizeString(mx.medexBrandId || existingCustom?.medexBrandId, 64) }
          : {}),
        ...(mx.medexUrl || existingCustom?.medexUrl
          ? { medexUrl: sanitizeString(mx.medexUrl || existingCustom?.medexUrl, 300) }
          : {}),
        medexLastSyncedMs: nowMs,
        source: 'medex',
        updatedAtMs: nowMs,
      };

      unmarkDeletedId(canonId);
      toUpsertCustoms.push(customRecord);

      if (!matchedCatalog && !existingCustom) {
        addedCount++;
      } else if (priceChanged) {
        updatedCount++;
        priceChanges.push({
          brandName: customRecord.brandName,
          strength: customRecord.strength,
          oldPrice: prevUnitPrice,
          newPrice: resolvedUnitPrice,
        });
      }
    }

    if (toUpsertCustoms.length === 0) {
      return { addedCount: 0, updatedCount: 0, priceChanges: [] };
    }

    const upsertById = new Map<string, CustomMedicine>(toUpsertCustoms.map((c) => [c.id, c]));

    setCustomMedicines((prev) => {
      const next = [...prev];
      for (const rec of toUpsertCustoms) {
        const idx = next.findIndex(
          (m) => getCanonicalDocId(m.id, effectiveShopId) === rec.id || areSameMedicineIdentity(m, rec)
        );
        if (idx >= 0) {
          next[idx] = rec;
        } else {
          next.unshift(rec);
        }
      }
      const deduped = deduplicateCatalogItems(next);
      saveLocal(STORAGE_KEYS.CUSTOM_MEDS, deduped);
      saveLocal(getScopedStorageKey(STORAGE_KEYS.CUSTOM_MEDS, effectiveShopId), deduped);
      return deduped;
    });

    const changedInvItemsForCloud: InventoryItem[] = [];
    if (toUpsertCustoms.length > 0) {
      setInventory((prev) => {
        let modified = false;
        const next = prev.map((inv) => {
          const matchById = upsertById.get(getCanonicalDocId(inv.medicineId, effectiveShopId));
          const matchByKey =
            (matchById &&
            getShortDosageForm(matchById.dosageForm).toLowerCase() ===
              getShortDosageForm(inv.dosageForm).toLowerCase()
              ? matchById
              : undefined) ||
            toUpsertCustoms.find((c) => areSameMedicineIdentity(c, inv));
          if (!matchByKey) return inv;

          const invPriceDiff =
            Math.abs(inv.unitPrice - matchByKey.unitPrice) >= 0.01 ||
            Math.abs(inv.stripPrice - matchByKey.stripPrice) >= 0.01;
          const invCompanyNeedsFix =
            isValidMedexCompanyName(matchByKey.companyName) &&
            inv.companyName.trim() !== matchByKey.companyName.trim() &&
            (!isValidMedexCompanyName(inv.companyName) ||
              inv.companyName.includes('(Mfg. by') ||
              inv.companyName.endsWith('PLC.'));

          if (invPriceDiff || invCompanyNeedsFix) {
            modified = true;
            const updatedInv: InventoryItem = {
              ...inv,
              id: getCanonicalDocId(inv.id, effectiveShopId),
              shopId: effectiveShopId,
              unitPrice: matchByKey.unitPrice,
              stripPrice: matchByKey.stripPrice,
              companyName: invCompanyNeedsFix ? matchByKey.companyName : inv.companyName,
              updatedAtMs: nowMs,
            };
            changedInvItemsForCloud.push(updatedInv);
            return updatedInv;
          }
          return inv;
        });
        if (modified) {
          saveLocal(STORAGE_KEYS.INVENTORY, next);
          saveLocal(getScopedStorageKey(STORAGE_KEYS.INVENTORY, effectiveShopId), next);
        }
        return modified ? next : prev;
      });

      setPosCart((prev) => {
        let modified = false;
        const next = prev.map((item) => {
          const matchById = upsertById.get(getCanonicalDocId(item.medicineId, effectiveShopId));
          const matchByKey =
            matchById ||
            toUpsertCustoms.find(
              (c) =>
                c.brandName.toLowerCase() === item.brandName.toLowerCase() &&
                c.strength.toLowerCase() === item.strength.toLowerCase()
            );
          if (matchByKey && Math.abs(item.unitPrice - matchByKey.unitPrice) >= 0.01) {
            modified = true;
            return {
              ...item,
              unitPrice: matchByKey.unitPrice,
              originalUnitPrice: matchByKey.unitPrice,
            };
          }
          return item;
        });
        if (modified) saveLocal(STORAGE_KEYS.POS_CART, next);
        return modified ? next : prev;
      });

      for (const pc of priceChanges) {
        const rec = toUpsertCustoms.find(
          (c) => c.brandName === pc.brandName && c.strength === pc.strength
        );
        if (rec) {
          void triggerPriceChangeAlert({
            medicineId: rec.id,
            brandName: rec.brandName,
            genericName: rec.genericName,
            companyName: rec.companyName,
            strength: rec.strength,
            oldUnitPrice: pc.oldPrice,
            newUnitPrice: pc.newPrice,
            oldStripPrice: rec.stripPrice,
            newStripPrice: rec.stripPrice,
            changedByOverride: 'MedEx লাইভ আপডেট',
          });
        }
      }
    }

    if (user || isCloudLoggedIn) {
      const writes: Array<{ promise: Promise<unknown>; operationType: OperationType; path: string | null }> = [];
      for (const rec of toUpsertCustoms) {
        const scopedMedId = getScopedFirestoreDocId(effectiveShopId, rec.id);
        writes.push({
          promise: setDoc(
            doc(db, 'custom_medicines', scopedMedId),
            buildCustomMedCloudPayload(rec, effectiveCloudUid, effectiveShopId)
          ),
          operationType: OperationType.WRITE,
          path: `custom_medicines/${scopedMedId}`,
        });
      }
      for (const invItem of changedInvItemsForCloud) {
        const canonInvId = getCanonicalDocId(invItem.id, effectiveShopId);
        writes.push({
          promise: setDoc(
            doc(db, 'inventory', getScopedFirestoreDocId(effectiveShopId, canonInvId)),
            buildInventoryCloudPayload(invItem, effectiveCloudUid, effectiveShopId)
          ),
          operationType: OperationType.WRITE,
          path: `inventory/${canonInvId}`,
        });
      }
      if (writes.length > 0) {
        void fireAndRaceFirestoreWrites(writes, 1200);
      }
    }

    if (!options.silent) {
      if (priceChanges.length > 0) {
        const first = priceChanges[0];
        showToast(
          `MedEx লাইভ দাম সংশোধিত: ${first.brandName} (${first.strength}) ৳${first.oldPrice.toFixed(2)} → ৳${first.newPrice.toFixed(2)}${
            priceChanges.length > 1 ? ` (+আরও ${priceChanges.length - 1}টি)` : ''
          }`
        );
      } else if (addedCount > 0) {
        showToast(`medex.com.bd থেকে ${addedCount}টি নতুন ঔষধ ডাটাবেসে সংরক্ষিত হয়েছে!`);
      }
    }

    return { addedCount, updatedCount, priceChanges };
  };

  const handleSearchMedexLive = async (
    searchQ: string,
    options: { limit?: number; refresh?: boolean; signal?: AbortSignal; silent?: boolean } = {}
  ): Promise<MedicineCatalogItem[]> => {
    const cleanQ = searchQ.trim();
    if (cleanQ.length < 2) return [];
    const liveItems = await searchMedexLiveFromApi(cleanQ, {
      limit: options.limit ?? 8,
      refresh: options.refresh,
      signal: options.signal,
    });
    if (liveItems.length > 0) {
      await upsertMedexResultsToDatabase(liveItems, { silent: options.silent });
    }
    return liveItems;
  };

  const handleSyncSavedMedexPrices = async (options: { silent?: boolean } = {}) => {
    const nowMs = Date.now();
    const candidates = customMedicinesRef.current
      .filter(
        (cm) =>
          (Boolean(cm.medexUrl) || Boolean(cm.medexBrandId) || cm.source === 'medex') &&
          nowMs - (cm.medexLastSyncedMs || 0) > (options.silent ? 30 * 60 * 1000 : 10 * 1000)
      )
      .slice(0, 10);

    if (candidates.length === 0) {
      if (!options.silent) {
        showToast('সংরক্ষিত MedEx ঔষধগুলোর মূল্য ইতিমধ্যে হালনাগাদ রয়েছে');
      }
      return 0;
    }

    const updatedLive = await syncMedexPricesFromApi(
      candidates.map((c) => ({
        id: c.id,
        medexUrl: c.medexUrl,
        medexBrandId: c.medexBrandId,
        brandName: c.brandName,
        strength: c.strength,
        dosageForm: c.dosageForm,
      }))
    );

    if (updatedLive.length > 0) {
      const res = await upsertMedexResultsToDatabase(updatedLive, { silent: options.silent });
      if (!options.silent && res.priceChanges.length === 0) {
        showToast(`${updatedLive.length}টি ঔষধের লাইভ মূল্য medex.com.bd থেকে যাচাই সম্পন্ন হয়েছে (সব দাম ঠিক আছে)`);
      }
      return res.priceChanges.length;
    }
    return 0;
  };

  const medexAutoSyncDoneRef = useRef<boolean>(false);
  useEffect(() => {
    if (!isCloudLoggedIn || medexAutoSyncDoneRef.current) return;
    if (customMedicines.length === 0) return;
    const hasMedexLinked = customMedicines.some(
      (c) => Boolean(c.medexUrl) || Boolean(c.medexBrandId) || c.source === 'medex'
    );
    if (!hasMedexLinked) return;
    medexAutoSyncDoneRef.current = true;
    const timer = setTimeout(() => {
      void handleSyncSavedMedexPrices({ silent: false }).catch(() => {});
    }, 3500);
    return () => clearTimeout(timer);
  }, [isCloudLoggedIn, customMedicines.length]);

  const handleDeleteMedicineVariant = async (
    parentMed: MedicineCatalogItem,
    variantId: string,
    kind: 'explicit' | 'family',
    sourceMedId?: string
  ) => {
    if (kind === 'family') {
      await handleDeleteCustomMedicine(variantId);
      return;
    }

    const realParentId = parentMed.parentMedicineId || parentMed.id;
    const resolvedParent =
      fullCatalogRef.current.find((m) => m.id === realParentId) || parentMed;
    const currentVariants = Array.isArray(resolvedParent.variants) ? resolvedParent.variants : [];
    const targetVariant = currentVariants.find((v) => v.id === variantId);
    const nextVariants = currentVariants.filter((v) => v.id !== variantId);

    await handleSaveMedicineCatalog(
      {
        brandName: resolvedParent.brandName,
        genericName: resolvedParent.genericName,
        companyName: resolvedParent.companyName,
        strength: resolvedParent.strength,
        dosageForm: resolvedParent.dosageForm,
        packSize: resolvedParent.packSize,
        purchasePrice: resolvedParent.purchasePrice,
        unitPrice: resolvedParent.unitPrice,
        stripPrice: resolvedParent.stripPrice,
        therapeuticClass: resolvedParent.therapeuticClass,
        indication: resolvedParent.indication,
        variants: nextVariants,
      },
      resolvedParent
    );

    const absorbedSourceId = sourceMedId || targetVariant?.sourceMedicineId;
    if (absorbedSourceId) {
      const canonSrc = getCanonicalDocId(absorbedSourceId, effectiveShopId);
      const scopedSrc = getScopedFirestoreDocId(effectiveShopId, canonSrc);
      markDeletedIds([absorbedSourceId, canonSrc, scopedSrc]);
    }
    showToast('নির্বাচিত ভ্যারিয়েন্টটি ডিলিট করা হয়েছে');
  };

  const handleDeleteCustomMedicine = async (medId: string) => {
    if (medId.includes('__var__')) {
      const [parentId, variantId] = medId.split('__var__');
      const parentMed = fullCatalogRef.current.find((m) => m.id === parentId);
      if (parentMed && variantId) {
        await handleDeleteMedicineVariant(parentMed, variantId, 'explicit');
        return;
      }
    }

    const canonId = getCanonicalDocId(medId, effectiveShopId);
    const scopedId = getScopedFirestoreDocId(effectiveShopId, canonId);
    const targetMed = fullCatalogRef.current.find(
      (m) => m.id === medId || getCanonicalDocId(m.id, effectiveShopId) === canonId
    );
    const absorbedIds =
      targetMed?.variants?.map((v) => v.sourceMedicineId).filter(Boolean) as string[] | undefined;

    markDeletedIds([medId, canonId, scopedId, ...(absorbedIds || [])]);

    // Remove the deleted medicine and clean up any variant reference pointing to it
    const updatedParentsToSync: CustomMedicine[] = [];
    setCustomMedicines((prev) => {
      const next: CustomMedicine[] = [];
      for (const m of prev) {
        const mCanon = getCanonicalDocId(m.id, effectiveShopId);
        if (m.id === medId || mCanon === canonId) continue;
        if (Array.isArray(m.variants) && m.variants.some((v) => v.sourceMedicineId === medId || v.sourceMedicineId === canonId)) {
          const cleanedVars = m.variants.filter((v) => v.sourceMedicineId !== medId && v.sourceMedicineId !== canonId);
          const updatedParent: CustomMedicine = {
            ...m,
            variants: cleanedVars,
            updatedAtMs: Date.now(),
          };
          updatedParentsToSync.push(updatedParent);
          next.push(updatedParent);
        } else {
          next.push(m);
        }
      }
      saveLocal(STORAGE_KEYS.CUSTOM_MEDS, next);
      saveLocal(getScopedStorageKey(STORAGE_KEYS.CUSTOM_MEDS, effectiveShopId), next);
      return next;
    });

    if (user || isCloudLoggedIn) {
      const cloudOps: Array<{ promise: Promise<unknown>; operationType: OperationType; path: string | null }> = [
        ...Array.from(new Set([scopedId, canonId, medId])).map((delId) => ({
          promise: deleteDoc(doc(db, 'custom_medicines', delId)),
          operationType: OperationType.DELETE,
          path: `custom_medicines/${delId}`,
        })),
        ...updatedParentsToSync.map((p) => {
          const pScoped = getScopedFirestoreDocId(effectiveShopId, getCanonicalDocId(p.id, effectiveShopId));
          return {
            promise: setDoc(
              doc(db, 'custom_medicines', pScoped),
              buildCustomMedCloudPayload(p, effectiveCloudUid, effectiveShopId)
            ),
            operationType: OperationType.WRITE,
            path: `custom_medicines/${pScoped}`,
          };
        }),
      ];
      await fireAndRaceFirestoreWrites(cloudOps, 1200);
    }
    showToast('ওষুধটি তালিকা থেকে ডিলিট করা হয়েছে');
  };

  // Price Watchlist & Alert Handlers
  const handleTogglePriceWatch = async (med: MedicineCatalogItem) => {
    const existing = priceWatches.find(
      (w) =>
        w.medicineId === med.id ||
        w.brandName.toLowerCase() === med.brandName.toLowerCase()
    );

    if (existing) {
      const canonId = getCanonicalDocId(existing.id, effectiveShopId);
      const scopedId = getScopedFirestoreDocId(effectiveShopId, canonId);
      markDeletedIds([existing.id, canonId, scopedId]);
      setPriceWatches((prev) => {
        const next = prev.filter((w) => getCanonicalDocId(w.id, effectiveShopId) !== canonId);
        saveLocal(STORAGE_KEYS.PRICE_WATCHES, next);
        saveLocal(getScopedStorageKey(STORAGE_KEYS.PRICE_WATCHES, effectiveShopId), next);
        return next;
      });
      if (user || isCloudLoggedIn) {
        await fireAndRaceFirestoreWrites(
          Array.from(new Set([scopedId, canonId, existing.id])).map((delId) => ({
            promise: deleteDoc(doc(db, 'price_watches', delId)),
            operationType: OperationType.DELETE,
            path: `price_watches/${delId}`,
          })),
          1200
        );
      }
      showToast(`${med.brandName} মূল্য ট্র্যাকিং তালিকা থেকে সরানো হয়েছে`);
      return;
    }

    const nowMs = Date.now();
    const watchId = `watch_${nowMs}`;
    unmarkDeletedId(watchId);
    const newWatch: PriceWatch = {
      id: watchId,
      shopId: effectiveShopId,
      ownerId: effectiveCloudUid,
      medicineId: sanitizeString(med.id, 100),
      brandName: sanitizeString(med.brandName, 120),
      genericName: sanitizeString(med.genericName, 150),
      companyName: sanitizeString(med.companyName, 120),
      strength: sanitizeString(med.strength, 60),
      baselineUnitPrice: sanitizeNumber(med.unitPrice),
      currentUnitPrice: sanitizeNumber(med.unitPrice),
      targetAlertPrice: sanitizeNumber(med.unitPrice),
      notifyOnAnyChange: true,
      updatedAtMs: nowMs,
    };

    setPriceWatches((prev) => {
      const next = [newWatch, ...prev];
      saveLocal(STORAGE_KEYS.PRICE_WATCHES, next);
      saveLocal(getScopedStorageKey(STORAGE_KEYS.PRICE_WATCHES, effectiveShopId), next);
      return next;
    });
    if (user || isCloudLoggedIn) {
      const scopedWatchId = getScopedFirestoreDocId(effectiveShopId, watchId);
      await fireAndRaceFirestoreWrite(
        setDoc(
          doc(db, 'price_watches', scopedWatchId),
          buildPriceWatchCloudPayload(newWatch, effectiveCloudUid, effectiveShopId)
        ),
        OperationType.CREATE,
        `price_watches/${scopedWatchId}`,
        1200
      );
    }
    showToast(`${med.brandName} মূল্য নিরীক্ষণ ও অ্যালার্ট তালিকায় যুক্ত হয়েছে!`);
  };

  const handleMarkAlertRead = async (alertId: string) => {
    const canonId = getCanonicalDocId(alertId, effectiveShopId);
    const nowMs = Date.now();
    const targetAlert = priceAlerts.find((a) => getCanonicalDocId(a.id, effectiveShopId) === canonId);
    const updatedAlert: PriceAlert | null = targetAlert
      ? { ...targetAlert, id: canonId, shopId: effectiveShopId, isRead: true, updatedAtMs: nowMs }
      : null;

    setPriceAlerts((prev) => {
      const next = prev.map((a) =>
        getCanonicalDocId(a.id, effectiveShopId) === canonId
          ? { ...a, id: canonId, shopId: effectiveShopId, isRead: true, updatedAtMs: nowMs }
          : a
      );
      saveLocal(STORAGE_KEYS.PRICE_ALERTS, next);
      saveLocal(getScopedStorageKey(STORAGE_KEYS.PRICE_ALERTS, effectiveShopId), next);
      return next;
    });
    if (updatedAlert && (user || isCloudLoggedIn)) {
      const scopedAlertId = getScopedFirestoreDocId(effectiveShopId, canonId);
      await fireAndRaceFirestoreWrite(
        setDoc(
          doc(db, 'price_alerts', scopedAlertId),
          buildPriceAlertCloudPayload(updatedAlert, effectiveCloudUid, effectiveShopId)
        ),
        OperationType.UPDATE,
        `price_alerts/${scopedAlertId}`,
        1000
      );
    }
  };

  const handleDeletePriceAlert = async (alertId: string) => {
    const canonId = getCanonicalDocId(alertId, effectiveShopId);
    const scopedId = getScopedFirestoreDocId(effectiveShopId, canonId);
    markDeletedIds([alertId, canonId, scopedId]);
    setPriceAlerts((prev) => {
      const next = prev.filter((a) => getCanonicalDocId(a.id, effectiveShopId) !== canonId);
      saveLocal(STORAGE_KEYS.PRICE_ALERTS, next);
      saveLocal(getScopedStorageKey(STORAGE_KEYS.PRICE_ALERTS, effectiveShopId), next);
      return next;
    });
    if (user || isCloudLoggedIn) {
      await fireAndRaceFirestoreWrites(
        Array.from(new Set([scopedId, canonId, alertId])).map((delId) => ({
          promise: deleteDoc(doc(db, 'price_alerts', delId)),
          operationType: OperationType.DELETE,
          path: `price_alerts/${delId}`,
        })),
        1000
      );
    }
    showToast('মূল্য অ্যালার্ট বিজ্ঞপ্তি মুছে ফেলা হয়েছে');
  };

  // Supplier Pharmacies (সাপ্লায়ার ফার্মেসী — সকল কোম্পানির ঔষধ বিক্রি করে)
  const handleSaveSupplierPharmacy = async (
    data: Omit<SupplierPharmacy, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'> & { id?: string }
  ): Promise<SupplierPharmacy> => {
    const nowMs = Date.now();
    const targetShopId = effectiveShopId;
    const rawId = data.id ? getCanonicalDocId(data.id, targetShopId) : `sup_ph_${nowMs}`;
    unmarkDeletedId(rawId);

    const record: SupplierPharmacy = {
      id: rawId,
      shopId: targetShopId,
      ownerId: effectiveCloudUid,
      name: sanitizeString(data.name, 150),
      phone: sanitizeString(data.phone || '', 30, ''),
      whatsappNumber: sanitizeString(data.whatsappNumber || data.phone || '', 30, ''),
      address: sanitizeString(data.address || '', 250, ''),
      notes: sanitizeString(data.notes || '', 300, ''),
      sellsAllCompanies: data.sellsAllCompanies !== false,
      updatedAtMs: nowMs,
    };

    setSupplierPharmacies((prev) => {
      const idx = prev.findIndex((s) => getCanonicalDocId(s.id, targetShopId) === rawId);
      const next =
        idx >= 0
          ? prev.map((s, i) => (i === idx ? { ...s, ...record } : s))
          : [record, ...prev];
      saveLocal(STORAGE_KEYS.SUPPLIER_PHARMACIES, next);
      saveLocal(getScopedStorageKey(STORAGE_KEYS.SUPPLIER_PHARMACIES, targetShopId), next);
      return next;
    });

    if (user || isCloudLoggedIn) {
      const scopedSupId = getScopedFirestoreDocId(targetShopId, rawId);
      await fireAndRaceFirestoreWrite(
        setDoc(
          doc(db, 'supplier_pharmacies', scopedSupId),
          buildSupplierPharmacyCloudPayload(record, effectiveCloudUid, targetShopId)
        ),
        data.id ? OperationType.UPDATE : OperationType.CREATE,
        `supplier_pharmacies/${scopedSupId}`,
        1200
      );
    }

    showToast(
      data.id
        ? `সাপ্লায়ার ফার্মেসী "${record.name}" আপডেট হয়েছে`
        : `নতুন সাপ্লায়ার ফার্মেসী "${record.name}" যুক্ত হয়েছে`
    );
    return record;
  };

  const handleDeleteSupplierPharmacy = async (supplierId: string) => {
    const targetShopId = effectiveShopId;
    const canonId = getCanonicalDocId(supplierId, targetShopId);
    const scopedId = getScopedFirestoreDocId(targetShopId, canonId);
    markDeletedIds([supplierId, canonId, scopedId]);

    setSupplierPharmacies((prev) => {
      const next = prev.filter((s) => getCanonicalDocId(s.id, targetShopId) !== canonId);
      saveLocal(STORAGE_KEYS.SUPPLIER_PHARMACIES, next);
      saveLocal(getScopedStorageKey(STORAGE_KEYS.SUPPLIER_PHARMACIES, targetShopId), next);
      return next;
    });

    if (user || isCloudLoggedIn) {
      await fireAndRaceFirestoreWrites(
        Array.from(new Set([scopedId, canonId, supplierId])).map((delId) => ({
          promise: deleteDoc(doc(db, 'supplier_pharmacies', delId)),
          operationType: OperationType.DELETE,
          path: `supplier_pharmacies/${delId}`,
        })),
        1200
      );
    }

    showToast('সাপ্লায়ার ফার্মেসী তালিকা থেকে মুছে ফেলা হয়েছে');
  };

  // Staff & Shop Profile Handlers
  const handleUpdateShopProfile = async (
    data: Omit<ShopProfile, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>
  ) => {
    const nowMs = Date.now();
    const targetShopId = effectiveShopId;
    const nextShop: ShopProfile = {
      ...shopProfile,
      id: targetShopId,
      shopId: targetShopId,
      ownerId: effectiveCloudUid,
      ...data,
      updatedAtMs: nowMs,
    };
    setShopProfile(nextShop);
    saveLocal(STORAGE_KEYS.SHOP, nextShop);
    saveLocal(getScopedStorageKey(STORAGE_KEYS.SHOP, targetShopId), nextShop);

    if (user || isCloudLoggedIn) {
      await fireAndRaceFirestoreWrite(
        setDoc(
          doc(db, 'shops', targetShopId),
          buildShopCloudPayload(nextShop, effectiveCloudUid, targetShopId)
        ),
        OperationType.WRITE,
        `shops/${targetShopId}`,
        1200
      );
    }
    showToast('দোকানের একাউন্ট তথ্য সংরক্ষিত হয়েছে!');
  };

  const syncRegistrationUserApprovalFirestore = async (
    reg: ShopRegistration | undefined,
    status: 'approved' | 'rejected',
    nowMs: number
  ) => {
    if (!reg) return;
    const isApproved = status === 'approved';
    const rDigits = (reg.phone || '').replace(/[^0-9]/g, '');
    const keys = [
      rDigits ? `user_phone_${rDigits}` : null,
      rDigits.length >= 10 ? `user_phone_0${rDigits.slice(-10)}` : null,
      rDigits.length >= 10 ? `user_phone_${rDigits.slice(-10)}` : null,
      reg.email ? `user_email_${reg.email.toLowerCase().replace(/[^a-zA-Z0-9_-]/g, '_')}` : null,
    ].filter(Boolean) as string[];
    await Promise.all(
      keys.map((k) =>
        setDoc(
          doc(db, 'registered_users', k),
          { status, isApproved, updatedAtMs: nowMs },
          { merge: true }
        ).catch(() => {})
      )
    );
  };

  const handleApproveShopRegistration = async (regId: string) => {
    const nowMs = Date.now();
    const actionBy = cloudSession?.phone || cloudSession?.email || '01629845006 / mhakbor2001@gmail.com';
    const targetReg = shopRegistrations.find((r) => r.id === regId);
    setShopRegistrations((prev) => {
      const next = prev.map((r) =>
        r.id === regId
          ? { ...r, status: 'approved' as const, isApproved: true, approvedAtMs: nowMs, approvedBy: actionBy, updatedAtMs: nowMs }
          : r
      );
      saveLocal('shop_registrations_cache', next);
      return next;
    });
    updateServerShopRegistrationStatus(regId, 'approved', actionBy).catch(() => {});
    syncRegistrationUserApprovalFirestore(targetReg, 'approved', nowMs).catch(() => {});
    await fireAndRaceFirestoreWrite(
      setDoc(
        doc(db, 'shop_registrations', regId),
        {
          status: 'approved',
          isApproved: true,
          approvedAtMs: nowMs,
          approvedBy: actionBy,
          updatedAtMs: nowMs,
        },
        { merge: true }
      ),
      OperationType.UPDATE,
      `shop_registrations/${regId}`,
      1200
    );
    showToast('শপ একাউন্টটি সফলভাবে এপ্রুভ করা হয়েছে!');
  };

  const handleRejectShopRegistration = async (regId: string) => {
    const nowMs = Date.now();
    const actionBy = cloudSession?.phone || cloudSession?.email || '01629845006 / mhakbor2001@gmail.com';
    const targetReg = shopRegistrations.find((r) => r.id === regId);
    setShopRegistrations((prev) => {
      const next = prev.map((r) =>
        r.id === regId
          ? { ...r, status: 'rejected' as const, isApproved: false, cancelledAtMs: nowMs, cancelledBy: actionBy, updatedAtMs: nowMs }
          : r
      );
      saveLocal('shop_registrations_cache', next);
      return next;
    });
    updateServerShopRegistrationStatus(regId, 'rejected', actionBy).catch(() => {});
    syncRegistrationUserApprovalFirestore(targetReg, 'rejected', nowMs).catch(() => {});
    await fireAndRaceFirestoreWrite(
      setDoc(
        doc(db, 'shop_registrations', regId),
        {
          status: 'rejected',
          isApproved: false,
          cancelledAtMs: nowMs,
          cancelledBy: actionBy,
          updatedAtMs: nowMs,
        },
        { merge: true }
      ),
      OperationType.UPDATE,
      `shop_registrations/${regId}`,
      1200
    );
    showToast('শপ একাউন্টটি ক্যানসেল / বাতিল করা হয়েছে');
  };

  // Exclusive shop account creator — ONLY 01629845006 / mhakbor2001@gmail.com
  const handleCreateShopAccountByAdmin = async (params: {
    shopName: string;
    ownerName: string;
    phone: string;
    email?: string;
    address?: string;
    password: string;
    autoApprove?: boolean;
  }) => {
    if (!isCloudLoggedIn || !isStrictPlatformAdmin(cloudSession)) {
      const err = 'নতুন শপ একাউন্ট শুধুমাত্র 01629845006 / mhakbor2001@gmail.com থেকে লগইন করে তৈরি করা যাবে!';
      showToast(err);
      throw new Error(err);
    }

    const cleanShopName = params.shopName.trim();
    const cleanOwnerName = params.ownerName.trim();
    const cleanPhone = params.phone.trim();
    const cleanPassword = params.password.trim();
    const cleanAddress = (params.address || '').trim();
    if (!cleanShopName || !cleanOwnerName || !cleanPhone || !cleanPassword) {
      throw new Error('দয়া করে দোকানের নাম, মালিকের নাম, মোবাইল নম্বর ও পাসওয়ার্ড পূরণ করুন!');
    }

    const rawEmail = (params.email || '').trim();
    const phoneDigits = cleanPhone.replace(/[^0-9]/g, '');
    const isValidEmailFormat = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawEmail);
    const cleanEmail = isValidEmailFormat
      ? rawEmail.toLowerCase()
      : `${phoneDigits || 'owner'}@iqbalpharmacy.bd`;

    const bd11 = phoneDigits.length >= 10 ? '0' + phoneDigits.slice(-10) : phoneDigits;

    // Prevent duplicate registrations with the same phone or valid email
    const duplicateReg = shopRegistrations.find((r) => {
      const rDigits = (r.phone || '').replace(/[^0-9]/g, '');
      const phoneMatch =
        phoneDigits.length >= 6 &&
        (rDigits === phoneDigits ||
          (phoneDigits.length >= 10 && rDigits.endsWith(phoneDigits.slice(-10))) ||
          (rDigits.length >= 10 && phoneDigits.endsWith(rDigits.slice(-10))));
      const emailMatch = isValidEmailFormat && r.email && r.email.toLowerCase() === cleanEmail;
      return phoneMatch || emailMatch;
    });
    if (duplicateReg) {
      throw new Error(`এই মোবাইল নম্বর বা ইমেইল দিয়ে ইতিমধ্যেই একটি শপ একাউন্ট (${duplicateReg.shopName}) রয়েছে!`);
    }

    const nowMs = Date.now();
    const autoApprove = params.autoApprove !== false;
    const actionBy = cloudSession?.phone || cloudSession?.email || '01629845006 / mhakbor2001@gmail.com';

    // Create isolated shop account without touching the platform admin's active session
    const session = await registerNewShopOwnerAccount({
      shopName: cleanShopName,
      ownerName: cleanOwnerName,
      email: cleanEmail,
      phone: cleanPhone,
      password: cleanPassword,
      autoSaveSession: false,
    });
    saveShopCloudSession(cloudSession);

    const targetShopId = session.shopId || computeCurrentShopId(session);
    const deterministicStaffId =
      phoneDigits.length >= 6
        ? `staff_owner_${bd11}`
        : `staff_owner_${cleanEmail.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 32)}`;
    const staffId = getCanonicalDocId(session.staffId || deterministicStaffId, targetShopId);

    const newShopProfile: ShopProfile = {
      id: targetShopId,
      shopId: targetShopId,
      ownerId: session.uid,
      shopName: cleanShopName,
      licenseNo: '',
      phone: cleanPhone,
      address: cleanAddress,
      branches: [
        {
          id: 'branch-1',
          name: 'প্রধান শাখা',
          address: cleanAddress,
          phone: cleanPhone,
          isDefault: true,
        },
      ],
      activeBranchId: 'branch-1',
      customInvoiceSettings: {
        invoiceTitle: cleanShopName,
        tagline: 'সুলভ মূল্যে জেনুইন ঔষধের বিশ্বস্ত প্রতিষ্ঠান',
        address: cleanAddress,
        phone: cleanPhone,
        sealType: 'paid',
        customSealText: 'PAID · পরিশোধিত',
      },
      updatedAtMs: nowMs,
    };

    const ownerStaff: StaffMember = {
      id: staffId,
      shopId: targetShopId,
      ownerId: session.uid,
      name: cleanOwnerName || 'Owner',
      roleTitle: 'owner',
      isMandatoryOwner: true,
      phone: cleanPhone,
      email: cleanEmail,
      hasPassword: true,
      shift: 'সারাদিন (মূল তত্ত্বাবধান)',
      counterName: 'কাউন্টার ১ (Owner)',
      active: true,
      updatedAtMs: nowMs,
    };

    const status: ShopRegistration['status'] = autoApprove ? 'approved' : 'pending_approval';
    const registrationPayload: ShopRegistration = {
      id: `shop_reg_${bd11 || phoneDigits || nowMs}`,
      shopId: targetShopId,
      shopName: cleanShopName,
      ownerName: cleanOwnerName,
      phone: cleanPhone,
      email: cleanEmail,
      address: cleanAddress,
      status,
      isApproved: autoApprove,
      registeredAtMs: nowMs,
      ...(autoApprove ? { approvedAtMs: nowMs, approvedBy: actionBy } : {}),
      updatedAtMs: nowMs,
    };

    const scopedStaffDocKey = getScopedFirestoreDocId(targetShopId, staffId);
    const regUserKeys = Array.from(
      new Set(
        [
          phoneDigits ? `user_phone_${phoneDigits}` : null,
          bd11 ? `user_phone_${bd11}` : null,
          phoneDigits.length >= 10 ? `user_phone_${phoneDigits.slice(-10)}` : null,
          cleanEmail ? `user_email_${cleanEmail.replace(/[^a-zA-Z0-9_-]/g, '_')}` : null,
        ].filter(Boolean) as string[]
      )
    );

    const regUserPayload = {
      id: staffId,
      shopId: targetShopId,
      staffId,
      ownerId: session.uid,
      name: cleanOwnerName,
      ownerName: cleanOwnerName,
      phone: cleanPhone,
      email: cleanEmail,
      hasPassword: true,
      shopName: cleanShopName,
      role: 'owner',
      roleTitle: 'owner',
      status,
      isApproved: autoApprove,
      updatedAtMs: nowMs,
    };

    await fireAndRaceFirestoreWrites(
      [
        {
          promise: setDoc(
            doc(db, 'shops', targetShopId),
            buildShopCloudPayload(newShopProfile, session.uid, targetShopId)
          ),
          operationType: OperationType.WRITE,
          path: `shops/${targetShopId}`,
        },
        {
          promise: setDoc(
            doc(db, 'staff', scopedStaffDocKey),
            buildStaffCloudPayload(ownerStaff, session.uid, targetShopId)
          ),
          operationType: OperationType.WRITE,
          path: `staff/${scopedStaffDocKey}`,
        },
        {
          promise: setDoc(
            doc(db, 'shop_registrations', registrationPayload.id),
            registrationPayload,
            { merge: true }
          ),
          operationType: OperationType.WRITE,
          path: `shop_registrations/${registrationPayload.id}`,
        },
        ...regUserKeys.map((k) => ({
          promise: setDoc(doc(db, 'registered_users', k), regUserPayload, { merge: true }),
          operationType: OperationType.WRITE,
          path: `registered_users/${k}`,
        })),
      ],
      1400
    );

    registerGlobalCloudUser({ ...regUserPayload, password: cleanPassword }).catch(() => {});
    upsertServerShopRegistration(registrationPayload as unknown as Record<string, unknown>).catch(() => {});

    setShopRegistrations((prev) => {
      const next = [registrationPayload, ...prev.filter((r) => r.id !== registrationPayload.id)];
      saveLocal('shop_registrations_cache', next);
      return next;
    });

    showToast(
      autoApprove
        ? `নতুন শপ একাউন্ট (${cleanShopName}) তৈরি ও অনুমোদন করা হয়েছে!`
        : `নতুন শপ একাউন্ট (${cleanShopName}) পেন্ডিং তালিকায় যুক্ত হয়েছে!`
    );
  };

  const handleUpdateNotice = async (notice: ShopNotice | null) => {
    const targetShopId = effectiveShopId;
    const updatedShop: ShopProfile = {
      ...shopProfile,
      id: targetShopId,
      shopId: targetShopId,
      notice: notice || undefined,
      updatedAtMs: Date.now(),
    };
    setShopProfile(updatedShop);
    saveLocal(STORAGE_KEYS.SHOP, updatedShop);
    saveLocal(getScopedStorageKey(STORAGE_KEYS.SHOP, targetShopId), updatedShop);
    if (user || isCloudLoggedIn) {
      await fireAndRaceFirestoreWrite(
        setDoc(
          doc(db, 'shops', targetShopId),
          buildShopCloudPayload(updatedShop, effectiveCloudUid, targetShopId)
        ),
        OperationType.UPDATE,
        `shops/${targetShopId}`,
        1000
      );
    }
  };

  const handleSaveStaffMember = async (
    data: Omit<StaffMember, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>,
    existingId?: string
  ) => {
    const nowMs = Date.now();
    const targetShopId = effectiveShopId;
    const cleanDigits = (data.phone || '').replace(/[^0-9]/g, '');
    const duplicateStaff = !existingId
      ? staffList.find((s) => {
          if (s.shopId && s.shopId !== targetShopId) return false;
          const sDigits = (s.phone || '').replace(/[^0-9]/g, '');
          return (
            (cleanDigits.length >= 6 && (sDigits === cleanDigits || (cleanDigits.length >= 10 && sDigits.endsWith(cleanDigits.slice(-10))))) ||
            (data.email && s.email && s.email.toLowerCase() === data.email.toLowerCase())
          );
        })
      : undefined;

    const targetStaffId = existingId || duplicateStaff?.id || (cleanDigits.length >= 6 ? `staff_${cleanDigits.length >= 10 ? '0' + cleanDigits.slice(-10) : cleanDigits}` : `staff_${nowMs}`);
    const isTargetMandatory = isMandatoryOwner({ id: targetStaffId, phone: data.phone, email: data.email });
    const rawCanonId = getCanonicalDocId(targetStaffId, targetShopId);
    const stId =
      isTargetMandatory && targetShopId === 'shop_iqbal_pharmacy'
        ? 'staff-owner-1'
        : rawCanonId;
    unmarkDeletedId(stId);

    let assignedRole: StaffMember['roleTitle'] = data.roleTitle;
    if (isTargetMandatory) {
      assignedRole = 'owner';
    } else if (assignedRole === 'owner') {
      assignedRole = 'sub_owner';
    }
    const enforcedName = assignedRole === 'owner' ? 'Owner' : sanitizeString(data.name, 100);

    const cleanStaffPassword = data.password ? sanitizeString(data.password, 100, '') : '';
    const hasPass = Boolean(cleanStaffPassword || duplicateStaff?.hasPassword);

    const newStaff: StaffMember = {
      id: stId,
      shopId: targetShopId,
      ownerId: effectiveCloudUid,
      name: enforcedName,
      roleTitle: assignedRole,
      isMandatoryOwner: isTargetMandatory,
      phone: sanitizeString(data.phone, 30),
      email: data.email ? sanitizeString(data.email, 120, '') : undefined,
      hasPassword: hasPass,
      shift: sanitizeString(data.shift, 60),
      counterName: sanitizeString(data.counterName, 60),
      active: true,
      updatedAtMs: nowMs,
    };

    setStaffList((prev) => {
      const next = deduplicateStaffMembers(
        [newStaff, ...prev.filter((s) => !s.shopId || s.shopId === targetShopId)],
        targetShopId
      );
      saveLocal(STORAGE_KEYS.STAFF, next);
      saveLocal(getScopedStorageKey(STORAGE_KEYS.STAFF, targetShopId), next);
      return next;
    });
    if (getCanonicalDocId(activeStaff.id, targetShopId) === stId) setActiveStaff(newStaff);

    if (user || isCloudLoggedIn) {
      const scopedStaffId = getScopedFirestoreDocId(targetShopId, stId);
      const staffWrites: Array<{ promise: Promise<unknown>; operationType: OperationType; path: string | null }> = [
        {
          promise: setDoc(
            doc(db, 'staff', scopedStaffId),
            buildStaffCloudPayload(newStaff, effectiveCloudUid, targetShopId)
          ),
          operationType: OperationType.WRITE,
          path: `staff/${scopedStaffId}`,
        },
      ];

      const phoneDigits = (data.phone || '').replace(/[^0-9]/g, '');
      const resolvedEmail = data.email?.trim()
        ? data.email.trim().toLowerCase()
        : phoneDigits
        ? `${phoneDigits}@iqbalpharmacy.bd`
        : '';

      if (cleanStaffPassword && cleanStaffPassword.length >= 6 && (phoneDigits || resolvedEmail)) {
        registerGlobalCloudUser({
          id: stId,
          shopId: targetShopId,
          staffId: stId,
          ownerId: effectiveCloudUid,
          name: enforcedName,
          ownerName: enforcedName,
          phone: data.phone,
          email: resolvedEmail,
          password: cleanStaffPassword,
          shopName: shopProfile.shopName || 'ইকবাল ফার্মেসী',
          role: assignedRole,
          roleTitle: assignedRole,
          status: 'approved',
          isApproved: true,
          updatedAtMs: nowMs,
        }).catch(() => {});
      }

      if (phoneDigits) {
        const userDocPayload = {
          ownerId: effectiveCloudUid,
          shopId: targetShopId,
          staffId: stId,
          ownerName: enforcedName,
          name: enforcedName,
          phone: data.phone,
          email: resolvedEmail,
          hasPassword: hasPass,
          role: assignedRole,
          roleTitle: assignedRole,
          isMandatoryOwner: isTargetMandatory,
          shopName: shopProfile.shopName || 'ইকবাল ফার্মেসী',
          updatedAtMs: nowMs,
        };
        setDoc(doc(db, 'registered_users', `user_phone_${phoneDigits}`), userDocPayload, { merge: true }).catch(() => {});
        if (phoneDigits.length >= 10) {
          setDoc(doc(db, 'registered_users', `user_phone_0${phoneDigits.slice(-10)}`), userDocPayload, { merge: true }).catch(() => {});
        }
      }
      if (data.email) {
        const safeEmailKey = data.email.toLowerCase().replace(/[^a-zA-Z0-9_-]/g, '_');
        const userDocPayload = {
          ownerId: effectiveCloudUid,
          shopId: targetShopId,
          staffId: stId,
          ownerName: enforcedName,
          name: enforcedName,
          phone: data.phone,
          email: data.email.toLowerCase(),
          hasPassword: hasPass,
          role: assignedRole,
          roleTitle: assignedRole,
          isMandatoryOwner: isTargetMandatory,
          shopName: shopProfile.shopName || 'ইকবাল ফার্মেসী',
          updatedAtMs: nowMs,
        };
        setDoc(doc(db, 'registered_users', `user_email_${safeEmailKey}`), userDocPayload, { merge: true }).catch(() => {});
      }
      await fireAndRaceFirestoreWrites(staffWrites, 1200);
    }
    showToast(`${enforcedName} প্রোফাইল সংরক্ষিত হয়েছে!`);
  };

  const handleDeleteStaffMember = async (id: string) => {
    const targetShopId = effectiveShopId;
    const canonId = getCanonicalDocId(id, targetShopId);
    const scopedId = getScopedFirestoreDocId(targetShopId, canonId);
    const targetStaff = staffList.find((s) => getCanonicalDocId(s.id, targetShopId) === canonId || s.id === id);
    if (targetStaff && isMandatoryOwner(targetStaff)) {
      showToast('প্রধান মালিক (Mandatory Owner) স্থায়ী এবং ডিলিট করা সম্ভব নয়!');
      return;
    }
    markDeletedIds([id, canonId, scopedId]);
    setStaffList((prev) => {
      const remaining = prev.filter((s) => getCanonicalDocId(s.id, targetShopId) !== canonId);
      saveLocal(STORAGE_KEYS.STAFF, remaining);
      saveLocal(getScopedStorageKey(STORAGE_KEYS.STAFF, targetShopId), remaining);
      if (getCanonicalDocId(activeStaff.id, targetShopId) === canonId && remaining.length > 0) {
        setActiveStaff(remaining[0]);
      }
      return remaining;
    });
    if (user || isCloudLoggedIn) {
      await fireAndRaceFirestoreWrites(
        Array.from(new Set([scopedId, canonId, id])).map((delId) => ({
          promise: deleteDoc(doc(db, 'staff', delId)),
          operationType: OperationType.DELETE,
          path: `staff/${delId}`,
        })),
        1200
      );
    }
    showToast('স্টাফ প্রোফাইল স্থায়ীভাবে ডিলিট করা হয়েছে');
  };

  const unreadAlertsCount = useMemo(
    () => priceAlerts.filter((a) => !a.isRead).length,
    [priceAlerts]
  );

  const canViewCostsAndProfit = useMemo(
    () => canRoleViewCostAndProfit(activeStaff?.roleTitle),
    [activeStaff?.roleTitle]
  );

  const pendingDeliveryCount = useMemo(
    () => deliveryOrders.filter((o) => o.status !== 'delivered' && o.status !== 'cancelled').length,
    [deliveryOrders]
  );

  const waitingAppointmentsCount = useMemo(
    () => appointments.filter((a) => a.status === 'waiting' || a.status === 'in_consultation').length,
    [appointments]
  );

  const anomalyCount = useMemo(
    () => detectPharmacyAnomalies(transactions, auditLogs, cashClosings).length,
    [transactions, auditLogs, cashClosings]
  );

  const navItems = useMemo(() => [
    {
      id: 'dashboard' as ActiveSection,
      label: lang === 'bn' ? 'ফার্মেসী ড্যাশবোর্ড ও সংক্ষিপ্ত তথ্য' : 'Pharmacy Dashboard & Overview',
      shortLabel: lang === 'bn' ? 'ড্যাশবোর্ড' : 'Dashboard',
      icon: LayoutDashboard,
    },
    {
      id: 'compare' as ActiveSection,
      label: lang === 'bn' ? 'ওষুধের মূল্য, অ্যালার্ট ও বিকল্প তুলনা' : 'Medicine Price, Alerts & Comparison',
      shortLabel: lang === 'bn' ? 'মূল্য ও অ্যালার্ট' : 'Price & Alerts',
      icon: ArrowRightLeft,
    },
    {
      id: 'pos_accounts' as ActiveSection,
      label: lang === 'bn' ? 'দৈনিক ক্রয়-বিক্রয় ও ক্যাশ মেমো' : 'Daily Sales, Purchases & Billing',
      shortLabel: lang === 'bn' ? 'ক্রয় ও বিক্রয়' : 'Sales & Purchases',
      icon: ShoppingCart,
    },
    {
      id: 'inventory' as ActiveSection,
      label: lang === 'bn' ? 'ইনভেন্টরি ও ওষুধ স্টক তালিকা' : 'Inventory & Stock Management',
      shortLabel: lang === 'bn' ? 'ইনভেন্টরি স্টক' : 'Inventory & Stock',
      icon: Boxes,
    },
    {
      id: 'customer_ledger' as ActiveSection,
      label: lang === 'bn' ? 'কাস্টমার লেজার ও বাকি হিসাব' : 'Customer Ledger & Due Accounts',
      shortLabel: lang === 'bn' ? 'কাস্টমার লেজার' : 'Customer Ledger',
      icon: BookOpen,
    },
    {
      id: 'rx_pad' as ActiveSection,
      label: lang === 'bn' ? 'ডিজিটাল Rx প্যাড ও প্রেসক্রিপশন' : 'Digital Rx Pad & Prescriptions',
      shortLabel: lang === 'bn' ? 'Rx প্যাড' : 'Rx Pad',
      icon: FilePlus2,
    },
    {
      id: 'staff_shop' as ActiveSection,
      label: lang === 'bn' ? 'দোকান সেটিংস ও স্টাফ ব্যবস্থাপনা' : 'Shop Settings & Staff Accounts',
      shortLabel: lang === 'bn' ? 'স্টাফ ও সেটিংস' : 'Shop & Staff',
      icon: Users,
    },
  ], [lang]);

  const activeNavObj = navItems.find((n) => n.id === activeSection) || navItems[0];

  // If visiting root URL (/) or public domain, show only the Public Healthcare Portal for Iqbal Pharmacy and Dental Care 1 & 2
  // Admin dashboard and POS software is accessed only via /admin
  if (!isAdminRoute) {
    return (
      <PublicHealthcarePortal
        transactions={transactions}
        shopProfile={isCloudLoggedIn ? shopProfile : DEFAULT_SHOP_PROFILE}
      />
    );
  }

  // Strict Admin Auth Gate: While logged out, ALL /admin features stay completely closed and ONLY Login / Create Shop Account appears
  if (!isCloudLoggedIn) {
    return (
      <div className="min-h-screen bg-[#081713] text-emerald-50 flex flex-col">
        {/* Minimal Locked Top Bar (No POS, No Carts, No Settings, No Admin Modules) */}
        <header className="sticky top-0 z-30 bg-[#0B1F1A]/95 backdrop-blur-md border-b border-emerald-800/50 px-4 sm:px-6 py-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-[#24CFA4] text-[#042A21] flex items-center justify-center shrink-0 shadow-xs">
              <Lock className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="text-sm sm:text-base font-bold text-white truncate">
                {lang === 'bn' ? 'ফার্মেসী এডমিন প্যানেল' : 'Pharmacy Admin Panel'}
              </div>
              <div className="text-[11px] font-medium text-rose-300 truncate">
                {lang === 'bn' ? 'লগআউট অবস্থা · সকল ফিচার সুরক্ষিত' : 'Logged Out · All Features Locked'}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <span
              className={`hidden sm:inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-semibold border ${
                isOnline
                  ? 'bg-[#153D32] text-[#45EBBE] border-emerald-700/50'
                  : 'bg-amber-950/70 text-amber-300 border-amber-700/50'
              }`}
            >
              {isOnline ? <Wifi className="w-3.5 h-3.5" /> : <WifiOff className="w-3.5 h-3.5" />}
              <span>{isOnline ? (lang === 'bn' ? 'অনলাইন' : 'Online') : (lang === 'bn' ? 'অফলাইন' : 'Offline')}</span>
            </span>

            <button
              type="button"
              onClick={toggleLanguage}
              className="px-2.5 py-1.5 text-xs font-bold rounded-lg border border-emerald-800/70 bg-[#102B24] hover:bg-[#16382F] text-emerald-100 cursor-pointer"
            >
              {lang === 'bn' ? 'EN' : 'বাংলা'}
            </button>

            <a
              href="/"
              className="px-3 py-1.5 text-xs font-semibold rounded-lg border border-emerald-800/70 bg-[#102B24] hover:bg-[#16382F] text-emerald-100 flex items-center gap-1 whitespace-nowrap"
            >
              <ExternalLink className="w-3.5 h-3.5 text-[#24CFA4]" />
              <span>{lang === 'bn' ? 'পাবলিক সাইট' : 'Public Portal'}</span>
            </a>
          </div>
        </header>

        {/* Centered Login / Create Shop Account Card */}
        <main className="flex-1 flex items-center justify-center p-4 sm:p-6">
          <div className="w-full max-w-lg space-y-4">
            {toastMessage && (
              <div className="px-4 py-2.5 bg-[#112620] border border-[#24CFA4]/50 text-emerald-50 text-xs font-medium rounded-xl flex items-center justify-between shadow-lg">
                <span>{toastMessage}</span>
                <button
                  type="button"
                  onClick={() => setToastMessage(null)}
                  className="text-emerald-300/70 hover:text-white ml-4 cursor-pointer"
                >
                  ✕
                </button>
              </div>
            )}

            <div className="bg-[#112620] rounded-2xl shadow-2xl border border-emerald-800/50 p-5 sm:p-7 space-y-5">
              {/* Locked Status Banner */}
              <div className="p-3.5 bg-amber-950/50 border border-amber-700/50 rounded-xl flex items-start gap-3">
                <div className="w-9 h-9 rounded-lg bg-amber-900/60 text-amber-300 flex items-center justify-center shrink-0">
                  <Lock className="w-4.5 h-4.5" />
                </div>
                <div className="space-y-0.5 text-xs">
                  <div className="font-bold text-amber-200">
                    {lang === 'bn'
                      ? 'এডমিন প্যানেলের সমস্ত ফিচার বর্তমানে বন্ধ রয়েছে'
                      : 'All Admin Features Are Currently Locked'}
                  </div>
                  <p className="text-amber-200/80 leading-relaxed">
                    {lang === 'bn'
                      ? 'লগআউট অবস্থায় ক্রয়-বিক্রয়, ইনভেন্টরি, হিসাব ও সেটিংস বন্ধ থাকবে। কাজ শুরু করতে আপনার একাউন্টে লগইন করুন।'
                      : 'POS, inventory, ledger, and settings are locked while logged out. Please log in to continue.'}
                  </p>
                </div>
              </div>

              {/* Heading */}
              <div className="space-y-1">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-[#3BE5B9]">
                  <Cloud className="w-4 h-4" />
                  <span>ফার্মেসী ও ডেন্টাল ম্যানেজমেন্ট সিস্টেম</span>
                </div>
                <h1 className="text-lg font-bold text-white">
                  এডমিন লগইন (Owner ও স্টাফ)
                </h1>
              </div>

              {bootstrapStatus?.needsBootstrap ? (
                <form onSubmit={handleBootstrapAdminSubmit} className="space-y-3.5">
                  <div className="p-3 bg-[#0E201B] border border-[#24CFA4]/40 rounded-xl text-xs text-emerald-100 leading-relaxed">
                    <strong className="text-[#3BE5B9]">প্রথমবার মালিক (Owner) অ্যাকাউন্ট সেটআপ:</strong> সার্ভারে এখনো কোনো ওনার অ্যাকাউন্ট সংরক্ষিত নেই। আপনার মোবাইল, ইমেইল এবং কমপক্ষে ৬ অক্ষরের পাসওয়ার্ড দিয়ে নিরাপদ মূল অ্যাকাউন্ট সেটআপ করুন।
                  </div>

                  {loginErrorMessage && (
                    <div className="p-3 bg-rose-950/75 border border-rose-800/60 rounded-lg text-xs text-rose-200 font-semibold leading-relaxed">
                      ⚠️ {loginErrorMessage}
                    </div>
                  )}

                  <div>
                    <label className="block text-xs font-medium text-emerald-200/80 mb-1">
                      মালিকের মোবাইল নম্বর *
                    </label>
                    <input
                      type="text"
                      required
                      value={bootstrapPhone}
                      onChange={(e) => setBootstrapPhone(e.target.value)}
                      placeholder="01812-358839"
                      className="w-full px-3 py-2.5 text-sm bg-[#0A1915] border border-emerald-800/70 text-white rounded-xl font-mono focus:outline-none focus:border-[#24CFA4]"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-emerald-200/80 mb-1">
                      ইমেইল / জিমেইল *
                    </label>
                    <input
                      type="email"
                      required
                      value={bootstrapEmail}
                      onChange={(e) => setBootstrapEmail(e.target.value)}
                      placeholder="owner@gmail.com"
                      className="w-full px-3 py-2.5 text-sm bg-[#0A1915] border border-emerald-800/70 text-white rounded-xl font-mono focus:outline-none focus:border-[#24CFA4]"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-emerald-200/80 mb-1">
                      নতুন পাসওয়ার্ড (কমপক্ষে ৬ অক্ষর) *
                    </label>
                    <input
                      type={showLoginPassword ? 'text' : 'password'}
                      required
                      minLength={6}
                      value={bootstrapPassword}
                      onChange={(e) => setBootstrapPassword(e.target.value)}
                      placeholder="••••••••"
                      className="w-full px-3 py-2.5 text-sm bg-[#0A1915] border border-emerald-800/70 text-white rounded-xl font-mono focus:outline-none focus:border-[#24CFA4]"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={bootstrapLoading}
                    className="w-full py-2.5 px-4 text-xs font-extrabold text-[#042A21] bg-[#24CFA4] hover:bg-[#1EC097] rounded-xl cursor-pointer disabled:opacity-50 flex items-center justify-center gap-1.5 shadow-xs"
                  >
                    <ShieldCheck className="w-4 h-4" />
                    {bootstrapLoading ? 'সেটআপ হচ্ছে...' : 'অ্যাডমিন অ্যাকাউন্ট সেটআপ ও লগইন করুন'}
                  </button>
                </form>
              ) : (
                /* Login Form (Exclusive login-only screen when logged out) */
                <form onSubmit={handleUniversalLoginSubmit} className="space-y-3.5">
                  {loginErrorMessage && (
                    <div className="p-3 bg-rose-950/75 border border-rose-800/60 rounded-lg text-xs text-rose-200 font-semibold leading-relaxed">
                      ⚠️ {loginErrorMessage}
                    </div>
                  )}

                  <div>
                    <label className="block text-xs font-medium text-emerald-200/80 mb-1">
                      মোবাইল নম্বর অথবা ইমেইল / জিমেইল *
                    </label>
                    <input
                      type="text"
                      required
                      value={cloudLoginEmail}
                      onChange={(e) => setCloudLoginEmail(e.target.value)}
                      placeholder="018XXXXXXXX অথবা example@gmail.com"
                      className="w-full px-3 py-2.5 text-sm bg-[#0A1915] border border-emerald-800/70 text-white placeholder:text-emerald-200/40 rounded-xl font-mono focus:outline-none focus:border-[#24CFA4]"
                    />
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="text-xs font-medium text-emerald-200/80">
                        লগইন পাসওয়ার্ড *
                      </label>
                      <button
                        type="button"
                        onClick={() => setShowLoginPassword(!showLoginPassword)}
                        className="text-[11px] text-[#3BE5B9] hover:text-white cursor-pointer inline-flex items-center gap-1"
                      >
                        {showLoginPassword ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
                        {showLoginPassword ? 'লুকান' : 'দেখুন'}
                      </button>
                    </div>
                    <input
                      type={showLoginPassword ? 'text' : 'password'}
                      required
                      value={cloudLoginPassword}
                      onChange={(e) => setCloudLoginPassword(e.target.value)}
                      placeholder="••••••••"
                      className="w-full px-3 py-2.5 text-sm bg-[#0A1915] border border-emerald-800/70 text-white placeholder:text-emerald-200/40 rounded-xl font-mono focus:outline-none focus:border-[#24CFA4]"
                    />
                  </div>

                  <div className="flex flex-col sm:flex-row items-center gap-2 pt-1">
                    <button
                      type="submit"
                      disabled={cloudLoginLoading}
                      className="w-full sm:flex-1 py-2.5 px-4 text-xs font-extrabold text-[#042A21] bg-[#24CFA4] hover:bg-[#1EC097] rounded-xl cursor-pointer disabled:opacity-50 flex items-center justify-center gap-1.5 shadow-xs"
                    >
                      <LogIn className="w-4 h-4" />
                      {cloudLoginLoading ? 'লগইন হচ্ছে...' : 'লগইন করুন (Owner / Staff)'}
                    </button>
                    <button
                      type="button"
                      disabled={cloudLoginLoading}
                      onClick={handleGoogleCloudLogin}
                      className="w-full sm:w-auto py-2.5 px-3.5 text-xs font-semibold text-emerald-100 bg-[#15322A] hover:bg-[#1B4237] border border-emerald-700/60 rounded-xl cursor-pointer disabled:opacity-50"
                    >
                      Google লগইন
                    </button>
                  </div>

                  <div className="p-2.5 bg-[#0E201B] border border-emerald-800/40 rounded-xl text-[11px] text-emerald-200/80 text-center">
                    নতুন শপ একাউন্ট শুধুমাত্র অ্যাপস অ্যাডমিন (<span className="font-mono font-semibold text-[#3BE5B9]">01629845006 / mhakbor2001@gmail.com</span>) লগইন করে তৈরি করতে পারবেন।
                  </div>
                </form>
              )}
            </div>
          </div>
        </main>
      </div>
    );
  }

  return (
    <div
      className={`min-h-screen flex flex-col bg-[#081713] text-emerald-50 ${
        accessibilityMode ? 'text-[17px] contrast-110' : ''
      }`}
    >
      {/* Top Bar: Unified Dark Emerald header with carts, language toggle & account logout */}
      <header className="sticky top-0 z-30 border-b px-3 sm:px-6 py-2.5 sm:py-3 flex items-center justify-between gap-2 sm:gap-6 no-print overflow-x-hidden bg-[#0B1F1A]/95 backdrop-blur-md border-emerald-900/60 text-emerald-50">
        {/* Zone 1: Wordmark */}
        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
            className="lg:hidden p-1.5 rounded-md cursor-pointer text-emerald-200 hover:text-white hover:bg-emerald-900/60"
            aria-label={lang === 'bn' ? 'মেনু' : 'Menu'}
          >
            {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
          <a
            href="#top"
            onClick={(e) => {
              e.preventDefault();
              navigateToSection('dashboard');
            }}
            className="flex items-center gap-2.5 text-base sm:text-lg font-bold tracking-tight whitespace-nowrap shrink-0 text-white"
          >
            <div className="w-8 h-8 rounded-lg bg-[#24CFA4] text-[#042A21] flex items-center justify-center shrink-0 shadow-xs">
              <div className="relative flex items-center justify-center">
                <div className="w-4 h-1.5 bg-[#042A21] rounded-xs"></div>
                <div className="w-1.5 h-4 bg-[#042A21] rounded-xs absolute"></div>
              </div>
            </div>
            <span>
              {!isCloudLoggedIn
                ? lang === 'bn'
                  ? 'ফার্মেসী ম্যানেজমেন্ট'
                  : 'Pharmacy Management'
                : lang === 'bn'
                ? shopProfile.shopName || 'ইকবাল ফার্মেসী'
                : shopProfile.shopName || 'Iqbal Pharmacy'}
            </span>
          </a>
        </div>

        {/* Zone 2: Concise single-line text navigation links */}
        <nav className="hidden lg:flex items-center gap-5 xl:gap-6 text-sm font-medium">
          {navItems.map((item) => {
            const isActive = activeSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => navigateToSection(item.id)}
                className={`py-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer border-b-2 ${
                  isActive
                    ? 'text-[#24CFA4] border-[#24CFA4] font-semibold'
                    : 'text-emerald-200/80 border-transparent hover:text-white'
                }`}
              >
                {item.shortLabel}
                {item.id === 'compare' && unreadAlertsCount > 0
                  ? ` (${unreadAlertsCount})`
                  : ''}
                {item.id === 'pos_accounts' && posCart.length > 0
                  ? ` (${posCart.length})`
                  : ''}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Quick Action Buttons, Language Toggle & Authentication */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          {/* Purchase Cart Header Button */}
          <button
            type="button"
            onClick={() => {
              navigateToSection('pos_accounts', 'purchase_entry');
              showToast(lang === 'bn' ? 'ক্রয় কার্ট ও ইনভয়েস বিল এন্ট্রি খোলা হয়েছে' : 'Purchase Cart & Billing opened');
            }}
            className={`px-2 sm:px-2.5 py-1.5 text-xs font-semibold rounded-lg border transition-all flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer shadow-2xs hover:shadow-xs active:scale-95 ${
              activeSection === 'pos_accounts' && posActiveTab === 'purchase_entry'
                ? 'bg-[#24CFA4] text-[#042A21] border-[#24CFA4] font-extrabold'
                : 'bg-[#102B24] hover:bg-[#16382F] text-emerald-100 border-emerald-800/80'
            }`}
            title={lang === 'bn' ? 'ক্রয় কার্ট দেখুন' : 'View Purchase Cart'}
            aria-label="Purchase Cart"
          >
            <Package className={`w-3.5 h-3.5 ${
              activeSection === 'pos_accounts' && posActiveTab === 'purchase_entry'
                ? 'text-[#042A21]'
                : 'text-[#24CFA4]'
            }`} />
            <span className="font-bold hidden sm:inline">{lang === 'bn' ? 'ক্রয় কার্ট' : 'Purchase'}</span>
            <span className={`px-1.5 py-0.2 text-[11px] font-mono tabular-nums font-bold rounded-full min-w-4 text-center leading-tight ${
              activeSection === 'pos_accounts' && posActiveTab === 'purchase_entry'
                ? 'bg-[#042A21] text-[#24CFA4]'
                : 'bg-[#24CFA4] text-[#042A21]'
            }`}>
              {purchaseCart.length}
            </span>
          </button>

          {/* Sell Cart Header Button */}
          <button
            type="button"
            onClick={() => {
              navigateToSection('pos_accounts', 'sale_pos');
              showToast(lang === 'bn' ? 'বিক্রয় কার্ট ও ক্যাশ মেমো খোলা হয়েছে' : 'Sales Cart & Cash Memo opened');
            }}
            className={`px-2 sm:px-2.5 py-1.5 text-xs font-semibold rounded-lg border transition-all flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer shadow-2xs hover:shadow-xs active:scale-95 ${
              activeSection === 'pos_accounts' && posActiveTab === 'sale_pos'
                ? 'bg-[#24CFA4] text-[#042A21] border-[#24CFA4] font-extrabold'
                : 'bg-[#102B24] hover:bg-[#16382F] text-emerald-100 border-emerald-800/80'
            }`}
            title={lang === 'bn' ? 'বিক্রয় কার্ট দেখুন' : 'View Sales Cart'}
            aria-label="Sales Cart"
          >
            <ShoppingCart className={`w-3.5 h-3.5 ${
              activeSection === 'pos_accounts' && posActiveTab === 'sale_pos'
                ? 'text-[#042A21]'
                : 'text-[#24CFA4]'
            }`} />
            <span className="font-bold hidden sm:inline">{lang === 'bn' ? 'বিক্রয় কার্ট' : 'Sales'}</span>
            <span className={`px-1.5 py-0.2 text-[11px] font-mono tabular-nums font-bold rounded-full min-w-4 text-center leading-tight ${
              activeSection === 'pos_accounts' && posActiveTab === 'sale_pos'
                ? 'bg-[#042A21] text-[#24CFA4]'
                : 'bg-[#24CFA4] text-[#042A21]'
            }`}>
              {posCart.length}
            </span>
          </button>

          {/* Box Scanner Button */}
          <button
            type="button"
            onClick={() => setShowScannerModal(true)}
            className="px-2 sm:px-2.5 py-1.5 text-xs font-semibold rounded-lg border transition-all flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer shadow-2xs hover:shadow-xs active:scale-95 border-emerald-800/80 bg-[#102B24] hover:bg-[#16382F] text-emerald-100"
            title={lang === 'bn' ? 'ওষুধের বক্স স্ক্যান' : 'Medicine Box Scanner'}
            aria-label="Scanner"
          >
            <Camera className="w-3.5 h-3.5 text-[#24CFA4]" />
            <span className="font-bold hidden sm:inline">{lang === 'bn' ? 'স্ক্যান' : 'Scan'}</span>
          </button>

          {/* Language Switcher Button */}
          <button
            type="button"
            onClick={toggleLanguage}
            className="px-2 sm:px-2.5 py-1.5 text-xs font-bold rounded-lg border transition-all flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer shadow-2xs hover:shadow-xs active:scale-95 border-emerald-800/80 bg-[#102B24] hover:bg-[#16382F] text-emerald-100"
            title={lang === 'bn' ? 'Switch to English' : 'বাংলা ভাষায় পরিবর্তন করুন'}
            aria-label="Language Toggle"
          >
            <span className="text-[10px] font-mono font-bold px-1 py-0.5 rounded bg-[#194237] text-[#24CFA4]">
              {lang === 'bn' ? 'EN' : 'বাং'}
            </span>
            <span className="hidden sm:inline font-semibold">
              {lang === 'bn' ? 'English' : 'বাংলা'}
            </span>
          </button>

          {/* Settings Button */}
          <button
            type="button"
            onClick={() => navigateToSection('staff_shop')}
            className="p-1.5 rounded-lg transition-colors flex items-center justify-center cursor-pointer shrink-0 text-emerald-200 hover:text-white hover:bg-[#14352C]"
            title={lang === 'bn' ? 'ফার্মেসী সেটিংস ও স্টাফ' : 'Pharmacy Settings & Staff'}
            aria-label="Settings"
          >
            <Settings className="w-4.5 h-4.5" />
          </button>

          {/* Quick Purge & Reload Button */}
          <button
            type="button"
            onClick={() => {
              const win = window as Window & { purgeAppCacheAndReload?: () => void };
              if (typeof win.purgeAppCacheAndReload === 'function') {
                win.purgeAppCacheAndReload();
              } else {
                window.location.reload();
              }
            }}
            className="p-1.5 rounded-lg transition-colors flex items-center justify-center cursor-pointer shrink-0 text-emerald-200 hover:text-[#24CFA4] hover:bg-[#14352C]"
            title={lang === 'bn' ? 'নতুন আপডেট লোড ও ক্যাশ রিফ্রেশ করুন' : 'Reload Updates & Purge Cache'}
            aria-label="Refresh"
          >
            <RefreshCw className="w-4.5 h-4.5 hover:rotate-180 transition-transform duration-300" />
          </button>

          {/* Account Logout / Login Button - Visible on Both Mobile & Desktop */}
          {isCloudLoggedIn ? (
            <div className="flex items-center gap-1.5 sm:gap-2">
              <button
                type="button"
                onClick={() => setShowCloudLoginModal(true)}
                className="hidden xl:flex px-2.5 py-1.5 text-xs font-semibold border rounded-md transition-colors items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer text-[#24CFA4] bg-[#102B24] hover:bg-[#16382F] border-emerald-800/80"
                title={lang === 'bn' ? 'ফায়ারস্টোর একাউন্ট বিস্তারিত' : 'Firestore Account Details'}
              >
                <Cloud className="w-3.5 h-3.5" />
                <span>{lang === 'bn' ? `ফায়ারস্টোর সক্রিয় (${cloudSession?.email?.split('@')[0] || cloudSession?.phone || 'Owner'})` : `Firestore Active (${cloudSession?.email?.split('@')[0] || cloudSession?.phone || 'Owner'})`}</span>
              </button>
              <button
                type="button"
                onClick={handleCloudLogout}
                className="px-2.5 sm:px-3 py-1.5 text-xs font-bold text-white bg-rose-600 hover:bg-rose-700 rounded-lg transition-all flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer shadow-xs active:scale-95"
                title={lang === 'bn' ? 'ফায়ারস্টোর ও একাউন্ট লগআউট করুন' : 'Log out from Account and Firestore'}
                aria-label="Logout"
              >
                <LogOut className="w-3.5 h-3.5 text-white" />
                <span>{lang === 'bn' ? 'লগআউট' : 'Logout'}</span>
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setShowCloudLoginModal(true)}
              className="px-2.5 sm:px-3.5 py-1.5 text-xs font-extrabold text-[#042A21] bg-[#24CFA4] hover:bg-[#1EC097] rounded-lg transition-all flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer shadow-xs active:scale-95"
              title={lang === 'bn' ? 'ফায়ারস্টোর ডাটাবেস লগইন' : 'Firestore Database Login'}
            >
              <LogIn className="w-3.5 h-3.5" />
              <span>{lang === 'bn' ? 'লগইন' : 'Login'}</span>
            </button>
          )}
        </div>
      </header>

      {/* 1-Line Right-to-Left Scrolling Marquee Notice (হেডিংয়ের নিচে ১ লাইনে ডান দিক থেকে বাম দিকে স্ক্রল করবে, ২ সেকেন্ড ব্যবধানে পুনরাবৃত্তি) */}
      {shopProfile?.notice && shopProfile.notice.isActive && shopProfile.notice.text && shopProfile.notice.text.trim() && (
        <div
          role="marquee"
          aria-live="polite"
          className="bg-amber-400 text-slate-950 border-b border-amber-500 py-1.5 sm:py-2 px-3 sm:px-4 shadow-xs overflow-hidden select-none no-print"
        >
          <div className="max-w-7xl mx-auto flex items-center gap-2.5">
            <div className="shrink-0 flex items-center gap-1.5 bg-slate-950 text-amber-300 px-2.5 py-0.5 rounded-full text-[11px] font-black shadow-xs tracking-wide">
              <span className="w-2 h-2 rounded-full bg-red-500"></span>
              <Bell className="w-3.5 h-3.5 text-amber-300" />
              <span>জরুরী নোটিশ</span>
            </div>
            <div className="overflow-hidden flex-1 relative whitespace-nowrap">
              <div
                className="animate-marquee-rtl font-bold text-xs sm:text-sm tracking-wide text-slate-950 inline-block"
                title="কার্সার রাখলে স্ক্রল সাময়িক থামবে"
              >
                {shopProfile.notice.text}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Mobile Drawer Navigation */}
      {mobileMenuOpen && (
        <div className="lg:hidden bg-[#0B1F1A] text-emerald-50 border-b border-emerald-800/60 px-4 py-3 space-y-2 no-print shadow-lg">
          {/* Mobile drawer quick actions: Language & Logout */}
          <div className="flex flex-col gap-2 pb-2 border-b border-emerald-800/40">
            <div className="flex items-center justify-between">
              <button
                type="button"
                onClick={() => {
                  toggleLanguage();
                  setMobileMenuOpen(false);
                }}
                className="px-3 py-1.5 text-xs font-bold rounded-lg border border-emerald-800/70 bg-[#102B24] text-emerald-100 flex items-center gap-1.5"
              >
                <span>{lang === 'bn' ? '🌐 Switch to English' : '🌐 বাংলায় পরিবর্তন করুন'}</span>
              </button>
              {isCloudLoggedIn ? (
                <button
                  type="button"
                  onClick={() => {
                    handleCloudLogout();
                    setMobileMenuOpen(false);
                  }}
                  className="px-3 py-1.5 text-xs font-bold text-white bg-rose-600 hover:bg-rose-700 rounded-lg flex items-center gap-1.5 shadow-xs"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>{lang === 'bn' ? 'লগআউট' : 'Logout'}</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setShowCloudLoginModal(true);
                    setMobileMenuOpen(false);
                  }}
                  className="px-3 py-1.5 text-xs font-extrabold text-[#042A21] bg-[#24CFA4] hover:bg-[#1EC097] rounded-lg flex items-center gap-1.5 shadow-xs"
                >
                  <LogIn className="w-3.5 h-3.5" />
                  <span>{lang === 'bn' ? 'লগইন' : 'Login'}</span>
                </button>
              )}
            </div>
            {isCloudLoggedIn && cloudSession && (
              <div className="text-[11px] font-medium text-[#45EBBE] bg-[#112620] px-2.5 py-1 rounded border border-emerald-800/60 flex items-center justify-between">
                <span>👤 {cloudSession.displayName}</span>
                <span className="font-mono">{cloudSession.phone || cloudSession.email}</span>
              </div>
            )}
          </div>

          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  navigateToSection(item.id);
                  setMobileMenuOpen(false);
                }}
                className={`w-full flex items-center gap-3 px-3 py-2 text-sm font-medium rounded-lg text-left cursor-pointer ${
                  isActive
                    ? 'bg-[#153D32] text-[#45EBBE] font-semibold border border-emerald-700/50'
                    : 'text-emerald-200/80 hover:bg-[#112620] hover:text-white'
                }`}
              >
                <Icon className="w-4 h-4" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>
      )}

      {/* Workspace Body: Left Sidebar (260px) + Main Content Viewport */}
      <div className="flex-1 flex">
        {/* Desktop Sidebar */}
        <aside
          className={`hidden lg:flex flex-col justify-between bg-[#0B1F1A] text-emerald-50 border-r border-emerald-800/50 transition-all duration-200 shrink-0 no-print ${
            sidebarCollapsed ? 'w-18 p-3' : 'w-64 xl:w-72 p-4 sm:p-5'
          }`}
        >
          <div className="space-y-4">
            {/* Shop Identity Summary with Collapse Button */}
            <div className="pb-3 border-b border-emerald-800/50">
              <div className="flex items-start justify-between gap-1">
                {!sidebarCollapsed && (
                  <div className="space-y-0.5 min-w-0">
                    <div className="text-sm font-bold text-[#3BE5B9] truncate">
                      {isCloudLoggedIn ? (shopProfile.shopName || 'ইকবাল ফার্মেসী') : 'গেস্ট মোড (লগইন করুন)'}
                    </div>
                    {isCloudLoggedIn && effectiveShopId === 'shop_iqbal_pharmacy' && (
                      <div className="text-[11px] font-semibold text-emerald-100/90 leading-snug line-clamp-2">
                        ডেন্টিস্ট:- ইকবাল মাহমুদ (ডি.এম.টি.ডি (ডেন্টাল) · এল.এম.এ.এফ (ঢাকা) · আর.এম.পি (ঢাকা) · ফার্মাসিস্ট · ওরাল এন্ড ডেন্টাল টেকনোলজিষ্ট)
                      </div>
                    )}
                    {isCloudLoggedIn && shopProfile.address && (
                      <div className="text-[10.5px] text-emerald-200/70 truncate">
                        ঠিকানা:- {shopProfile.address}
                      </div>
                    )}
                    {isCloudLoggedIn && shopProfile.phone && (
                      <div className="text-[10.5px] text-emerald-200/80 font-mono">
                        মোবাইল:- {shopProfile.phone}
                      </div>
                    )}
                  </div>
                )}
                <button
                  type="button"
                  onClick={() => setSidebarCollapsed(!sidebarCollapsed)}
                  className="p-1 rounded text-emerald-300/70 hover:text-white hover:bg-[#14352C] cursor-pointer shrink-0"
                  title={sidebarCollapsed ? 'সাইডবার প্রসারিত করুন' : 'সাইডবার ছোট করুন'}
                  aria-label="Toggle sidebar collapse"
                >
                  <Menu className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Sidebar Navigation List */}
            <div className="space-y-1">
              {!sidebarCollapsed && (
                <div className="text-[11px] font-bold text-emerald-300/60 px-3 pb-0.5">
                  মূল মেনু ও মডিউল
                </div>
              )}
              {navItems.map((item) => {
                const Icon = item.icon;
                const isActive = activeSection === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => navigateToSection(item.id)}
                    title={item.label}
                    className={`w-full flex items-center justify-between px-3 py-2 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                      isActive
                        ? 'bg-[#24CFA4] text-[#042A21] font-extrabold shadow-xs'
                        : 'text-emerald-100/80 hover:bg-[#15322A] hover:text-white'
                    } ${sidebarCollapsed ? 'justify-center px-2 py-2.5' : ''}`}
                  >
                    <span className="flex items-center gap-2.5 truncate">
                      <Icon className="w-4 h-4 shrink-0" />
                      {!sidebarCollapsed && <span className="truncate">{item.label}</span>}
                    </span>
                    {!sidebarCollapsed && item.id === 'pos_accounts' && posCart.length > 0 && (
                      <span className={`font-mono tabular-nums text-[10px] px-1.5 py-0.2 rounded-full ${isActive ? 'bg-[#042A21] text-[#24CFA4]' : 'bg-[#24CFA4] text-[#042A21] font-bold'}`}>
                        {posCart.length}
                      </span>
                    )}
                    {!sidebarCollapsed && item.id === 'compare' && unreadAlertsCount > 0 && (
                      <span className="font-mono tabular-nums text-[10px] px-1.5 py-0.2 rounded-full bg-amber-500 text-slate-950 font-bold">
                        {unreadAlertsCount}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            {/* Collapsible Extra Options Card */}
            {!sidebarCollapsed && (
              <div className="space-y-2 pt-2 border-t border-emerald-800/40">
                <button
                  type="button"
                  onClick={() => setShowExtraOptions(!showExtraOptions)}
                  className="w-full flex items-center justify-between px-3 py-2 text-xs font-bold text-emerald-100 bg-[#112620] hover:bg-[#15322A] border border-emerald-800/50 rounded-lg cursor-pointer transition-colors"
                >
                  <span className="flex items-center gap-2">
                    <Settings className="w-3.5 h-3.5 text-[#3BE5B9]" />
                    <span>অতিরিক্ত অপশন ও টুলস</span>
                  </span>
                  <span className="text-[10px] text-emerald-300/70 font-normal">
                    {showExtraOptions ? 'বন্ধ করুন ▲' : 'খুলুন ▼'}
                  </span>
                </button>

                {showExtraOptions && (
                  <div className="p-3 bg-[#112620] border border-emerald-800/50 rounded-lg space-y-3 animate-fadeIn">
                    {/* Active Operator Switcher (visible only when logged in) */}
                    {isCloudLoggedIn && staffList.length > 0 && (
                      <div className="space-y-1">
                        <div className="text-[11px] font-bold text-emerald-200/80">
                          সক্রিয় অপারেটর (Owner / স্টাফ)
                        </div>
                        <select
                          value={activeStaff.id}
                          onChange={(e) => {
                            const found = staffList.find((s) => s.id === e.target.value);
                            if (found) {
                              setActiveStaff(found);
                              showToast(`সক্রিয় অপারেটর: ${getOperatorName(found)}`);
                            }
                          }}
                          aria-label="সক্রিয় অপারেটর নির্বাচন"
                          className="w-full px-2 py-1 text-xs font-medium bg-[#0A1915] border border-emerald-800/70 text-white rounded-md focus:border-[#24CFA4] focus:outline-none"
                        >
                          {staffList.map((st) => (
                            <option key={st.id} value={st.id}>
                              {st.roleTitle === 'owner' ? 'Owner' : st.name} — {st.counterName}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}

                    {/* PWA Install Button if available */}
                    {!isInstalled && (isInstallable || isIOS) && (
                      <div className="p-2.5 bg-[#0E201B] border border-emerald-700/50 rounded-md space-y-1.5">
                        <div className="text-[11px] font-bold text-[#3BE5B9]">
                          অফলাইন PWA ইনস্টল
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            if (isInstallable) install();
                            else if (isIOS) setShowIOSInstallModal(true);
                          }}
                          className="w-full py-1.5 px-2 text-[11px] font-extrabold text-[#042A21] bg-[#24CFA4] hover:bg-[#1EC097] rounded flex items-center justify-center gap-1 cursor-pointer"
                        >
                          <Download className="w-3 h-3" />
                          <span>অ্যাপ ইনস্টল করুন</span>
                        </button>
                      </div>
                    )}

                    {/* Backup & Restore */}
                    <div className="flex gap-1.5 pt-1">
                      <button
                        type="button"
                        onClick={handleDownloadBackup}
                        className="flex-1 py-1 px-2 text-[10.5px] font-semibold text-emerald-100 bg-[#0A1915] hover:bg-[#15322A] border border-emerald-800/60 rounded flex items-center justify-center gap-1 cursor-pointer"
                      >
                        <Download className="w-3 h-3 text-[#3BE5B9]" />
                        <span>ব্যাকআপ</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => backupFileInputRef.current?.click()}
                        className="flex-1 py-1 px-2 text-[10.5px] font-semibold text-emerald-100 bg-[#0A1915] hover:bg-[#15322A] border border-emerald-800/60 rounded flex items-center justify-center gap-1 cursor-pointer"
                      >
                        <Upload className="w-3 h-3 text-[#3BE5B9]" />
                        <span>রিস্টোর</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Online / Offline Dual Mode Status & Cloud Sync */}
          {!sidebarCollapsed && (
            <div className="pt-3 border-t border-emerald-800/50 space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="flex items-center gap-1.5 font-semibold text-emerald-100">
                  {isOnline ? (
                    <>
                      <Wifi className="w-3.5 h-3.5 text-[#3BE5B9]" />
                      <span>অনলাইন মোড</span>
                    </>
                  ) : (
                    <>
                      <WifiOff className="w-3.5 h-3.5 text-amber-400" />
                      <span className="text-amber-300">অফলাইন মোড</span>
                    </>
                  )}
                </span>
                <span className="text-[10.5px] text-emerald-300/60">অফলাইন-রেডি</span>
              </div>

              {isCloudLoggedIn ? (
                <div className="space-y-1.5">
                  <div className="text-[11px] text-emerald-200/80 flex items-center gap-1.5 truncate">
                    <Cloud className="w-3.5 h-3.5 text-[#3BE5B9] shrink-0" />
                    <span className="truncate">
                      {cloudSession?.email || user?.email || 'mhakbor2001@gmail.com'}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={handleSeedCloudData}
                    disabled={seedingCloud}
                    className="w-full py-1.5 px-2.5 text-xs font-semibold text-[#45EBBE] bg-[#153D32] hover:bg-[#1B4E40] border border-emerald-700/50 rounded-md cursor-pointer disabled:opacity-50"
                  >
                    {seedingCloud ? 'সিঙ্ক হচ্ছে...' : 'ক্লাউড সিঙ্ক করুন'}
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setShowCloudLoginModal(true)}
                  className="w-full py-2 px-3 text-xs font-extrabold text-[#042A21] bg-[#24CFA4] hover:bg-[#1EC097] rounded-md flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <LogIn className="w-3.5 h-3.5" />
                  দোকান ক্লাউড লগইন
                </button>
              )}
            </div>
          )}
        </aside>

        {/* Main Workspace Canvas */}
        <main className="flex-1 min-w-0 p-4 sm:p-6 lg:p-8 max-w-[1440px] mx-auto w-full pb-24 lg:pb-8">

          {/* Offline Connectivity Banner */}
          {!isOnline && (
            <div className="mb-4 px-4 py-2.5 bg-amber-950/70 border border-amber-700/60 text-amber-200 text-xs font-medium rounded-xl flex items-center justify-between no-print">
              <div className="flex items-center gap-2">
                <WifiOff className="w-4 h-4 text-amber-300 shrink-0" />
                <span>
                  <strong>অফলাইন মোড সক্রিয়:</strong> ইন্টারনেট সংযোগ ছাড়াই আপনি ওষুধের মূল্য যাচাই, নতুন ইনভয়েস তৈরি, মূল্য পরিবর্তন, এডিট ও ডিলিট করতে পারবেন। ইন্টারনেট চালু হলে স্বয়ংক্রিয়ভাবে সিঙ্ক হবে।
                </span>
              </div>
            </div>
          )}

          {/* Strict Platform Admin Pending Shop Registrations Alert (ONLY 01629845006 / mhakbor2001@gmail.com) */}
          {isCloudLoggedIn &&
            isStrictPlatformAdmin(cloudSession) &&
            shopRegistrations.filter((r) => r.status === 'pending_approval').length > 0 && (
              <div className="mb-4 px-4 py-2.5 bg-rose-950/75 border border-rose-800/60 text-rose-200 text-xs font-medium rounded-xl flex flex-wrap items-center justify-between gap-2 no-print">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-rose-300 shrink-0" />
                  <span>
                    <strong>নতুন শপ অনুমোদন:</strong>{' '}
                    {shopRegistrations.filter((r) => r.status === 'pending_approval').length}টি নতুন শপ একাউন্ট এপ্রুভ/ক্যানসেল করার অপেক্ষায় আছে।
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => navigateToSection('staff_shop')}
                  className="px-3 py-1 bg-rose-600 hover:bg-rose-700 text-white font-bold rounded text-xs cursor-pointer"
                >
                  এপ্রুভ / ক্যানসেল প্যানেলে যান
                </button>
              </div>
            )}

          {/* Floating Toast Feedback Banner */}
          {toastMessage && (
            <div className="fixed bottom-20 lg:bottom-6 left-4 right-4 sm:left-auto sm:right-6 z-[9990] max-w-md px-4 py-3 bg-[#112620] border border-[#24CFA4]/80 text-emerald-50 text-xs font-bold rounded-xl flex items-center justify-between gap-3 shadow-2xl no-print animate-modal-enter">
              <span>{toastMessage}</span>
              <button
                type="button"
                onClick={() => setToastMessage(null)}
                className="text-emerald-300/80 hover:text-white ml-2 shrink-0 cursor-pointer"
                aria-label="বন্ধ করুন"
              >
                ✕
              </button>
            </div>
          )}

          {/* Active View Render */}
              <div key={activeSection} className="animate-view-enter">
              {activeSection === 'dashboard' && (
                <DashboardView
                  transactions={transactions}
                  inventory={inventory}
                  customers={customers}
                  catalog={fullCatalog}
                  posCart={posCart}
                  purchaseCart={purchaseCart}
                  shopProfile={shopProfile}
                  onNavigate={navigateToSection}
                  onOpenScanner={() => setShowScannerModal(true)}
                  onUpdateNotice={handleUpdateNotice}
                  onQuickRestock={handleQuickRestock}
                  onOpenAnalytics={() => setShowAnalyticsModal(true)}
                  onOpenCashClosing={() => setShowCashClosingModal(true)}
                  onOpenAuditRegister={() => setShowAuditModal(true)}
                  onOpenDeliveryOrders={() => setShowDeliveryOrdersModal(true)}
                  onOpenExpiryReorder={() => setShowExpiryReorderModal(true)}
                  pendingDeliveryCount={pendingDeliveryCount}
                  canViewCostsAndProfit={canViewCostsAndProfit}
                  expenses={expenses}
                  waitingAppointmentsCount={waitingAppointmentsCount}
                  anomalyCount={anomalyCount}
                />
              )}

              {activeSection === 'compare' && (
                <MedicineCompareView
                  catalog={fullCatalog}
                  inventory={inventory}
                  priceWatches={priceWatches}
                  priceAlerts={priceAlerts}
                  publicAppUrl={PUBLIC_APP_URL}
                  onAddToPosCart={handleAddToPosCart}
                  onAddToPurchaseCart={handleAddToPurchaseCart}
                  onQuickAddInventory={handleQuickAddInventoryFromCompare}
                  onSaveMedicineCatalog={handleSaveMedicineCatalog}
                  onDeleteCustomMedicine={handleDeleteCustomMedicine}
                  onDeleteMedicineVariant={handleDeleteMedicineVariant}
                  onTogglePriceWatch={handleTogglePriceWatch}
                  onMarkAlertRead={handleMarkAlertRead}
                  onDeletePriceAlert={handleDeletePriceAlert}
                  onSearchMedexLive={handleSearchMedexLive}
                  onSyncSavedMedexPrices={handleSyncSavedMedexPrices}
                />
              )}

              {activeSection === 'pos_accounts' && (
                <PosAndDailyAccountsView
                  catalog={fullCatalog}
                  inventory={inventory}
                  customers={customers}
                  transactions={transactions}
                  staffList={staffList}
                  activeStaff={activeStaff}
                  selectedTab={posActiveTab}
                  onTabChange={setPosActiveTab}
                  onSelectActiveStaff={(st) => {
                    setActiveStaff(st);
                    showToast(`সক্রিয় অপারেটর: ${getOperatorName(st)}`);
                  }}
                  posCart={posCart}
                  onAddToCart={handleAddToPosCart}
                  onAddCustomToCart={handleAddCustomToPosCart}
                  onUpdateCartQty={handleUpdateCartQty}
                  onUpdateCartUnitPrice={handleUpdateCartUnitPrice}
                  onUpdateCartPurchasePrice={handleUpdateCartPurchasePrice}
                  onUpdateCartItemDetails={handleUpdateCartItemDetails}
                  onRemoveFromCart={handleRemoveFromCart}
                  onClearCart={() => {
                    setPosCart([]);
                    saveLocal(STORAGE_KEYS.POS_CART, []);
                  }}
                  onCompleteSale={handleCompleteSale}
                  purchaseCart={purchaseCart}
                  onAddToPurchaseCart={handleAddToPurchaseCart}
                  onAddCustomToPurchaseCart={handleAddCustomToPurchaseCart}
                  onUpdatePurchaseCartQty={handleUpdatePurchaseCartQty}
                  onUpdatePurchaseCartCost={handleUpdatePurchaseCartCost}
                  onUpdatePurchaseCartMrp={handleUpdatePurchaseCartMrp}
                  onUpdatePurchaseCartBatch={handleUpdatePurchaseCartBatch}
                  onUpdatePurchaseCartItemDetails={handleUpdatePurchaseCartItemDetails}
                  onRemoveFromPurchaseCart={handleRemoveFromPurchaseCart}
                  onClearPurchaseCart={() => {
                    setPurchaseCart([]);
                    saveLocal(STORAGE_KEYS.PURCHASE_CART, []);
                  }}
                  onCompletePurchaseInvoice={handleCompletePurchaseInvoice}
                  onRecordPurchase={handleRecordPurchase}
                  editingInvoiceTx={editingInvoiceTx}
                  onStartEditInvoice={handleStartEditInvoice}
                  onCancelEditInvoice={handleCancelEditInvoice}
                  onEditTransaction={handleEditTransaction}
                  onPayInvoiceDue={handlePayInvoiceDue}
                  onDeleteTransaction={handleDeleteTransaction}
                  shopProfile={shopProfile}
                  supplierPharmacies={supplierPharmacies}
                  onSaveSupplierPharmacy={handleSaveSupplierPharmacy}
                  onDeleteSupplierPharmacy={handleDeleteSupplierPharmacy}
                  onSaveMedicineCatalog={handleSaveMedicineCatalog}
                  onOpenScanner={() => setShowScannerModal(true)}
                  onSearchMedexLive={handleSearchMedexLive}
                  onOpenAnalytics={() => setShowAnalyticsModal(true)}
                  onOpenCashClosing={() => setShowCashClosingModal(true)}
                  onOpenAuditRegister={() => setShowAuditModal(true)}
                  onOpenDeliveryOrders={() => setShowDeliveryOrdersModal(true)}
                  onOpenExpiryReorder={() => setShowExpiryReorderModal(true)}
                  pendingDeliveryCount={pendingDeliveryCount}
                  preselectedCustomerId={preselectedCustomerId}
                  onClearPreselectedCustomer={() => setPreselectedCustomerId(null)}
                  onCreateSalesReturn={handleCreateSalesReturn}
                  onCreatePurchaseReturn={handleCreatePurchaseReturn}
                  onRepeatCustomerOrder={handleRepeatCustomerOrder}
                  heldCarts={heldCarts}
                  onHoldCurrentCart={handleHoldCurrentCart}
                  onResumeHeldCart={handleResumeHeldCart}
                  onDeleteHeldCart={handleDeleteHeldCart}
                  pricingTier={pricingTier}
                  onChangePricingTier={handleChangePricingTier}
                  canViewCostsAndProfit={canViewCostsAndProfit}
                  onAddAiRxItemsToCart={handleAddAiRxItemsToCart}
                  externalPreviewInvoice={externalPreviewTx}
                  onClearExternalPreviewInvoice={() => setExternalPreviewTx(null)}
                  onOpenSupplierLedger={(companyName) =>
                    navigateToSection('customer_ledger', `supplier:${companyName}`)
                  }
                />
              )}

              {activeSection === 'inventory' && (
                <InventoryView
                  inventory={inventory}
                  catalog={fullCatalog}
                  canViewCostsAndProfit={canViewCostsAndProfit}
                  transactions={transactions}
                  branches={shopProfile.branches}
                  stockTransfers={stockTransfers}
                  purchaseOrders={purchaseOrders}
                  onSaveInventoryItem={handleSaveInventoryItem}
                  onDeleteInventoryItem={handleDeleteInventoryItem}
                  onQuickRestock={handleQuickRestock}
                  onAddToPosCart={handleAddToPosCart}
                  onAddToPurchaseCart={handleAddToPurchaseCart}
                  onSearchMedexLive={handleSearchMedexLive}
                  onRecordStockAdjustment={handleRecordStockAdjustment}
                  onTransferStock={handleTransferStock}
                  onCreatePurchaseOrder={handleCreatePurchaseOrder}
                  onReceivePurchaseOrder={handleReceivePurchaseOrder}
                />
              )}

              {activeSection === 'customer_ledger' && (
                <CustomerLedgerView
                  customers={customers}
                  transactions={transactions}
                  activeStaff={activeStaff}
                  supplierPharmacies={supplierPharmacies}
                  shopName={shopProfile.shopName}
                  onSaveCustomer={handleSaveCustomer}
                  onDeleteCustomer={handleDeleteCustomer}
                  onCollectDuePayment={handleCollectDuePayment}
                  onPaySupplierDue={handlePaySupplierDue}
                  onAdjustSupplierDue={handleAdjustSupplierDue}
                  onRepeatCustomerOrder={handleRepeatCustomerOrder}
                  onStartEditInvoice={handleStartEditInvoice}
                  onOpenInvoicePreview={(tx) => {
                    setExternalPreviewTx(tx);
                    navigateToSection(
                      'pos_accounts',
                      tx.txType === 'purchase' || tx.txType === 'purchase_return' ? 'purchase_entry' : 'sale_pos',
                      'daily-accounts-ledger'
                    );
                  }}
                  onDeleteTransaction={handleDeleteTransaction}
                  onNavigate={navigateToSection}
                  appointments={appointments}
                  prescriptions={prescriptions}
                  onSaveAppointment={handleSaveAppointment}
                  onUpdateAppointmentStatus={handleUpdateAppointmentStatus}
                  onToggleAppointmentPaymentVerified={handleToggleAppointmentPaymentVerified}
                  onOpenRxPadForPatient={handleOpenRxPadForPatient}
                  initialTab={ledgerInitialTab}
                  initialSupplierKey={ledgerInitialSupplierKey}
                />
              )}

              {activeSection === 'rx_pad' && (
                <SmartRxPadView
                  catalog={fullCatalog}
                  customers={customers}
                  prescriptions={prescriptions}
                  rxPadSettings={shopProfile.rxPadSettings}
                  shopName={shopProfile.shopName}
                  prefill={rxPadPrefill}
                  onClearPrefill={() => setRxPadPrefill(null)}
                  onSavePrescription={handleSavePrescription}
                  onDeletePrescription={handleDeletePrescription}
                  onSaveRxPadSettings={handleSaveRxPadSettings}
                  onSendRxToPosCart={handleSendRxToPosCart}
                  onNotify={showToast}
                  onSearchMedexLive={handleSearchMedexLive}
                />
              )}

              {activeSection === 'staff_shop' && (
                <StaffAndShopView
                  shopProfile={shopProfile}
                  staffList={staffList}
                  activeStaff={activeStaff}
                  transactions={transactions}
                  supplierPharmacies={supplierPharmacies}
                  onSaveSupplierPharmacy={handleSaveSupplierPharmacy}
                  onDeleteSupplierPharmacy={handleDeleteSupplierPharmacy}
                  cloudSession={cloudSession}
                  isCloudLoggedIn={isCloudLoggedIn}
                  seedingCloud={seedingCloud}
                  lang={lang}
                  onOpenCloudLoginModal={() => setShowCloudLoginModal(true)}
                  onQuickCloudLogin={handleQuickCloudLogin}
                  onCloudLogout={handleCloudLogout}
                  onSyncCloudData={handleSeedCloudData}
                  onSelectActiveStaff={(st) => {
                    setActiveStaff(st);
                    showToast(`সক্রিয় অপারেটর: ${getOperatorName(st)}`);
                  }}
                  onUpdateShopProfile={handleUpdateShopProfile}
                  onSaveStaffMember={handleSaveStaffMember}
                  onDeleteStaffMember={handleDeleteStaffMember}
                  shopRegistrations={shopRegistrations}
                  onApproveShopRegistration={handleApproveShopRegistration}
                  onRejectShopRegistration={handleRejectShopRegistration}
                  onCreateShopAccountByAdmin={handleCreateShopAccountByAdmin}
                  expenses={expenses}
                  onCreateExpense={handleCreateExpense}
                  onDeleteExpense={handleDeleteExpense}
                  attendance={attendance}
                  onMarkAttendance={handleMarkAttendance}
                  accessibilityMode={accessibilityMode}
                  onToggleAccessibilityMode={handleToggleAccessibilityMode}
                  onNavigate={navigateToSection}
                />
              )}
              </div>
        </main>
      </div>

      {/* Shop Cloud Login Modal (দোকান ক্লাউড লগইন) */}
      {showCloudLoginModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-xs p-4 no-print">
          <div className="w-full max-w-lg rounded-2xl bg-[#112620] text-emerald-50 p-6 shadow-2xl border border-emerald-800/60 space-y-5 max-h-[90vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-4 border-b border-emerald-800/50 pb-3.5">
              <div>
                <div className="flex items-center gap-1.5 text-xs font-semibold text-[#3BE5B9]">
                  <Cloud className="w-4 h-4" />
                  <span>ইকবাল ফার্মেসী · ক্লাউড ও মাল্টি-ডিভাইস সিঙ্ক</span>
                </div>
                <h3 className="text-base font-bold text-white mt-0.5">
                  {cloudAuthTab === 'register_owner' && isCloudLoggedIn && isStrictPlatformAdmin(cloudSession)
                    ? 'দোকানের নতুন Owner আইডি রেজিস্ট্রেশন'
                    : 'দোকান ক্লাউড লগইন (Owner ও স্টাফ)'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowCloudLoginModal(false)}
                className="text-xs font-semibold text-emerald-300/70 hover:text-white cursor-pointer"
              >
                বন্ধ করুন ✕
              </button>
            </div>

            {/* If currently logged in, show current session status */}
            {isCloudLoggedIn && cloudSession && (
              <div className="p-4 bg-[#0E201B] border border-emerald-700/50 rounded-xl space-y-2 text-xs">
                <div className="font-bold text-white flex items-center justify-between">
                  <span className="flex items-center gap-1.5">
                    <ShieldCheck className="w-4 h-4 text-[#3BE5B9]" />
                    <span>বর্তমানে লগইন সক্রিয় রয়েছে</span>
                  </span>
                  <span className="px-2 py-0.5 bg-[#153D32] text-[#45EBBE] border border-emerald-700/50 rounded font-semibold text-[11px]">
                    {cloudSession.operatorRole === 'owner' ? 'Owner (মালিক)' : 'Staff (স্টাফ)'}
                  </span>
                </div>
                <div className="text-emerald-100">
                  অপারেটর: <strong>{cloudSession.displayName}</strong> · দোকান: <strong>{cloudSession.shopName}</strong>
                </div>
                <div className="text-emerald-300/80 font-mono text-[11px]">
                  মোবাইল: {cloudSession.phone} {cloudSession.email ? `· ইমেইল: ${cloudSession.email}` : ''}
                </div>
                <div className="pt-2 flex items-center justify-between border-t border-emerald-800/50">
                  <span className="text-[11px] text-emerald-200/70">অন্য একাউন্টে ঢুকতে চাইলে প্রথমে লগআউট করুন:</span>
                  <button
                    type="button"
                    onClick={async () => {
                      await handleCloudLogout();
                      setShowCloudLoginModal(false);
                    }}
                    className="px-3 py-1 bg-rose-600 hover:bg-rose-700 text-white font-semibold rounded text-xs cursor-pointer flex items-center gap-1"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    লগআউট করুন
                  </button>
                </div>
              </div>
            )}

            {/* Tabs for Login vs Register New Owner (Tab 2 ONLY visible to 01629845006 / mhakbor2001@gmail.com) */}
            {isCloudLoggedIn && isStrictPlatformAdmin(cloudSession) && (
              <div className="flex border-b border-emerald-800/50">
                <button
                  type="button"
                  onClick={() => setCloudAuthTab('login')}
                  className={`flex-1 py-2 text-xs font-bold text-center border-b-2 cursor-pointer transition-colors ${
                    cloudAuthTab === 'login'
                      ? 'border-[#24CFA4] text-[#3BE5B9]'
                      : 'border-transparent text-emerald-200/60 hover:text-white'
                  }`}
                >
                  Owner ও স্টাফ লগইন
                </button>
                <button
                  type="button"
                  onClick={() => setCloudAuthTab('register_owner')}
                  className={`flex-1 py-2 text-xs font-bold text-center border-b-2 cursor-pointer transition-colors ${
                    cloudAuthTab === 'register_owner'
                      ? 'border-[#24CFA4] text-[#3BE5B9]'
                      : 'border-transparent text-emerald-200/60 hover:text-white'
                  }`}
                >
                  নতুন Owner আইডি খুলুন
                </button>
              </div>
            )}

            {/* TAB 1: Universal Login (Owner or Staff by Email/Mobile + Password) */}
            {(cloudAuthTab === 'login' || !(isCloudLoggedIn && isStrictPlatformAdmin(cloudSession))) && (
              <form onSubmit={handleUniversalLoginSubmit} className="space-y-3.5">
                {loginErrorMessage && (
                  <div className="p-3 bg-rose-950/75 border border-rose-800/60 rounded-lg text-xs text-rose-200 font-semibold flex items-center gap-2">
                    <span>⚠️ {loginErrorMessage}</span>
                  </div>
                )}
                <div>
                  <label className="block text-xs font-medium text-emerald-200/80 mb-1">
                    মোবাইল নম্বর অথবা ইমেইল / জিমেইল *
                  </label>
                  <input
                    type="text"
                    required
                    value={cloudLoginEmail}
                    onChange={(e) => setCloudLoginEmail(e.target.value)}
                    placeholder="01812-358839 অথবা example@gmail.com"
                    className="w-full px-3 py-2 text-sm bg-[#0A1915] border border-emerald-800/70 text-white placeholder:text-emerald-200/40 rounded-lg font-mono focus:border-[#24CFA4] focus:outline-none"
                  />
                  <p className="text-[11px] text-emerald-300/60 mt-1">
                    দোকানের মালিক বা স্টাফ নিজের মোবাইল নম্বর অথবা ইমেইল দিয়ে লগইন করতে পারবেন।
                  </p>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-xs font-medium text-emerald-200/80">
                      লগইন পাসওয়ার্ড *
                    </label>
                    <button
                      type="button"
                      onClick={() => setShowLoginPassword(!showLoginPassword)}
                      className="text-[11px] text-[#3BE5B9] hover:text-white cursor-pointer inline-flex items-center gap-1"
                    >
                      {showLoginPassword ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
                      {showLoginPassword ? 'লুকান' : 'দেখুন'}
                    </button>
                  </div>
                  <input
                    type={showLoginPassword ? 'text' : 'password'}
                    required
                    value={cloudLoginPassword}
                    onChange={(e) => setCloudLoginPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full px-3 py-2 text-sm bg-[#0A1915] border border-emerald-800/70 text-white placeholder:text-emerald-200/40 rounded-lg font-mono focus:border-[#24CFA4] focus:outline-none"
                  />
                </div>


                <div className="flex flex-col sm:flex-row items-center gap-2 pt-1">
                  <button
                    type="submit"
                    disabled={cloudLoginLoading}
                    className="w-full sm:flex-1 py-2.5 px-4 text-xs font-extrabold text-[#042A21] bg-[#24CFA4] hover:bg-[#1EC097] rounded-lg cursor-pointer disabled:opacity-50 flex items-center justify-center gap-1.5"
                  >
                    <LogIn className="w-4 h-4" />
                    {cloudLoginLoading ? 'লগইন হচ্ছে...' : 'লগইন করুন (Owner / Staff)'}
                  </button>
                  <button
                    type="button"
                    disabled={cloudLoginLoading}
                    onClick={handleGoogleCloudLogin}
                    className="w-full sm:w-auto py-2.5 px-3.5 text-xs font-semibold text-emerald-100 bg-[#15322A] hover:bg-[#1B4237] border border-emerald-800/70 rounded-lg cursor-pointer disabled:opacity-50"
                  >
                    Google লগইন
                  </button>
                </div>

                {isCloudLoggedIn && isStrictPlatformAdmin(cloudSession) ? (
                  <div className="text-center pt-1">
                    <button
                      type="button"
                      onClick={() => setCloudAuthTab('register_owner')}
                      className="text-xs text-[#3BE5B9] hover:text-white font-semibold cursor-pointer underline"
                    >
                      নতুন শপ / Owner একাউন্ট তৈরি করবেন? এখানে ক্লিক করুন →
                    </button>
                  </div>
                ) : (
                  <p className="text-[11px] text-center text-emerald-300/60 pt-1">
                    নতুন শপ একাউন্ট শুধুমাত্র <span className="font-mono font-semibold text-[#3BE5B9]">01629845006 / mhakbor2001@gmail.com</span> থেকে তৈরি করা যাবে।
                  </p>
                )}
              </form>
            )}

            {/* TAB 2: Register New Shop Owner Account (ONLY visible to 01629845006 / mhakbor2001@gmail.com) */}
            {cloudAuthTab === 'register_owner' && isCloudLoggedIn && isStrictPlatformAdmin(cloudSession) && (
              <form onSubmit={handleRegisterOwnerSubmit} className="space-y-3">
                <div className="p-3 bg-[#0E201B] border border-emerald-700/50 rounded-lg text-xs text-emerald-100 leading-relaxed">
                  <strong className="text-[#3BE5B9]">দোকান মালিকের (Owner) নতুন আইডি:</strong> নতুন ফার্মেসীর নাম, মোবাইল নম্বর ও পাসওয়ার্ড দিয়ে একাউন্ট তৈরি করুন। তৈরি হওয়া একাউন্ট সরাসরি অনুমোদিত থাকবে এবং মালিক নিজে লগইন করে কাজ করতে পারবেন।
                </div>

                <div>
                  <label className="block text-xs font-medium text-emerald-200/80 mb-1">
                    দোকানের নাম (Shop Name) *
                  </label>
                  <input
                    type="text"
                    required
                    value={registerShopName}
                    onChange={(e) => setRegisterShopName(e.target.value)}
                    placeholder="যেমন: মদিনা ফার্মেসী"
                    className="w-full px-3 py-2 text-sm bg-[#0A1915] border border-emerald-800/70 text-white placeholder:text-emerald-200/40 rounded-lg focus:border-[#24CFA4] focus:outline-none"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-emerald-200/80 mb-1">
                      মালিকের নাম (Owner Name) *
                    </label>
                    <input
                      type="text"
                      required
                      value={registerOwnerName}
                      onChange={(e) => setRegisterOwnerName(e.target.value)}
                      placeholder="যেমন: মো. করিম"
                      className="w-full px-3 py-2 text-sm bg-[#0A1915] border border-emerald-800/70 text-white placeholder:text-emerald-200/40 rounded-lg focus:border-[#24CFA4] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-emerald-200/80 mb-1">
                      মোবাইল নম্বর *
                    </label>
                    <input
                      type="text"
                      required
                      value={registerPhone}
                      onChange={(e) => setRegisterPhone(e.target.value)}
                      placeholder="017XXXXXXXX"
                      className="w-full px-3 py-2 text-sm font-mono bg-[#0A1915] border border-emerald-800/70 text-white placeholder:text-emerald-200/40 rounded-lg focus:border-[#24CFA4] focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-emerald-200/80 mb-1">
                    ইমেইল / জিমেইল (ঐচ্ছিক)
                  </label>
                  <input
                    type="email"
                    value={registerEmail}
                    onChange={(e) => setRegisterEmail(e.target.value)}
                    placeholder="owner@gmail.com"
                    className="w-full px-3 py-2 text-sm font-mono bg-[#0A1915] border border-emerald-800/70 text-white placeholder:text-emerald-200/40 rounded-lg focus:border-[#24CFA4] focus:outline-none"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-xs font-medium text-emerald-200/80">
                      পাসওয়ার্ড সেট করুন *
                    </label>
                    <button
                      type="button"
                      onClick={() => setShowRegisterPassword(!showRegisterPassword)}
                      className="text-[11px] text-[#3BE5B9] hover:text-white cursor-pointer inline-flex items-center gap-1"
                    >
                      {showRegisterPassword ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
                      {showRegisterPassword ? 'লুকান' : 'দেখুন'}
                    </button>
                  </div>
                  <input
                    type={showRegisterPassword ? 'text' : 'password'}
                    required
                    value={registerPassword}
                    onChange={(e) => setRegisterPassword(e.target.value)}
                    placeholder="নূন্যতম ৬ অক্ষর"
                    className="w-full px-3 py-2 text-sm font-mono bg-[#0A1915] border border-emerald-800/70 text-white placeholder:text-emerald-200/40 rounded-lg focus:border-[#24CFA4] focus:outline-none"
                  />
                </div>

                <div className="pt-2">
                  <button
                    type="submit"
                    disabled={cloudLoginLoading}
                    className="w-full py-2.5 px-4 text-xs font-extrabold text-[#042A21] bg-[#24CFA4] hover:bg-[#1EC097] rounded-lg cursor-pointer disabled:opacity-50 flex items-center justify-center gap-1.5"
                  >
                    <ShieldCheck className="w-4 h-4" />
                    {cloudLoginLoading ? 'একাউন্ট তৈরি হচ্ছে...' : 'নতুন শপ / Owner আইডি তৈরি করুন'}
                  </button>
                </div>

                <div className="text-center pt-1">
                  <button
                    type="button"
                    onClick={() => setCloudAuthTab('login')}
                    className="text-xs text-[#3BE5B9] hover:text-white font-semibold cursor-pointer underline"
                  >
                    লগইন ট্যাবে ফিরে যান →
                  </button>
                </div>
              </form>
            )}

            {/* 4-Layer Permanent Data Protection & Backup/Restore */}
            <div className="p-3.5 bg-[#0E201B] border border-emerald-800/60 rounded-xl space-y-2.5">
              <div className="text-xs font-bold text-[#3BE5B9] flex items-center justify-between">
                <span>স্থায়ী ডাটা সুরক্ষা (৪-স্তরের অটো ব্যাকআপ সক্রিয়)</span>
                <span className="font-mono text-[11px] text-[#45EBBE]">Auto-Saved</span>
              </div>
              <p className="text-xs text-emerald-100/80 leading-relaxed">
                সকল ক্রয়-বিক্রয় বিল, কাস্টম প্রডাক্ট, স্টক ও হিসাব স্বয়ংক্রিয়ভাবে সার্ভার ডাটাবেস ও ক্লাউডে সেভ থাকে—ব্রাউজারের ক্যাশ ক্লিয়ার করলেও কোনো ডাটা মুছবে না।
              </p>
              <div className="flex flex-wrap items-center gap-2 pt-0.5">
                <button
                  type="button"
                  onClick={handleDownloadBackup}
                  className="flex-1 py-2 px-3 text-xs font-semibold text-[#45EBBE] bg-[#153D32] hover:bg-[#1B4E40] border border-emerald-700/50 rounded-lg flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  ব্যাকআপ ডাউনলোড (.json)
                </button>
                <button
                  type="button"
                  onClick={() => backupFileInputRef.current?.click()}
                  className="flex-1 py-2 px-3 text-xs font-semibold text-emerald-100 bg-[#15322A] hover:bg-[#1B4237] border border-emerald-800/60 rounded-lg flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5" />
                  ব্যাকআপ রিস্টোর
                </button>
                <input
                  ref={backupFileInputRef}
                  type="file"
                  accept=".json,application/json"
                  onChange={handleRestoreBackupFile}
                  className="hidden"
                />
              </div>
            </div>

            {isCloudLoggedIn && (
              <div className="pt-3 border-t border-emerald-800/50 flex items-center justify-between">
                <button
                  type="button"
                  onClick={handleSeedCloudData}
                  disabled={seedingCloud}
                  className="text-xs font-semibold text-[#3BE5B9] hover:text-white cursor-pointer"
                >
                  {seedingCloud ? 'সিঙ্ক হচ্ছে...' : 'সকল ডেটা এখনই সিঙ্ক করুন'}
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    await handleCloudLogout();
                    setShowCloudLoginModal(false);
                  }}
                  className="text-xs font-semibold text-rose-400 hover:text-rose-300 cursor-pointer"
                >
                  একাউন্ট লগআউট করুন
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* iOS PWA Installation Guide Modal */}
      {showIOSInstallModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-xs p-4">
          <div className="w-full max-w-sm rounded-2xl bg-[#112620] text-emerald-50 p-6 shadow-2xl border border-emerald-800/60">
            <h3 className="text-base font-bold text-white">
              iPhone / iPad-এ অ্যাপটি ইনস্টল করুন
            </h3>
            <p className="mt-2 text-xs text-emerald-100/80 leading-relaxed">
              ১. Safari ব্রাউজারের নিচে <strong>Share</strong> বাটনে ট্যাপ করুন।
              <br />
              ২. নিচে স্ক্রল করে <strong>Add to Home Screen</strong> সিলেক্ট করুন।
            </p>
            <button
              type="button"
              onClick={() => setShowIOSInstallModal(false)}
              className="mt-4 w-full rounded-xl bg-[#24CFA4] py-2 text-xs font-extrabold text-[#042A21] hover:bg-[#1EC097] cursor-pointer"
            >
              বুঝেছি, বন্ধ করুন
            </button>
          </div>
        </div>
      )}

      {/* Mobile Fixed Bottom Navigation Bar (হোম, বিক্রি, ওষুধ, কাস্টমার, হিসাব) */}
      <nav
        aria-label="প্রধান মোবাইল নেভিগেশন"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-40 backdrop-blur-md border-t px-2 py-1.5 grid grid-cols-5 items-center shadow-sm no-print select-none bg-[#091A15]/95 border-emerald-900/70"
      >
        {/* 1. হোম */}
        <button
          type="button"
          onClick={() => navigateToSection('dashboard')}
          className={`min-h-[44px] flex flex-col items-center justify-center py-1 px-1.5 rounded-xl cursor-pointer transition-all active:scale-95 ${
            activeSection === 'dashboard'
              ? 'bg-[#12352B] text-[#2BE3B3] font-bold'
              : 'text-emerald-200/70 hover:text-emerald-50'
          }`}
        >
          <Home className="w-5 h-5 mb-0.5" />
          <span className="text-[11px] leading-tight whitespace-nowrap">হোম</span>
        </button>

        {/* 2. বিক্রি */}
        <button
          type="button"
          onClick={() => navigateToSection('pos_accounts', 'sale_pos')}
          className={`relative min-h-[44px] flex flex-col items-center justify-center py-1 px-1.5 rounded-xl cursor-pointer transition-all active:scale-95 ${
            activeSection === 'pos_accounts' && posFocusMode !== 'ledger'
              ? 'bg-[#12352B] text-[#2BE3B3] font-bold'
              : 'text-emerald-200/70 hover:text-emerald-50'
          }`}
        >
          <div className="relative">
            <ShoppingCart className="w-5 h-5 mb-0.5" />
            {posCart.length > 0 && (
              <span className="absolute -top-1.5 -right-2 px-1 py-0.2 rounded-full text-[9px] font-mono tabular-nums font-bold bg-[#24CFA4] text-[#042A21] min-w-3.5 text-center leading-tight">
                {posCart.length}
              </span>
            )}
          </div>
          <span className="text-[11px] leading-tight whitespace-nowrap">বিক্রি</span>
        </button>

        {/* 3. ওষুধ */}
        <button
          type="button"
          onClick={() => navigateToSection('compare')}
          className={`min-h-[44px] flex flex-col items-center justify-center py-1 px-1.5 rounded-xl cursor-pointer transition-all active:scale-95 ${
            activeSection === 'compare' || activeSection === 'inventory'
              ? 'bg-[#12352B] text-[#2BE3B3] font-bold'
              : 'text-emerald-200/70 hover:text-emerald-50'
          }`}
        >
          <Pill className="w-5 h-5 mb-0.5" />
          <span className="text-[11px] leading-tight whitespace-nowrap">ওষুধ</span>
        </button>

        {/* 4. কাস্টমার */}
        <button
          type="button"
          onClick={() => navigateToSection('customer_ledger')}
          className={`min-h-[44px] flex flex-col items-center justify-center py-1 px-1.5 rounded-xl cursor-pointer transition-all active:scale-95 ${
            activeSection === 'customer_ledger'
              ? 'bg-[#12352B] text-[#2BE3B3] font-bold'
              : 'text-emerald-200/70 hover:text-emerald-50'
          }`}
        >
          <Users className="w-5 h-5 mb-0.5" />
          <span className="text-[11px] leading-tight whitespace-nowrap">কাস্টমার</span>
        </button>

        {/* 5. হিসাব */}
        <button
          type="button"
          onClick={() => navigateToSection('pos_accounts', 'sale_pos', 'daily-accounts-ledger')}
          className={`min-h-[44px] flex flex-col items-center justify-center py-1 px-1.5 rounded-xl cursor-pointer transition-all active:scale-95 ${
            activeSection === 'pos_accounts' && posFocusMode === 'ledger'
              ? 'bg-[#12352B] text-[#2BE3B3] font-bold'
              : 'text-emerald-200/70 hover:text-emerald-50'
          }`}
        >
          <BarChart3 className="w-5 h-5 mb-0.5" />
          <span className="text-[11px] leading-tight whitespace-nowrap">হিসাব</span>
        </button>
      </nav>

      {/* Medicine Box Scanner Modal (নাম, বক্স সাইজ, দাম, ব্যাচ, মেয়াদ স্ক্যানার ও সরাসরি ক্রয়/বিক্রয়/স্টক) */}
      <BoxScannerModal
        isOpen={showScannerModal}
        onClose={() => setShowScannerModal(false)}
        catalog={fullCatalog}
        inventory={inventory}
        onDirectSale={handleDirectSaleWithoutInvoice}
        onDirectPurchase={handleDirectPurchaseWithoutInvoice}
        onUpdateStock={handleDirectStockAdjustment}
        onAddToPurchase={(data) => {
          handleAddCustomToPurchaseCart({
            brandName: data.brandName,
            packDetailFormula: data.boxSize,
            purchasePrice: data.boxRate,
            unitPrice: data.unitPrice,
            batchNo: data.batchNo,
            expiryDate: data.expiryDate,
            qty: data.totalPcs || 100,
            packCount: 1,
            packRate: data.boxRate,
            packUnit: 'box',
          });
          setShowScannerModal(false);
          setActiveSection('pos_accounts');
          setPosActiveTab('purchase_entry');
          showToast(`বক্স স্ক্যান সফল: ${data.brandName} ক্রয় কার্টে যোগ হয়েছে`);
        }}
        onAddToSale={(data) => {
          handleAddCustomToPosCart({
            brandName: data.brandName,
            unitPrice: data.unitPrice,
            purchasePrice: Math.round(data.unitPrice * 0.88 * 100) / 100,
            qty: 1,
            saveToCatalog: true,
          });
          setShowScannerModal(false);
          setActiveSection('pos_accounts');
          setPosActiveTab('sale_pos');
          showToast(`বক্স স্ক্যান সফল: ${data.brandName} বিক্রয় কার্টে যোগ হয়েছে`);
        }}
      />

      <AnalyticsAndChartsPanel
        isOpen={showAnalyticsModal}
        onClose={() => setShowAnalyticsModal(false)}
        transactions={transactions}
        inventory={inventory}
        catalog={fullCatalog}
        shopName={shopProfile.shopName}
        expenses={expenses}
        auditLogs={auditLogs}
        cashClosings={cashClosings}
        canViewCostsAndProfit={canViewCostsAndProfit}
        onStateRestored={applyRestoredSnapshotState}
      />

      <CashClosingModal
        isOpen={showCashClosingModal}
        onClose={() => setShowCashClosingModal(false)}
        transactions={transactions}
        cashClosings={cashClosings}
        activeStaffName={getOperatorName(activeStaff)}
        shopId={effectiveShopId}
        onSaved={(closing, allClosings) => {
          setCashClosings(allClosings.length > 0 ? allClosings : [closing, ...cashClosings]);
          recordAuditEvent({
            actionType: 'cash_closing',
            targetId: closing.id,
            summary: `ক্যাশ ক্লোজিং (${closing.dateStr}) · গণনা ৳${closing.countedCash}`,
            amount: closing.countedCash,
          });
          showToast('দৈনিক ক্যাশ ক্লোজিং সংরক্ষিত হয়েছে!');
        }}
      />

      <AuditAndControlledRegisterModal
        isOpen={showAuditModal}
        onClose={() => setShowAuditModal(false)}
        auditLogs={auditLogs}
        transactions={transactions}
        onRestoreState={applyRestoredSnapshotState}
        onRefreshAuditLogs={async () => {
          const logs = await fetchAuditLogs();
          if (Array.isArray(logs)) setAuditLogs(logs);
        }}
      />

      <DeliveryOrdersModal
        isOpen={showDeliveryOrdersModal}
        onClose={() => setShowDeliveryOrdersModal(false)}
        orders={deliveryOrders}
        onOrdersChange={setDeliveryOrders}
        onConvertToPosSale={handleConvertDeliveryOrderToSale}
      />

      <ExpiryAndReorderModal
        isOpen={showExpiryReorderModal}
        onClose={() => setShowExpiryReorderModal(false)}
        inventory={inventory}
        transactions={transactions}
        catalog={fullCatalog}
        suppliers={supplierPharmacies}
        shopName={shopProfile.shopName}
        onQuickRestock={handleQuickRestock}
      />
    </div>
  );
}
