export type DosageFormType =
  | 'Tablet'
  | 'Capsule'
  | 'Syrup'
  | 'Suspension'
  | 'Suppository'
  | 'Inhaler'
  | 'Sachet'
  | 'Eye Drop'
  | 'Ear Drop'
  | 'Nasal Drop'
  | 'Drops'
  | 'Injection'
  | 'Gel';

export interface MedicineVariant {
  id: string;
  variantName: string; // e.g., "Seclo 20", "Seclo 40", "Seclo MUPS 20"
  strength: string;
  dosageForm: DosageFormType | string;
  packSize?: string;
  purchasePrice: number;
  unitPrice: number;
  stripPrice: number;
  sourceMedicineId?: string;
}

export interface MedicineCatalogItem {
  id: string;
  brandName: string;
  genericName: string;
  companyName: string;
  strength: string;
  dosageForm: DosageFormType;
  packSize: string;
  unitsPerStrip: number;
  unitsPerBox?: number;
  unitsPerCarton?: number;
  purchasePrice?: number; // Purchase price (ক্রয় মূল্য) per unit in BDT (৳)
  unitPrice: number; // Selling price (বিক্রয় মূল্য / MRP) per unit in BDT (৳)
  wholesalePrice?: number; // Wholesale price (পাইকারি মূল্য) per unit in BDT (৳)
  stripPrice: number; // Selling price (বিক্রয় মূল্য / MRP) per strip in BDT (৳)
  therapeuticClass: string;
  indication: string;
  darNo: string;
  availableDosages?: string; // e.g., "20 mg, 40 mg Capsule / IV Injection"
  isCustom?: boolean;
  isCoreProduct?: boolean;
  hasPriceOverride?: boolean;
  variants?: MedicineVariant[];
  variantDisplayName?: string;
  parentMedicineId?: string;
  variantId?: string;
  mergedIntoParentId?: string;
  medexBrandId?: string;
  medexUrl?: string;
  medexLastSyncedMs?: number;
  source?: 'medex' | 'custom' | 'catalog';
  barcode?: string;
}

export interface ShopNotice {
  text: string;
  isActive: boolean;
  updatedAtMs?: number;
  updatedBy?: string;
}

export interface ShopBranch {
  id: string;
  name: string; // e.g. "প্রধান শাখা", "শাখা ২ (হাসপাতাল মোড়)"
  branchCode?: string;
  address: string;
  phone: string;
  licenseNo?: string;
  drugLicenseNo?: string;
  vatRegNo?: string;
  isDefault?: boolean;
}

export interface CustomInvoiceSettings {
  invoiceTitle?: string; // e.g. "ইকবাল ফার্মেসী"
  tagline?: string; // e.g. "এখানে সকল প্রকার দেশি-বিদেশি পাইকারি ও খুচরা ঔষধ সুলভ মূল্যে পাওয়া যায়"
  address?: string;
  phone?: string;
  licenseNo?: string;
  sealType?: 'paid' | 'cash_received' | 'due' | 'custom';
  customSealText?: string; // e.g. "পরিশোধিত", "ধন্যবাদ আবার আসবেন"
  footerNotes?: string[];
  termsAndConditions?: string;
  showDrugLicense?: boolean;
  vatRegNo?: string;
  logoImageDataUrl?: string;
  sealImageDataUrl?: string;
}

export interface ShopRegistration {
  id: string;
  shopId?: string;
  shopName: string;
  ownerName: string;
  phone: string;
  email: string;
  password?: string;
  address: string;
  status: 'pending_approval' | 'approved' | 'rejected' | 'suspended';
  isApproved: boolean;
  registeredAtMs: number;
  approvedAtMs?: number;
  approvedBy?: string;
  cancelledAtMs?: number;
  cancelledBy?: string;
  updatedAtMs?: number;
}

export interface ShopSaasPlan {
  tier: 'starter' | 'pro' | 'enterprise';
  status: 'active' | 'trial' | 'past_due';
  renewalDate?: string;
  monthlyFeeBdt?: number;
}

