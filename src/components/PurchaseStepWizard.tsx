import React, { useDeferredValue, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronDown,
  Copy,
  Edit3,
  FileText,
  MessageCircle,
  Minus,
  Package,
  PackageCheck,
  PackagePlus,
  Percent,
  Phone,
  Plus,
  Printer,
  Search,
  Store,
  Trash2,
  Truck,
  X,
} from 'lucide-react';
import {
  buildPurchaseCartWhatsAppText,
  buildPurchaseInvoiceWhatsAppTextFromCart,
  findMatchingSupplierPharmacy,
  getTelHref,
  getWhatsAppChatHref,
  getWhatsAppShareHref,
  isDueEntryItem,
  orderCartItemsWithDueLast,
} from '../utils/whatsappShare';
import {
  getAllSupplierDueSummaries,
  getUnpaidPurchaseInvoicesForSupplier,
  SupplierDueSummary,
} from '../utils/dueReconciliation';
import {
  BD_PHARMA_COMPANIES,
  computePurchaseCartTotals,
  computePurchaseItemMetrics,
  DOSAGE_FORM_OPTIONS,
  expandCatalogWithVariantsForSearch,
  formatCleanMoney,
  getShortDosageForm,
  matchesCompanyName,
  matchesMedicineQuery,
  mergeMedexItemWithCatalogMatch,
  resolveCanonicalMedicineCompany,
  searchAndRankMedicines,
  searchCatalogVariantsForInvoice,
} from '../data/bdMedicines';
import { getTodayDateStr } from '../data/demoSeedData';
import {
  MedicineCatalogItem,
  PurchaseCartItem,
  PurchasePackUnit,
  StaffMember,
  SupplierPharmacy,
  Transaction,
} from '../types';

export interface PurchaseStepWizardProps {
  purchaseStep: 1 | 2 | 3;
  setPurchaseStep: (step: 1 | 2 | 3) => void;

  // Supplier & Challan Details
  supplierCompany: string;
  setSupplierCompany: (v: string) => void;
  supplierPhone: string;
  setSupplierPhone: (v: string) => void;
  purInvoiceNo: string;
  setPurInvoiceNo: (v: string) => void;
  purDateStr: string;
  setPurDateStr: (v: string) => void;
  purDiscountStr: string;
  setPurDiscountStr: (v: string) => void;
  purVatStr: string;
  setPurVatStr: (v: string) => void;
  purPaidStr: string;
  setPurPaidStr: (v: string) => void;
  purPaymentMethod: Transaction['paymentMethod'];
  setPurPaymentMethod: (v: Transaction['paymentMethod']) => void;
  syncPurPricesToCatalog: boolean;
  setSyncPurPricesToCatalog: (v: boolean) => void;
  submittingPurchase: boolean;
  onSubmitPurchase: (e: React.FormEvent) => void;

  // Cart Data & Actions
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
    packSize?: string;
    reconcilePreviousInvoices?: boolean;
    reconcileInvoiceIds?: string[];
  }) => Promise<void>;
  onUpdatePurchaseCartQty: (medId: string, newQty: number) => void;
  onUpdatePurchaseCartCost: (medId: string, newCost: number) => void;
  onUpdatePurchaseCartItemDetails: (
    medId: string,
    updates: Partial<PurchaseCartItem>
  ) => void;
  onRemoveFromPurchaseCart: (medId: string) => void;
  onClearPurchaseCart: () => void;

  // Totals & Meta
  catalog: MedicineCatalogItem[];
  activeStaff: StaffMember;
  shopName?: string;
  isEditingPurchase?: boolean;
  onPreviewCurrentPurchaseInvoice?: () => void;
  onSearchMedexLive?: (
    query: string,
    opts?: { limit?: number; refresh?: boolean; signal?: AbortSignal; silent?: boolean }
  ) => Promise<MedicineCatalogItem[]>;
  transactions?: Transaction[];
  editingTxId?: string;
  supplierPharmacies?: SupplierPharmacy[];
  onSaveSupplierPharmacy?: (
    data: Omit<SupplierPharmacy, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'> & { id?: string }
  ) => Promise<SupplierPharmacy>;
  onDeleteSupplierPharmacy?: (supplierId: string) => Promise<void>;
}

