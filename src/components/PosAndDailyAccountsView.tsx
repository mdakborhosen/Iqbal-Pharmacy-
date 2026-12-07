import React, { useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import QRCode from 'qrcode';
import {
  Activity,
  ArrowDownRight,
  ArrowLeft,
  ArrowUpDown,
  ArrowUpRight,
  BarChart3,
  Camera,
  Check,
  ClipboardList,
  Copy,
  CreditCard,
  Edit3,
  ExternalLink,
  Eye,
  FileText,
  Folder,
  FolderOpen,
  Heart,
  Info,
  Lock,
  MessageCircle,
  Minus,
  Package,
  PackageCheck,
  PackageMinus,
  Plus,
  Printer,
  RotateCcw,
  Search,
  ShoppingCart,
  Stethoscope,
  Thermometer,
  Trash2,
  Truck,
  UserCheck,
  X,
  Zap,
} from 'lucide-react';
import {
  buildTransactionInvoiceWhatsAppText,
  findMatchingSupplierPharmacy,
  getWhatsAppShareHref,
  isDueEntryItem,
  orderCartItemsWithDueLast,
} from '../utils/whatsappShare';
import { normalizeSupplierPartyName, stripSupplierDepotSuffix } from '../utils/dueReconciliation';
import { exportTransactionsCsv } from '../utils/exportReports';
import {
  BD_PHARMA_COMPANIES,
  computePurchaseCartTotals,
  expandCatalogWithVariantsForSearch,
  formatCartItemInvoiceLine,
  formatCleanMoney,
  formatPurchaseItemInvoiceLine,
  formatTransactionItemsList,
  formatTransactionItemsText,
  getInventoryStockForMedicine,
  getInvoiceFormPrefix,
  getShortDosageForm,
  matchesCompanyName,
  matchesMedicineQuery,
  mergeMedexItemWithCatalogMatch,
  numberToBanglaWords,
  parseTransactionItemsDetailed,
  resolveCanonicalMedicineCompany,
  roundFinalBillAmount,
  searchAndRankMedicines,
  searchCatalogVariantsForInvoice,
} from '../data/bdMedicines';
import { getTodayDateStr } from '../data/demoSeedData';
import {
  CartItem,
  compareTransactionsByDate,
  Customer,
  DentalClinicalDetails,
  getDueTransactionKind,
  HeldPosCart,
  InventoryItem,
  InvoiceSealType,
  MedicineCatalogItem,
  MedicineVariant,
  normalizeTxDateKey,
  PricingTier,
  PurchaseCartItem,
  PurchasePackUnit,
  ShopProfile,
  StaffMember,
  SupplierPharmacy,
  Transaction,
} from '../types';
import { generateSafeInvoiceSuffix } from '../utils/safeId';
import type { AiPrescriptionItem } from '../utils/persistentStorage';
import { SaleStepWizard } from './SaleStepWizard';
import { PurchaseStepWizard } from './PurchaseStepWizard';
import { MonthlyReportModal } from './MonthlyReportModal';

interface PosAndDailyAccountsViewProps {
  catalog: MedicineCatalogItem[];
  inventory: InventoryItem[];
  customers: Customer[];
  transactions: Transaction[];
  staffList: StaffMember[];
  activeStaff: StaffMember;
  onSelectActiveStaff: (staff: StaffMember) => void;
  selectedTab?: 'sale_pos' | 'purchase_entry';
  onTabChange?: (tab: 'sale_pos' | 'purchase_entry') => void;
  posCart: CartItem[];
  onAddToCart: (med: MedicineCatalogItem, qty: number) => void;
  onAddCustomToCart: (params: {
    brandName: string;
    genericName?: string;
    companyName?: string;
    strength?: string;
    dosageForm?: string;
    unitPrice: number;
    purchasePrice?: number;
    qty: number;
    saveToCatalog?: boolean;
    reconcilePreviousInvoices?: boolean;
    reconcileInvoiceIds?: string[];
  }) => Promise<void>;
  onUpdateCartQty: (medId: string, newQty: number) => void;
  onUpdateCartUnitPrice: (medId: string, newUnitPrice: number) => void;
  onUpdateCartPurchasePrice: (medId: string, newPurchasePrice: number) => void;
  onUpdateCartItemDetails: (medId: string, updates: Partial<CartItem>) => void;
  onRemoveFromCart: (medId: string) => void;
  onClearCart: () => void;
  onCompleteSale: (params: {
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
  }) => Promise<Transaction | null>;
  purchaseCart: PurchaseCartItem[];
  onAddToPurchaseCart: (
    med: MedicineCatalogItem,
    qty?: number,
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
  ) => void;
  onAddCustomToPurchaseCart: (params: {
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
    stripsPerBox?: number;
    pcsPerStrip?: number;
    reconcilePreviousInvoices?: boolean;
    reconcileInvoiceIds?: string[];
  }) => Promise<void>;
  onUpdatePurchaseCartQty: (medId: string, newQty: number) => void;
  onUpdatePurchaseCartCost: (medId: string, newCost: number) => void;
  onUpdatePurchaseCartMrp: (medId: string, newMrp: number) => void;
  onUpdatePurchaseCartBatch: (medId: string, batchNo: string, expiryDate?: string) => void;
  onUpdatePurchaseCartItemDetails: (
    medId: string,
    updates: Partial<PurchaseCartItem>
  ) => void;
  onRemoveFromPurchaseCart: (medId: string) => void;
  onClearPurchaseCart: () => void;
  onCompletePurchaseInvoice: (params: {
    supplierCompany: string;
    supplierPhone: string;
    invoiceNo: string;
    discount: number;
    vat?: number;
    vatPercent?: number;
    paidAmount: number;
    paymentMethod: Transaction['paymentMethod'];
    dateStr?: string;
    editingTxId?: string;
    syncModifiedPricesToCatalog?: boolean;
  }) => Promise<Transaction | null>;
  onRecordPurchase: (params: {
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
  }) => Promise<Transaction | null>;
  editingInvoiceTx: Transaction | null;
  onStartEditInvoice: (tx: Transaction) => void;
  onCancelEditInvoice: () => void;
  onEditTransaction: (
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
  ) => Promise<void>;
  onPayInvoiceDue?: (params: {
    invoiceTx: Transaction;
    paymentAmount: number;
    paymentMethod: Transaction['paymentMethod'];
    note?: string;
  }) => Promise<Transaction | null>;
  onDeleteTransaction: (tx: Transaction) => Promise<void>;
  shopProfile: ShopProfile;
  supplierPharmacies?: SupplierPharmacy[];
  onSaveSupplierPharmacy?: (
    data: Omit<SupplierPharmacy, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'> & { id?: string }
  ) => Promise<SupplierPharmacy>;
  onDeleteSupplierPharmacy?: (supplierId: string) => Promise<void>;
  onSaveMedicineCatalog?: (
    medData: Omit<MedicineCatalogItem, 'id' | 'darNo' | 'unitsPerStrip' | 'dosageForm'> & {
      dosageForm: string;
      variants?: MedicineVariant[];
    },
    existingMed?: MedicineCatalogItem
  ) => Promise<any>;
  onOpenScanner?: () => void;
  onSearchMedexLive?: (
    query: string,
    opts?: { limit?: number; refresh?: boolean; signal?: AbortSignal; silent?: boolean }
  ) => Promise<MedicineCatalogItem[]>;
  onOpenAnalytics?: () => void;
  onOpenCashClosing?: () => void;
  onOpenAuditRegister?: () => void;
  onOpenDeliveryOrders?: () => void;
  onOpenExpiryReorder?: () => void;
  pendingDeliveryCount?: number;
  preselectedCustomerId?: string | null;
  onClearPreselectedCustomer?: () => void;
  onCreateSalesReturn?: (params: {
    originalTx: Transaction;
    returnItems: Array<{ brandName: string; medicineId?: string; qty: number; unitPrice: number }>;
    refundAmount: number;
    reason: string;
    refundMethod: Transaction['paymentMethod'];
  }) => Promise<Transaction | null>;
  onCreatePurchaseReturn?: (params: {
    originalTx: Transaction;
    returnItems: Array<{ brandName: string; medicineId?: string; qty: number; unitPrice: number }>;
    refundAmount: number;
    reason: string;
    refundMethod: Transaction['paymentMethod'];
  }) => Promise<Transaction | null>;
  onRepeatCustomerOrder?: (tx: Transaction) => void;
  heldCarts?: HeldPosCart[];
  onHoldCurrentCart?: (label?: string) => void;
  onResumeHeldCart?: (holdId: string) => void;
  onDeleteHeldCart?: (holdId: string) => void;
  pricingTier?: PricingTier;
  onChangePricingTier?: (tier: PricingTier) => void;
  canViewCostsAndProfit?: boolean;
  onAddAiRxItemsToCart?: (items: AiPrescriptionItem[]) => Promise<void> | void;
  externalPreviewInvoice?: Transaction | null;
  onClearExternalPreviewInvoice?: () => void;
  onOpenSupplierLedger?: (companyName: string) => void;
}

const CUSTOM_PRODUCT_FORMS = [
  { value: 'Tablet', label: 'ট্যাবলেট (Tablet)' },
  { value: 'Capsule', label: 'ক্যাপসুল (Capsule)' },
  { value: 'Syrup', label: 'সিরাপ (Syrup)' },
  { value: 'Suspension', label: 'সাসপেনশন (Suspension)' },
  { value: 'Sachet', label: 'স্যাচেট (Sachet)' },
  { value: 'Drops', label: 'ড্রপ (Pediatric Drops)' },
  { value: 'Eye Drop', label: 'আই ড্রপ (Eye Drop)' },
  { value: 'Ear Drop', label: 'ইয়ার ড্রপ (Ear Drop)' },
  { value: 'Nasal Drop', label: 'ন্যাজাল ড্রপ (Nasal Drop)' },
  { value: 'Suppository', label: 'সাপোজিটরি (Suppository)' },
  { value: 'Inhaler', label: 'ইনহেলার (Inhaler)' },
  { value: 'Injection', label: 'ইনজেকশন (Injection)' },
  { value: 'Gel', label: 'ক্রিম / অয়েন্টমেন্ট / জেল (Gel/Cream)' },
  { value: 'Surgical', label: 'সার্জিক্যাল / কাস্টম পণ্য (Item/Pcs)' },
];

const makeFreshSaleInvoiceNo = () =>
  `INV-${getTodayDateStr().replace(/-/g, '').slice(2)}-${generateSafeInvoiceSuffix()}`;

const makeFreshPurchaseInvoiceNo = () =>
  `PUR-${getTodayDateStr().replace(/-/g, '').slice(2)}-${generateSafeInvoiceSuffix()}`;

export function matchesCompany(medCompanyName: string | undefined, selectedCompany: string | undefined): boolean {
  return matchesCompanyName(medCompanyName, selectedCompany);
}

const InvoiceVerificationQrCode: React.FC<{
  invoice: Transaction;
  isDense?: boolean;
  showPrice?: boolean;
}> = ({ invoice, isDense, showPrice = true }) => {
  const [qrUrl, setQrUrl] = useState<string>('');

  useEffect(() => {
    // User requested: Scanning the QR code opens https://iqbal-pharmacy.pages.dev/ with verify param
    // Any mobile camera will immediately detect this as an official invoice verification link
    const invoiceCode = encodeURIComponent(invoice.invoiceNo || 'INV-01');
    const qrTargetUrl = `https://iqbal-pharmacy.pages.dev/?verify=${invoiceCode}`;

    QRCode.toDataURL(qrTargetUrl, {
      margin: 1,
      width: isDense ? 76 : 90,
      errorCorrectionLevel: 'M',
      color: {
        dark: '#0f172a',
        light: '#ffffff',
      },
    })
      .then(setQrUrl)
      .catch((err) => {
        console.error('QR code generation error:', err);
      });
  }, [invoice, isDense, showPrice]);

  const displayTotal = invoice.grandTotal ?? invoice.amount ?? 0;

  return (
    <div className="flex flex-col items-center justify-center text-center">
      <div className="p-0.5 bg-white border border-slate-300 rounded shadow-2xs">
        {qrUrl ? (
          <img
            src={qrUrl}
            alt={`QR Verification for ${invoice.invoiceNo}`}
            className={isDense ? 'w-14 h-14' : 'w-16 h-16'}
          />
        ) : (
          <div className={`${isDense ? 'w-14 h-14' : 'w-16 h-16'} bg-slate-100 rounded-xs`} />
        )}
      </div>
      <div className={`font-mono font-bold text-slate-800 mt-0.5 ${isDense ? 'text-[7.5px]' : 'text-[8.5px]'}`}>
        {showPrice ? 'পেমেন্ট ও বিল যাচাই QR' : 'চালান ও ডেলিভারি যাচাই QR'}
      </div>
      <div className={`font-mono text-slate-600 leading-tight ${isDense ? 'text-[7px]' : 'text-[7.5px]'}`}>
        {showPrice ? `${invoice.invoiceNo} · ৳${displayTotal.toFixed(0)}` : `${invoice.invoiceNo} · ডেলিভারি মেমো`}
      </div>
    </div>
  );
};

export const PosAndDailyAccountsView: React.FC<PosAndDailyAccountsViewProps> = ({
  catalog,
  inventory,
  customers,
  transactions,
  staffList,
  activeStaff,
  onSelectActiveStaff,
  selectedTab,
  onTabChange,
  posCart,
  onAddToCart,
  onAddCustomToCart,
  onUpdateCartQty,
  onUpdateCartUnitPrice,
  onUpdateCartPurchasePrice,
  onUpdateCartItemDetails,
  onRemoveFromCart,
  onClearCart,
  onCompleteSale,
  purchaseCart,
  onAddToPurchaseCart,
  onAddCustomToPurchaseCart,
  onUpdatePurchaseCartQty,
  onUpdatePurchaseCartCost,
  onUpdatePurchaseCartMrp,
  onUpdatePurchaseCartBatch,
  onUpdatePurchaseCartItemDetails,
  onRemoveFromPurchaseCart,
  onClearPurchaseCart,
  onCompletePurchaseInvoice,
  editingInvoiceTx,
  onStartEditInvoice,
  onCancelEditInvoice,
  onEditTransaction,
  onPayInvoiceDue,
  onDeleteTransaction,
  shopProfile,
  supplierPharmacies = [],
  onSaveSupplierPharmacy,
  onDeleteSupplierPharmacy,
  onSaveMedicineCatalog,
  onOpenScanner,
  onSearchMedexLive,
  onOpenAnalytics,
  onOpenCashClosing,
  onOpenAuditRegister,
  onOpenDeliveryOrders,
  onOpenExpiryReorder,
  pendingDeliveryCount = 0,
  preselectedCustomerId,
  onClearPreselectedCustomer,
  onCreateSalesReturn,
  onCreatePurchaseReturn,
  onRepeatCustomerOrder,
  heldCarts = [],
  onHoldCurrentCart,
  onResumeHeldCart,
  onDeleteHeldCart,
  pricingTier = 'retail',
  onChangePricingTier,
  canViewCostsAndProfit = true,
  onAddAiRxItemsToCart,
  externalPreviewInvoice,
  onClearExternalPreviewInvoice,
  onOpenSupplierLedger,
}) => {
  const [isMonthlyReportOpen, setIsMonthlyReportOpen] = useState(false);
  const invoiceBuilderRef = useRef<HTMLDivElement | null>(null);
  const saleSearchInputRef = useRef<HTMLInputElement | null>(null);
  const saleCustomNameInputRef = useRef<HTMLInputElement | null>(null);
  const saleCustomPriceInputRef = useRef<HTMLInputElement | null>(null);
  const purCustomNameInputRef = useRef<HTMLInputElement | null>(null);
  const purCustomCostInputRef = useRef<HTMLInputElement | null>(null);

  const [internalTab, setInternalTab] = useState<'sale_pos' | 'purchase_entry'>('sale_pos');
  const entryTab = selectedTab ?? internalTab;
  const setEntryTab = (tab: 'sale_pos' | 'purchase_entry') => {
    setInternalTab(tab);
    onTabChange?.(tab);
  };
  const [medSearch, setMedSearch] = useState('');
  const deferredMedSearch = useDeferredValue(medSearch);

  // Custom Product Entry states for Sales Bill (কাস্টম প্রডাক্ট, দাম, পরিমাণ দিয়ে বিক্রয় বিল)
  const [saleCustomName, setSaleCustomName] = useState('');
  const [saleCustomForm, setSaleCustomForm] = useState('Tablet');
  const [saleCustomStrength, setSaleCustomStrength] = useState('');
  const [saleCustomUnitPrice, setSaleCustomUnitPrice] = useState('');
  const [saleCustomPurPrice, setSaleCustomPurPrice] = useState('');
  const [saleCustomQty, setSaleCustomQty] = useState('1');
  const [saleCustomSaveCatalog, setSaleCustomSaveCatalog] = useState(true);

  // Custom Product Entry states for Purchase Bill (কাস্টম প্রডাক্ট, দাম, পরিমাণ দিয়ে ক্রয় বিল)
  const [purCustomName, setPurCustomName] = useState('');
  const [purCustomForm, setPurCustomForm] = useState('Tablet');
  const [purCustomStrength, setPurCustomStrength] = useState('');
  const [purCustomCostPrice, setPurCustomCostPrice] = useState('');
  const [purCustomMrpPrice, setPurCustomMrpPrice] = useState('');
  const [purCustomQty, setPurCustomQty] = useState('10');
  const [purCustomBatchNo, setPurCustomBatchNo] = useState('');
  const [purCustomSaveCatalog, setPurCustomSaveCatalog] = useState(true);

  // Sale checkout states (বিক্রয় ইনভয়েস — স্টক কমবে)
  const [saleInvoiceNo, setSaleInvoiceNo] = useState<string>(() => makeFreshSaleInvoiceNo());
  const [saleDateStr, setSaleDateStr] = useState<string>(() => getTodayDateStr());
  const [selectedCustomerId, setSelectedCustomerId] = useState<string>('walk-in');
  const [walkInName, setWalkInName] = useState('সাধারণ ক্রেতা (Walk-in)');
  const [walkInPhone, setWalkInPhone] = useState('N/A');
  const [discountStr, setDiscountStr] = useState('0');
  const [paidAmountStr, setPaidAmountStr] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<Transaction['paymentMethod']>('cash');
  const [syncModifiedPrices, setSyncModifiedPrices] = useState<boolean>(true);
  const [submittingSale, setSubmittingSale] = useState(false);

  // Purchase Invoice states (ক্রয় ইনভয়েস — স্টক বাড়বে)
  const [purMedSearch, setPurMedSearch] = useState<string>('');
  const deferredPurMedSearch = useDeferredValue(purMedSearch);
  const [supplierCompany, setSupplierCompany] = useState<string>(BD_PHARMA_COMPANIES[0]);
  const [purCompanySearch, setPurCompanySearch] = useState<string>('');
  const deferredPurCompanySearch = useDeferredValue(purCompanySearch);
  const [supplierPhone, setSupplierPhone] = useState<string>('কোম্পানি ডিপো / প্রতিনিধি');
  const [purInvoiceNo, setPurInvoiceNo] = useState(() => makeFreshPurchaseInvoiceNo());
  const [purDateStr, setPurDateStr] = useState<string>(() => getTodayDateStr());
  const [purDiscountStr, setPurDiscountStr] = useState('0');
  const [purVatStr, setPurVatStr] = useState('');
  const [purPaidStr, setPurPaidStr] = useState('');
  const [purPaymentMethod, setPurPaymentMethod] = useState<Transaction['paymentMethod']>('cash');
  const [syncPurPricesToCatalog, setSyncPurPricesToCatalog] = useState<boolean>(false);
  const [submittingPurchase, setSubmittingPurchase] = useState(false);
  const [activeSearchMedId, setActiveSearchMedId] = useState<string | null>(null);
  const [activeSearchQuery, setActiveSearchQuery] = useState<string>('');

  // Auto 1st line fill / open when entering purchase tab if cart is empty (run only once safely without infinite loop)
  const initialPurchaseBoxAddedRef = useRef(false);
  useEffect(() => {
    if (
      entryTab === 'purchase_entry' &&
      purchaseCart.length === 0 &&
      !editingInvoiceTx &&
      !initialPurchaseBoxAddedRef.current
    ) {
      initialPurchaseBoxAddedRef.current = true;
      onAddCustomToPurchaseCart({
        brandName: '',
        companyName: supplierCompany,
        strength: '',
        dosageForm: 'Tablet',
        purchasePrice: 0,
        unitPrice: 0,
        qty: 10,
        updateStock: true,
        packUnit: 'strip',
        packCount: 1,
        unitsPerPack: 10,
        packDetailFormula: '1*10',
        saveToCatalog: false,
      });
    }
  }, [entryTab, editingInvoiceTx]);

  // Patient Info & Clinical fields
  const [patientAge, setPatientAge] = useState<string>('');
  const [patientSex, setPatientSex] = useState<string>('Male');
  const [selectedSeal, setSelectedSeal] = useState<InvoiceSealType>('iqbal_pharmacy');
  const [activeInvoiceSeal, setActiveInvoiceSeal] = useState<InvoiceSealType>('iqbal_pharmacy');
  const [dentalFindings, setDentalFindings] = useState<Record<string, string>>({
    Pereocoronaties: '',
    Pulpitis: '',
    Calculus: '',
    Gingivitis: '',
    Caries: '',
    Scaling: '',
    Filling: '',
    RCT: '',
    Cap: '',
    Bridge: '',
    EXT: '',
    Others: '',
    'Inv.': '',
  });

  const [pharmacyFindings, setPharmacyFindings] = useState<Record<string, string>>({
    'রক্তচাপ (BP)': '',
    'ডায়াবেটিস (RBS)': '',
    'তাপমাত্রা (Temp)': '',
    'ওজন (Weight)': '',
    'নাড়ির গতি (Pulse)': '',
    'প্রধান লক্ষণ (Symptoms)': '',
    'প্রাথমিক পরামর্শ (Advice)': '',
    'পরীক্ষা-নিরীক্ষা (Inv.)': '',
  });

  const [showClinicalPanel, setShowClinicalPanel] = useState<boolean>(true);
  const [saleStep, setSaleStep] = useState<1 | 2 | 3 | 4>(1);
  const [saleWorkflowMode, setSaleWorkflowMode] = useState<'step_by_step' | 'all_in_one'>('step_by_step');
  const [purchaseStep, setPurchaseStep] = useState<1 | 2 | 3>(1);

  const hasAnyClinicalData = useMemo(() => {
    if (selectedSeal === 'iqbal_pharmacy') {
      return Object.values(pharmacyFindings).some((v) => v && v.trim().length > 0);
    }
    return Object.values(dentalFindings).some((v) => v && v.trim().length > 0);
  }, [selectedSeal, pharmacyFindings, dentalFindings]);

  // Payment Now Modal states (for Full or Partial payment of any invoice with Due)
  const [showPaymentModal, setShowPaymentModal] = useState<boolean>(false);
  const [selectedPaymentInvoice, setSelectedPaymentInvoice] = useState<Transaction | null>(null);
  const [isFullPayment, setIsFullPayment] = useState<boolean>(true);
  const [paymentAmountInput, setPaymentAmountInput] = useState<string>('');
  const [paymentMethodChoice, setPaymentMethodChoice] = useState<Transaction['paymentMethod']>('cash');
  const [paymentNoteInput, setPaymentNoteInput] = useState<string>('');
  const [submittingPayment, setSubmittingPayment] = useState<boolean>(false);

  // Safety, Rx Image, Loyalty & Sales Return Modal states
  const [isPregnantOrLactating, setIsPregnantOrLactating] = useState<boolean>(false);
  const [prescriptionImageDataUrl, setPrescriptionImageDataUrl] = useState<string>('');
  const [previewRxPhotoUrl, setPreviewRxPhotoUrl] = useState<string | null>(null);
  const [loyaltyPointsToRedeem, setLoyaltyPointsToRedeem] = useState<number>(0);
  const [paymentRefTxId, setPaymentRefTxId] = useState<string>('');
  const [patientWeightKg, setPatientWeightKg] = useState<number | undefined>(undefined);
  const [invoicePrintFormat, setInvoicePrintFormat] = useState<'a4' | 'thermal_58' | 'thermal_80'>('a4');

  const [returnTargetTx, setReturnTargetTx] = useState<Transaction | null>(null);
  const [returnQtyMap, setReturnQtyMap] = useState<Record<number, number>>({});
  const [returnReason, setReturnReason] = useState<string>('কাস্টমার ফেরত (পণ্য অক্ষত)');
  const [returnMethod, setReturnMethod] = useState<Transaction['paymentMethod']>('cash');
  const [submittingReturn, setSubmittingReturn] = useState<boolean>(false);

  // Daily Cashbook & Period Filter states
  const [dateFilter, setDateFilter] = useState<string>(getTodayDateStr());
  const [showAllDates, setShowAllDates] = useState<boolean>(true);
  const [dateRangePreset, setDateRangePreset] = useState<
    'all' | 'today' | 'yesterday' | 'this_week' | 'this_month' | 'custom'
  >('all');
  const [startDateFilter, setStartDateFilter] = useState<string>(getTodayDateStr());
  const [endDateFilter, setEndDateFilter] = useState<string>(getTodayDateStr());
  const [txTypeFilter, setTxTypeFilter] = useState<
    'ALL' | 'sale' | 'purchase' | 'purchase_folders' | 'sales_return' | 'purchase_return' | 'due_collection' | 'due_payment'
  >('ALL');
  const [selectedPurchaseFolderKey, setSelectedPurchaseFolderKey] = useState<string | null>(null);
  const [purchaseFolderSearch, setPurchaseFolderSearch] = useState<string>('');
  const [folderStartDate, setFolderStartDate] = useState<string>('');
  const [folderEndDate, setFolderEndDate] = useState<string>('');
  const [staffRoleFilter, setStaffRoleFilter] = useState<'ALL' | 'owner' | 'staff'>('ALL');
  const [dateSortOrder, setDateSortOrder] = useState<'desc' | 'asc'>('desc');
  const [visibleTxCount, setVisibleTxCount] = useState<number>(40);
  const [previewInvoice, setPreviewInvoice] = useState<Transaction | null>(null);
  const [invoicePrintWithPrice, setInvoicePrintWithPrice] = useState<boolean>(true);
  const a4ViewportRef = useRef<HTMLDivElement | null>(null);
  const a4SheetRef = useRef<HTMLDivElement | null>(null);
  const a4InnerRef = useRef<HTMLDivElement | null>(null);
  const [screenPreviewScale, setScreenPreviewScale] = useState<number>(1);
  const [a4Fit, setA4Fit] = useState<{ scale: number; widthPx: number; heightPx: number }>({
    scale: 1,
    widthPx: 793.7,
    heightPx: 1120.6,
  });

  useEffect(() => {
    if (preselectedCustomerId) {
      setSelectedCustomerId(preselectedCustomerId);
      setEntryTab('sale_pos');
      onClearPreselectedCustomer?.();
    }
  }, [preselectedCustomerId, onClearPreselectedCustomer]);

  const prevAutoTierCustomerRef = useRef<string>('walk-in');
  useEffect(() => {
    if (!onChangePricingTier) return;
    if (prevAutoTierCustomerRef.current === selectedCustomerId) return;
    prevAutoTierCustomerRef.current = selectedCustomerId;
    if (selectedCustomerId === 'walk-in') {
      if (!editingInvoiceTx) onChangePricingTier('retail');
      return;
    }
    const cust = customers.find((c) => c.id === selectedCustomerId);
    if (cust?.pricingTier) {
      onChangePricingTier(cust.pricingTier);
    }
  }, [selectedCustomerId, customers, editingInvoiceTx, onChangePricingTier]);

  useEffect(() => {
    if (externalPreviewInvoice) {
      setInvoicePrintWithPrice(true);
      setPreviewInvoice(externalPreviewInvoice);
      onClearExternalPreviewInvoice?.();
    }
  }, [externalPreviewInvoice, onClearExternalPreviewInvoice]);

  useEffect(() => {
    if (previewInvoice) {
      setInvoicePrintFormat('a4');
    }
    if (previewInvoice?.selectedSeal) {
      setActiveInvoiceSeal(previewInvoice.selectedSeal);
    }
  }, [previewInvoice]);

  const openReconciledInvoiceTarget = (ref: { txId?: string; invoiceNo?: string }) => {
    const normNo = (ref.invoiceNo || '').trim().toLowerCase();
    const target =
      (ref.txId && transactions.find((t) => t.id === ref.txId)) ||
      (normNo &&
        transactions.find((t) => (t.invoiceNo || '').trim().toLowerCase() === normNo)) ||
      null;
    if (target) {
      setInvoicePrintWithPrice(true);
      setPreviewInvoice(target);
    }
  };

  useLayoutEffect(() => {
    if (!previewInvoice || invoicePrintFormat !== 'a4') return;

    // 210mm x 296.5mm at standard 96 CSS px/inch
    const A4_W_PX = 793.7;
    const A4_H_PX = 1120.6;

    const recomputeLayout = () => {
      const vp = a4ViewportRef.current;
      if (vp) {
        const availW = vp.clientWidth;
        const nextScreenScale = availW > 0 && availW < A4_W_PX ? Math.max(0.25, availW / A4_W_PX) : 1;
        setScreenPreviewScale((prev) => (Math.abs(prev - nextScreenScale) > 0.005 ? nextScreenScale : prev));
      }

      const inner = a4InnerRef.current;
      if (!inner) return;

      // Step 1: Measure natural unscaled height at exact 210mm width
      inner.style.transform = 'none';
      inner.style.transformOrigin = 'top left';
      inner.style.width = `${A4_W_PX}px`;
      inner.style.minHeight = `${A4_H_PX}px`;
      inner.style.height = 'auto';

      const naturalH = inner.scrollHeight;
      let nextScale = 1;
      let nextW = A4_W_PX;
      let nextH = A4_H_PX;

      if (naturalH > A4_H_PX + 1) {
        const s1 = Math.max(0.2, (A4_H_PX - 2) / naturalH);
        inner.style.width = `${(A4_W_PX / s1).toFixed(2)}px`;
        inner.style.minHeight = '0px';
        inner.style.height = 'auto';
        const widenedH1 = inner.scrollHeight;
        let s2 = Math.min(1, Math.max(0.2, (A4_H_PX - 2) / widenedH1));

        if (Math.abs(s2 - s1) > 0.008) {
          inner.style.width = `${(A4_W_PX / s2).toFixed(2)}px`;
          const widenedH2 = inner.scrollHeight;
          s2 = Math.min(1, Math.max(0.2, (A4_H_PX - 2) / widenedH2));
        }

        nextScale = s2;
        nextW = Number((A4_W_PX / s2).toFixed(2));
        nextH = Number((A4_H_PX / s2).toFixed(2));
      }

      inner.style.width = `${nextW}px`;
      inner.style.minHeight = `${nextH}px`;
      inner.style.height = `${nextH}px`;
      inner.style.transform = nextScale < 0.999 ? `scale(${nextScale})` : 'none';
      inner.style.transformOrigin = 'top left';

      setA4Fit((prev) =>
        Math.abs(prev.scale - nextScale) > 0.002 ||
        Math.abs(prev.widthPx - nextW) > 0.5 ||
        Math.abs(prev.heightPx - nextH) > 0.5
          ? { scale: nextScale, widthPx: nextW, heightPx: nextH }
          : prev
      );
    };

    recomputeLayout();
    const rafId = requestAnimationFrame(recomputeLayout);
    const timerId = window.setTimeout(recomputeLayout, 140);
    window.addEventListener('resize', recomputeLayout);
    window.addEventListener('beforeprint', recomputeLayout);

    return () => {
      cancelAnimationFrame(rafId);
      window.clearTimeout(timerId);
      window.removeEventListener('resize', recomputeLayout);
      window.removeEventListener('beforeprint', recomputeLayout);
    };
  }, [
    previewInvoice,
    invoicePrintFormat,
    invoicePrintWithPrice,
    activeInvoiceSeal,
    shopProfile.customInvoiceSettings,
  ]);

  // Edit Due Payment Modal states (only used for due_payment entries; sale & purchase invoices use the full New-Invoice Builder)
  const [editingTx, setEditingTx] = useState<Transaction | null>(null);
  const [editDateStr, setEditDateStr] = useState('');
  const [editPartyName, setEditPartyName] = useState('');
  const [editPartyPhone, setEditPartyPhone] = useState('');
  const [editItemsSummary, setEditItemsSummary] = useState('');
  const [editSubTotal, setEditSubTotal] = useState('0');
  const [editDiscount, setEditDiscount] = useState('0');
  const [editPaidAmount, setEditPaidAmount] = useState('0');
  const [editPaymentMethod, setEditPaymentMethod] = useState<Transaction['paymentMethod']>('cash');
  const [savingEditTx, setSavingEditTx] = useState(false);

  const isEditingSale = editingInvoiceTx?.txType === 'sale';
  const isEditingPurchase = editingInvoiceTx?.txType === 'purchase';

  // When an invoice is selected for editing, load all its fields into the full New-Invoice Builder and scroll to it
  useEffect(() => {
    if (!editingInvoiceTx) return;

    if (editingInvoiceTx.txType === 'sale') {
      setEntryTab('sale_pos');
      setSaleInvoiceNo(editingInvoiceTx.invoiceNo);
      setSaleDateStr(editingInvoiceTx.dateStr);

      const matchedCust = customers.find(
        (c) =>
          c.id === editingInvoiceTx.partyId ||
          c.name.trim().toLowerCase() === editingInvoiceTx.partyName.trim().toLowerCase()
      );
      if (matchedCust && editingInvoiceTx.partyId !== 'walk-in') {
        setSelectedCustomerId(matchedCust.id);
      } else {
        setSelectedCustomerId('walk-in');
        setWalkInName(editingInvoiceTx.partyName);
        setWalkInPhone(editingInvoiceTx.partyPhone);
      }
      setDiscountStr(String(editingInvoiceTx.discount));
      setPaidAmountStr(String(editingInvoiceTx.paidAmount));
      setPaymentMethod(editingInvoiceTx.paymentMethod);
      if (editingInvoiceTx.patientAge) setPatientAge(editingInvoiceTx.patientAge);
      if (editingInvoiceTx.patientSex) setPatientSex(editingInvoiceTx.patientSex);
      if (editingInvoiceTx.selectedSeal) {
        setSelectedSeal(editingInvoiceTx.selectedSeal);
        setActiveInvoiceSeal(editingInvoiceTx.selectedSeal);
      }
      if (editingInvoiceTx.dentalClinical) {
        setDentalFindings((prev) => ({ ...prev, ...editingInvoiceTx.dentalClinical }));
      }
      setPrescriptionImageDataUrl(editingInvoiceTx.prescriptionImageDataUrl || '');
    } else if (editingInvoiceTx.txType === 'purchase') {
      setEntryTab('purchase_entry');
      setPurInvoiceNo(editingInvoiceTx.invoiceNo);
      setPurDateStr(editingInvoiceTx.dateStr);
      const cleanComp =
        editingInvoiceTx.partyName.replace(/\s*\(ডিপো চালান\)\s*$/, '').trim() ||
        BD_PHARMA_COMPANIES[0];
      setSupplierCompany(cleanComp);
      setSupplierPhone(editingInvoiceTx.partyPhone);
      setPurDiscountStr(String(editingInvoiceTx.discount ?? 0));
      setPurVatStr(editingInvoiceTx.vat !== undefined ? String(editingInvoiceTx.vat) : '');
      setPurPaidStr(String(editingInvoiceTx.paidAmount ?? 0));
      setPurPaymentMethod(editingInvoiceTx.paymentMethod);
    }

    const timer = setTimeout(() => {
      invoiceBuilderRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 60);
    return () => clearTimeout(timer);
  }, [editingInvoiceTx?.id]);

  // Map of original quantities in the invoice currently being edited, so live stock preview is 100% accurate
  const editedOldQtyMap = useMemo(() => {
    const map = new Map<string, number>();
    if (!editingInvoiceTx) return map;
    const parsed = parseTransactionItemsDetailed(editingInvoiceTx.itemsSummary, catalog);
    for (const p of parsed) {
      if (p.matchedMedicine?.id) {
        map.set(p.matchedMedicine.id, (map.get(p.matchedMedicine.id) || 0) + p.qty);
      }
      const keyByName = p.brandAndStrength.trim().toLowerCase();
      map.set(keyByName, (map.get(keyByName) || 0) + p.qty);
    }
    return map;
  }, [editingInvoiceTx, catalog]);

  const getOldEditedQtyForMed = (med: {
    id?: string;
    medicineId?: string;
    brandName: string;
    strength: string;
  }): number => {
    if (!editingInvoiceTx) return 0;
    const idKey = med.medicineId || med.id;
    if (idKey && editedOldQtyMap.has(idKey)) {
      return editedOldQtyMap.get(idKey) || 0;
    }
    const nameKey = `${med.brandName} ${med.strength}`.trim().toLowerCase();
    return editedOldQtyMap.get(nameKey) || 0;
  };

  // Precompute O(1) stock lookup map so quick-search cards never re-scan entire inventory per card
  const inventoryStockMap = useMemo(() => {
    const map = new Map<string, number>();
    for (let i = 0; i < inventory.length; i++) {
      const inv = inventory[i];
      if (inv.medicineId) {
        map.set(`id::${inv.medicineId}`, (map.get(`id::${inv.medicineId}`) || 0) + inv.stockQty);
      }
      const bKey = `${(inv.brandName || '').trim().toLowerCase()}__${(inv.strength || '').trim().toLowerCase()}__${getShortDosageForm(inv.dosageForm).toLowerCase()}`;
      map.set(`bs::${bKey}`, (map.get(`bs::${bKey}`) || 0) + inv.stockQty);
    }
    return map;
  }, [inventory]);

  const getStockForMed = (med: {
    id?: string;
    medicineId?: string;
    brandName: string;
    strength: string;
    dosageForm: string;
  }) => {
    const idVal = med.id || med.medicineId;
    if (idVal) {
      const hit = inventoryStockMap.get(`id::${idVal}`);
      if (hit !== undefined) return hit;
    }
    const bKey = `bs::${(med.brandName || '').trim().toLowerCase()}__${(med.strength || '').trim().toLowerCase()}__${getShortDosageForm(med.dosageForm).toLowerCase()}`;
    const byKey = inventoryStockMap.get(bKey);
    if (byKey !== undefined) return byKey;
    return getInventoryStockForMedicine(inventory, {
      ...med,
      id: idVal || '',
    });
  };

  const [medexLiveSaleResults, setMedexLiveSaleResults] = useState<MedicineCatalogItem[]>([]);
  const [medexSaleSearching, setMedexSaleSearching] = useState(false);

  useEffect(() => {
    const q = medSearch.trim();
    if (!onSearchMedexLive || q.length < 2) {
      setMedexLiveSaleResults([]);
      setMedexSaleSearching(false);
      return;
    }
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setMedexSaleSearching(true);
      try {
        const items = await onSearchMedexLive(q, { limit: 20, signal: controller.signal });
        if (!controller.signal.aborted) {
          setMedexLiveSaleResults(items);
        }
      } catch {
        // fallback cleanly to local catalog
      } finally {
        if (!controller.signal.aborted) {
          setMedexSaleSearching(false);
        }
      }
    }, 400);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [medSearch]);

  const expandedInvoiceCatalog = useMemo(() => {
    return expandCatalogWithVariantsForSearch(catalog);
  }, [catalog]);

  const quickSearchSaleMedicines = useMemo(() => {
    const q = deferredMedSearch.trim();
    if (!q) return expandedInvoiceCatalog.slice(0, 16);
    const localMatches = searchCatalogVariantsForInvoice(expandedInvoiceCatalog, q, 24);
    if (medexLiveSaleResults.length === 0) return localMatches;

    const merged: MedicineCatalogItem[] = [];
    const seen = new Set<string>();
    for (const mx of medexLiveSaleResults) {
      const key = `${mx.brandName.trim().toLowerCase()}__${(mx.strength || '').trim().toLowerCase()}__${getShortDosageForm(mx.dosageForm).toLowerCase()}`;
      if (!seen.has(key)) {
        seen.add(key);
      const dbMatch =
        localMatches.find(
          (l) =>
            (mx.medexBrandId && l.medexBrandId === mx.medexBrandId) ||
            `${l.brandName.trim().toLowerCase()}__${(l.strength || '').trim().toLowerCase()}__${getShortDosageForm(l.dosageForm).toLowerCase()}` === key
        ) ||
        expandedInvoiceCatalog.find(
          (l) =>
            (mx.medexBrandId && l.medexBrandId === mx.medexBrandId) ||
            `${l.brandName.trim().toLowerCase()}__${(l.strength || '').trim().toLowerCase()}__${getShortDosageForm(l.dosageForm).toLowerCase()}` === key
        );
      merged.push(mergeMedexItemWithCatalogMatch(mx, dbMatch));
      }
    }
    for (const loc of localMatches) {
      const key = `${loc.brandName.trim().toLowerCase()}__${(loc.strength || '').trim().toLowerCase()}__${getShortDosageForm(loc.dosageForm).toLowerCase()}`;
      if (!seen.has(key)) {
        seen.add(key);
        merged.push(loc);
      }
    }
    return merged.slice(0, 28);
  }, [expandedInvoiceCatalog, deferredMedSearch, medexLiveSaleResults]);

  const [medexLivePurchaseResults, setMedexLivePurchaseResults] = useState<MedicineCatalogItem[]>([]);
  useEffect(() => {
    const q = purMedSearch.trim();
    if (!onSearchMedexLive || q.length < 2) {
      setMedexLivePurchaseResults([]);
      return;
    }
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const items = await onSearchMedexLive(q, { limit: 20, signal: controller.signal });
        if (!controller.signal.aborted) {
          setMedexLivePurchaseResults(items);
        }
      } catch {
        // fallback cleanly
      }
    }, 400);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [purMedSearch]);

  const quickSearchPurchaseMedicines = useMemo(() => {
    const q = deferredPurMedSearch.trim();
    if (!q) return expandedInvoiceCatalog.slice(0, 16);
    const localMatches = searchCatalogVariantsForInvoice(expandedInvoiceCatalog, q, 24);
    if (medexLivePurchaseResults.length === 0) return localMatches;

    const merged: MedicineCatalogItem[] = [];
    const seen = new Set<string>();
    for (const mx of medexLivePurchaseResults) {
      const key = `${mx.brandName.trim().toLowerCase()}__${(mx.strength || '').trim().toLowerCase()}__${getShortDosageForm(mx.dosageForm).toLowerCase()}`;
      if (!seen.has(key)) {
        seen.add(key);
        const dbMatch =
          localMatches.find(
            (l) =>
              (mx.medexBrandId && l.medexBrandId === mx.medexBrandId) ||
              `${l.brandName.trim().toLowerCase()}__${(l.strength || '').trim().toLowerCase()}__${getShortDosageForm(l.dosageForm).toLowerCase()}` === key
          ) ||
          expandedInvoiceCatalog.find(
            (l) =>
              (mx.medexBrandId && l.medexBrandId === mx.medexBrandId) ||
              `${l.brandName.trim().toLowerCase()}__${(l.strength || '').trim().toLowerCase()}__${getShortDosageForm(l.dosageForm).toLowerCase()}` === key
          );
        merged.push(mergeMedexItemWithCatalogMatch(mx, dbMatch));
      }
    }
    for (const loc of localMatches) {
      const key = `${loc.brandName.trim().toLowerCase()}__${(loc.strength || '').trim().toLowerCase()}__${getShortDosageForm(loc.dosageForm).toLowerCase()}`;
      if (!seen.has(key)) {
        seen.add(key);
        merged.push(loc);
      }
    }
    return merged.slice(0, 28);
  }, [expandedInvoiceCatalog, deferredPurMedSearch, medexLivePurchaseResults]);

  const filteredPurchaseCompanies = useMemo(() => {
    const q = deferredPurCompanySearch.trim().toLowerCase();
    const baseList =
      supplierCompany && !BD_PHARMA_COMPANIES.includes(supplierCompany)
        ? [supplierCompany, ...BD_PHARMA_COMPANIES]
        : BD_PHARMA_COMPANIES;
    if (!q) return baseList;
    const matches = baseList.filter((c) => c.toLowerCase().includes(q));
    return matches.length > 0 ? matches : baseList;
  }, [deferredPurCompanySearch, supplierCompany]);

  // Strict company-filtered catalog for purchase entries
  const companyFilteredCatalog = useMemo(() => {
    if (!supplierCompany || supplierCompany === 'সকল কোম্পানি' || supplierCompany === 'All Companies') {
      return catalog;
    }
    return catalog.filter((m) => matchesCompanyName(m.companyName, supplierCompany));
  }, [catalog, supplierCompany]);

  // Sale calculations
  const cartSubTotal = useMemo(() => {
    return posCart.reduce((acc, item) => acc + item.unitPrice * item.qty, 0);
  }, [posCart]);

  const totalSaleUnits = useMemo(() => {
    return posCart.reduce((acc, item) => acc + item.qty, 0);
  }, [posCart]);

  const getMedPurchasePrice = (
    med: Pick<MedicineCatalogItem, 'unitPrice' | 'purchasePrice'> | CartItem
  ): number => {
    if (typeof med.purchasePrice === 'number' && med.purchasePrice > 0) {
      return med.purchasePrice;
    }
    return Number((med.unitPrice * 0.88).toFixed(2));
  };

  const hasModifiedCartPrice = useMemo(() => {
    return posCart.some(
      (item) =>
        (item.originalUnitPrice !== undefined &&
          Math.abs(item.unitPrice - item.originalUnitPrice) > 0.001) ||
        (item.originalPurchasePrice !== undefined &&
          item.purchasePrice !== undefined &&
          Math.abs(item.purchasePrice - item.originalPurchasePrice) > 0.001)
    );
  }, [posCart]);

  const discountVal = Math.max(0, parseFloat(discountStr) || 0);
  const selectedSaleCustomer = useMemo(
    () => customers.find((c) => c.id === selectedCustomerId),
    [customers, selectedCustomerId]
  );
  const loyaltyDiscountAmount = useMemo(() => {
    if (!selectedSaleCustomer || selectedSaleCustomer.id === 'walk-in') return 0;
    const availPts = Math.max(0, Math.floor(selectedSaleCustomer.loyaltyPoints || 0));
    const maxRedeem = Math.max(0, Math.floor(cartSubTotal - discountVal));
    return Math.min(Math.max(0, Math.floor(loyaltyPointsToRedeem || 0)), availPts, maxRedeem);
  }, [selectedSaleCustomer, loyaltyPointsToRedeem, cartSubTotal, discountVal]);

  const grandTotal = roundFinalBillAmount(Math.max(0, cartSubTotal - discountVal - loyaltyDiscountAmount));

  const effectivePaidAmount =
    paidAmountStr.trim() === ''
      ? grandTotal
      : Math.max(0, Math.min(grandTotal, parseFloat(paidAmountStr) || 0));

  const dueAmount = Math.max(0, Number((grandTotal - effectivePaidAmount).toFixed(2)));

  // Purchase Invoice calculations (Unified with PurchaseStepWizard & handleCompletePurchaseInvoice)
  const purDiscountVal = Math.max(0, parseFloat(purDiscountStr) || 0);
  const purComputedTotals = useMemo(() => {
    return computePurchaseCartTotals(purchaseCart, {
      discount: purDiscountVal,
      vatOverrideStr: purVatStr,
      paidAmountStr: purPaidStr,
    });
  }, [purchaseCart, purDiscountVal, purVatStr, purPaidStr]);

  const purchaseSubTotal = purComputedTotals.subTotalTp;
  const totalPurchaseUnits = purComputedTotals.totalPcs;
  const totalBonusUnits = purComputedTotals.totalBonusPcs;
  const purchaseItemsVatTotal = purComputedTotals.itemsVatTotal;
  const purVatVal = purComputedTotals.totalVat;
  const purGrandTotal = purComputedTotals.grandTotal;
  const effectivePurPaidAmount = purComputedTotals.paidAmount;
  const purDueAmount = purComputedTotals.dueAmount;

  const formatOperatorDisplay = (staff: StaffMember) => {
    return staff.roleTitle === 'owner' ? 'Owner' : staff.name;
  };

  const resetSaleFormToFresh = () => {
    setSaleInvoiceNo(makeFreshSaleInvoiceNo());
    setSaleDateStr(getTodayDateStr());
    setSelectedCustomerId('walk-in');
    setWalkInName('সাধারণ ক্রেতা (Walk-in)');
    setWalkInPhone('N/A');
    setPatientAge('');
    setPatientSex('Male');
    setSelectedSeal('iqbal_pharmacy');
    setDentalFindings({
      Pereocoronaties: '',
      Pulpitis: '',
      Calculus: '',
      Gingivitis: '',
      Caries: '',
      Scaling: '',
      Filling: '',
      RCT: '',
      Cap: '',
      Bridge: '',
      EXT: '',
      Others: '',
      'Inv.': '',
    });
    setPharmacyFindings({
      'রক্তচাপ (BP)': '',
      'ডায়াবেটিস (RBS)': '',
      'তাপমাত্রা (Temp)': '',
      'ওজন (Weight)': '',
      'নাড়ির গতি (Pulse)': '',
      'প্রধান লক্ষণ (Symptoms)': '',
      'প্রাথমিক পরামর্শ (Advice)': '',
      'পরীক্ষা-নিরীক্ষা (Inv.)': '',
    });
    setDiscountStr('0');
    setPaidAmountStr('');
    setPaymentMethod('cash');
    setIsPregnantOrLactating(false);
    setPrescriptionImageDataUrl('');
    setLoyaltyPointsToRedeem(0);
    setPaymentRefTxId('');
    setPatientWeightKg(undefined);
    setSaleStep(1);
  };

  const handlePreviewCurrentSaleInvoice = (withPrice: boolean = true) => {
    setInvoicePrintWithPrice(withPrice);
    const cust = customers.find((c) => c.id === selectedCustomerId);
    const partyName =
      selectedCustomerId === 'walk-in'
        ? walkInName.trim() || 'সাধারণ ক্রেতা (Walk-in)'
        : cust?.name || 'কাস্টমার';
    const partyPhone = selectedCustomerId === 'walk-in' ? walkInPhone : cust?.phone || '';
    const itemsSummary = orderCartItemsWithDueLast(posCart)
      .map((i, idx) => formatCartItemInvoiceLine(i, idx))
      .join('\n');
    const mockTx: Transaction = {
      id: 'preview-' + Date.now(),
      ownerId: activeStaff.ownerId || '',
      invoiceNo: saleInvoiceNo,
      dateStr: saleDateStr,
      txType: 'sale',
      category: 'Medicine Sale',
      amount: grandTotal,
      subTotal: cartSubTotal,
      discount: discountVal + loyaltyDiscountAmount,
      grandTotal: grandTotal,
      paidAmount: effectivePaidAmount,
      dueAmount: dueAmount,
      paymentMethod: paymentMethod,
      partyId: selectedCustomerId,
      partyName,
      partyPhone,
      itemsSummary,
      totalCount: posCart.length,
      counterName: activeStaff.counterName || 'Counter-1',
      staffId: activeStaff.id,
      staffName: activeStaff.name,
      staffRole: activeStaff.roleTitle === 'owner' ? 'owner' : 'staff',
      timestamp: Date.now(),
      patientAge,
      patientSex,
      selectedSeal,
      dentalClinical: selectedSeal === 'iqbal_pharmacy' ? pharmacyFindings : dentalFindings,
      prescriptionImageDataUrl: prescriptionImageDataUrl || undefined,
      loyaltyPointsRedeemed: loyaltyDiscountAmount || undefined,
    };
    setPreviewInvoice(mockTx);
  };

  const handlePreviewCurrentPurchaseInvoice = () => {
    if (purchaseCart.length === 0) return;
    const itemsSummary = orderCartItemsWithDueLast(
      purchaseCart.filter((i) => i.brandName && i.brandName.trim().length > 0)
    )
      .map((item, idx) => formatPurchaseItemInvoiceLine(item, idx))
      .join('\n');
    const mockTx: Transaction = {
      id: 'preview-' + Date.now(),
      ownerId: activeStaff.ownerId || '',
      invoiceNo: purInvoiceNo,
      dateStr: purDateStr,
      txType: 'purchase',
      category: 'Medicine Purchase',
      amount: purGrandTotal,
      subTotal: purchaseSubTotal,
      discount: purDiscountVal,
      vat: purVatVal,
      grandTotal: purGrandTotal,
      paidAmount: effectivePurPaidAmount,
      dueAmount: purDueAmount,
      paymentMethod: purPaymentMethod,
      partyId: 'supplier',
      partyName: supplierCompany,
      partyPhone: supplierPhone,
      itemsSummary,
      totalCount: purchaseCart.length,
      counterName: activeStaff.counterName || 'Counter-1',
      staffId: activeStaff.id,
      staffName: activeStaff.name,
      staffRole: activeStaff.roleTitle === 'owner' ? 'owner' : 'staff',
      timestamp: Date.now(),
      selectedSeal: 'iqbal_pharmacy',
    };
    setPreviewInvoice(mockTx);
  };

  const resetPurchaseFormToFresh = () => {
    setPurInvoiceNo(makeFreshPurchaseInvoiceNo());
    setPurDateStr(getTodayDateStr());
    setPurDiscountStr('0');
    setPurVatStr('');
    setPurPaidStr('');
    setPurPaymentMethod('cash');
    setPurchaseStep(1);
  };

  const submitSaleWithMode = async (asBrandNewInvoice = false) => {
    if (posCart.length === 0) return;
    setSubmittingSale(true);
    try {
      let cName = walkInName.trim() || 'সাধারণ ক্রেতা (Walk-in)';
      let cPhone = walkInPhone.trim() || 'N/A';
      if (selectedCustomerId !== 'walk-in') {
        const cust = customers.find((c) => c.id === selectedCustomerId);
        if (cust) {
          cName = cust.name;
          cPhone = cust.phone;
        }
      }
      const targetInvoiceNo =
        asBrandNewInvoice && isEditingSale && saleInvoiceNo === editingInvoiceTx?.invoiceNo
          ? makeFreshSaleInvoiceNo()
          : saleInvoiceNo.trim() || makeFreshSaleInvoiceNo();

      const activeClinical =
        selectedSeal === 'iqbal_pharmacy' ? pharmacyFindings : dentalFindings;

      const createdTx = await onCompleteSale({
        customerId: selectedCustomerId,
        customerName: cName,
        customerPhone: cPhone,
        patientAge: patientAge.trim() || undefined,
        patientSex: patientSex || 'Male',
        patientWeightKg,
        dentalClinical: activeClinical,
        selectedSeal: selectedSeal,
        discount: discountVal,
        paidAmount: effectivePaidAmount,
        paymentMethod: dueAmount > 0 && effectivePaidAmount === 0 ? 'due' : paymentMethod,
        paymentRefTxId: paymentRefTxId.trim() || undefined,
        paymentVerified: Boolean(paymentRefTxId.trim()),
        pricingTier,
        syncModifiedPricesToCatalog: syncModifiedPrices,
        invoiceNo: targetInvoiceNo,
        dateStr: saleDateStr.trim() || getTodayDateStr(),
        editingTxId: !asBrandNewInvoice && isEditingSale ? editingInvoiceTx?.id : undefined,
        prescriptionImageDataUrl: prescriptionImageDataUrl || undefined,
        loyaltyPointsRedeemed: loyaltyDiscountAmount,
        loyaltyDiscountAmount,
      });

      // Store current patient info and clinical options before resetting the form
      const finalAge = patientAge.trim();
      const finalSex = patientSex;
      const finalClinical = { ...activeClinical };
      const finalSeal = selectedSeal;

      resetSaleFormToFresh();
      if (createdTx) {
        setPreviewInvoice({
          ...createdTx,
          patientAge: finalAge || createdTx.patientAge,
          patientSex: finalSex || createdTx.patientSex,
          dentalClinical: finalClinical || createdTx.dentalClinical,
          selectedSeal: finalSeal || createdTx.selectedSeal,
        });
        setActiveInvoiceSeal(finalSeal || 'iqbal_pharmacy');
      }
    } finally {
      setSubmittingSale(false);
    }
  };

  // Complete Sale Invoice (Stock decreases)
  const handleSaleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await submitSaleWithMode(false);
  };

  const submitPurchaseWithMode = async (asBrandNewInvoice: boolean) => {
    if (purchaseCart.length === 0) return;
    setSubmittingPurchase(true);
    try {
      const targetPurInvNo =
        asBrandNewInvoice && isEditingPurchase && purInvoiceNo === editingInvoiceTx?.invoiceNo
          ? makeFreshPurchaseInvoiceNo()
          : purInvoiceNo.trim() || makeFreshPurchaseInvoiceNo();

      const createdTx = await onCompletePurchaseInvoice({
        supplierCompany: supplierCompany.trim() || BD_PHARMA_COMPANIES[0],
        supplierPhone: supplierPhone.trim() || 'কোম্পানি ডিপো',
        invoiceNo: targetPurInvNo,
        discount: purDiscountVal,
        vat: purVatVal,
        paidAmount: effectivePurPaidAmount,
        paymentMethod:
          purDueAmount > 0 && effectivePurPaidAmount === 0 ? 'due' : purPaymentMethod,
        dateStr: purDateStr.trim() || getTodayDateStr(),
        editingTxId: !asBrandNewInvoice && isEditingPurchase ? editingInvoiceTx?.id : undefined,
        syncModifiedPricesToCatalog: syncPurPricesToCatalog,
      });
      resetPurchaseFormToFresh();
      if (createdTx) {
        setPreviewInvoice(createdTx);
      }
    } finally {
      setSubmittingPurchase(false);
    }
  };

  // Complete Purchase Invoice (Stock increases)
  const handlePurchaseInvoiceSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await submitPurchaseWithMode(false);
  };

  const handleEditInvoiceAction = (tx: Transaction) => {
    setPreviewInvoice(null);
    if (tx.txType === 'sale' || tx.txType === 'purchase') {
      // Load directly into the full New-Invoice Creation Builder (নতুন ইনভয়েস তৈরী করার প্রক্রিয়া)
      onStartEditInvoice(tx);
      return;
    }
    setEditingTx(tx);
    setEditDateStr(tx.dateStr);
    setEditPartyName(tx.partyName);
    setEditPartyPhone(tx.partyPhone);
    setEditItemsSummary(formatTransactionItemsText(tx.itemsSummary));
    setEditSubTotal(String(tx.subTotal));
    setEditDiscount(String(tx.discount));
    setEditPaidAmount(String(tx.paidAmount));
    setEditPaymentMethod(tx.paymentMethod);
  };

  const handleSaveEditTx = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingTx) return;
    setSavingEditTx(true);
    try {
      const sub = Math.max(0, parseFloat(editSubTotal) || 0);
      const disc = Math.max(0, Math.min(sub, parseFloat(editDiscount) || 0));
      const grand = roundFinalBillAmount(Math.max(0, sub - disc));
      const paid = Math.max(0, Math.min(grand, parseFloat(editPaidAmount) || 0));
      const due = Math.max(0, Number((grand - paid).toFixed(2)));

      await onEditTransaction(editingTx.id, {
        dateStr: editDateStr.trim() || editingTx.dateStr,
        partyName: editPartyName.trim() || editingTx.partyName,
        partyPhone: editPartyPhone.trim() || editingTx.partyPhone,
        itemsSummary: editItemsSummary.trim() || editingTx.itemsSummary,
        subTotal: sub,
        discount: disc,
        grandTotal: grand,
        paidAmount: paid,
        dueAmount: due,
        paymentMethod: editPaymentMethod,
      });
      setEditingTx(null);
    } finally {
      setSavingEditTx(false);
    }
  };

  // Payment Now Modal Handlers
  const openPaymentModal = (tx: Transaction) => {
    setSelectedPaymentInvoice(tx);
    setIsFullPayment(true);
    setPaymentAmountInput(tx.dueAmount.toString());
    setPaymentMethodChoice('cash');
    setPaymentNoteInput('');
    setShowPaymentModal(true);
  };

  const handleConfirmPaymentNow = async () => {
    if (!selectedPaymentInvoice || !onPayInvoiceDue) return;
    const due = selectedPaymentInvoice.dueAmount;
    const enteredAmt = isFullPayment
      ? due
      : parseFloat(paymentAmountInput) || 0;
    if (enteredAmt <= 0) return;
    const finalAmt = Math.min(due, enteredAmt);
    setSubmittingPayment(true);
    try {
      const updatedTx = await onPayInvoiceDue({
        invoiceTx: selectedPaymentInvoice,
        paymentAmount: finalAmt,
        paymentMethod: paymentMethodChoice,
        note: paymentNoteInput.trim() || undefined,
      });
      if (updatedTx && previewInvoice && previewInvoice.id === selectedPaymentInvoice.id) {
        setPreviewInvoice(updatedTx);
      }
      setShowPaymentModal(false);
      setSelectedPaymentInvoice(null);
    } finally {
      setSubmittingPayment(false);
    }
  };

  useEffect(() => {
    setVisibleTxCount(40);
  }, [dateRangePreset, startDateFilter, endDateFilter, txTypeFilter, staffRoleFilter, dateSortOrder]);

  const dueTxKindMap = useMemo(() => {
    const map = new Map<string, ReturnType<typeof getDueTransactionKind>>();
    for (let i = 0; i < transactions.length; i++) {
      const tx = transactions[i];
      if (tx.txType !== 'sale' && tx.txType !== 'purchase') {
        map.set(tx.id, getDueTransactionKind(tx, transactions));
      }
    }
    return map;
  }, [transactions]);

  // Filtered Daily Transactions with Date Range presets, normalized date matching & chronological date sorting
  const filteredTransactions = useMemo(() => {
    const todayStr = getTodayDateStr();
    const yesterdayDate = new Date();
    yesterdayDate.setDate(yesterdayDate.getDate() - 1);
    const yesterdayStr = yesterdayDate.toISOString().split('T')[0];
    const weekStartDate = new Date();
    weekStartDate.setDate(weekStartDate.getDate() - 7);
    const weekStartStr = weekStartDate.toISOString().split('T')[0];
    const now = new Date();
    const monthStartStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01`;
    const normStartFilter = startDateFilter ? normalizeTxDateKey(startDateFilter) || startDateFilter : '';
    const normEndFilter = endDateFilter ? normalizeTxDateKey(endDateFilter) || endDateFilter : '';

    return transactions
      .filter((tx) => {
        const txDate = normalizeTxDateKey(tx.dateStr) || tx.dateStr || '';
        if (dateRangePreset === 'today') {
          if (txDate !== todayStr) return false;
        } else if (dateRangePreset === 'yesterday') {
          if (txDate !== yesterdayStr) return false;
        } else if (dateRangePreset === 'this_week') {
          if (txDate < weekStartStr || txDate > todayStr) return false;
        } else if (dateRangePreset === 'this_month') {
          if (txDate < monthStartStr || txDate > todayStr) return false;
        } else if (dateRangePreset === 'custom') {
          if (normStartFilter && txDate < normStartFilter) return false;
          if (normEndFilter && txDate > normEndFilter) return false;
        }

        if (txTypeFilter !== 'ALL') {
          if (txTypeFilter === 'due_collection' || txTypeFilter === 'due_payment') {
            if (dueTxKindMap.get(tx.id) !== txTypeFilter) return false;
          } else if (tx.txType !== txTypeFilter) {
            return false;
          }
        }
        if (staffRoleFilter !== 'ALL' && tx.staffRole !== staffRoleFilter) return false;
        return true;
      })
      .sort((a, b) => compareTransactionsByDate(a, b, dateSortOrder));
  }, [transactions, dueTxKindMap, dateRangePreset, startDateFilter, endDateFilter, txTypeFilter, staffRoleFilter, dateSortOrder]);

  // Daily Accounting Summary Metrics (including Total Profit = Grand Total Sales Revenue - Total Purchase Cost)
  const dailyMetrics = useMemo(() => {
    const todayStr = getTodayDateStr();
    const invByMedId = new Map<string, InventoryItem>();
    const invByKey = new Map<string, InventoryItem>();
    for (const inv of inventory) {
      if (inv.medicineId && !invByMedId.has(inv.medicineId)) {
        invByMedId.set(inv.medicineId, inv);
      }
      const k = `${(inv.brandName || '').trim().toLowerCase()}__${(inv.strength || '').trim().toLowerCase()}`;
      if (!invByKey.has(k)) invByKey.set(k, inv);
    }

    const computeSalePurchaseCost = (tx: Transaction): number => {
      if (typeof tx.totalPurchaseCost === 'number' && Number.isFinite(tx.totalPurchaseCost) && tx.totalPurchaseCost >= 0) {
        return tx.totalPurchaseCost;
      }
      const parsed = parseTransactionItemsDetailed(tx.itemsSummary || '', catalog);
      if (parsed.length === 0) {
        return Number((Math.max(0, (tx.grandTotal || 0) - (tx.reconciledDueAmount || 0)) * 0.88).toFixed(2));
      }
      let costSum = 0;
      for (const line of parsed) {
        if (
          line.formPrefix === 'due' ||
          isDueEntryItem({
            brandName: line.cleanName || line.brandAndStrength,
            formPrefix: line.formPrefix,
          })
        ) {
          continue;
        }
        const matched = line.matchedMedicine;
        const cleanLower = (matched?.brandName || line.cleanName || '').trim().toLowerCase();
        const strLower = (matched?.strength || '').trim().toLowerCase();
        const invHit =
          (matched?.id ? invByMedId.get(matched.id) : undefined) ||
          invByKey.get(`${cleanLower}__${strLower}`) ||
          inventory.find((i) => (i.brandName || '').trim().toLowerCase() === cleanLower);

        const unitCost =
          invHit && invHit.purchasePrice > 0
            ? invHit.purchasePrice
            : matched?.purchasePrice && matched.purchasePrice > 0
            ? matched.purchasePrice
            : Number(((line.unitPrice || 0) * 0.88).toFixed(2));
        costSum += unitCost * (line.qty || 1);
      }
      return Number(costSum.toFixed(2));
    };

    let totalSalesBill = 0;
    let totalSalesReconciledDue = 0;
    let totalSalesPurchaseCost = 0;
    let salesCashCollected = 0;
    let salesDueGiven = 0;
    let dueCollectedLater = 0;
    let purchaseDuePaidLater = 0;
    let purchaseCashPaid = 0;
    let totalPurchaseBill = 0;
    let ownerSales = 0;
    let staffSales = 0;

    for (const tx of filteredTransactions) {
      const dueKind = getDueTransactionKind(tx, transactions);
      if (tx.txType === 'sale') {
        totalSalesBill += tx.grandTotal || 0;
        totalSalesReconciledDue += tx.reconciledDueAmount || 0;
        totalSalesPurchaseCost += computeSalePurchaseCost(tx);
        salesCashCollected += tx.paidAmount || 0;
        salesDueGiven += tx.dueAmount || 0;
        if (tx.staffRole === 'owner') ownerSales += tx.grandTotal || 0;
        else staffSales += tx.grandTotal || 0;
      } else if (tx.txType === 'sales_return') {
        totalSalesBill -= Math.abs(tx.grandTotal || 0);
        totalSalesPurchaseCost -= computeSalePurchaseCost(tx);
        salesCashCollected -= Math.abs(tx.paidAmount || 0);
      } else if (dueKind === 'due_collection') {
        dueCollectedLater += tx.paidAmount || 0;
      } else if (dueKind === 'due_payment') {
        purchaseDuePaidLater += tx.paidAmount || 0;
      } else if (tx.txType === 'purchase') {
        totalPurchaseBill += tx.grandTotal || 0;
        purchaseCashPaid += tx.paidAmount || 0;
      } else if (tx.txType === 'purchase_return') {
        totalPurchaseBill -= Math.abs(tx.grandTotal || 0);
        purchaseCashPaid -= Math.abs(tx.paidAmount || 0);
      }
    }

    let todaySalesRevenue = 0;
    let todaySalesReconciledDue = 0;
    let todaySalesPurchaseCost = 0;
    for (const tx of transactions) {
      if ((normalizeTxDateKey(tx.dateStr) || tx.dateStr) === todayStr) {
        if (tx.txType === 'sale') {
          todaySalesRevenue += tx.grandTotal || 0;
          todaySalesReconciledDue += tx.reconciledDueAmount || 0;
          todaySalesPurchaseCost += computeSalePurchaseCost(tx);
        } else if (tx.txType === 'sales_return') {
          todaySalesRevenue -= Math.abs(tx.grandTotal || 0);
          todaySalesPurchaseCost -= computeSalePurchaseCost(tx);
        }
      }
    }

    const totalSalesProfit = Number(
      (totalSalesBill - totalSalesReconciledDue - totalSalesPurchaseCost).toFixed(2)
    );
    const todayProfit = Number(
      (todaySalesRevenue - todaySalesReconciledDue - todaySalesPurchaseCost).toFixed(2)
    );
    const totalCashIn = salesCashCollected + dueCollectedLater;
    const totalCashOutPurchase = purchaseCashPaid + purchaseDuePaidLater;
    const netCashDrawer = totalCashIn - totalCashOutPurchase;

    return {
      totalSalesBill,
      totalSalesPurchaseCost,
      totalSalesProfit,
      todaySalesRevenue,
      todaySalesPurchaseCost,
      todayProfit,
      salesCashCollected,
      salesDueGiven,
      dueCollectedLater,
      purchaseDuePaidLater,
      purchaseCashPaid,
      totalCashOutPurchase,
      totalPurchaseBill,
      totalCashIn,
      netCashDrawer,
      ownerSales,
      staffSales,
    };
  }, [filteredTransactions, transactions, inventory, catalog]);

  // Extract accurate Total Purchase (grandTotal), Total TP (subTotal), and Total VAT for any purchase invoice
  const getPurchaseFinancialParts = (tx: Transaction) => {
    const totalPurchase = Number(tx.grandTotal || 0);
    const discount = Number(tx.discount || 0);
    let totalVat = typeof tx.vat === 'number' && Number.isFinite(tx.vat) ? tx.vat : 0;
    let totalTp = typeof tx.subTotal === 'number' && Number.isFinite(tx.subTotal) ? tx.subTotal : 0;

    if (totalVat === 0 && tx.itemsSummary) {
      const parsed = parseTransactionItemsDetailed(tx.itemsSummary, catalog);
      const parsedVat = parsed.reduce(
        (acc, p) => acc + (p.vatAmount || 0) + (p.bonusVatAmount || 0),
        0
      );
      if (parsedVat > 0) {
        totalVat = Number(parsedVat.toFixed(2));
      }
    }

    if (totalTp === 0 && totalPurchase > 0) {
      totalTp = Math.max(0, Number((totalPurchase + discount - totalVat).toFixed(2)));
    }
    if (
      totalVat > 0 &&
      totalTp > 0 &&
      Math.abs(totalTp - totalPurchase - discount) < 0.05 &&
      Math.abs(totalTp + totalVat - discount - totalPurchase) > 0.05
    ) {
      totalTp = Math.max(0, Number((totalTp - totalVat).toFixed(2)));
    }

    return {
      totalPurchase: Number(totalPurchase.toFixed(2)),
      totalTp: Number(totalTp.toFixed(2)),
      totalVat: Number(totalVat.toFixed(2)),
      discount: Number(discount.toFixed(2)),
      paidAmount: Number((tx.paidAmount || 0).toFixed(2)),
      dueAmount: Number((tx.dueAmount || 0).toFixed(2)),
    };
  };

  // Company-wise Purchase Folders with From-Date to To-Date filtering and separate Total Purchase / Total TP / Total VAT
  const purchaseFoldersData = useMemo(() => {
    const normStart = folderStartDate ? normalizeTxDateKey(folderStartDate) || folderStartDate : '';
    const normEnd = folderEndDate ? normalizeTxDateKey(folderEndDate) || folderEndDate : '';

    const purchaseTxs = transactions
      .filter((tx) => {
        if (tx.txType !== 'purchase') return false;
        if (staffRoleFilter !== 'ALL' && tx.staffRole !== staffRoleFilter) return false;
        const txDate = normalizeTxDateKey(tx.dateStr) || tx.dateStr || '';
        if (normStart && txDate < normStart) return false;
        if (normEnd && txDate > normEnd) return false;
        return true;
      })
      .sort((a, b) => compareTransactionsByDate(a, b, dateSortOrder));

    const folderMap = new Map<
      string,
      {
        folderKey: string;
        displayName: string;
        phone: string;
        invoices: Transaction[];
        invoiceCount: number;
        totalPurchase: number;
        totalTp: number;
        totalVat: number;
        totalDiscount: number;
        totalPaid: number;
        totalDue: number;
        latestDateStr: string;
      }
    >();

    for (const tx of purchaseTxs) {
      const baseName =
        stripSupplierDepotSuffix(tx.partyName || 'অজানা কোম্পানি / সাপ্লায়ার').trim() ||
        'অজানা কোম্পানি / সাপ্লায়ার';
      const normKey = normalizeSupplierPartyName(baseName) || baseName.toLowerCase();
      const parts = getPurchaseFinancialParts(tx);
      const txDate = normalizeTxDateKey(tx.dateStr) || tx.dateStr || '';
      const existing = folderMap.get(normKey);

      if (existing) {
        existing.invoices.push(tx);
        existing.invoiceCount += 1;
        existing.totalPurchase = Number((existing.totalPurchase + parts.totalPurchase).toFixed(2));
        existing.totalTp = Number((existing.totalTp + parts.totalTp).toFixed(2));
        existing.totalVat = Number((existing.totalVat + parts.totalVat).toFixed(2));
        existing.totalDiscount = Number((existing.totalDiscount + parts.discount).toFixed(2));
        existing.totalPaid = Number((existing.totalPaid + parts.paidAmount).toFixed(2));
        existing.totalDue = Number((existing.totalDue + parts.dueAmount).toFixed(2));
        if (!existing.phone && tx.partyPhone) existing.phone = tx.partyPhone;
        if (txDate > existing.latestDateStr) existing.latestDateStr = txDate;
        if (baseName.length > existing.displayName.length) existing.displayName = baseName;
      } else {
        folderMap.set(normKey, {
          folderKey: normKey,
          displayName: baseName,
          phone: tx.partyPhone || '',
          invoices: [tx],
          invoiceCount: 1,
          totalPurchase: parts.totalPurchase,
          totalTp: parts.totalTp,
          totalVat: parts.totalVat,
          totalDiscount: parts.discount,
          totalPaid: parts.paidAmount,
          totalDue: parts.dueAmount,
          latestDateStr: txDate,
        });
      }
    }

    const q = purchaseFolderSearch.trim().toLowerCase();
    const allFolders = Array.from(folderMap.values()).sort(
      (a, b) => b.totalPurchase - a.totalPurchase
    );
    const visibleFolders = q
      ? allFolders.filter(
          (f) =>
            f.displayName.toLowerCase().includes(q) ||
            f.phone.toLowerCase().includes(q) ||
            f.invoices.some((inv) => inv.invoiceNo.toLowerCase().includes(q))
        )
      : allFolders;

    const totals = visibleFolders.reduce(
      (acc, f) => ({
        invoiceCount: acc.invoiceCount + f.invoiceCount,
        totalPurchase: Number((acc.totalPurchase + f.totalPurchase).toFixed(2)),
        totalTp: Number((acc.totalTp + f.totalTp).toFixed(2)),
        totalVat: Number((acc.totalVat + f.totalVat).toFixed(2)),
        totalPaid: Number((acc.totalPaid + f.totalPaid).toFixed(2)),
        totalDue: Number((acc.totalDue + f.totalDue).toFixed(2)),
      }),
      { invoiceCount: 0, totalPurchase: 0, totalTp: 0, totalVat: 0, totalPaid: 0, totalDue: 0 }
    );

    const activeFolder = selectedPurchaseFolderKey
      ? allFolders.find((f) => f.folderKey === selectedPurchaseFolderKey) || null
      : null;

    return {
      allFolders,
      visibleFolders,
      totals,
      activeFolder,
    };
  }, [
    transactions,
    folderStartDate,
    folderEndDate,
    staffRoleFilter,
    dateSortOrder,
    purchaseFolderSearch,
    selectedPurchaseFolderKey,
    catalog,
  ]);

  const parsedPreviewItems = useMemo(() => {
    if (!previewInvoice) return [];
    const parsed = parseTransactionItemsDetailed(previewInvoice.itemsSummary);
    return orderCartItemsWithDueLast(
      parsed.map((p) => ({
        ...p,
        brandName: p.cleanName || p.brandAndStrength,
      }))
    );
  }, [previewInvoice]);

  const [copiedPreviewInvoiceWhatsApp, setCopiedPreviewInvoiceWhatsApp] = useState(false);

  const previewInvoiceWhatsAppText = useMemo(() => {
    if (!previewInvoice) return '';
    return buildTransactionInvoiceWhatsAppText(previewInvoice, catalog, {
      shopName: shopProfile.shopName || 'ইকবাল ফার্মেসী',
    });
  }, [previewInvoice, catalog, shopProfile.shopName]);

  const previewInvoiceWhatsAppHref = useMemo(() => {
    if (!previewInvoice) return getWhatsAppShareHref(previewInvoiceWhatsAppText);
    const matchedSupplier =
      previewInvoice.txType === 'purchase'
        ? findMatchingSupplierPharmacy(
            supplierPharmacies,
            previewInvoice.partyName || previewInvoice.partyPhone
          )
        : undefined;
    const targetPhone =
      matchedSupplier?.whatsappNumber ||
      matchedSupplier?.phone ||
      previewInvoice.partyPhone;
    return getWhatsAppShareHref(previewInvoiceWhatsAppText, targetPhone);
  }, [previewInvoice, previewInvoiceWhatsAppText, supplierPharmacies]);

  const handleCopyPreviewInvoiceWhatsApp = async () => {
    if (!previewInvoiceWhatsAppText) return;
    try {
      await navigator.clipboard?.writeText(previewInvoiceWhatsAppText);
      setCopiedPreviewInvoiceWhatsApp(true);
      setTimeout(() => setCopiedPreviewInvoiceWhatsApp(false), 2000);
    } catch {
      // Clipboard fallback ignored silently
    }
  };

  const updatePurchaseRowUnitAndFormula = (
    item: PurchaseCartItem,
    packUnit: PurchasePackUnit,
    opts?: {
      formulaPreset?: string;
      customFormula?: string;
      packCount?: number;
      customMultiplier?: number;
      stripsPerBox?: number;
      pcsPerStrip?: number;
      packRate?: number;
      purchasePrice?: number;
    }
  ): Partial<PurchaseCartItem> => {
    const count = Math.max(1, opts?.packCount !== undefined ? opts.packCount : item.packCount || 1);
    let unitsPerPack = item.unitsPerPack || 10;
    let packDetailFormula = item.packDetailFormula || '';
    let stripsPerBox = opts?.stripsPerBox || item.stripsPerBox || 51;
    let pcsPerStrip = opts?.pcsPerStrip || item.pcsPerStrip || 10;

    if (packUnit === 'strip') {
      if (opts?.formulaPreset === '1*10' || (!opts?.formulaPreset && !opts?.customFormula && (!packDetailFormula || !packDetailFormula.startsWith('1*')))) {
        unitsPerPack = 10;
        packDetailFormula = '1*10';
      } else if (opts?.formulaPreset === '1*28') {
        unitsPerPack = 28;
        packDetailFormula = '1*28';
      } else if (opts?.formulaPreset === '1*20') {
        unitsPerPack = 20;
        packDetailFormula = '1*20';
      } else if (opts?.formulaPreset === '1*15') {
        unitsPerPack = 15;
        packDetailFormula = '1*15';
      } else if (opts?.customMultiplier) {
        unitsPerPack = opts.customMultiplier;
        packDetailFormula = `1*${opts.customMultiplier}`;
      } else if (opts?.customFormula) {
        const parts = opts.customFormula.split('*').map((p) => parseInt(p.trim(), 10)).filter((n) => !isNaN(n) && n > 0);
        if (parts.length >= 2) {
          unitsPerPack = parts.reduce((a, b) => a * b, 1);
          packDetailFormula = opts.customFormula.trim();
        } else if (parts.length === 1) {
          unitsPerPack = parts[0];
          packDetailFormula = `1*${parts[0]}`;
        }
      } else if (!packDetailFormula || !packDetailFormula.startsWith('1*')) {
        unitsPerPack = 10;
        packDetailFormula = '1*10';
      }
    } else if (packUnit === 'box') {
      if (opts?.formulaPreset === '1*10*51' || (!opts?.formulaPreset && !opts?.customFormula && (!packDetailFormula || !packDetailFormula.includes('*')))) {
        stripsPerBox = 51;
        pcsPerStrip = 10;
        unitsPerPack = 510;
        packDetailFormula = '1*10*51';
      } else if (opts?.formulaPreset === '1*10*10') {
        stripsPerBox = 10;
        pcsPerStrip = 10;
        unitsPerPack = 100;
        packDetailFormula = '1*10*10';
      } else if (opts?.formulaPreset === '1*28*20') {
        stripsPerBox = 20;
        pcsPerStrip = 28;
        unitsPerPack = 560;
        packDetailFormula = '1*28*20';
      } else if (opts?.customFormula) {
        const parts = opts.customFormula.split('*').map((p) => parseInt(p.trim(), 10)).filter((n) => !isNaN(n) && n > 0);
        if (parts.length >= 3) {
          pcsPerStrip = parts[1];
          stripsPerBox = parts[2];
          unitsPerPack = parts.reduce((a, b) => a * b, 1);
          packDetailFormula = opts.customFormula.trim();
        } else if (parts.length === 2) {
          unitsPerPack = parts.reduce((a, b) => a * b, 1);
          packDetailFormula = opts.customFormula.trim();
        } else if (parts.length === 1) {
          unitsPerPack = parts[0];
          packDetailFormula = `${parts[0]} পিস`;
        }
      } else if (opts?.stripsPerBox || opts?.pcsPerStrip) {
        stripsPerBox = opts.stripsPerBox || stripsPerBox;
        pcsPerStrip = opts.pcsPerStrip || pcsPerStrip;
        unitsPerPack = stripsPerBox * pcsPerStrip;
        packDetailFormula = `1*${pcsPerStrip}*${stripsPerBox}`;
      }
    } else if (packUnit === 'cartoon') {
      if (opts?.formulaPreset === '1*48' || (!opts?.formulaPreset && !opts?.customFormula && (!packDetailFormula || !packDetailFormula.startsWith('1*')))) {
        unitsPerPack = 48;
        packDetailFormula = '1*48';
      } else if (opts?.formulaPreset === '1*24') {
        unitsPerPack = 24;
        packDetailFormula = '1*24';
      } else if (opts?.customFormula) {
        const parts = opts.customFormula.split('*').map((p) => parseInt(p.trim(), 10)).filter((n) => !isNaN(n) && n > 0);
        if (parts.length >= 2) {
          unitsPerPack = parts.reduce((a, b) => a * b, 1);
          packDetailFormula = opts.customFormula.trim();
        } else if (parts.length === 1) {
          unitsPerPack = parts[0];
          packDetailFormula = `1*${parts[0]}`;
        }
      } else if (opts?.customMultiplier) {
        unitsPerPack = opts.customMultiplier;
        packDetailFormula = `1*${opts.customMultiplier}`;
      }
    } else {
      unitsPerPack = 1;
      packDetailFormula = '১ পিস';
    }

    const totalQty = packUnit === 'piece' ? count : count * unitsPerPack;

    let finalPurPrice = item.purchasePrice;
    let finalPackRate = item.packRate || 0;

    if (opts?.packRate !== undefined) {
      finalPackRate = opts.packRate;
      finalPurPrice = packUnit === 'piece' ? opts.packRate : opts.packRate / unitsPerPack;
    } else if (opts?.purchasePrice !== undefined) {
      finalPurPrice = opts.purchasePrice;
      finalPackRate = packUnit === 'piece' ? opts.purchasePrice : Number((opts.purchasePrice * unitsPerPack).toFixed(2));
    } else if (finalPurPrice > 0) {
      finalPackRate = packUnit === 'piece' ? finalPurPrice : Number((finalPurPrice * unitsPerPack).toFixed(2));
    }

    return {
      packUnit,
      packCount: count,
      unitsPerPack,
      packDetailFormula,
      stripsPerBox,
      pcsPerStrip,
      qty: Math.max(1, totalQty),
      purchasePrice: Math.max(0.01, finalPurPrice),
      packRate: finalPackRate,
    };
  };

  const ensureNextPurchaseBoxOpen = (idx?: number, filledBrandName?: string) => {
    const lastItem = purchaseCart[purchaseCart.length - 1];
    const isLastItemBeingFilledNow =
      idx !== undefined &&
      idx === purchaseCart.length - 1 &&
      Boolean(filledBrandName && filledBrandName.trim());

    const hasBlankRow = !isLastItemBeingFilledNow && Boolean(lastItem && !lastItem.brandName.trim());
    if (!hasBlankRow) {
      onAddCustomToPurchaseCart({
        brandName: '',
        companyName: supplierCompany,
        strength: '',
        dosageForm: 'Tablet',
        purchasePrice: 0,
        unitPrice: 0,
        qty: 10,
        updateStock: true,
        packUnit: 'strip',
        packCount: 1,
        unitsPerPack: 10,
        packDetailFormula: '1*10',
        saveToCatalog: false,
      });
    }
  };

  const handleSelectMedForRow = (rowItem: PurchaseCartItem, med: MedicineCatalogItem, idx: number) => {
    const isSolid = ['tablet', 'capsule', 'suppository', 'sachet'].includes((med.dosageForm || '').toLowerCase());
    const isLiquid = ['syrup', 'suspension', 'drops', 'solution', 'liquid'].includes((med.dosageForm || '').toLowerCase());
    
    const packUnit: PurchasePackUnit = isSolid ? 'strip' : isLiquid ? 'cartoon' : 'piece';
    const unitsPerPack = isSolid ? (med.unitsPerStrip || 10) : isLiquid ? 48 : 1;
    const formulaStr = isSolid ? `1*${unitsPerPack}` : isLiquid ? '1*48' : '১ পিস';
    const estCost = typeof med.purchasePrice === 'number' && med.purchasePrice > 0
      ? med.purchasePrice
      : Number((med.unitPrice * 0.88).toFixed(2));
    const packRate = packUnit === 'piece' ? estCost : Number((estCost * unitsPerPack).toFixed(2));

    onUpdatePurchaseCartItemDetails(rowItem.medicineId, {
      medicineId: med.id,
      brandName: med.brandName,
      strength: med.strength,
      dosageForm: med.dosageForm,
      companyName: med.companyName || rowItem.companyName,
      purchasePrice: estCost,
      unitPrice: med.unitPrice,
      packUnit,
      packCount: 1,
      unitsPerPack,
      packDetailFormula: formulaStr,
      qty: unitsPerPack,
      packRate,
      updateStock: true,
    });
    if (
      med.companyName &&
      (!supplierCompany ||
        supplierCompany === 'সকল কোম্পানি' ||
        supplierCompany === 'All Companies')
    ) {
      setSupplierCompany(med.companyName);
    }
    setActiveSearchMedId(null);

    // Auto 1st Line Fill 2nd Box Open
    ensureNextPurchaseBoxOpen(idx, med.brandName);
  };

  const handleCreateManualMedForRow = (
    rowItem: PurchaseCartItem,
    customName: string,
    chosenForm: string,
    idx: number
  ) => {
    const isSolid = ['tablet', 'capsule', 'suppository', 'sachet'].includes(chosenForm.toLowerCase());
    const isLiquid = ['syrup', 'suspension', 'drops', 'solution', 'liquid'].includes(chosenForm.toLowerCase());
    const packUnit: PurchasePackUnit = isSolid ? 'strip' : isLiquid ? 'cartoon' : 'piece';
    const unitsPerPack = isSolid ? 10 : isLiquid ? 48 : 1;
    const formulaStr = isSolid ? '1*10' : isLiquid ? '1*48' : '১ পিস';

    const resolvedCompany = resolveCanonicalMedicineCompany({
      catalog,
      brandName: customName.trim(),
      strength: rowItem.strength || '',
      dosageForm: chosenForm,
      candidateCompany: rowItem.companyName === supplierCompany ? '' : rowItem.companyName,
      invoiceSupplierCompany: supplierCompany,
    });

    onUpdatePurchaseCartItemDetails(rowItem.medicineId, {
      brandName: customName.trim(),
      dosageForm: chosenForm,
      companyName: resolvedCompany,
      packUnit,
      packCount: 1,
      unitsPerPack,
      packDetailFormula: formulaStr,
      qty: unitsPerPack,
      updateStock: true,
    });
    setActiveSearchMedId(null);

    // Save newly created medicine to database catalog immediately so it appears in future suggestions
    if (onSaveMedicineCatalog && customName.trim()) {
      onSaveMedicineCatalog({
        brandName: customName.trim(),
        genericName: customName.trim(),
        companyName: resolvedCompany,
        strength: rowItem.strength || 'Standard',
        dosageForm: chosenForm,
        packSize: formulaStr,
        purchasePrice: rowItem.purchasePrice || 0,
        unitPrice: rowItem.unitPrice || (rowItem.purchasePrice ? Number((rowItem.purchasePrice * 1.15).toFixed(2)) : 5),
        stripPrice: Number(((rowItem.unitPrice || (rowItem.purchasePrice * 1.15) || 5) * 10).toFixed(2)),
        therapeuticClass: 'Custom Medicine',
        indication: 'কাস্টম ওষুধ',
      }).catch(console.error);
    }

    // Auto open 2nd box if this was last row / custom product added
    ensureNextPurchaseBoxOpen(idx, customName.trim());
  };

  const handleAddNewPurchaseBox = () => {
    onAddCustomToPurchaseCart({
      brandName: '',
      companyName: supplierCompany,
      strength: '',
      dosageForm: 'Tablet',
      purchasePrice: 0,
      unitPrice: 0,
      qty: 10,
      updateStock: true,
      packUnit: 'strip',
      packCount: 1,
      unitsPerPack: 10,
      packDetailFormula: '1*10',
      saveToCatalog: false,
    });
  };

  return (
    <div className="space-y-5 text-emerald-50">
      {/* Active Owner / Staff Entry Identity Bar */}
      <div className="bg-[#112620] border border-emerald-800/50 rounded-xl p-3 sm:p-4 flex flex-col md:flex-row md:items-center justify-between gap-3 no-print">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-lg bg-[#153D32] border border-emerald-700/60 flex items-center justify-center text-[#3BE5B9] shrink-0">
            <UserCheck className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="text-[11px] font-medium text-emerald-300/75">
              বর্তমান অপারেটর ও কাউন্টার
            </div>
            <div className="text-xs sm:text-sm font-bold text-white truncate">
              <span className="text-[#45EBBE]">
                {formatOperatorDisplay(activeStaff)}
              </span>{' '}
              <span className="text-emerald-600">·</span>{' '}
              <span className="text-emerald-200/85 font-semibold">{activeStaff.counterName}</span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
          <span className="text-[11px] font-medium text-emerald-300/75 whitespace-nowrap shrink-0 mr-1">
            অপারেটর:
          </span>
          {staffList.map((st) => {
            const isSelected = st.id === activeStaff.id;
            const label = st.roleTitle === 'owner' ? 'Owner' : st.name;
            return (
              <button
                key={st.id}
                type="button"
                onClick={() => onSelectActiveStaff(st)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  isSelected
                    ? 'bg-[#24CFA4] text-[#042A21] font-extrabold'
                    : 'bg-[#0E241E] text-emerald-200/85 border border-emerald-800/50 hover:bg-[#153D32]'
                }`}
              >
                {label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Two Distinct Invoice Modes: 1. Sales Invoice (Decreases Stock) | 2. Purchase Invoice (Increases Stock) */}
      <div
        ref={invoiceBuilderRef}
        className={`bg-[#112620] border rounded-xl overflow-hidden transition-colors no-print ${
          editingInvoiceTx
            ? 'border-amber-500/80 ring-2 ring-amber-500/25'
            : 'border-emerald-800/50'
        }`}
      >
        {/* Active Invoice Edit Mode Banner */}
        {editingInvoiceTx && (
          <div className="px-4 py-3 bg-amber-950/70 border-b border-amber-700/60 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div className="space-y-0.5 min-w-0">
              <div className="flex flex-wrap items-center gap-1.5 text-xs font-extrabold text-amber-200">
                <Edit3 className="w-4 h-4 text-amber-300 shrink-0" />
                <span>
                  এডিট মোড:{' '}
                  <span className="font-mono tabular-nums underline">{editingInvoiceTx.invoiceNo}</span>
                </span>
                <span className="text-amber-300/90 font-semibold">
                  · {editingInvoiceTx.txType === 'sale' ? 'বিক্রয় ইনভয়েস' : 'ক্রয় ইনভয়েস'} ·{' '}
                  {editingInvoiceTx.partyName}
                </span>
              </div>
              <p className="text-[11px] text-amber-200/80">
                আইটেম, পরিমাণ বা মূল্য পরিবর্তন করে নিচে সংরক্ষণ করলে স্টক স্বয়ংক্রিয়ভাবে সমন্বয় হবে।
              </p>
              {editingInvoiceTx.reconciledIntoInvoiceNo && (
                <p className="text-[11px] font-semibold text-[#45EBBE]">
                  এই ইনভয়েসের বকেয়া {editingInvoiceTx.reconciledIntoInvoiceNo}-এ সমন্বিত আছে—এটির Due পরিবর্তন করলে পরবর্তী ওই ইনভয়েসের Due স্বয়ংক্রিয়ভাবে আপডেট হবে।
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={() => {
                onCancelEditInvoice();
                resetSaleFormToFresh();
                resetPurchaseFormToFresh();
              }}
              className="px-3 py-1.5 text-xs font-semibold text-amber-100 bg-[#0E241E] hover:bg-amber-900/60 border border-amber-700/60 rounded-lg transition-colors whitespace-nowrap shrink-0 self-start sm:self-auto cursor-pointer"
            >
              এডিট বাতিল ✕
            </button>
          </div>
        )}

        <div className="px-3 sm:px-5 py-3 border-b border-emerald-800/50 flex flex-col lg:flex-row lg:items-center justify-between gap-2.5 bg-[#0E241E]">
          <div className="grid grid-cols-2 lg:inline-flex items-center gap-1.5 bg-[#0A1915] border border-emerald-800/50 p-1 rounded-lg w-full lg:w-auto">
            <button
              type="button"
              onClick={() => setEntryTab('sale_pos')}
              className={`min-w-0 px-2.5 sm:px-4 py-2 text-xs font-bold rounded-md transition-colors flex items-center justify-center gap-1.5 cursor-pointer ${
                entryTab === 'sale_pos'
                  ? 'bg-[#24CFA4] text-[#042A21]'
                  : 'text-emerald-200/80 hover:text-white'
              }`}
            >
              <ShoppingCart className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">
                {isEditingSale
                  ? `বিক্রয় এডিট (${editingInvoiceTx?.invoiceNo})`
                  : 'বিক্রয় ইনভয়েস (-স্টক)'}
              </span>
              {posCart.length > 0 && (
                <span
                  className={`px-1.5 py-0.5 text-[10px] font-mono tabular-nums rounded whitespace-nowrap shrink-0 ${
                    entryTab === 'sale_pos'
                      ? 'bg-[#042A21]/20 text-[#042A21] font-extrabold'
                      : 'bg-[#153D32] text-[#45EBBE]'
                  }`}
                >
                  {posCart.length}টি (-{totalSaleUnits})
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => setEntryTab('purchase_entry')}
              className={`min-w-0 px-2.5 sm:px-4 py-2 text-xs font-bold rounded-md transition-colors flex items-center justify-center gap-1.5 cursor-pointer ${
                entryTab === 'purchase_entry'
                  ? 'bg-[#24CFA4] text-[#042A21]'
                  : 'text-emerald-200/80 hover:text-white'
              }`}
            >
              <Truck className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">
                {isEditingPurchase
                  ? `ক্রয় এডিট (${editingInvoiceTx?.invoiceNo})`
                  : 'ক্রয় ইনভয়েস (+স্টক)'}
              </span>
              {purchaseCart.length > 0 && (
                <span
                  className={`px-1.5 py-0.5 text-[10px] font-mono tabular-nums rounded whitespace-nowrap shrink-0 ${
                    entryTab === 'purchase_entry'
                      ? 'bg-[#042A21]/20 text-[#042A21] font-extrabold'
                      : 'bg-[#153D32] text-[#45EBBE]'
                  }`}
                >
                  {purchaseCart.length}টি (+{totalPurchaseUnits})
                </span>
              )}
            </button>
          </div>

          {(isEditingSale || isEditingPurchase) && (
            <div className="flex items-center gap-2 text-xs">
              {entryTab === 'sale_pos' ? (
                <span className="inline-flex items-center gap-1.5 font-semibold text-[#45EBBE] bg-[#153D32] border border-emerald-700/60 px-3 py-1 rounded-md">
                  <PackageMinus className="w-3.5 h-3.5 text-[#3BE5B9] shrink-0" />
                  <span>সংরক্ষণ করলে পূর্বের স্টক সমন্বয় হয়ে নতুন স্টক কমবে</span>
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 font-semibold text-amber-200 bg-amber-950/60 border border-amber-700/60 px-3 py-1 rounded-md">
                  <PackageCheck className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                  <span>সংরক্ষণ করলে পূর্বের স্টক সমন্বয় হয়ে নতুন স্টক বাড়বে</span>
                </span>
              )}
            </div>
          )}
        </div>

        {entryTab === 'sale_pos' ? (
          <SaleStepWizard
            saleStep={saleStep}
            setSaleStep={setSaleStep}
            saleWorkflowMode={saleWorkflowMode}
            setSaleWorkflowMode={setSaleWorkflowMode}
            walkInName={walkInName}
            setWalkInName={setWalkInName}
            walkInPhone={walkInPhone}
            setWalkInPhone={setWalkInPhone}
            patientAge={patientAge}
            setPatientAge={setPatientAge}
            patientSex={patientSex}
            setPatientSex={setPatientSex}
            selectedSeal={selectedSeal}
            setSelectedSeal={setSelectedSeal}
            pharmacyFindings={pharmacyFindings}
            setPharmacyFindings={setPharmacyFindings}
            dentalFindings={dentalFindings}
            setDentalFindings={setDentalFindings}
            showClinicalPanel={showClinicalPanel}
            setShowClinicalPanel={setShowClinicalPanel}
            customers={customers}
            selectedCustomerId={selectedCustomerId}
            setSelectedCustomerId={setSelectedCustomerId}
            saleInvoiceNo={saleInvoiceNo}
            setSaleInvoiceNo={setSaleInvoiceNo}
            saleDateStr={saleDateStr}
            setSaleDateStr={setSaleDateStr}
            paymentMethod={paymentMethod}
            setPaymentMethod={setPaymentMethod}
            saleCustomName={saleCustomName}
            setSaleCustomName={setSaleCustomName}
            saleCustomStrength={saleCustomStrength}
            setSaleCustomStrength={setSaleCustomStrength}
            saleCustomForm={saleCustomForm}
            setSaleCustomForm={setSaleCustomForm}
            saleCustomUnitPrice={saleCustomUnitPrice}
            setSaleCustomUnitPrice={setSaleCustomUnitPrice}
            saleCustomPurPrice={saleCustomPurPrice}
            setSaleCustomPurPrice={setSaleCustomPurPrice}
            saleCustomQty={saleCustomQty}
            setSaleCustomQty={setSaleCustomQty}
            saleCustomSaveCatalog={saleCustomSaveCatalog}
            setSaleCustomSaveCatalog={setSaleCustomSaveCatalog}
            saleCustomNameInputRef={saleCustomNameInputRef}
            saleCustomPriceInputRef={saleCustomPriceInputRef}
            customProductForms={CUSTOM_PRODUCT_FORMS}
            medSearch={medSearch}
            setMedSearch={setMedSearch}
            saleSearchInputRef={saleSearchInputRef}
            onOpenScanner={onOpenScanner}
            quickSearchSaleMedicines={quickSearchSaleMedicines}
            medexSaleSearching={medexSaleSearching}
            getStockForMed={getStockForMed}
            getMedPurchasePrice={getMedPurchasePrice}
            getOldEditedQtyForMed={getOldEditedQtyForMed}
            posCart={posCart}
            cartSubTotal={cartSubTotal}
            discountStr={discountStr}
            setDiscountStr={setDiscountStr}
            discountVal={discountVal}
            grandTotal={grandTotal}
            paidAmountStr={paidAmountStr}
            setPaidAmountStr={setPaidAmountStr}
            dueAmount={dueAmount}
            totalSaleUnits={totalSaleUnits}
            hasModifiedCartPrice={hasModifiedCartPrice}
            syncModifiedPrices={syncModifiedPrices}
            setSyncModifiedPrices={setSyncModifiedPrices}
            onAddToCart={onAddToCart}
            onAddCustomToCart={onAddCustomToCart}
            onUpdateCartItemDetails={onUpdateCartItemDetails}
            onUpdateCartUnitPrice={onUpdateCartUnitPrice}
            onUpdateCartPurchasePrice={onUpdateCartPurchasePrice}
            onUpdateCartQty={onUpdateCartQty}
            onRemoveFromCart={onRemoveFromCart}
            onClearCart={onClearCart}
            isEditingSale={isEditingSale}
            submittingSale={submittingSale}
            handleSaleSubmit={handleSaleSubmit}
            submitSaleWithMode={submitSaleWithMode}
            onPreviewCurrentSaleInvoice={handlePreviewCurrentSaleInvoice}
            activeStaff={activeStaff}
            transactions={transactions}
            editingTxId={editingInvoiceTx?.id}
            inventory={inventory}
            isPregnantOrLactating={isPregnantOrLactating}
            setIsPregnantOrLactating={setIsPregnantOrLactating}
            prescriptionImageDataUrl={prescriptionImageDataUrl}
            setPrescriptionImageDataUrl={setPrescriptionImageDataUrl}
            loyaltyPointsToRedeem={loyaltyPointsToRedeem}
            setLoyaltyPointsToRedeem={setLoyaltyPointsToRedeem}
            onRepeatCustomerOrder={onRepeatCustomerOrder}
            heldCarts={heldCarts}
            onHoldCurrentCart={onHoldCurrentCart}
            onResumeHeldCart={onResumeHeldCart}
            onDeleteHeldCart={onDeleteHeldCart}
            pricingTier={pricingTier}
            onChangePricingTier={onChangePricingTier}
            canViewCostsAndProfit={canViewCostsAndProfit}
            paymentRefTxId={paymentRefTxId}
            setPaymentRefTxId={setPaymentRefTxId}
            patientWeightKg={patientWeightKg}
            setPatientWeightKg={setPatientWeightKg}
            onAddAiRxItemsToCart={onAddAiRxItemsToCart}
          />
        ) : (
          <PurchaseStepWizard
            purchaseStep={purchaseStep}
            setPurchaseStep={setPurchaseStep}
            supplierCompany={supplierCompany}
            setSupplierCompany={setSupplierCompany}
            supplierPhone={supplierPhone}
            setSupplierPhone={setSupplierPhone}
            purInvoiceNo={purInvoiceNo}
            setPurInvoiceNo={setPurInvoiceNo}
            purDateStr={purDateStr}
            setPurDateStr={setPurDateStr}
            purDiscountStr={purDiscountStr}
            setPurDiscountStr={setPurDiscountStr}
            purVatStr={purVatStr}
            setPurVatStr={setPurVatStr}
            purPaidStr={purPaidStr}
            setPurPaidStr={setPurPaidStr}
            purPaymentMethod={purPaymentMethod}
            setPurPaymentMethod={setPurPaymentMethod}
            syncPurPricesToCatalog={syncPurPricesToCatalog}
            setSyncPurPricesToCatalog={setSyncPurPricesToCatalog}
            submittingPurchase={submittingPurchase}
            onSubmitPurchase={handlePurchaseInvoiceSubmit}
            purchaseCart={purchaseCart}
            onAddToPurchaseCart={onAddToPurchaseCart}
            onAddCustomToPurchaseCart={onAddCustomToPurchaseCart}
            onUpdatePurchaseCartQty={onUpdatePurchaseCartQty}
            onUpdatePurchaseCartCost={onUpdatePurchaseCartCost}
            onUpdatePurchaseCartItemDetails={onUpdatePurchaseCartItemDetails}
            onRemoveFromPurchaseCart={onRemoveFromPurchaseCart}
            onClearPurchaseCart={onClearPurchaseCart}
            catalog={catalog}
            activeStaff={activeStaff}
            shopName={shopProfile.shopName || 'ইকবাল ফার্মেসী'}
            isEditingPurchase={isEditingPurchase}
            onPreviewCurrentPurchaseInvoice={handlePreviewCurrentPurchaseInvoice}
            onSearchMedexLive={onSearchMedexLive}
            transactions={transactions}
            editingTxId={editingInvoiceTx?.id}
            supplierPharmacies={supplierPharmacies}
            onSaveSupplierPharmacy={onSaveSupplierPharmacy}
            onDeleteSupplierPharmacy={onDeleteSupplierPharmacy}
          />
        )}
      </div>

      {/* Daily Purchase & Sales Accounting Dashboard */}
      <div id="daily-accounts-ledger" className="scroll-mt-20 bg-[#112620] border border-emerald-800/50 rounded-xl overflow-hidden no-print">
        <div className="p-4 sm:p-5 border-b border-emerald-800/50 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <h2 className="text-base sm:text-lg font-bold text-white">
              দৈনিক ক্রয় ও বিক্রয় ইনভয়েস তালিকা (বিক্রয়ে স্টক হ্রাস ও ক্রয়ে স্টক বৃদ্ধি)
            </h2>
            <p className="text-xs text-emerald-200/70 mt-0.5">
              সকল বিক্রয় ইনভয়েস এবং ক্রয় ইনভয়েস আলাদাভাবে দেখুন, প্রিন্ট করুন, এডিট বা ডিলিট করুন (ডিলিট করলে স্টক স্বয়ংক্রিয়ভাবে পূর্বাবস্থায় ফিরবে)
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 min-w-0">
            {/* Date Range Presets */}
            <div className="flex items-center gap-0.5 bg-[#0A1915] p-1 rounded-lg border border-emerald-800/50 text-xs overflow-x-auto no-scrollbar scroll-smooth-touch max-w-full">
              <button
                type="button"
                onClick={() => setDateRangePreset('all')}
                className={`px-2.5 py-1 rounded font-medium cursor-pointer transition-colors whitespace-nowrap shrink-0 ${
                  dateRangePreset === 'all' ? 'bg-[#24CFA4] text-[#042A21] font-bold' : 'text-emerald-200/80 hover:text-white'
                }`}
              >
                সকল
              </button>
              <button
                type="button"
                onClick={() => setDateRangePreset('today')}
                className={`px-2.5 py-1 rounded font-medium cursor-pointer transition-colors whitespace-nowrap shrink-0 ${
                  dateRangePreset === 'today' ? 'bg-[#24CFA4] text-[#042A21] font-bold' : 'text-emerald-200/80 hover:text-white'
                }`}
              >
                আজ
              </button>
              <button
                type="button"
                onClick={() => setDateRangePreset('yesterday')}
                className={`px-2.5 py-1 rounded font-medium cursor-pointer transition-colors whitespace-nowrap shrink-0 ${
                  dateRangePreset === 'yesterday' ? 'bg-[#24CFA4] text-[#042A21] font-bold' : 'text-emerald-200/80 hover:text-white'
                }`}
              >
                গতকাল
              </button>
              <button
                type="button"
                onClick={() => setDateRangePreset('this_week')}
                className={`px-2.5 py-1 rounded font-medium cursor-pointer transition-colors whitespace-nowrap shrink-0 ${
                  dateRangePreset === 'this_week' ? 'bg-[#24CFA4] text-[#042A21] font-bold' : 'text-emerald-200/80 hover:text-white'
                }`}
              >
                চলতি সপ্তাহ
              </button>
              <button
                type="button"
                onClick={() => setDateRangePreset('this_month')}
                className={`px-2.5 py-1 rounded font-medium cursor-pointer transition-colors whitespace-nowrap shrink-0 ${
                  dateRangePreset === 'this_month' ? 'bg-[#24CFA4] text-[#042A21] font-bold' : 'text-emerald-200/80 hover:text-white'
                }`}
              >
                চলতি মাস
              </button>
              <button
                type="button"
                onClick={() => setDateRangePreset('custom')}
                className={`px-2.5 py-1 rounded font-medium cursor-pointer transition-colors whitespace-nowrap shrink-0 ${
                  dateRangePreset === 'custom' ? 'bg-[#24CFA4] text-[#042A21] font-bold' : 'text-emerald-200/80 hover:text-white'
                }`}
              >
                কাস্টম রেঞ্জ
              </button>
            </div>

            {/* Custom Date Range Picker */}
            {dateRangePreset === 'custom' && (
              <div className="flex flex-wrap items-center gap-1.5 bg-[#0E241E] border border-emerald-700/60 p-1.5 rounded-lg text-xs">
                <span className="text-[11px] font-bold text-[#45EBBE] pl-1">শুরু:</span>
                <input
                  type="date"
                  value={startDateFilter}
                  onChange={(e) => setStartDateFilter(e.target.value)}
                  className="px-2 py-1 text-xs border border-emerald-800/70 rounded bg-[#0A1915] text-white font-mono [color-scheme:dark]"
                />
                <span className="text-[11px] font-bold text-[#45EBBE]">শেষ:</span>
                <input
                  type="date"
                  value={endDateFilter}
                  onChange={(e) => setEndDateFilter(e.target.value)}
                  className="px-2 py-1 text-xs border border-emerald-800/70 rounded bg-[#0A1915] text-white font-mono [color-scheme:dark]"
                />
              </div>
            )}

            <select
              value={staffRoleFilter}
              onChange={(e) => setStaffRoleFilter(e.target.value as 'ALL' | 'owner' | 'staff')}
              aria-label="মালিক বা স্টাফ ফিল্টার"
              className="px-3 py-1.5 text-xs bg-[#0A1915] text-emerald-100 border border-emerald-800/60 rounded-lg focus:outline-none focus:border-[#24CFA4]"
            >
              <option value="ALL">Owner ও সকল স্টাফ</option>
              <option value="owner">শুধুমাত্র Owner-এর এন্ট্রি</option>
              <option value="staff">শুধুমাত্র স্টাফদের এন্ট্রি</option>
            </select>

            {/* Monthly Sales & Purchase Printable PDF Report Trigger */}
            <button
              type="button"
              onClick={() => setIsMonthlyReportOpen(true)}
              className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-[#45EBBE] bg-[#153D32] hover:bg-[#1B4E40] border border-emerald-700/60 rounded-lg transition-all active:scale-95 cursor-pointer shrink-0"
              title="পিরিয়ড বিক্রয় ও ক্রয় অডিট রিপোর্ট এবং মুদ্রণযোগ্য PDF তৈরি করুন"
            >
              <FileText className="w-3.5 h-3.5 text-[#3BE5B9]" />
              <span>রিপোর্ট (PDF / প্রিন্ট)</span>
            </button>

            <button
              type="button"
              onClick={() => exportTransactionsCsv(filteredTransactions)}
              className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-emerald-100 bg-[#0E241E] hover:bg-[#153D32] border border-emerald-800/60 rounded-lg transition-colors cursor-pointer shrink-0"
              title="ফিল্টার করা লেনদেন CSV / Excel ফাইলে ডাউনলোড করুন"
            >
              <FileText className="w-3.5 h-3.5 text-[#45EBBE]" />
              <span>CSV এক্সপোর্ট</span>
            </button>

            {onOpenAnalytics && (
              <button
                type="button"
                onClick={onOpenAnalytics}
                className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-[#45EBBE] bg-[#0E241E] hover:bg-[#153D32] border border-emerald-800/60 rounded-lg transition-colors cursor-pointer shrink-0"
              >
                <BarChart3 className="w-3.5 h-3.5" />
                <span>বিশ্লেষণ P&amp;L</span>
              </button>
            )}

            {onOpenCashClosing && (
              <button
                type="button"
                onClick={onOpenCashClosing}
                className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-amber-200 bg-amber-950/40 hover:bg-amber-900/50 border border-amber-700/50 rounded-lg transition-colors cursor-pointer shrink-0"
              >
                <Lock className="w-3.5 h-3.5 text-amber-300" />
                <span>ক্যাশ ক্লোজিং</span>
              </button>
            )}

            {onOpenExpiryReorder && (
              <button
                type="button"
                onClick={onOpenExpiryReorder}
                className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-sky-200 bg-sky-950/40 hover:bg-sky-900/50 border border-sky-700/50 rounded-lg transition-colors cursor-pointer shrink-0"
              >
                <Package className="w-3.5 h-3.5 text-sky-300" />
                <span>মেয়াদ ও রি-অর্ডার</span>
              </button>
            )}

            {onOpenAuditRegister && (
              <button
                type="button"
                onClick={onOpenAuditRegister}
                className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-emerald-100 bg-[#0E241E] hover:bg-[#153D32] border border-emerald-800/60 rounded-lg transition-colors cursor-pointer shrink-0"
              >
                <ClipboardList className="w-3.5 h-3.5 text-[#3BE5B9]" />
                <span>অডিট / DGDA</span>
              </button>
            )}

            {onOpenDeliveryOrders && (
              <button
                type="button"
                onClick={onOpenDeliveryOrders}
                className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-emerald-100 bg-[#0E241E] hover:bg-[#153D32] border border-emerald-800/60 rounded-lg transition-colors cursor-pointer shrink-0"
              >
                <Truck className="w-3.5 h-3.5 text-[#24CFA4]" />
                <span>হোম ডেলিভারি</span>
                {pendingDeliveryCount > 0 && (
                  <span className="px-1.5 py-0.5 text-[10px] font-mono tabular-nums font-extrabold bg-[#24CFA4] text-[#042A21] rounded">
                    {pendingDeliveryCount}
                  </span>
                )}
              </button>
            )}
          </div>
        </div>

        {/* 6-Column Daily Financial Summary Strip (including Total Daily Profit) */}
        <div className="grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 divide-y sm:divide-y-0 sm:divide-x divide-emerald-800/40 bg-[#0E241E] border-b border-emerald-800/50">
          <div className="p-4">
            <div className="text-xs text-emerald-300/75">মোট বিক্রয় ইনভয়েস (Sales Bill)</div>
            <div className="text-xl font-bold font-mono tabular-nums text-[#45EBBE] mt-1">
              ৳{dailyMetrics.totalSalesBill.toLocaleString('en-BD', { minimumFractionDigits: 2 })}
            </div>
            <div className="text-xs text-emerald-200/70 mt-1 font-mono tabular-nums">
              Owner: ৳{dailyMetrics.ownerSales} · স্টাফ: ৳{dailyMetrics.staffSales}
            </div>
          </div>

          {canViewCostsAndProfit && (
            <div className="p-4 bg-[#153D32]/50">
              <div className="text-xs font-semibold text-[#45EBBE]">
                {dateRangePreset === 'today' ? 'আজকের মোট লাভ (Total Profit)' : 'দৈনিক/পিরিয়ড মোট লাভ (Profit)'}
              </div>
              <div
                className={`text-xl font-bold font-mono tabular-nums mt-1 ${
                  dailyMetrics.totalSalesProfit >= 0 ? 'text-[#3BE5B9]' : 'text-rose-400'
                }`}
              >
                ৳{dailyMetrics.totalSalesProfit.toLocaleString('en-BD', { minimumFractionDigits: 2 })}
              </div>
              <div className="text-[11px] text-emerald-200/75 mt-1 font-mono tabular-nums">
                বিক্রয় ৳{dailyMetrics.totalSalesBill.toLocaleString('en-BD', { maximumFractionDigits: 0 })} − ক্রয় খরচ ৳{dailyMetrics.totalSalesPurchaseCost.toLocaleString('en-BD', { maximumFractionDigits: 0 })}
              </div>
              {dateRangePreset !== 'today' && (
                <div className="text-[10.5px] font-semibold text-[#45EBBE] mt-0.5 font-mono">
                  আজকের লাভ: ৳{dailyMetrics.todayProfit.toLocaleString('en-BD', { minimumFractionDigits: 2 })}
                </div>
              )}
            </div>
          )}

          <div className="p-4">
            <div className="text-xs text-emerald-300/75">নগদ বিক্রয় ও বকেয়া আদায়</div>
            <div className="text-xl font-bold font-mono tabular-nums text-emerald-300 mt-1">
              ৳{dailyMetrics.totalCashIn.toLocaleString('en-BD', { minimumFractionDigits: 2 })}
            </div>
            <div className="text-xs text-emerald-200/70 mt-1 font-mono tabular-nums">
              নগদ মেমো: ৳{formatCleanMoney(dailyMetrics.salesCashCollected)} · বকেয়া আদায়: ৳{formatCleanMoney(dailyMetrics.dueCollectedLater)}
            </div>
          </div>

          <div className="p-4">
            <div className="text-xs text-emerald-300/75">কাস্টমার বাকি (Due Given)</div>
            <div className="text-xl font-bold font-mono tabular-nums text-amber-300 mt-1">
              ৳{dailyMetrics.salesDueGiven.toLocaleString('en-BD', { minimumFractionDigits: 2 })}
            </div>
            <div className="text-xs text-emerald-200/70 mt-1">কাস্টমার লেজারে স্বয়ংক্রিয় যুক্ত</div>
          </div>

          <div className="p-4">
            <div className="text-xs text-emerald-300/75">প্রডাক্ট ক্রয় ও বকেয়া পরিশোধ</div>
            <div className="text-xl font-bold font-mono tabular-nums text-white mt-1">
              ৳{dailyMetrics.totalPurchaseBill.toLocaleString('en-BD', { minimumFractionDigits: 2 })}
            </div>
            <div className="text-xs text-emerald-200/70 mt-1 font-mono tabular-nums">
              নগদ ক্রয়: ৳{formatCleanMoney(dailyMetrics.purchaseCashPaid)} · বকেয়া পরিশোধ: ৳{formatCleanMoney(dailyMetrics.purchaseDuePaidLater)}
            </div>
          </div>

          <div className="p-4">
            <div className="text-xs text-emerald-300/75">নেট ক্যাশ ব্যালেন্স (Cash Flow)</div>
            <div
              className={`text-xl font-bold font-mono tabular-nums mt-1 ${
                dailyMetrics.netCashDrawer >= 0 ? 'text-[#45EBBE]' : 'text-rose-400'
              }`}
            >
              ৳{dailyMetrics.netCashDrawer.toLocaleString('en-BD', { minimumFractionDigits: 2 })}
            </div>
            <div className="text-xs text-emerald-200/70 mt-1">মোট আদায় বিয়োগ নগদ ক্রয় ও বকেয়া পরিশোধ</div>
          </div>
        </div>

        {/* Transaction Type Filter Bar */}
        <div className="px-4 sm:px-5 py-3 border-b border-emerald-800/50 flex flex-wrap items-center justify-between gap-2 bg-[#112620]">
          <div className="flex items-center gap-1 bg-[#0A1915] border border-emerald-800/50 p-1 rounded-lg overflow-x-auto no-scrollbar scroll-smooth-touch max-w-full">
            {[
              { id: 'ALL', label: 'সকল ইনভয়েস ও লেনদেন' },
              { id: 'sale', label: 'বিক্রয় ইনভয়েস (স্টক কমেছে)' },
              { id: 'purchase', label: 'ক্রয় ইনভয়েস (স্টক বেড়েছে)' },
              { id: 'purchase_folders', label: '📁 কোম্পানির ক্রয় ফোল্ডার' },
              { id: 'sales_return', label: 'সেলস রিটার্ন' },
              { id: 'purchase_return', label: 'ক্রয় রিটার্ন (সাপ্লায়ার)' },
              { id: 'due_collection', label: 'বকেয়া আদায় (বিক্রয়)' },
              { id: 'due_payment', label: 'বকেয়া পরিশোধ (ক্রয়)' },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setTxTypeFilter(tab.id as typeof txTypeFilter);
                  if (tab.id !== 'purchase_folders') {
                    setSelectedPurchaseFolderKey(null);
                  }
                }}
                className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  txTypeFilter === tab.id
                    ? 'bg-[#24CFA4] text-[#042A21] font-bold'
                    : 'text-emerald-200/80 hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setDateSortOrder((prev) => (prev === 'desc' ? 'asc' : 'desc'))}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold rounded-md border border-emerald-800/60 bg-[#0E241E] hover:bg-[#153D32] text-[#45EBBE] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              title="তারিখ অনুযায়ী তালিকা সাজানোর ক্রম পরিবর্তন করুন"
            >
              <ArrowUpDown className="w-3.5 h-3.5 text-[#3BE5B9] shrink-0" />
              <span>{dateSortOrder === 'desc' ? 'তারিখ: নতুন → পুরাতন' : 'তারিখ: পুরাতন → নতুন'}</span>
            </button>
            <div className="text-xs text-emerald-300/75 whitespace-nowrap tabular-nums">
              {txTypeFilter === 'purchase_folders'
                ? `মোট ${purchaseFoldersData.visibleFolders.length}টি কোম্পানি ফোল্ডার (${purchaseFoldersData.totals.invoiceCount}টি ক্রয়)`
                : `মোট ${filteredTransactions.length}টি ইনভয়েস এন্ট্রি`}
            </div>
          </div>
        </div>

        {txTypeFilter === 'purchase' && (
          <div className="px-4 sm:px-5 py-2.5 bg-[#0E241E] border-b border-emerald-800/40 flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="text-emerald-200/80">
              কোম্পানির নাম অনুযায়ী ফোল্ডারে ক্রয়ের ইনভয়েস এবং তারিখ থেকে তারিখ পর্যন্ত মোট ক্রয়, টিপি ও ভ্যাট আলাদা দেখতে চান?
            </span>
            <button
              type="button"
              onClick={() => setTxTypeFilter('purchase_folders')}
              className="px-3 py-1.5 bg-[#153D32] hover:bg-[#1B4E40] text-[#45EBBE] border border-emerald-700/60 rounded-lg font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <FolderOpen className="w-3.5 h-3.5" />
              <span>কোম্পানির ক্রয় ফোল্ডার খুলুন →</span>
            </button>
          </div>
        )}

        {txTypeFilter === 'purchase_folders' ? (
          <div className="p-4 sm:p-5 space-y-4 bg-[#0B1C17]">
            {/* Date-From to Date-To Filter & Quick Range Bar */}
            <div className="p-3.5 bg-[#112620] border border-emerald-800/50 rounded-xl flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="font-bold text-[#45EBBE]">তারিখ থেকে তারিখ পর্যন্ত:</span>
                <div className="flex items-center gap-1.5 bg-[#0A1915] border border-emerald-800/60 px-2 py-1 rounded-lg">
                  <span className="text-[11px] text-emerald-300/80 font-semibold">শুরু:</span>
                  <input
                    type="date"
                    value={folderStartDate}
                    onChange={(e) => setFolderStartDate(e.target.value)}
                    aria-label="শুরুর তারিখ"
                    className="bg-transparent text-white font-mono text-xs focus:outline-none [color-scheme:dark]"
                  />
                </div>
                <span className="text-emerald-300/70 font-bold">→</span>
                <div className="flex items-center gap-1.5 bg-[#0A1915] border border-emerald-800/60 px-2 py-1 rounded-lg">
                  <span className="text-[11px] text-emerald-300/80 font-semibold">শেষ:</span>
                  <input
                    type="date"
                    value={folderEndDate}
                    onChange={(e) => setFolderEndDate(e.target.value)}
                    aria-label="শেষের তারিখ"
                    className="bg-transparent text-white font-mono text-xs focus:outline-none [color-scheme:dark]"
                  />
                </div>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => {
                      setFolderStartDate('');
                      setFolderEndDate('');
                    }}
                    className={`px-2 py-1 rounded text-[11px] font-bold cursor-pointer ${
                      !folderStartDate && !folderEndDate
                        ? 'bg-[#24CFA4] text-[#042A21]'
                        : 'bg-[#0A1915] text-emerald-200 border border-emerald-800/60 hover:text-white'
                    }`}
                  >
                    সকল তারিখ
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const today = getTodayDateStr();
                      setFolderStartDate(today);
                      setFolderEndDate(today);
                    }}
                    className="px-2 py-1 rounded text-[11px] font-bold bg-[#0A1915] text-emerald-200 border border-emerald-800/60 hover:text-white cursor-pointer"
                  >
                    আজ
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const now = new Date();
                      const mStart = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01`;
                      setFolderStartDate(mStart);
                      setFolderEndDate(getTodayDateStr());
                    }}
                    className="px-2 py-1 rounded text-[11px] font-bold bg-[#0A1915] text-emerald-200 border border-emerald-800/60 hover:text-white cursor-pointer"
                  >
                    চলতি মাস
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const now = new Date();
                      const prevMonthEnd = new Date(now.getFullYear(), now.getMonth(), 0);
                      const prevMonthStart = new Date(prevMonthEnd.getFullYear(), prevMonthEnd.getMonth(), 1);
                      const fmt = (d: Date) =>
                        `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
                      setFolderStartDate(fmt(prevMonthStart));
                      setFolderEndDate(fmt(prevMonthEnd));
                    }}
                    className="px-2 py-1 rounded text-[11px] font-bold bg-[#0A1915] text-emerald-200 border border-emerald-800/60 hover:text-white cursor-pointer"
                  >
                    গত মাস
                  </button>
                </div>
              </div>

              <div className="flex items-center gap-2">
                {purchaseFoldersData.allFolders.length > 0 && (
                  <select
                    value={selectedPurchaseFolderKey || ''}
                    onChange={(e) => setSelectedPurchaseFolderKey(e.target.value || null)}
                    aria-label="কোম্পানি ফোল্ডার নির্বাচন করুন"
                    className="px-3 py-1.5 text-xs bg-[#0A1915] text-white border border-emerald-800/60 rounded-lg focus:outline-none focus:border-[#24CFA4]"
                  >
                    <option value="">📁 সকল কোম্পানি ফোল্ডার ({purchaseFoldersData.allFolders.length})</option>
                    {purchaseFoldersData.allFolders.map((f) => (
                      <option key={f.folderKey} value={f.folderKey}>
                        {f.displayName} ({f.invoiceCount}টি)
                      </option>
                    ))}
                  </select>
                )}
                {!purchaseFoldersData.activeFolder && (
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-emerald-300/60 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={purchaseFolderSearch}
                      onChange={(e) => setPurchaseFolderSearch(e.target.value)}
                      placeholder="কোম্পানি বা ইনভয়েস খুঁজুন..."
                      className="pl-8 pr-3 py-1.5 text-xs bg-[#0A1915] text-white border border-emerald-800/60 rounded-lg placeholder-emerald-200/40 focus:outline-none focus:border-[#24CFA4]"
                    />
                  </div>
                )}
              </div>
            </div>

            {purchaseFoldersData.activeFolder ? (
              /* INSIDE SELECTED COMPANY FOLDER */
              <div className="space-y-4">
                <div className="p-4 bg-[#112620] border border-[#24CFA4]/40 rounded-xl flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => setSelectedPurchaseFolderKey(null)}
                      className="px-3 py-1.5 text-xs font-bold text-emerald-100 bg-[#0A1915] hover:bg-[#153D32] border border-emerald-800/60 rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <ArrowLeft className="w-3.5 h-3.5" />
                      <span>সকল ফোল্ডার</span>
                    </button>
                    <div className="p-2 rounded-xl bg-[#153D32] text-[#45EBBE] border border-emerald-700/50">
                      <FolderOpen className="w-5 h-5" />
                    </div>
                    <div>
                      <h3 className="text-base font-bold text-white flex items-center gap-2">
                        <span>{purchaseFoldersData.activeFolder.displayName}</span>
                        <span className="px-2 py-0.5 text-[10.5px] font-mono bg-[#0A1915] text-[#45EBBE] border border-emerald-800/60 rounded">
                          {purchaseFoldersData.activeFolder.invoiceCount}টি ক্রয় ইনভয়েস
                        </span>
                      </h3>
                      <p className="text-xs text-emerald-200/70 font-mono">
                        {purchaseFoldersData.activeFolder.phone || 'সরবরাহকারী ফোল্ডার'}
                        {(folderStartDate || folderEndDate) && (
                          <span className="ml-2 text-[#45EBBE]">
                            · সময়কাল: {folderStartDate || 'শুরু'} থেকে {folderEndDate || 'আজ'}
                          </span>
                        )}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {onOpenSupplierLedger && (
                      <button
                        type="button"
                        onClick={() => onOpenSupplierLedger(purchaseFoldersData.activeFolder!.displayName)}
                        className="px-3 py-1.5 text-xs font-bold bg-[#0A1915] hover:bg-[#153D32] text-[#45EBBE] border border-emerald-700/60 rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        <span>সাপ্লায়ার খাতা ও সব চালান</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setSupplierCompany(purchaseFoldersData.activeFolder!.displayName);
                        if (purchaseFoldersData.activeFolder!.phone) {
                          setSupplierPhone(purchaseFoldersData.activeFolder!.phone);
                        }
                        setEntryTab('purchase_entry');
                        setPurchaseStep(1);
                        invoiceBuilderRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                      }}
                      className="px-3 py-1.5 text-xs font-extrabold bg-[#24CFA4] hover:bg-[#1EC097] text-[#042A21] rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>এই কোম্পানির নতুন ক্রয় এন্ট্রি</span>
                    </button>
                  </div>
                </div>

                {/* Separate Summary Cards for Selected Company & Date Range: Total Purchase, Total TP, Total VAT, Paid, Due */}
                <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-3">
                  <div className="p-4 rounded-xl bg-[#112620] border border-sky-700/50">
                    <div className="text-xs font-semibold text-sky-200/80">মোট ক্রয় (Total Purchase)</div>
                    <div className="text-xl font-extrabold font-mono tabular-nums text-white mt-1">
                      ৳{purchaseFoldersData.activeFolder.totalPurchase.toLocaleString('en-BD', { minimumFractionDigits: 2 })}
                    </div>
                    <div className="text-[11px] text-sky-300/75 mt-1 font-mono tabular-nums">
                      সর্বমোট {purchaseFoldersData.activeFolder.invoiceCount}টি চালান
                    </div>
                  </div>

                  <div className="p-4 rounded-xl bg-[#112620] border border-emerald-700/50">
                    <div className="text-xs font-semibold text-emerald-200/80">মোট টিপি (Total TP)</div>
                    <div className="text-xl font-extrabold font-mono tabular-nums text-[#45EBBE] mt-1">
                      ৳{purchaseFoldersData.activeFolder.totalTp.toLocaleString('en-BD', { minimumFractionDigits: 2 })}
                    </div>
                    <div className="text-[11px] text-emerald-200/65 mt-1">
                      ভ্যাট ছাড়া মূল ট্রেড প্রাইস
                    </div>
                  </div>

                  <div className="p-4 rounded-xl bg-[#112620] border border-amber-700/50">
                    <div className="text-xs font-semibold text-amber-200/85">মোট ভ্যাট (Total VAT)</div>
                    <div className="text-xl font-extrabold font-mono tabular-nums text-amber-300 mt-1">
                      ৳{purchaseFoldersData.activeFolder.totalVat.toLocaleString('en-BD', { minimumFractionDigits: 2 })}
                    </div>
                    <div className="text-[11px] text-amber-200/65 mt-1">
                      পণ্য ও বোনাস ভ্যাটের যোগফল
                    </div>
                  </div>

                  <div className="p-4 rounded-xl bg-[#112620] border border-emerald-800/50">
                    <div className="text-xs font-semibold text-emerald-200/80">পরিশোধিত (Paid)</div>
                    <div className="text-xl font-extrabold font-mono tabular-nums text-[#3BE5B9] mt-1">
                      ৳{purchaseFoldersData.activeFolder.totalPaid.toLocaleString('en-BD', { minimumFractionDigits: 2 })}
                    </div>
                    <div className="text-[11px] text-emerald-200/65 mt-1">
                      নগদ / ব্যাংক / বিকাশ জমা
                    </div>
                  </div>

                  <div className="p-4 rounded-xl bg-[#112620] border border-rose-800/50">
                    <div className="text-xs font-semibold text-rose-200/85">কোম্পানি বাকি (Due)</div>
                    <div className="text-xl font-extrabold font-mono tabular-nums text-rose-400 mt-1">
                      ৳{purchaseFoldersData.activeFolder.totalDue.toLocaleString('en-BD', { minimumFractionDigits: 2 })}
                    </div>
                    <div className="text-[11px] text-rose-200/65 mt-1">
                      {purchaseFoldersData.activeFolder.totalDue > 0 ? 'বকেয়া পরিশোধ বাকি আছে' : 'কোনো বকেয়া নেই'}
                    </div>
                  </div>
                </div>

                {/* Company Folder Invoices Table */}
                <div className="bg-[#112620] border border-emerald-800/50 rounded-xl overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead className="bg-[#0E241E] border-b border-emerald-800/50">
                      <tr className="text-xs font-semibold text-emerald-300/80">
                        <th className="py-2.5 px-4">ইনভয়েস নং ও তারিখ</th>
                        <th className="py-2.5 px-3">ওষুধের বিবরণ</th>
                        <th className="py-2.5 px-3 text-right">মোট টিপি (৳)</th>
                        <th className="py-2.5 px-3 text-right">মোট ভ্যাট (৳)</th>
                        <th className="py-2.5 px-3 text-right">মোট ক্রয় (৳)</th>
                        <th className="py-2.5 px-3 text-right">পরিশোধ (৳)</th>
                        <th className="py-2.5 px-3 text-right">বাকি ও সমন্বয় (৳)</th>
                        <th className="py-2.5 px-4 text-right">অ্যাকশন</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-emerald-800/40 text-sm">
                      {purchaseFoldersData.activeFolder.invoices.map((tx) => {
                        const parts = getPurchaseFinancialParts(tx);
                        return (
                          <tr key={tx.id} className="hover:bg-[#153D32]/35 transition-colors">
                            <td className="py-2.5 px-4 font-mono tabular-nums text-xs">
                              <button
                                type="button"
                                onClick={() => {
                                  setInvoicePrintWithPrice(true);
                                  setPreviewInvoice(tx);
                                }}
                                className="font-bold text-sky-300 hover:underline cursor-pointer text-left"
                              >
                                {tx.invoiceNo}
                              </button>
                              <div className="text-emerald-300/75">{tx.dateStr}</div>
                              <div className="text-[10px] text-emerald-300/60">+{tx.totalCount} পিস</div>
                            </td>
                            <td className="py-2.5 px-3 text-xs text-emerald-100 font-mono">
                              <div className="space-y-0.5">
                                {formatTransactionItemsList(tx.itemsSummary).map((line, idx) => (
                                  <div key={idx} className="whitespace-nowrap">
                                    {line}
                                  </div>
                                ))}
                              </div>
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#45EBBE] font-semibold">
                              ৳{parts.totalTp.toFixed(2)}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono tabular-nums text-amber-300 font-semibold">
                              ৳{parts.totalVat.toFixed(2)}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono tabular-nums text-white font-bold">
                              ৳{parts.totalPurchase.toFixed(2)}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#3BE5B9]">
                              ৳{parts.paidAmount.toFixed(2)}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                              {tx.dueAmount > 0 ? (
                                <div className="flex flex-col items-end">
                                  <span className="text-rose-400 font-semibold">৳{tx.dueAmount.toFixed(2)}</span>
                                  <button
                                    type="button"
                                    onClick={() => openPaymentModal(tx)}
                                    className="mt-1 px-2 py-0.5 text-[10px] font-bold text-white bg-rose-600 hover:bg-rose-500 rounded cursor-pointer inline-flex items-center gap-1"
                                  >
                                    <CreditCard className="w-2.5 h-2.5" />
                                    <span>বকেয়া পরিশোধ</span>
                                  </button>
                                </div>
                              ) : (
                                <span className="text-emerald-300/60">৳0.00</span>
                              )}
                              {tx.reconciledIntoInvoiceNo && (
                                <div className="mt-1 flex justify-end">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      openReconciledInvoiceTarget({
                                        txId: tx.reconciledIntoTxId,
                                        invoiceNo: tx.reconciledIntoInvoiceNo,
                                      })
                                    }
                                    className="px-1.5 py-0.5 text-[9.5px] font-sans font-bold text-sky-200 bg-sky-950/70 hover:bg-sky-900/90 border border-sky-600/70 rounded whitespace-nowrap inline-flex items-center gap-1 cursor-pointer underline"
                                    title="ক্লিক করে সমন্বয় করা ইনভয়েসটিতে যান"
                                  >
                                    <span>সমন্বয়: {tx.reconciledIntoInvoiceNo}</span>
                                    <ExternalLink className="w-2.5 h-2.5 shrink-0" />
                                  </button>
                                </div>
                              )}
                              {tx.reconciledFromInvoices && tx.reconciledFromInvoices.length > 0 && (
                                <div className="mt-1 flex flex-wrap justify-end gap-1">
                                  {tx.reconciledFromInvoices.map((r) => (
                                    <button
                                      key={r.txId || r.invoiceNo}
                                      type="button"
                                      onClick={() =>
                                        openReconciledInvoiceTarget({
                                          txId: r.txId,
                                          invoiceNo: r.invoiceNo,
                                        })
                                      }
                                      className="px-1.5 py-0.5 text-[9.5px] font-sans font-bold text-[#45EBBE] bg-[#153D32] hover:bg-[#1B4E40] border border-emerald-600/70 rounded whitespace-nowrap inline-flex items-center gap-1 cursor-pointer underline"
                                      title={`ক্লিক করে ${r.invoiceNo} ইনভয়েসে যান`}
                                    >
                                      <span>পূর্বের: {r.invoiceNo}</span>
                                      <ExternalLink className="w-2.5 h-2.5 shrink-0" />
                                    </button>
                                  ))}
                                </div>
                              )}
                            </td>
                            <td className="py-2.5 px-4 text-right">
                              <div className="flex items-center justify-end gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setInvoicePrintWithPrice(true);
                                    setPreviewInvoice(tx);
                                  }}
                                  className="px-2.5 py-1 text-xs font-semibold rounded text-sky-200 bg-sky-950/60 hover:bg-sky-900/70 border border-sky-700/60 inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
                                >
                                  <FileText className="w-3.5 h-3.5" />
                                  <span>ক্রয় ইনভয়েস</span>
                                </button>
                                {onCreatePurchaseReturn && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      const parsed = parseTransactionItemsDetailed(tx.itemsSummary || '', catalog);
                                      const initMap: Record<number, number> = {};
                                      parsed.forEach((p, idx) => {
                                        if (
                                          p.formPrefix !== 'due' &&
                                          !isDueEntryItem({ brandName: p.cleanName || p.brandAndStrength, formPrefix: p.formPrefix })
                                        ) {
                                          initMap[idx] = 0;
                                        }
                                      });
                                      setReturnQtyMap(initMap);
                                      setReturnReason('মেয়াদোত্তীর্ণ / নষ্ট (সাপ্লায়ার ফেরত)');
                                      setReturnMethod(tx.dueAmount > 0 ? 'due' : 'cash');
                                      setReturnTargetTx(tx);
                                    }}
                                    className="px-2 py-1 text-xs font-semibold text-rose-200 bg-rose-950/60 hover:bg-rose-900/70 border border-rose-700/60 rounded inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
                                    title="সাপ্লায়ারকে ক্রয় রিটার্ন (Expired / Damaged Return)"
                                  >
                                    <RotateCcw className="w-3.5 h-3.5" />
                                    <span>রিটার্ন</span>
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => handleEditInvoiceAction(tx)}
                                  className="px-2 py-1 text-xs font-semibold text-amber-200 bg-amber-950/60 hover:bg-amber-900/70 border border-amber-700/60 rounded inline-flex items-center gap-1 cursor-pointer"
                                >
                                  <Edit3 className="w-3.5 h-3.5" />
                                  <span>এডিট</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => onDeleteTransaction(tx)}
                                  className="p-1.5 text-emerald-300/70 hover:text-rose-300 bg-[#0E241E] hover:bg-rose-950/70 border border-emerald-800/50 rounded cursor-pointer"
                                  title="ডিলিট করুন"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                    <tfoot className="bg-[#0E241E] border-t-2 border-emerald-700/60 font-mono tabular-nums text-xs font-extrabold">
                      <tr>
                        <td colSpan={2} className="py-3 px-4 font-sans text-[#45EBBE]">
                          সর্বমোট ({purchaseFoldersData.activeFolder.invoiceCount}টি ইনভয়েস):
                        </td>
                        <td className="py-3 px-3 text-right text-[#45EBBE]">
                          ৳{purchaseFoldersData.activeFolder.totalTp.toFixed(2)}
                        </td>
                        <td className="py-3 px-3 text-right text-amber-300">
                          ৳{purchaseFoldersData.activeFolder.totalVat.toFixed(2)}
                        </td>
                        <td className="py-3 px-3 text-right text-white">
                          ৳{purchaseFoldersData.activeFolder.totalPurchase.toFixed(2)}
                        </td>
                        <td className="py-3 px-3 text-right text-[#3BE5B9]">
                          ৳{purchaseFoldersData.activeFolder.totalPaid.toFixed(2)}
                        </td>
                        <td className="py-3 px-3 text-right text-rose-400">
                          ৳{purchaseFoldersData.activeFolder.totalDue.toFixed(2)}
                        </td>
                        <td />
                      </tr>
                    </tfoot>
                  </table>
                </div>
              </div>
            ) : (
              /* COMPANY PURCHASE FOLDERS GRID */
              <div className="space-y-4">
                {/* Aggregate All-Companies Period Strip */}
                <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
                  <div className="p-3.5 rounded-xl bg-[#112620] border border-sky-700/50">
                    <div className="text-[11px] font-semibold text-sky-200/80">সকল কোম্পানির মোট ক্রয়</div>
                    <div className="text-lg font-extrabold font-mono tabular-nums text-white mt-0.5">
                      ৳{purchaseFoldersData.totals.totalPurchase.toLocaleString('en-BD', { minimumFractionDigits: 2 })}
                    </div>
                  </div>
                  <div className="p-3.5 rounded-xl bg-[#112620] border border-emerald-700/50">
                    <div className="text-[11px] font-semibold text-emerald-200/80">সকল কোম্পানির মোট টিপি (TP)</div>
                    <div className="text-lg font-extrabold font-mono tabular-nums text-[#45EBBE] mt-0.5">
                      ৳{purchaseFoldersData.totals.totalTp.toLocaleString('en-BD', { minimumFractionDigits: 2 })}
                    </div>
                  </div>
                  <div className="p-3.5 rounded-xl bg-[#112620] border border-amber-700/50">
                    <div className="text-[11px] font-semibold text-amber-200/85">সকল কোম্পানির মোট ভ্যাট (VAT)</div>
                    <div className="text-lg font-extrabold font-mono tabular-nums text-amber-300 mt-0.5">
                      ৳{purchaseFoldersData.totals.totalVat.toLocaleString('en-BD', { minimumFractionDigits: 2 })}
                    </div>
                  </div>
                  <div className="p-3.5 rounded-xl bg-[#112620] border border-emerald-800/50">
                    <div className="text-[11px] font-semibold text-emerald-200/80">মোট পরিশোধ</div>
                    <div className="text-lg font-extrabold font-mono tabular-nums text-[#3BE5B9] mt-0.5">
                      ৳{purchaseFoldersData.totals.totalPaid.toLocaleString('en-BD', { minimumFractionDigits: 2 })}
                    </div>
                  </div>
                  <div className="p-3.5 rounded-xl bg-[#112620] border border-rose-800/50">
                    <div className="text-[11px] font-semibold text-rose-200/85">মোট কোম্পানি বাকি</div>
                    <div className="text-lg font-extrabold font-mono tabular-nums text-rose-400 mt-0.5">
                      ৳{purchaseFoldersData.totals.totalDue.toLocaleString('en-BD', { minimumFractionDigits: 2 })}
                    </div>
                  </div>
                </div>

                {purchaseFoldersData.visibleFolders.length === 0 ? (
                  <div className="py-12 px-4 text-center bg-[#112620] border border-emerald-800/50 rounded-xl text-emerald-200/70 text-sm">
                    নির্বাচিত তারিখ বা সার্চে কোনো কোম্পানির ক্রয় ইনভয়েস পাওয়া যায়নি।
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                    {purchaseFoldersData.visibleFolders.map((folder) => (
                      <button
                        key={folder.folderKey}
                        type="button"
                        onClick={() => setSelectedPurchaseFolderKey(folder.folderKey)}
                        className="text-left p-4 rounded-xl bg-[#112620] hover:bg-[#15322A] border border-emerald-800/60 hover:border-[#24CFA4]/70 transition-all cursor-pointer group shadow-xs space-y-3"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <div className="p-2 rounded-xl bg-[#153D32] text-[#45EBBE] group-hover:bg-[#24CFA4] group-hover:text-[#042A21] transition-colors shrink-0">
                              <Folder className="w-5 h-5" />
                            </div>
                            <div className="min-w-0">
                              <div className="font-bold text-white text-sm truncate group-hover:text-[#45EBBE] transition-colors">
                                {folder.displayName}
                              </div>
                              <div className="text-[11px] text-emerald-300/70 font-mono truncate">
                                {folder.phone || 'কোম্পানি / সাপ্লায়ার'} · সর্বশেষ: {folder.latestDateStr}
                              </div>
                            </div>
                          </div>
                          <span className="px-2 py-0.5 text-[10.5px] font-mono font-bold bg-[#0A1915] text-[#45EBBE] border border-emerald-800/60 rounded shrink-0">
                            {folder.invoiceCount}টি চালান
                          </span>
                        </div>

                        <div className="grid grid-cols-3 gap-2 pt-2 border-t border-emerald-800/40 font-mono tabular-nums text-xs">
                          <div>
                            <div className="text-[10px] font-sans text-sky-200/75">মোট ক্রয়</div>
                            <div className="font-bold text-white">৳{formatCleanMoney(folder.totalPurchase)}</div>
                          </div>
                          <div>
                            <div className="text-[10px] font-sans text-emerald-200/75">মোট টিপি</div>
                            <div className="font-bold text-[#45EBBE]">৳{formatCleanMoney(folder.totalTp)}</div>
                          </div>
                          <div>
                            <div className="text-[10px] font-sans text-amber-200/80">মোট ভ্যাট</div>
                            <div className="font-bold text-amber-300">৳{formatCleanMoney(folder.totalVat)}</div>
                          </div>
                        </div>

                        <div className="flex items-center justify-between text-[11px] pt-1 border-t border-emerald-800/30">
                          <span className={folder.totalDue > 0 ? 'font-mono font-bold text-rose-400' : 'text-emerald-300/70'}>
                            {folder.totalDue > 0 ? `বাকি: ৳${formatCleanMoney(folder.totalDue)}` : '✓ সম্পূর্ণ পরিশোধিত'}
                          </span>
                          <span className="font-bold text-[#45EBBE] group-hover:underline">
                            ফোল্ডার খুলুন →
                          </span>
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        ) : (
        <>
        {/* Transactions Table */}
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead className="bg-[#0E241E] border-b border-emerald-800/50">
              <tr className="text-xs font-semibold text-emerald-300/80">
                <th className="py-2.5 px-4">ইনভয়েস নং ও তারিখ</th>
                <th className="py-2.5 px-3">ইনভয়েসের ধরন ও স্টক প্রভাব</th>
                <th className="py-2.5 px-3">কাস্টমার / কোম্পানি</th>
                <th className="py-2.5 px-3">ওষুধের বিবরণ</th>
                <th className="py-2.5 px-3">এন্ট্রি অপারেটর</th>
                <th className="py-2.5 px-3 text-right">মোট বিল (৳)</th>
                <th className="py-2.5 px-3 text-right">নগদ জমা (৳)</th>
                <th className="py-2.5 px-3 text-right">বাকি (৳)</th>
                <th className="py-2.5 px-4 text-right">ইনভয়েস / এডিট / ডিলিট</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-emerald-800/40 text-sm">
              {filteredTransactions.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-12 px-4 text-center text-emerald-200/70">
                    নির্বাচিত ফিল্টারে কোনো ক্রয় বা বিক্রয় ইনভয়েস পাওয়া যায়নি।
                  </td>
                </tr>
              ) : (
                filteredTransactions.slice(0, visibleTxCount).map((tx) => {
                  const isCurrentlyEditingThisRow = editingInvoiceTx?.id === tx.id;
                  const matchedSupplier =
                    tx.txType === 'purchase'
                      ? findMatchingSupplierPharmacy(
                          supplierPharmacies,
                          tx.partyName || tx.partyPhone
                        )
                      : undefined;
                  const txWhatsAppPhone =
                    matchedSupplier?.whatsappNumber ||
                    matchedSupplier?.phone ||
                    tx.partyPhone;
                  return (
                    <tr
                      key={tx.id}
                      className={`transition-colors ${
                        isCurrentlyEditingThisRow
                          ? 'bg-amber-950/50 hover:bg-amber-950/70'
                          : 'hover:bg-[#153D32]/35'
                      }`}
                    >
                      <td className="py-2.5 px-4 font-mono tabular-nums text-xs">
                        <div className="font-semibold text-white">{tx.invoiceNo}</div>
                        <div className="text-emerald-300/75">{tx.dateStr}</div>
                        {isCurrentlyEditingThisRow && (
                          <div className="text-[11px] font-sans font-bold text-amber-300 mt-0.5">
                            উপরে প্যানেলে এডিট হচ্ছে...
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-xs">
                        {tx.txType === 'sale' ? (
                          <div>
                            <span className="font-bold text-[#45EBBE]">বিক্রয় ইনভয়েস</span>
                            <div className="text-[11px] font-mono text-amber-300">
                              স্টক হ্রাস (-{tx.totalCount} পিস)
                            </div>
                          </div>
                        ) : tx.txType === 'sales_return' ? (
                          <div>
                            <span className="font-bold text-rose-300">সেলস রিটার্ন (ক্রেডিট নোট)</span>
                            <div className="text-[11px] font-mono text-[#3BE5B9]">
                              স্টক ফেরত (+{tx.totalCount} পিস)
                            </div>
                          </div>
                        ) : tx.txType === 'purchase' ? (
                          <div>
                            <span className="font-bold text-sky-300">ক্রয় ইনভয়েস</span>
                            <div className="text-[11px] font-mono text-[#3BE5B9]">
                              স্টক বৃদ্ধি (+{tx.totalCount} পিস)
                            </div>
                          </div>
                        ) : tx.txType === 'purchase_return' ? (
                          <div>
                            <span className="font-bold text-orange-300">ক্রয় রিটার্ন (সাপ্লায়ার)</span>
                            <div className="text-[11px] font-mono text-amber-300">
                              স্টক ফেরত (-{tx.totalCount} পিস)
                            </div>
                          </div>
                        ) : dueTxKindMap.get(tx.id) === 'due_payment' ? (
                          <div>
                            <span className="font-bold text-rose-300">বকেয়া পরিশোধ</span>
                            <div className="text-[11px] text-rose-300/80">ক্রয় বকেয়া পরিশোধ</div>
                          </div>
                        ) : (
                          <div>
                            <span className="font-bold text-[#3BE5B9]">বকেয়া আদায়</span>
                            <div className="text-[11px] text-emerald-300/80">বিক্রয় বকেয়া আদায়</div>
                          </div>
                        )}
                        <div className="text-[10px] text-emerald-300/60 uppercase mt-0.5">
                          {tx.paymentMethod}
                        </div>
                      </td>
                      <td className="py-2.5 px-3">
                        {onOpenSupplierLedger &&
                        (tx.txType === 'purchase' ||
                          tx.txType === 'purchase_return' ||
                          dueTxKindMap.get(tx.id) === 'due_payment') ? (
                          <button
                            type="button"
                            onClick={() => onOpenSupplierLedger(stripSupplierDepotSuffix(tx.partyName))}
                            className="font-medium text-white hover:text-[#45EBBE] hover:underline text-xs text-left cursor-pointer"
                            title="ক্লিক করে সাপ্লায়ার খাতায় এই কোম্পানির সব চালান দেখুন"
                          >
                            {tx.partyName}
                          </button>
                        ) : (
                          <div className="font-medium text-white text-xs">{tx.partyName}</div>
                        )}
                        <div className="text-xs text-emerald-300/75 font-mono tabular-nums">
                          {tx.partyPhone}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 text-xs text-emerald-100 font-mono">
                        <div className="space-y-0.5">
                          {formatTransactionItemsList(tx.itemsSummary).map((line, idx) => (
                            <div key={idx} className="whitespace-nowrap">
                              {line}
                            </div>
                          ))}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 text-xs">
                        <div className="font-bold text-white">
                          {tx.staffRole === 'owner' ? 'Owner' : tx.staffName}
                        </div>
                        <div className="text-emerald-300/70">{tx.counterName}</div>
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-white">
                        ৳{tx.grandTotal.toFixed(2)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#3BE5B9] font-medium">
                        ৳{tx.paidAmount.toFixed(2)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                        {tx.dueAmount > 0 ? (
                          <div className="flex flex-col items-end">
                            <span className="text-rose-400 font-semibold">
                              ৳{tx.dueAmount.toFixed(2)}
                            </span>
                            <button
                              type="button"
                              onClick={() => openPaymentModal(tx)}
                              className={`mt-1 px-2 py-0.5 text-[10px] font-bold text-white rounded cursor-pointer whitespace-nowrap flex items-center gap-1 ${
                                tx.txType === 'purchase'
                                  ? 'bg-rose-600 hover:bg-rose-500'
                                  : 'bg-[#24CFA4] hover:bg-[#1EC097] text-[#042A21]'
                              }`}
                              title={
                                tx.txType === 'purchase'
                                  ? 'ক্রয় ইনভয়েসের বকেয়া পরিশোধ করুন (Full বা Partial)'
                                  : 'বিক্রয় ইনভয়েসের বকেয়া আদায় করুন (Full বা Partial)'
                              }
                            >
                              <CreditCard className="w-2.5 h-2.5" />
                              <span>{tx.txType === 'purchase' ? 'বকেয়া পরিশোধ' : 'বকেয়া আদায়'}</span>
                            </button>
                          </div>
                        ) : (
                          <span className="text-emerald-300/60">
                            ৳0.00
                            {tx.reconciledIntoInvoiceNo ? (
                              <span className="ml-1 text-[10px] font-sans font-semibold text-sky-300">
                                (Due বাদ)
                              </span>
                            ) : null}
                          </span>
                        )}
                        {tx.reconciledIntoInvoiceNo && (
                          <div className="mt-1 flex flex-col items-end gap-0.5">
                            <button
                              type="button"
                              onClick={() =>
                                openReconciledInvoiceTarget({
                                  txId: tx.reconciledIntoTxId,
                                  invoiceNo: tx.reconciledIntoInvoiceNo,
                                })
                              }
                              className="px-1.5 py-0.5 text-[9.5px] font-sans font-bold text-sky-200 bg-sky-950/70 hover:bg-sky-900/90 border border-sky-600/70 rounded whitespace-nowrap inline-flex items-center gap-1 cursor-pointer transition-colors"
                              title={`ক্লিক করে সমন্বয় করা ইনভয়েস (${tx.reconciledIntoInvoiceNo}) দেখুন`}
                            >
                              <span>
                                সমন্বয় করা হয়েছে{' '}
                                <span className="font-mono underline">{tx.reconciledIntoInvoiceNo}</span> নাম্বার ইনভয়েস এ
                              </span>
                              <ExternalLink className="w-2.5 h-2.5 shrink-0" />
                            </button>
                            {tx.reconciledDueAmount !== undefined && tx.reconciledDueAmount > 0 && (
                              <span className="text-[9.5px] font-sans text-emerald-300/70">
                                পূর্বের ৳{formatCleanMoney(tx.reconciledDueAmount)} Due বাদ
                              </span>
                            )}
                          </div>
                        )}
                        {tx.reconciledFromInvoices && tx.reconciledFromInvoices.length > 0 && (
                          <div className="mt-1 flex flex-wrap justify-end gap-1">
                            {tx.reconciledFromInvoices.map((r) => (
                              <button
                                key={r.txId || r.invoiceNo}
                                type="button"
                                onClick={() =>
                                  openReconciledInvoiceTarget({
                                    txId: r.txId,
                                    invoiceNo: r.invoiceNo,
                                  })
                                }
                                className="px-1.5 py-0.5 text-[9.5px] font-sans font-bold text-[#45EBBE] bg-[#153D32] hover:bg-[#1B4E40] border border-emerald-600/70 rounded whitespace-nowrap inline-flex items-center gap-1 cursor-pointer transition-colors"
                                title={`ক্লিক করে ${r.invoiceNo} ইনভয়েস দেখুন`}
                              >
                                <span>
                                  পূর্বের সমন্বয়: <span className="font-mono underline">{r.invoiceNo}</span> (৳{formatCleanMoney(r.amount)})
                                </span>
                                <ExternalLink className="w-2.5 h-2.5 shrink-0" />
                              </button>
                            ))}
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-4 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setInvoicePrintWithPrice(true);
                              setPreviewInvoice(tx);
                            }}
                            className={`px-2.5 py-1 text-xs font-semibold rounded transition-colors inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer ${
                              tx.txType === 'purchase'
                                ? 'text-sky-200 bg-sky-950/60 hover:bg-sky-900/70 border border-sky-700/60'
                                : 'text-[#45EBBE] bg-[#153D32] hover:bg-[#1B4E40] border border-emerald-700/60'
                            }`}
                            title="ইনভয়েস দেখুন ও প্রিন্ট করুন"
                          >
                            <FileText className="w-3.5 h-3.5" />
                            {tx.txType === 'purchase'
                              ? 'ক্রয় ইনভয়েস'
                              : tx.txType === 'sale'
                              ? 'বিক্রয় ইনভয়েস'
                              : tx.txType === 'sales_return'
                              ? 'ক্রেডিট নোট'
                              : tx.txType === 'purchase_return'
                              ? 'রিটার্ন চালান'
                              : 'রশিদ'}
                          </button>
                          {tx.txType === 'purchase' && onCreatePurchaseReturn && (
                            <button
                              type="button"
                              onClick={() => {
                                const parsed = parseTransactionItemsDetailed(tx.itemsSummary || '', catalog);
                                const initMap: Record<number, number> = {};
                                parsed.forEach((p, idx) => {
                                  if (
                                    p.formPrefix !== 'due' &&
                                    !isDueEntryItem({ brandName: p.cleanName || p.brandAndStrength, formPrefix: p.formPrefix })
                                  ) {
                                    initMap[idx] = 0;
                                  }
                                });
                                setReturnQtyMap(initMap);
                                setReturnReason('মেয়াদোত্তীর্ণ / নষ্ট (সাপ্লায়ার ফেরত)');
                                setReturnMethod(tx.dueAmount > 0 ? 'due' : 'cash');
                                setReturnTargetTx(tx);
                              }}
                              className="px-2 py-1 text-xs font-semibold text-rose-200 bg-rose-950/60 hover:bg-rose-900/70 border border-rose-700/60 rounded transition-colors inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
                              title="সাপ্লায়ারকে ক্রয় রিটার্ন (Expired / Damaged Return)"
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
                              রিটার্ন
                            </button>
                          )}
                          {tx.txType === 'sale' && onCreateSalesReturn && (
                            <button
                              type="button"
                              onClick={() => {
                                const parsed = parseTransactionItemsDetailed(tx.itemsSummary || '', catalog);
                                const initMap: Record<number, number> = {};
                                parsed.forEach((p, idx) => {
                                  if (
                                    p.formPrefix !== 'due' &&
                                    !isDueEntryItem({ brandName: p.cleanName || p.brandAndStrength, formPrefix: p.formPrefix })
                                  ) {
                                    initMap[idx] = 0;
                                  }
                                });
                                setReturnQtyMap(initMap);
                                setReturnReason('কাস্টমার ফেরত (পণ্য অক্ষত)');
                                setReturnMethod('cash');
                                setReturnTargetTx(tx);
                              }}
                              className="px-2 py-1 text-xs font-semibold text-rose-200 bg-rose-950/60 hover:bg-rose-900/70 border border-rose-700/60 rounded transition-colors inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
                              title="ওষুধ ফেরত ও ক্রেডিট নোট (Sales Return)"
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
                              রিটার্ন
                            </button>
                          )}
                          {tx.txType === 'sale' && (
                            <button
                              type="button"
                              onClick={() => {
                                setInvoicePrintWithPrice(false);
                                setPreviewInvoice(tx);
                              }}
                              className="px-2 py-1 text-xs font-semibold text-amber-200 bg-amber-950/60 hover:bg-amber-900/70 border border-amber-700/60 rounded transition-colors inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
                              title="দাম ছাড়া চালান / ডেলিভারি মেমো দেখুন ও প্রিন্ট করুন"
                            >
                              <FileText className="w-3.5 h-3.5" />
                              দাম ছাড়া
                            </button>
                          )}
                          {tx.prescriptionImageDataUrl && (
                            <button
                              type="button"
                              onClick={() => setPreviewRxPhotoUrl(tx.prescriptionImageDataUrl || null)}
                              className="px-2 py-1 text-xs font-semibold text-emerald-100 bg-[#153D32] hover:bg-[#1B4E40] border border-emerald-600/70 rounded transition-colors inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
                              title="সংযুক্ত প্রেসক্রিপশনের ছবি দেখুন"
                            >
                              <Camera className="w-3.5 h-3.5 text-[#45EBBE]" />
                              Rx ছবি
                            </button>
                          )}
                          {(tx.txType === 'purchase' || tx.txType === 'sale') && (
                            <a
                              href={getWhatsAppShareHref(
                                buildTransactionInvoiceWhatsAppText(tx, catalog, {
                                  shopName: shopProfile.shopName || 'ইকবাল ফার্মেসী',
                                }),
                                txWhatsAppPhone
                              )}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="px-2 py-1 text-xs font-semibold text-white bg-[#25D366] hover:bg-[#1ebe5d] rounded transition-colors inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                              title={
                                txWhatsAppPhone
                                  ? `WhatsApp এ পাঠান (${txWhatsAppPhone})`
                                  : 'WhatsApp এ ইনভয়েস শেয়ার করুন'
                              }
                            >
                              <MessageCircle className="w-3.5 h-3.5" />
                              <span>WhatsApp</span>
                            </a>
                          )}
                          <button
                            type="button"
                            onClick={() => handleEditInvoiceAction(tx)}
                            className="px-2.5 py-1 text-xs font-semibold text-amber-200 bg-amber-950/60 hover:bg-amber-900/70 border border-amber-700/60 rounded transition-colors inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
                            title="নতুন ইনভয়েস তৈরির মতো সম্পূর্ণ এডিট করুন"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                            এডিট
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteTransaction(tx)}
                            className="p-1.5 text-emerald-300/70 hover:text-rose-300 bg-[#0E241E] hover:bg-rose-950/70 border border-emerald-800/50 rounded transition-colors cursor-pointer"
                            title="এন্ট্রি ডিলিট করুন"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {filteredTransactions.length > visibleTxCount && (
          <div className="px-4 sm:px-5 py-3 bg-[#0E241E] border-t border-emerald-800/50 flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs text-emerald-200/75 font-mono tabular-nums">
              প্রদর্শিত হচ্ছে {Math.min(visibleTxCount, filteredTransactions.length)} / {filteredTransactions.length} টি লেনদেন
            </span>
            <button
              type="button"
              onClick={() => setVisibleTxCount((prev) => prev + 40)}
              className="px-4 py-1.5 text-xs font-bold text-[#45EBBE] bg-[#153D32] hover:bg-[#1B4E40] border border-emerald-700/60 rounded-lg transition-colors cursor-pointer"
            >
              আরো ৪০টি দেখুন ({filteredTransactions.length - visibleTxCount} বাকি)
            </button>
          </div>
        )}
        </>
        )}
      </div>

      {/* Edit Transaction Modal */}
      {editingTx && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto overscroll-contain no-print">
          <div className="bg-[#112620] text-emerald-50 border border-emerald-800/60 rounded-xl max-w-lg w-full p-5 sm:p-6 shadow-2xl my-auto max-h-[90dvh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-emerald-800/50">
              <h3 className="text-base font-bold text-white">
                লেনদেন / ইনভয়েস এন্ট্রি এডিট করুন ({editingTx.invoiceNo})
              </h3>
              <button
                type="button"
                onClick={() => setEditingTx(null)}
                className="text-xs font-medium text-emerald-300/75 hover:text-white cursor-pointer"
              >
                বন্ধ করুন ✕
              </button>
            </div>

            <form onSubmit={handleSaveEditTx} className="space-y-3.5 pt-4">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-emerald-200/80 mb-1">
                    তারিখ *
                  </label>
                  <input
                    type="date"
                    required
                    value={editDateStr}
                    onChange={(e) => setEditDateStr(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono bg-[#0A1915] text-white border border-emerald-800/60 rounded-lg focus:outline-none focus:border-[#24CFA4] [color-scheme:dark]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-emerald-200/80 mb-1">
                    পেমেন্ট মাধ্যম
                  </label>
                  <select
                    value={editPaymentMethod}
                    onChange={(e) =>
                      setEditPaymentMethod(e.target.value as Transaction['paymentMethod'])
                    }
                    className="w-full px-3 py-2 text-sm bg-[#0A1915] text-white border border-emerald-800/60 rounded-lg focus:outline-none focus:border-[#24CFA4]"
                  >
                    <option value="cash">নগদ (Cash)</option>
                    <option value="bkash">বিকাশ (bKash)</option>
                    <option value="nagad">নগদ (Nagad)</option>
                    <option value="card">কার্ড (Card)</option>
                    <option value="due">বাকি (Due)</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-emerald-200/80 mb-1">
                    কাস্টমার / কোম্পানির নাম *
                  </label>
                  <input
                    type="text"
                    required
                    value={editPartyName}
                    onChange={(e) => setEditPartyName(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-[#0A1915] text-white border border-emerald-800/60 rounded-lg focus:outline-none focus:border-[#24CFA4]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-emerald-200/80 mb-1">
                    মোবাইল নম্বর *
                  </label>
                  <input
                    type="text"
                    required
                    value={editPartyPhone}
                    onChange={(e) => setEditPartyPhone(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono bg-[#0A1915] text-white border border-emerald-800/60 rounded-lg focus:outline-none focus:border-[#24CFA4]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-emerald-200/80 mb-1">
                  ওষুধ ও আইটেম বিবরণ *
                </label>
                <textarea
                  rows={3}
                  required
                  value={editItemsSummary}
                  onChange={(e) => setEditItemsSummary(e.target.value)}
                  className="w-full px-3 py-2 text-xs font-mono bg-[#0A1915] text-white border border-emerald-800/60 rounded-lg leading-relaxed focus:outline-none focus:border-[#24CFA4]"
                />
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-emerald-200/80 mb-1">
                    মোট বিল (SubTotal ৳) *
                  </label>
                  <input
                    type="number"
                    step="any"
                    min="0"
                    required
                    value={editSubTotal}
                    onChange={(e) => setEditSubTotal(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-[#0A1915] text-white border border-emerald-800/60 rounded-lg focus:outline-none focus:border-[#24CFA4]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-emerald-200/80 mb-1">
                    ডিসকাউন্ট (৳)
                  </label>
                  <input
                    type="number"
                    step="any"
                    min="0"
                    value={editDiscount}
                    onChange={(e) => setEditDiscount(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-[#0A1915] text-white border border-emerald-800/60 rounded-lg focus:outline-none focus:border-[#24CFA4]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-emerald-200/80 mb-1">
                    নগদ জমা (Paid ৳) *
                  </label>
                  <input
                    type="number"
                    step="any"
                    min="0"
                    required
                    value={editPaidAmount}
                    onChange={(e) => setEditPaidAmount(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-[#0A1915] text-white border border-emerald-800/60 rounded-lg focus:outline-none focus:border-[#24CFA4]"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-emerald-800/50">
                <button
                  type="button"
                  onClick={() => setEditingTx(null)}
                  className="px-4 py-2 text-xs font-medium text-emerald-200 bg-[#0E241E] hover:bg-[#153D32] border border-emerald-800/50 rounded-lg cursor-pointer"
                >
                  বাতিল
                </button>
                <button
                  type="submit"
                  disabled={savingEditTx}
                  className="px-4 py-2 text-xs font-extrabold text-[#042A21] bg-[#24CFA4] hover:bg-[#1EC097] rounded-lg cursor-pointer disabled:opacity-50"
                >
                  {savingEditTx ? 'আপডেট হচ্ছে...' : 'পরিবর্তন সংরক্ষণ করুন'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ============================================================================
         A4 SIZE PHARMACY & CLINIC SALES INVOICE (210mm × 297mm)
         - True A4 proportions on screen and standard A4 portrait in print dialog
         - Complete Bangladesh DGDA & Dental clinic header, doctor qualifications & chambers
         - Patient & customer info, vitals/clinical findings, items table, dosage rules
         - Bengali amount in words ("কথায়: ... টাকা মাত্র"), return policy
         - Customer, salesman, doctor signatures with official circular stamp
         ============================================================================ */}
      {previewInvoice && (
        <div
          id="printable-invoice-modal"
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex flex-col items-center p-2 sm:p-4 md:p-6 overflow-y-auto"
        >
          {/* Top Control Toolbar (strictly outside #printable-invoice-receipt so A4 height matches 100%) */}
          <div className="w-full max-w-[210mm] mb-2.5 p-2.5 bg-slate-100 text-slate-900 border border-slate-300 rounded-xl flex flex-wrap items-center justify-between gap-2 no-print shadow-lg shrink-0">
            <div className="flex flex-wrap items-center gap-2">
              {previewInvoice.txType !== 'sale' && (
                <div className="inline-flex rounded-md border border-slate-300 p-0.5 bg-white shadow-2xs text-xs">
                  <button
                    type="button"
                    onClick={() => setInvoicePrintFormat('a4')}
                    className={`px-2 py-1 rounded font-bold cursor-pointer ${
                      invoicePrintFormat === 'a4'
                        ? 'bg-teal-800 text-white'
                        : 'text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    A4 পেপার
                  </button>
                  <button
                    type="button"
                    onClick={() => setInvoicePrintFormat('thermal_58')}
                    className={`px-2 py-1 rounded font-bold cursor-pointer ${
                      invoicePrintFormat === 'thermal_58'
                        ? 'bg-teal-800 text-white'
                        : 'text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    58mm থার্মাল
                  </button>
                  <button
                    type="button"
                    onClick={() => setInvoicePrintFormat('thermal_80')}
                    className={`px-2 py-1 rounded font-bold cursor-pointer ${
                      invoicePrintFormat === 'thermal_80'
                        ? 'bg-teal-800 text-white'
                        : 'text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    80mm থার্মাল
                  </button>
                </div>
              )}

              {previewInvoice.txType === 'sale' && (
                <span className="px-2.5 py-1 rounded-md bg-teal-800 text-white text-xs font-extrabold tracking-tight">
                  📄 A4 সিঙ্গেল-পেজ বিক্রয় ইনভয়েস (১ পেজ অটো-ফিট)
                </span>
              )}

              {(previewInvoice.txType === 'sale' || previewInvoice.txType === 'sales_return') && (
                <div className="inline-flex rounded-md border border-slate-300 p-0.5 bg-white shadow-2xs">
                  <button
                    type="button"
                    onClick={() => setInvoicePrintWithPrice(true)}
                    className={`px-2.5 py-1 text-xs font-bold rounded cursor-pointer transition-colors ${
                      invoicePrintWithPrice
                        ? 'bg-teal-700 text-white shadow-xs'
                        : 'text-slate-700 hover:text-slate-900'
                    }`}
                  >
                    ✓ দাম সহ মেমো
                  </button>
                  <button
                    type="button"
                    onClick={() => setInvoicePrintWithPrice(false)}
                    className={`px-2.5 py-1 text-xs font-bold rounded cursor-pointer transition-colors ${
                      !invoicePrintWithPrice
                        ? 'bg-amber-600 text-white shadow-xs'
                        : 'text-slate-700 hover:text-slate-900'
                    }`}
                  >
                    ✓ দাম ছাড়া মেমো
                  </button>
                </div>
              )}
            </div>

            {(previewInvoice.txType === 'sale' || previewInvoice.txType === 'sales_return') && (
              <div className="flex flex-wrap items-center gap-1.5 text-xs">
                <span className="font-bold text-slate-700">সিল / শাখা:</span>
                <div className="inline-flex rounded-md border border-slate-300 p-0.5 bg-white shadow-2xs">
                  <button
                    type="button"
                    onClick={() => setActiveInvoiceSeal('iqbal_pharmacy')}
                    className={`px-2 py-0.5 text-xs font-bold rounded cursor-pointer transition-colors ${
                      activeInvoiceSeal === 'iqbal_pharmacy'
                        ? 'bg-teal-700 text-white shadow-xs'
                        : 'text-slate-700 hover:text-slate-900'
                    }`}
                  >
                    🏢 ১. ইকবাল ফার্মেসী
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveInvoiceSeal('dental_care_1')}
                    className={`px-2 py-0.5 text-xs font-bold rounded cursor-pointer transition-colors ${
                      activeInvoiceSeal === 'dental_care_1'
                        ? 'bg-blue-800 text-white shadow-xs'
                        : 'text-slate-700 hover:text-slate-900'
                    }`}
                  >
                    🦷 ২. ডেন্টাল কেয়ার-১
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveInvoiceSeal('dental_care_2')}
                    className={`px-2 py-0.5 text-xs font-bold rounded cursor-pointer transition-colors ${
                      activeInvoiceSeal === 'dental_care_2'
                        ? 'bg-indigo-800 text-white shadow-xs'
                        : 'text-slate-700 hover:text-slate-900'
                    }`}
                  >
                    🦷 ৩. ডেন্টাল কেয়ার-২
                  </button>
                </div>
              </div>
            )}

            <div className="flex items-center gap-2">
              {previewInvoice.prescriptionImageDataUrl && (
                <button
                  type="button"
                  onClick={() => setPreviewRxPhotoUrl(previewInvoice.prescriptionImageDataUrl || null)}
                  className="px-3 py-1 text-xs font-bold text-teal-900 bg-teal-50 hover:bg-teal-100 border border-teal-300 rounded-md flex items-center gap-1.5 cursor-pointer shadow-2xs"
                >
                  <Eye className="w-3.5 h-3.5" />
                  <span>প্রেসক্রিপশন ছবি</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setInvoicePrintFormat('a4');
                  setTimeout(() => window.print(), 60);
                }}
                className="px-3.5 py-1 text-xs font-bold text-white bg-teal-700 hover:bg-teal-800 rounded-md flex items-center gap-1.5 cursor-pointer shadow-xs"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>A4 প্রিন্ট করুন</span>
              </button>
              <button
                type="button"
                onClick={() => setPreviewInvoice(null)}
                className="px-3 py-1 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-200 border border-slate-300 rounded-md cursor-pointer"
              >
                বন্ধ
              </button>
            </div>
          </div>

          {invoicePrintFormat !== 'a4' ? (
            <div
              id="printable-invoice-receipt"
              data-print-format={invoicePrintFormat}
              className={`bg-white border border-slate-300 rounded-lg shadow-2xl my-2 text-slate-900 font-mono print:border-none print:shadow-none print:my-0 mx-auto ${
                invoicePrintFormat === 'thermal_58'
                  ? 'w-full max-w-[230px] p-2.5 text-[10px]'
                  : 'w-full max-w-[310px] p-3 text-[11px]'
              }`}
            >
              <div className="text-center border-b border-dashed border-slate-400 pb-1.5 mb-1.5 space-y-0.5">
                <div className="font-black text-xs uppercase tracking-tight">
                  {shopProfile.customInvoiceSettings?.invoiceTitle || shopProfile.shopName || 'ইকবাল ফার্মেসী'}
                </div>
                <div className="text-[9px] leading-tight text-slate-700">
                  {shopProfile.customInvoiceSettings?.address || shopProfile.address || 'নতুনহাট, চন্দ্রগঞ্জ, লক্ষ্মীপুর'}
                </div>
                <div className="text-[9px] text-slate-700">
                  Tel: {shopProfile.customInvoiceSettings?.phone || shopProfile.phone || '01812-358839'}
                </div>
              </div>

              <div className="space-y-0.5 border-b border-dashed border-slate-400 pb-1.5 mb-1.5 text-[9.5px]">
                <div className="flex justify-between">
                  <span>Inv:</span>
                  <span className="font-bold">{previewInvoice.invoiceNo}</span>
                </div>
                <div className="flex justify-between">
                  <span>Date:</span>
                  <span>{previewInvoice.dateStr}</span>
                </div>
                <div className="flex justify-between">
                  <span>Party:</span>
                  <span className="truncate max-w-[140px]">{previewInvoice.partyName || 'Walk-in'}</span>
                </div>
                {previewInvoice.paymentRefTxId && (
                  <div className="flex justify-between">
                    <span>TxID:</span>
                    <span className="font-bold">{previewInvoice.paymentRefTxId}</span>
                  </div>
                )}
              </div>

              <div className="border-b border-dashed border-slate-400 pb-1.5 mb-1.5 space-y-1">
                {parsedPreviewItems.map((pItem, idx) => (
                  <div key={idx} className="leading-tight">
                    <div className="font-bold truncate">
                      {idx + 1}. {pItem.cleanName || pItem.brandAndStrength}
                    </div>
                    <div className="flex justify-between text-[9px] text-slate-700">
                      <span>
                        {pItem.qty} × ৳{formatCleanMoney(pItem.unitPrice)}
                      </span>
                      <span className="font-bold text-slate-900">
                        ৳{formatCleanMoney(pItem.lineTotal)}
                      </span>
                    </div>
                  </div>
                ))}
              </div>

              <div className="space-y-0.5 text-[10px] border-b border-dashed border-slate-400 pb-1.5 mb-2">
                <div className="flex justify-between">
                  <span>Sub-total:</span>
                  <span>৳{previewInvoice.subTotal.toFixed(2)}</span>
                </div>
                {previewInvoice.discount > 0 && (
                  <div className="flex justify-between">
                    <span>Discount:</span>
                    <span>-৳{previewInvoice.discount.toFixed(2)}</span>
                  </div>
                )}
                <div className="flex justify-between font-black text-xs pt-0.5 border-t border-slate-300">
                  <span>TOTAL:</span>
                  <span>৳{previewInvoice.grandTotal.toFixed(2)}</span>
                </div>
                <div className="flex justify-between">
                  <span>Paid ({previewInvoice.paymentMethod.toUpperCase()}):</span>
                  <span>৳{previewInvoice.paidAmount.toFixed(2)}</span>
                </div>
                {previewInvoice.dueAmount > 0 && (
                  <div className="flex justify-between font-bold">
                    <span>DUE:</span>
                    <span>৳{previewInvoice.dueAmount.toFixed(2)}</span>
                  </div>
                )}
              </div>

              <div className="flex flex-col items-center justify-center text-center pt-1">
                <InvoiceVerificationQrCode
                  invoice={previewInvoice}
                  isDense={true}
                  showPrice={invoicePrintWithPrice}
                />
                <div className="text-[8.5px] text-slate-600 mt-1">
                  ধন্যবাদ · সুস্থ থাকুন
                </div>
              </div>
            </div>
          ) : (
            <div ref={a4ViewportRef} className="w-full max-w-[210mm] flex justify-center shrink-0">
              <div
                className="a4-screen-scale-box shadow-2xl rounded-sm overflow-hidden bg-white print:shadow-none print:rounded-none"
                style={{
                  width: `${Math.round(793.7 * screenPreviewScale)}px`,
                  height: `${Math.round(1120.6 * screenPreviewScale)}px`,
                }}
              >
                <div
                  id="printable-invoice-receipt"
                  ref={a4SheetRef}
                  data-print-format="a4"
                  className="bg-white text-slate-900 font-sans relative overflow-hidden"
                  style={{
                    width: '210mm',
                    height: '296.5mm',
                    transform: screenPreviewScale < 0.999 ? `scale(${screenPreviewScale})` : 'none',
                    transformOrigin: 'top left',
                  }}
                >
                  {(() => {
                    const previewItemCount = parsedPreviewItems.length;
                    const isSplitTwoCol = previewInvoice.txType !== 'purchase' && previewItemCount >= 20;
                    const isSparse = previewItemCount <= 5;
                    const isMicro = previewItemCount >= 14;
                    const isUltraCompact = previewItemCount >= 9 && previewItemCount < 14;
                    const isCompact = previewItemCount >= 6 && previewItemCount < 9;
                    const isDense = isMicro || isUltraCompact || isCompact;

                    const customSettings = shopProfile.customInvoiceSettings;
                    const activeBranch = shopProfile.branches?.find((b) => b.id === shopProfile.activeBranchId) || shopProfile.branches?.[0];
                    const defaultTitle = customSettings?.invoiceTitle || activeBranch?.name || shopProfile.shopName || 'ইকবাল ফার্মেসী';
                    const defaultLocation = customSettings?.address || activeBranch?.address || shopProfile.address || 'নতুনহাট, চন্দ্রগঞ্জ, লক্ষ্মীপুর';

                    const currentSeal = activeInvoiceSeal || previewInvoice.selectedSeal || 'iqbal_pharmacy';
                    const sealMap: Record<string, { title: string; location: string }> = {
                      iqbal_pharmacy: {
                        title: defaultTitle,
                        location: defaultLocation,
                      },
                      dental_care_1: {
                        title: 'ইকবাল ডেন্টাল কেয়ার-১',
                        location: 'নতুনহাট, চন্দ্রগঞ্জ, লক্ষ্মীপুর',
                      },
                      dental_care_2: {
                        title: 'ইকবাল ডেন্টাল কেয়ার-২ (ওদারহাট ডেন্টাল কেয়ার)',
                        location: 'উদয় সাধুরহাট,পশ্চিম বাজার, পানা মিয়া স্কুল গেইট (ইউনিয়ন পরিষদ রোড), সদর,নোয়াখালী।',
                      },
                    };
                    if (shopProfile.branches) {
                      for (const b of shopProfile.branches) {
                        sealMap[b.id] = { title: b.name, location: b.address || defaultLocation };
                      }
                    }
                    const sealConfig = sealMap[currentSeal] || { title: defaultTitle, location: defaultLocation };
                    const sealDimensions = isMicro ? 'w-16 h-16' : isUltraCompact ? 'w-18 h-18' : isCompact ? 'w-20 h-20' : 'w-22 h-22';
                    const showInvoicePrice = previewInvoice.txType !== 'sale' || invoicePrintWithPrice;

                    const renderSaleTableSlice = (
                      itemsSlice: typeof parsedPreviewItems,
                      startIdx: number,
                      twoColMode: boolean
                    ) => (
                      <div className="border border-slate-300 rounded overflow-hidden bg-white">
                        <table
                          className={`w-full text-left border-collapse font-mono ${
                            twoColMode
                              ? 'text-[9px] leading-tight'
                              : isMicro
                              ? 'text-[9.5px] leading-tight'
                              : isUltraCompact
                              ? 'text-[10px] leading-tight'
                              : isCompact
                              ? 'text-[11px]'
                              : 'text-xs'
                          }`}
                        >
                          <thead
                            className={
                              previewInvoice.txType === 'sale' && !invoicePrintWithPrice
                                ? 'bg-amber-100/80 border-b-2 border-slate-300 text-amber-950 font-sans'
                                : 'bg-teal-100/80 border-b-2 border-slate-300 text-teal-950 font-sans'
                            }
                          >
                            <tr>
                              <th className={`text-center ${twoColMode ? 'w-5 py-0.5 px-0.5' : `w-8 ${isDense ? 'py-1 px-1' : 'py-1.5 px-2'}`}`}>
                                #
                              </th>
                              <th className={twoColMode ? 'py-0.5 px-1' : isDense ? 'py-1 px-1.5' : 'py-1.5 px-2.5'}>
                                ওষুধ ও নির্দেশনা
                              </th>
                              {!twoColMode && (
                                <th className={`text-center w-24 ${isDense ? 'py-1 px-1' : 'py-1.5 px-1.5'}`}>
                                  ডোজ ও নিয়ম
                                </th>
                              )}
                              {showInvoicePrice && (
                                <th className={`text-center ${twoColMode ? 'w-11 py-0.5 px-0.5' : `w-20 ${isDense ? 'py-1 px-1' : 'py-1.5 px-1.5'}`}`}>
                                  {twoColMode ? 'দর' : 'একক দর (৳)'}
                                </th>
                              )}
                              <th className={`text-center ${twoColMode ? 'w-9 py-0.5 px-0.5' : `w-16 ${isDense ? 'py-1 px-1' : 'py-1.5 px-1.5'}`}`}>
                                {twoColMode ? 'পরি.' : 'পরিমাণ'}
                              </th>
                              {showInvoicePrice && (
                                <th className={`text-right ${twoColMode ? 'w-12 py-0.5 px-1' : `w-24 ${isDense ? 'py-1 px-1.5' : 'py-1.5 px-2'}`}`}>
                                  {twoColMode ? 'মোট' : 'মোট টাকা (৳)'}
                                </th>
                              )}
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-200 bg-white">
                            {itemsSlice.map((pItem, localIdx) => {
                              const absIdx = startIdx + localIdx;
                              const isDueRow =
                                pItem.formPrefix === 'due' ||
                                isDueEntryItem({
                                  brandName: pItem.cleanName || pItem.brandAndStrength,
                                  formPrefix: pItem.formPrefix,
                                });
                              const doseText = pItem.dosageInstruction
                                ? pItem.dosageInstruction
                                : pItem.rawLine.includes('{')
                                ? pItem.rawLine.split('{')[1]?.replace('}', '')
                                : '';
                              return (
                                <tr key={absIdx} className={absIdx % 2 === 1 ? 'bg-slate-50/70' : 'bg-white'}>
                                  <td
                                    className={`text-center font-bold text-slate-600 ${
                                      twoColMode
                                        ? 'py-0.5 px-0.5'
                                        : isSparse
                                        ? 'py-2 px-1.5'
                                        : isDense
                                        ? 'py-0.5 px-1'
                                        : 'py-1.5 px-1.5'
                                    }`}
                                  >
                                    {absIdx + 1}
                                  </td>
                                  <td
                                    className={`text-slate-900 ${
                                      twoColMode
                                        ? 'py-0.5 px-1'
                                        : isSparse
                                        ? 'py-2 px-2.5'
                                        : isDense
                                        ? 'py-0.5 px-1.5'
                                        : 'py-1.5 px-2.5'
                                    }`}
                                  >
                                    {isDueRow ? (
                                      <div className={`font-bold text-slate-900 font-sans ${twoColMode ? 'text-[9px]' : isDense ? 'text-[10px]' : 'text-xs'}`}>
                                        {pItem.cleanName || 'Due'}
                                      </div>
                                    ) : (
                                      <div>
                                        <div
                                          className={`font-bold text-slate-900 font-sans leading-tight ${
                                            twoColMode ? 'text-[9px]' : isDense ? 'text-[10px]' : 'text-[13px]'
                                          }`}
                                        >
                                          {pItem.formPrefix
                                            ? `${pItem.formPrefix.charAt(0).toUpperCase() + pItem.formPrefix.slice(1)}. `
                                            : ''}
                                          {pItem.cleanName || pItem.brandAndStrength}
                                          {twoColMode && doseText && (
                                            <span className="ml-1 inline-block font-mono font-bold text-red-600 bg-rose-50 border border-rose-200 rounded px-1 text-[8px]">
                                              {doseText}
                                            </span>
                                          )}
                                        </div>
                                        {pItem.tailText && !pItem.dosageInstruction && (
                                          <div className="text-[8.5px] text-slate-500 font-sans leading-tight">
                                            {pItem.tailText}
                                          </div>
                                        )}
                                      </div>
                                    )}
                                  </td>
                                  {!twoColMode && (
                                    <td className={`text-center ${isSparse ? 'py-2 px-1' : isDense ? 'py-0.5 px-1' : 'py-1.5 px-1'}`}>
                                      {isDueRow ? null : doseText ? (
                                        <span
                                          className={`inline-block font-mono font-bold text-red-600 bg-rose-50 border border-rose-200 rounded ${
                                            isDense ? 'px-1 py-0 text-[9px]' : 'px-1.5 py-0.5 text-[10px]'
                                          }`}
                                        >
                                          {doseText}
                                        </span>
                                      ) : (
                                        <span className="text-slate-400 font-sans text-[9.5px]">নিয়মিত</span>
                                      )}
                                    </td>
                                  )}
                                  {showInvoicePrice && (
                                    <td
                                      className={`text-center text-slate-700 ${
                                        twoColMode ? 'py-0.5 px-0.5' : isSparse ? 'py-2 px-1' : isDense ? 'py-0.5 px-1' : 'py-1.5 px-1'
                                      }`}
                                    >
                                      {isDueRow ? null : (
                                        <div>
                                          <div>৳{formatCleanMoney(pItem.unitPrice)}</div>
                                          {!twoColMode && pItem.vatAmount && pItem.vatAmount > 0 ? (
                                            <div className="text-[8px] font-mono text-amber-800 font-semibold">
                                              +ভ্যাট ৳{pItem.vatAmount.toFixed(2)}
                                            </div>
                                          ) : null}
                                        </div>
                                      )}
                                    </td>
                                  )}
                                  <td
                                    className={`text-center font-bold text-slate-900 ${
                                      twoColMode ? 'py-0.5 px-0.5' : isSparse ? 'py-2 px-1' : isDense ? 'py-0.5 px-1' : 'py-1.5 px-1'
                                    }`}
                                  >
                                    {isDueRow ? null : (
                                      <span>{twoColMode ? pItem.qty : `${pItem.qty} পিস`}</span>
                                    )}
                                  </td>
                                  {showInvoicePrice && (
                                    <td
                                      className={`text-right font-bold text-slate-900 ${
                                        twoColMode ? 'py-0.5 px-1' : isSparse ? 'py-2 px-2' : isDense ? 'py-0.5 px-1.5' : 'py-1.5 px-2'
                                      }`}
                                    >
                                      ৳{formatCleanMoney(pItem.lineTotal)}
                                    </td>
                                  )}
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    );

                    const splitMid = Math.ceil(parsedPreviewItems.length / 2);

                    return (
                      <div
                        id="a4-invoice-inner"
                        ref={a4InnerRef}
                        className="absolute top-0 left-0 bg-white text-slate-900 flex flex-col justify-between box-border overflow-hidden"
                        style={{
                          width: `${a4Fit.widthPx}px`,
                          minHeight: `${a4Fit.heightPx}px`,
                          height: `${a4Fit.heightPx}px`,
                          transform: a4Fit.scale < 0.999 ? `scale(${a4Fit.scale})` : 'none',
                          transformOrigin: 'top left',
                        }}
                      >
                        {/* 1. HEADER SECTION (Shrink-0) */}
                        <div className="shrink-0">
                          {previewInvoice.txType === 'purchase' ? (
                            <div className="border-b-2 border-indigo-900 px-3.5 pt-2.5 pb-2 bg-white">
                              <div className="flex flex-row items-stretch justify-between gap-3">
                                {/* Left: Pharmacy B2B Header */}
                                <div className="text-left space-y-0.5 w-[55%] flex items-start gap-2.5">
                                  {customSettings?.logoImageDataUrl && (
                                    <img
                                      src={customSettings.logoImageDataUrl}
                                      alt="Shop Logo"
                                      className="w-12 h-12 object-contain rounded border border-indigo-200 bg-white p-0.5 shrink-0"
                                    />
                                  )}
                                  <div>
                                    <div className="flex items-center gap-1.5 mb-0.5">
                                      <span className="px-1.5 py-0.5 text-[9px] font-extrabold uppercase bg-indigo-900 text-white rounded tracking-wider">
                                        ক্রয় চালান / B2B INVOICE
                                      </span>
                                      <span className="text-[9.5px] font-bold text-indigo-700 font-mono">
                                        স্টক বৃদ্ধি ভাউচার
                                      </span>
                                    </div>
                                    <h3 className="font-black text-indigo-950 tracking-tight text-xl leading-tight">
                                      {customSettings?.invoiceTitle || activeBranch?.name || shopProfile.shopName || 'ইকবাল ফার্মেসী (IQBAL PHARMACY)'}
                                    </h3>
                                    <div className="font-semibold text-slate-800 leading-snug space-y-0.5 text-[10px]">
                                      <div className="font-bold text-indigo-900">
                                        {customSettings?.tagline || 'ঔষধ ও সার্জিক্যাল পণ্য ক্রয় ও স্টক ইনভয়েস (Stock-In Receipt)'}
                                      </div>
                                      <div className="text-slate-700 font-medium">
                                        ড্রাগ লাইসেন্স নং:{' '}
                                        <strong className="font-mono text-slate-900">
                                          {customSettings?.licenseNo || activeBranch?.drugLicenseNo || shopProfile.licenseNo || 'DGDA-12904 / নোয়াখালী-লক্ষ্মীপুর'}
                                        </strong>
                                      </div>
                                      <div className="text-slate-600">
                                        ঠিকানা: {customSettings?.address || activeBranch?.address || shopProfile.address || 'নতুনহাট, চন্দ্রগঞ্জ, লক্ষ্মীপুর'} · মোবাইল:{' '}
                                        {customSettings?.phone || activeBranch?.phone || shopProfile.phone || '01812-358839, 01315645076'}
                                      </div>
                                    </div>
                                  </div>
                                </div>

                                {/* Right: Supplier & Challan Badge Box */}
                                <div className="bg-gradient-to-br from-indigo-900 to-slate-900 text-white rounded-md flex-1 p-2.5 text-[10.5px] space-y-1 shadow-xs">
                                  <div className="flex items-center justify-between border-b border-indigo-700/60 pb-1">
                                    <span className="font-bold text-amber-300">
                                      🏢 কোম্পানি ডিপো / সরবরাহকারী মেমো
                                    </span>
                                    <span className="font-mono text-[9.5px] bg-indigo-800 text-indigo-100 px-1.5 py-0.2 rounded font-bold">
                                      B2B BILL
                                    </span>
                                  </div>
                                  <div className="space-y-1 leading-tight">
                                    <div className="flex justify-between items-center">
                                      <span className="text-slate-300">সরবরাহকারী কোম্পানি:</span>
                                      <span className="font-bold text-amber-200 truncate max-w-[180px]">
                                        {previewInvoice.partyName || 'ফার্মা কোম্পানি ডিপো'}
                                      </span>
                                    </div>
                                    <div className="flex justify-between items-center">
                                      <span className="text-slate-300">চালান / ইনভয়েস নং:</span>
                                      <span className="font-mono font-bold text-white">
                                        {previewInvoice.invoiceNo}
                                      </span>
                                    </div>
                                    <div className="flex justify-between items-center">
                                      <span className="text-slate-300">তারিখ ও সময়:</span>
                                      <span className="font-mono text-slate-200">
                                        {previewInvoice.dateStr || getTodayDateStr()}
                                      </span>
                                    </div>
                                  </div>
                                </div>
                              </div>

                              <div className="bg-indigo-50/90 border border-indigo-200 rounded-md p-2 mt-2 grid grid-cols-4 gap-2 text-[10.5px]">
                                <div className="space-y-0.5">
                                  <span className="text-slate-500 text-[9px] block font-semibold">সরবরাহকারী (Supplier):</span>
                                  <span className="font-bold text-indigo-950 block truncate text-xs">
                                    {previewInvoice.partyName || 'কোম্পানি ডিপো'}
                                  </span>
                                  <span className="text-slate-600 text-[9px] block font-mono">
                                    ফোন: {previewInvoice.partyPhone || 'N/A'}
                                  </span>
                                </div>
                                <div className="space-y-0.5">
                                  <span className="text-slate-500 text-[9px] block font-semibold">ইনভয়েস ধরন:</span>
                                  <span className="font-bold text-slate-900 block text-xs">প্রডাক্ট ক্রয় ও স্টক ইন</span>
                                  <span className="text-emerald-700 font-bold text-[9px] block">✅ সেন্ট্রাল স্টকে যুক্ত</span>
                                </div>
                                <div className="space-y-0.5">
                                  <span className="text-slate-500 text-[9px] block font-semibold">চালান নং ও তারিখ:</span>
                                  <span className="font-mono font-bold text-slate-900 block text-xs">{previewInvoice.invoiceNo}</span>
                                  <span className="text-slate-500 text-[9px] block font-mono">
                                    তারিখ: {previewInvoice.dateStr || getTodayDateStr()}
                                  </span>
                                </div>
                                <div className="space-y-0.5">
                                  <span className="text-slate-500 text-[9px] block font-semibold">গ্রহণকারী ও পেমেন্ট:</span>
                                  <span className="font-semibold text-slate-800 block text-[10.5px]">
                                    {previewInvoice.staffRole === 'owner' ? 'Owner / Pharmacist' : previewInvoice.staffName || 'Staff'}
                                  </span>
                                  <span className="font-mono font-bold text-emerald-800 block text-[10.5px]">
                                    {previewInvoice.paymentMethod.toUpperCase()} ·{' '}
                                    <span className={previewInvoice.dueAmount > 0 ? 'text-red-600' : 'text-emerald-700'}>
                                      {previewInvoice.dueAmount > 0 ? 'কোম্পানি বাকি (DUE)' : 'পরিশোধিত (PAID)'}
                                    </span>
                                  </span>
                                </div>
                              </div>
                            </div>
                          ) : (
                            <>
                              {/* Top Full-Width Teal Accent Bar */}
                              <div className="h-1.5 bg-gradient-to-r from-[#1b6b57] via-[#2a6d70] to-[#1b6b57]" />
                              <div className="flex flex-row items-stretch justify-between gap-3 bg-white px-3.5 pt-2 pb-2">
                                {/* Left Doctor / Pharmacist Info */}
                                <div className="text-left space-y-0.5 w-[44%] flex items-start gap-2.5">
                                  {customSettings?.logoImageDataUrl && (
                                    <img
                                      src={customSettings.logoImageDataUrl}
                                      alt="Shop Logo"
                                      className="w-12 h-12 object-contain rounded border border-teal-200 bg-white p-0.5 shrink-0"
                                    />
                                  )}
                                  <div className="flex-1 min-w-0">
                                    <div className="border-t-2 border-[#2a6d70] pt-0.5">
                                      <h3 className="font-black text-[#8b1538] tracking-tight leading-tight text-lg">
                                        {customSettings?.invoiceTitle || 'ডেন্টিস্ট: ইকবাল মাহমুদ'}
                                      </h3>
                                    </div>
                                    <div className="font-semibold text-slate-800 leading-snug space-y-0.5 text-[10px]">
                                      <div className="font-bold text-slate-900">
                                        {customSettings?.tagline || 'ডি.এম.টি.ডি (ডেন্টাল) · এস.ডি.এম.এস (ঢাকা) · এস.ডি.এস.পি (ঢাকা)'}
                                      </div>
                                      <div className="text-[#1b6b57] font-extrabold">
                                        ফার্মাসিস্ট: {sealConfig.title}
                                      </div>
                                      <div className="text-slate-800 font-semibold">
                                        ওরাল এন্ড ডেন্টাল টেকনোলজিষ্ট
                                      </div>
                                      <div className="font-mono font-black text-[#8b1538] text-[10.5px]">
                                        মোবাইল: {customSettings?.phone || activeBranch?.phone || shopProfile.phone || '01812-358839, 01315645076'}
                                      </div>
                                    </div>
                                  </div>
                                </div>

                                {/* Right 2-Chamber Dark Teal Box */}
                                <div className="bg-[#2a6d70] text-white rounded-md flex-1 p-2 space-y-1 shadow-xs">
                                  <div className="text-center font-extrabold text-[11px] text-teal-100 border-b border-teal-400/40 pb-0.5">
                                    চেম্বার:
                                  </div>
                                  <div className="grid grid-cols-2 gap-2 text-[9.5px] leading-tight">
                                    <div className="border-r border-teal-400/40 pr-2">
                                      <div className="font-bold text-white text-[10.5px]">ইকবাল ডেন্টাল কেয়ার-২</div>
                                      <div className="text-[9px] text-teal-100">(ওদারহাট ডেন্টাল কেয়ার)</div>
                                      <div className="mt-0.5 text-teal-50/90 text-[8.5px] leading-snug">
                                        উদয় সাধুরহাট, পশ্চিম বাজার, পানা মিয়া স্কুল গেইট (ইউনিয়ন পরিষদ রোড), সদর, নোয়াখালী।
                                      </div>
                                    </div>
                                    <div className="pl-0.5">
                                      <div className="font-bold text-white text-[10.5px]">ইকবাল ডেন্টাল কেয়ার-১</div>
                                      <div className="mt-0.5 text-teal-50/90 text-[9px] leading-snug">
                                        নতুনহাট, চন্দ্রগঞ্জ, লক্ষ্মীপুর।
                                      </div>
                                      <div className="mt-1 text-[8.5px] text-teal-100 border-t border-teal-400/40 pt-0.5">
                                        {sealConfig.location}
                                      </div>
                                    </div>
                                  </div>
                                </div>
                              </div>

                              {/* Pink Patient & Invoice Bar */}
                              <div className="bg-[#f4c6de] border-y-2 border-[#df9ec0] px-3.5 py-1.5 text-slate-900 flex items-center justify-between gap-3 text-[11px]">
                                <div className="flex items-center gap-2 min-w-0">
                                  <span className="truncate">
                                    <strong className="italic">Name:</strong>{' '}
                                    <span className="font-bold">{previewInvoice.partyName || 'সাধারণ ক্রেতা'}</span>
                                    {previewInvoice.partyPhone && previewInvoice.partyPhone !== 'N/A' && (
                                      <span className="ml-1 font-mono text-[10px] text-slate-700">
                                        ({previewInvoice.partyPhone})
                                      </span>
                                    )}
                                  </span>
                                </div>
                                <div className="flex items-center gap-3 shrink-0">
                                  <span>
                                    <strong className="italic">Age:</strong>{' '}
                                    <span className="font-semibold">{previewInvoice.patientAge ? `${previewInvoice.patientAge}` : '—'}</span>
                                  </span>
                                  <span>
                                    <strong className="italic">Sex:</strong>{' '}
                                    <span className="font-semibold">
                                      {previewInvoice.patientSex === 'Female'
                                        ? 'Female'
                                        : previewInvoice.patientSex === 'Other'
                                        ? 'Other'
                                        : 'Male'}
                                    </span>
                                  </span>
                                  <span>
                                    <strong className="italic">Date:</strong>{' '}
                                    <span className="font-mono font-bold">{previewInvoice.dateStr || getTodayDateStr()}</span>
                                  </span>
                                  <span className="font-mono text-[10px] px-1.5 py-0.2 bg-white/90 rounded border border-[#d082aa] font-bold">
                                    {previewInvoice.invoiceNo}
                                  </span>
                                  <span
                                    className={`font-mono text-[10px] px-1.5 py-0.5 rounded font-bold ${
                                      previewInvoice.txType === 'sales_return'
                                        ? 'bg-rose-700 text-white'
                                        : previewInvoice.txType === 'sale' && !invoicePrintWithPrice
                                        ? 'bg-amber-700 text-white'
                                        : previewInvoice.dueAmount > 0
                                        ? 'bg-rose-600 text-white'
                                        : previewInvoice.reconciledIntoInvoiceNo
                                        ? 'bg-indigo-700 text-white'
                                        : 'bg-[#1b6b57] text-white'
                                    }`}
                                  >
                                    {previewInvoice.txType === 'sales_return'
                                      ? 'CREDIT NOTE'
                                      : previewInvoice.txType === 'sale' && !invoicePrintWithPrice
                                      ? 'Rx PAD'
                                      : previewInvoice.dueAmount > 0
                                      ? 'DUE'
                                      : previewInvoice.reconciledIntoInvoiceNo
                                      ? 'সমন্বিত'
                                      : 'PAID'}
                                  </span>
                                </div>
                              </div>
                            </>
                          )}
                        </div>

                        {/* 2. FULL-HEIGHT TWO-COLUMN BODY (FLEX-1 stretches edge-to-edge vertically so NO blank gaps exist!) */}
                        <div className="flex-1 flex flex-row items-stretch min-h-0 border-b-2 border-slate-900">
                          {/* Left Clinical Findings Sidebar (Sale / Sales Return) */}
                          {(previewInvoice.txType === 'sale' || previewInvoice.txType === 'sales_return') && (
                            <div
                              className={`${
                                isSplitTwoCol ? 'w-[19%] p-2' : 'w-[24.5%] p-2.5'
                              } shrink-0 border-r-2 border-slate-500 bg-[#eef0aa] flex flex-col justify-between text-slate-900`}
                            >
                              <div className={`flex-1 flex flex-col ${isSparse ? 'justify-between py-1' : 'justify-start space-y-1'}`}>
                                {currentSeal === 'iqbal_pharmacy' ? (
                                  <>
                                    <div className="font-extrabold text-[#1b6b57] border-b border-amber-700/25 pb-0.5 text-[10px]">
                                      ফার্মেসী ভাইটালস:
                                    </div>
                                    {[
                                      'রক্তচাপ (BP)',
                                      'ডায়াবেটিস (RBS)',
                                      'তাপমাত্রা (Temp)',
                                      'ওজন (Weight)',
                                      'নাড়ির গতি (Pulse)',
                                      'প্রধান লক্ষণ (Symptoms)',
                                      'প্রাথমিক পরামর্শ (Advice)',
                                    ].map((key) => {
                                      const val = previewInvoice.dentalClinical?.[key];
                                      const hasVal = Boolean(val && val.trim().length > 0);
                                      return (
                                        <div key={key} className="border-b border-amber-700/15 pb-0.5 leading-tight">
                                          <div className="font-bold text-slate-900 flex items-center justify-between text-[9px]">
                                            <span>{key}:</span>
                                            {hasVal && <span className="text-[#1b6b57] text-[8px] font-bold">✓</span>}
                                          </div>
                                          <div className="text-[8.5px] text-teal-950 font-mono font-semibold break-words min-h-[10px]">
                                            {hasVal ? val : ''}
                                          </div>
                                        </div>
                                      );
                                    })}
                                  </>
                                ) : (
                                  <>
                                    {[
                                      'Pereocoronaties',
                                      'Pulpitis',
                                      'Calculus',
                                      'Gingivitis',
                                      'Caries',
                                      'Scaling',
                                      'Filling',
                                      'RCT',
                                      'Cap',
                                      'Bridge',
                                      'EXT',
                                      'Others',
                                    ].map((key) => {
                                      const val = previewInvoice.dentalClinical?.[key];
                                      const hasVal = Boolean(val && val.trim().length > 0);
                                      return (
                                        <div key={key} className="border-b border-amber-700/15 pb-0.5 leading-tight">
                                          <div className="font-bold text-slate-900 flex items-center justify-between text-[9px]">
                                            <span>{key}:</span>
                                            {hasVal && <span className="text-[#1b6b57] text-[8px] font-bold">✓</span>}
                                          </div>
                                          {hasVal && (
                                            <div className="text-[8.5px] text-teal-950 font-mono font-semibold break-words">
                                              {val}
                                            </div>
                                          )}
                                        </div>
                                      );
                                    })}
                                  </>
                                )}
                              </div>

                              <div className="pt-2 mt-2 border-t-2 border-amber-700/25 shrink-0">
                                <div className="font-bold text-slate-900 text-[10px]">Inv.</div>
                                <div className="text-[8.5px] font-mono text-teal-950 font-semibold break-words min-h-[20px]">
                                  {previewInvoice.dentalClinical?.['Inv.'] ||
                                    previewInvoice.dentalClinical?.['পরীক্ষা-নিরীক্ষা (Inv.)'] ||
                                    ''}
                                </div>
                              </div>
                            </div>
                          )}

                          {/* Right Column: Ice-Blue Rx / Purchase Pad & Financial Summary */}
                          <div
                            className={`flex-1 min-w-0 flex flex-col justify-between relative ${
                              previewInvoice.txType === 'purchase' ? 'bg-slate-50/40 px-3.5 py-2.5' : 'bg-[#eef4f8] p-2.5'
                            }`}
                          >
                            {/* Subtle Authentic Clinic Watermark in Rx Area */}
                            {previewInvoice.txType !== 'purchase' && (
                              <div className="pointer-events-none select-none absolute inset-0 flex items-center justify-center opacity-[0.045] overflow-hidden">
                                <div className="text-center -rotate-12">
                                  <div className="text-7xl font-serif font-black italic text-[#1b6b57]">
                                    R<sub>x</sub>
                                  </div>
                                  <div className="text-lg font-black tracking-widest uppercase text-[#1b6b57] mt-1">
                                    {sealConfig.title}
                                  </div>
                                </div>
                              </div>
                            )}

                            {/* Top Rx Title & Items Table */}
                            <div className="relative z-10">
                              <div className="flex items-center justify-between text-xs font-bold text-slate-800 mb-1.5">
                                {previewInvoice.txType === 'purchase' ? (
                                  <span>ক্রয়কৃত ওষুধের বিবরণ ও প্যাক হিসাব:</span>
                                ) : (
                                  <>
                                    <span className="text-2xl font-serif font-black italic text-slate-900 underline decoration-2 leading-none">
                                      R<sub>x</sub>
                                    </span>
                                    <span className="text-[10px] font-semibold text-slate-700">
                                      {previewInvoice.txType === 'sales_return'
                                        ? 'সেলস রিটার্ন / ক্রেডিট নোট'
                                        : !invoicePrintWithPrice
                                        ? 'ব্যবস্থাপত্র / ডেলিভারি চালান (দাম ছাড়া)'
                                        : `বিক্রয় মেমো · অপারেটর: ${previewInvoice.staffRole === 'owner' ? 'Owner' : previewInvoice.staffName || 'Staff'}`}
                                      {isSplitTwoCol ? ` · মোট ${parsedPreviewItems.length}টি আইটেম (২-কলাম)` : ''}
                                    </span>
                                  </>
                                )}
                              </div>

                              {parsedPreviewItems.length > 0 ? (
                                previewInvoice.txType === 'purchase' ? (
                                  <div className="border border-slate-300 rounded overflow-hidden bg-white">
                                    <table
                                      className={`w-full text-left border-collapse font-mono ${
                                        isMicro ? 'text-[9.5px] leading-tight' : isUltraCompact ? 'text-[10px] leading-tight' : isCompact ? 'text-[11px]' : 'text-xs'
                                      }`}
                                    >
                                      <thead className="bg-indigo-100/80 border-b-2 border-slate-300 text-indigo-950 font-sans">
                                        <tr>
                                          <th className={`text-center w-8 ${isDense ? 'py-1 px-1' : 'py-1.5 px-2'}`}>ক্র.নং</th>
                                          <th className={isDense ? 'py-1 px-1.5' : 'py-1.5 px-2.5'}>ওষুধের বিবরণ ও প্যাক হিসাব</th>
                                          <th className={`text-center w-20 ${isDense ? 'py-1 px-1' : 'py-1.5 px-1.5'}`}>ক্রয় দর (৳)</th>
                                          <th className={`text-center w-20 ${isDense ? 'py-1 px-1' : 'py-1.5 px-1.5'}`}>পরিমাণ ও বোনাস</th>
                                          <th className={`text-right w-24 ${isDense ? 'py-1 px-1.5' : 'py-1.5 px-2'}`}>মোট ক্রয় (৳)</th>
                                        </tr>
                                      </thead>
                                      <tbody className="divide-y divide-slate-200 bg-white">
                                        {parsedPreviewItems.map((pItem, idx) => {
                                          const pieceVat =
                                            pItem.pieceVatAmount ||
                                            (pItem.vatAmount && pItem.qty > 0
                                              ? Number((pItem.vatAmount / pItem.qty).toFixed(4))
                                              : 0);
                                          const effectivePiecePrice = Number((pItem.unitPrice + pieceVat).toFixed(2));
                                          return (
                                            <tr key={idx} className={idx % 2 === 1 ? 'bg-slate-50/60' : 'bg-white'}>
                                              <td className={`text-center font-bold text-slate-600 ${isDense ? 'py-0.5 px-1' : 'py-1.5 px-1.5'}`}>
                                                {idx + 1}
                                              </td>
                                              <td className={`text-slate-900 ${isDense ? 'py-0.5 px-1.5' : 'py-1.5 px-2.5'}`}>
                                                <div className={`font-bold text-slate-900 font-sans ${isDense ? 'text-[10px]' : 'text-xs'}`}>
                                                  {pItem.formPrefix ? `${pItem.formPrefix.toUpperCase()}. ` : ''}
                                                  {pItem.cleanName || pItem.brandAndStrength}
                                                </div>
                                                {pItem.packDetail && (
                                                  <div className="text-[8.5px] font-mono text-indigo-800 font-semibold">
                                                    প্যাক হিসাব: {pItem.packDetail}
                                                  </div>
                                                )}
                                              </td>
                                              <td className={`text-center text-slate-700 ${isDense ? 'py-0.5 px-1' : 'py-1.5 px-1'}`}>
                                                <div className="font-black text-emerald-700 text-xs font-mono leading-tight">
                                                  {formatCleanMoney(effectivePiecePrice > 0 ? effectivePiecePrice : pItem.unitPrice)}
                                                </div>
                                                {pieceVat > 0 && (
                                                  <div className="text-[8.5px] font-mono font-bold text-slate-800 leading-tight">
                                                    (TP:{formatCleanMoney(pItem.unitPrice)} + VAT:{formatCleanMoney(pieceVat)})
                                                  </div>
                                                )}
                                              </td>
                                              <td className={`text-center font-bold text-slate-900 ${isDense ? 'py-0.5 px-1' : 'py-1.5 px-1'}`}>
                                                <div>{pItem.qty} পিস</div>
                                                {pItem.bonusQty && pItem.bonusQty > 0 ? (
                                                  <div className="text-[8.5px] font-mono text-amber-950 bg-amber-50 border border-amber-400 rounded px-1 font-bold inline-block mt-0.5">
                                                    +{pItem.bonusQty} বোনাস
                                                  </div>
                                                ) : null}
                                              </td>
                                              <td className={`text-right font-bold text-slate-900 ${isDense ? 'py-0.5 px-1.5' : 'py-1.5 px-2'}`}>
                                                ৳{formatCleanMoney(pItem.lineTotal)}
                                              </td>
                                            </tr>
                                          );
                                        })}
                                      </tbody>
                                    </table>
                                  </div>
                                ) : isSplitTwoCol ? (
                                  <div className="grid grid-cols-2 gap-1.5 items-start">
                                    {renderSaleTableSlice(parsedPreviewItems.slice(0, splitMid), 0, true)}
                                    {renderSaleTableSlice(parsedPreviewItems.slice(splitMid), splitMid, true)}
                                  </div>
                                ) : (
                                  renderSaleTableSlice(parsedPreviewItems, 0, false)
                                )
                              ) : (
                                <div className="p-2.5 bg-white rounded border border-slate-300 text-xs font-mono text-slate-900 space-y-1 leading-relaxed">
                                  {formatTransactionItemsList(previewInvoice.itemsSummary).map((line, idx) => (
                                    <div key={idx}>{line}</div>
                                  ))}
                                </div>
                              )}
                            </div>

                            {/* Bottom Financial Totals & Words (pinned cleanly at bottom of Rx pad so there is zero empty gap below) */}
                            <div className="relative z-10 mt-auto pt-2">
                              {previewInvoice.txType === 'sale' && !invoicePrintWithPrice ? (
                                <div className="bg-white/90 border border-slate-300 rounded-md p-2.5 text-[10.5px] text-slate-700 grid grid-cols-12 gap-2">
                                  <div className="col-span-7 space-y-1">
                                    <div className="font-bold text-slate-900">
                                      ওষুধ সেবন ও সংরক্ষণ সংক্রান্ত নির্দেশনা:
                                    </div>
                                    <ul className="list-disc list-inside space-y-0.5 leading-snug text-[9.5px]">
                                      <li>চিকিৎসকের পরামর্শ অনুযায়ী নির্ধারিত সময় ও ডোজ মেনে সম্পূর্ণ কোর্স সম্পন্ন করুন।</li>
                                      <li>সকল ওষুধ আলো ও তাপ থেকে দূরে ঠাণ্ডা ও শুষ্ক স্থানে শিশুদের নাগালের বাইরে রাখুন।</li>
                                    </ul>
                                  </div>
                                  <div className="col-span-5 bg-amber-50 border border-amber-300 rounded p-2 flex flex-col justify-center text-center">
                                    <div className="font-extrabold text-amber-950 text-xs">
                                      ব্যবস্থাপত্র ও ডেলিভারি চালান
                                    </div>
                                    <div className="text-[9.5px] text-amber-900 mt-0.5">
                                      মোট আইটেম: <strong>{parsedPreviewItems.length} টি</strong> · ইনভয়েস:{' '}
                                      <strong className="font-mono">{previewInvoice.invoiceNo}</strong>
                                    </div>
                                  </div>
                                </div>
                              ) : (
                                <div className="grid grid-cols-12 gap-2 items-stretch">
                                  {/* Left 7 Cols: Amount In Words & Terms */}
                                  <div className="col-span-7 flex flex-col justify-between gap-1.5">
                                    <div className="bg-white border border-slate-300 rounded-md p-1.5 text-[10.5px] space-y-0.5">
                                      <div className="font-bold text-slate-700 text-[9.5px]">
                                        কথায় (Amount in Words):
                                      </div>
                                      <div className="text-teal-900 font-bold text-[11.5px] leading-snug">
                                        {numberToBanglaWords(previewInvoice.grandTotal)}
                                      </div>
                                    </div>

                                    {previewInvoice.txType === 'purchase' ? (
                                      <div className="bg-indigo-50/80 border border-indigo-200 rounded-md text-slate-700 p-1.5 text-[9px] space-y-0.5 flex-1">
                                        <div className="font-bold text-indigo-950">
                                          ক্রয় ও স্টক চালান নির্দেশিকা (B2B Purchase Terms):
                                        </div>
                                        <ul className="list-disc list-inside space-y-0.5 leading-snug text-slate-600">
                                          <li>সরবরাহকৃত সকল ওষুধ ড্রাগ অ্যাডমিনিস্ট্রেশনের অনুমোদিত এবং মেয়াদ ন্যূনতম ১২ মাস বিদ্যমান।</li>
                                          <li>কোল্ড-চেইন (ফ্রিজের ওষুধ) তাপমাত্রা সঠিক রেখে নিরাপদে ফার্মেসীর স্টকে যুক্ত হয়েছে।</li>
                                          <li>ক্ষতিগ্রস্ত সিল/প্যাকেট ৩ কার্যদিবসের মধ্যে প্রতিনিধির মাধ্যমে রিটার্ন প্রযোজ্য।</li>
                                        </ul>
                                      </div>
                                    ) : (
                                      <div className="bg-white/95 border border-slate-300 rounded-md text-slate-600 p-1.5 text-[9px] space-y-0.5 flex-1">
                                        <div className="font-bold text-slate-800">
                                          ওষুধ সংক্রান্ত বিশেষ দ্রষ্টব্য ও শর্তাবলী:
                                        </div>
                                        <ul className="list-disc list-inside space-y-0.5 leading-snug">
                                          <li>বিক্রিত ওষুধ অক্ষত ফয়েল/প্যাক থাকলে ক্যাশ মেমোসহ ৭ দিনের মধ্যে পরিবর্তনযোগ্য।</li>
                                          <li>কাটা/ছেঁড়া পাতা বা ইনসুলিন ও ফ্রিজের ওষুধ ফেরত বা পরিবর্তনযোগ্য নয়।</li>
                                          <li>সকল ওষুধ আলো ও তাপ থেকে দূরে শুষ্ক স্থানে এবং শিশুদের নাগালের বাইরে রাখুন।</li>
                                        </ul>
                                      </div>
                                    )}
                                  </div>

                                  {/* Right 5 Cols: Financial Calculations Breakdown */}
                                  <div className="col-span-5 bg-white border border-slate-300 rounded-md font-mono tabular-nums p-2 space-y-1 text-[10.5px] flex flex-col justify-center">
                                    <div className="flex justify-between text-slate-600">
                                      <span>
                                        {previewInvoice.txType === 'purchase'
                                          ? 'মোট ক্রয় (Sub-total):'
                                          : 'মোট মূল্য (Sub-total):'}
                                      </span>
                                      <span className="font-bold">৳{previewInvoice.subTotal.toFixed(2)}</span>
                                    </div>

                                    {previewInvoice.vat !== undefined && previewInvoice.vat > 0 && (
                                      <div className="flex justify-between text-amber-800 font-semibold">
                                        <span>ভ্যাট (VAT):</span>
                                        <span className="font-bold">+৳{previewInvoice.vat.toFixed(2)}</span>
                                      </div>
                                    )}

                                    <div className="flex justify-between text-slate-600">
                                      <span>ছাড় (Discount):</span>
                                      <span className="font-bold text-red-600">-৳{previewInvoice.discount.toFixed(2)}</span>
                                    </div>

                                    <div className="flex justify-between font-bold text-slate-900 pt-1 border-t-2 border-slate-300 text-xs">
                                      <span>সর্বমোট বিল (Total):</span>
                                      <span className="text-teal-900 text-sm">৳{previewInvoice.grandTotal.toFixed(2)}</span>
                                    </div>

                                    <div className="flex justify-between text-emerald-700 font-bold pt-0.5 border-t border-slate-200">
                                      <span>
                                        {previewInvoice.txType === 'purchase' ? 'পরিশোধিত' : 'নগদ জমা'} (
                                        {previewInvoice.paymentMethod.toUpperCase()}):
                                      </span>
                                      <span>৳{previewInvoice.paidAmount.toFixed(2)}</span>
                                    </div>

                                    {previewInvoice.dueAmount > 0 ? (
                                      <div className="flex justify-between text-red-600 font-bold items-center pt-0.5">
                                        <span>
                                          {previewInvoice.txType === 'purchase' ? 'কোম্পানি বাকি:' : 'বকেয়া বিল (Due):'}
                                        </span>
                                        <span className="text-xs">৳{previewInvoice.dueAmount.toFixed(2)}</span>
                                      </div>
                                    ) : previewInvoice.reconciledIntoInvoiceNo ? (
                                      <div className="flex justify-between text-indigo-800 font-bold items-center pt-0.5 text-[9.5px]">
                                        <span>বকেয়া বিল (Due):</span>
                                        <span>৳0.00 (সমন্বিত)</span>
                                      </div>
                                    ) : null}

                                    {previewInvoice.reconciledIntoInvoiceNo && (
                                      <div className="p-1 rounded bg-indigo-50 border border-indigo-200 text-[9px] font-sans font-bold text-indigo-900">
                                        ✓ সমন্বয়:{' '}
                                        <button
                                          type="button"
                                          onClick={() =>
                                            openReconciledInvoiceTarget({
                                              txId: previewInvoice.reconciledIntoTxId,
                                              invoiceNo: previewInvoice.reconciledIntoInvoiceNo,
                                            })
                                          }
                                          className="font-mono underline hover:text-indigo-700 cursor-pointer print:no-underline"
                                          title="ক্লিক করে সমন্বয় করা ইনভয়েসটিতে যান"
                                        >
                                          {previewInvoice.reconciledIntoInvoiceNo}
                                        </button>
                                      </div>
                                    )}

                                    {previewInvoice.reconciledFromInvoices && previewInvoice.reconciledFromInvoices.length > 0 && (
                                      <div className="pt-0.5 border-t border-slate-200 text-[9px] font-sans font-bold text-emerald-800 flex flex-wrap items-center gap-1">
                                        <span>✓ পূর্বের সমন্বয়:</span>
                                        {previewInvoice.reconciledFromInvoices.map((r, idx) => (
                                          <React.Fragment key={r.txId || r.invoiceNo}>
                                            {idx > 0 && <span>,</span>}
                                            <button
                                              type="button"
                                              onClick={() =>
                                                openReconciledInvoiceTarget({
                                                  txId: r.txId,
                                                  invoiceNo: r.invoiceNo,
                                                })
                                              }
                                              className="font-mono underline hover:text-emerald-600 cursor-pointer print:no-underline"
                                              title={`ক্লিক করে ${r.invoiceNo} ইনভয়েস দেখুন`}
                                            >
                                              {r.invoiceNo} (৳{formatCleanMoney(r.amount)})
                                            </button>
                                          </React.Fragment>
                                        ))}
                                      </div>
                                    )}
                                  </div>
                                </div>
                              )}
                            </div>
                          </div>
                        </div>

                        {/* 3. BOTTOM SIGNATURES, QR CODE, OFFICIAL SEAL & FULL-WIDTH FOOTER BAR (Shrink-0) */}
                        <div className="shrink-0 bg-white">
                          {previewInvoice.txType === 'purchase' ? (
                            <>
                              <div className="grid grid-cols-4 items-center gap-2 px-3.5 pt-2 pb-1.5">
                                <div className="text-left space-y-0.5">
                                  <div className="w-28 border-b border-slate-600 mb-0.5" />
                                  <div className="font-bold text-slate-900 text-[10px]">সরবরাহকারী / প্রতিনিধির স্বাক্ষর</div>
                                  <div className="text-[8.5px] text-slate-500 font-mono">Supplier / Representative</div>
                                </div>
                                <div className="flex justify-center">
                                  <InvoiceVerificationQrCode invoice={previewInvoice} isDense={true} showPrice={true} />
                                </div>
                                <div className="text-center space-y-0.5">
                                  <div className="w-28 border-b border-slate-600 mx-auto mb-0.5" />
                                  <div className="font-bold text-slate-900 text-[10px]">মালামাল গ্রহণকারীর স্বাক্ষর</div>
                                  <div className="text-[8.5px] text-slate-500">
                                    {previewInvoice.staffRole === 'owner' ? 'Owner / Pharmacist' : previewInvoice.staffName || 'Staff'}
                                  </div>
                                </div>
                                <div className="flex items-center justify-end gap-2">
                                  {customSettings?.sealImageDataUrl ? (
                                    <div className={`${sealDimensions} flex flex-col items-center justify-center p-0.5 select-none`}>
                                      <img
                                        src={customSettings.sealImageDataUrl}
                                        alt="Official Shop Seal"
                                        className="w-full h-full object-contain transform -rotate-3"
                                      />
                                    </div>
                                  ) : (
                                    <div className={`${sealDimensions} rounded-full border-2 border-dashed border-indigo-900 p-0.5 flex items-center justify-center select-none bg-indigo-50/25`}>
                                      <div className="w-full h-full rounded-full border border-solid border-indigo-900 flex flex-col items-center justify-center text-center p-0.5 text-indigo-950">
                                        <div className="font-black uppercase tracking-tight text-[7px] leading-tight">
                                          ★ {customSettings?.invoiceTitle || 'ইকবাল ফার্মেসী'} ★
                                        </div>
                                        <div className="font-bold text-[6px]">ড্রাগ: {customSettings?.licenseNo || 'DGDA-12904'}</div>
                                        <div className="font-extrabold text-indigo-900 border-y border-indigo-700 text-[6px] my-0.2">
                                          GOODS VERIFIED
                                        </div>
                                        <div className="font-mono font-bold text-[5.5px]">
                                          {previewInvoice.dateStr || getTodayDateStr()}
                                        </div>
                                      </div>
                                    </div>
                                  )}
                                  <div className="text-right space-y-0.5">
                                    <div className="w-28 border-b border-slate-900 ml-auto mb-0.5" />
                                    <div className="font-bold text-slate-900 text-[10.5px]">যাচাই ও অনুমোদন</div>
                                    <div className="font-semibold text-slate-800 text-[9.5px]">প্রোপ্রাইটর / ফার্মাসিস্ট</div>
                                    <div className="text-indigo-800 font-medium text-[8px]">
                                      মোবাইল: {customSettings?.phone || activeBranch?.phone || '01812-358839'}
                                    </div>
                                  </div>
                                </div>
                              </div>
                              <div className="bg-indigo-900 text-white px-3.5 py-1.5 flex items-center justify-between text-[9.5px] font-bold">
                                <span>ঔষধ প্রশাসন বিধিমালা অনুযায়ী সেন্ট্রাল ডাটাবেস ও ফার্মেসী স্টকে যথাযথভাবে তালিকাভুক্ত।</span>
                                <span className="font-normal text-indigo-100">মোঃ আকবর হোসেন চৌধুরী · ডেভেলপার ইকবাল ফার্মেসী মেডিসিন এ্যাপস্</span>
                              </div>
                            </>
                          ) : (
                            <>
                              <div className="grid grid-cols-4 items-center gap-2 px-3.5 pt-2 pb-1.5">
                                {/* Customer Signature */}
                                <div className="text-left space-y-0.5">
                                  <div className="w-28 border-b border-slate-600 mb-0.5" />
                                  <div className="font-bold text-slate-800 text-[10.5px]">
                                    {showInvoicePrice ? 'ক্রেতার স্বাক্ষর' : 'গ্রহীতার স্বাক্ষর'}
                                  </div>
                                  <div className="text-[8.5px] text-slate-500">
                                    {showInvoicePrice ? "Customer's Signature" : "Receiver's Signature"}
                                  </div>
                                </div>

                                {/* QR Code for Verification */}
                                <div className="flex justify-center">
                                  <InvoiceVerificationQrCode
                                    invoice={previewInvoice}
                                    isDense={true}
                                    showPrice={showInvoicePrice}
                                  />
                                </div>

                                {/* Salesman Signature */}
                                <div className="text-center space-y-0.5">
                                  <div className="w-28 border-b border-slate-600 mx-auto mb-0.5" />
                                  <div className="font-bold text-slate-800 text-[10.5px]">
                                    {showInvoicePrice ? 'বিক্রয়কারীর স্বাক্ষর' : 'বিতরণকারীর স্বাক্ষর'}
                                  </div>
                                  <div className="text-[8.5px] text-slate-500">
                                    {previewInvoice.staffRole === 'owner' ? 'Owner / Pharmacist' : previewInvoice.staffName || 'Staff'}
                                  </div>
                                </div>

                                {/* Official Circular Stamp + Doctor Signature */}
                                <div className="flex items-center justify-end gap-2">
                                  {customSettings?.sealImageDataUrl ? (
                                    <div className={`${sealDimensions} flex flex-col items-center justify-center p-0.5 select-none shrink-0`}>
                                      <img
                                        src={customSettings.sealImageDataUrl}
                                        alt="Official Shop Seal"
                                        className="w-full h-full object-contain transform -rotate-3"
                                      />
                                    </div>
                                  ) : (
                                    <div className={`${sealDimensions} rounded-full border-2 border-dashed border-blue-900 p-0.5 flex items-center justify-center select-none bg-blue-50/25 shrink-0`}>
                                      <div className="w-full h-full rounded-full border border-solid border-blue-900 flex flex-col items-center justify-center text-center p-0.5 text-blue-950">
                                        <div className="font-black uppercase tracking-tight text-blue-950 leading-tight text-[6.5px]">
                                          ★ {sealConfig.title} ★
                                        </div>
                                        <div className="w-8 h-px bg-blue-800 my-0.2" />
                                        <div className="font-bold text-blue-950 text-[6px]">
                                          ডেন্টিস্ট: ইকবাল মাহমুদ
                                        </div>
                                        <div className="font-extrabold text-blue-900 tracking-wider border-y border-blue-700 py-0.2 my-0.2 text-[5.5px]">
                                          ★ {customSettings?.customSealText || 'VERIFIED'} ★
                                        </div>
                                        <div className="font-mono font-bold text-blue-950 text-[5.5px]">
                                          {previewInvoice.dateStr || getTodayDateStr()}
                                        </div>
                                        <div className="text-blue-800 font-semibold leading-tight truncate max-w-[68px] text-[5px]">
                                          {sealConfig.location}
                                        </div>
                                      </div>
                                    </div>
                                  )}

                                  <div className="text-right space-y-0.5">
                                    <div className="w-28 border-b border-slate-900 ml-auto mb-0.5" />
                                    <div className="font-bold text-slate-900 text-[10.5px]">
                                      স্বাক্ষর ও অফিসিয়াল সিল
                                    </div>
                                    <div className="font-semibold text-slate-800 text-[9.5px]">
                                      ডেন্টিস্ট:- ইকবাল মাহমুদ
                                    </div>
                                    <div className="text-slate-600 text-[8px]">
                                      ডি.এম.টি.ডি · এল.এম.এ.এফ · আর.এম.পি (ঢাকা)
                                    </div>
                                    <div className="text-teal-800 font-medium text-[7.5px]">
                                      ফার্মাসিস্ট · ওরাল এন্ড ডেন্টাল টেকনোলজিষ্ট
                                    </div>
                                    <div className="text-slate-500 text-[7.5px] truncate max-w-[130px] ml-auto">
                                      {sealConfig.title}
                                    </div>
                                  </div>
                                </div>
                              </div>

                              {/* Full-Width Dark Green Bottom Bar Flush at Bottom Edge of A4 */}
                              <div className="bg-[#1b6b57] text-white px-3.5 py-1.5 flex items-center justify-between text-[9.5px] font-bold">
                                <span>পরবর্তী সাক্ষাতের সময় ব্যবস্থাপত্র সঙ্গে আনবেন।</span>
                                <span className="font-normal text-emerald-100">
                                  মোঃ আকবর হোসেন চৌধুরী · ডেভেলপার ইকবাল ফার্মেসী মেডিসিন এ্যাপস্ · সুস্থ থাকুন
                                </span>
                              </div>
                            </>
                          )}
                        </div>
                      </div>
                    );
                  })()}
                </div>
              </div>
            </div>
          )}

          {/* Modal Bottom Buttons (strictly outside #printable-invoice-receipt) */}
          <div className="w-full max-w-[210mm] flex flex-wrap items-center justify-end gap-2 pt-3 no-print mt-1 shrink-0">
            {previewInvoice.dueAmount > 0 && (
              <button
                type="button"
                onClick={() => openPaymentModal(previewInvoice)}
                className={`px-3.5 py-2 text-xs font-bold text-white rounded-lg flex items-center gap-1.5 cursor-pointer shadow-xs ${
                  previewInvoice.txType === 'purchase'
                    ? 'bg-rose-600 hover:bg-rose-700'
                    : 'bg-emerald-600 hover:bg-emerald-700'
                }`}
              >
                <CreditCard className="w-3.5 h-3.5" />
                <span>
                  {previewInvoice.txType === 'purchase'
                    ? 'বকেয়া পরিশোধ (Pay Due)'
                    : 'বকেয়া আদায় (Collect Due)'}
                </span>
              </button>
            )}
            <a
              href={previewInvoiceWhatsAppHref}
              target="_blank"
              rel="noopener noreferrer"
              className="px-4 py-2 text-xs font-bold text-white bg-[#25D366] hover:bg-[#1ebe5d] rounded-lg flex items-center gap-1.5 shadow-xs transition-colors"
              title="প্রোডাক্টের নাম, কোয়ান্টিটি, দাম ও মোট দাম WhatsApp এ শেয়ার করুন"
            >
              <MessageCircle className="w-3.5 h-3.5" />
              <span>WhatsApp এ শেয়ার</span>
            </a>
            <button
              type="button"
              onClick={handleCopyPreviewInvoiceWhatsApp}
              className="px-3 py-2 text-xs font-semibold text-[#0B1F1A] bg-emerald-100 hover:bg-emerald-200 border border-emerald-300 rounded-lg flex items-center gap-1 cursor-pointer transition-colors"
              title="ইনভয়েস টেক্সট কপি করুন"
            >
              {copiedPreviewInvoiceWhatsApp ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-700" />
                  <span>কপি হয়েছে</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  <span>কপি</span>
                </>
              )}
            </button>
            {((previewInvoice.txType === 'sale' && onCreateSalesReturn) ||
              (previewInvoice.txType === 'purchase' && onCreatePurchaseReturn)) && (
              <button
                type="button"
                onClick={() => {
                  const target = previewInvoice;
                  const parsed = parseTransactionItemsDetailed(target.itemsSummary || '', catalog);
                  const initMap: Record<number, number> = {};
                  parsed.forEach((p, idx) => {
                    if (
                      p.formPrefix !== 'due' &&
                      !isDueEntryItem({ brandName: p.cleanName || p.brandAndStrength, formPrefix: p.formPrefix })
                    ) {
                      initMap[idx] = 0;
                    }
                  });
                  setPreviewInvoice(null);
                  setReturnQtyMap(initMap);
                  setReturnReason(
                    target.txType === 'purchase'
                      ? 'মেয়াদোত্তীর্ণ / নষ্ট (সাপ্লায়ার ফেরত)'
                      : 'কাস্টমার ফেরত (পণ্য অক্ষত)'
                  );
                  setReturnMethod(target.txType === 'purchase' && target.dueAmount > 0 ? 'due' : 'cash');
                  setReturnTargetTx(target);
                }}
                className="px-3.5 py-2 text-xs font-bold text-rose-100 bg-rose-700 hover:bg-rose-600 border border-rose-500 rounded-lg flex items-center gap-1.5 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>{previewInvoice.txType === 'purchase' ? 'ক্রয় রিটার্ন' : 'সেলস রিটার্ন'}</span>
              </button>
            )}
            {(previewInvoice.txType === 'sale' || previewInvoice.txType === 'purchase') && (
              <button
                type="button"
                onClick={() => handleEditInvoiceAction(previewInvoice)}
                className="px-4 py-2 text-xs font-semibold text-amber-900 bg-amber-100 hover:bg-amber-200 border border-amber-300 rounded-lg flex items-center gap-1.5 cursor-pointer"
              >
                <Edit3 className="w-3.5 h-3.5" />
                ইনভয়েস এডিট করুন
              </button>
            )}
            {(previewInvoice.txType === 'sale' || previewInvoice.txType === 'sales_return') ? (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setInvoicePrintFormat('a4');
                    setInvoicePrintWithPrice(true);
                    setTimeout(() => window.print(), 100);
                  }}
                  className="px-4 py-2 text-xs font-extrabold text-[#042A21] bg-[#24CFA4] hover:bg-[#1EC097] rounded-lg flex items-center gap-1.5 cursor-pointer shadow-xs"
                >
                  <Printer className="w-3.5 h-3.5" />
                  A4 দাম সহ প্রিন্ট করুন
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setInvoicePrintFormat('a4');
                    setInvoicePrintWithPrice(false);
                    setTimeout(() => window.print(), 100);
                  }}
                  className="px-4 py-2 text-xs font-bold text-amber-900 bg-amber-100 hover:bg-amber-200 border border-amber-300 rounded-lg flex items-center gap-1.5 cursor-pointer shadow-xs"
                >
                  <Printer className="w-3.5 h-3.5" />
                  A4 দাম ছাড়া প্রিন্ট করুন
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setInvoicePrintFormat('a4');
                  setTimeout(() => window.print(), 80);
                }}
                className="px-4 py-2 text-xs font-extrabold text-[#042A21] bg-[#24CFA4] hover:bg-[#1EC097] rounded-lg flex items-center gap-1.5 cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" />
                {previewInvoice.txType === 'purchase'
                  ? 'A4 ক্রয় ইনভয়েস প্রিন্ট করুন'
                  : 'A4 ইনভয়েস প্রিন্ট করুন'}
              </button>
            )}
            <button
              type="button"
              onClick={() => setPreviewInvoice(null)}
              className="px-4 py-2 text-xs font-semibold text-white bg-[#112620] hover:bg-[#153D32] border border-emerald-700/60 rounded-lg cursor-pointer"
            >
              বন্ধ করুন
            </button>
          </div>
        </div>
      )}

      {/* Due Settlement Modal: বকেয়া পরিশোধ (Purchase) vs বকেয়া আদায় (Sale) */}
      {showPaymentModal && selectedPaymentInvoice && (() => {
        const isPurchaseDueModal = selectedPaymentInvoice.txType === 'purchase';
        const actionWordBn = isPurchaseDueModal ? 'পরিশোধ' : 'আদায়';
        return (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-xs p-3 sm:p-4 overflow-y-auto overscroll-contain">
          <div className="bg-[#112620] text-emerald-50 rounded-xl shadow-2xl max-w-md w-full p-5 space-y-4 border border-emerald-800/60 my-auto max-h-[90dvh] overflow-y-auto">
            <div className="flex items-center justify-between border-b pb-3 border-emerald-800/50">
              <div className="flex items-center gap-2">
                <CreditCard className={`w-5 h-5 ${isPurchaseDueModal ? 'text-rose-400' : 'text-[#3BE5B9]'}`} />
                <h3 className="text-base font-bold text-white">
                  {isPurchaseDueModal
                    ? 'বকেয়া পরিশোধ (ক্রয় ইনভয়েস)'
                    : 'বকেয়া আদায় (বিক্রয় ইনভয়েস)'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => {
                  setShowPaymentModal(false);
                  setSelectedPaymentInvoice(null);
                }}
                className="text-emerald-300/70 hover:text-white p-1 rounded-md cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Invoice Info */}
            <div className="p-3 bg-[#0E241E] border border-emerald-800/50 rounded-lg text-xs space-y-1.5">
              <div className="flex justify-between">
                <span className="text-emerald-300/75">ইনভয়েস নম্বর:</span>
                <span className="font-mono font-bold text-white">{selectedPaymentInvoice.invoiceNo}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-emerald-300/75">
                  {isPurchaseDueModal ? 'সরবরাহকারী / কোম্পানি:' : 'পার্টি / ক্রেতা:'}
                </span>
                <span className="font-semibold text-emerald-100">{selectedPaymentInvoice.partyName || '—'}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-emerald-300/75">মোট বিল:</span>
                <span className="font-mono tabular-nums text-emerald-100">৳{selectedPaymentInvoice.grandTotal.toFixed(2)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-emerald-300/75">পূর্বে {actionWordBn}:</span>
                <span className="font-mono tabular-nums text-[#3BE5B9]">৳{selectedPaymentInvoice.paidAmount.toFixed(2)}</span>
              </div>
              <div className="flex justify-between border-t border-emerald-800/50 pt-1.5 font-bold text-sm">
                <span className="text-rose-300">বর্তমান বকেয়া (Current Due):</span>
                <span className="font-mono tabular-nums text-rose-400">৳{selectedPaymentInvoice.dueAmount.toFixed(2)}</span>
              </div>
            </div>

            {/* Payment Mode Selection */}
            <div className="space-y-2">
              <label className="block text-xs font-bold text-emerald-100">
                {actionWordBn}ের ধরণ নির্বাচন করুন:
              </label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setIsFullPayment(true);
                    setPaymentAmountInput(selectedPaymentInvoice.dueAmount.toString());
                  }}
                  className={`p-2.5 rounded-lg border text-xs font-bold transition-all text-center cursor-pointer ${
                    isFullPayment
                      ? 'bg-[#153D32] border-[#24CFA4] text-white'
                      : 'bg-[#0E241E] border-emerald-800/50 text-emerald-200/80 hover:bg-[#153D32]/50'
                  }`}
                >
                  <div className="text-[13px]">সম্পূর্ণ {actionWordBn} (Full)</div>
                  <div className="font-mono tabular-nums text-[#45EBBE] mt-0.5">
                    ৳{selectedPaymentInvoice.dueAmount.toFixed(2)}
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setIsFullPayment(false);
                    if (paymentAmountInput === selectedPaymentInvoice.dueAmount.toString()) {
                      setPaymentAmountInput('');
                    }
                  }}
                  className={`p-2.5 rounded-lg border text-xs font-bold transition-all text-center cursor-pointer ${
                    !isFullPayment
                      ? 'bg-[#153D32] border-[#24CFA4] text-white'
                      : 'bg-[#0E241E] border-emerald-800/50 text-emerald-200/80 hover:bg-[#153D32]/50'
                  }`}
                >
                  <div className="text-[13px]">আংশিক {actionWordBn} (Partial)</div>
                  <div className="text-[10px] text-emerald-300/70 font-normal mt-0.5">
                    ইচ্ছামতো পরিমাণ দিন
                  </div>
                </button>
              </div>
            </div>

            {/* Payment Amount Input */}
            <div className="space-y-1">
              <label className="block text-xs font-bold text-emerald-100">
                {actionWordBn}ের পরিমাণ (৳):
              </label>
              <input
                type="number"
                min="1"
                max={selectedPaymentInvoice.dueAmount}
                step="any"
                value={isFullPayment ? selectedPaymentInvoice.dueAmount : paymentAmountInput}
                disabled={isFullPayment}
                onChange={(e) => setPaymentAmountInput(e.target.value)}
                placeholder={`${actionWordBn}ের পরিমাণ দিন`}
                className="w-full px-3 py-2 text-base font-mono tabular-nums font-bold text-white bg-[#0A1915] border border-emerald-800/60 rounded-lg focus:border-[#24CFA4] focus:outline-none disabled:opacity-60"
              />
              {!isFullPayment && (
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {[100, 200, 500, 1000].map((preset) => {
                    if (preset > selectedPaymentInvoice.dueAmount) return null;
                    return (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setPaymentAmountInput(preset.toString())}
                        className="px-2 py-0.5 text-xs font-mono font-semibold bg-[#0E241E] hover:bg-[#153D32] text-emerald-100 rounded border border-emerald-800/60 cursor-pointer"
                      >
                        ৳{preset}
                      </button>
                    );
                  })}
                  <button
                    type="button"
                    onClick={() => setPaymentAmountInput(selectedPaymentInvoice.dueAmount.toString())}
                    className="px-2 py-0.5 text-xs font-mono font-bold bg-[#153D32] hover:bg-[#1B4E40] text-[#45EBBE] rounded border border-emerald-700/60 cursor-pointer"
                  >
                    বাকি সব (৳{selectedPaymentInvoice.dueAmount})
                  </button>
                </div>
              )}
            </div>

            {/* Payment Method */}
            <div className="space-y-1">
              <label className="block text-xs font-bold text-emerald-100">
                {actionWordBn}ের মাধ্যম (Method):
              </label>
              <div className="grid grid-cols-4 gap-1.5 text-xs">
                {(['cash', 'bkash', 'nagad', 'card'] as const).map((method) => (
                  <button
                    key={method}
                    type="button"
                    onClick={() => setPaymentMethodChoice(method)}
                    className={`py-1.5 px-2 rounded-md font-bold uppercase cursor-pointer border transition-colors ${
                      paymentMethodChoice === method
                        ? 'bg-[#24CFA4] text-[#042A21] border-[#24CFA4]'
                        : 'bg-[#0E241E] text-emerald-200/80 border-emerald-800/50 hover:bg-[#153D32]'
                    }`}
                  >
                    {method === 'cash'
                      ? 'নগদ'
                      : method === 'bkash'
                      ? 'bKash'
                      : method === 'nagad'
                      ? 'Nagad'
                      : 'কার্ড/ব্যাংক'}
                  </button>
                ))}
              </div>
            </div>

            {/* Payment Note */}
            <div className="space-y-1">
              <label className="block text-xs font-medium text-emerald-200/80">
                মন্তব্য / নোট (ঐচ্ছিক):
              </label>
              <input
                type="text"
                value={paymentNoteInput}
                onChange={(e) => setPaymentNoteInput(e.target.value)}
                placeholder={
                  isPurchaseDueModal
                    ? 'যেমন: কোম্পানির ক্রয় বকেয়া পরিশোধ করা হলো'
                    : 'যেমন: কাস্টমারের বকেয়া আদায় হলো'
                }
                className="w-full px-2.5 py-1.5 text-xs bg-[#0A1915] text-white border border-emerald-800/60 rounded-md focus:border-[#24CFA4] focus:outline-none"
              />
            </div>

            {/* Actions */}
            <div className="flex gap-2 pt-2 border-t border-emerald-800/50">
              <button
                type="button"
                onClick={() => {
                  setShowPaymentModal(false);
                  setSelectedPaymentInvoice(null);
                }}
                disabled={submittingPayment}
                className="flex-1 py-2 text-xs font-semibold text-emerald-200 bg-[#0E241E] hover:bg-[#153D32] border border-emerald-800/50 rounded-lg cursor-pointer"
              >
                বাতিল
              </button>
              <button
                type="button"
                onClick={handleConfirmPaymentNow}
                disabled={submittingPayment}
                className={`flex-1 py-2 text-xs font-extrabold rounded-lg cursor-pointer flex items-center justify-center gap-1.5 disabled:opacity-50 ${
                  isPurchaseDueModal
                    ? 'bg-rose-600 hover:bg-rose-500 text-white'
                    : 'bg-[#24CFA4] hover:bg-[#1EC097] text-[#042A21]'
                }`}
              >
                {submittingPayment ? (
                  <span>{actionWordBn} প্রসেস হচ্ছে...</span>
                ) : (
                  <>
                    <CreditCard className="w-3.5 h-3.5" />
                    <span>বকেয়া {actionWordBn} নিশ্চিত করুন</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
        );
      })()}

      {/* Monthly Sales & Purchase Printable PDF Report Modal */}
      <MonthlyReportModal
        isOpen={isMonthlyReportOpen}
        onClose={() => setIsMonthlyReportOpen(false)}
        transactions={transactions}
        inventory={inventory}
        shopProfile={shopProfile}
        canViewCostsAndProfit={canViewCostsAndProfit}
        onSelectInvoice={(targetTx) => {
          setIsMonthlyReportOpen(false);
          setInvoicePrintWithPrice(true);
          setPreviewInvoice(targetTx);
        }}
      />

      {/* Sales & Purchase Return Modal */}
      {returnTargetTx && (returnTargetTx.txType === 'purchase' ? onCreatePurchaseReturn : onCreateSalesReturn) && (() => {
        const isPurchaseRet = returnTargetTx.txType === 'purchase';
        const parsedLines = parseTransactionItemsDetailed(returnTargetTx.itemsSummary || '', catalog);
        const returnableLines = parsedLines
          .map((p, idx) => ({ p, idx }))
          .filter(
            ({ p }) =>
              p.formPrefix !== 'due' &&
              !isDueEntryItem({
                brandName: p.cleanName || p.brandAndStrength,
                formPrefix: p.formPrefix,
              })
          );
        const totalReturnValue = returnableLines.reduce((acc, { p, idx }) => {
          const rq = Math.max(0, Math.min(p.qty, Number(returnQtyMap[idx] || 0)));
          return acc + rq * (p.unitPrice || 0);
        }, 0);
        const roundedRefund = roundFinalBillAmount(totalReturnValue);

        return (
          <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto overscroll-contain no-print">
            <div className="bg-[#112620] text-emerald-50 border border-emerald-800/60 rounded-xl max-w-xl w-full p-5 shadow-2xl space-y-4 my-auto max-h-[90dvh] overflow-y-auto">
              <div className="flex items-center justify-between pb-3 border-b border-emerald-800/50">
                <div>
                  <h3 className="text-base font-bold text-white flex items-center gap-2">
                    <RotateCcw className="w-4 h-4 text-rose-300" />
                    {isPurchaseRet
                      ? `ক্রয় রিটার্ন / সাপ্লায়ার ফেরত (${returnTargetTx.invoiceNo})`
                      : `সেলস রিটার্ন / ক্রেডিট নোট (${returnTargetTx.invoiceNo})`}
                  </h3>
                  <p className="text-xs text-emerald-300/75 mt-0.5">
                    {isPurchaseRet
                      ? `সাপ্লায়ার: ${returnTargetTx.partyName} · ফেরত দেওয়া ওষুধ বর্তমান স্টক থেকে বাদ যাবে`
                      : `ক্রেতা: ${returnTargetTx.partyName} · ফেরত দেওয়া ওষুধ সরাসরি স্টকে ফেরত যোগ হবে`}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setReturnTargetTx(null)}
                  className="p-1.5 rounded-lg bg-[#0E241E] text-emerald-300 hover:text-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {returnableLines.length === 0 ? (
                <div className="p-4 text-xs text-amber-200 bg-amber-950/40 border border-amber-700/50 rounded-lg">
                  এই ইনভয়েসে ফেরতযোগ্য কোনো ওষুধ পাওয়া যায়নি।
                </div>
              ) : (
                <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                  {returnableLines.map(({ p, idx }) => {
                    const rq = Math.max(0, Math.min(p.qty, Number(returnQtyMap[idx] || 0)));
                    return (
                      <div
                        key={idx}
                        className="flex items-center justify-between gap-2 p-2.5 bg-[#0E241E] border border-emerald-800/50 rounded-lg text-xs"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="font-bold text-white truncate">{p.cleanName || p.brandAndStrength}</div>
                          <div className="text-[11px] text-emerald-300/75 font-mono tabular-nums">
                            {isPurchaseRet ? 'ক্রয়কৃত' : 'বিক্রিত'}: {p.qty} পিস · দর ৳{formatCleanMoney(p.unitPrice || 0)}
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => setReturnQtyMap((prev) => ({ ...prev, [idx]: Math.max(0, rq - 1) }))}
                            className="w-6 h-6 rounded bg-[#0A1915] border border-emerald-800/60 text-white flex items-center justify-center cursor-pointer"
                          >
                            <Minus className="w-3 h-3" />
                          </button>
                          <input
                            type="number"
                            min={0}
                            max={p.qty}
                            value={rq}
                            onChange={(e) => {
                              const val = Math.max(0, Math.min(p.qty, parseInt(e.target.value, 10) || 0));
                              setReturnQtyMap((prev) => ({ ...prev, [idx]: val }));
                            }}
                            className="w-12 py-1 text-center font-mono tabular-nums font-bold text-white bg-[#0A1915] border border-emerald-800/60 rounded"
                          />
                          <button
                            type="button"
                            onClick={() => setReturnQtyMap((prev) => ({ ...prev, [idx]: Math.min(p.qty, rq + 1) }))}
                            className="w-6 h-6 rounded bg-[#0A1915] border border-emerald-800/60 text-white flex items-center justify-center cursor-pointer"
                          >
                            <Plus className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setReturnQtyMap((prev) => ({ ...prev, [idx]: p.qty }))}
                            className="px-1.5 py-1 text-[10px] font-bold bg-[#153D32] text-[#45EBBE] rounded cursor-pointer"
                          >
                            সব
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div>
                  <label className="block text-emerald-200/80 mb-1">ফেরতের কারণ</label>
                  <input
                    type="text"
                    value={returnReason}
                    onChange={(e) => setReturnReason(e.target.value)}
                    className="w-full px-3 py-2 bg-[#0A1915] text-white border border-emerald-800/60 rounded-lg focus:outline-none focus:border-[#24CFA4]"
                  />
                  {isPurchaseRet && (
                    <div className="flex flex-wrap gap-1 mt-1.5">
                      {['মেয়াদোত্তীর্ণ (Expired)', 'নষ্ট/ড্যামেজ', 'অতিরিক্ত স্টক ফেরত'].map((rPreset) => (
                        <button
                          key={rPreset}
                          type="button"
                          onClick={() => setReturnReason(rPreset)}
                          className="px-1.5 py-0.5 text-[10px] font-semibold bg-[#0E241E] hover:bg-[#153D32] text-emerald-200 border border-emerald-800/60 rounded cursor-pointer"
                        >
                          {rPreset}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
                <div>
                  <label className="block text-emerald-200/80 mb-1">
                    {isPurchaseRet ? 'টাকা সমন্বয় / ফেরত মাধ্যম' : 'ফেরত মাধ্যম (Refund)'}
                  </label>
                  <select
                    value={returnMethod}
                    onChange={(e) => setReturnMethod(e.target.value as Transaction['paymentMethod'])}
                    className="w-full px-3 py-2 bg-[#0A1915] text-white border border-emerald-800/60 rounded-lg focus:outline-none focus:border-[#24CFA4]"
                  >
                    <option value="cash">নগদ ফেরত (Cash)</option>
                    <option value="bkash">bKash</option>
                    <option value="nagad">Nagad</option>
                    <option value="due">বকেয়া সমন্বয় (Due Adjust)</option>
                  </select>
                </div>
              </div>

              <div className="p-3 bg-[#0E241E] border border-emerald-800/50 rounded-lg flex items-center justify-between">
                <span className="text-xs font-bold text-emerald-200">
                  {isPurchaseRet ? 'মোট সাপ্লায়ার রিটার্ন মূল্য:' : 'মোট ক্রেডিট নোট / ফেরত মূল্য:'}
                </span>
                <span className="text-lg font-extrabold font-mono tabular-nums text-rose-300">
                  ৳{formatCleanMoney(roundedRefund)}
                </span>
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-emerald-800/50">
                <button
                  type="button"
                  onClick={() => setReturnTargetTx(null)}
                  className="px-4 py-2 text-xs font-semibold text-emerald-200 bg-[#0E241E] rounded-lg border border-emerald-800/60 cursor-pointer"
                >
                  বাতিল
                </button>
                <button
                  type="button"
                  disabled={submittingReturn || roundedRefund <= 0}
                  onClick={async () => {
                    const selectedItems = returnableLines
                      .map(({ p, idx }) => {
                        const rq = Math.max(0, Math.min(p.qty, Number(returnQtyMap[idx] || 0)));
                        return rq > 0
                          ? {
                              brandName: p.cleanName || p.brandAndStrength,
                              medicineId: p.matchedMedicine?.id,
                              qty: rq,
                              unitPrice: p.unitPrice || 0,
                            }
                          : null;
                      })
                      .filter(Boolean) as Array<{ brandName: string; medicineId?: string; qty: number; unitPrice: number }>;
                    if (selectedItems.length === 0) return;
                    setSubmittingReturn(true);
                    try {
                      const creditTx = isPurchaseRet
                        ? await onCreatePurchaseReturn?.({
                            originalTx: returnTargetTx,
                            returnItems: selectedItems,
                            refundAmount: roundedRefund,
                            reason: returnReason.trim() || 'সাপ্লায়ার ফেরত',
                            refundMethod: returnMethod,
                          })
                        : await onCreateSalesReturn?.({
                            originalTx: returnTargetTx,
                            returnItems: selectedItems,
                            refundAmount: roundedRefund,
                            reason: returnReason.trim() || 'কাস্টমার ফেরত',
                            refundMethod: returnMethod,
                          });
                      setReturnTargetTx(null);
                      if (creditTx) {
                        setInvoicePrintWithPrice(true);
                        setPreviewInvoice(creditTx);
                      }
                    } finally {
                      setSubmittingReturn(false);
                    }
                  }}
                  className="px-4 py-2 text-xs font-extrabold bg-[#24CFA4] hover:bg-[#1EC097] text-[#042A21] rounded-lg cursor-pointer disabled:opacity-40"
                >
                  {submittingReturn
                    ? 'প্রসেস হচ্ছে...'
                    : isPurchaseRet
                    ? 'ক্রয় রিটার্ন নিশ্চিত করুন'
                    : 'রিটার্ন ও ক্রেডিট নোট নিশ্চিত করুন'}
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Prescription Image Lightbox Modal */}
      {previewRxPhotoUrl && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center bg-black/85 backdrop-blur-xs p-4 print:hidden"
          onClick={() => setPreviewRxPhotoUrl(null)}
        >
          <div
            className="bg-[#112620] border border-emerald-800/60 rounded-2xl max-w-3xl w-full p-4 space-y-3 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-emerald-800/50 pb-2">
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <Camera className="w-4 h-4 text-[#45EBBE]" />
                <span>সংযুক্ত প্রেসক্রিপশন ছবি</span>
              </h3>
              <button
                type="button"
                onClick={() => setPreviewRxPhotoUrl(null)}
                className="p-1 text-emerald-300/70 hover:text-white rounded cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="bg-black rounded-xl overflow-hidden flex items-center justify-center max-h-[75vh]">
              <img
                src={previewRxPhotoUrl}
                alt="প্রেসক্রিপশন"
                className="max-w-full max-h-[75vh] object-contain"
              />
            </div>
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setPreviewRxPhotoUrl(null)}
                className="px-4 py-1.5 text-xs font-bold bg-[#24CFA4] text-[#042A21] rounded-lg cursor-pointer"
              >
                বন্ধ করুন
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