export interface ShopProfile {
  id: string;
  shopId?: string;
  ownerId: string;
  shopName: string;
  licenseNo: string;
  drugLicenseExpiry?: string;
  tradeLicenseExpiry?: string;
  phone: string;
  address: string;
  branches?: ShopBranch[];
  activeBranchId?: string;
  customInvoiceSettings?: CustomInvoiceSettings;
  notice?: ShopNotice;
  saasPlan?: ShopSaasPlan;
  rxPadSettings?: RxPadSettings;
  createdAt?: unknown;
  updatedAt?: unknown;
  updatedAtMs?: number;
}

export interface InventoryItem {
  id: string;
  shopId?: string;
  ownerId: string;
  medicineId: string;
  brandName: string;
  genericName: string;
  companyName: string;
  strength: string;
  dosageForm: string;
  packSize: string;
  unitsPerStrip?: number;
  unitsPerBox?: number;
  unitsPerCarton?: number;
  purchasePrice: number;
  unitPrice: number;
  wholesalePrice?: number;
  stripPrice: number;
  stockQty: number;
  minStockLevel: number;
  batchNo: string;
  expiryDate: string;
  shelfLocation: string;
  barcode?: string;
  branchId?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
  updatedAtMs?: number;
}

export interface DentalClinicalRecord {
  id: string;
  dateStr: string;
  toothNumber?: string;
  procedure: string;
  notes?: string;
  nextVisitDate?: string;
  feeBdt?: number;
  paidBdt?: number;
}

export interface Customer {
  id: string;
  shopId?: string;
  ownerId: string;
  name: string;
  phone: string;
  address: string;
  pricingTier?: 'retail' | 'wholesale';
  allergies?: string[];
  chronicConditions?: string[];
  nextFollowUpDate?: string;
  dentalRecords?: DentalClinicalRecord[];
  testReports?: PatientTestReport[];
  totalPurchased: number;
  totalPaid: number;
  totalDue: number;
  creditLimit?: number;
  loyaltyPoints?: number;
  createdAt?: unknown;
  updatedAt?: unknown;
  updatedAtMs?: number;
}

export interface SupplierPharmacy {
  id: string;
  shopId?: string;
  ownerId: string;
  name: string;
  phone: string;
  whatsappNumber: string;
  address?: string;
  notes?: string;
  sellsAllCompanies: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
  updatedAtMs?: number;
}

export type PricingTier = 'retail' | 'wholesale';

export type InvoiceSealType = 'iqbal_pharmacy' | 'dental_care_1' | 'dental_care_2';

export interface PharmacyClinicalDetails {
  bp?: string; // Blood Pressure e.g. 120/80
  pulse?: string; // Pulse rate e.g. 74
  sugar?: string; // Blood Sugar e.g. 6.2 mmol/L
  temp?: string; // Temperature e.g. 98.6 F
  spo2?: string; // Oxygen level e.g. 98%
  weight?: string; // Weight e.g. 68 kg
  symptoms?: string; // Symptoms / Chief complaints
  advice?: string; // Medical advice
  inv?: string; // Investigation tests
}

export interface DentalClinicalDetails {
  pereocoronaties?: string;
  pulpitis?: string;
  calculus?: string;
  gingivitis?: string;
  caries?: string;
  scaling?: string;
  filling?: string;
  rct?: string;
  cap?: string;
  bridge?: string;
  ext?: string;
  others?: string;
  inv?: string;
  }

export interface ReconciledInvoiceRef {
  txId: string;
  invoiceNo: string;
  amount: number;
}

export interface TransactionLegacyItem {
  brandName?: string;
  medicineName?: string;
  name?: string;
  genericName?: string;
  companyName?: string;
  qty?: number;
  quantity?: number;
  unitPrice?: number;
  price?: number;
}