export const PurchaseStepWizard: React.FC<PurchaseStepWizardProps> = ({
  purchaseStep,
  setPurchaseStep,
  supplierCompany,
  setSupplierCompany,
  supplierPhone,
  setSupplierPhone,
  purInvoiceNo,
  setPurInvoiceNo,
  purDateStr,
  setPurDateStr,
  purDiscountStr,
  setPurDiscountStr,
  purVatStr,
  setPurVatStr,
  purPaidStr,
  setPurPaidStr,
  purPaymentMethod,
  setPurPaymentMethod,
  syncPurPricesToCatalog,
  setSyncPurPricesToCatalog,
  submittingPurchase,
  onSubmitPurchase,
  purchaseCart,
  onAddToPurchaseCart,
  onAddCustomToPurchaseCart,
  onUpdatePurchaseCartQty,
  onUpdatePurchaseCartCost,
  onUpdatePurchaseCartItemDetails,
  onRemoveFromPurchaseCart,
  onClearPurchaseCart,
  catalog,
  activeStaff,
  shopName = 'ইকবাল ফার্মেসী',
  isEditingPurchase = false,
  onPreviewCurrentPurchaseInvoice,
  onSearchMedexLive,
  transactions = [],
  editingTxId,
  supplierPharmacies = [],
  onSaveSupplierPharmacy,
}) => {
  // Step 1: Product Search & Pack options state
  const [productSearch, setProductSearch] = useState('');
  const deferredProductSearch = useDeferredValue(productSearch);
  const [medexLiveResults, setMedexLiveResults] = useState<MedicineCatalogItem[]>([]);
  const [medexSearching, setMedexSearching] = useState(false);
  const [isCustomCompanyMode, setIsCustomCompanyMode] = useState(
    !BD_PHARMA_COMPANIES.includes(supplierCompany) && supplierCompany !== 'সকল কোম্পানি'
  );
  const [selectedMed, setSelectedMed] = useState<MedicineCatalogItem | null>(null);
  const [selectedPackUnit, setSelectedPackUnit] = useState<PurchasePackUnit>('box');
  const [packCountInput, setPackCountInput] = useState('1');
  const [unitsPerPackInput, setUnitsPerPackInput] = useState('100');
  const [packRateInput, setPackRateInput] = useState('');
  const [singleTpInput, setSingleTpInput] = useState('');
  const [mrpInput, setMrpInput] = useState('');
  const [showCustomDrugForm, setShowCustomDrugForm] = useState(false);

  // Custom Drug form states (with full Pack Size + Company support)
  const [customBrand, setCustomBrand] = useState('');
  const [customGeneric, setCustomGeneric] = useState('');
  const [customCompany, setCustomCompany] = useState(
    supplierCompany && supplierCompany !== 'সকল কোম্পানি' ? supplierCompany : BD_PHARMA_COMPANIES[0]
  );
  const [customStrength, setCustomStrength] = useState('20 mg');
  const [customForm, setCustomForm] = useState('Tablet');
  const [customPackUnit, setCustomPackUnit] = useState<PurchasePackUnit>('box');
  const [customPackCount, setCustomPackCount] = useState('1');
  const [customUnitsPerPack, setCustomUnitsPerPack] = useState('100');
  const [customTpPrice, setCustomTpPrice] = useState('5.28');
  const [customPackRate, setCustomPackRate] = useState('528.00');
  const [customMrpPrice, setCustomMrpPrice] = useState('6.00');
  const [customPackSizeLabel, setCustomPackSizeLabel] = useState('');
  const [customBatch, setCustomBatch] = useState('B-2601');
  const [customExpiry, setCustomExpiry] = useState('2028-12-31');

  useEffect(() => {
    if (
      supplierCompany &&
      supplierCompany !== 'সকল কোম্পানি' &&
      !BD_PHARMA_COMPANIES.includes(supplierCompany)
    ) {
      setIsCustomCompanyMode(true);
    }
  }, [supplierCompany]);

  // Quick-add Supplier Pharmacy modal state
  const [showQuickSupplierModal, setShowQuickSupplierModal] = useState(false);
  const [quickSupName, setQuickSupName] = useState('');
  const [quickSupPhone, setQuickSupPhone] = useState('');
  const [quickSupWhatsapp, setQuickSupWhatsapp] = useState('');
  const [quickSupSameAsPhone, setQuickSupSameAsPhone] = useState(true);
  const [quickSupAddress, setQuickSupAddress] = useState('');
  const [quickSupNotes, setQuickSupNotes] = useState('');
  const [savingQuickSup, setSavingQuickSup] = useState(false);
  const [quickSupError, setQuickSupError] = useState('');

  const activeSupplierPharmacy = useMemo(
    () =>
      findMatchingSupplierPharmacy(supplierPharmacies, supplierCompany) ||
      findMatchingSupplierPharmacy(supplierPharmacies, supplierPhone),
    [supplierPharmacies, supplierCompany, supplierPhone]
  );

  // Suppliers (sellsAllCompanies !== false), Custom supplier names, or 'সকল কোম্পানি' can search & sell ALL companies' medicines.
  // Specific Pharma Companies (e.g. Square, Incepta, Beximco) can ONLY search & sell THEIR OWN medicines + THEIR custom medicines.
  const isAllCompaniesSupplierMode = useMemo(() => {
    if (!supplierCompany.trim() || supplierCompany === 'সকল কোম্পানি' || supplierCompany === 'All Companies') {
      return true;
    }
    if (activeSupplierPharmacy) {
      return activeSupplierPharmacy.sellsAllCompanies !== false;
    }
    return isCustomCompanyMode;
  }, [supplierCompany, activeSupplierPharmacy, isCustomCompanyMode]);

  useEffect(() => {
    if (supplierCompany && supplierCompany !== 'সকল কোম্পানি' && supplierCompany !== 'All Companies') {
      setCustomCompany(supplierCompany);
    }
  }, [supplierCompany]);

  useEffect(() => {
    if (!isAllCompaniesSupplierMode && selectedMed && !matchesCompanyName(selectedMed.companyName, supplierCompany)) {
      setSelectedMed(null);
    }
  }, [isAllCompaniesSupplierMode, supplierCompany, selectedMed]);

  const activeSupplierWhatsAppTarget =
    activeSupplierPharmacy?.whatsappNumber ||
    activeSupplierPharmacy?.phone ||
    supplierPhone ||
    '';

  const handleSelectSupplierPharmacy = (sp: SupplierPharmacy) => {
    setSupplierCompany(sp.name);
    setSupplierPhone(sp.phone || sp.whatsappNumber || '');
    setIsCustomCompanyMode(true);
  };

  const handleSaveQuickSupplier = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onSaveSupplierPharmacy) return;
    const cleanName = quickSupName.trim();
    const cleanPhone = quickSupPhone.trim();
    const cleanWa = (quickSupSameAsPhone ? cleanPhone : quickSupWhatsapp).trim();
    if (!cleanName) {
      setQuickSupError('সাপ্লায়ার ফার্মেসীর নাম লিখুন।');
      return;
    }
    if (!cleanPhone && !cleanWa) {
      setQuickSupError('অন্তত একটি মোবাইল বা হোয়াটসঅ্যাপ নম্বর দিন।');
      return;
    }
    setSavingQuickSup(true);
    setQuickSupError('');
    try {
      const saved = await onSaveSupplierPharmacy({
        name: cleanName,
        phone: cleanPhone || cleanWa,
        whatsappNumber: cleanWa || cleanPhone,
        address: quickSupAddress.trim() || undefined,
        notes: quickSupNotes.trim() || undefined,
        sellsAllCompanies: true,
      });
      handleSelectSupplierPharmacy(saved);
      setQuickSupName('');
      setQuickSupPhone('');
      setQuickSupWhatsapp('');
      setQuickSupSameAsPhone(true);
      setQuickSupAddress('');
      setQuickSupNotes('');
      setShowQuickSupplierModal(false);
    } catch (err) {
      setQuickSupError((err as Error)?.message || 'সাপ্লায়ার সংরক্ষণ করা যায়নি।');
    } finally {
      setSavingQuickSup(false);
    }
  };

  // Due (বকেয়া) Amount Popup Modal State (amount starts strictly empty)
  const [showDueModal, setShowDueModal] = useState(false);
  const [dueAmountInput, setDueAmountInput] = useState('');
  const [editingDueMedId, setEditingDueMedId] = useState<string | null>(null);
  const [dueReconcileEnabled, setDueReconcileEnabled] = useState(true);
  const [dueSelectedInvoiceIds, setDueSelectedInvoiceIds] = useState<string[]>([]);

  // Unpaid previous purchase invoices across all suppliers & for the currently selected supplier
  const allSupplierDueSummaries = useMemo(
    () => getAllSupplierDueSummaries(transactions, editingTxId),
    [transactions, editingTxId]
  );

  const activeSupplierDueInvoices = useMemo(
    () => getUnpaidPurchaseInvoicesForSupplier(transactions, supplierCompany, editingTxId),
    [transactions, supplierCompany, editingTxId]
  );

  const activeSupplierTotalDue = useMemo(
    () =>
      Number(
        activeSupplierDueInvoices.reduce((sum, tx) => sum + (tx.dueAmount || 0), 0).toFixed(2)
      ),
    [activeSupplierDueInvoices]
  );

  const dueAlreadyInCart = useMemo(
    () =>
      purchaseCart
        .filter((i) => isDueEntryItem(i))
        .reduce((sum, i) => sum + computePurchaseItemMetrics(i).lineTotal, 0),
    [purchaseCart]
  );

  const remainingSuggestedDue = useMemo(
    () => Math.max(0, Number((activeSupplierTotalDue - dueAlreadyInCart).toFixed(2))),
    [activeSupplierTotalDue, dueAlreadyInCart]
  );

  const selectSupplierFromDueSummary = (summary: SupplierDueSummary) => {
    setSupplierCompany(summary.displayName);
    setIsCustomCompanyMode(
      !BD_PHARMA_COMPANIES.includes(summary.displayName) && summary.displayName !== 'সকল কোম্পানি'
    );
    if (summary.phone) {
      setSupplierPhone(summary.phone);
    }
  };

  const handleQuickAddPreviousDue = async (
    summary?: SupplierDueSummary,
    specificInvoice?: Transaction
  ) => {
    const targetCompany = summary?.displayName || supplierCompany;
    if (summary) {
      selectSupplierFromDueSummary(summary);
    }
    const targetInvoices = specificInvoice
      ? [specificInvoice]
      : summary
      ? summary.invoices
      : activeSupplierDueInvoices;
    if (targetInvoices.length === 0) return;

    const rawTotal = Number(
      targetInvoices.reduce((sum, tx) => sum + (tx.dueAmount || 0), 0).toFixed(2)
    );
    const amountToAdd =
      !summary && !specificInvoice && remainingSuggestedDue > 0 ? remainingSuggestedDue : rawTotal;
    if (amountToAdd <= 0) return;

    await onAddCustomToPurchaseCart({
      brandName: 'Due',
      genericName: '',
      companyName:
        targetCompany && targetCompany !== 'সকল কোম্পানি' ? targetCompany : 'Custom / General',
      strength: '',
      dosageForm: 'Due',
      purchasePrice: amountToAdd,
      unitPrice: amountToAdd,
      qty: 1,
      batchNo: '',
      expiryDate: '',
      updateStock: false,
      saveToCatalog: false,
      packUnit: 'piece',
      packCount: 1,
      unitsPerPack: 1,
      packRate: amountToAdd,
      packDetailFormula: '',
      packSize: '',
      reconcilePreviousInvoices: true,
      reconcileInvoiceIds: targetInvoices.map((inv) => inv.id),
    });
  };

  const openDueModal = (existingDueItem?: PurchaseCartItem) => {
    if (existingDueItem) {
      const m = computePurchaseItemMetrics(existingDueItem);
      setEditingDueMedId(existingDueItem.medicineId);
      setDueAmountInput(m.lineTotal > 0 ? String(m.lineTotal) : '');
      setDueReconcileEnabled(existingDueItem.reconcilePreviousInvoices !== false);
      setDueSelectedInvoiceIds(
        existingDueItem.reconcileInvoiceIds || activeSupplierDueInvoices.map((t) => t.id)
      );
    } else {
      setEditingDueMedId(null);
      setDueAmountInput('');
      setDueReconcileEnabled(true);
      setDueSelectedInvoiceIds([]);
    }
    setShowDueModal(true);
  };

  const handleDueModalSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsedAmount = parseFloat(dueAmountInput);
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) return;

    const effectiveInvoiceIds =
      dueSelectedInvoiceIds.length > 0
        ? dueSelectedInvoiceIds
        : activeSupplierDueInvoices.map((t) => t.id);

    if (editingDueMedId) {
      onUpdatePurchaseCartItemDetails(editingDueMedId, {
        brandName: 'Due',
        genericName: '',
        strength: '',
        dosageForm: 'Due',
        packSize: '',
        packUnit: 'piece',
        packCount: 1,
        unitsPerPack: 1,
        qty: 1,
        purchasePrice: parsedAmount,
        unitPrice: parsedAmount,
        packRate: parsedAmount,
        customLineTotal: parsedAmount,
        packDetailFormula: '',
        updateStock: false,
        reconcilePreviousInvoices: dueReconcileEnabled,
        reconcileInvoiceIds: effectiveInvoiceIds,
      });
    } else {
      await onAddCustomToPurchaseCart({
        brandName: 'Due',
        genericName: '',
        companyName:
          supplierCompany && supplierCompany !== 'সকল কোম্পানি'
            ? supplierCompany
            : 'Custom / General',
        strength: '',
        dosageForm: 'Due',
        purchasePrice: parsedAmount,
        unitPrice: parsedAmount,
        qty: 1,
        batchNo: '',
        expiryDate: '',
        updateStock: false,
        saveToCatalog: false,
        packUnit: 'piece',
        packCount: 1,
        unitsPerPack: 1,
        packRate: parsedAmount,
        packDetailFormula: '',
        packSize: '',
        reconcilePreviousInvoices: dueReconcileEnabled,
        reconcileInvoiceIds: effectiveInvoiceIds,
      });
    }

    setDueAmountInput('');
    setEditingDueMedId(null);
    setDueSelectedInvoiceIds([]);
    setShowDueModal(false);
    setProductSearch('');
    setSelectedMed(null);
  };

  // Unified inline click-to-edit state for Step 1, Step 2, Step 3 tables & money fields
  const [editingCell, setEditingCell] = useState<{
    medId: string;
    field:
      | 'step1_pack'
      | 'step1_qty'
      | 'step1_tp'
      | 'step1_lineTp'
      | 'step2_qty'
      | 'step2_lineTp'
      | 'step2_lineVat'
      | 'step2_lineTotal'
      | 'step3_qty'
      | 'step3_bonus'
      | 'step3_tp'
      | 'step3_singleVat'
      | 'step3_lineTp'
      | 'step3_lineVat'
      | 'step3_lineTotal'
      | 'summary_subTotalTp'
      | 'summary_totalVat'
      | 'summary_grandTotal'
      | 'meta_supplier'
      | 'meta_invoiceNo'
      | 'meta_dateStr';
  } | null>(null);
  const [editingVal, setEditingVal] = useState('');
  const [editingPackUnit, setEditingPackUnit] = useState<PurchasePackUnit>('box');
  const [editingPackCount, setEditingPackCount] = useState('1');
  const [editingUnitsPerPack, setEditingUnitsPerPack] = useState('1');

  const startCellEdit = (
    medId: string,
    field: NonNullable<typeof editingCell>['field'],
    initialValue: string | number
  ) => {
    setEditingCell({ medId, field });
    setEditingVal(String(initialValue));
  };

  const scaleCartSubTotalTp = (targetSubTotal: number) => {
    const validItems = purchaseCart.filter((i) => i.brandName.trim().length > 0);
    if (validItems.length === 0) return;
    const safeTarget = Math.max(0.01, Number(targetSubTotal.toFixed(2)));
    const currentSub = validItems.reduce((sum, i) => sum + computePurchaseItemMetrics(i).lineTp, 0);
    if (currentSub <= 0) {
      const perItem = Number((safeTarget / validItems.length).toFixed(2));
      for (const it of validItems) {
        const q = Math.max(1, it.qty || 1);
        onUpdatePurchaseCartItemDetails(it.medicineId, {
          customLineTotal: perItem,
          purchasePrice: Number((perItem / q).toFixed(6)),
          packRate: Number(((perItem / q) * (it.unitsPerPack || 1)).toFixed(4)),
        });
      }
      return;
    }
    const factor = safeTarget / currentSub;
    let allocated = 0;
    validItems.forEach((it, idx) => {
      const m = computePurchaseItemMetrics(it);
      const q = Math.max(1, it.qty || 1);
      const newLineTp =
        idx === validItems.length - 1
          ? Math.max(0.01, Number((safeTarget - allocated).toFixed(2)))
          : Math.max(0.01, Number((m.lineTp * factor).toFixed(2)));
      allocated += newLineTp;
      onUpdatePurchaseCartItemDetails(it.medicineId, {
        customLineTotal: newLineTp,
        purchasePrice: Number((newLineTp / q).toFixed(6)),
        packRate: Number(((newLineTp / q) * (it.unitsPerPack || 1)).toFixed(4)),
      });
    });
  };

  const commitCellEdit = () => {
    if (!editingCell) return;
    const { medId, field } = editingCell;
    const rawStr = editingVal.trim();
    const numVal = parseFloat(rawStr);
    const item = purchaseCart.find((i) => i.medicineId === medId);

    if (field === 'meta_supplier') {
      if (rawStr) setSupplierCompany(rawStr);
    } else if (field === 'meta_invoiceNo') {
      if (rawStr) setPurInvoiceNo(rawStr);
    } else if (field === 'meta_dateStr') {
      if (rawStr) setPurDateStr(rawStr);
    } else if (field === 'summary_subTotalTp') {
      if (!Number.isNaN(numVal) && numVal > 0) {
        scaleCartSubTotalTp(numVal);
      }
    } else if (field === 'summary_totalVat') {
      if (!Number.isNaN(numVal) && numVal >= 0) {
        setPurVatStr(numVal === 0 ? '0' : numVal.toFixed(2));
      } else if (rawStr === '') {
        setPurVatStr('');
      }
    } else if (field === 'summary_grandTotal') {
      if (!Number.isNaN(numVal) && numVal >= 0) {
        const curBeforeDiscount = Number((calculations.subTotalTp + calculations.totalVat).toFixed(2));
        if (numVal <= curBeforeDiscount) {
          setPurDiscountStr(Number((curBeforeDiscount - numVal).toFixed(2)).toFixed(2));
        } else {
          setPurDiscountStr('0');
          const neededSub = Math.max(0.01, Number((numVal - calculations.totalVat).toFixed(2)));
          scaleCartSubTotalTp(neededSub);
        }
      }
    } else if (item) {
      const m = computePurchaseItemMetrics(item);
      const q = m.qty;
      const unitsPerPack = Math.max(1, item.unitsPerPack || 1);

      if (field === 'step1_pack') {
        const pUnit = editingPackUnit;
        const pCount = Math.max(1, parseInt(editingPackCount, 10) || 1);
        const uPerPack = pUnit === 'piece' ? 1 : Math.max(1, parseInt(editingUnitsPerPack, 10) || 1);
        const nextQty = pUnit === 'piece' ? pCount : pCount * uPerPack;
        const unitLbl =
          pUnit === 'box'
            ? 'বক্স'
            : pUnit === 'strip'
            ? 'পাতা'
            : pUnit === 'cartoon'
            ? 'কার্টুন'
            : 'পিস';
        const formula =
          pUnit === 'piece'
            ? `${nextQty} পিস`
            : `${pCount} ${unitLbl} (${uPerPack} পিস/${unitLbl} = ${nextQty} পিস)`;
        onUpdatePurchaseCartItemDetails(medId, {
          packUnit: pUnit,
          packCount: pCount,
          unitsPerPack: uPerPack,
          qty: nextQty,
          customLineTotal: undefined,
          packDetailFormula: formula,
          packSize: formula,
          packRate: Number(((item.purchasePrice || 0) * uPerPack).toFixed(4)),
        });
      } else if (field === 'step1_qty' || field === 'step2_qty' || field === 'step3_qty') {
        if (!Number.isNaN(numVal) && numVal >= 1) {
          const nextQty = Math.max(1, Math.round(numVal));
          const nextPackCount =
            item.packUnit === 'piece'
              ? nextQty
              : Math.max(1, Math.round(nextQty / unitsPerPack));
          const unitLbl =
            item.packUnit === 'box' ? 'বক্স' : item.packUnit === 'strip' ? 'পাতা' : 'পিস';
          const formula =
            item.packUnit === 'piece'
              ? `${nextQty} পিস`
              : `${nextPackCount} ${unitLbl} (${unitsPerPack} পিস/${unitLbl} = ${nextQty} পিস)`;
          onUpdatePurchaseCartItemDetails(medId, {
            qty: nextQty,
            packCount: nextPackCount,
            packDetailFormula: formula,
            customLineTotal: undefined,
          });
        }
      } else if (field === 'step1_tp' || field === 'step3_tp') {
        if (!Number.isNaN(numVal) && numVal > 0) {
          onUpdatePurchaseCartItemDetails(medId, {
            purchasePrice: numVal,
            customLineTotal: undefined,
            packRate: Number((numVal * unitsPerPack).toFixed(4)),
          });
        }
      } else if (field === 'step1_lineTp' || field === 'step2_lineTp' || field === 'step3_lineTp') {
        if (!Number.isNaN(numVal) && numVal >= 0) {
          const exactLineTp = Number(numVal.toFixed(2));
          const unitTp = q > 0 ? Number((exactLineTp / q).toFixed(6)) : 0;
          onUpdatePurchaseCartItemDetails(medId, {
            customLineTotal: exactLineTp,
            purchasePrice: unitTp,
            packRate: Number((unitTp * unitsPerPack).toFixed(4)),
          });
        }
      } else if (field === 'step3_bonus') {
        if (!Number.isNaN(numVal) && numVal >= 0) {
          onUpdatePurchaseCartItemDetails(medId, {
            bonusQty: Math.max(0, Math.round(numVal)),
          });
        }
      } else if (field === 'step3_singleVat') {
        if (!Number.isNaN(numVal) && numVal >= 0) {
          const approxRate = m.tp > 0 ? Number(((numVal / m.tp) * 100).toFixed(2)) : 0;
          setPurVatStr('');
          onUpdatePurchaseCartItemDetails(medId, {
            pieceVatAmount: numVal,
            vatPercent: approxRate,
            vatAmount: Number((numVal * q).toFixed(2)),
            productVatMode: 'piece_vat',
          });
        }
      } else if (field === 'step2_lineVat' || field === 'step3_lineVat') {
        if (!Number.isNaN(numVal) && numVal >= 0) {
          const exactLineVat = Number(numVal.toFixed(2));
          const sVat = q > 0 ? Number((exactLineVat / q).toFixed(4)) : 0;
          const approxRate = m.lineTp > 0 ? Number(((exactLineVat / m.lineTp) * 100).toFixed(2)) : 0;
          setPurVatStr('');
          onUpdatePurchaseCartItemDetails(medId, {
            productVatMode: '৳',
            vatAmount: exactLineVat,
            pieceVatAmount: sVat,
            vatPercent: approxRate,
            bonusVatAmount: 0,
            bonusVatRate: 0,
          });
        }
      } else if (field === 'step2_lineTotal' || field === 'step3_lineTotal') {
        if (!Number.isNaN(numVal) && numVal >= 0) {
          const targetLineTotal = Number(numVal.toFixed(2));
          const nextLineTp = Math.max(0.01, Number((targetLineTotal - m.lineVat).toFixed(2)));
          const unitTp = q > 0 ? Number((nextLineTp / q).toFixed(6)) : 0;
          onUpdatePurchaseCartItemDetails(medId, {
            customLineTotal: nextLineTp,
            purchasePrice: unitTp,
            packRate: Number((unitTp * unitsPerPack).toFixed(4)),
          });
        }
      }
    }

    setEditingCell(null);
    setEditingVal('');
  };

  // Live direct search against https://medex.com.bd/ in Step 1 product search
  useEffect(() => {
    const q = productSearch.trim();
    if (!onSearchMedexLive || selectedMed || q.length < 2) {
      setMedexLiveResults([]);
      setMedexSearching(false);
      return;
    }
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setMedexSearching(true);
      try {
        const items = await onSearchMedexLive(q, { limit: 20, signal: controller.signal });
        if (!controller.signal.aborted) {
          setMedexLiveResults(items);
        }
      } catch {
        // fallback cleanly
      } finally {
        if (!controller.signal.aborted) {
          setMedexSearching(false);
        }
      }
    }, 400);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [productSearch, selectedMed]);

  const expandedCatalog = useMemo(() => {
    return expandCatalogWithVariantsForSearch(catalog);
  }, [catalog]);

  // Search Results for Step 1 (Local + Live MedEx)
  // Suppliers / সকল কোম্পানি see ALL companies; Specific Pharma Companies strictly see ONLY their own + their custom medicines
  const searchResults = useMemo(() => {
    const q = deferredProductSearch.trim();
    if (!q) return [];

    const filteredCatalog = isAllCompaniesSupplierMode
      ? expandedCatalog
      : expandedCatalog.filter((m) => matchesCompanyName(m.companyName, supplierCompany));

    const localMatches = searchCatalogVariantsForInvoice(filteredCatalog, q, 22);

    const scopedMedexResults = isAllCompaniesSupplierMode
      ? medexLiveResults
      : medexLiveResults.filter((mx) => matchesCompanyName(mx.companyName, supplierCompany));

    if (scopedMedexResults.length === 0) return localMatches;

    const merged: MedicineCatalogItem[] = [];
    const seen = new Set<string>();
    for (const mx of scopedMedexResults) {
      const mxShort = getShortDosageForm(mx.dosageForm).toLowerCase();
      const key = `${mx.brandName.trim().toLowerCase()}__${(mx.strength || '').trim().toLowerCase()}__${mxShort}`;
      if (!seen.has(key)) {
        seen.add(key);
        const dbMatch =
          localMatches.find(
            (l) =>
              (mx.medexBrandId && l.medexBrandId === mx.medexBrandId) ||
              `${l.brandName.trim().toLowerCase()}__${(l.strength || '').trim().toLowerCase()}__${getShortDosageForm(l.dosageForm).toLowerCase()}` === key
          ) ||
          filteredCatalog.find(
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
    return merged.slice(0, 26);
  }, [
    expandedCatalog,
    deferredProductSearch,
    supplierCompany,
    isAllCompaniesSupplierMode,
    medexLiveResults,
  ]);

  // Handle selecting a medicine from search
  const handleSelectMedicine = (med: MedicineCatalogItem) => {
    if (isDueEntryItem(med)) {
      setSelectedMed(null);
      setProductSearch('');
      openDueModal();
      return;
    }
    setSelectedMed(med);
    const displayLabel = med.variantDisplayName || med.brandName;
    setProductSearch(`${displayLabel} (${med.strength || med.dosageForm}) - ${med.companyName}`);
    const defaultTp =
      typeof med.purchasePrice === 'number' && med.purchasePrice > 0
        ? med.purchasePrice
        : Number((med.unitPrice * 0.88).toFixed(2));
    setSingleTpInput(defaultTp.toFixed(2));
    setMrpInput(med.unitPrice.toFixed(2));

    // Determine default pack size based on dosage form
    const isSyrupOrSusp =
      med.dosageForm.toLowerCase().includes('syrup') ||
      med.dosageForm.toLowerCase().includes('susp') ||
      med.dosageForm.toLowerCase().includes('drop');

    if (isSyrupOrSusp) {
      setSelectedPackUnit('piece');
      setPackCountInput('1');
      setUnitsPerPackInput('1');
      setPackRateInput(defaultTp.toFixed(2));
    } else {
      setSelectedPackUnit('box');
      setPackCountInput('1');
      const unitsPerStrip = med.unitsPerStrip || 10;
      const defaultBoxUnits =
        typeof med.unitsPerBox === 'number' && med.unitsPerBox > 0
          ? med.unitsPerBox
          : unitsPerStrip * 10;
      setUnitsPerPackInput(String(defaultBoxUnits));
      setPackRateInput((defaultTp * defaultBoxUnits).toFixed(2));
    }
  };

  // Add Item to Purchase Cart from Step 1
  const handleAddItemToCart = () => {
    if (!selectedMed) return;

    const count = Math.max(1, parseInt(packCountInput, 10) || 1);
    const unitsPerPack = Math.max(1, parseInt(unitsPerPackInput, 10) || 1);
    const totalPcs = selectedPackUnit === 'piece' ? count : count * unitsPerPack;
    const singleTp = Math.max(0.01, parseFloat(singleTpInput) || selectedMed.purchasePrice || 1);
    const packRate =
      parseFloat(packRateInput) || Number((singleTp * unitsPerPack).toFixed(2));
    const mrp = Math.max(0.1, parseFloat(mrpInput) || selectedMed.unitPrice || 1);

    const packFormula =
      selectedPackUnit === 'cartoon'
        ? `${count} কার্টুন (${unitsPerPack} পিস/কার্টুন = ${totalPcs} পিস)`
        : selectedPackUnit === 'box'
        ? `${count} বক্স (${unitsPerPack} পিস/বক্স = ${totalPcs} পিস)`
        : selectedPackUnit === 'strip'
        ? `${count} পাতা (${unitsPerPack} পিস/পাতা = ${totalPcs} পিস)`
        : `${totalPcs} পিস`;

    onAddToPurchaseCart(selectedMed, totalPcs, {
      packUnit: selectedPackUnit,
      packCount: count,
      unitsPerPack,
      packRate,
      packDetailFormula: packFormula,
      customCost: singleTp,
      updateStock: true,
    });

    // Reset selection for next product
    setSelectedMed(null);
    setProductSearch('');
    setPackCountInput('1');
    setPackRateInput('');
    setSingleTpInput('');
    setMrpInput('');
  };

  // Add Custom Drug from Step 1 (with full Pack Size support)
  const handleAddCustomDrugSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!customBrand.trim()) return;

    if (isDueEntryItem({ brandName: customBrand.trim(), dosageForm: customForm })) {
      const dueAmt = parseFloat(customPackRate) || parseFloat(customTpPrice) || 0;
      if (dueAmt <= 0) {
        openDueModal();
        return;
      }
      await onAddCustomToPurchaseCart({
        brandName: 'Due',
        genericName: '',
        companyName:
          customCompany.trim() ||
          (supplierCompany && supplierCompany !== 'সকল কোম্পানি'
            ? supplierCompany
            : 'Custom / General'),
        strength: '',
        dosageForm: 'Due',
        purchasePrice: dueAmt,
        unitPrice: dueAmt,
        qty: 1,
        batchNo: '',
        expiryDate: '',
        updateStock: false,
        saveToCatalog: false,
        packUnit: 'piece',
        packCount: 1,
        unitsPerPack: 1,
        packRate: dueAmt,
        packDetailFormula: '',
        packSize: '',
        reconcilePreviousInvoices: true,
        reconcileInvoiceIds: activeSupplierDueInvoices.map((inv) => inv.id),
      });
      setCustomBrand('');
      setCustomGeneric('');
      setCustomTpPrice('');
      setCustomPackRate('');
      setShowCustomDrugForm(false);
      return;
    }

    const pCount = Math.max(1, parseInt(customPackCount, 10) || 1);
    const uPerPack =
      customPackUnit === 'piece' ? 1 : Math.max(1, parseInt(customUnitsPerPack, 10) || 1);
    const totalPcs = customPackUnit === 'piece' ? pCount : pCount * uPerPack;

    const parsedTp = Math.max(0.01, parseFloat(customTpPrice) || 1);
    const parsedPackRate =
      customPackUnit === 'piece'
        ? parsedTp
        : parseFloat(customPackRate) > 0
        ? parseFloat(customPackRate)
        : Number((parsedTp * uPerPack).toFixed(2));
    const parsedMrp = Math.max(0.1, parseFloat(customMrpPrice) || parsedTp * 1.15);

    const unitLblBn =
      customPackUnit === 'box'
        ? 'বক্স'
        : customPackUnit === 'strip'
        ? 'পাতা'
        : customPackUnit === 'cartoon'
        ? 'কার্টুন'
        : 'পিস';
    const packFormula =
      customPackUnit === 'piece'
        ? `${totalPcs} পিস`
        : `${pCount} ${unitLblBn} (${uPerPack} পিস/${unitLblBn} = ${totalPcs} পিস)`;
    const resolvedPackSize =
      customPackSizeLabel.trim() ||
      (customPackUnit === 'piece'
        ? `${uPerPack} পিস`
        : `${pCount} × ${uPerPack} (${totalPcs} pcs)`);

    const resolvedCompany = !isAllCompaniesSupplierMode
      ? supplierCompany.trim()
      : resolveCanonicalMedicineCompany({
          catalog,
          brandName: customBrand.trim(),
          strength: customStrength.trim(),
          dosageForm: customForm,
          candidateCompany:
            customCompany.trim() === supplierCompany.trim() && isCustomCompanyMode
              ? ''
              : customCompany.trim(),
          invoiceSupplierCompany: supplierCompany,
        });

    await onAddCustomToPurchaseCart({
      brandName: customBrand.trim(),
      genericName: customGeneric.trim() || undefined,
      companyName: resolvedCompany,
      strength: customStrength.trim(),
      dosageForm: customForm,
      purchasePrice: parsedTp,
      unitPrice: parsedMrp,
      qty: totalPcs,
      batchNo: customBatch.trim() || 'B-2601',
      expiryDate: customExpiry.trim() || '2028-12-31',
      updateStock: true,
      saveToCatalog: true,
      packUnit: customPackUnit,
      packCount: pCount,
      unitsPerPack: uPerPack,
      packRate: parsedPackRate,
      packDetailFormula: packFormula,
      packSize: resolvedPackSize,
    });

    setCustomBrand('');
    setCustomGeneric('');
    setCustomPackCount('1');
    setCustomPackSizeLabel('');
    setShowCustomDrugForm(false);
  };

  // Financial Calculations for Purchase Cart (Unified single source of truth)
  const calculations = useMemo(() => {
    return computePurchaseCartTotals(purchaseCart, {
      discount: Math.max(0, parseFloat(purDiscountStr) || 0),
      vatOverrideStr: purVatStr,
      paidAmountStr: purPaidStr,
    });
  }, [purchaseCart, purDiscountStr, purVatStr, purPaidStr]);

  const [copiedWhatsAppType, setCopiedWhatsAppType] = useState<'cart' | 'invoice' | null>(null);

  const handleCopyWhatsAppText = async (type: 'cart' | 'invoice', text: string) => {
    try {
      await navigator.clipboard?.writeText(text);
      setCopiedWhatsAppType(type);
      setTimeout(() => setCopiedWhatsAppType(null), 2000);
    } catch {
      // Clipboard fallback ignored silently
    }
  };

  const cartWhatsAppText = useMemo(
    () =>
      buildPurchaseCartWhatsAppText(purchaseCart, {
        shopName,
        supplierCompany,
        dateStr: purDateStr,
        catalog,
      }),
    [purchaseCart, shopName, supplierCompany, purDateStr, catalog]
  );

  const cartWhatsAppHref = useMemo(
    () => getWhatsAppShareHref(cartWhatsAppText, activeSupplierWhatsAppTarget),
    [cartWhatsAppText, activeSupplierWhatsAppTarget]
  );

  const invoiceWhatsAppText = useMemo(
    () =>
      buildPurchaseInvoiceWhatsAppTextFromCart(purchaseCart, {
        shopName,
        supplierCompany,
        invoiceNo: purInvoiceNo,
        dateStr: purDateStr,
        discount: Math.max(0, parseFloat(purDiscountStr) || 0),
        vatOverrideStr: purVatStr,
        paidAmountStr: purPaidStr,
        catalog,
      }),
    [
      purchaseCart,
      shopName,
      supplierCompany,
      purInvoiceNo,
      purDateStr,
      purDiscountStr,
      purVatStr,
      purPaidStr,
      catalog,
    ]
  );

  const invoiceWhatsAppHref = useMemo(
    () => getWhatsAppShareHref(invoiceWhatsAppText, activeSupplierWhatsAppTarget),
    [invoiceWhatsAppText, activeSupplierWhatsAppTarget]
  );

  return (
    <div className="p-3 sm:p-5 space-y-4 bg-[#0B1F1A] text-white">
      {/* =========================================================================
          TOP PROGRESS BAR / 3-STEP WIZARD TABS
          ========================================================================= */}
      <div className="bg-[#112620] p-3 sm:p-4 rounded-xl border border-emerald-800/50 shadow-xs">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 sm:gap-3">
          {/* Step 1 Button */}
          <button
            type="button"
            onClick={() => setPurchaseStep(1)}
            className={`p-2.5 sm:p-3 rounded-lg border text-left transition-all cursor-pointer flex items-center justify-between gap-2 ${
              purchaseStep === 1
                ? 'bg-[#24CFA4] text-[#042A21] border-[#24CFA4] shadow-sm ring-2 ring-[#24CFA4]/30'
                : 'bg-[#0E241E] border-emerald-800/50 text-emerald-100 hover:bg-[#15322A]'
            }`}
          >
            <div className="min-w-0">
              <div className="flex items-center gap-2 text-xs font-bold truncate">
                <span
                  className={`w-5 h-5 rounded-full flex items-center justify-center text-[11px] shrink-0 font-bold ${
                    purchaseStep === 1 ? 'bg-[#042A21] text-[#24CFA4]' : 'bg-[#153D32] text-[#3BE5B9]'
                  }`}
                >
                  ১
                </span>
                <span>১ম ধাপ: কোম্পানি ও প্রোডাক্ট নির্বাচন</span>
              </div>
              <div
                className={`text-[10px] mt-0.5 truncate ${
                  purchaseStep === 1 ? 'text-[#042A21]/80 font-medium' : 'text-emerald-200/65'
                }`}
              >
                কোম্পানি/সাপ্লায়ার, প্রোডাক্ট, প্যাক সাইজ ও পরিমাণ
              </div>
            </div>
            <span className="text-xs font-mono tabular-nums font-bold">
              {purchaseCart.length > 0 && `(${purchaseCart.length})`}
            </span>
          </button>

          {/* Step 2 Button */}
          <button
            type="button"
            onClick={() => setPurchaseStep(2)}
            className={`p-2.5 sm:p-3 rounded-lg border text-left transition-all cursor-pointer flex items-center justify-between gap-2 ${
              purchaseStep === 2
                ? 'bg-[#24CFA4] text-[#042A21] border-[#24CFA4] shadow-sm ring-2 ring-[#24CFA4]/30'
                : purchaseCart.length > 0
                ? 'bg-[#0E241E] border-emerald-800/50 text-emerald-100 hover:bg-[#15322A]'
                : 'bg-[#0A1915] border-emerald-900/40 text-emerald-200/40'
            }`}
          >
            <div className="min-w-0">
              <div className="flex items-center gap-2 text-xs font-bold truncate">
                <span
                  className={`w-5 h-5 rounded-full flex items-center justify-center text-[11px] shrink-0 font-bold ${
                    purchaseStep === 2 ? 'bg-[#042A21] text-[#24CFA4]' : 'bg-[#153D32] text-[#3BE5B9]'
                  }`}
                >
                  ২
                </span>
                <span>২য় ধাপ: বোনাস, ভ্যাট ও টিপি হিসাব</span>
              </div>
              <div
                className={`text-[10px] mt-0.5 truncate ${
                  purchaseStep === 2 ? 'text-[#042A21]/80 font-medium' : 'text-emerald-200/65'
                }`}
              >
                বোনাস, ভ্যাট%, সিঙ্গেল ও মোট টিপি/ভ্যাট
              </div>
            </div>
            <span
              className={`text-xs font-mono tabular-nums font-bold ${
                purchaseStep === 2 ? 'text-[#042A21]' : 'text-[#3BE5B9]'
              }`}
            >
              {purchaseCart.length > 0 && `৳${calculations.subTotalTp.toFixed(0)}`}
            </span>
          </button>

          {/* Step 3 Button */}
          <button
            type="button"
            onClick={() => setPurchaseStep(3)}
            className={`p-2.5 sm:p-3 rounded-lg border text-left transition-all cursor-pointer flex items-center justify-between gap-2 ${
              purchaseStep === 3
                ? 'bg-[#24CFA4] text-[#042A21] border-[#24CFA4] shadow-sm ring-2 ring-[#24CFA4]/30'
                : purchaseCart.length > 0
                ? 'bg-[#0E241E] border-emerald-800/50 text-emerald-100 hover:bg-[#15322A]'
                : 'bg-[#0A1915] border-emerald-900/40 text-emerald-200/40'
            }`}
          >
            <div className="min-w-0">
              <div className="flex items-center gap-2 text-xs font-bold truncate">
                <span
                  className={`w-5 h-5 rounded-full flex items-center justify-center text-[11px] shrink-0 font-bold ${
                    purchaseStep === 3 ? 'bg-[#042A21] text-[#24CFA4]' : 'bg-[#153D32] text-[#3BE5B9]'
                  }`}
                >
                  ৩
                </span>
                <span>৩য় ধাপ: প্রিভিউ/সংশোধন ও সম্পন্ন</span>
              </div>
              <div
                className={`text-[10px] mt-0.5 truncate ${
                  purchaseStep === 3 ? 'text-[#042A21]/80 font-medium' : 'text-emerald-200/65'
                }`}
              >
                চালান প্রিভিউ, সংশোধন, পেমেন্ট ও স্টক বৃদ্ধি
              </div>
            </div>
            <span
              className={`text-xs font-mono tabular-nums font-bold ${
                purchaseStep === 3 ? 'text-[#042A21]' : 'text-[#3BE5B9]'
              }`}
            >
              {purchaseCart.length > 0 && `৳${calculations.grandTotal.toFixed(0)}`}
            </span>
          </button>
        </div>
      </div>

      {/* =========================================================================
          STEP 1: COMPANY SELECTION, PRODUCT SELECTION, PACK SIZE, QUANTITY
          ========================================================================= */}
      {purchaseStep === 1 && (
        <div className="space-y-4 animate-in fade-in duration-150">
          {/* Company Selection & Challan Header Box */}
          <div className="bg-[#112620] p-4 sm:p-5 rounded-xl border border-emerald-800/50 shadow-xs space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-emerald-800/50 pb-2.5">
              <div className="flex items-center gap-2">
                <span className="w-6 h-6 rounded-full bg-[#24CFA4] text-[#042A21] flex items-center justify-center text-xs font-extrabold">
                  ১
                </span>
                <h3 className="text-sm font-bold text-white">
                  সরবরাহকারী কোম্পানি / ফার্মেসী ও চালান পরিচিতি
                </h3>
              </div>
              <div className="text-xs text-emerald-200/70">
                অপারেটর: <strong className="text-white">{activeStaff.name}</strong>
              </div>
            </div>

            {/* Supplier Pharmacies Quick Bar (Sells All Companies) */}
            {(supplierPharmacies.length > 0 || onSaveSupplierPharmacy) && (
              <div className="p-3 rounded-xl bg-[#0E241E] border border-emerald-700/50 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-bold text-[#45EBBE]">
                    <Store className="w-4 h-4 shrink-0" />
                    <span>সাপ্লায়ার ফার্মেসী (সকল কোম্পানির ঔষধ)</span>
                  </div>
                  {onSaveSupplierPharmacy && (
                    <button
                      type="button"
                      onClick={() => {
                        setQuickSupError('');
                        setShowQuickSupplierModal(true);
                      }}
                      className="px-2.5 py-1 text-[11px] font-bold bg-[#153D32] hover:bg-[#1B4E40] text-[#45EBBE] border border-emerald-600/50 rounded-lg inline-flex items-center gap-1 cursor-pointer transition-colors"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>নতুন সাপ্লায়ার ফার্মেসী</span>
                    </button>
                  )}
                </div>

                {supplierPharmacies.length > 0 ? (
                  <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5">
                    {supplierPharmacies.map((sp) => {
                      const isSelected = activeSupplierPharmacy?.id === sp.id;
                      return (
                        <button
                          key={sp.id}
                          type="button"
                          onClick={() => handleSelectSupplierPharmacy(sp)}
                          className={`px-3 py-1.5 rounded-lg border text-xs font-semibold transition-all whitespace-nowrap shrink-0 flex items-center gap-1.5 cursor-pointer ${
                            isSelected
                              ? 'bg-[#24CFA4] text-[#042A21] border-[#24CFA4] font-extrabold shadow-xs'
                              : 'bg-[#0A1915] hover:bg-[#15322A] text-emerald-100 border-emerald-800/60'
                          }`}
                        >
                          <Store className="w-3.5 h-3.5 shrink-0" />
                          <span>{sp.name}</span>
                          <span
                            className={`text-[10px] font-mono tabular-nums ${
                              isSelected ? 'text-[#042A21]/80' : 'text-emerald-300/70'
                            }`}
                          >
                            ({sp.whatsappNumber || sp.phone})
                          </span>
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <p className="text-[11px] text-emerald-200/70">
                    এখনো কোনো সাপ্লায়ার ফার্মেসী যোগ করা হয়নি। উপরে &ldquo;নতুন সাপ্লায়ার ফার্মেসী&rdquo; বোতামে ক্লিক করে মোবাইল ও হোয়াটসঅ্যাপ নম্বরসহ যোগ করুন।
                  </p>
                )}

                {(activeSupplierPharmacy || supplierPhone.trim()) && (
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-emerald-800/40 text-xs">
                    <div className="flex flex-wrap items-center gap-2 text-emerald-100">
                      <span className="font-bold text-white">
                        {activeSupplierPharmacy?.name || supplierCompany}
                      </span>
                      {activeSupplierPharmacy?.sellsAllCompanies !== false && (
                        <span className="px-2 py-0.5 text-[10px] font-bold bg-[#153D32] text-[#45EBBE] border border-emerald-700/50 rounded-md">
                          সকল কোম্পানির ঔষধ
                        </span>
                      )}
                      {activeSupplierPharmacy?.address && (
                        <span className="text-[11px] text-emerald-200/65">
                          · {activeSupplierPharmacy.address}
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {getTelHref(activeSupplierPharmacy?.phone || supplierPhone) && (
                        <a
                          href={getTelHref(activeSupplierPharmacy?.phone || supplierPhone)}
                          className="px-2.5 py-1 bg-[#153D32] hover:bg-[#1B4E40] text-emerald-100 border border-emerald-700/50 rounded-lg text-[11px] font-mono font-bold inline-flex items-center gap-1 transition-colors"
                          title="সরাসরি কল করুন"
                        >
                          <Phone className="w-3 h-3 text-[#3BE5B9]" />
                          <span>{activeSupplierPharmacy?.phone || supplierPhone}</span>
                        </a>
                      )}
                      {getWhatsAppChatHref(activeSupplierWhatsAppTarget) && (
                        <a
                          href={getWhatsAppChatHref(activeSupplierWhatsAppTarget)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="px-2.5 py-1 bg-[#25D366] hover:bg-[#1ebe5d] text-white rounded-lg text-[11px] font-bold inline-flex items-center gap-1 shadow-2xs transition-colors"
                          title="সাপ্লায়ারকে হোয়াটসঅ্যাপে মেসেজ পাঠান"
                        >
                          <MessageCircle className="w-3 h-3" />
                          <span>WhatsApp মেসেজ</span>
                        </a>
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 text-xs">
              {/* Company Selection (List vs Custom / Supplier Pharmacy) */}
              <div className="sm:col-span-2 space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <label className="font-bold text-emerald-100">
                    সরবরাহকারী কোম্পানি / ফার্মেসী *
                  </label>
                  <label className="inline-flex items-center gap-1 text-[11px] text-[#3BE5B9] font-semibold cursor-pointer">
                    <input
                      type="checkbox"
                      checked={isCustomCompanyMode}
                      onChange={(e) => {
                        setIsCustomCompanyMode(e.target.checked);
                        if (!e.target.checked) setSupplierCompany(BD_PHARMA_COMPANIES[0]);
                      }}
                      className="w-3.5 h-3.5 rounded accent-[#24CFA4]"
                    />
                    <span>কাস্টম নাম / ফার্মেসী</span>
                  </label>
                </div>

                {isCustomCompanyMode ? (
                  <div className="space-y-1">
                    <input
                      type="text"
                      required
                      list="purchase-supplier-due-history-list"
                      value={supplierCompany}
                      onChange={(e) => {
                        const nextVal = e.target.value;
                        setSupplierCompany(nextVal);
                        const matchedSp = findMatchingSupplierPharmacy(supplierPharmacies, nextVal);
                        if (matchedSp) {
                          setSupplierPhone(matchedSp.phone || matchedSp.whatsappNumber || '');
                        }
                      }}
                      placeholder="যেমন: Belal Pharmacy Odar Hat / লোকাল ডিপো"
                      className="w-full px-3 py-2 text-xs border border-emerald-700/60 rounded-lg bg-[#0A1915] font-semibold text-white placeholder-emerald-200/35 focus:border-[#24CFA4] focus:outline-none"
                    />
                    <datalist id="purchase-supplier-due-history-list">
                      {supplierPharmacies.map((sp) => (
                        <option key={sp.id} value={sp.name}>
                          সাপ্লায়ার ফার্মেসী · WhatsApp: {sp.whatsappNumber || sp.phone}
                        </option>
                      ))}
                      {allSupplierDueSummaries.map((s) => (
                        <option key={s.normalizedKey} value={s.displayName}>
                          বকেয়া: ৳{formatCleanMoney(s.totalDue)} ({s.invoiceCount}টি ইনভয়েস)
                        </option>
                      ))}
                    </datalist>
                    <p className="text-[10.5px] text-emerald-200/65">
                      সাপ্লায়ার ফার্মেসী বা কাস্টম নাম দিলে সকল কোম্পানির ঔষধ সার্চ করে এক চালানে যোগ করা যাবে।
                    </p>
                  </div>
                ) : (
                  <select
                    value={supplierCompany}
                    onChange={(e) => setSupplierCompany(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-[#0A1915] border border-emerald-800/60 rounded-lg font-semibold text-white focus:border-[#24CFA4] focus:outline-none"
                  >
                    <option value="সকল কোম্পানি">🌐 সকল কোম্পানি (All Pharma Companies)</option>
                    {BD_PHARMA_COMPANIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                )}
              </div>

              {/* Supplier Phone / WhatsApp */}
              <div>
                <label className="block font-bold text-emerald-100 mb-1">
                  মোবাইল / WhatsApp
                </label>
                <input
                  type="text"
                  value={supplierPhone}
                  onChange={(e) => setSupplierPhone(e.target.value)}
                  placeholder="01XXXXXXXXX"
                  className="w-full px-3 py-2 text-xs border border-emerald-800/60 rounded-lg font-mono tabular-nums font-bold text-white bg-[#0A1915] placeholder-emerald-200/35 focus:border-[#24CFA4] focus:outline-none"
                />
              </div>

              {/* Challan / Invoice No */}
              <div>
                <label className="block font-bold text-emerald-100 mb-1">
                  চালান / মেমো নম্বর *
                </label>
                <input
                  type="text"
                  required
                  value={purInvoiceNo}
                  onChange={(e) => setPurInvoiceNo(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-emerald-800/60 rounded-lg font-mono tabular-nums font-bold text-white bg-[#0A1915] focus:border-[#24CFA4] focus:outline-none"
                />
              </div>

              {/* Challan Date */}
              <div>
                <label className="block font-bold text-emerald-100 mb-1">
                  চালানের তারিখ *
                </label>
                <input
                  type="date"
                  required
                  value={purDateStr}
                  onChange={(e) => setPurDateStr(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-emerald-800/60 rounded-lg font-mono tabular-nums text-white bg-[#0A1915] focus:border-[#24CFA4] focus:outline-none [color-scheme:dark]"
                />
              </div>
            </div>

            {/* Auto-Suggestion Banner for Supplier Previous Due & Reconciliation */}
            {activeSupplierTotalDue > 0 && (
              <div className="p-3 bg-rose-950/50 border border-rose-700/50 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs">
                <div className="space-y-1">
                  <div className="font-bold text-rose-100 flex flex-wrap items-center gap-1.5">
                    <span>
                      ⚠️ &ldquo;{supplierCompany}&rdquo;-এর পূর্বের {activeSupplierDueInvoices.length}টি ইনভয়েসে মোট বকেয়া রয়েছে:{' '}
                      <span className="font-mono tabular-nums text-rose-300">৳{formatCleanMoney(activeSupplierTotalDue)}</span>
                    </span>
                    {dueAlreadyInCart > 0 && (
                      <span className="px-1.5 py-0.5 text-[10.5px] bg-[#153D32] text-[#45EBBE] border border-emerald-700/50 rounded font-mono tabular-nums">
                        কার্টে যুক্ত: ৳{formatCleanMoney(dueAlreadyInCart)}
                      </span>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-rose-200">
                    {activeSupplierDueInvoices.map((inv) => (
                      <button
                        key={inv.id}
                        type="button"
                        onClick={() => handleQuickAddPreviousDue(undefined, inv)}
                        className="px-2 py-0.5 bg-[#0A1915] hover:bg-rose-900/60 border border-rose-700/60 rounded font-mono tabular-nums text-[10.5px] text-rose-100 cursor-pointer"
                        title="এই একটি ইনভয়েসের বকেয়া যোগ ও সমন্বয় করুন"
                      >
                        {inv.invoiceNo} ({inv.dateStr}) · ৳{formatCleanMoney(inv.dueAmount)} +
                      </button>
                    ))}
                  </div>
                </div>

                {remainingSuggestedDue > 0 && (
                  <button
                    type="button"
                    onClick={() => handleQuickAddPreviousDue()}
                    className="px-3.5 py-2 text-xs font-bold text-white bg-rose-600 hover:bg-rose-700 rounded-lg shadow-2xs cursor-pointer whitespace-nowrap shrink-0"
                  >
                    + পূর্বের Due (৳{formatCleanMoney(remainingSuggestedDue)}) যোগ ও সমন্বয় করুন
                  </button>
                )}
              </div>
            )}

            {activeSupplierTotalDue === 0 && allSupplierDueSummaries.length > 0 && (
              <div className="p-2.5 bg-amber-950/35 border border-amber-700/40 rounded-xl flex flex-wrap items-center gap-2 text-xs">
                <span className="font-bold text-amber-200 text-[11px]">
                  পূর্বের বকেয়া থাকা সরবরাহকারী (ক্লিক করে নির্বাচন করুন):
                </span>
                {allSupplierDueSummaries.slice(0, 6).map((s) => (
                  <button
                    key={s.normalizedKey}
                    type="button"
                    onClick={() => selectSupplierFromDueSummary(s)}
                    className="px-2.5 py-1 bg-[#0A1915] hover:bg-amber-900/40 border border-amber-700/50 rounded-md text-[11px] font-semibold text-amber-100 cursor-pointer flex items-center gap-1.5"
                  >
                    <span>{s.displayName}</span>
                    <span className="font-mono tabular-nums font-bold text-rose-300">
                      — ৳{formatCleanMoney(s.totalDue)} Due
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Product Selection, Pack Size & Quantity Box */}
          <div className="bg-[#112620] p-4 sm:p-5 rounded-xl border border-emerald-800/50 shadow-xs space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-emerald-800/50 pb-2.5">
              <div className="flex items-center gap-2">
                <span className="p-1.5 rounded-lg bg-[#153D32] text-[#3BE5B9]">
                  <PackagePlus className="w-4 h-4" />
                </span>
                <h3 className="text-sm font-bold text-white">
                  ঔষধ / প্রোডাক্ট নির্বাচন, প্যাক সাইজ ও পরিমাণ নির্ধারণ
                </h3>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => openDueModal()}
                  className="px-2.5 py-1 text-xs font-bold text-rose-200 bg-rose-950/60 hover:bg-rose-900/70 border border-rose-700/60 rounded-lg cursor-pointer"
                  title="পূর্বের বকেয়া (Due) টাকা যোগ করুন"
                >
                  + বকেয়া (Due) যোগ করুন
                </button>
                <button
                  type="button"
                  onClick={() => setShowCustomDrugForm(!showCustomDrugForm)}
                  className="px-2.5 py-1 text-xs font-semibold text-[#45EBBE] bg-[#153D32] hover:bg-[#1B4E40] border border-emerald-700/50 rounded-lg cursor-pointer"
                >
                  {showCustomDrugForm ? 'সার্চে ফিরে যান' : '+ নতুন কাস্টম প্রোডাক্ট যোগ করুন'}
                </button>
              </div>
            </div>

            {showCustomDrugForm ? (
              /* Custom Drug Manual Entry Form (with full Pack Size + Company + Live Calculation) */
              <form onSubmit={handleAddCustomDrugSubmit} className="p-3.5 bg-[#0E241E] rounded-xl border border-emerald-700/50 space-y-3">
                <div className="font-bold text-xs text-[#45EBBE]">
                  ক্যাটালগে না থাকা নতুন ওষুধ বা সার্জিক্যাল আইটেম প্যাক সাইজসহ সরাসরি ক্রয় তালিকায় যোগ করুন:
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5 text-xs">
                  <div>
                    <label className="block font-medium text-emerald-200/80 mb-0.5">ব্র্যান্ড নাম *</label>
                    <input
                      type="text"
                      required
                      value={customBrand}
                      onChange={(e) => {
                        const nextName = e.target.value;
                        setCustomBrand(nextName);
                        if (isDueEntryItem({ brandName: nextName })) {
                          setCustomStrength('');
                          setCustomTpPrice('');
                          setCustomPackRate('');
                        }
                      }}
                      placeholder="যেমন: Napa Extra, Seclo"
                      className="w-full px-2.5 py-1.5 border border-emerald-800/60 rounded-lg bg-[#0A1915] text-white placeholder-emerald-200/35 font-semibold focus:border-[#24CFA4] focus:outline-none"
                    />
                  </div>
                  {!isDueEntryItem({ brandName: customBrand, dosageForm: customForm }) && (
                    <>
                      <div>
                        <label className="block font-medium text-emerald-200/80 mb-0.5">জেনেরিক নাম</label>
                        <input
                          type="text"
                          value={customGeneric}
                          onChange={(e) => setCustomGeneric(e.target.value)}
                          placeholder="যেমন: Paracetamol + Caffeine"
                          className="w-full px-2.5 py-1.5 border border-emerald-800/60 rounded-lg bg-[#0A1915] text-white placeholder-emerald-200/35 focus:border-[#24CFA4] focus:outline-none"
                        />
                      </div>
                      <div>
                        <label className="block font-medium text-emerald-200/80 mb-0.5">
                          প্রস্তুতকারক কোম্পানি
                          {!isAllCompaniesSupplierMode && (
                            <span className="ml-1 text-[10px] text-[#45EBBE]">(নির্বাচিত কোম্পানি)</span>
                          )}
                        </label>
                        {!isAllCompaniesSupplierMode ? (
                          <input
                            type="text"
                            readOnly
                            value={supplierCompany}
                            className="w-full px-2.5 py-1.5 border border-emerald-700/60 rounded-lg bg-[#07130F] text-[#45EBBE] font-semibold cursor-not-allowed"
                            title="নির্দিষ্ট কোম্পানি সিলেক্ট করা থাকলে কাস্টম ঔষধটি শুধুমাত্র এই কোম্পানির নামেই সংরক্ষিত হবে"
                          />
                        ) : (
                          <>
                            <input
                              type="text"
                              list="purchase-custom-company-list"
                              value={customCompany}
                              onChange={(e) => setCustomCompany(e.target.value)}
                              placeholder="যেমন: Square Pharmaceuticals PLC"
                              className="w-full px-2.5 py-1.5 border border-emerald-800/60 rounded-lg bg-[#0A1915] text-white placeholder-emerald-200/35 focus:border-[#24CFA4] focus:outline-none"
                            />
                            <datalist id="purchase-custom-company-list">
                              {BD_PHARMA_COMPANIES.map((c) => (
                                <option key={c} value={c} />
                              ))}
                            </datalist>
                          </>
                        )}
                      </div>
                      <div>
                        <label className="block font-medium text-emerald-200/80 mb-0.5">ধরণ (Form)</label>
                        <select
                          value={customForm}
                          onChange={(e) => {
                            const nextForm = e.target.value;
                            setCustomForm(nextForm);
                            const lower = nextForm.toLowerCase();
                            const isLiquidOrSingle =
                              lower.includes('syrup') ||
                              lower.includes('susp') ||
                              lower.includes('drop') ||
                              lower.includes('inhaler') ||
                              lower.includes('gel') ||
                              lower.includes('injection') ||
                              lower.includes('spray');
                            if (isLiquidOrSingle) {
                              setCustomPackUnit('piece');
                              setCustomUnitsPerPack('1');
                              const tp = parseFloat(customTpPrice) || 0;
                              if (tp > 0) setCustomPackRate(tp.toFixed(2));
                            } else {
                              setCustomPackUnit('box');
                              setCustomUnitsPerPack('100');
                              const tp = parseFloat(customTpPrice) || 0;
                              if (tp > 0) setCustomPackRate((tp * 100).toFixed(2));
                            }
                          }}
                          className="w-full px-2.5 py-1.5 border border-emerald-800/60 rounded-lg bg-[#0A1915] text-white focus:border-[#24CFA4] focus:outline-none"
                        >
                          {DOSAGE_FORM_OPTIONS.map((f) => (
                            <option key={f.shortCode} value={f.value}>
                              {f.value} ({f.shortCode})
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block font-medium text-emerald-200/80 mb-0.5">মাত্রা (Strength)</label>
                        <input
                          type="text"
                          value={customStrength}
                          onChange={(e) => setCustomStrength(e.target.value)}
                          placeholder="যেমন: 500 mg, 20 mg, 100 ml"
                          className="w-full px-2.5 py-1.5 border border-emerald-800/60 rounded-lg bg-[#0A1915] text-white placeholder-emerald-200/35 focus:border-[#24CFA4] focus:outline-none"
                        />
                      </div>
                    </>
                  )}
                </div>

                {isDueEntryItem({ brandName: customBrand, dosageForm: customForm }) ? (
                  <div className="p-3 bg-rose-950/50 border border-rose-700/50 rounded-lg flex flex-wrap items-end gap-3 text-xs">
                    <div className="flex-1 min-w-[200px]">
                      <label className="block font-bold text-rose-200 mb-1">
                        বকেয়া টাকার পরিমাণ (৳) *
                      </label>
                      <input
                        type="number"
                        step="any"
                        min="0.01"
                        required
                        value={customPackRate}
                        onChange={(e) => {
                          setCustomPackRate(e.target.value);
                          setCustomTpPrice(e.target.value);
                        }}
                        placeholder="টাকার পরিমাণ লিখুন (যেমন: 5070)"
                        className="w-full px-3 py-1.5 border border-rose-700/60 rounded-lg bg-[#0A1915] font-mono tabular-nums font-bold text-white"
                      />
                    </div>
                    <button
                      type="submit"
                      className="py-1.5 px-4 bg-rose-600 hover:bg-rose-700 text-white font-bold rounded-lg cursor-pointer shadow-xs"
                    >
                      + বকেয়া (Due) যোগ করুন
                    </button>
                  </div>
                ) : (
                <>

                {/* Pack Size Configuration Row */}
                <div className="p-2.5 bg-[#0A1915]/80 border border-emerald-800/50 rounded-lg space-y-2">
                  <div className="text-[11px] font-bold text-[#3BE5B9]">
                    প্যাক সাইজ ও পরিমাণ নির্ধারণ (Pack Size &amp; Quantity)
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5 text-xs">
                    <div>
                      <label className="block font-medium text-emerald-200/80 mb-0.5">প্যাক সাইজ ধরণ *</label>
                      <select
                        value={customPackUnit}
                        onChange={(e) => {
                          const unit = e.target.value as PurchasePackUnit;
                          setCustomPackUnit(unit);
                          const nextUnits =
                            unit === 'piece'
                              ? 1
                              : unit === 'strip'
                              ? 10
                              : unit === 'cartoon'
                              ? 48
                              : 100;
                          setCustomUnitsPerPack(String(nextUnits));
                          const tp = parseFloat(customTpPrice) || 0;
                          if (tp > 0) {
                            setCustomPackRate((tp * nextUnits).toFixed(2));
                          }
                        }}
                        className="w-full px-2.5 py-1.5 border border-emerald-800/60 rounded-lg bg-[#112620] text-white font-semibold"
                      >
                        <option value="box">📦 সম্পূর্ণ বক্স (Box)</option>
                        <option value="strip">💊 পাতা / স্ট্রিপ (Strip)</option>
                        <option value="cartoon">📥 কার্টুন (Cartoon)</option>
                        <option value="piece">🔹 খুচরা পিস (Piece)</option>
                      </select>
                    </div>

                    <div>
                      <label className="block font-medium text-emerald-200/80 mb-0.5">
                        {customPackUnit === 'box'
                          ? 'কত বক্স? *'
                          : customPackUnit === 'strip'
                          ? 'কত পাতা? *'
                          : customPackUnit === 'cartoon'
                          ? 'কত কার্টুন? *'
                          : 'মোট পিস *'}
                      </label>
                      <input
                        type="number"
                        min="1"
                        required
                        value={customPackCount}
                        onChange={(e) => setCustomPackCount(e.target.value)}
                        className="w-full px-2.5 py-1.5 border border-emerald-800/60 rounded-lg bg-[#112620] font-mono tabular-nums font-bold text-white"
                      />
                    </div>

                    {customPackUnit !== 'piece' && (
                      <div>
                        <label className="block font-medium text-emerald-200/80 mb-0.5">
                          প্রতি প্যাকে পিস সংখ্যা *
                        </label>
                        <input
                          type="number"
                          min="1"
                          required
                          value={customUnitsPerPack}
                          onChange={(e) => {
                            const val = e.target.value;
                            setCustomUnitsPerPack(val);
                            const u = Math.max(1, parseInt(val, 10) || 1);
                            const tp = parseFloat(customTpPrice) || 0;
                            if (tp > 0) {
                              setCustomPackRate((tp * u).toFixed(2));
                            }
                          }}
                          className="w-full px-2.5 py-1.5 border border-emerald-800/60 rounded-lg bg-[#112620] text-white font-mono tabular-nums font-bold"
                        />
                      </div>
                    )}

                    {customPackUnit !== 'piece' && (
                      <div>
                        <label className="block font-medium text-emerald-200/80 mb-0.5">
                          প্যাক রেট / বক্স দর (৳)
                        </label>
                        <input
                          type="number"
                          step="any"
                          min="0"
                          value={customPackRate}
                          onChange={(e) => {
                            const val = e.target.value;
                            setCustomPackRate(val);
                            const pRate = parseFloat(val) || 0;
                            const u = Math.max(1, parseInt(customUnitsPerPack, 10) || 1);
                            if (pRate > 0) {
                              setCustomTpPrice((pRate / u).toFixed(4));
                            }
                          }}
                          placeholder="যেমন: 528.00"
                          className="w-full px-2.5 py-1.5 border border-emerald-800/60 rounded-lg bg-[#112620] font-mono tabular-nums font-bold text-[#3BE5B9]"
                        />
                      </div>
                    )}

                    <div>
                      <label className="block font-medium text-emerald-200/80 mb-0.5">
                        প্যাক সাইজ নোট (ঐচ্ছিক)
                      </label>
                      <input
                        type="text"
                        value={customPackSizeLabel}
                        onChange={(e) => setCustomPackSizeLabel(e.target.value)}
                        placeholder={
                          customPackUnit === 'piece'
                            ? 'যেমন: 100 ml Bottle'
                            : 'যেমন: 10 × 10 (100 pcs)'
                        }
                        className="w-full px-2.5 py-1.5 border border-emerald-800/60 rounded-lg bg-[#112620] text-white placeholder-emerald-200/35"
                      />
                    </div>
                  </div>
                  <div className="text-[11px] text-emerald-200/80 font-medium flex flex-wrap items-center gap-3">
                    <span>
                      হিসাব: মোট পরিমাণ ={' '}
                      <strong className="font-mono tabular-nums text-white">
                        {customPackUnit === 'piece'
                          ? `${Math.max(1, parseInt(customPackCount, 10) || 1)} পিস`
                          : `${Math.max(1, parseInt(customPackCount, 10) || 1)} ${
                              customPackUnit === 'box'
                                ? 'বক্স'
                                : customPackUnit === 'strip'
                                ? 'পাতা'
                                : 'কার্টুন'
                            } × ${Math.max(1, parseInt(customUnitsPerPack, 10) || 1)} = ${
                              Math.max(1, parseInt(customPackCount, 10) || 1) *
                              Math.max(1, parseInt(customUnitsPerPack, 10) || 1)
                            } পিস`}
                      </strong>
                    </span>
                    <span className="text-emerald-700">·</span>
                    <span>
                      মোট টিপি:{' '}
                      <strong className="font-mono tabular-nums text-[#3BE5B9]">
                        ৳
                        {(
                          (customPackUnit === 'piece'
                            ? Math.max(1, parseInt(customPackCount, 10) || 1)
                            : Math.max(1, parseInt(customPackCount, 10) || 1) *
                              Math.max(1, parseInt(customUnitsPerPack, 10) || 1)) *
                          (parseFloat(customTpPrice) || 0)
                        ).toFixed(2)}
                      </strong>
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 text-xs pt-0.5">
                  <div>
                    <label className="block font-medium text-emerald-200/80 mb-0.5">সিঙ্গেল ক্রয়মূল্য (প্রতি পিস টিপি ৳) *</label>
                    <input
                      type="number"
                      step="any"
                      required
                      value={customTpPrice}
                      onChange={(e) => {
                        const val = e.target.value;
                        setCustomTpPrice(val);
                        const tp = parseFloat(val) || 0;
                        const u =
                          customPackUnit === 'piece'
                            ? 1
                            : Math.max(1, parseInt(customUnitsPerPack, 10) || 1);
                        setCustomPackRate((tp * u).toFixed(2));
                      }}
                      className="w-full px-2.5 py-1.5 border border-emerald-800/60 rounded-lg bg-[#0A1915] font-mono tabular-nums font-bold text-white"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-emerald-200/80 mb-0.5">একক বিক্রয়মূল্য (MRP ৳) *</label>
                    <input
                      type="number"
                      step="any"
                      required
                      value={customMrpPrice}
                      onChange={(e) => setCustomMrpPrice(e.target.value)}
                      className="w-full px-2.5 py-1.5 border border-emerald-800/60 rounded-lg bg-[#0A1915] font-mono tabular-nums font-bold text-[#3BE5B9]"
                    />
                  </div>
                  <div className="flex items-end col-span-2 sm:col-span-1">
                    <button
                      type="submit"
                      className="w-full py-1.5 px-3 bg-[#24CFA4] hover:bg-[#1EC097] text-[#042A21] font-extrabold rounded-lg cursor-pointer shadow-xs"
                    >
                      + প্যাক সাইজসহ তালিকায় যোগ করুন
                    </button>
                  </div>
                </div>
                </>
                )}
              </form>
            ) : (
              /* Standard Search & Pack Selector */
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] px-3 py-1.5 rounded-lg bg-[#0E241E] border border-emerald-800/50">
                  {isAllCompaniesSupplierMode ? (
                    <span className="text-[#45EBBE] font-semibold">
                      🌐 সাপ্লায়ার / সকল কোম্পানি মোড: সকল কোম্পানির ঔষধ ও কাস্টম ঔষধ সার্চ করা যাবে
                    </span>
                  ) : (
                    <span className="text-amber-200 font-semibold">
                      🏢 নির্দিষ্ট কোম্পানি মোড: শুধুমাত্র <strong className="text-white">{supplierCompany}</strong>-এর নিজস্ব ঔষধ ও কাস্টম ঔষধ দেখাবে
                    </span>
                  )}
                  {!isAllCompaniesSupplierMode && (
                    <button
                      type="button"
                      onClick={() => {
                        setIsCustomCompanyMode(false);
                        setSupplierCompany('সকল কোম্পানি');
                      }}
                      className="text-[10.5px] font-bold text-[#45EBBE] hover:underline cursor-pointer shrink-0"
                    >
                      সকল কোম্পানি মোডে যান →
                    </button>
                  )}
                </div>

                <div className="relative">
                  <Search className="w-4 h-4 text-emerald-300/60 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={productSearch}
                    onChange={(e) => {
                      setProductSearch(e.target.value);
                      if (selectedMed) setSelectedMed(null);
                    }}
                    placeholder={
                      isAllCompaniesSupplierMode
                        ? 'সকল কোম্পানির ঔষধের নাম বা জেনেরিক দিয়ে খুঁজুন (যেমন: Seclo, Napa, Ceevit)...'
                        : `${supplierCompany}-এর ঔষধের নাম বা কাস্টম ঔষধ খুঁজুন...`
                    }
                    className="w-full pl-9 pr-8 py-2 text-xs sm:text-sm border border-emerald-700/60 rounded-xl bg-[#0A1915] text-white placeholder-emerald-200/40 focus:border-[#24CFA4] focus:outline-none"
                  />
                  {productSearch && (
                    <button
                      type="button"
                      onClick={() => {
                        setProductSearch('');
                        setSelectedMed(null);
                      }}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-emerald-300/60 hover:text-white cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}

                  {/* Search Autocomplete Dropdown */}
                  {!selectedMed &&
                    (searchResults.length > 0 ||
                      medexSearching ||
                      /(due|বকেয়া)/i.test(productSearch) ||
                      (!isAllCompaniesSupplierMode && deferredProductSearch.trim().length >= 2)) && (
                    <div className="absolute left-0 right-0 top-full mt-1 bg-[#112620] border border-emerald-700/70 rounded-xl shadow-2xl max-h-64 overflow-y-auto z-30 divide-y divide-emerald-800/40">
                      {/(due|বকেয়া)/i.test(productSearch) && (
                        <div
                          onClick={() => openDueModal()}
                          className="p-2.5 bg-rose-950/60 hover:bg-rose-900/60 cursor-pointer flex items-center justify-between text-xs transition-colors"
                        >
                          <div>
                            <div className="font-bold text-rose-100">
                              + Due (পূর্বের বকেয়া) যোগ করুন
                            </div>
                            <div className="text-[11px] text-rose-200/80">
                              ক্লিক করলে টাকা লেখার পপআপ আসবে (কোনো mg/ml বা প্যাক সাইজ ছাড়া)
                            </div>
                          </div>
                          <span className="px-2 py-0.5 rounded bg-rose-600 text-white font-bold text-[11px]">
                            টাকা যোগ করুন
                          </span>
                        </div>
                      )}
                      {medexSearching && (
                        <div className="px-3 py-1.5 bg-[#153D32] text-[11px] font-medium text-[#45EBBE] flex items-center gap-1.5">
                          <span className="w-3 h-3 rounded-full border-2 border-[#3BE5B9] border-t-transparent animate-spin shrink-0" />
                          <span>medex.com.bd থেকে সরাসরি অনুসন্ধান ও লাইভ মূল্য যাচাই হচ্ছে...</span>
                        </div>
                      )}
                      {searchResults.length === 0 && !medexSearching && !isAllCompaniesSupplierMode && deferredProductSearch.trim().length >= 2 && (
                        <div className="p-3 text-xs space-y-2 bg-[#0E241E]">
                          <div className="text-amber-200 font-semibold">
                            &ldquo;{supplierCompany}&rdquo;-এর নিজস্ব বা কাস্টম তালিকায় &ldquo;{productSearch.trim()}&rdquo; পাওয়া যায়নি।
                          </div>
                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                setCustomBrand(productSearch.trim());
                                setCustomCompany(supplierCompany);
                                setShowCustomDrugForm(true);
                              }}
                              className="px-2.5 py-1 bg-[#24CFA4] hover:bg-[#1EC097] text-[#042A21] font-extrabold rounded-lg text-[11px] cursor-pointer"
                            >
                              + {supplierCompany}-এর কাস্টম ঔষধ হিসেবে যোগ করুন
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setIsCustomCompanyMode(false);
                                setSupplierCompany('সকল কোম্পানি');
                              }}
                              className="px-2.5 py-1 bg-[#153D32] hover:bg-[#1B4E40] text-[#45EBBE] border border-emerald-700/60 font-bold rounded-lg text-[11px] cursor-pointer"
                            >
                              সকল কোম্পানি মোডে দেখুন
                            </button>
                          </div>
                        </div>
                      )}
                      {searchResults.map((m) => (
                        <div
                          key={m.id}
                          onClick={() => handleSelectMedicine(m)}
                          className="p-2.5 hover:bg-[#15322A] cursor-pointer flex items-center justify-between text-xs transition-colors"
                        >
                          <div>
                            <div className="font-bold text-white flex items-center gap-1.5">
                              <span>{m.variantDisplayName || m.brandName}</span>
                              {!isDueEntryItem(m) && (
                                <span className="font-normal text-emerald-200/70">
                                  ({m.dosageForm} · {m.strength})
                                </span>
                              )}
                              {m.source === 'medex' && (
                                <span className="text-[9px] font-bold px-1.5 py-0.5 bg-[#153D32] text-[#45EBBE] border border-emerald-700/50 rounded">
                                  MedEx
                                </span>
                              )}
                              {m.isCustom && (
                                <span className="text-[9px] font-bold px-1.5 py-0.5 bg-amber-950/70 text-amber-200 border border-amber-700/50 rounded">
                                  কাস্টম
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-[#3BE5B9] font-medium">
                              {isDueEntryItem(m) ? 'বকেয়া / Due এন্ট্রি' : `${m.genericName} · `}
                              {!isDueEntryItem(m) && <span className="text-emerald-200/60">{m.companyName}</span>}
                            </div>
                          </div>
                          {!isDueEntryItem(m) && (
                            <div className="text-right font-mono tabular-nums font-bold text-[#3BE5B9]">
                              টিপি: ৳{(m.purchasePrice || m.unitPrice * 0.88).toFixed(2)}
                              <div className="text-[10px] text-emerald-200/60 font-normal">
                                MRP: ৳{m.unitPrice.toFixed(2)}
                              </div>
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* If a medicine is selected: Pack Size and Quantity Configuration Box */}
                {selectedMed && (
                  <div className="p-3.5 bg-[#0E241E] border border-[#24CFA4]/40 rounded-xl space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-xs text-white flex items-center gap-1.5">
                        <Check className="w-4 h-4 text-[#24CFA4] shrink-0" />
                        <span>নির্বাচিত: {selectedMed.variantDisplayName || selectedMed.brandName} ({selectedMed.dosageForm} {selectedMed.strength}) - {selectedMed.companyName}</span>
                      </span>
                      <button
                        type="button"
                        onClick={() => setSelectedMed(null)}
                        className="text-[11px] text-rose-400 hover:underline cursor-pointer shrink-0"
                      >
                        বাতিল করুন
                      </button>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-5 gap-2.5 text-xs">
                      {/* Pack Unit */}
                      <div>
                        <label className="block text-emerald-200/80 font-semibold mb-1">
                          প্যাক সাইজ ধরণ *
                        </label>
                        <select
                          value={selectedPackUnit}
                          onChange={(e) => {
                            const unit = e.target.value as PurchasePackUnit;
                            setSelectedPackUnit(unit);
                            if (unit === 'piece') {
                              setUnitsPerPackInput('1');
                            } else if (unit === 'strip') {
                              setUnitsPerPackInput(String(selectedMed.unitsPerStrip || 10));
                            } else if (unit === 'box') {
                              setUnitsPerPackInput(
                                String(selectedMed.unitsPerBox || (selectedMed.unitsPerStrip || 10) * 10)
                              );
                            } else if (unit === 'cartoon') {
                              const boxFallback =
                                selectedMed.unitsPerBox || (selectedMed.unitsPerStrip || 10) * 10;
                              setUnitsPerPackInput(
                                String(selectedMed.unitsPerCarton || boxFallback * 10)
                              );
                            }
                          }}
                          className="w-full px-2.5 py-1.5 border border-emerald-800/60 rounded-lg bg-[#0A1915] text-white font-semibold"
                        >
                          <option value="box">📦 সম্পূর্ণ বক্স (Box)</option>
                          <option value="strip">💊 পাতা / স্ট্রিপ (Strip)</option>
                          <option value="cartoon">📥 কার্টুন (Carton)</option>
                          <option value="piece">🔹 খুচরা পিস (Piece)</option>
                        </select>
                      </div>

                      {/* Pack Count (Quantity) */}
                      <div>
                        <label className="block text-emerald-200/80 font-semibold mb-1">
                          {selectedPackUnit === 'cartoon'
                            ? 'কত কার্টুন? (Carton Qty) *'
                            : selectedPackUnit === 'box'
                            ? 'কত বক্স? (Box Qty) *'
                            : selectedPackUnit === 'strip'
                            ? 'কত পাতা? (Strip Qty) *'
                            : 'কত পিস? (Pcs Qty) *'}
                        </label>
                        <input
                          type="number"
                          min="1"
                          required
                          value={packCountInput}
                          onChange={(e) => setPackCountInput(e.target.value)}
                          className="w-full px-2.5 py-1.5 border border-emerald-800/60 rounded-lg bg-[#0A1915] font-mono tabular-nums font-bold text-white"
                        />
                      </div>

                      {/* Units per Pack */}
                      {selectedPackUnit !== 'piece' && (
                        <div>
                          <label className="block text-emerald-200/80 font-semibold mb-1">
                            প্রতি প্যাকে পিস সংখ্যা
                          </label>
                          <input
                            type="number"
                            min="1"
                            value={unitsPerPackInput}
                            onChange={(e) => setUnitsPerPackInput(e.target.value)}
                            className="w-full px-2.5 py-1.5 border border-emerald-800/60 rounded-lg bg-[#0A1915] text-white font-mono tabular-nums"
                          />
                        </div>
                      )}

                      {/* Single TP Price */}
                      <div>
                        <label className="block text-emerald-200/80 font-semibold mb-1">
                          প্রতি পিসের টিপি (Single TP ৳)
                        </label>
                        <input
                          type="number"
                          step="any"
                          value={singleTpInput}
                          onChange={(e) => {
                            setSingleTpInput(e.target.value);
                            const val = parseFloat(e.target.value) || 0;
                            const u = parseInt(unitsPerPackInput, 10) || 1;
                            setPackRateInput((val * u).toFixed(2));
                          }}
                          className="w-full px-2.5 py-1.5 border border-emerald-800/60 rounded-lg bg-[#0A1915] font-mono tabular-nums font-bold text-[#3BE5B9]"
                        />
                      </div>

                      {/* Add Button */}
                      <div className="flex items-end col-span-2 sm:col-span-1">
                        <button
                          type="button"
                          onClick={handleAddItemToCart}
                          className="w-full py-1.5 px-3 bg-[#24CFA4] hover:bg-[#1EC097] text-[#042A21] font-extrabold rounded-lg cursor-pointer shadow-xs flex items-center justify-center gap-1.5"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>+ তালিকায় যুক্ত</span>
                        </button>
                      </div>
                    </div>

                    <div className="text-[11px] text-emerald-200/80 font-medium">
                      হিসাব: মোট পরিমাণ ={' '}
                      <strong className="font-mono tabular-nums text-white">
                        {selectedPackUnit === 'piece'
                          ? `${packCountInput || 1} পিস`
                          : `${packCountInput || 1} ${selectedPackUnit === 'box' ? 'বক্স' : 'পাতা'} × ${unitsPerPackInput || 1} = ${(parseInt(packCountInput, 10) || 1) * (parseInt(unitsPerPackInput, 10) || 1)} পিস`}
                      </strong>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Current Purchase Items Table in Step 1 */}
          <div className="bg-[#112620] p-4 sm:p-5 rounded-xl border border-emerald-800/50 shadow-xs space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-emerald-800/50 pb-2">
              <div className="flex items-center gap-2">
                <span className="font-bold text-xs text-white">
                  চালানে অন্তর্ভুক্ত আইটেমসমূহ (
                  {purchaseCart.filter((i) => i.brandName && i.brandName.trim().length > 0).length}টি আইটেম, মোট{' '}
                  {purchaseCart
                    .filter((i) => i.brandName && i.brandName.trim().length > 0 && !isDueEntryItem(i))
                    .reduce((sum, i) => sum + (Number(i.qty) || 0), 0)}{' '}
                  পিস)
                </span>
              </div>
              {purchaseCart.some((i) => i.brandName && i.brandName.trim().length > 0) && (
                <div className="flex flex-wrap items-center gap-2">
                  {cartWhatsAppText.trim().length > 0 && (
                    <>
                      <a
                        href={cartWhatsAppHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="px-3 py-1.5 bg-[#25D366] hover:bg-[#1ebe5d] text-white font-bold text-xs rounded-lg inline-flex items-center gap-1.5 shadow-2xs transition-colors"
                        title={
                          activeSupplierWhatsAppTarget
                            ? `${activeSupplierPharmacy?.name || supplierCompany} (${activeSupplierWhatsAppTarget}) এ অর্ডার লিস্ট পাঠান`
                            : 'কার্টের প্রোডাক্টের নাম ও কোয়ান্টিটি WhatsApp এ শেয়ার করুন'
                        }
                      >
                        <MessageCircle className="w-3.5 h-3.5" />
                        <span>
                          {activeSupplierWhatsAppTarget
                            ? `WhatsApp অর্ডার (${activeSupplierPharmacy?.name || supplierCompany})`
                            : 'WhatsApp এ শেয়ার'}
                        </span>
                      </a>
                      <button
                        type="button"
                        onClick={() => handleCopyWhatsAppText('cart', cartWhatsAppText)}
                        className="px-2.5 py-1.5 bg-[#153D32] hover:bg-[#1B4E40] text-[#45EBBE] border border-emerald-700/50 font-semibold text-xs rounded-lg inline-flex items-center gap-1 cursor-pointer transition-colors"
                        title="কার্ট তালিকা কপি করুন"
                      >
                        {copiedWhatsAppType === 'cart' ? (
                          <>
                            <Check className="w-3.5 h-3.5 text-[#3BE5B9]" />
                            <span>কপি হয়েছে</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3.5 h-3.5" />
                            <span>কপি</span>
                          </>
                        )}
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    onClick={onClearPurchaseCart}
                    className="text-xs text-rose-400 hover:underline cursor-pointer ml-1"
                  >
                    সবগুলো মুছুন
                  </button>
                </div>
              )}
            </div>

            {purchaseCart.length === 0 ? (
              <div className="py-8 text-center text-xs text-emerald-200/50">
                বর্তমানে কোনো ওষুধ তালিকায় যুক্ত নেই। উপরের সার্চ বক্স থেকে প্রোডাক্ট নির্বাচন করুন।
              </div>
            ) : (
              <div className="overflow-x-auto">
                <div className="text-[11px] text-[#3BE5B9] font-semibold mb-1.5 flex items-center gap-1">
                  <Edit3 className="w-3 h-3" />
                  <span>টিপস: যেকোনো প্যাক সাইজ, পরিমাণ, একক টিপি বা মোট টিপির উপর ক্লিক করে সরাসরি পরিবর্তন করতে পারবেন।</span>
                </div>
                <table className="w-full text-left border-collapse text-xs">
                  <thead className="bg-[#0E241E] border-b border-emerald-800/60 text-emerald-200/80 font-bold">
                    <tr>
                      <th className="py-2 px-3">নং</th>
                      <th className="py-2 px-3">ঔষধের নাম ও বিবরণ</th>
                      <th className="py-2 px-2 text-center">প্যাক সাইজ</th>
                      <th className="py-2 px-2 text-center">মোট পরিমাণ</th>
                      <th className="py-2 px-3 text-right">একক টিপি (৳)</th>
                      <th className="py-2 px-3 text-right">মোট টিপি (৳)</th>
                      <th className="py-2 px-2 text-center">অ্যাকশন</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-emerald-800/40 font-sans">
                    {orderCartItemsWithDueLast(
                      purchaseCart.filter((i) => i.brandName && i.brandName.trim().length > 0)
                    ).map((item, idx) => {
                      const metrics = computePurchaseItemMetrics(item);
                      const isDue = isDueEntryItem(item);
                      const isEdPack = editingCell?.medId === item.medicineId && editingCell.field === 'step1_pack';
                      const isEdQty = editingCell?.medId === item.medicineId && editingCell.field === 'step1_qty';
                      const isEdTp = editingCell?.medId === item.medicineId && editingCell.field === 'step1_tp';
                      const isEdLineTp = editingCell?.medId === item.medicineId && editingCell.field === 'step1_lineTp';

                      return (
                        <tr key={item.medicineId} className="hover:bg-[#15322A]/60">
                          <td className="py-2 px-3 font-mono tabular-nums text-emerald-300/60 font-bold">{idx + 1}</td>
                          <td className="py-2 px-3">
                            <div className="font-bold text-white">
                              {item.brandName}
                              {!isDue && (item.dosageForm || item.strength) ? (
                                <>
                                  {' '}
                                  <span className="text-[10px] text-emerald-200/65 font-normal">
                                    ({[item.dosageForm, item.strength].filter(Boolean).join(' ')})
                                  </span>
                                </>
                              ) : null}
                            </div>
                            <div className="text-[10.5px] text-[#3BE5B9]">
                              {item.companyName}
                              {isDue &&
                                item.reconcilePreviousInvoices !== false &&
                                (() => {
                                  const matched = item.reconcileInvoiceIds?.length
                                    ? transactions.filter((t) => item.reconcileInvoiceIds!.includes(t.id))
                                    : activeSupplierDueInvoices;
                                  if (matched.length === 0) return null;
                                  return (
                                    <span className="ml-1.5 inline-block px-1.5 py-0.2 bg-[#153D32] border border-emerald-700/50 text-[#45EBBE] rounded font-semibold">
                                      সমন্বয় হবে: {matched.map((t) => t.invoiceNo).join(', ')}
                                    </span>
                                  );
                                })()}
                            </div>
                          </td>
                          <td className="py-2 px-2 text-center text-emerald-200/80 font-mono tabular-nums">
                            {isDue ? null : isEdPack ? (
                              <div className="inline-flex flex-wrap items-center justify-center gap-1 bg-[#0E241E] p-1 rounded border border-[#24CFA4]/50">
                                <select
                                  value={editingPackUnit}
                                  onChange={(e) => {
                                    const nextU = e.target.value as PurchasePackUnit;
                                    setEditingPackUnit(nextU);
                                    if (nextU === 'piece') {
                                      setEditingUnitsPerPack('1');
                                    } else if ((parseInt(editingUnitsPerPack, 10) || 1) <= 1) {
                                      setEditingUnitsPerPack(
                                        nextU === 'strip' ? '10' : nextU === 'cartoon' ? '48' : '100'
                                      );
                                    }
                                  }}
                                  className="px-1 py-0.5 border border-emerald-700/60 rounded bg-[#0A1915] text-[11px] font-bold text-white"
                                  title="প্যাকের ধরন"
                                >
                                  <option value="box">বক্স</option>
                                  <option value="strip">পাতা</option>
                                  <option value="cartoon">কার্টুন</option>
                                  <option value="piece">পিস</option>
                                </select>
                                <input
                                  type="number"
                                  min="1"
                                  autoFocus
                                  value={editingPackCount}
                                  onChange={(e) => setEditingPackCount(e.target.value)}
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter') commitCellEdit();
                                    if (e.key === 'Escape') setEditingCell(null);
                                  }}
                                  className="w-12 px-1 py-0.5 text-center border border-emerald-700/60 rounded bg-[#0A1915] text-white text-xs font-bold"
                                  title="প্যাক/বক্স সংখ্যা"
                                />
                                {editingPackUnit !== 'piece' && (
                                  <>
                                    <span>×</span>
                                    <input
                                      type="number"
                                      min="1"
                                      value={editingUnitsPerPack}
                                      onChange={(e) => setEditingUnitsPerPack(e.target.value)}
                                      onKeyDown={(e) => {
                                        if (e.key === 'Enter') commitCellEdit();
                                        if (e.key === 'Escape') setEditingCell(null);
                                      }}
                                      className="w-14 px-1 py-0.5 text-center border border-emerald-700/60 rounded bg-[#0A1915] text-white text-xs font-bold"
                                      title="প্রতি প্যাকে পিস"
                                    />
                                  </>
                                )}
                                <button
                                  type="button"
                                  onClick={commitCellEdit}
                                  className="px-1.5 py-0.5 bg-[#24CFA4] text-[#042A21] rounded text-[10px] font-extrabold cursor-pointer"
                                >
                                  ✓
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => {
                                  const curUnit = item.packUnit || 'piece';
                                  setEditingPackUnit(curUnit);
                                  setEditingPackCount(String(item.packCount || (curUnit === 'piece' ? item.qty : 1)));
                                  setEditingUnitsPerPack(String(item.unitsPerPack || (curUnit === 'piece' ? 1 : item.qty)));
                                  startCellEdit(item.medicineId, 'step1_pack', '');
                                }}
                                className="px-1.5 py-0.5 rounded border border-dashed border-transparent hover:border-[#24CFA4]/60 hover:bg-[#153D32] hover:text-[#45EBBE] cursor-pointer transition-colors"
                                title="ক্লিক করে প্যাক সাইজ পরিবর্তন করুন"
                              >
                                {item.packDetailFormula || `${item.qty} পিস`}
                              </button>
                            )}
                          </td>
                          <td className="py-2 px-2 text-center font-bold font-mono tabular-nums text-white">
                            {isDue ? null : isEdQty ? (
                              <input
                                type="number"
                                min="1"
                                autoFocus
                                value={editingVal}
                                onChange={(e) => setEditingVal(e.target.value)}
                                onBlur={commitCellEdit}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') commitCellEdit();
                                  if (e.key === 'Escape') setEditingCell(null);
                                }}
                                className="w-20 px-1.5 py-0.5 text-center border border-[#24CFA4] rounded bg-[#0A1915] text-white text-xs font-bold"
                              />
                            ) : (
                              <button
                                type="button"
                                onClick={() => startCellEdit(item.medicineId, 'step1_qty', metrics.qty)}
                                className="px-2 py-0.5 rounded border border-dashed border-transparent hover:border-[#24CFA4]/60 hover:bg-[#153D32] hover:text-[#45EBBE] cursor-pointer"
                                title="ক্লিক করে পরিমাণ (পিস) পরিবর্তন করুন"
                              >
                                {metrics.qty} পিস
                              </button>
                            )}
                          </td>
                          <td className="py-2 px-3 text-right font-mono tabular-nums font-bold text-emerald-100">
                            {isDue ? null : isEdTp ? (
                              <input
                                type="number"
                                step="any"
                                min="0.01"
                                autoFocus
                                value={editingVal}
                                onChange={(e) => setEditingVal(e.target.value)}
                                onBlur={commitCellEdit}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') commitCellEdit();
                                  if (e.key === 'Escape') setEditingCell(null);
                                }}
                                className="w-24 px-1.5 py-0.5 text-right border border-[#24CFA4] rounded bg-[#0A1915] text-white text-xs font-bold"
                              />
                            ) : (
                              <button
                                type="button"
                                onClick={() => startCellEdit(item.medicineId, 'step1_tp', metrics.tp.toFixed(2))}
                                className="px-2 py-0.5 rounded border border-dashed border-transparent hover:border-[#24CFA4]/60 hover:bg-[#153D32] hover:text-[#45EBBE] cursor-pointer"
                                title="ক্লিক করে একক টিপি পরিবর্তন করুন"
                              >
                                ৳{metrics.tp.toFixed(2)}
                              </button>
                            )}
                          </td>
                          <td className="py-2 px-3 text-right font-mono tabular-nums font-bold text-[#3BE5B9]">
                            {isDue ? (
                              <button
                                type="button"
                                onClick={() => openDueModal(item)}
                                className="px-2 py-0.5 rounded border border-dashed border-transparent hover:border-rose-400 hover:bg-rose-950/60 text-rose-300 cursor-pointer"
                                title="ক্লিক করে বকেয়া টাকা পরিবর্তন করুন"
                              >
                                ৳{metrics.lineTp.toFixed(2)}
                              </button>
                            ) : isEdLineTp ? (
                              <input
                                type="number"
                                step="any"
                                min="0"
                                autoFocus
                                value={editingVal}
                                onChange={(e) => setEditingVal(e.target.value)}
                                onBlur={commitCellEdit}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') commitCellEdit();
                                  if (e.key === 'Escape') setEditingCell(null);
                                }}
                                className="w-24 px-1.5 py-0.5 text-right border border-[#24CFA4] rounded bg-[#0A1915] text-white text-xs font-bold"
                              />
                            ) : (
                              <button
                                type="button"
                                onClick={() => startCellEdit(item.medicineId, 'step1_lineTp', metrics.lineTp.toFixed(2))}
                                className="px-2 py-0.5 rounded border border-dashed border-transparent hover:border-[#24CFA4]/60 hover:bg-[#153D32] hover:text-[#45EBBE] cursor-pointer"
                                title="ক্লিক করে মোট টিপি পরিবর্তন করুন"
                              >
                                ৳{metrics.lineTp.toFixed(2)}
                              </button>
                            )}
                          </td>
                          <td className="py-2 px-2 text-center">
                            <button
                              type="button"
                              onClick={() => onRemoveFromPurchaseCart(item.medicineId)}
                              className="p-1 text-emerald-300/50 hover:text-rose-400 cursor-pointer"
                              title="তালিকা থেকে বাদ দিন"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}

            {/* Bottom Proceed to Step 2 */}
            <div className="flex justify-end pt-3 border-t border-emerald-800/50">
              <button
                type="button"
                disabled={purchaseCart.length === 0}
                onClick={() => setPurchaseStep(2)}
                className="px-5 py-2.5 bg-[#24CFA4] hover:bg-[#1EC097] disabled:opacity-40 text-[#042A21] font-extrabold text-xs rounded-lg flex items-center gap-2 cursor-pointer shadow-xs transition-colors"
              >
                <span>পরবর্তী ধাপ: বোনাস, ভ্যাট ও টিপি হিসাব (ধাপ ২)</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* =========================================================================
          STEP 2: BONUS, VAT %, SINGLE TP, SINGLE VAT, TOTAL TP, TOTAL VAT
          ========================================================================= */}
      {purchaseStep === 2 && (
        <div className="bg-[#112620] p-4 sm:p-5 rounded-xl border border-emerald-800/50 shadow-xs space-y-4 animate-in fade-in duration-150">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-emerald-800/50 pb-3">
            <div>
              <div className="flex items-center gap-2">
                <span className="w-6 h-6 rounded-full bg-[#24CFA4] text-[#042A21] flex items-center justify-center text-xs font-extrabold">
                  ২
                </span>
                <h3 className="text-sm font-bold text-white">
                  ধাপ ২: বোনাস, ভ্যাট, সিঙ্গেল টিপি, সিঙ্গেল ভ্যাট, মোট টিপি ও মোট ভ্যাট হিসাব
                </h3>
              </div>
              <p className="text-xs text-emerald-200/65 mt-0.5">
                প্রতিটি ওষুধের বোনাস পিস, ভ্যাট হার এবং সঠিক ট্রেড প্রাইস (টিপি) নিশ্চিত করুন
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {cartWhatsAppText.trim().length > 0 && (
                <a
                  href={cartWhatsAppHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-3 py-1.5 text-xs font-bold text-white bg-[#25D366] hover:bg-[#1ebe5d] rounded-lg inline-flex items-center gap-1.5 shadow-2xs transition-colors"
                  title="কার্টের প্রোডাক্টের নাম ও কোয়ান্টিটি WhatsApp এ শেয়ার করুন"
                >
                  <MessageCircle className="w-3.5 h-3.5" />
                  <span>কার্ট WhatsApp শেয়ার</span>
                </a>
              )}
              <button
                type="button"
                onClick={() => setPurchaseStep(1)}
                className="px-3 py-1.5 text-xs font-bold text-[#45EBBE] bg-[#153D32] hover:bg-[#1B4E40] border border-emerald-700/50 rounded-lg flex items-center gap-1 cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>+ আরও প্রোডাক্ট যোগ করুন</span>
              </button>
            </div>
          </div>

          {/* Comprehensive 10-Column Financial Calculation Table */}
          <div className="border border-emerald-800/60 rounded-xl overflow-x-auto bg-[#0E241E]">
            <table className="w-full text-left border-collapse text-xs min-w-[900px]">
              <thead className="bg-[#0A1915] border-b border-emerald-800/60 text-emerald-200/80 font-bold">
                <tr>
                  <th className="py-2.5 px-3">ঔষধের নাম ও পরিমাণ</th>
                  <th className="py-2.5 px-2 text-center w-20">বোনাস (Pcs)</th>
                  <th className="py-2.5 px-2 text-center w-24">সিঙ্গেল টিপি (৳)</th>
                  <th className="py-2.5 px-2 text-center w-20">ভ্যাট (%)</th>
                  <th className="py-2.5 px-2 text-center w-24">সিঙ্গেল ভ্যাট (৳)</th>
                  <th className="py-2.5 px-3 text-right">মোট টিপি (৳)</th>
                  <th className="py-2.5 px-3 text-right">মোট ভ্যাট (৳)</th>
                  <th className="py-2.5 px-3 text-right">লাইন মোট (৳)</th>
                  <th className="py-2.5 px-2 text-center w-24">ব্যাচ ও মেয়াদ</th>
                  <th className="py-2.5 px-2 text-center">স্টক</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-emerald-800/40 text-xs font-sans">
                {orderCartItemsWithDueLast(
                  purchaseCart.filter((i) => i.brandName && i.brandName.trim().length > 0)
                ).map((item, idx) => {
                  const m = computePurchaseItemMetrics(item);
                  const { qty, tp, lineTp, vatRate, singleVat, lineVat, lineTotal: lineNetTotal } = m;
                  const isDue = isDueEntryItem(item);

                  const isEdQty = editingCell?.medId === item.medicineId && editingCell.field === 'step2_qty';
                  const isEdLineTp = editingCell?.medId === item.medicineId && editingCell.field === 'step2_lineTp';
                  const isEdLineVat = editingCell?.medId === item.medicineId && editingCell.field === 'step2_lineVat';
                  const isEdLineTotal = editingCell?.medId === item.medicineId && editingCell.field === 'step2_lineTotal';

                  return (
                    <tr key={item.medicineId} className="hover:bg-[#15322A]/60">
                      {/* Product Name & Pcs (Click Qty to Edit) */}
                      <td className="py-2.5 px-3">
                        <div className="font-bold text-white text-xs">
                          {idx + 1}. {item.brandName}
                          {!isDue && (item.dosageForm || item.strength) ? (
                            <>
                              {' '}
                              <span className="text-[10px] text-emerald-200/65 font-normal">
                                ({[item.dosageForm, item.strength].filter(Boolean).join(' ')})
                              </span>
                            </>
                          ) : null}
                        </div>
                        <div className="text-[10.5px] text-emerald-200/65 flex items-center gap-1 mt-0.5">
                          <span>{item.companyName}</span>
                          {!isDue && (
                            <>
                              <span>·</span>
                              {isEdQty ? (
                                <input
                                  type="number"
                                  min="1"
                                  autoFocus
                                  value={editingVal}
                                  onChange={(e) => setEditingVal(e.target.value)}
                                  onBlur={commitCellEdit}
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter') commitCellEdit();
                                    if (e.key === 'Escape') setEditingCell(null);
                                  }}
                                  className="w-16 px-1 py-0.5 text-center border border-[#24CFA4] rounded bg-[#0A1915] text-white text-xs font-bold font-mono"
                                />
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => startCellEdit(item.medicineId, 'step2_qty', qty)}
                                  className="font-mono tabular-nums font-bold text-[#3BE5B9] px-1 rounded border border-dashed border-transparent hover:border-[#24CFA4]/60 hover:bg-[#153D32] cursor-pointer"
                                  title="ক্লিক করে পরিমাণ পরিবর্তন করুন"
                                >
                                  {qty} পিস
                                </button>
                              )}
                            </>
                          )}
                        </div>
                      </td>

                      {/* Bonus Input */}
                      <td className="py-2.5 px-2 text-center">
                        {isDue ? null : (
                          <input
                            type="number"
                            min="0"
                            value={item.bonusQty || 0}
                            onChange={(e) =>
                              onUpdatePurchaseCartItemDetails(item.medicineId, {
                                bonusQty: Math.max(0, parseInt(e.target.value, 10) || 0),
                              })
                            }
                            className="w-16 text-center py-1 px-1 border border-emerald-800/60 rounded font-mono tabular-nums font-bold text-[#3BE5B9] bg-[#0A1915]"
                          />
                        )}
                      </td>

                      {/* Single TP Input */}
                      <td className="py-2.5 px-2 text-center">
                        {isDue ? null : (
                          <input
                            type="number"
                            step="any"
                            min="0.01"
                            value={Number(tp.toFixed(4))}
                            onChange={(e) => {
                              const newCost = Math.max(0.01, parseFloat(e.target.value) || 0);
                              onUpdatePurchaseCartItemDetails(item.medicineId, {
                                purchasePrice: newCost,
                                customLineTotal: undefined,
                                packRate: Number((newCost * (item.unitsPerPack || 1)).toFixed(4)),
                              });
                            }}
                            className="w-20 text-center py-1 px-1 border border-emerald-800/60 rounded font-mono tabular-nums font-bold text-white bg-[#0A1915]"
                          />
                        )}
                      </td>

                      {/* VAT % Input */}
                      <td className="py-2.5 px-2 text-center">
                        {isDue ? null : (
                          <input
                            type="number"
                            step="any"
                            min="0"
                            value={vatRate}
                            onChange={(e) => {
                              const rate = Math.max(0, parseFloat(e.target.value) || 0);
                              const newSingleVat = Number(((tp * rate) / 100).toFixed(4));
                              setPurVatStr('');
                              onUpdatePurchaseCartItemDetails(item.medicineId, {
                                vatPercent: rate,
                                pieceVatAmount: newSingleVat,
                                vatAmount: Number(((lineTp * rate) / 100).toFixed(2)),
                                productVatMode: '%',
                              });
                            }}
                            className="w-16 text-center py-1 px-1 border border-emerald-800/60 rounded font-mono tabular-nums text-emerald-100 bg-[#0A1915]"
                          />
                        )}
                      </td>

                      {/* Single VAT Display / Input */}
                      <td className="py-2.5 px-2 text-center">
                        {isDue ? null : (
                          <input
                            type="number"
                            step="any"
                            min="0"
                            value={singleVat}
                            onChange={(e) => {
                              const sVat = Math.max(0, parseFloat(e.target.value) || 0);
                              const approxRate = tp > 0 ? Number(((sVat / tp) * 100).toFixed(2)) : 0;
                              setPurVatStr('');
                              onUpdatePurchaseCartItemDetails(item.medicineId, {
                                pieceVatAmount: sVat,
                                vatPercent: approxRate,
                                vatAmount: Number((sVat * qty).toFixed(2)),
                                productVatMode: 'piece_vat',
                              });
                            }}
                            className="w-20 text-center py-1 px-1 border border-emerald-800/60 rounded font-mono tabular-nums text-emerald-200/80 bg-[#0A1915]"
                          />
                        )}
                      </td>

                      {/* Total TP (Click to Edit) */}
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums font-bold text-white">
                        {isEdLineTp ? (
                          <input
                            type="number"
                            step="any"
                            min="0"
                            autoFocus
                            value={editingVal}
                            onChange={(e) => setEditingVal(e.target.value)}
                            onBlur={commitCellEdit}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') commitCellEdit();
                              if (e.key === 'Escape') setEditingCell(null);
                            }}
                            className="w-24 px-1.5 py-0.5 text-right border border-[#24CFA4] rounded bg-[#0A1915] text-white text-xs font-bold"
                          />
                        ) : (
                          <button
                            type="button"
                            onClick={() =>
                              isDue
                                ? openDueModal(item)
                                : startCellEdit(item.medicineId, 'step2_lineTp', lineTp.toFixed(2))
                            }
                            className="px-1.5 py-0.5 rounded border border-dashed border-transparent hover:border-[#24CFA4]/60 hover:bg-[#153D32] hover:text-[#45EBBE] cursor-pointer"
                            title="ক্লিক করে মোট টিপি পরিবর্তন করুন"
                          >
                            ৳{lineTp.toFixed(2)}
                          </button>
                        )}
                      </td>

                      {/* Total VAT (Click to Edit) */}
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums font-bold text-[#3BE5B9]">
                        {isDue ? null : isEdLineVat ? (
                          <input
                            type="number"
                            step="any"
                            min="0"
                            autoFocus
                            value={editingVal}
                            onChange={(e) => setEditingVal(e.target.value)}
                            onBlur={commitCellEdit}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') commitCellEdit();
                              if (e.key === 'Escape') setEditingCell(null);
                            }}
                            className="w-24 px-1.5 py-0.5 text-right border border-[#24CFA4] rounded bg-[#0A1915] text-white text-xs font-bold"
                          />
                        ) : (
                          <button
                            type="button"
                            onClick={() => startCellEdit(item.medicineId, 'step2_lineVat', lineVat.toFixed(2))}
                            className="px-1.5 py-0.5 rounded border border-dashed border-transparent hover:border-[#24CFA4]/60 hover:bg-[#153D32] cursor-pointer"
                            title="ক্লিক করে মোট ভ্যাট পরিবর্তন করুন"
                          >
                            ৳{lineVat.toFixed(2)}
                          </button>
                        )}
                      </td>

                      {/* Line Total (Click to Edit) */}
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums font-black text-white">
                        {isEdLineTotal ? (
                          <input
                            type="number"
                            step="any"
                            min="0"
                            autoFocus
                            value={editingVal}
                            onChange={(e) => setEditingVal(e.target.value)}
                            onBlur={commitCellEdit}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') commitCellEdit();
                              if (e.key === 'Escape') setEditingCell(null);
                            }}
                            className="w-24 px-1.5 py-0.5 text-right border border-[#24CFA4] rounded bg-[#0A1915] text-white text-xs font-bold"
                          />
                        ) : (
                          <button
                            type="button"
                            onClick={() =>
                              isDue
                                ? openDueModal(item)
                                : startCellEdit(item.medicineId, 'step2_lineTotal', lineNetTotal.toFixed(2))
                            }
                            className="px-1.5 py-0.5 rounded border border-dashed border-transparent hover:border-[#24CFA4]/60 hover:bg-[#153D32] cursor-pointer"
                            title="ক্লিক করে লাইন মোট টাকা পরিবর্তন করুন"
                          >
                            ৳{lineNetTotal.toFixed(2)}
                          </button>
                        )}
                      </td>

                      {/* Batch & Expiry */}
                      <td className="py-2.5 px-2 text-center space-y-1">
                        {isDue ? null : (
                          <>
                            <input
                              type="text"
                              value={item.batchNo || 'B-2610'}
                              onChange={(e) =>
                                onUpdatePurchaseCartItemDetails(item.medicineId, {
                                  batchNo: e.target.value,
                                })
                              }
                              placeholder="ব্যাচ নং"
                              className="w-20 text-[10px] text-center px-1 py-0.5 border border-emerald-800/60 bg-[#0A1915] text-white rounded font-mono"
                            />
                            <input
                              type="date"
                              value={item.expiryDate || '2028-12-31'}
                              onChange={(e) =>
                                onUpdatePurchaseCartItemDetails(item.medicineId, {
                                  expiryDate: e.target.value,
                                })
                              }
                              className="w-20 text-[10px] text-center px-0.5 py-0.5 border border-emerald-800/60 bg-[#0A1915] text-white rounded font-mono [color-scheme:dark]"
                            />
                          </>
                        )}
                      </td>

                      {/* Stock Checkbox */}
                      <td className="py-2.5 px-2 text-center">
                        {isDue ? (
                          <span className="text-[10px] font-bold text-rose-200 bg-rose-950/60 border border-rose-700/50 px-1.5 py-0.5 rounded">
                            বকেয়া / নন-স্টক
                          </span>
                        ) : (
                          <label className="inline-flex items-center gap-1 cursor-pointer select-none">
                            <input
                              type="checkbox"
                              checked={item.updateStock !== false}
                              onChange={(e) =>
                                onUpdatePurchaseCartItemDetails(item.medicineId, {
                                  updateStock: e.target.checked,
                                })
                              }
                              className="w-4 h-4 rounded accent-[#24CFA4]"
                            />
                            <span className="text-[10px] font-bold text-emerald-100">
                              {item.updateStock !== false ? '✅ স্টক বৃদ্ধি' : '❌ স্টক বাড়বে না'}
                            </span>
                          </label>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* 4-Column Step 2 Financial Summary Strip (Click Money Fields to Edit) */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-[#0E241E] p-3.5 rounded-xl border border-emerald-800/50">
            <div>
              <span className="text-emerald-200/70 text-xs">মোট পরিমাণ ও বোনাস:</span>
              <div className="text-base font-bold font-mono tabular-nums text-white mt-0.5">
                {calculations.totalPcs} পিস {calculations.totalBonusPcs > 0 && `(+${calculations.totalBonusPcs} বোনাস)`}
              </div>
            </div>

            <div>
              <span className="text-emerald-200/70 text-xs">সর্বমোট টিপি (SubTotal TP):</span>
              {editingCell?.medId === '__SUMMARY__' && editingCell.field === 'summary_subTotalTp' ? (
                <input
                  type="number"
                  step="any"
                  min="0"
                  autoFocus
                  value={editingVal}
                  onChange={(e) => setEditingVal(e.target.value)}
                  onBlur={commitCellEdit}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') commitCellEdit();
                    if (e.key === 'Escape') setEditingCell(null);
                  }}
                  className="mt-0.5 w-32 px-2 py-1 border border-[#24CFA4] rounded bg-[#0A1915] text-white font-mono font-bold text-sm"
                />
              ) : (
                <button
                  type="button"
                  onClick={() => startCellEdit('__SUMMARY__', 'summary_subTotalTp', calculations.subTotalTp.toFixed(2))}
                  className="block text-base font-bold font-mono tabular-nums text-white mt-0.5 px-1.5 py-0.5 -ml-1.5 rounded border border-dashed border-transparent hover:border-[#24CFA4]/60 hover:bg-[#153D32] cursor-pointer"
                  title="ক্লিক করে সর্বমোট টিপি পরিবর্তন করুন"
                >
                  ৳{calculations.subTotalTp.toFixed(2)}
                </button>
              )}
            </div>

            <div>
              <span className="text-emerald-200/70 text-xs">সর্বমোট ভ্যাট (Total VAT):</span>
              {editingCell?.medId === '__SUMMARY__' && editingCell.field === 'summary_totalVat' ? (
                <input
                  type="number"
                  step="any"
                  min="0"
                  autoFocus
                  value={editingVal}
                  onChange={(e) => setEditingVal(e.target.value)}
                  onBlur={commitCellEdit}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') commitCellEdit();
                    if (e.key === 'Escape') setEditingCell(null);
                  }}
                  className="mt-0.5 w-32 px-2 py-1 border border-[#24CFA4] rounded bg-[#0A1915] text-white font-mono font-bold text-sm"
                />
              ) : (
                <button
                  type="button"
                  onClick={() => startCellEdit('__SUMMARY__', 'summary_totalVat', calculations.totalVat.toFixed(2))}
                  className="block text-base font-bold font-mono tabular-nums text-[#3BE5B9] mt-0.5 px-1.5 py-0.5 -ml-1.5 rounded border border-dashed border-transparent hover:border-[#24CFA4]/60 hover:bg-[#153D32] cursor-pointer"
                  title="ক্লিক করে সর্বমোট ভ্যাট পরিবর্তন করুন"
                >
                  ৳{calculations.totalVat.toFixed(2)}
                </button>
              )}
            </div>

            <div>
              <span className="text-emerald-200/70 text-xs">টিপি + ভ্যাট সর্বমোট:</span>
              {editingCell?.medId === '__SUMMARY__' && editingCell.field === 'summary_grandTotal' ? (
                <input
                  type="number"
                  step="any"
                  min="0"
                  autoFocus
                  value={editingVal}
                  onChange={(e) => setEditingVal(e.target.value)}
                  onBlur={commitCellEdit}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') commitCellEdit();
                    if (e.key === 'Escape') setEditingCell(null);
                  }}
                  className="mt-0.5 w-32 px-2 py-1 border border-[#24CFA4] rounded bg-[#0A1915] text-white font-mono font-black text-base"
                />
              ) : (
                <button
                  type="button"
                  onClick={() =>
                    startCellEdit(
                      '__SUMMARY__',
                      'summary_grandTotal',
                      (calculations.subTotalTp + calculations.totalVat).toFixed(2)
                    )
                  }
                  className="block text-lg font-black font-mono tabular-nums text-[#45EBBE] mt-0.5 px-1.5 py-0.5 -ml-1.5 rounded border border-dashed border-transparent hover:border-[#24CFA4]/60 hover:bg-[#153D32] cursor-pointer"
                  title="ক্লিক করে সর্বমোট টাকা পরিবর্তন করুন"
                >
                  ৳{(calculations.subTotalTp + calculations.totalVat).toFixed(2)}
                </button>
              )}
            </div>
          </div>

          {/* Bottom Navigation */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-emerald-800/50">
            <button
              type="button"
              onClick={() => setPurchaseStep(1)}
              className="px-4 py-2 text-xs font-bold text-emerald-100 bg-[#0E241E] hover:bg-[#15322A] border border-emerald-800/60 rounded-lg flex items-center gap-1.5 cursor-pointer shadow-2xs"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>পূর্ববর্তী ধাপ: কোম্পানি ও প্রোডাক্ট পরিবর্তন (ধাপ ১)</span>
            </button>

            <button
              type="button"
              onClick={() => setPurchaseStep(3)}
              className="px-5 py-2.5 bg-[#24CFA4] hover:bg-[#1EC097] text-[#042A21] font-extrabold text-xs rounded-lg flex items-center gap-2 cursor-pointer shadow-xs transition-colors"
            >
              <span>পরবর্তী ধাপ: চালান প্রিভিউ ও সম্পন্ন (ধাপ ৩)</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* =========================================================================
          STEP 3: PREVIEW / AMENDMENT & FINALIZE (চালান প্রিভিউ, সংশোধন ও সম্পন্ন)
          ========================================================================= */}
      {purchaseStep === 3 && (
        <div className="space-y-4 animate-in fade-in duration-150">
          {/* Invoice Summary & Itemized Review */}
          <div className="bg-[#112620] p-4 sm:p-5 rounded-xl border border-emerald-800/50 shadow-xs space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-emerald-800/50 pb-3">
              <div>
                <div className="flex items-center gap-2">
                  <span className="w-6 h-6 rounded-full bg-[#24CFA4] text-[#042A21] flex items-center justify-center text-xs font-extrabold">
                    ৩
                  </span>
                  <h3 className="text-sm font-bold text-white">
                    ধাপ ৩: ক্রয় চালান প্রিভিউ, সংশোধন এবং চূড়ান্ত সম্পন্ন
                  </h3>
                </div>
                <p className="text-xs text-emerald-200/65 mt-0.5">
                  চালানের সকল তথ্য ও হিসাব যাচাই করুন। কোনো তথ্য পরিবর্তন করতে চাইলে পাশে থাকা সংশোধন বাটনে ক্লিক করুন।
                </p>
              </div>

              {onPreviewCurrentPurchaseInvoice && (
                <button
                  type="button"
                  onClick={onPreviewCurrentPurchaseInvoice}
                  className="px-3.5 py-1.5 text-xs font-bold text-[#45EBBE] bg-[#153D32] hover:bg-[#1B4E40] border border-emerald-700/50 rounded-lg flex items-center gap-1.5 cursor-pointer shadow-2xs"
                >
                  <Printer className="w-3.5 h-3.5 text-[#3BE5B9]" />
                  <span>A4 চালান প্রিন্ট প্রিভিউ</span>
                </button>
              )}
            </div>

            {/* Challan Metadata Badge (Click any field to edit inline) */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-[#0E241E] p-3 rounded-xl border border-emerald-800/50 text-xs">
              <div>
                <span className="text-emerald-200/65 block">সরবরাহকারী:</span>
                {editingCell?.medId === '__META__' && editingCell.field === 'meta_supplier' ? (
                  <input
                    type="text"
                    autoFocus
                    value={editingVal}
                    onChange={(e) => setEditingVal(e.target.value)}
                    onBlur={commitCellEdit}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') commitCellEdit();
                      if (e.key === 'Escape') setEditingCell(null);
                    }}
                    className="w-full px-1.5 py-0.5 border border-[#24CFA4] rounded bg-[#0A1915] text-white font-bold text-xs"
                  />
                ) : (
                  <button
                    type="button"
                    onClick={() => startCellEdit('__META__', 'meta_supplier', supplierCompany)}
                    className="font-bold text-white text-sm block text-left hover:text-[#3BE5B9] hover:underline cursor-pointer"
                    title="ক্লিক করে সরবরাহকারীর নাম পরিবর্তন করুন"
                  >
                    {supplierCompany}
                  </button>
                )}
                <div className="flex flex-wrap items-center gap-1.5 mt-0.5">
                  {supplierPhone && (
                    <span className="text-emerald-200/70 text-[11px] font-mono tabular-nums">{supplierPhone}</span>
                  )}
                  {getWhatsAppChatHref(activeSupplierWhatsAppTarget) && (
                    <a
                      href={getWhatsAppChatHref(activeSupplierWhatsAppTarget)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-[10px] font-bold px-1.5 py-0.5 bg-[#25D366]/20 text-[#45EBBE] border border-[#25D366]/40 rounded inline-flex items-center gap-1 hover:bg-[#25D366]/30"
                      title="সরাসরি WhatsApp চ্যাট খুলুন"
                    >
                      <MessageCircle className="w-2.5 h-2.5" />
                      <span>WhatsApp</span>
                    </a>
                  )}
                </div>
              </div>
              <div>
                <span className="text-emerald-200/65 block">চালান নম্বর:</span>
                {editingCell?.medId === '__META__' && editingCell.field === 'meta_invoiceNo' ? (
                  <input
                    type="text"
                    autoFocus
                    value={editingVal}
                    onChange={(e) => setEditingVal(e.target.value)}
                    onBlur={commitCellEdit}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') commitCellEdit();
                      if (e.key === 'Escape') setEditingCell(null);
                    }}
                    className="w-full px-1.5 py-0.5 border border-[#24CFA4] rounded bg-[#0A1915] text-white font-mono font-bold text-xs"
                  />
                ) : (
                  <button
                    type="button"
                    onClick={() => startCellEdit('__META__', 'meta_invoiceNo', purInvoiceNo)}
                    className="font-mono tabular-nums font-bold text-[#3BE5B9] text-sm block hover:underline cursor-pointer"
                    title="ক্লিক করে চালান নম্বর পরিবর্তন করুন"
                  >
                    {purInvoiceNo}
                  </button>
                )}
              </div>
              <div>
                <span className="text-emerald-200/65 block">চালানের তারিখ:</span>
                {editingCell?.medId === '__META__' && editingCell.field === 'meta_dateStr' ? (
                  <input
                    type="date"
                    autoFocus
                    value={editingVal}
                    onChange={(e) => setEditingVal(e.target.value)}
                    onBlur={commitCellEdit}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') commitCellEdit();
                      if (e.key === 'Escape') setEditingCell(null);
                    }}
                    className="w-full px-1.5 py-0.5 border border-[#24CFA4] rounded bg-[#0A1915] text-white font-mono font-bold text-xs [color-scheme:dark]"
                  />
                ) : (
                  <button
                    type="button"
                    onClick={() => startCellEdit('__META__', 'meta_dateStr', purDateStr)}
                    className="font-mono tabular-nums font-bold text-white block hover:text-[#3BE5B9] hover:underline cursor-pointer"
                    title="ক্লিক করে তারিখ পরিবর্তন করুন"
                  >
                    {purDateStr}
                  </button>
                )}
              </div>
              <div>
                <span className="text-emerald-200/65 block">অপারেটর:</span>
                <strong className="text-white block">{activeStaff.name}</strong>
              </div>
            </div>

            {/* Review Items Table with Inline Click-to-Edit on ALL Values + Amend Button */}
            <div className="border border-emerald-800/60 rounded-xl overflow-x-auto bg-[#0E241E]">
              <div className="bg-[#153D32]/60 px-3 py-1.5 border-b border-emerald-800/50 text-[11px] text-[#45EBBE] font-semibold flex items-center gap-1.5">
                <Edit3 className="w-3.5 h-3.5" />
                <span>যেকোনো পরিমাণ, বোনাস বা টাকার অংকের উপর সরাসরি ক্লিক করে এডিট করতে পারবেন।</span>
              </div>
              <table className="w-full text-left border-collapse text-xs">
                <thead className="bg-[#0A1915] border-b border-emerald-800/60 text-emerald-200/80 font-bold">
                  <tr>
                    <th className="py-2.5 px-3">নং</th>
                    <th className="py-2.5 px-3">ঔষধের নাম ও বিবরণ</th>
                    <th className="py-2.5 px-2 text-center">পরিমাণ</th>
                    <th className="py-2.5 px-2 text-center">বোনাস</th>
                    <th className="py-2.5 px-3 text-right">সিঙ্গেল টিপি</th>
                    <th className="py-2.5 px-3 text-right">সিঙ্গেল ভ্যাট</th>
                    <th className="py-2.5 px-3 text-right">মোট টিপি</th>
                    <th className="py-2.5 px-3 text-right">মোট ভ্যাট</th>
                    <th className="py-2.5 px-3 text-right">লাইন মোট (৳)</th>
                    <th className="py-2.5 px-2 text-center">সংশোধন</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-emerald-800/40 font-sans">
                  {orderCartItemsWithDueLast(
                    purchaseCart.filter((i) => i.brandName && i.brandName.trim().length > 0)
                  ).map((item, idx) => {
                    const m = computePurchaseItemMetrics(item);
                    const { qty, tp, lineTp, bonus, singleVat, lineVat, lineTotal } = m;
                    const isDue = isDueEntryItem(item);

                    const isEdQty = editingCell?.medId === item.medicineId && editingCell.field === 'step3_qty';
                    const isEdBonus = editingCell?.medId === item.medicineId && editingCell.field === 'step3_bonus';
                    const isEdTp = editingCell?.medId === item.medicineId && editingCell.field === 'step3_tp';
                    const isEdSingleVat = editingCell?.medId === item.medicineId && editingCell.field === 'step3_singleVat';
                    const isEdLineTp = editingCell?.medId === item.medicineId && editingCell.field === 'step3_lineTp';
                    const isEdLineVat = editingCell?.medId === item.medicineId && editingCell.field === 'step3_lineVat';
                    const isEdLineTotal = editingCell?.medId === item.medicineId && editingCell.field === 'step3_lineTotal';

                    return (
                      <tr key={item.medicineId} className="hover:bg-[#15322A]/60">
                        <td className="py-2 px-3 font-mono tabular-nums text-emerald-300/60 font-bold">{idx + 1}</td>
                        <td className="py-2 px-3">
                          <div className="font-bold text-white">
                            {item.brandName}
                            {!isDue && (item.dosageForm || item.strength) ? (
                              <>
                                {' '}
                                <span className="text-[10px] text-emerald-200/65 font-normal">
                                  ({[item.dosageForm, item.strength].filter(Boolean).join(' ')})
                                </span>
                              </>
                            ) : null}
                          </div>
                          <div className="text-[10.5px] text-[#3BE5B9]">
                            {item.companyName}
                            {isDue &&
                              item.reconcilePreviousInvoices !== false &&
                              (() => {
                                const matched = item.reconcileInvoiceIds?.length
                                  ? transactions.filter((t) => item.reconcileInvoiceIds!.includes(t.id))
                                  : activeSupplierDueInvoices;
                                if (matched.length === 0) return null;
                                return (
                                  <span className="ml-1.5 inline-block px-1.5 py-0.2 bg-[#153D32] border border-emerald-700/50 text-[#45EBBE] rounded font-semibold">
                                    সমন্বয় হবে: {matched.map((t) => t.invoiceNo).join(', ')}
                                  </span>
                                );
                              })()}
                          </div>
                        </td>
                        <td className="py-2 px-2 text-center font-mono tabular-nums font-bold text-white">
                          {isDue ? null : isEdQty ? (
                            <input
                              type="number"
                              min="1"
                              autoFocus
                              value={editingVal}
                              onChange={(e) => setEditingVal(e.target.value)}
                              onBlur={commitCellEdit}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') commitCellEdit();
                                if (e.key === 'Escape') setEditingCell(null);
                              }}
                              className="w-16 px-1 py-0.5 text-center border border-[#24CFA4] rounded bg-[#0A1915] text-white text-xs font-bold"
                            />
                          ) : (
                            <button
                              type="button"
                              onClick={() => startCellEdit(item.medicineId, 'step3_qty', qty)}
                              className="px-1.5 py-0.5 rounded border border-dashed border-transparent hover:border-[#24CFA4]/60 hover:bg-[#153D32] cursor-pointer"
                              title="ক্লিক করে পরিমাণ পরিবর্তন করুন"
                            >
                              {qty} পিস
                            </button>
                          )}
                        </td>
                        <td className="py-2 px-2 text-center font-mono tabular-nums text-[#3BE5B9] font-bold">
                          {isDue ? null : isEdBonus ? (
                            <input
                              type="number"
                              min="0"
                              autoFocus
                              value={editingVal}
                              onChange={(e) => setEditingVal(e.target.value)}
                              onBlur={commitCellEdit}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') commitCellEdit();
                                if (e.key === 'Escape') setEditingCell(null);
                              }}
                              className="w-16 px-1 py-0.5 text-center border border-[#24CFA4] rounded bg-[#0A1915] text-white text-xs font-bold"
                            />
                          ) : (
                            <button
                              type="button"
                              onClick={() => startCellEdit(item.medicineId, 'step3_bonus', bonus)}
                              className="px-1.5 py-0.5 rounded border border-dashed border-transparent hover:border-[#24CFA4]/60 hover:bg-[#153D32] cursor-pointer"
                              title="ক্লিক করে বোনাস সংখ্যা পরিবর্তন করুন"
                            >
                              {bonus > 0 ? `${bonus} পিস` : '0'}
                            </button>
                          )}
                        </td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums text-emerald-100">
                          {isDue ? null : isEdTp ? (
                            <input
                              type="number"
                              step="any"
                              min="0.01"
                              autoFocus
                              value={editingVal}
                              onChange={(e) => setEditingVal(e.target.value)}
                              onBlur={commitCellEdit}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') commitCellEdit();
                                if (e.key === 'Escape') setEditingCell(null);
                              }}
                              className="w-20 px-1 py-0.5 text-right border border-[#24CFA4] rounded bg-[#0A1915] text-white text-xs font-bold"
                            />
                          ) : (
                            <button
                              type="button"
                              onClick={() => startCellEdit(item.medicineId, 'step3_tp', tp.toFixed(2))}
                              className="px-1.5 py-0.5 rounded border border-dashed border-transparent hover:border-[#24CFA4]/60 hover:bg-[#153D32] cursor-pointer"
                              title="ক্লিক করে সিঙ্গেল টিপি পরিবর্তন করুন"
                            >
                              ৳{tp.toFixed(2)}
                            </button>
                          )}
                        </td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums text-emerald-200/80">
                          {isDue ? null : isEdSingleVat ? (
                            <input
                              type="number"
                              step="any"
                              min="0"
                              autoFocus
                              value={editingVal}
                              onChange={(e) => setEditingVal(e.target.value)}
                              onBlur={commitCellEdit}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') commitCellEdit();
                                if (e.key === 'Escape') setEditingCell(null);
                              }}
                              className="w-20 px-1 py-0.5 text-right border border-[#24CFA4] rounded bg-[#0A1915] text-white text-xs font-bold"
                            />
                          ) : (
                            <button
                              type="button"
                              onClick={() => startCellEdit(item.medicineId, 'step3_singleVat', singleVat.toFixed(2))}
                              className="px-1.5 py-0.5 rounded border border-dashed border-transparent hover:border-[#24CFA4]/60 hover:bg-[#153D32] cursor-pointer"
                              title="ক্লিক করে সিঙ্গেল ভ্যাট পরিবর্তন করুন"
                            >
                              ৳{singleVat.toFixed(2)}
                            </button>
                          )}
                        </td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums font-bold text-white">
                          {isEdLineTp ? (
                            <input
                              type="number"
                              step="any"
                              min="0"
                              autoFocus
                              value={editingVal}
                              onChange={(e) => setEditingVal(e.target.value)}
                              onBlur={commitCellEdit}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') commitCellEdit();
                                if (e.key === 'Escape') setEditingCell(null);
                              }}
                              className="w-24 px-1 py-0.5 text-right border border-[#24CFA4] rounded bg-[#0A1915] text-white text-xs font-bold"
                            />
                          ) : (
                            <button
                              type="button"
                              onClick={() =>
                                isDue
                                  ? openDueModal(item)
                                  : startCellEdit(item.medicineId, 'step3_lineTp', lineTp.toFixed(2))
                              }
                              className="px-1.5 py-0.5 rounded border border-dashed border-transparent hover:border-[#24CFA4]/60 hover:bg-[#153D32] cursor-pointer"
                              title="ক্লিক করে মোট টিপি পরিবর্তন করুন"
                            >
                              ৳{lineTp.toFixed(2)}
                            </button>
                          )}
                        </td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums font-bold text-[#3BE5B9]">
                          {isDue ? null : isEdLineVat ? (
                            <input
                              type="number"
                              step="any"
                              min="0"
                              autoFocus
                              value={editingVal}
                              onChange={(e) => setEditingVal(e.target.value)}
                              onBlur={commitCellEdit}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') commitCellEdit();
                                if (e.key === 'Escape') setEditingCell(null);
                              }}
                              className="w-24 px-1 py-0.5 text-right border border-[#24CFA4] rounded bg-[#0A1915] text-white text-xs font-bold"
                            />
                          ) : (
                            <button
                              type="button"
                              onClick={() => startCellEdit(item.medicineId, 'step3_lineVat', lineVat.toFixed(2))}
                              className="px-1.5 py-0.5 rounded border border-dashed border-transparent hover:border-[#24CFA4]/60 hover:bg-[#153D32] cursor-pointer"
                              title="ক্লিক করে মোট ভ্যাট পরিবর্তন করুন"
                            >
                              ৳{lineVat.toFixed(2)}
                            </button>
                          )}
                        </td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums font-black text-[#45EBBE]">
                          {isEdLineTotal ? (
                            <input
                              type="number"
                              step="any"
                              min="0"
                              autoFocus
                              value={editingVal}
                              onChange={(e) => setEditingVal(e.target.value)}
                              onBlur={commitCellEdit}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') commitCellEdit();
                                if (e.key === 'Escape') setEditingCell(null);
                              }}
                              className="w-24 px-1 py-0.5 text-right border border-[#24CFA4] rounded bg-[#0A1915] text-white text-xs font-bold"
                            />
                          ) : (
                            <button
                              type="button"
                              onClick={() =>
                                isDue
                                  ? openDueModal(item)
                                  : startCellEdit(item.medicineId, 'step3_lineTotal', lineTotal.toFixed(2))
                              }
                              className="px-1.5 py-0.5 rounded border border-dashed border-transparent hover:border-[#24CFA4]/60 hover:bg-[#153D32] cursor-pointer"
                              title="ক্লিক করে লাইন মোট টাকা পরিবর্তন করুন"
                            >
                              ৳{lineTotal.toFixed(2)}
                            </button>
                          )}
                        </td>
                        <td className="py-2 px-2 text-center">
                          <button
                            type="button"
                            onClick={() => (isDue ? openDueModal(item) : setPurchaseStep(2))}
                            className="px-2 py-0.5 text-[10.5px] font-semibold text-[#45EBBE] bg-[#153D32] hover:bg-[#1B4E40] border border-emerald-700/50 rounded cursor-pointer"
                          >
                            ✏️ সংশোধন
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Reconciled Previous Invoices Note in Step 3 */}
          {dueAlreadyInCart > 0 &&
            (() => {
              const dueItems = purchaseCart.filter(
                (i) => isDueEntryItem(i) && i.reconcilePreviousInvoices !== false
              );
              if (dueItems.length === 0) return null;
              const explicitIds = Array.from(
                new Set(dueItems.flatMap((i) => i.reconcileInvoiceIds || []))
              );
              const targetInvs =
                explicitIds.length > 0
                  ? transactions.filter((t) => explicitIds.includes(t.id) && (t.dueAmount || 0) > 0)
                  : activeSupplierDueInvoices;
              if (targetInvs.length === 0) return null;
              const targetTotal = targetInvs.reduce((s, t) => s + (t.dueAmount || 0), 0);
              return (
                <div className="p-3 bg-[#153D32]/80 border border-emerald-700/60 rounded-xl text-xs text-emerald-100 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <strong className="text-[#45EBBE]">✓ পূর্বের ইনভয়েস সমন্বয় সক্রিয়:</strong> এই চালান সম্পন্ন হলে{' '}
                    <span className="font-mono font-bold text-white">
                      {targetInvs.map((t) => `${t.invoiceNo} (৳${formatCleanMoney(t.dueAmount)})`).join(', ')}
                    </span>{' '}
                    থেকে ৳{formatCleanMoney(Math.min(dueAlreadyInCart, targetTotal))} বকেয়া সমন্বয় হয়ে ঐ ইনভয়েসগুলোর Due বাদ যাবে এবং লেখা থাকবে{' '}
                    <span className="font-bold text-[#45EBBE]">
                      &ldquo;সমন্বয় করা হয়েছে {purInvoiceNo} নাম্বার ইনভয়েস এ&rdquo;
                    </span>
                    ।
                  </div>
                </div>
              );
            })()}

          {/* Final Financial Settlement & Checkout Form */}
          <form
            onSubmit={onSubmitPurchase}
            className="bg-[#112620] p-4 sm:p-5 rounded-xl border border-emerald-800/50 shadow-xs space-y-4"
          >
            <div className="font-bold text-sm text-white border-b border-emerald-800/50 pb-2 flex flex-wrap items-center justify-between gap-2">
              <span>চূড়ান্ত বিল হিসাব ও পেমেন্ট সেটেলমেন্ট (যেকোনো টাকার উপর ক্লিক করে পরিবর্তনযোগ্য):</span>
              <span className="text-xs font-normal text-emerald-200/65">
                ইনভয়েস সম্পন্ন করলে স্টকে স্বয়ংক্রিয়ভাবে মাল যোগ হবে
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 bg-[#0E241E] p-4 rounded-xl border border-emerald-800/50 text-xs">
              <div>
                <label className="block font-semibold text-emerald-200/75">সর্বমোট টিপি (SubTotal TP ৳)</label>
                {editingCell?.medId === '__SUMMARY__' && editingCell.field === 'summary_subTotalTp' ? (
                  <input
                    type="number"
                    step="any"
                    min="0"
                    autoFocus
                    value={editingVal}
                    onChange={(e) => setEditingVal(e.target.value)}
                    onBlur={commitCellEdit}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') commitCellEdit();
                      if (e.key === 'Escape') setEditingCell(null);
                    }}
                    className="mt-1 w-full px-2.5 py-1 border border-[#24CFA4] rounded bg-[#0A1915] text-white font-mono font-black text-base"
                  />
                ) : (
                  <button
                    type="button"
                    onClick={() => startCellEdit('__SUMMARY__', 'summary_subTotalTp', calculations.subTotalTp.toFixed(2))}
                    className="text-lg font-black font-mono tabular-nums text-white mt-1 px-2 py-0.5 -ml-2 rounded border border-dashed border-transparent hover:border-[#24CFA4]/60 hover:bg-[#153D32] cursor-pointer"
                    title="ক্লিক করে সর্বমোট টিপি পরিবর্তন করুন"
                  >
                    ৳{calculations.subTotalTp.toFixed(2)}
                  </button>
                )}
              </div>

              <div>
                <label className="block font-semibold text-emerald-200/75">সর্বমোট ভ্যাট (Total VAT ৳)</label>
                {editingCell?.medId === '__SUMMARY__' && editingCell.field === 'summary_totalVat' ? (
                  <input
                    type="number"
                    step="any"
                    min="0"
                    autoFocus
                    value={editingVal}
                    onChange={(e) => setEditingVal(e.target.value)}
                    onBlur={commitCellEdit}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') commitCellEdit();
                      if (e.key === 'Escape') setEditingCell(null);
                    }}
                    className="mt-1 w-full px-2.5 py-1 border border-[#24CFA4] rounded bg-[#0A1915] text-white font-mono font-black text-base"
                  />
                ) : (
                  <button
                    type="button"
                    onClick={() => startCellEdit('__SUMMARY__', 'summary_totalVat', calculations.totalVat.toFixed(2))}
                    className="text-lg font-black font-mono tabular-nums text-[#3BE5B9] mt-1 px-2 py-0.5 -ml-2 rounded border border-dashed border-transparent hover:border-[#24CFA4]/60 hover:bg-[#153D32] cursor-pointer"
                    title="ক্লিক করে সর্বমোট ভ্যাট পরিবর্তন করুন"
                  >
                    ৳{calculations.totalVat.toFixed(2)}
                  </button>
                )}
              </div>

              <div>
                <label className="block font-semibold text-emerald-200/75 mb-1">
                  কোম্পানি ডিসকাউন্ট / কমিশন (৳)
                </label>
                <input
                  type="number"
                  step="any"
                  min="0"
                  value={purDiscountStr}
                  onChange={(e) => setPurDiscountStr(e.target.value)}
                  placeholder="0.00"
                  className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums font-bold border border-emerald-800/60 rounded-lg bg-[#0A1915] text-white placeholder-emerald-200/35 focus:border-[#24CFA4] focus:outline-none"
                />
              </div>

              <div>
                <label className="block font-semibold text-emerald-200/75">চূড়ান্ত প্রদেয় বিল (Grand Total ৳)</label>
                {editingCell?.medId === '__SUMMARY__' && editingCell.field === 'summary_grandTotal' ? (
                  <input
                    type="number"
                    step="any"
                    min="0"
                    autoFocus
                    value={editingVal}
                    onChange={(e) => setEditingVal(e.target.value)}
                    onBlur={commitCellEdit}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') commitCellEdit();
                      if (e.key === 'Escape') setEditingCell(null);
                    }}
                    className="mt-1 w-full px-2.5 py-1 border border-[#24CFA4] rounded bg-[#0A1915] text-white font-mono font-black text-lg"
                  />
                ) : (
                  <button
                    type="button"
                    onClick={() => startCellEdit('__SUMMARY__', 'summary_grandTotal', calculations.grandTotal.toFixed(2))}
                    className="text-xl font-black font-mono tabular-nums text-[#45EBBE] mt-1 px-2 py-0.5 -ml-2 rounded border border-dashed border-transparent hover:border-[#24CFA4]/60 hover:bg-[#153D32] cursor-pointer"
                    title="ক্লিক করে চূড়ান্ত প্রদেয় বিল পরিবর্তন করুন"
                  >
                    ৳{calculations.grandTotal.toFixed(2)}
                  </button>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs pt-1">
              <div>
                <label className="block font-bold text-emerald-100 mb-1">
                  পরিশোধিত টাকা (Paid Amount ৳) *
                </label>
                <input
                  type="number"
                  step="any"
                  min="0"
                  value={purPaidStr}
                  onChange={(e) => setPurPaidStr(e.target.value)}
                  placeholder={calculations.grandTotal.toFixed(2)}
                  className="w-full px-3 py-2 border border-emerald-800/60 rounded-lg font-mono tabular-nums font-bold text-sm text-[#3BE5B9] bg-[#0A1915] placeholder-emerald-200/35 focus:border-[#24CFA4] focus:outline-none"
                />
                <div className="text-[10.5px] text-emerald-200/60 mt-0.5">
                  বাকি বা চালান বিল হলে ০ লিখুন
                </div>
              </div>

              <div>
                <label className="block font-bold text-emerald-100 mb-1">
                  বাকি চালান (Due ৳)
                </label>
                <div className={`px-3 py-2 border rounded-lg font-mono tabular-nums font-bold text-sm ${
                  calculations.dueAmount > 0
                    ? 'border-amber-600/60 bg-amber-950/50 text-amber-200'
                    : 'border-emerald-800/60 bg-[#0A1915] text-emerald-200/60'
                }`}>
                  ৳{calculations.dueAmount.toFixed(2)}
                </div>
                <div className="text-[10.5px] text-emerald-200/60 mt-0.5">
                  {calculations.dueAmount > 0 ? 'কোম্পানি বাকি লেজারে জমা হবে' : 'পরিশোধিত বিল'}
                </div>
              </div>

              <div>
                <label className="block font-bold text-emerald-100 mb-1">
                  পরিশোধ মাধ্যম (Payment Method)
                </label>
                <select
                  value={purPaymentMethod}
                  onChange={(e) => setPurPaymentMethod(e.target.value as Transaction['paymentMethod'])}
                  className="w-full px-3 py-2 border border-emerald-800/60 rounded-lg bg-[#0A1915] text-white font-semibold text-xs focus:border-[#24CFA4] focus:outline-none"
                >
                  <option value="cash">💵 নগদ টাকা (Cash)</option>
                  <option value="bank">🏛️ ব্যাংক ডিপোজিট (Bank / Cheque)</option>
                  <option value="bkash">📱 বিকাশ / নগদ (MFS)</option>
                  <option value="due">📄 বাকি চালান (Due / Credit)</option>
                </select>
              </div>
            </div>

            <div className="p-3 bg-[#0E241E] border border-emerald-800/50 rounded-xl">
              <label className="inline-flex items-center gap-2 cursor-pointer select-none text-xs text-emerald-100">
                <input
                  type="checkbox"
                  checked={syncPurPricesToCatalog}
                  onChange={(e) => setSyncPurPricesToCatalog(e.target.checked)}
                  className="w-4 h-4 rounded accent-[#24CFA4]"
                />
                <span>
                  <strong className="text-[#45EBBE]">ক্যাটালগ মূল্য আপডেট:</strong> পরিবর্তিত ক্রয়মূল্য ও বিক্রয়মূল্য ভবিষ্যতে ব্যবহারের জন্য সেন্ট্রাল মেডিসিন ক্যাটালগে সেভ করে রাখুন
                </span>
              </label>
            </div>

            {/* Final Action Buttons */}
            <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-emerald-800/50">
              <button
                type="button"
                onClick={() => setPurchaseStep(2)}
                className="px-4 py-2.5 text-xs font-bold text-emerald-100 bg-[#0E241E] hover:bg-[#15322A] border border-emerald-800/60 rounded-lg flex items-center gap-1.5 cursor-pointer shadow-2xs"
              >
                <ArrowLeft className="w-4 h-4" />
                <span>পূর্ববর্তী ধাপ: বোনাস ও ভ্যাট সংশোধন (ধাপ ২)</span>
              </button>

              <div className="flex flex-wrap items-center gap-2">
                {purchaseCart.length > 0 && (
                  <>
                    <a
                      href={invoiceWhatsAppHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-4 py-2.5 text-xs font-bold text-white bg-[#25D366] hover:bg-[#1ebe5d] rounded-lg inline-flex items-center gap-1.5 shadow-xs transition-colors"
                      title={
                        activeSupplierWhatsAppTarget
                          ? `${activeSupplierPharmacy?.name || supplierCompany} (${activeSupplierWhatsAppTarget}) এ ইনভয়েস শেয়ার করুন`
                          : 'ইনভয়েস (নাম, কোয়ান্টিটি, দাম, মোট দাম) WhatsApp এ শেয়ার করুন'
                      }
                    >
                      <MessageCircle className="w-4 h-4" />
                      <span>
                        {activeSupplierWhatsAppTarget
                          ? `WhatsApp ইনভয়েস (${activeSupplierPharmacy?.name || supplierCompany})`
                          : 'WhatsApp এ ইনভয়েস শেয়ার'}
                      </span>
                    </a>
                    <button
                      type="button"
                      onClick={() => handleCopyWhatsAppText('invoice', invoiceWhatsAppText)}
                      className="px-3 py-2.5 text-xs font-bold text-[#45EBBE] bg-[#153D32] hover:bg-[#1B4E40] border border-emerald-700/50 rounded-lg inline-flex items-center gap-1 cursor-pointer transition-colors"
                      title="ইনভয়েস বিবরণ কপি করুন"
                    >
                      {copiedWhatsAppType === 'invoice' ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-[#3BE5B9]" />
                          <span>কপি হয়েছে</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          <span>কপি</span>
                        </>
                      )}
                    </button>
                  </>
                )}

                {onPreviewCurrentPurchaseInvoice && (
                  <button
                    type="button"
                    onClick={onPreviewCurrentPurchaseInvoice}
                    className="px-4 py-2.5 text-xs font-bold text-[#45EBBE] bg-[#153D32] hover:bg-[#1B4E40] border border-emerald-700/50 rounded-lg flex items-center gap-1.5 cursor-pointer"
                  >
                    <Printer className="w-4 h-4 text-[#3BE5B9]" />
                    <span>প্রিন্ট প্রিভিউ</span>
                  </button>
                )}

                <button
                  type="submit"
                  disabled={submittingPurchase || purchaseCart.length === 0}
                  className="px-6 py-2.5 bg-[#24CFA4] hover:bg-[#1EC097] disabled:opacity-50 text-[#042A21] font-extrabold text-xs sm:text-sm rounded-lg flex items-center gap-2 cursor-pointer shadow-md transition-colors"
                >
                  <PackageCheck className="w-4 h-4" />
                  <span>
                    {submittingPurchase
                      ? 'চালান সংরক্ষণ হচ্ছে...'
                      : isEditingPurchase
                      ? 'ক্রয় চালান আপডেট ও স্টক সমন্বয় করুন'
                      : '✅ ক্রয় চালান সম্পন্ন ও স্টক বৃদ্ধি করুন'}
                  </span>
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* Due (বকেয়া) Amount Entry Popup Modal */}
      {showDueModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-xs p-4">
          <div className="bg-[#112620] rounded-2xl shadow-2xl max-w-md w-full p-5 space-y-4 border border-emerald-800/60 max-h-[90vh] overflow-y-auto text-white">
            <div className="flex items-center justify-between border-b border-emerald-800/50 pb-2.5">
              <h3 className="text-sm font-bold text-rose-200">
                {editingDueMedId ? 'বকেয়া (Due) টাকা সংশোধন করুন' : 'বকেয়া (Due) টাকা যোগ করুন'}
              </h3>
              <button
                type="button"
                onClick={() => {
                  setShowDueModal(false);
                  setDueAmountInput('');
                  setEditingDueMedId(null);
                  setDueSelectedInvoiceIds([]);
                }}
                className="text-emerald-300/60 hover:text-white p-1 rounded cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleDueModalSubmit} className="space-y-3 text-xs">
              {supplierCompany && supplierCompany !== 'সকল কোম্পানি' && (
                <div className="text-[11px] text-emerald-200/80 bg-[#0E241E] px-2.5 py-1.5 rounded-lg border border-emerald-800/50">
                  সরবরাহকারী: <strong className="text-white">{supplierCompany}</strong>
                </div>
              )}

              {activeSupplierDueInvoices.length > 0 ? (
                <div className="p-2.5 bg-rose-950/50 border border-rose-700/50 rounded-xl space-y-2">
                  <div className="text-[11px] font-bold text-rose-200">
                    পূর্বের বকেয়া সাজেস্ট (ক্লিক করলে টাকার অংকে বসবে):
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setDueAmountInput(String(activeSupplierTotalDue));
                      setDueSelectedInvoiceIds(activeSupplierDueInvoices.map((t) => t.id));
                    }}
                    className="w-full text-left px-2.5 py-1.5 bg-[#0A1915] hover:bg-rose-900/50 border border-rose-700/50 rounded-lg font-bold text-rose-100 cursor-pointer flex items-center justify-between"
                  >
                    <span>মোট বকেয়া ({activeSupplierDueInvoices.length}টি ইনভয়েস)</span>
                    <span className="font-mono tabular-nums">৳{formatCleanMoney(activeSupplierTotalDue)}</span>
                  </button>
                  <div className="flex flex-wrap gap-1.5">
                    {activeSupplierDueInvoices.map((inv) => (
                      <button
                        key={inv.id}
                        type="button"
                        onClick={() => {
                          setDueAmountInput(String(inv.dueAmount));
                          setDueSelectedInvoiceIds([inv.id]);
                        }}
                        className="px-2 py-1 bg-[#0A1915] hover:bg-rose-900/50 border border-rose-700/40 rounded font-mono tabular-nums text-[10.5px] text-rose-100 cursor-pointer"
                      >
                        {inv.invoiceNo} ({inv.dateStr}) · ৳{formatCleanMoney(inv.dueAmount)}
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                allSupplierDueSummaries.length > 0 && (
                  <div className="p-2.5 bg-amber-950/35 border border-amber-700/40 rounded-xl space-y-1.5">
                    <div className="text-[11px] font-bold text-amber-200">
                      পূর্বের বকেয়া থাকা সরবরাহকারী (ক্লিক করলে সরবরাহকারী ও টাকা সেট হবে):
                    </div>
                    <div className="flex flex-col gap-1.5 max-h-36 overflow-y-auto">
                      {allSupplierDueSummaries.map((s) => (
                        <button
                          key={s.normalizedKey}
                          type="button"
                          onClick={() => {
                            selectSupplierFromDueSummary(s);
                            setDueAmountInput(String(s.totalDue));
                            setDueSelectedInvoiceIds(s.invoices.map((i) => i.id));
                          }}
                          className="w-full text-left px-2.5 py-1.5 bg-[#0A1915] hover:bg-amber-900/40 border border-amber-700/50 rounded-lg text-[11px] font-semibold text-amber-100 cursor-pointer flex items-center justify-between gap-2"
                        >
                          <span className="truncate">{s.displayName}</span>
                          <span className="font-mono tabular-nums font-bold text-rose-300 shrink-0">
                            ৳{formatCleanMoney(s.totalDue)} ({s.invoiceCount}টি)
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                )
              )}

              <div>
                <label className="block font-bold text-emerald-100 mb-1">
                  টাকার পরিমাণ (৳) *
                </label>
                <input
                  type="number"
                  step="any"
                  min="0.01"
                  required
                  autoFocus
                  value={dueAmountInput}
                  onChange={(e) => setDueAmountInput(e.target.value)}
                  placeholder="টাকার পরিমাণ লিখুন (যেমন: 5070)"
                  className="w-full px-3 py-2 border border-rose-700/60 rounded-lg bg-[#0A1915] font-mono tabular-nums font-bold text-base text-white placeholder-emerald-200/35 focus:outline-none focus:border-rose-500"
                />
              </div>

              {activeSupplierDueInvoices.length > 0 && (
                <label className="flex items-start gap-2 p-2.5 bg-[#153D32]/70 border border-emerald-700/50 rounded-lg cursor-pointer select-none text-[11px] text-emerald-100">
                  <input
                    type="checkbox"
                    checked={dueReconcileEnabled}
                    onChange={(e) => setDueReconcileEnabled(e.target.checked)}
                    className="mt-0.5 rounded accent-[#24CFA4]"
                  />
                  <span>
                    <strong className="text-[#45EBBE]">পূর্বের ইনভয়েস সহ সমন্বয় করুন</strong> (
                    {(dueSelectedInvoiceIds.length > 0
                      ? activeSupplierDueInvoices.filter((t) => dueSelectedInvoiceIds.includes(t.id))
                      : activeSupplierDueInvoices
                    )
                      .map((t) => t.invoiceNo)
                      .join(', ')}
                    ) — ইনভয়েস সম্পন্ন হলে পূর্বের বকেয়া স্বয়ংক্রিয়ভাবে সমন্বিত হবে।
                  </span>
                </label>
              )}

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setShowDueModal(false);
                    setDueAmountInput('');
                    setEditingDueMedId(null);
                    setDueSelectedInvoiceIds([]);
                  }}
                  className="px-3.5 py-2 text-xs font-semibold text-emerald-100 bg-[#0E241E] hover:bg-[#15322A] border border-emerald-800/60 rounded-lg cursor-pointer"
                >
                  বাতিল
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-xs font-bold text-white bg-rose-600 hover:bg-rose-700 rounded-lg cursor-pointer shadow-xs"
                >
                  {editingDueMedId ? 'আপডেট করুন' : 'কার্টে যোগ করুন'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Quick-Add Supplier Pharmacy Modal (সকল কোম্পানির ঔষধ সরবরাহকারী) */}
      {showQuickSupplierModal && onSaveSupplierPharmacy && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-xs p-4">
          <div className="bg-[#112620] border border-emerald-800/60 rounded-2xl shadow-2xl max-w-md w-full p-5 space-y-4 text-white max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-emerald-800/50 pb-2.5">
              <div className="flex items-center gap-2">
                <Store className="w-4 h-4 text-[#3BE5B9]" />
                <h3 className="text-sm font-bold text-white">
                  নতুন সাপ্লায়ার ফার্মেসী যোগ করুন
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowQuickSupplierModal(false)}
                className="text-emerald-300/60 hover:text-white p-1 rounded cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {quickSupError && (
              <div className="p-2.5 rounded-lg bg-rose-950/60 border border-rose-700/60 text-xs text-rose-200 font-semibold">
                {quickSupError}
              </div>
            )}

            <form onSubmit={handleSaveQuickSupplier} className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-emerald-200/80 mb-1">
                  সাপ্লায়ার ফার্মেসীর নাম *
                </label>
                <input
                  type="text"
                  required
                  autoFocus
                  value={quickSupName}
                  onChange={(e) => setQuickSupName(e.target.value)}
                  placeholder="যেমন: বেলাল ফার্মেসী ওদার হাট / মা ফার্মেসী"
                  className="w-full px-3 py-2 border border-emerald-800/60 rounded-lg bg-[#0A1915] text-white placeholder-emerald-200/35 focus:border-[#24CFA4] focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-emerald-200/80 mb-1">
                    মোবাইল নম্বর *
                  </label>
                  <input
                    type="tel"
                    value={quickSupPhone}
                    onChange={(e) => {
                      setQuickSupPhone(e.target.value);
                      if (quickSupSameAsPhone) setQuickSupWhatsapp(e.target.value);
                    }}
                    placeholder="017XXXXXXXX"
                    className="w-full px-3 py-2 border border-emerald-800/60 rounded-lg bg-[#0A1915] text-white font-mono tabular-nums placeholder-emerald-200/35 focus:border-[#24CFA4] focus:outline-none"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="font-semibold text-emerald-200/80">
                      WhatsApp নম্বর
                    </label>
                    <label className="inline-flex items-center gap-1 text-[10.5px] text-[#3BE5B9] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={quickSupSameAsPhone}
                        onChange={(e) => {
                          setQuickSupSameAsPhone(e.target.checked);
                          if (e.target.checked) setQuickSupWhatsapp(quickSupPhone);
                        }}
                        className="rounded accent-[#24CFA4]"
                      />
                      <span>মোবাইলের মতোই</span>
                    </label>
                  </div>
                  <input
                    type="tel"
                    disabled={quickSupSameAsPhone}
                    value={quickSupSameAsPhone ? quickSupPhone : quickSupWhatsapp}
                    onChange={(e) => setQuickSupWhatsapp(e.target.value)}
                    placeholder="017XXXXXXXX"
                    className="w-full px-3 py-2 border border-emerald-800/60 rounded-lg bg-[#0A1915] text-white font-mono tabular-nums placeholder-emerald-200/35 focus:border-[#24CFA4] focus:outline-none disabled:opacity-60"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-emerald-200/80 mb-1">
                  ঠিকানা (ঐচ্ছিক)
                </label>
                <input
                  type="text"
                  value={quickSupAddress}
                  onChange={(e) => setQuickSupAddress(e.target.value)}
                  placeholder="যেমন: ওদার হাট বাজার, মিঠাপুকুর"
                  className="w-full px-3 py-2 border border-emerald-800/60 rounded-lg bg-[#0A1915] text-white placeholder-emerald-200/35 focus:border-[#24CFA4] focus:outline-none"
                />
              </div>

              <div>
                <label className="block font-semibold text-emerald-200/80 mb-1">
                  মন্তব্য / নোট (ঐচ্ছিক)
                </label>
                <input
                  type="text"
                  value={quickSupNotes}
                  onChange={(e) => setQuickSupNotes(e.target.value)}
                  placeholder="যেমন: সকল কোম্পানির ঔষধ পাইকারি সরবরাহ করে"
                  className="w-full px-3 py-2 border border-emerald-800/60 rounded-lg bg-[#0A1915] text-white placeholder-emerald-200/35 focus:border-[#24CFA4] focus:outline-none"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-emerald-800/50">
                <button
                  type="button"
                  onClick={() => setShowQuickSupplierModal(false)}
                  className="px-3.5 py-2 text-xs font-semibold text-emerald-100 bg-[#0E241E] hover:bg-[#15322A] border border-emerald-800/60 rounded-lg cursor-pointer"
                >
                  বাতিল
                </button>
                <button
                  type="submit"
                  disabled={savingQuickSup}
                  className="px-4 py-2 text-xs font-extrabold text-[#042A21] bg-[#24CFA4] hover:bg-[#1EC097] disabled:opacity-50 rounded-lg cursor-pointer shadow-xs"
                >
                  {savingQuickSup ? 'সংরক্ষণ হচ্ছে...' : 'সংরক্ষণ ও নির্বাচন করুন'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