export interface Transaction {
  id: string;
  shopId?: string;
  ownerId: string;
  txType: 'sale' | 'purchase' | 'due_payment' | 'due_collection' | 'sales_return' | 'purchase_return' | 'expense' | 'stock_adjustment';
  invoiceNo: string;
  dateStr: string;
  timeStr?: string;
  partyId: string;
  partyName: string;
  partyPhone: string;
  patientAge?: string;
  patientSex?: string;
  patientWeightKg?: number;
  dentalClinical?: Record<string, string>;
  selectedSeal?: InvoiceSealType;
  pricingTier?: 'retail' | 'wholesale';
  itemsSummary: string;
  items?: TransactionLegacyItem[];
  totalCount: number;
  subTotal: number;
  discount: number;
  vat?: number; // Optional VAT / Tax (ভ্যাট টাকা ৳)
  vatPercent?: number; // Optional VAT % (ভ্যাট হার)
  grandTotal: number;
  finalTotal?: number;
  totalAmount?: number;
  totalPurchaseCost?: number; // Total purchase cost (ক্রয় খরচ) of items sold in this transaction
  amount?: number;
  category?: string;
  staffId?: string;
  timestamp?: number;
  paidAmount: number;
  dueAmount: number;
  paymentMethod: 'cash' | 'bkash' | 'nagad' | 'card' | 'due';
  paymentRefTxId?: string;
  paymentVerified?: boolean;
  antibioticCourseDays?: number;
  branchId?: string;
  staffName: string; // Shows "Owner" for shop owner, or specific staff name for staff
  staffRole: 'owner' | 'staff';
  counterName: string;
  reconciledDueAmount?: number; // পূর্বের বাকি থেকে সমন্বিত মোট টাকা
  reconciledFromInvoices?: ReconciledInvoiceRef[]; // নতুন বিলে কোন কোন পূর্বের ইনভয়েস সমন্বয় হয়েছে
  reconciledIntoInvoiceNo?: string; // যে নতুন ইনভয়েসে এই বকেয়া যুক্ত করে সমন্বয় করা হয়েছে
  reconciledIntoTxId?: string;
  returnForInvoiceNo?: string;
  returnForTxId?: string;
  returnReason?: string;
  prescriptionImageDataUrl?: string;
  loyaltyPointsEarned?: number;
  loyaltyPointsRedeemed?: number;
  loyaltyDiscountAmount?: number;
  createdAt?: unknown;
  updatedAt?: unknown;
  updatedAtMs?: number;
}

const BN_TO_EN_DIGITS: Record<string, string> = {
  '০': '0',
  '১': '1',
  '২': '2',
  '৩': '3',
  '৪': '4',
  '৫': '5',
  '৬': '6',
  '৭': '7',
  '৮': '8',
  '৯': '9',
};

/**
 * Normalizes transaction date strings such as `2026-11-20`, `01/11/2026` (DD/MM/YYYY),
 * `01-05-2026` (DD-MM-YYYY), ISO timestamps, or Bengali digits into canonical `YYYY-MM-DD`.
 */
export function normalizeTxDateKey(dateStr?: string): string {
  if (!dateStr) return '';
  const cleaned = String(dateStr)
    .trim()
    .replace(/[০-৯]/g, (d) => BN_TO_EN_DIGITS[d] ?? d);
  if (!cleaned) return '';

  // 1. YYYY-MM-DD or YYYY/MM/DD (optionally followed by T... or space)
  const ymdMatch = cleaned.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:$|[T\s])/);
  if (ymdMatch) {
    const y = Number(ymdMatch[1]);
    const m = Number(ymdMatch[2]);
    const d = Number(ymdMatch[3]);
    if (y >= 1900 && m >= 1 && m <= 12 && d >= 1 && d <= 31) {
      return `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    }
  }

  // 2. DD/MM/YYYY or DD-MM-YYYY (Bangladesh default day-first format, e.g. 01/11/2026 -> 2026-11-01)
  const dmyMatch = cleaned.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})(?:$|\s)/);
  if (dmyMatch) {
    const p1 = Number(dmyMatch[1]);
    const p2 = Number(dmyMatch[2]);
    const y = Number(dmyMatch[3]);
    let day = p1;
    let month = p2;
    if (p2 > 12 && p1 <= 12) {
      month = p1;
      day = p2;
    }
    if (y >= 1900 && month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      return `${String(y).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    }
  }

  // 3. Fallback Date.parse
  const parsed = Date.parse(cleaned);
  if (!Number.isNaN(parsed)) {
    const dt = new Date(parsed);
    return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(dt.getUTCDate()).padStart(2, '0')}`;
  }
  return cleaned;
}

/**
 * Converts a transaction `dateStr` into UTC epoch milliseconds for accurate chronological sorting.
 */
export function parseTxDateMs(dateStr?: string): number {
  const norm = normalizeTxDateKey(dateStr);
  const m = norm.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (m) {
    return Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  }
  return 0;
}

/**
 * Deterministic comparator that sorts transactions primarily by invoice `dateStr`
 * (`desc` = newest date first, `asc` = oldest date first), tie-breaking by `timestamp`/`updatedAtMs` and `invoiceNo`.
 */
export function compareTransactionsByDate(
  a: Pick<Transaction, 'dateStr' | 'timestamp' | 'updatedAtMs' | 'invoiceNo'>,
  b: Pick<Transaction, 'dateStr' | 'timestamp' | 'updatedAtMs' | 'invoiceNo'>,
  order: 'desc' | 'asc' = 'desc'
): number {
  const dir = order === 'asc' ? 1 : -1;
  const dateA = parseTxDateMs(a.dateStr);
  const dateB = parseTxDateMs(b.dateStr);
  if (dateA !== dateB) {
    return (dateA - dateB) * dir;
  }
  const tsA = a.timestamp || a.updatedAtMs || 0;
  const tsB = b.timestamp || b.updatedAtMs || 0;
  if (tsA !== tsB) {
    return (tsA - tsB) * dir;
  }
  return (a.invoiceNo || '').localeCompare(b.invoiceNo || '') * dir;
}

export function sortTransactionsByDate<
  T extends Pick<Transaction, 'dateStr' | 'timestamp' | 'updatedAtMs' | 'invoiceNo'>
>(list: T[], order: 'desc' | 'asc' = 'desc'): T[] {
  return [...list].sort((a, b) => compareTransactionsByDate(a, b, order));
}

/**
 * Classifies a due settlement transaction accurately:
 * - Sale invoice due received / customer ledger collection -> 'due_collection' (বকেয়া আদায়)
 * - Purchase invoice due paid to supplier/company -> 'due_payment' (বকেয়া পরিশোধ)
 */
export function getDueTransactionKind(
  tx: Pick<Transaction, 'txType' | 'category' | 'itemsSummary' | 'partyId'>,
  allTransactions?: Pick<Transaction, 'txType' | 'invoiceNo'>[]
): 'due_collection' | 'due_payment' | null {
  if (tx.txType === 'due_collection') return 'due_collection';
  if (tx.txType !== 'due_payment') return null;

  const cat = (tx.category || '').trim().toLowerCase();
  if (cat === 'sale_due_collection' || cat === 'due_collection') return 'due_collection';
  if (cat === 'purchase_due_payment' || cat === 'due_payment') return 'due_payment';

  const summary = (tx.itemsSummary || '').trim();
  const invMatch = summary.match(/(?:ইনভয়েস|invoice)\s*\(([^)]+)\)/i);
  if (invMatch && allTransactions && allTransactions.length > 0) {
    const refNo = invMatch[1].trim().toLowerCase();
    const refTx = allTransactions.find((t) => (t.invoiceNo || '').trim().toLowerCase() === refNo);
    if (refTx?.txType === 'purchase') return 'due_payment';
    if (refTx?.txType === 'sale') return 'due_collection';
  }
  if (/PUR-/i.test(summary) || /ক্রয়\s*ইনভয়েস/i.test(summary)) {
    return 'due_payment';
  }
  if (/INV-/i.test(summary) || /বিক্রয়\s*ইনভয়েস/i.test(summary) || /বকেয়া\s*আদায়/i.test(summary)) {
    return 'due_collection';
  }
  if ((tx.partyId || '').startsWith('sup_') || (tx.partyId || '').startsWith('supplier_')) {
    return 'due_payment';
  }
  return 'due_collection';
}

export type StaffRoleTitle = 'owner' | 'sub_owner' | 'manager' | 'pharmacist' | 'salesman' | 'cashier';

export function canRoleViewCostAndProfit(role?: StaffRoleTitle | string): boolean {
  return role === 'owner' || role === 'sub_owner' || role === 'manager';
}

export interface StaffMember {
  id: string;
  shopId?: string;
  ownerId: string;
  name: string; // For owner, displays "Owner", for sub_owner displays specific name or Sub Owner, for staff displays name
  roleTitle: StaffRoleTitle;
  isMandatoryOwner?: boolean; // Exactly one mandatory owner (যাকে ডিলিট করা যাবে না)
  phone: string;
  email?: string; // Email / Gmail for staff login
  password?: string; // Transient password field only during creation/edit form submit (never persisted in plaintext)
  hasPassword?: boolean;
  shift: string;
  counterName: string;
  salaryBdt?: number;
  commissionPct?: number;
  active: boolean;
  lastLoginAt?: number;
  createdAt?: unknown;
  updatedAt?: unknown;
  updatedAtMs?: number;
}

export function isMandatoryOwner(st?: Partial<StaffMember> | null): boolean {
  if (!st) return false;
  if (st.isMandatoryOwner) return true;
  if (st.id === 'staff-owner-1' || st.id === 'staff_owner_default') return true;
  const digits = (st.phone || '').replace(/[^0-9]/g, '');
  if (digits.endsWith('01812358839') || digits.endsWith('1812358839')) return true;
  if (
    st.email &&
    (st.email.toLowerCase() === 'iqbalmahmud498@gmail.com' ||
      st.email.toLowerCase() === '01812358839@iqbalpharmacy.bd' ||
      st.email.toLowerCase() === 'mhakbor2001@gmail.com')
  ) {
    return true;
  }
  return false;
}

export function isMasterAppOwner(target?: {
  email?: string | null;
  phone?: string | null;
  id?: string | null;
  staffId?: string | null;
  ident?: string | null;
} | string | null): boolean {
  if (!target) return false;
  if (typeof target === 'string') {
    const clean = target.trim().toLowerCase();
    const digits = clean.replace(/[^0-9]/g, '');
    return (
      clean === 'mhakbor2001@gmail.com' ||
      clean === 'iqbalmahmud498@gmail.com' ||
      digits.endsWith('01629845006') ||
      digits.endsWith('1629845006') ||
      digits.endsWith('01812358839') ||
      digits.endsWith('1812358839')
    );
  }
  const email = (target.email || '').trim().toLowerCase();
  const ident = (target.ident || '').trim().toLowerCase();
  const digits = `${target.phone || ''} ${target.ident || ''}`.replace(/[^0-9]/g, '');
  const phoneDigits = (target.phone || '').replace(/[^0-9]/g, '');
  const identDigits = (target.ident || '').replace(/[^0-9]/g, '');
  return (
    email === 'mhakbor2001@gmail.com' ||
    email === 'iqbalmahmud498@gmail.com' ||
    ident === 'mhakbor2001@gmail.com' ||
    ident === 'iqbalmahmud498@gmail.com' ||
    phoneDigits.endsWith('1629845006') ||
    identDigits.endsWith('1629845006') ||
    phoneDigits.endsWith('1812358839') ||
    identDigits.endsWith('1812358839') ||
    digits.endsWith('1629845006') ||
    target.id === 'staff-owner-1' ||
    target.staffId === 'staff-owner-1'
  );
}

// Strict Platform Super-Admin check: ONLY 01629845006 or mhakbor2001@gmail.com
export function isStrictPlatformAdmin(target?: {
  email?: string | null;
  phone?: string | null;
  ident?: string | null;
} | string | null): boolean {
  if (!target) return false;
  if (typeof target === 'string') {
    const clean = target.trim().toLowerCase();
    const digits = clean.replace(/[^0-9]/g, '');
    return (
      clean === 'mhakbor2001@gmail.com' ||
      digits.endsWith('01629845006') ||
      digits.endsWith('1629845006')
    );
  }
  const email = (target.email || '').trim().toLowerCase();
  const ident = (target.ident || '').trim().toLowerCase();
  const phoneDigits = (target.phone || '').replace(/[^0-9]/g, '');
  const identDigits = (target.ident || '').replace(/[^0-9]/g, '');
  return (
    email === 'mhakbor2001@gmail.com' ||
    ident === 'mhakbor2001@gmail.com' ||
    phoneDigits.endsWith('01629845006') ||
    phoneDigits.endsWith('1629845006') ||
    identDigits.endsWith('01629845006') ||
    identDigits.endsWith('1629845006')
  );
}

export interface CustomMedicine {
  id: string;
  shopId?: string;
  ownerId: string;
  brandName: string;
  genericName: string;
  companyName: string;
  strength: string;
  dosageForm: string;
  packSize: string;
  unitsPerStrip?: number;
  unitsPerBox?: number;
  unitsPerCarton?: number;
  purchasePrice?: number;
  unitPrice: number;
  stripPrice: number;
  therapeuticClass: string;
  indication: string;
  variants?: MedicineVariant[];
  medexBrandId?: string;
  medexUrl?: string;
  medexLastSyncedMs?: number;
  source?: 'medex' | 'custom' | 'catalog';
  createdAt?: unknown;
  updatedAt?: unknown;
  updatedAtMs?: number;
}

export interface PriceWatch {
  id: string;
  shopId?: string;
  ownerId: string;
  medicineId: string;
  brandName: string;
  genericName: string;
  companyName: string;
  strength: string;
  baselineUnitPrice: number;
  currentUnitPrice: number;
  targetAlertPrice: number;
  notifyOnAnyChange: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
  updatedAtMs?: number;
}

export interface PriceAlert {
  id: string;
  shopId?: string;
  ownerId: string;
  medicineId: string;
  brandName: string;
  genericName: string;
  companyName: string;
  strength: string;
  oldUnitPrice: number;
  newUnitPrice: number;
  oldStripPrice: number;
  newStripPrice: number;
  changedBy: string; // "Owner" or specific staff name
  dateStr: string;
  isRead: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
  updatedAtMs?: number;
}

export interface CartItem {
  medicineId: string;
  inventoryId?: string;
  brandName: string;
  genericName: string;
  companyName: string;
  strength: string;
  dosageForm: string;
  unitPrice: number; // Editable directly in POS before creating invoice
  wholesalePrice?: number;
  originalUnitPrice?: number;
  purchasePrice: number;
  originalPurchasePrice?: number;
  qty: number;
  availableStock: number;
  updateStock?: boolean; // When true (default), decreases inventory stock; when false, only appears in invoice without touching stock
  dosageSchedule?: string; // e.g. "1+0+1" or "1+1+1"
  dosageDuration?: string; // e.g. "10 Day", "7 Day", "খাওয়ার পর"
  reconcilePreviousInvoices?: boolean;
  reconcileInvoiceIds?: string[];
}

export interface HeldPosCart {
  id: string;
  label: string;
  customerId: string;
  walkInName: string;
  walkInPhone: string;
  pricingTier: 'retail' | 'wholesale';
  discountStr: string;
  items: CartItem[];
  heldAtMs: number;
}

export interface ShopExpense {
  id: string;
  shopId?: string;
  dateStr: string;
  category: 'দোকান ভাড়া' | 'বিদ্যুৎ বিল' | 'স্টাফ বেতন' | 'পরিবহন' | 'ডেন্টাল সামগ্রী' | 'অন্যান্য';
  amount: number;
  note: string;
  paidBy: string;
  createdAtMs: number;
}

export interface StockTransferRecord {
  id: string;
  shopId?: string;
  dateStr: string;
  fromBranchId: string;
  fromBranchName: string;
  toBranchId: string;
  toBranchName: string;
  inventoryId: string;
  brandName: string;
  qty: number;
  transferredBy: string;
  note?: string;
  createdAtMs: number;
}

export interface PurchaseOrderRecord {
  id: string;
  shopId?: string;
  poNumber: string;
  dateStr: string;
  supplierName: string;
  supplierPhone?: string;
  items: Array<{
    medicineId: string;
    brandName: string;
    strength: string;
    dosageForm: string;
    orderedQty: number;
    receivedQty: number;
    estimatedUnitCost: number;
  }>;
  status: 'ordered' | 'partial_grn' | 'received_grn' | 'cancelled';
  notes?: string;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface StaffAttendanceRecord {
  id: string;
  shopId?: string;
  staffId: string;
  staffName: string;
  dateStr: string;
  status: 'present' | 'late' | 'absent' | 'leave';
  checkInTime?: string;
  checkOutTime?: string;
  note?: string;
  updatedAtMs: number;
}

export interface ClinicalAppointment {
  id: string;
  shopId?: string;
  serialNo: number;
  dateStr: string;
  chamber: InvoiceSealType;
  patientName: string;
  patientPhone: string;
  patientAge?: string;
  complaint?: string;
  status: 'waiting' | 'in_consultation' | 'completed' | 'cancelled';
  visitType?: 'chamber' | 'telehealth';
  telehealthMethod?: 'whatsapp' | 'google_meet' | 'zoom';
  timeSlot?: string;
  paymentMethod?: 'cash' | 'bkash' | 'nagad';
  paymentTxId?: string;
  paymentVerified?: boolean;
  meetingLink?: string;
  feeBdt?: number;
  source?: 'staff' | 'online';
  createdAtMs: number;
}

export type PurchasePackUnit = 'piece' | 'strip' | 'box' | 'cartoon';

export interface PurchaseCartItem {
  medicineId: string;
  inventoryId?: string;
  brandName: string;
  genericName: string;
  companyName: string;
  strength: string;
  dosageForm: string;
  packSize: string;
  purchasePrice: number; // Editable unit purchase price per piece (৳)
  unitPrice: number; // Retail MRP per unit (৳)
  qty: number; // Total purchased quantity in pieces
  batchNo: string;
  expiryDate: string;
  availableStock: number;
  updateStock?: boolean; // When true (default), increases inventory stock; when false, only appears in invoice without touching stock
  packUnit?: PurchasePackUnit; // 'piece' | 'strip' | 'box' | 'cartoon'
  packCount?: number; // e.g. 1 পাতা, 2 বক্স, 1 কার্টুন
  unitsPerPack?: number; // e.g. 10 pcs per পাতা, 100 pcs per বক্স, 48 pcs per কার্টুন
  packRate?: number; // Price per pack (e.g. ৳25 per পাতা, ৳250 per বক্স, ৳1680 per কার্টুন)
  packDetailFormula?: string; // e.g. '১*১০', '১*১০*৫১', '১*৪৮'
  stripsPerBox?: number; // e.g. 51 পাতা per বক্স
  pcsPerStrip?: number; // e.g. 10 পিস per পাতা
  bonusQty?: number; // বোনাস সংখ্যা (Bonus quantity in pieces)
  bonusVatMode?: '%' | '৳' | 'fixed'; // বোনাস ভ্যাট ধরণ (% অথবা ৳ প্রতি পিস অথবা সরাসরি মোট টাকা)
  bonusVatRate?: number; // বোনাস ভ্যাট হার (% অথবা ৳/পিস অথবা মোট ৳)
  bonusVatAmount?: number; // মোট বোনাস ভ্যাট
  productVatMode?: '%' | '৳' | 'fixed' | 'piece_vat'; // পণ্যের মূল্যের ভ্যাট ধরণ (% বা ৳ প্রতি পিস বা ৳ মোট)
  pieceVatAmount?: number; // সিঙ্গেল পিস ভ্যাট (টাকা প্রতি পিস ৳/পিস)
  vatPercent?: number; // ভ্যাট হার % (VAT %)
  vatAmount?: number; // ভ্যাট টাকা ৳ (VAT Amount - মোট পণ্য ভ্যাট)
  customLineTotal?: number; // কাস্টম লাইন মোট মূল্য ৳ (Custom Price / Line Total)
  reconcilePreviousInvoices?: boolean; // যোগকৃত Due পূর্বের ইনভয়েসের সাথে সমন্বয় হবে কিনা
  reconcileInvoiceIds?: string[]; // কোন কোন পূর্বের ইনভয়েস সমন্বয় হবে
}

export interface AuditLogEntry {
  id: string;
  shopId?: string;
  actorName: string;
  actorRole: string;
  actionType:
    | 'auth_login'
    | 'auth_register'
    | 'sale_create'
    | 'sale_edit'
    | 'sale_delete'
    | 'sales_return'
    | 'purchase_create'
    | 'purchase_return'
    | 'due_settlement'
    | 'price_change'
    | 'stock_adjust'
    | 'cash_closing'
    | 'delivery_order'
    | 'snapshot_restore';
  targetId?: string;
  targetLabel?: string;
  summary: string;
  amount?: number;
  timestampMs: number;
  dateStr: string;
}

export interface CashClosingRecord {
  id: string;
  shopId?: string;
  dateStr: string;
  closedAtMs: number;
  closedBy: string;
  openingCash: number;
  cashSalesTotal: number;
  cashDueCollected: number;
  cashPurchasesPaid: number;
  cashRefundsPaid: number;
  expectedCash: number;
  countedCash: number;
  variance: number;
  notes?: string;
  denominationBreakdown?: Record<string, number>;
}

export type DeliveryOrderStatus =
  | 'pending'
  | 'confirmed'
  | 'packing'
  | 'out_for_delivery'
  | 'delivered'
  | 'cancelled';

export interface HomeDeliveryOrder {
  id: string;
  shopId?: string;
  orderNo: string;
  customerName: string;
  customerPhone: string;
  deliveryAddress: string;
  requestedItemsText: string;
  estimatedTotal?: number;
  prescriptionImageDataUrl?: string;
  notes?: string;
  status: DeliveryOrderStatus;
  createdAtMs: number;
  updatedAtMs: number;
  convertedInvoiceNo?: string;
}

export interface SyncSnapshotRecord {
  id: string;
  createdAtMs: number;
  reason: string;
  inventoryCount: number;
  transactionsCount: number;
  customersCount: number;
}

export interface RxPadSettings {
  doctorName: string;
  degrees: string;
  specialty?: string;
  bmdcNo?: string;
  chamberTitle: string;
  address: string;
  phone: string;
  visitingHours?: string;
  paperSize: 'A4' | 'A5';
  defaultLanguage: 'bn' | 'en';
  customPadBgDataUrl?: string;
  customPadOpacity?: number; // 0 to 1
  marginTopMm: number;
  marginBottomMm: number;
  marginLeftMm: number;
  marginRightMm: number;
  showHeaderFooter: boolean;
  signatureLabel?: string;
  telehealthFeeBdt?: number;
  telehealthPaymentNumber?: string;
}

export interface RxPadMedicineItem {
  id: string;
  medicineId?: string;
  brandName: string;
  genericName?: string;
  strength?: string;
  dosageForm?: string;
  doseSchedule: string; // e.g. "1+0+1"
  mealTiming: 'after_meal' | 'before_meal' | 'with_meal' | 'empty_stomach' | 'sos' | 'custom';
  duration: string; // e.g. "7 Days", "1 Month", "Continue"
  instructionNote?: string;
  unitPrice?: number;
}

export interface PatientTestReport {
  id: string;
  dateStr: string;
  title: string;
  category: 'xray' | 'blood_test' | 'dental_opg' | 'prescription_scan' | 'other';
  imageDataUrl: string;
  notes?: string;
  createdAtMs: number;
}

export interface DigitalPrescription {
  id: string;
  rxNo: string;
  shopId?: string;
  dateStr: string;
  chamber: InvoiceSealType;
  customerId?: string;
  patientName: string;
  patientPhone?: string;
  patientAge?: string;
  patientSex?: 'male' | 'female' | 'other';
  patientWeightKg?: string;
  bloodPressure?: string;
  pulse?: string;
  temp?: string;
  allergies?: string;
  chiefComplaints: string;
  examination: string;
  diagnosis: string;
  investigations: string;
  advice: string;
  nextVisitDate?: string;
  medicines: RxPadMedicineItem[];
  language: 'bn' | 'en';
  doctorName?: string;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface RxPadTemplate {
  id: string;
  name: string;
  category: 'dental' | 'general' | 'pediatric';
  chiefComplaints: string;
  examination: string;
  diagnosis: string;
  investigations: string;
  advice: string;
  medicines: Omit<RxPadMedicineItem, 'id'>[];
}

export interface PublicQueueChamberSummary {
  chamber: InvoiceSealType;
  label: string;
  address: string;
  runningSerial: number;
  lastSerial: number;
  waitingCount: number;
  completedCount: number;
  telehealthCount: number;
  dateStr: string;
}
