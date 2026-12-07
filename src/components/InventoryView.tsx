import React, { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  ArrowLeftRight,
  Building2,
  Check,
  ChevronDown,
  ClipboardCheck,
  Download,
  Edit3,
  FileSpreadsheet,
  FlaskConical,
  History,
  Minus,
  Package,
  PackagePlus,
  Pill,
  Plus,
  Search,
  ShoppingCart,
  Trash2,
  X,
} from 'lucide-react';
import {
  BD_GENERICS_DIRECTORY,
  BD_PHARMA_COMPANIES,
  calculateProportionalMedicinePrice,
  DOSAGE_FORM_OPTIONS,
  expandCatalogWithVariantsForSearch,
  formatBrandVariantLabel,
  getBrandFormAndStrengthVariants,
  getShortDosageForm,
  getUnitLabelForForm,
  isCoreDatabaseMedicineId,
  mergeMedexItemWithCatalogMatch,
  normalizePharmaSearchText,
  searchCatalogVariantsForInvoice,
  formatCleanMoney,
} from '../data/bdMedicines';
import {
  InventoryItem,
  MedicineCatalogItem,
  PurchaseOrderRecord,
  ShopBranch,
  StockTransferRecord,
  Transaction,
} from '../types';
import { generateSafeId, generateSafeInvoiceSuffix } from '../utils/safeId';
import { computeSupplierPriceHistory } from '../utils/pharmacyIntelligence';

interface InventoryViewProps {
  inventory: InventoryItem[];
  catalog: MedicineCatalogItem[];
  canViewCostsAndProfit?: boolean;
  transactions?: Transaction[];
  branches?: ShopBranch[];
  stockTransfers?: StockTransferRecord[];
  purchaseOrders?: PurchaseOrderRecord[];
  onSaveInventoryItem: (
    item: Omit<InventoryItem, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>,
    existingId?: string
  ) => Promise<void>;
  onDeleteInventoryItem: (id: string) => Promise<void>;
  onQuickRestock: (item: InventoryItem, addQty: number) => Promise<void>;
  onAddToPosCart?: (med: MedicineCatalogItem, qty: number) => void;
  onAddToPurchaseCart?: (med: MedicineCatalogItem, qty?: number) => void;
  onSearchMedexLive?: (
    query: string,
    opts?: { limit?: number; refresh?: boolean; signal?: AbortSignal; silent?: boolean }
  ) => Promise<MedicineCatalogItem[]>;
  onRecordStockAdjustment?: (params: {
    item: InventoryItem;
    countedQty: number;
    reason: 'physical_count' | 'damaged' | 'expired' | 'lost' | 'other';
    note?: string;
  }) => Promise<void> | void;
  onTransferStock?: (params: {
    item: InventoryItem;
    fromBranch: string;
    toBranch: string;
    qty: number;
    note?: string;
  }) => Promise<void> | void;
  onCreatePurchaseOrder?: (
    po: Omit<PurchaseOrderRecord, 'id' | 'createdAtMs' | 'updatedAtMs'>
  ) => Promise<void> | void;
  onReceivePurchaseOrder?: (poId: string) => Promise<void> | void;
}

export const InventoryView: React.FC<InventoryViewProps> = ({
  inventory,
  catalog,
  canViewCostsAndProfit = true,
  transactions = [],
  branches = [],
  stockTransfers = [],
  purchaseOrders = [],
  onSaveInventoryItem,
  onDeleteInventoryItem,
  onQuickRestock,
  onAddToPosCart,
  onAddToPurchaseCart,
  onSearchMedexLive,
  onRecordStockAdjustment,
  onTransferStock,
  onCreatePurchaseOrder,
  onReceivePurchaseOrder,
}) => {
  const [invMode, setInvMode] = useState<
    'stock_list' | 'stock_count' | 'branch_transfer' | 'supplier_prices' | 'po_grn'
  >('stock_list');
  const [searchQuery, setSearchQuery] = useState('');
  const deferredSearchQuery = useDeferredValue(searchQuery);
  const [filterMode, setFilterMode] = useState<'all' | 'low_stock' | 'expiring'>('all');
  const [dosageFormFilter, setDosageFormFilter] = useState<string>('ALL');
  const [visibleInvCount, setVisibleInvCount] = useState<number>(60);
  const [showModal, setShowModal] = useState(false);
  const [editingItem, setEditingItem] = useState<InventoryItem | null>(null);
  const [saving, setSaving] = useState(false);
  const [medexLiveSearchItems, setMedexLiveSearchItems] = useState<MedicineCatalogItem[]>([]);
  const [medexLiveSearching, setMedexLiveSearching] = useState(false);

  // Quick Stock & Price Increase / Decrease Modal states & exact row scroll-position anchor
  const [quickAdjustItem, setQuickAdjustItem] = useState<InventoryItem | null>(null);
  const [quickAdjustField, setQuickAdjustField] = useState<'stockQty' | 'purchasePrice' | 'unitPrice'>('stockQty');
  const [quickAdjustMode, setQuickAdjustMode] = useState<'add' | 'sub' | 'set'>('add');
  const [quickAdjustAmountStr, setQuickAdjustAmountStr] = useState<string>('100');
  const [quickAdjustSaving, setQuickAdjustSaving] = useState(false);
  const [lastAdjustedInvId, setLastAdjustedInvId] = useState<string | null>(null);
  const [recentlyAdjustedIds, setRecentlyAdjustedIds] = useState<Record<string, boolean>>({});
  // Quick Packaging Sizes Modal states (প্যাক সাইজ, পাতা সাইজ, বক্স সাইজ, কার্টুন সাইজ)
  const [packagingEditItem, setPackagingEditItem] = useState<InventoryItem | null>(null);
  const [pkgPackSizeStr, setPkgPackSizeStr] = useState<string>('10 × 10 (100 pcs)');
  const [pkgStripSizeStr, setPkgStripSizeStr] = useState<string>('10');
  const [pkgBoxSizeStr, setPkgBoxSizeStr] = useState<string>('100');
  const [pkgCartonSizeStr, setPkgCartonSizeStr] = useState<string>('1000');
  const [pkgSaving, setPkgSaving] = useState(false);
  const tableScrollContainerRef = useRef<HTMLDivElement | null>(null);
  const pendingScrollAnchorRef = useRef<{
    itemId: string;
    rowTop: number;
    windowY: number;
    windowX: number;
    tableLeft: number;
  } | null>(null);

  const captureRowScrollAnchor = (itemId: string) => {
    const escaped = typeof CSS !== 'undefined' && typeof CSS.escape === 'function' ? CSS.escape(itemId) : itemId;
    const rowEl = document.querySelector(`tr[data-inv-row-id="${escaped}"]`);
    const isVisible = rowEl ? rowEl.getClientRects().length > 0 : false;
    const rowTop = rowEl && isVisible ? rowEl.getBoundingClientRect().top : -1;
    pendingScrollAnchorRef.current = {
      itemId,
      rowTop,
      windowY: window.scrollY,
      windowX: window.scrollX,
      tableLeft: tableScrollContainerRef.current?.scrollLeft ?? 0,
    };
  };

  const restoreRowScrollAnchor = (overrideItemId?: string, highlight = true) => {
    const anchor = pendingScrollAnchorRef.current;
    if (!anchor) return;
    const targetId = overrideItemId || anchor.itemId;
    const applyRestore = () => {
      if (tableScrollContainerRef.current) {
        tableScrollContainerRef.current.scrollLeft = anchor.tableLeft;
      }
      const escaped = typeof CSS !== 'undefined' && typeof CSS.escape === 'function' ? CSS.escape(targetId) : targetId;
      const rowEl = document.querySelector(`tr[data-inv-row-id="${escaped}"]`);
      const isVisible = rowEl ? rowEl.getClientRects().length > 0 : false;
      if (rowEl && isVisible && anchor.rowTop >= 0) {
        const currentTop = rowEl.getBoundingClientRect().top;
        const deltaY = currentTop - anchor.rowTop;
        if (Math.abs(deltaY) > 1 || Math.abs(window.scrollX - anchor.windowX) > 1) {
          window.scrollTo({
            left: anchor.windowX,
            top: Math.max(0, window.scrollY + deltaY),
            behavior: 'instant' as ScrollBehavior,
          });
        }
      } else {
        window.scrollTo({
          left: anchor.windowX,
          top: anchor.windowY,
          behavior: 'instant' as ScrollBehavior,
        });
      }
    };
    requestAnimationFrame(() => {
      applyRestore();
      setTimeout(applyRestore, 80);
    });
    if (highlight) {
      setLastAdjustedInvId(targetId);
      setTimeout(() => {
        setLastAdjustedInvId((curr) => (curr === targetId ? null : curr));
      }, 1800);
    }
  };

  const closeEditModalSafely = () => {
    const targetId = editingItem?.id;
    setShowModal(false);
    if (targetId) {
      restoreRowScrollAnchor(targetId, false);
    }
  };

  const closeQuickAdjustSafely = () => {
    if (quickAdjustSaving) return;
    const targetId = quickAdjustItem?.id;
    setQuickAdjustItem(null);
    if (targetId) {
      restoreRowScrollAnchor(targetId, false);
    }
  };

  const closePackagingModalSafely = () => {
    if (pkgSaving) return;
    const targetId = packagingEditItem?.id;
    setPackagingEditItem(null);
    if (targetId) {
      restoreRowScrollAnchor(targetId, false);
    }
  };

  const switchQuickAdjustField = (
    item: InventoryItem,
    field: 'stockQty' | 'purchasePrice' | 'unitPrice'
  ) => {
    setQuickAdjustField(field);
    setQuickAdjustMode('add');
    setQuickAdjustAmountStr(field === 'stockQty' ? '10' : '1');
    if (!quickAdjustItem || quickAdjustItem.id !== item.id) {
      setQuickAdjustItem(item);
    }
  };

  const openQuickFieldAdjust = (
    item: InventoryItem,
    field: 'stockQty' | 'purchasePrice' | 'unitPrice' = 'stockQty'
  ) => {
    captureRowScrollAnchor(item.id);
    setQuickAdjustItem(item);
    setQuickAdjustField(field);
    setQuickAdjustMode('add');
    setQuickAdjustAmountStr(field === 'stockQty' ? '100' : '1');
  };

  const parsePackDimensions = (rawPackSize: string, fallbackStrip = 10) => {
    const clean = (rawPackSize || '').trim();
    const multMatch = clean.match(/(\d+)\s*[×x*]\s*(\d+)/i);
    if (multMatch) {
      const a = Math.max(1, parseInt(multMatch[1], 10) || 1);
      const b = Math.max(1, parseInt(multMatch[2], 10) || 1);
      const total = a * b;
      // Conventionally strips x pcs/strip (e.g. 10 x 10 = 100 pcs, or 3 x 10 = 30 pcs, or 10 x 4 = 40 pcs)
      const stripVal = b >= 1 ? b : fallbackStrip;
      return { strip: stripVal, box: total };
    }
    const pcsMatch = clean.match(/(\d+)\s*(?:pcs|pc|tabs?|caps?|'s|পিস)/i);
    if (pcsMatch) {
      const total = Math.max(1, parseInt(pcsMatch[1], 10) || fallbackStrip);
      return { strip: Math.min(total, fallbackStrip), box: total };
    }
    return { strip: fallbackStrip, box: fallbackStrip * 10 };
  };

  const openPackagingModal = (item: InventoryItem) => {
    captureRowScrollAnchor(item.id);
    const matchedMed = catalog.find((c) => c.id === item.medicineId);
    const isLiquidOrSingle =
      item.dosageForm.toLowerCase().includes('syrup') ||
      item.dosageForm.toLowerCase().includes('susp') ||
      item.dosageForm.toLowerCase().includes('drop') ||
      item.dosageForm.toLowerCase().includes('gel') ||
      item.dosageForm.toLowerCase().includes('inhaler') ||
      item.dosageForm.toLowerCase().includes('injection');
    const parsed = parsePackDimensions(item.packSize, isLiquidOrSingle ? 1 : matchedMed?.unitsPerStrip || 10);
    const resolvedStrip =
      typeof item.unitsPerStrip === 'number' && item.unitsPerStrip > 0
        ? item.unitsPerStrip
        : typeof matchedMed?.unitsPerStrip === 'number' && matchedMed.unitsPerStrip > 0
        ? matchedMed.unitsPerStrip
        : parsed.strip;
    const resolvedBox =
      typeof item.unitsPerBox === 'number' && item.unitsPerBox > 0
        ? item.unitsPerBox
        : typeof matchedMed?.unitsPerBox === 'number' && matchedMed.unitsPerBox > 0
        ? matchedMed.unitsPerBox
        : isLiquidOrSingle
        ? 12
        : parsed.box;
    const resolvedCarton =
      typeof item.unitsPerCarton === 'number' && item.unitsPerCarton > 0
        ? item.unitsPerCarton
        : typeof matchedMed?.unitsPerCarton === 'number' && matchedMed.unitsPerCarton > 0
        ? matchedMed.unitsPerCarton
        : resolvedBox * 10;

    setPackagingEditItem(item);
    setPkgPackSizeStr(item.packSize || (isLiquidOrSingle ? '100 ml' : `${Math.max(1, Math.round(resolvedBox / Math.max(1, resolvedStrip)))} × ${resolvedStrip} (${resolvedBox} pcs)`));
    setPkgStripSizeStr(String(resolvedStrip));
    setPkgBoxSizeStr(String(resolvedBox));
    setPkgCartonSizeStr(String(resolvedCarton));
  };

  // Stock Count / Write-off states
  const [countItemId, setCountItemId] = useState<string>(inventory[0]?.id || '');
  const [countedQtyStr, setCountedQtyStr] = useState<string>('0');
  const [adjustReason, setAdjustReason] = useState<'physical_count' | 'damaged' | 'expired' | 'lost' | 'other'>('physical_count');
  const [adjustNote, setAdjustNote] = useState<string>('');
  const [adjustSaving, setAdjustSaving] = useState(false);
  const [adjustFeedback, setAdjustFeedback] = useState<string | null>(null);

  // Branch Stock Transfer states
  const [transferItemId, setTransferItemId] = useState<string>(inventory[0]?.id || '');
  const [transferFromBranch, setTransferFromBranch] = useState<string>(branches[0]?.name || 'প্রধান শাখা');
  const [transferToBranch, setTransferToBranch] = useState<string>(branches[1]?.name || 'শাখা ২');
  const [transferQtyStr, setTransferQtyStr] = useState<string>('10');
  const [transferNote, setTransferNote] = useState<string>('');
  const [transferSaving, setTransferSaving] = useState(false);
  const [transferFeedback, setTransferFeedback] = useState<string | null>(null);

  // PO & GRN states
  const [poSupplierName, setPoSupplierName] = useState('');
  const [poSupplierPhone, setPoSupplierPhone] = useState('');
  const [poSelectedInvId, setPoSelectedInvId] = useState<string>(inventory[0]?.id || '');
  const [poOrderQtyStr, setPoOrderQtyStr] = useState<string>('50');
  const [poNotes, setPoNotes] = useState('');
  const [poSaving, setPoSaving] = useState(false);
  const [poFeedback, setPoFeedback] = useState<string | null>(null);

  // Modal Search & Dropdown states for Medicine Name, Company Name, Generic Name
  const [modalCatalogSearch, setModalCatalogSearch] = useState('');
  const deferredModalCatalogSearch = useDeferredValue(modalCatalogSearch);
  const [modalCompanyFilter, setModalCompanyFilter] = useState<string>('ALL');
  const [showBrandListDropdown, setShowBrandListDropdown] = useState(false);
  const [showCompanyListDropdown, setShowCompanyListDropdown] = useState(false);
  const [showGenericListDropdown, setShowGenericListDropdown] = useState(false);

  // Form states
  const [selectedMedId, setSelectedMedId] = useState<string>(catalog[0]?.id || 'custom');
  const [brandName, setBrandName] = useState('');
  const [genericName, setGenericName] = useState('');
  const [companyName, setCompanyName] = useState<string>(BD_PHARMA_COMPANIES[0]);
  const [strength, setStrength] = useState('20 mg');
  const [dosageForm, setDosageForm] = useState('Capsule');
  const [packSize, setPackSize] = useState('10 × 10 (100 pcs)');
  const [purchasePrice, setPurchasePrice] = useState('5.28');
  const [unitPrice, setUnitPrice] = useState('6.00');
  const [wholesalePrice, setWholesalePrice] = useState('5.60');
  const [stripPrice, setStripPrice] = useState('60.00');
  const [stockQty, setStockQty] = useState('100');
  const [minStockLevel, setMinStockLevel] = useState('50');
  const [batchNo, setBatchNo] = useState('B-2610');
  const [expiryDate, setExpiryDate] = useState('2028-06-30');
  const [shelfLocation, setShelfLocation] = useState('Rack A-1');
  const [barcode, setBarcode] = useState('');

  const isExpiringSoon = (expDate: string) => {
    const exp = new Date(expDate).getTime();
    if (Number.isNaN(exp)) return false;
    const daysLeft = (exp - Date.now()) / (1000 * 60 * 60 * 24);
    return daysLeft <= 90;
  };

  const metrics = useMemo(() => {
    let totalStockUnits = 0;
    let totalPurchaseValuation = 0;
    let totalMrpValuation = 0;
    let lowStockCount = 0;
    let expiringCount = 0;

    for (const item of inventory) {
      totalStockUnits += item.stockQty;
      totalPurchaseValuation += item.stockQty * item.purchasePrice;
      totalMrpValuation += item.stockQty * item.unitPrice;
      if (item.stockQty <= item.minStockLevel) lowStockCount++;
      if (isExpiringSoon(item.expiryDate)) expiringCount++;
    }

    return {
      totalItems: inventory.length,
      totalStockUnits,
      totalPurchaseValuation,
      totalMrpValuation,
      lowStockCount,
      expiringCount,
    };
  }, [inventory]);

  const lowStockAlertItems = useMemo(() => {
    return inventory.filter((item) => item.stockQty <= item.minStockLevel);
  }, [inventory]);

  const handleExportStockCsv = () => {
    const headers = [
      'ঔষধের নাম (Brand Name)',
      'জেনেরিক নাম (Generic)',
      'প্রস্তুতকারক (Company)',
      'ধরণ (Dosage Form)',
      'মাত্রা (Strength)',
      'প্যাক সাইজ (Pack Size)',
      'ব্যাচ নং (Batch No)',
      'মেয়াদ উত্তীর্ণ (Expiry Date)',
      'র‍্যাক / তাক (Shelf Location)',
      'বর্তমান স্টক (Stock Qty)',
      'সর্বনিম্ন স্টক মাত্রা (Min Stock Level)',
      'একক ক্রয়মূল্য (Purchase Price)',
      'একক বিক্রয়মূল্য (Unit MRP)',
      'মোট ক্রয়মূল্য (Total Purchase Val)',
      'মোট বিক্রয়মূল্য (Total MRP Val)',
      'স্ট্যাটাস (Status)',
    ];

    const csvCell = (val: string | undefined | null) =>
      `"${String(val || '').replace(/"/g, '""')}"`;

    const rows = inventory.map((item) => {
      const stock = Number(item.stockQty || 0);
      const minLvl = Number(item.minStockLevel || 0);
      const purPrice = Number(item.purchasePrice || 0);
      const salePrice = Number(item.unitPrice || 0);
      const isLow = stock < minLvl;
      const isExp = isExpiringSoon(item.expiryDate);
      const status = isExp ? 'মেয়াদ উত্তীর্ণের পথে' : isLow ? 'স্টক স্বল্প' : 'স্বাভাবিক';
      const totPur = stock * purPrice;
      const totMrp = stock * salePrice;

      return [
        csvCell(item.brandName),
        csvCell(item.genericName),
        csvCell(item.companyName),
        csvCell(item.dosageForm),
        csvCell(item.strength),
        csvCell(item.packSize),
        csvCell(item.batchNo),
        csvCell(item.expiryDate),
        csvCell(item.shelfLocation),
        stock,
        minLvl,
        purPrice.toFixed(2),
        salePrice.toFixed(2),
        totPur.toFixed(2),
        totMrp.toFixed(2),
        csvCell(status),
      ].join(',');
    });

    const csvContent = '\uFEFF' + [headers.join(','), ...rows].join('\r\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `inventory_stock_report_${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  // Live MedEx search on main Inventory search bar & modal catalog search bar
  const activeMedexInvQuery = (showModal ? modalCatalogSearch : filterMode === 'all' ? searchQuery : '').trim();
  useEffect(() => {
    if (!onSearchMedexLive || activeMedexInvQuery.length < 2) {
      setMedexLiveSearchItems([]);
      setMedexLiveSearching(false);
      return;
    }
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setMedexLiveSearching(true);
      try {
        const items = await onSearchMedexLive(activeMedexInvQuery, {
          limit: 20,
          signal: controller.signal,
        });
        if (!controller.signal.aborted) {
          setMedexLiveSearchItems(items);
        }
      } catch (err) {
        console.warn('MedEx live search warning:', err);
      } finally {
        if (!controller.signal.aborted) {
          setMedexLiveSearching(false);
        }
      }
    }, 400);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [activeMedexInvQuery]);

  const expandedModalCatalog = useMemo(() => {
    return expandCatalogWithVariantsForSearch(catalog);
  }, [catalog]);

  useEffect(() => {
    setVisibleInvCount(60);
    setRecentlyAdjustedIds({});
  }, [deferredSearchQuery, filterMode, dosageFormFilter]);

  const filteredItems = useMemo(() => {
    const q = deferredSearchQuery.trim().toLowerCase();
    const normQ = normalizePharmaSearchText(q);
    const invMatches = inventory.filter((item) => {
      if (filterMode === 'low_stock' && item.stockQty > item.minStockLevel && !recentlyAdjustedIds[item.id]) return false;
      if (filterMode === 'expiring' && !isExpiringSoon(item.expiryDate) && !recentlyAdjustedIds[item.id]) return false;
      if (
        dosageFormFilter !== 'ALL' &&
        getShortDosageForm(item.dosageForm) !== dosageFormFilter
      ) {
        return false;
      }
      if (!q) return true;
      const shortForm = getShortDosageForm(item.dosageForm).toLowerCase();
      return (
        item.brandName.toLowerCase().includes(q) ||
        item.genericName.toLowerCase().includes(q) ||
        item.companyName.toLowerCase().includes(q) ||
        item.strength.toLowerCase().includes(q) ||
        item.dosageForm.toLowerCase().includes(q) ||
        shortForm.includes(q) ||
        item.batchNo.toLowerCase().includes(q) ||
        item.shelfLocation.toLowerCase().includes(q) ||
        (normQ.length > 0 &&
          (normalizePharmaSearchText(item.brandName).includes(normQ) ||
            normalizePharmaSearchText(item.genericName).includes(normQ) ||
            normalizePharmaSearchText(item.companyName).includes(normQ) ||
            normalizePharmaSearchText(item.dosageForm).includes(normQ) ||
            normalizePharmaSearchText(item.strength).includes(normQ)))
      );
    });

    if (!q || filterMode !== 'all') {
      return invMatches;
    }

    // Also include top-ranked matching medicines from the 21,500+ National Catalog that are not yet in inventory
    const existingMedIds = new Set(invMatches.map((i) => i.medicineId));
    const existingBrandStrengthKeys = new Set(
      invMatches.map(
        (i) =>
          `${i.brandName.toLowerCase()}__${i.strength.toLowerCase()}__${getShortDosageForm(i.dosageForm)}`
      )
    );

    const expandedCatalog = expandedModalCatalog;
    const localCatalogMatches = searchCatalogVariantsForInvoice(expandedCatalog, deferredSearchQuery, 45);
    const catalogMatches: MedicineCatalogItem[] = [];
    const seenCatalogKeys = new Set<string>();
    if (!showModal && medexLiveSearchItems.length > 0) {
      for (const mx of medexLiveSearchItems) {
        const key = `${mx.brandName.trim().toLowerCase()}__${(mx.strength || '').trim().toLowerCase()}__${getShortDosageForm(mx.dosageForm).toLowerCase()}`;
        if (!seenCatalogKeys.has(key)) {
          seenCatalogKeys.add(key);
          const dbMatch =
            localCatalogMatches.find(
              (l) =>
                (mx.medexBrandId && l.medexBrandId === mx.medexBrandId) ||
                `${l.brandName.trim().toLowerCase()}__${(l.strength || '').trim().toLowerCase()}__${getShortDosageForm(l.dosageForm).toLowerCase()}` === key
            ) ||
            expandedCatalog.find(
              (l) =>
                (mx.medexBrandId && l.medexBrandId === mx.medexBrandId) ||
                `${l.brandName.trim().toLowerCase()}__${(l.strength || '').trim().toLowerCase()}__${getShortDosageForm(l.dosageForm).toLowerCase()}` === key
            );
          catalogMatches.push(mergeMedexItemWithCatalogMatch(mx, dbMatch));
        }
      }
    }
    for (const loc of localCatalogMatches) {
      const key = `${loc.brandName.trim().toLowerCase()}__${(loc.strength || '').trim().toLowerCase()}__${getShortDosageForm(loc.dosageForm).toLowerCase()}`;
      if (!seenCatalogKeys.has(key)) {
        seenCatalogKeys.add(key);
        catalogMatches.push(loc);
      }
    }
    const virtualCatalogItems: InventoryItem[] = [];

    for (const med of catalogMatches) {
      if (
        dosageFormFilter !== 'ALL' &&
        getShortDosageForm(med.dosageForm) !== dosageFormFilter
      ) {
        continue;
      }
      const bsKey = `${med.brandName.toLowerCase()}__${med.strength.toLowerCase()}__${getShortDosageForm(med.dosageForm)}`;
      if (existingMedIds.has(med.id) || existingBrandStrengthKeys.has(bsKey)) {
        continue;
      }
      existingMedIds.add(med.id);
      existingBrandStrengthKeys.add(bsKey);

      const purPrice =
        typeof med.purchasePrice === 'number' && med.purchasePrice > 0
          ? med.purchasePrice
          : Number((med.unitPrice * 0.88).toFixed(2));

      virtualCatalogItems.push({
        id: `inv-${med.id}`,
        ownerId: 'shared_iqbal_pharmacy',
        medicineId: med.id,
        brandName: med.brandName,
        genericName: med.genericName,
        companyName: med.companyName,
        strength: med.strength,
        dosageForm: med.dosageForm,
        packSize: med.packSize,
        purchasePrice: purPrice,
        unitPrice: med.unitPrice,
        stripPrice: med.stripPrice,
        stockQty: 0,
        minStockLevel: 20,
        batchNo: 'NEW-CAT',
        expiryDate: '2028-12-31',
        shelfLocation: 'Rack A-1',
      });
    }

    return [...invMatches, ...virtualCatalogItems];
  }, [inventory, expandedModalCatalog, deferredSearchQuery, filterMode, dosageFormFilter, medexLiveSearchItems, showModal, recentlyAdjustedIds]);

  // All catalog variants (Tab, Cap, Syp, Susp, Supp, Inhaler, Sachet, Inj, Drops, Gel & mg/ml strengths) for the currently selected Brand/Generic
  const brandFormAndStrengthVariants = useMemo(() => {
    return getBrandFormAndStrengthVariants(catalog, brandName, genericName);
  }, [catalog, brandName, genericName]);

  // Suggested mg/ml strengths for the currently selected dosageForm
  const currentFormMeta = useMemo(() => {
    const short = getShortDosageForm(dosageForm);
    return (
      DOSAGE_FORM_OPTIONS.find((o) => o.shortCode === short) ||
      DOSAGE_FORM_OPTIONS[0]
    );
  }, [dosageForm]);

  const handleDosageFormChange = (newForm: string) => {
    setDosageForm(newForm);
    const short = getShortDosageForm(newForm);
    const formMeta =
      DOSAGE_FORM_OPTIONS.find((o) => o.shortCode === short) ||
      DOSAGE_FORM_OPTIONS[0];

    // Check if this brand/generic has a catalog variant in this dosage form
    const brandVariantInForm = brandFormAndStrengthVariants.find(
      (v) => getShortDosageForm(v.dosageForm) === short
    );
    const nextStrength = brandVariantInForm
      ? brandVariantInForm.strength
      : formMeta.defaultStrengths[2] || formMeta.defaultStrengths[0];

    setStrength(nextStrength);

    const calc = calculateProportionalMedicinePrice({
      catalog,
      brandName,
      genericName,
      targetForm: newForm,
      targetStrength: nextStrength,
      currentUnitPrice: parseFloat(unitPrice) || 6.0,
    });

    if (calc.matchedItem) {
      setSelectedMedId(calc.matchedItem.id);
    }
    setUnitPrice(calc.unitPrice.toFixed(2));
    setStripPrice(calc.stripPrice.toFixed(2));
    setPurchasePrice(calc.purchasePrice.toFixed(2));
    setPackSize(calc.packSize);
  };

  const handleStrengthChangeWithProportionalPrice = (newStrength: string) => {
    setStrength(newStrength);
    if (!newStrength.trim()) return;

    const calc = calculateProportionalMedicinePrice({
      catalog,
      brandName,
      genericName,
      targetForm: dosageForm,
      targetStrength: newStrength,
      currentUnitPrice: parseFloat(unitPrice) || 6.0,
    });

    if (calc.matchedItem) {
      setSelectedMedId(calc.matchedItem.id);
    }
    setUnitPrice(calc.unitPrice.toFixed(2));
    setStripPrice(calc.stripPrice.toFixed(2));
    setPurchasePrice(calc.purchasePrice.toFixed(2));
    setPackSize(calc.packSize);
  };

  const filteredModalCatalog = useMemo(() => {
    const q = deferredModalCatalogSearch.trim();
    const pool =
      modalCompanyFilter === 'ALL'
        ? expandedModalCatalog
        : expandedModalCatalog.filter((m) => m.companyName === modalCompanyFilter);
    const localMatches = searchCatalogVariantsForInvoice(pool, q, 150);
    if (!q || medexLiveSearchItems.length === 0) return localMatches;

    const merged: MedicineCatalogItem[] = [];
    const seen = new Set<string>();
    for (const mx of medexLiveSearchItems) {
      const key = `${mx.brandName.trim().toLowerCase()}__${(mx.strength || '').trim().toLowerCase()}__${getShortDosageForm(mx.dosageForm).toLowerCase()}`;
      const dbMatch =
        localMatches.find(
          (l) =>
            (mx.medexBrandId && l.medexBrandId === mx.medexBrandId) ||
            `${l.brandName.trim().toLowerCase()}__${(l.strength || '').trim().toLowerCase()}__${getShortDosageForm(l.dosageForm).toLowerCase()}` === key
        ) ||
        expandedModalCatalog.find(
          (l) =>
            (mx.medexBrandId && l.medexBrandId === mx.medexBrandId) ||
            `${l.brandName.trim().toLowerCase()}__${(l.strength || '').trim().toLowerCase()}__${getShortDosageForm(l.dosageForm).toLowerCase()}` === key
        );
      const mergedItem = mergeMedexItemWithCatalogMatch(mx, dbMatch);
      if (
        modalCompanyFilter !== 'ALL' &&
        mergedItem.companyName.trim().toLowerCase() !== modalCompanyFilter.trim().toLowerCase()
      ) {
        continue;
      }
      if (!seen.has(key)) {
        seen.add(key);
        merged.push(mergedItem);
      }
    }
    for (const loc of localMatches) {
      const key = `${loc.brandName.trim().toLowerCase()}__${(loc.strength || '').trim().toLowerCase()}__${getShortDosageForm(loc.dosageForm).toLowerCase()}`;
      if (!seen.has(key)) {
        seen.add(key);
        merged.push(loc);
      }
    }
    return merged.slice(0, 150);
  }, [expandedModalCatalog, deferredModalCatalogSearch, modalCompanyFilter, medexLiveSearchItems]);

  // Filtered Medicine Brand list when typing or opening Brand Name dropdown
  const deferredBrandName = useDeferredValue(brandName);
  const matchingBrandSuggestions = useMemo(() => {
    const q = deferredBrandName.trim();
    return searchCatalogVariantsForInvoice(expandedModalCatalog, q, 80);
  }, [expandedModalCatalog, deferredBrandName]);

  // Filtered 258+ Company list when typing or opening Company Name dropdown
  const matchingCompanies = useMemo(() => {
    const q = companyName.trim().toLowerCase();
    if (!q) return BD_PHARMA_COMPANIES;
    const filtered = BD_PHARMA_COMPANIES.filter((c) => c.toLowerCase().includes(q));
    return filtered.length > 0 ? filtered : BD_PHARMA_COMPANIES;
  }, [companyName]);

  // Filtered 1,835+ Generic list when typing or opening Generic Name dropdown
  const matchingGenerics = useMemo(() => {
    const q = genericName.trim().toLowerCase();
    if (!q) return BD_GENERICS_DIRECTORY.slice(0, 80);
    return BD_GENERICS_DIRECTORY.filter(
      (g) =>
        g.genericName.toLowerCase().includes(q) ||
        g.therapeuticClass.toLowerCase().includes(q)
    ).slice(0, 80);
  }, [genericName]);

  const getMedPurchasePrice = (med: MedicineCatalogItem): number => {
    if (typeof med.purchasePrice === 'number' && med.purchasePrice > 0) {
      return med.purchasePrice;
    }
    return Number((med.unitPrice * 0.88).toFixed(2));
  };

  const isCoreInventoryItem = (item: InventoryItem): boolean => {
    if (item.id && item.id.startsWith('inv-seed-')) return true;
    if (isCoreDatabaseMedicineId(item.medicineId)) return true;
    const matchedCat = catalog.find(
      (c) =>
        c.id === item.medicineId ||
        (c.brandName.toLowerCase() === item.brandName.toLowerCase() &&
          c.strength.toLowerCase() === item.strength.toLowerCase() &&
          getShortDosageForm(c.dosageForm) === getShortDosageForm(item.dosageForm))
    );
    if (matchedCat && (matchedCat.isCoreProduct || isCoreDatabaseMedicineId(matchedCat.id))) {
      return true;
    }
    return false;
  };

  const supplierPriceHistory = useMemo(
    () => computeSupplierPriceHistory(transactions, catalog),
    [transactions, catalog]
  );

  const applyMedicineSelection = (found: MedicineCatalogItem) => {
    setSelectedMedId(found.id);
    setBrandName(found.brandName);
    setGenericName(found.genericName);
    setCompanyName(found.companyName);
    setStrength(found.strength);
    setDosageForm(found.dosageForm);
    setPackSize(found.packSize);
    setPurchasePrice(getMedPurchasePrice(found).toFixed(2));
    setUnitPrice(found.unitPrice.toFixed(2));
    const ws =
      typeof found.wholesalePrice === 'number' && found.wholesalePrice > 0
        ? found.wholesalePrice
        : Number((found.unitPrice * 0.93).toFixed(2));
    setWholesalePrice(ws.toFixed(2));
    setStripPrice(found.stripPrice.toFixed(2));
    setShowBrandListDropdown(false);
  };

  const openNewModal = () => {
    setEditingItem(null);
    setModalCatalogSearch('');
    setModalCompanyFilter('ALL');
    setShowBrandListDropdown(false);
    setShowCompanyListDropdown(false);
    setShowGenericListDropdown(false);
    const first = catalog[0];
    if (first) {
      applyMedicineSelection(first);
    }
    setStockQty('100');
    setMinStockLevel('50');
    setBatchNo(`B-26${generateSafeInvoiceSuffix()}`);
    setExpiryDate('2028-06-30');
    setShelfLocation('Rack A-1');
    setBarcode(first?.barcode || '');
    setShowModal(true);
  };

  const openEditModal = (item: InventoryItem) => {
    captureRowScrollAnchor(item.id);
    setEditingItem(item);
    setModalCatalogSearch('');
    setModalCompanyFilter('ALL');
    setShowBrandListDropdown(false);
    setShowCompanyListDropdown(false);
    setShowGenericListDropdown(false);
    setSelectedMedId(item.medicineId);
    setBrandName(item.brandName);
    setGenericName(item.genericName);
    setCompanyName(item.companyName);
    setStrength(item.strength);
    setDosageForm(item.dosageForm);
    setPackSize(item.packSize);
    setPurchasePrice(String(item.purchasePrice));
    setUnitPrice(String(item.unitPrice));
    setWholesalePrice(
      String(
        typeof item.wholesalePrice === 'number' && item.wholesalePrice > 0
          ? item.wholesalePrice
          : Number((item.unitPrice * 0.93).toFixed(2))
      )
    );
    setStripPrice(String(item.stripPrice));
    setStockQty(String(item.stockQty));
    setMinStockLevel(String(item.minStockLevel));
    setBatchNo(item.batchNo);
    setExpiryDate(item.expiryDate);
    setShelfLocation(item.shelfLocation);
    setBarcode(item.barcode || '');
    setShowModal(true);
  };

  const handleCatalogPick = (medId: string) => {
    setSelectedMedId(medId);
    const found =
      filteredModalCatalog.find((c) => c.id === medId) ||
      medexLiveSearchItems.find((c) => c.id === medId) ||
      catalog.find((c) => c.id === medId);
    if (found) {
      applyMedicineSelection(found);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const parsedWholesale = Math.max(0, parseFloat(wholesalePrice) || 0);
      if (editingItem?.id) {
        setRecentlyAdjustedIds((prev) => ({ ...prev, [editingItem.id]: true }));
      }
      await onSaveInventoryItem(
        {
          medicineId: selectedMedId || generateSafeId('med'),
          brandName: brandName.trim(),
          genericName: genericName.trim(),
          companyName: companyName.trim(),
          strength: strength.trim(),
          dosageForm: dosageForm.trim(),
          packSize: packSize.trim(),
          ...(typeof editingItem?.unitsPerStrip === 'number' && editingItem.unitsPerStrip > 0
            ? { unitsPerStrip: editingItem.unitsPerStrip }
            : {}),
          ...(typeof editingItem?.unitsPerBox === 'number' && editingItem.unitsPerBox > 0
            ? { unitsPerBox: editingItem.unitsPerBox }
            : {}),
          ...(typeof editingItem?.unitsPerCarton === 'number' && editingItem.unitsPerCarton > 0
            ? { unitsPerCarton: editingItem.unitsPerCarton }
            : {}),
          purchasePrice: Math.max(0, parseFloat(purchasePrice) || 0),
          unitPrice: Math.max(0, parseFloat(unitPrice) || 0),
          ...(parsedWholesale > 0 ? { wholesalePrice: parsedWholesale } : {}),
          stripPrice: Math.max(0, parseFloat(stripPrice) || 0),
          stockQty: Math.max(0, parseInt(stockQty, 10) || 0),
          minStockLevel: Math.max(0, parseInt(minStockLevel, 10) || 10),
          batchNo: batchNo.trim() || 'BATCH-01',
          expiryDate: expiryDate.trim() || '2028-12-31',
          shelfLocation: shelfLocation.trim() || 'Rack A-1',
          barcode: barcode.trim() || undefined,
        },
        editingItem?.id
      );
      setShowModal(false);
      if (editingItem?.id) {
        restoreRowScrollAnchor(editingItem.id, true);
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Top KPI Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="bg-[#112620] border border-emerald-800/50 rounded-2xl p-4">
          <div className="text-xs font-medium text-emerald-300/75">মোট ওষুধ আইটেম ও স্টক পিস</div>
          <div className="text-xl sm:text-2xl font-bold font-mono tabular-nums text-white mt-1">
            {metrics.totalItems}টি ব্র্যান্ড <span className="text-sm text-[#45EBBE]">({metrics.totalStockUnits.toLocaleString()} পিস)</span>
          </div>
          <div className="text-xs text-emerald-300/60 mt-1">ফার্মেসি র‍্যাক ও কাউন্টার স্টক</div>
        </div>

        {canViewCostsAndProfit && (
          <div className="bg-[#112620] border border-emerald-800/50 rounded-2xl p-4">
            <div className="text-xs font-medium text-emerald-300/75">স্টকের মোট ক্রয়মূল্য (Purchase Value)</div>
            <div className="text-xl sm:text-2xl font-bold font-mono tabular-nums text-[#45EBBE] mt-1">
              ৳{metrics.totalPurchaseValuation.toLocaleString('en-BD', { maximumFractionDigits: 0 })}
            </div>
            <div className="text-xs text-emerald-300/70 mt-1 font-mono tabular-nums">
              বিক্রয়মূল্য (MRP): ৳{metrics.totalMrpValuation.toLocaleString('en-BD', { maximumFractionDigits: 0 })}
            </div>
          </div>
        )}

        <div className="bg-[#112620] border border-emerald-800/50 rounded-2xl p-4">
          <div className="text-xs font-medium text-emerald-300/75">স্টক স্বল্পতা (Low Stock Alert)</div>
          <div className="text-xl sm:text-2xl font-bold font-mono tabular-nums text-amber-400 mt-1">
            {metrics.lowStockCount}টি ওষুধ
          </div>
          <div className="text-xs text-emerald-300/60 mt-1">দ্রুত কোম্পানি অর্ডার দেওয়া প্রয়োজন</div>
        </div>

        <div className="bg-[#112620] border border-emerald-800/50 rounded-2xl p-4">
          <div className="text-xs font-medium text-emerald-300/75">মেয়াদ সতর্কতা (৯০ দিনের মধ্যে)</div>
          <div className="text-xl sm:text-2xl font-bold font-mono tabular-nums text-rose-400 mt-1">
            {metrics.expiringCount}টি ব্যাচ
          </div>
          <div className="text-xs text-emerald-300/60 mt-1">মেয়াদোত্তীর্ণ হওয়ার আগে ডিপো রিটার্ন করুন</div>
        </div>
      </div>

      {/* Low Stock Alerts Dashboard Widget */}
      {lowStockAlertItems.length > 0 && (
        <div className="bg-amber-950/35 border border-amber-700/60 rounded-2xl p-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-amber-700/40 pb-2.5 mb-3">
            <div className="flex items-center gap-2">
              <span className="p-1.5 rounded-lg bg-amber-500/20 border border-amber-500/40 text-amber-300">
                <AlertTriangle className="w-4 h-4" />
              </span>
              <div>
                <h3 className="text-sm font-bold text-amber-200">
                  জরুরি স্টক স্বল্পতা নোটিশ (Low Stock Alerts Widget)
                </h3>
                <p className="text-xs text-amber-200/80">
                  মোট {lowStockAlertItems.length}টি ওষুধের স্টক তাদের নির্ধারিত সর্বনিম্ন লেভেলের (Min Stock Level) নিচে নেমে গেছে।
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setFilterMode('low_stock')}
              className="text-xs font-bold text-amber-200 bg-amber-900/50 hover:bg-amber-900/80 border border-amber-700/60 px-3 py-1.5 rounded-lg self-start sm:self-auto cursor-pointer transition-colors"
            >
              তালিকায় সবগুলো দেখুন ({lowStockAlertItems.length}) →
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {lowStockAlertItems.slice(0, 6).map((item) => (
              <div
                key={item.id}
                className="bg-[#112620] border border-amber-700/50 rounded-xl p-2.5 flex items-center justify-between gap-2"
              >
                <div className="min-w-0">
                  <div className="font-bold text-xs text-white truncate">
                    {item.brandName} <span className="text-[10px] text-emerald-300/75 font-normal">({item.dosageForm} {item.strength})</span>
                  </div>
                  <div className="text-[10.5px] text-emerald-300/70 truncate">
                    {item.companyName}
                  </div>
                  <div className="mt-1 flex items-center gap-2 text-[10.5px]">
                    <span className="text-rose-400 font-bold font-mono tabular-nums">
                      মজুদ: {item.stockQty} পিস
                    </span>
                    <span className="text-emerald-700">/</span>
                    <span className="text-emerald-300/75 font-mono tabular-nums">
                      টার্গেট: {item.minStockLevel} পিস
                    </span>
                  </div>
                </div>

                {onAddToPurchaseCart && (
                  <button
                    type="button"
                    onClick={() => {
                      const matchedCatalogMed = catalog.find((c) => c.id === item.medicineId) || {
                        id: item.medicineId,
                        brandName: item.brandName,
                        genericName: item.genericName,
                        companyName: item.companyName,
                        dosageForm: (item.dosageForm as MedicineCatalogItem['dosageForm']) || 'Tablet',
                        strength: item.strength,
                        packSize: item.packSize,
                        unitPrice: item.unitPrice,
                        stripPrice: item.stripPrice,
                        unitsPerStrip: item.unitsPerStrip || 10,
                        ...(typeof item.unitsPerBox === 'number' && item.unitsPerBox > 0 ? { unitsPerBox: item.unitsPerBox } : {}),
                        ...(typeof item.unitsPerCarton === 'number' && item.unitsPerCarton > 0 ? { unitsPerCarton: item.unitsPerCarton } : {}),
                        darNo: '',
                        therapeuticClass: '',
                        indication: '',
                      };
                      onAddToPurchaseCart(matchedCatalogMed, Math.max(10, item.minStockLevel * 2));
                    }}
                    className="shrink-0 px-2.5 py-1.5 text-[11px] font-bold text-sky-200 bg-sky-950/70 hover:bg-sky-900/80 border border-sky-700/60 rounded-lg cursor-pointer flex items-center gap-1 whitespace-nowrap"
                    title="ক্রয় চালানে যুক্ত করে স্টক বৃদ্ধি করুন"
                  >
                    <PackagePlus className="w-3.5 h-3.5" />
                    <span>+ ক্রয় চালান</span>
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Operational Mode Sub-Tabs */}
      <div className="flex flex-wrap items-center gap-1.5 bg-[#112620] border border-emerald-800/50 p-1.5 rounded-2xl">
        <button
          type="button"
          onClick={() => setInvMode('stock_list')}
          className={`px-3.5 py-2 text-xs font-bold rounded-xl flex items-center gap-1.5 cursor-pointer transition-colors ${
            invMode === 'stock_list'
              ? 'bg-[#24CFA4] text-[#042A21]'
              : 'text-emerald-200/80 hover:text-white hover:bg-[#153D32]'
          }`}
        >
          <Package className="w-3.5 h-3.5" />
          <span>স্টক তালিকা ({inventory.length})</span>
        </button>
        <button
          type="button"
          onClick={() => setInvMode('stock_count')}
          className={`px-3.5 py-2 text-xs font-bold rounded-xl flex items-center gap-1.5 cursor-pointer transition-colors ${
            invMode === 'stock_count'
              ? 'bg-[#24CFA4] text-[#042A21]'
              : 'text-emerald-200/80 hover:text-white hover:bg-[#153D32]'
          }`}
        >
          <ClipboardCheck className="w-3.5 h-3.5" />
          <span>ফিজিক্যাল কাউন্ট ও রাইট-অফ</span>
        </button>
        <button
          type="button"
          onClick={() => setInvMode('branch_transfer')}
          className={`px-3.5 py-2 text-xs font-bold rounded-xl flex items-center gap-1.5 cursor-pointer transition-colors ${
            invMode === 'branch_transfer'
              ? 'bg-[#24CFA4] text-[#042A21]'
              : 'text-emerald-200/80 hover:text-white hover:bg-[#153D32]'
          }`}
        >
          <ArrowLeftRight className="w-3.5 h-3.5" />
          <span>ব্রাঞ্চ ট্রান্সফার ({stockTransfers.length})</span>
        </button>
        <button
          type="button"
          onClick={() => setInvMode('supplier_prices')}
          className={`px-3.5 py-2 text-xs font-bold rounded-xl flex items-center gap-1.5 cursor-pointer transition-colors ${
            invMode === 'supplier_prices'
              ? 'bg-[#24CFA4] text-[#042A21]'
              : 'text-emerald-200/80 hover:text-white hover:bg-[#153D32]'
          }`}
        >
          <History className="w-3.5 h-3.5" />
          <span>সাপ্লায়ার দর তুলনা</span>
        </button>
        <button
          type="button"
          onClick={() => setInvMode('po_grn')}
          className={`px-3.5 py-2 text-xs font-bold rounded-xl flex items-center gap-1.5 cursor-pointer transition-colors ${
            invMode === 'po_grn'
              ? 'bg-[#24CFA4] text-[#042A21]'
              : 'text-emerald-200/80 hover:text-white hover:bg-[#153D32]'
          }`}
        >
          <FileSpreadsheet className="w-3.5 h-3.5" />
          <span>PO ও GRN ({purchaseOrders.length})</span>
        </button>
      </div>

      {/* SUB-MODE: Physical Stock Count & Damaged/Lost Write-off */}
      {invMode === 'stock_count' && (
        <div className="bg-[#112620] border border-emerald-800/50 rounded-2xl p-5 space-y-4">
          <div>
            <h2 className="text-base font-bold text-white flex items-center gap-2">
              <ClipboardCheck className="w-4 h-4 text-[#45EBBE]" />
              <span>ফিজিক্যাল স্টক কাউন্ট ও নষ্ট/মেয়াদোত্তীর্ণ স্টক রাইট-অফ</span>
            </h2>
            <p className="text-xs text-emerald-300/75 mt-0.5">
              র‍্যাক গুনে প্রকৃত মজুদ মিলিয়ে নিন অথবা নষ্ট/মেয়াদোত্তীর্ণ ওষুধ কারণসহ রাইট-অফ করে হিসাব ঠিক রাখুন
            </p>
          </div>

          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const target = inventory.find((i) => i.id === countItemId);
              if (!target || !onRecordStockAdjustment) return;
              const qtyVal = Math.max(0, parseInt(countedQtyStr, 10) || 0);
              setAdjustSaving(true);
              try {
                await onRecordStockAdjustment({
                  item: target,
                  countedQty: qtyVal,
                  reason: adjustReason,
                  note: adjustNote.trim() || undefined,
                });
                setAdjustFeedback(
                  `${target.brandName} স্টক ${target.stockQty} → ${qtyVal} পিসে আপডেট ও সমন্বয় হয়েছে ✓`
                );
                setAdjustNote('');
                setTimeout(() => setAdjustFeedback(null), 3500);
              } finally {
                setAdjustSaving(false);
              }
            }}
            className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end"
          >
            <div className="sm:col-span-4">
              <label className="block text-xs font-semibold text-emerald-200 mb-1">ওষুধ নির্বাচন করুন *</label>
              <select
                value={countItemId}
                onChange={(e) => {
                  const id = e.target.value;
                  setCountItemId(id);
                  const found = inventory.find((i) => i.id === id);
                  if (found) setCountedQtyStr(String(found.stockQty));
                }}
                className="w-full px-3 py-2 text-xs text-white bg-[#0A1915] border border-emerald-800/60 rounded-xl focus:border-[#24CFA4] focus:outline-none"
              >
                {inventory.map((i) => (
                  <option key={i.id} value={i.id}>
                    {i.brandName} {i.strength} (সিস্টেম: {i.stockQty} · {i.shelfLocation})
                  </option>
                ))}
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-emerald-200 mb-1">প্রকৃত গণনা (পিস) *</label>
              <input
                type="number"
                min={0}
                required
                value={countedQtyStr}
                onChange={(e) => setCountedQtyStr(e.target.value)}
                className="w-full px-3 py-2 text-xs font-mono tabular-nums text-white bg-[#0A1915] border border-emerald-800/60 rounded-xl focus:border-[#24CFA4] focus:outline-none"
              />
            </div>
            <div className="sm:col-span-3">
              <label className="block text-xs font-semibold text-emerald-200 mb-1">সমন্বয়ের কারণ *</label>
              <select
                value={adjustReason}
                onChange={(e) => setAdjustReason(e.target.value as 'physical_count' | 'damaged' | 'expired' | 'lost' | 'other')}
                className="w-full px-3 py-2 text-xs text-white bg-[#0A1915] border border-emerald-800/60 rounded-xl focus:border-[#24CFA4] focus:outline-none"
              >
                <option value="physical_count">তাক গণনা ঘাটতি/অতিরিক্ত</option>
                <option value="damaged">নষ্ট / ভেঙে যাওয়া (Damaged)</option>
                <option value="expired">মেয়াদোত্তীর্ণ রাইট-অফ</option>
                <option value="lost">হারিয়ে যাওয়া / অজ্ঞাত</option>
                <option value="other">অন্যান্য</option>
              </select>
            </div>
            <div className="sm:col-span-3 flex gap-2">
              <input
                type="text"
                value={adjustNote}
                onChange={(e) => setAdjustNote(e.target.value)}
                placeholder="সংক্ষিপ্ত নোট..."
                className="flex-1 min-w-0 px-3 py-2 text-xs text-white bg-[#0A1915] border border-emerald-800/60 rounded-xl focus:border-[#24CFA4] focus:outline-none"
              />
              <button
                type="submit"
                disabled={adjustSaving || !onRecordStockAdjustment}
                className="px-4 py-2 text-xs font-extrabold text-[#042A21] bg-[#24CFA4] hover:bg-[#1EC097] rounded-xl cursor-pointer disabled:opacity-50 whitespace-nowrap"
              >
                {adjustSaving ? 'সেভ হচ্ছে...' : 'সমন্বয় করুন'}
              </button>
            </div>
          </form>

          {adjustFeedback && (
            <div className="p-3 rounded-xl bg-[#153D32] border border-emerald-700/60 text-xs font-bold text-[#45EBBE]">
              {adjustFeedback}
            </div>
          )}
        </div>
      )}

      {/* SUB-MODE: Inter-Branch Stock Transfer */}
      {invMode === 'branch_transfer' && (
        <div className="bg-[#112620] border border-emerald-800/50 rounded-2xl p-5 space-y-4">
          <div>
            <h2 className="text-base font-bold text-white flex items-center gap-2">
              <ArrowLeftRight className="w-4 h-4 text-[#45EBBE]" />
              <span>ব্রাঞ্চ / শাখা স্টক ট্রান্সফার</span>
            </h2>
            <p className="text-xs text-emerald-300/75 mt-0.5">
              প্রধান ফার্মেসী ও ডেন্টাল চেম্বার/শাখার মধ্যে স্টক স্থানান্তর ও রেকর্ড সংরক্ষণ করুন
            </p>
          </div>

          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const target = inventory.find((i) => i.id === transferItemId);
              const qtyVal = Math.max(1, parseInt(transferQtyStr, 10) || 1);
              if (!target || !onTransferStock) return;
              setTransferSaving(true);
              try {
                await onTransferStock({
                  item: target,
                  fromBranch: transferFromBranch,
                  toBranch: transferToBranch,
                  qty: qtyVal,
                  note: transferNote.trim() || undefined,
                });
                setTransferFeedback(
                  `${target.brandName} (${qtyVal} পিস) ${transferFromBranch} → ${transferToBranch} ট্রান্সফার রেকর্ড হয়েছে ✓`
                );
                setTransferNote('');
                setTimeout(() => setTransferFeedback(null), 3500);
              } finally {
                setTransferSaving(false);
              }
            }}
            className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end"
          >
            <div className="sm:col-span-4">
              <label className="block text-xs font-semibold text-emerald-200 mb-1">ওষুধ *</label>
              <select
                value={transferItemId}
                onChange={(e) => setTransferItemId(e.target.value)}
                className="w-full px-3 py-2 text-xs text-white bg-[#0A1915] border border-emerald-800/60 rounded-xl focus:border-[#24CFA4] focus:outline-none"
              >
                {inventory.map((i) => (
                  <option key={i.id} value={i.id}>
                    {i.brandName} {i.strength} (মজুদ: {i.stockQty})
                  </option>
                ))}
              </select>
            </div>
            <div className="sm:col-span-3">
              <label className="block text-xs font-semibold text-emerald-200 mb-1">কোন শাখা থেকে</label>
              <input
                type="text"
                list="branch-names-list"
                value={transferFromBranch}
                onChange={(e) => setTransferFromBranch(e.target.value)}
                className="w-full px-3 py-2 text-xs text-white bg-[#0A1915] border border-emerald-800/60 rounded-xl focus:border-[#24CFA4] focus:outline-none"
              />
            </div>
            <div className="sm:col-span-3">
              <label className="block text-xs font-semibold text-emerald-200 mb-1">কোন শাখায় যাবে</label>
              <input
                type="text"
                list="branch-names-list"
                value={transferToBranch}
                onChange={(e) => setTransferToBranch(e.target.value)}
                className="w-full px-3 py-2 text-xs text-white bg-[#0A1915] border border-emerald-800/60 rounded-xl focus:border-[#24CFA4] focus:outline-none"
              />
            </div>
            <div className="sm:col-span-2 flex gap-2">
              <input
                type="number"
                min={1}
                value={transferQtyStr}
                onChange={(e) => setTransferQtyStr(e.target.value)}
                className="w-20 px-2.5 py-2 text-xs font-mono text-white bg-[#0A1915] border border-emerald-800/60 rounded-xl focus:border-[#24CFA4] focus:outline-none"
              />
              <button
                type="submit"
                disabled={transferSaving || !onTransferStock}
                className="flex-1 px-3 py-2 text-xs font-extrabold text-[#042A21] bg-[#24CFA4] hover:bg-[#1EC097] rounded-xl cursor-pointer disabled:opacity-50 whitespace-nowrap"
              >
                {transferSaving ? '...' : 'ট্রান্সফার'}
              </button>
            </div>
            <datalist id="branch-names-list">
              {branches.map((b) => (
                <option key={b.id} value={b.name} />
              ))}
            </datalist>
          </form>

          {transferFeedback && (
            <div className="p-3 rounded-xl bg-[#153D32] border border-emerald-700/60 text-xs font-bold text-[#45EBBE]">
              {transferFeedback}
            </div>
          )}

          {stockTransfers.length > 0 && (
            <div className="overflow-x-auto border border-emerald-800/50 rounded-xl">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="bg-[#0A1915] text-emerald-300/80">
                  <tr>
                    <th className="py-2 px-3">তারিখ</th>
                    <th className="py-2 px-3">ওষুধ</th>
                    <th className="py-2 px-3">হতে → গন্তব্য</th>
                    <th className="py-2 px-3 text-right">পরিমাণ</th>
                    <th className="py-2 px-3">অপারেটর</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-emerald-800/40">
                  {stockTransfers.slice(0, 20).map((tr) => (
                    <tr key={tr.id}>
                      <td className="py-2 px-3 font-mono">{tr.dateStr}</td>
                      <td className="py-2 px-3 font-bold text-white">{tr.brandName}</td>
                      <td className="py-2 px-3 text-emerald-200/85">
                        {tr.fromBranchName} → {tr.toBranchName}
                      </td>
                      <td className="py-2 px-3 text-right font-mono font-bold text-[#45EBBE]">{tr.qty}</td>
                      <td className="py-2 px-3 text-emerald-300/75">{tr.transferredBy}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* SUB-MODE: Supplier Price History Comparison */}
      {invMode === 'supplier_prices' && (
        <div className="bg-[#112620] border border-emerald-800/50 rounded-2xl p-5 space-y-4">
          <div>
            <h2 className="text-base font-bold text-white flex items-center gap-2">
              <History className="w-4 h-4 text-[#45EBBE]" />
              <span>সাপ্লায়ার অনুযায়ী ক্রয়মূল্য তুলনা (Supplier Price History)</span>
            </h2>
            <p className="text-xs text-emerald-300/75 mt-0.5">
              আগের ক্রয় চালানগুলো বিশ্লেষণ করে কোন সাপ্লায়ার সবচেয়ে কম দামে ওষুধ দিয়েছে তা দেখুন
            </p>
          </div>
          {!canViewCostsAndProfit ? (
            <div className="p-6 text-center text-xs text-amber-300 bg-amber-950/30 border border-amber-800/50 rounded-xl">
              ক্রয়মূল্যের ইতিহাস দেখার অনুমতি শুধুমাত্র মালিক ও ম্যানেজার পদের জন্য সংরক্ষিত।
            </div>
          ) : supplierPriceHistory.length === 0 ? (
            <div className="p-8 text-center text-xs text-emerald-300/70">
              তুলনার জন্য পর্যাপ্ত ক্রয় চালান এখনো রেকর্ড করা হয়নি।
            </div>
          ) : (
            <div className="overflow-x-auto border border-emerald-800/50 rounded-xl">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="bg-[#0A1915] text-emerald-300/80">
                  <tr>
                    <th className="py-2.5 px-3">ওষুধ</th>
                    <th className="py-2.5 px-3">সর্বনিম্ন দরদাতা সাপ্লায়ার</th>
                    <th className="py-2.5 px-3 text-right">সর্বনিম্ন একক ক্রয়মূল্য</th>
                    <th className="py-2.5 px-3 text-right">সর্বোচ্চ দর</th>
                    <th className="py-2.5 px-3">সাম্প্রতিক চালানসমূহ</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-emerald-800/40">
                  {supplierPriceHistory.map((sp) => (
                    <tr key={sp.brandKey} className="hover:bg-[#0E241E]">
                      <td className="py-2.5 px-3 font-bold text-white">{sp.brandName}</td>
                      <td className="py-2.5 px-3 text-[#45EBBE] font-semibold">{sp.lowestSupplier}</td>
                      <td className="py-2.5 px-3 text-right font-mono font-bold text-[#45EBBE]">৳{sp.lowestCost.toFixed(2)}</td>
                      <td className="py-2.5 px-3 text-right font-mono text-amber-300">৳{sp.highestCost.toFixed(2)}</td>
                      <td className="py-2.5 px-3 text-[11px] text-emerald-200/75">
                        {sp.entries.slice(0, 3).map((e, idx) => (
                          <span key={idx} className="inline-block mr-2">
                            {e.supplierName} (৳{e.unitCost})
                          </span>
                        ))}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* SUB-MODE: Purchase Order & GRN Matching */}
      {invMode === 'po_grn' && (
        <div className="bg-[#112620] border border-emerald-800/50 rounded-2xl p-5 space-y-4">
          <div>
            <h2 className="text-base font-bold text-white flex items-center gap-2">
              <FileSpreadsheet className="w-4 h-4 text-[#45EBBE]" />
              <span>পারচেজ অর্ডার (PO) ও মালামাল রিসিভ (GRN)</span>
            </h2>
            <p className="text-xs text-emerald-300/75 mt-0.5">
              সাপ্লায়ার অর্ডার তৈরি করুন এবং মাল বুঝে পাওয়ার পর ১-ক্লিকে GRN সম্পন্ন করে স্টক আপডেট করুন
            </p>
          </div>

          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const target = inventory.find((i) => i.id === poSelectedInvId);
              if (!poSupplierName.trim() || !target || !onCreatePurchaseOrder) return;
              const qtyVal = Math.max(1, parseInt(poOrderQtyStr, 10) || 10);
              setPoSaving(true);
              try {
                await onCreatePurchaseOrder({
                  poNumber: `PO-${new Date().toISOString().slice(2, 10).replace(/-/g, '')}-${generateSafeInvoiceSuffix()}`,
                  dateStr: new Date().toISOString().slice(0, 10),
                  supplierName: poSupplierName.trim(),
                  supplierPhone: poSupplierPhone.trim() || undefined,
                  items: [
                    {
                      medicineId: target.medicineId,
                      brandName: target.brandName,
                      strength: target.strength,
                      dosageForm: target.dosageForm,
                      orderedQty: qtyVal,
                      receivedQty: 0,
                      estimatedUnitCost: target.purchasePrice,
                    },
                  ],
                  status: 'ordered',
                  notes: poNotes.trim() || undefined,
                });
                setPoSupplierName('');
                setPoNotes('');
                setPoFeedback('নতুন পারচেজ অর্ডার (PO) সফলভাবে তৈরি হয়েছে ✓');
                setTimeout(() => setPoFeedback(null), 3500);
              } finally {
                setPoSaving(false);
              }
            }}
            className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end"
          >
            <div className="sm:col-span-3">
              <label className="block text-xs font-semibold text-emerald-200 mb-1">সাপ্লায়ার / কোম্পানি *</label>
              <input
                type="text"
                required
                value={poSupplierName}
                onChange={(e) => setPoSupplierName(e.target.value)}
                placeholder="যেমন: স্কয়ার ডিপো"
                className="w-full px-3 py-2 text-xs text-white bg-[#0A1915] border border-emerald-800/60 rounded-xl focus:border-[#24CFA4] focus:outline-none"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-emerald-200 mb-1">মোবাইল</label>
              <input
                type="text"
                value={poSupplierPhone}
                onChange={(e) => setPoSupplierPhone(e.target.value)}
                placeholder="017..."
                className="w-full px-3 py-2 text-xs font-mono text-white bg-[#0A1915] border border-emerald-800/60 rounded-xl focus:border-[#24CFA4] focus:outline-none"
              />
            </div>
            <div className="sm:col-span-4">
              <label className="block text-xs font-semibold text-emerald-200 mb-1">ওষুধ *</label>
              <select
                value={poSelectedInvId}
                onChange={(e) => setPoSelectedInvId(e.target.value)}
                className="w-full px-3 py-2 text-xs text-white bg-[#0A1915] border border-emerald-800/60 rounded-xl focus:border-[#24CFA4] focus:outline-none"
              >
                {inventory.map((i) => (
                  <option key={i.id} value={i.id}>
                    {i.brandName} {i.strength} (বর্তমান: {i.stockQty})
                  </option>
                ))}
              </select>
            </div>
            <div className="sm:col-span-3 flex gap-2">
              <input
                type="number"
                min={1}
                value={poOrderQtyStr}
                onChange={(e) => setPoOrderQtyStr(e.target.value)}
                placeholder="পরিমাণ"
                className="w-20 px-2.5 py-2 text-xs font-mono text-white bg-[#0A1915] border border-emerald-800/60 rounded-xl focus:border-[#24CFA4] focus:outline-none"
              />
              <button
                type="submit"
                disabled={poSaving || !onCreatePurchaseOrder}
                className="flex-1 px-3 py-2 text-xs font-extrabold text-[#042A21] bg-[#24CFA4] hover:bg-[#1EC097] rounded-xl cursor-pointer disabled:opacity-50 whitespace-nowrap"
              >
                {poSaving ? '...' : '+ PO তৈরি'}
              </button>
            </div>
          </form>

          {poFeedback && (
            <div className="p-3 rounded-xl bg-[#153D32] border border-emerald-700/60 text-xs font-bold text-[#45EBBE]">
              {poFeedback}
            </div>
          )}

          {purchaseOrders.length > 0 && (
            <div className="overflow-x-auto border border-emerald-800/50 rounded-xl">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="bg-[#0A1915] text-emerald-300/80">
                  <tr>
                    <th className="py-2 px-3">PO নং ও তারিখ</th>
                    <th className="py-2 px-3">সাপ্লায়ার</th>
                    <th className="py-2 px-3">আইটেম ও সংখ্যা</th>
                    <th className="py-2 px-3">স্ট্যাটাস</th>
                    <th className="py-2 px-3 text-right">GRN অ্যাকশন</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-emerald-800/40">
                  {purchaseOrders.map((po) => (
                    <tr key={po.id} className="hover:bg-[#0E241E]">
                      <td className="py-2 px-3 font-mono">
                        <div className="font-bold text-white">{po.poNumber}</div>
                        <div className="text-emerald-300/70">{po.dateStr}</div>
                      </td>
                      <td className="py-2 px-3 font-semibold text-white">{po.supplierName}</td>
                      <td className="py-2 px-3">
                        {po.items.map((it, idx) => (
                          <div key={idx}>
                            {it.brandName} {it.strength} — {it.orderedQty} পিস
                          </div>
                        ))}
                      </td>
                      <td className="py-2 px-3">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                            po.status === 'received_grn'
                              ? 'bg-[#153D32] text-[#45EBBE]'
                              : 'bg-amber-950/70 text-amber-300'
                          }`}
                        >
                          {po.status === 'received_grn' ? 'GRN সম্পন্ন' : 'অপেক্ষমান'}
                        </span>
                      </td>
                      <td className="py-2 px-3 text-right">
                        {po.status !== 'received_grn' && onReceivePurchaseOrder && (
                          <button
                            type="button"
                            onClick={() => onReceivePurchaseOrder(po.id)}
                            className="px-3 py-1 text-xs font-extrabold text-[#042A21] bg-[#24CFA4] hover:bg-[#1EC097] rounded-lg cursor-pointer"
                          >
                            GRN রিসিভ ও স্টক যোগ
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Inventory Controls & Table */}
      {invMode === 'stock_list' && (
      <div className="bg-[#112620] border border-emerald-800/50 rounded-2xl overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-emerald-800/50 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <h2 className="text-lg font-bold text-white">
              ফার্মেসি ইনভেন্টরি ও স্টক ম্যানেজমেন্ট
            </h2>
            <p className="text-xs text-emerald-300/75 mt-0.5">
              ব্যাচ নম্বর, মেয়াদ উত্তীর্ণের তারিখ, তাক/র‍্যাক লোকেশন এবং ক্রয়-বিক্রয় মূল্য অনুযায়ী স্টক নিয়ন্ত্রণ করুন
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {/* Segmented Filter */}
            <div className="flex items-center gap-1 bg-[#0A1915] border border-emerald-800/60 p-1 rounded-xl overflow-x-auto no-scrollbar">
              <button
                type="button"
                onClick={() => setFilterMode('all')}
                className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  filterMode === 'all'
                    ? 'bg-[#24CFA4] text-[#042A21] font-extrabold'
                    : 'text-emerald-200/80 hover:text-white'
                }`}
              >
                সকল স্টক ({inventory.length})
              </button>
              <button
                type="button"
                onClick={() => setFilterMode('low_stock')}
                className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  filterMode === 'low_stock'
                    ? 'bg-amber-500 text-[#042A21] font-extrabold'
                    : 'text-amber-300/80 hover:text-amber-200'
                }`}
              >
                স্টক স্বল্পতা ({metrics.lowStockCount})
              </button>
              <button
                type="button"
                onClick={() => setFilterMode('expiring')}
                className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  filterMode === 'expiring'
                    ? 'bg-rose-500 text-white font-extrabold'
                    : 'text-rose-300/80 hover:text-rose-200'
                }`}
              >
                মেয়াদ সতর্কতা ({metrics.expiringCount})
              </button>
            </div>

            <button
              type="button"
              onClick={handleExportStockCsv}
              className="px-3.5 py-2 text-xs font-semibold text-[#45EBBE] bg-[#153D32] hover:bg-[#1B4E40] border border-emerald-700/60 rounded-xl transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              title="বর্তমান সম্পূর্ণ স্টক তালিকা এক্সেল/CSV ফাইলে ডাউনলোড করুন"
            >
              <Download className="w-3.5 h-3.5 text-[#45EBBE]" />
              <span>CSV এক্সপোর্ট</span>
            </button>

            <button
              type="button"
              onClick={openNewModal}
              className="px-4 py-2 text-xs font-extrabold text-[#042A21] bg-[#24CFA4] hover:bg-[#1EC097] rounded-xl transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              নতুন স্টক এন্ট্রি করুন
            </button>
          </div>
        </div>

        {/* Search Bar & Dosage Form Quick-Filter (Syp, Cap, Tab, Supp, Inhaler, Sachet) */}
        <div className="px-4 sm:px-5 py-3 bg-[#0E241E] border-b border-emerald-800/50 space-y-2.5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="relative max-w-md w-full">
              <Search className="w-4 h-4 text-emerald-400/60 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="ওষুধের নাম, ফর্ম (Syp, Cap, Tab, Supp, Inhaler, Sachet), mg/ml বা ব্যাচ দিয়ে খুঁজুন..."
                className="w-full pl-9 pr-8 py-2 text-sm text-white bg-[#0A1915] border border-emerald-800/60 rounded-xl focus:border-[#24CFA4] focus:outline-none placeholder-emerald-300/40"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-emerald-300/60 hover:text-white hover:bg-[#153D32] rounded-full cursor-pointer transition-colors"
                  title="সার্চ মুছে ফেলুন"
                  aria-label="সার্চ মুছে ফেলুন"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
            <div className="text-xs text-emerald-300/70 hidden sm:block">
              ফর্ম (Syp, Cap, Tab, Supp, Inhaler, Sachet) ও mg/ml অনুপাতে একক এবং মোট স্টকের দাম প্রদর্শিত হচ্ছে
            </div>
          </div>

          {medexLiveSearching && !showModal && searchQuery.trim().length >= 2 && (
            <div className="text-[11px] font-medium text-[#45EBBE] bg-[#153D32] border border-emerald-700/60 rounded-lg px-2.5 py-1 inline-flex items-center gap-1.5">
              <span className="w-3 h-3 rounded-full border-2 border-[#45EBBE] border-t-transparent animate-spin shrink-0" />
              <span>medex.com.bd থেকে সরাসরি অনুসন্ধান ও লাইভ মূল্য যাচাই হচ্ছে...</span>
            </div>
          )}

          {/* Dosage Form Filter Pills (Single-row horizontal scroll) */}
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar scroll-smooth-touch pb-0.5">
            <span className="text-[11px] font-semibold text-emerald-300/75 whitespace-nowrap shrink-0 mr-1">
              ফর্ম অনুযায়ী স্টক ফিল্টার:
            </span>
            {[
              { code: 'ALL', label: 'সবগুলো ফর্ম' },
              { code: 'Tab', label: 'Tab' },
              { code: 'Cap', label: 'Cap' },
              { code: 'Syp', label: 'Syp' },
              { code: 'Susp', label: 'Susp' },
              { code: 'Supp', label: 'Supp' },
              { code: 'Inhaler', label: 'Inhaler' },
              { code: 'Sachet', label: 'Sachet' },
              { code: 'Eye Drop', label: 'Eye Drop' },
              { code: 'Ear Drop', label: 'Ear Drop' },
              { code: 'Nasal Drop', label: 'Nasal Drop' },
              { code: 'Drops', label: 'P-Drops' },
              { code: 'Inj', label: 'Inj' },
              { code: 'Gel/Cream', label: 'Gel/Cream' },
            ].map((f) => {
              const active = dosageFormFilter === f.code;
              return (
                <button
                  key={f.code}
                  type="button"
                  onClick={() => setDosageFormFilter(f.code)}
                  className={`px-2.5 py-1 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'bg-[#24CFA4] text-[#042A21] font-extrabold'
                      : 'bg-[#0A1915] border border-emerald-800/60 text-emerald-200/85 hover:bg-[#153D32] hover:text-white'
                  }`}
                >
                  {f.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* High-Density Inventory Data Table */}
        <div ref={tableScrollContainerRef} className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead className="bg-[#0A1915] border-b border-emerald-800/50">
              <tr className="text-xs font-semibold text-emerald-300/80">
                <th className="py-2.5 px-4">ওষুধের নাম, ফর্ম (Syp/Cap/Tab/Supp) ও mg/ml</th>
                <th className="py-2.5 px-3">কোম্পানি</th>
                <th className="py-2.5 px-3">র‍্যাক ও ব্যাচ</th>
                <th className="py-2.5 px-3">মেয়াদ (Expiry)</th>
                {canViewCostsAndProfit && (
                  <th className="py-2.5 px-3 text-right">একক ক্রয়মূল্য (৳)</th>
                )}
                <th className="py-2.5 px-3 text-right">একক বিক্রয় MRP (৳)</th>
                <th className="py-2.5 px-3 text-right">বর্তমান স্টক</th>
                <th className="py-2.5 px-3 text-right">স্টক অনুপাতে মোট দাম (৳)</th>
                <th className="py-2.5 px-4 text-right">অ্যাকশন</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-emerald-800/40 text-sm">
              {filteredItems.length === 0 ? (
                <tr>
                  <td colSpan={canViewCostsAndProfit ? 9 : 8} className="py-12 px-4 text-center text-emerald-300/70">
                    কোনো ইনভেন্টরি স্টক আইটেম পাওয়া যায়নি। উপরে &ldquo;নতুন স্টক এন্ট্রি করুন&rdquo; বাটনে ক্লিক করে স্টক যোগ করুন।
                  </td>
                </tr>
              ) : (
                filteredItems.slice(0, visibleInvCount).map((item) => {
                  const isLow = item.stockQty <= item.minStockLevel;
                  const expiring = isExpiringSoon(item.expiryDate);
                  const shortForm = getShortDosageForm(item.dosageForm);
                  const unitLbl = getUnitLabelForForm(item.dosageForm);
                  const totalStockMrp = item.stockQty * item.unitPrice;
                  const totalStockCost = item.stockQty * item.purchasePrice;
                  const isCore = isCoreInventoryItem(item);

                  return (
                    <tr
                      key={item.id}
                      data-inv-row-id={item.id}
                      className={`transition-colors ${
                        lastAdjustedInvId === item.id
                          ? 'bg-[#153D32]/70 ring-1 ring-inset ring-[#24CFA4]/70'
                          : 'hover:bg-[#0E241E]'
                      }`}
                    >
                      <td className="py-2.5 px-4">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <button
                            type="button"
                            onClick={() => openPackagingModal(item)}
                            title="ক্লিক করে প্যাক সাইজ, পাতা সাইজ, বক্স সাইজ ও কার্টুন সাইজ ঠিক করুন"
                            className="font-bold text-white hover:text-[#45EBBE] underline decoration-dotted decoration-emerald-500/60 underline-offset-4 cursor-pointer text-left transition-colors"
                          >
                            {item.brandName}
                          </button>
                          {/* Cart Action Buttons right beside product name */}
                          <div className="inline-flex items-center gap-1 ml-1" onClick={(e) => e.stopPropagation()}>
                            {onAddToPosCart && (
                              <button
                                type="button"
                                onClick={() => {
                                  const matchedMed: MedicineCatalogItem = catalog.find((c) => c.id === item.medicineId) || {
                                    id: item.medicineId || item.id,
                                    brandName: item.brandName,
                                    genericName: item.genericName,
                                    companyName: item.companyName,
                                    strength: item.strength,
                                    dosageForm: (item.dosageForm as MedicineCatalogItem['dosageForm']) || 'Tablet',
                                    packSize: item.packSize,
                                    unitsPerStrip: item.unitsPerStrip || 10,
                                    ...(typeof item.unitsPerBox === 'number' && item.unitsPerBox > 0 ? { unitsPerBox: item.unitsPerBox } : {}),
                                    ...(typeof item.unitsPerCarton === 'number' && item.unitsPerCarton > 0 ? { unitsPerCarton: item.unitsPerCarton } : {}),
                                    purchasePrice: item.purchasePrice,
                                    unitPrice: item.unitPrice,
                                    stripPrice: item.stripPrice || item.unitPrice * (item.unitsPerStrip || 10),
                                    therapeuticClass: 'General',
                                    indication: 'নিয়মিত সেব্য',
                                    darNo: '000-000-00',
                                    isCoreProduct: false,
                                  };
                                  onAddToPosCart(matchedMed, 1);
                                }}
                                title="বিক্রয় কার্ট / Sell Cart-এ যোগ করুন"
                                className="px-2 py-0.5 text-[11px] font-bold text-[#042A21] bg-[#24CFA4] hover:bg-[#1EC097] rounded inline-flex items-center gap-1 transition-all cursor-pointer active:scale-95 whitespace-nowrap"
                              >
                                <ShoppingCart className="w-3 h-3" />
                                <span>বিক্রয়</span>
                              </button>
                            )}
                            {onAddToPurchaseCart && (
                              <button
                                type="button"
                                onClick={() => {
                                  const matchedMed: MedicineCatalogItem = catalog.find((c) => c.id === item.medicineId) || {
                                    id: item.medicineId || item.id,
                                    brandName: item.brandName,
                                    genericName: item.genericName,
                                    companyName: item.companyName,
                                    strength: item.strength,
                                    dosageForm: (item.dosageForm as MedicineCatalogItem['dosageForm']) || 'Tablet',
                                    packSize: item.packSize,
                                    unitsPerStrip: item.unitsPerStrip || 10,
                                    ...(typeof item.unitsPerBox === 'number' && item.unitsPerBox > 0 ? { unitsPerBox: item.unitsPerBox } : {}),
                                    ...(typeof item.unitsPerCarton === 'number' && item.unitsPerCarton > 0 ? { unitsPerCarton: item.unitsPerCarton } : {}),
                                    purchasePrice: item.purchasePrice,
                                    unitPrice: item.unitPrice,
                                    stripPrice: item.stripPrice || item.unitPrice * (item.unitsPerStrip || 10),
                                    therapeuticClass: 'General',
                                    indication: 'নিয়মিত সেব্য',
                                    darNo: '000-000-00',
                                    isCoreProduct: false,
                                  };
                                  onAddToPurchaseCart(matchedMed, item.unitsPerBox || item.unitsPerStrip || 10);
                                }}
                                title="ক্রয় কার্ট / Purchase Cart-এ যোগ করুন"
                                className="px-2 py-0.5 text-[11px] font-bold text-sky-200 bg-sky-950/70 hover:bg-sky-900/80 border border-sky-700/60 rounded inline-flex items-center gap-1 transition-all cursor-pointer active:scale-95 whitespace-nowrap"
                              >
                                <Package className="w-3 h-3 text-sky-300" />
                                <span>ক্রয়</span>
                              </button>
                            )}
                          </div>
                          <span className="px-1.5 py-0.5 text-[11px] font-mono font-bold bg-[#153D32] text-[#45EBBE] border border-emerald-700/60 rounded">
                            {shortForm} · {item.strength}
                          </span>
                          {isCore && (
                            <span className="px-1.5 py-0.5 text-[10px] font-semibold bg-[#0A1915] text-emerald-300/80 border border-emerald-800/60 rounded">
                              মূল প্রোডাক্ট
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-emerald-300/75 mt-0.5 flex items-center flex-wrap gap-1.5">
                          <span>{item.genericName}</span>
                          <span>·</span>
                          <button
                            type="button"
                            onClick={() => openPackagingModal(item)}
                            title="ক্লিক করে প্যাক, পাতা, বক্স ও কার্টুন সাইজ পরিবর্তন করুন"
                            className="text-emerald-200/80 hover:text-[#45EBBE] underline decoration-dotted decoration-emerald-600/50 underline-offset-2 cursor-pointer"
                          >
                            {item.packSize}
                          </button>
                          {(item.unitsPerStrip || item.unitsPerBox || item.unitsPerCarton) && (
                            <button
                              type="button"
                              onClick={() => openPackagingModal(item)}
                              title="পাতা / বক্স / কার্টুন সাইজ ঠিক করুন"
                              className="inline-flex items-center gap-1.5 px-1.5 py-0.5 rounded bg-[#0A1915] border border-emerald-800/60 hover:border-[#24CFA4]/70 text-[10px] font-mono text-emerald-200/90 cursor-pointer transition-colors"
                            >
                              {item.unitsPerStrip ? <span>পাতা:{item.unitsPerStrip}</span> : null}
                              {item.unitsPerBox ? <span>বক্স:{item.unitsPerBox}</span> : null}
                              {item.unitsPerCarton ? <span>কার্টুন:{item.unitsPerCarton}</span> : null}
                            </button>
                          )}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 text-xs text-emerald-200/80">
                        {item.companyName}
                      </td>
                      <td className="py-2.5 px-3 text-xs text-emerald-200/85 font-mono tabular-nums">
                        <div>{item.shelfLocation}</div>
                        <div className="text-emerald-300/55">Batch: {item.batchNo}</div>
                      </td>
                      <td className="py-2.5 px-3 text-xs font-mono tabular-nums">
                        <span className={expiring ? 'text-rose-400 font-semibold' : 'text-emerald-100'}>
                          {item.expiryDate}
                        </span>
                        {expiring && (
                          <div className="text-rose-400 flex items-center gap-1 mt-0.5">
                            <AlertTriangle className="w-3 h-3" /> মেয়াদ নিকটবর্তী
                          </div>
                        )}
                      </td>
                      {canViewCostsAndProfit && (
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                          <button
                            type="button"
                            onClick={() => openQuickFieldAdjust(item, 'purchasePrice')}
                            className="font-bold text-sky-300 hover:underline cursor-pointer"
                            title="ক্লিক করে ক্রয় মূল্য বাড়ান বা কমান"
                          >
                            ৳{item.purchasePrice.toFixed(2)}
                          </button>
                          <div className="text-[10px] text-emerald-300/65">ক্রয় / প্রতি {unitLbl}</div>
                        </td>
                      )}
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                        <button
                          type="button"
                          onClick={() => openQuickFieldAdjust(item, 'unitPrice')}
                          className="font-bold text-[#45EBBE] hover:underline cursor-pointer"
                          title="ক্লিক করে বিক্রয় মূল্য বাড়ান বা কমান"
                        >
                          ৳{item.unitPrice.toFixed(2)}
                        </button>
                        <div className="text-[11px] text-emerald-300/65">
                          {unitLbl === 'পিস' || unitLbl === 'সাপোজিটরি' || unitLbl === 'স্যাচেট'
                            ? `পাতা/বক্স: ৳${item.stripPrice.toFixed(2)}`
                            : `বিক্রয় / প্রতি ${unitLbl}`}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                        <button
                          type="button"
                          onClick={() => openQuickFieldAdjust(item, 'stockQty')}
                          className={`font-bold hover:underline cursor-pointer ${
                            isLow ? 'text-amber-400' : 'text-[#45EBBE]'
                          }`}
                          title="ক্লিক করে স্টক বাড়ান বা কমান"
                        >
                          {item.stockQty} {unitLbl}
                        </button>
                        <div className="text-xs text-emerald-300/55">
                          সতর্কতা সীমা: {item.minStockLevel}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                        <div className="font-bold text-white">
                          ৳{totalStockMrp.toLocaleString('en-BD', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                        </div>
                        {canViewCostsAndProfit && (
                          <div className="text-[11px] text-emerald-300/65">
                            ক্রয়: ৳{totalStockCost.toLocaleString('en-BD', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-4 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => openQuickFieldAdjust(item, 'stockQty')}
                            className="px-2.5 py-1 text-xs font-bold text-[#45EBBE] bg-[#153D32] hover:bg-[#1B4E40] border border-emerald-700/60 rounded-lg transition-colors flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
                            title="ক্লিক করে স্টক বাড়ান বা কমান"
                          >
                            <PackagePlus className="w-3.5 h-3.5" /> ± স্টক
                          </button>
                          <button
                            type="button"
                            onClick={() => openEditModal(item)}
                            className="px-2 py-1 text-xs font-semibold text-sky-200 bg-sky-950/70 hover:bg-sky-900/80 border border-sky-700/60 rounded-lg transition-colors flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
                            title="ক্রয় মূল্য, বিক্রয় মূল্য ও স্টক পরিবর্তন করুন"
                          >
                            <Edit3 className="w-3.5 h-3.5" /> মূল্য/স্টক এডিট
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteInventoryItem(item.id)}
                            className="p-1.5 text-emerald-300/60 hover:text-rose-400 hover:bg-rose-950/60 rounded-lg transition-colors cursor-pointer"
                            title="স্টক আইটেম মুছে ফেলুন"
                          >
                            <Trash2 className="w-4 h-4" />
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

        {filteredItems.length > visibleInvCount && (
          <div className="px-4 py-3 bg-[#0E241E] border-t border-emerald-800/50 flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs text-emerald-200/80 font-mono tabular-nums">
              প্রদর্শিত হচ্ছে {Math.min(visibleInvCount, filteredItems.length)} / {filteredItems.length} টি আইটেম
            </span>
            <button
              type="button"
              onClick={() => setVisibleInvCount((prev) => prev + 60)}
              className="px-4 py-1.5 text-xs font-bold text-[#45EBBE] bg-[#153D32] hover:bg-[#1B4E40] border border-emerald-700/60 rounded-lg transition-colors cursor-pointer"
            >
              আরো ৬০টি দেখুন ({filteredItems.length - visibleInvCount} বাকি)
            </button>
          </div>
        )}
      </div>
      )}

      {/* Add / Edit Inventory Modal with Searchable & Selectable Medicine Name, Company Name & Generic Name */}
      {showModal && typeof document !== 'undefined' && createPortal(
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto overscroll-contain"
          onClick={() => !saving && closeEditModalSafely()}
        >
          <div
            className="bg-[#112620] border border-emerald-800/60 rounded-2xl max-w-2xl w-full p-4 sm:p-6 shadow-2xl max-h-[90dvh] overflow-y-auto my-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-3 border-b border-emerald-800/50">
              <h3 className="text-base font-bold text-white">
                {editingItem ? 'ইনভেন্টরি স্টক সম্পাদনা করুন' : 'নতুন ওষুধ স্টকে যুক্ত করুন'}
              </h3>
              <button
                type="button"
                onClick={closeEditModalSafely}
                className="text-xs font-medium text-emerald-300/75 hover:text-white cursor-pointer"
              >
                বন্ধ করুন ✕
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4 pt-4">
              {/* Top Search & Select Box from 21,000+ Medicines and 250+ Companies */}
              <div className="p-3.5 bg-[#0E241E] border border-emerald-800/50 rounded-xl space-y-2.5">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold text-[#45EBBE] flex items-center gap-1.5">
                    <Search className="w-3.5 h-3.5 text-[#45EBBE]" />
                    ক্যাটালগ থেকে ঔষধ / কোম্পানি সার্চ বা লিস্ট থেকে সিলেক্ট করুন (অটো-ফিল)
                  </label>
                  <span className="text-[11px] text-emerald-300/70 font-mono">
                    ২১,০০০+ ঔষধ · ২৫০+ কোম্পানি
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                  {/* Search input for Medicine or Company */}
                  <div className="sm:col-span-7 relative">
                    <Search className="w-3.5 h-3.5 text-emerald-400/60 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={modalCatalogSearch}
                      onChange={(e) => setModalCatalogSearch(e.target.value)}
                      placeholder="ঔষধের নাম (যেমন: Napa, Seclo, Maxpro) বা কোম্পানি লিখে সার্চ..."
                      className="w-full pl-8 pr-7 py-1.5 text-xs text-white bg-[#0A1915] border border-emerald-800/60 rounded-lg focus:border-[#24CFA4] focus:outline-none placeholder-emerald-300/40"
                    />
                    {modalCatalogSearch && (
                      <button
                        type="button"
                        onClick={() => setModalCatalogSearch('')}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-xs text-emerald-300/60 hover:text-white cursor-pointer"
                      >
                        ✕
                      </button>
                    )}
                  </div>

                  {/* Filter by Company */}
                  <div className="sm:col-span-5">
                    <select
                      value={modalCompanyFilter}
                      onChange={(e) => {
                        const comp = e.target.value;
                        setModalCompanyFilter(comp);
                        if (comp !== 'ALL') {
                          setCompanyName(comp);
                        }
                      }}
                      aria-label="কোম্পানি ফিল্টার"
                      className="w-full px-2.5 py-1.5 text-xs text-white bg-[#0A1915] border border-emerald-800/60 rounded-lg focus:border-[#24CFA4] focus:outline-none"
                    >
                      <option value="ALL">সকল কোম্পানি ({BD_PHARMA_COMPANIES.length}টি)</option>
                      {BD_PHARMA_COMPANIES.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* Live Search Results Clickable List when typing */}
                {modalCatalogSearch.trim().length > 0 && (
                  <div className="bg-[#0A1915] border border-emerald-700/60 rounded-lg max-h-44 overflow-y-auto divide-y divide-emerald-800/40">
                    {filteredModalCatalog.length === 0 ? (
                      <div className="p-2.5 text-xs text-emerald-300/70 text-center">
                        কোনো মিল পাওয়া যায়নি। নিচে সরাসরি নাম লিখে যুক্ত করতে পারবেন।
                      </div>
                    ) : (
                      filteredModalCatalog.slice(0, 25).map((m) => (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => {
                            applyMedicineSelection(m);
                            setModalCatalogSearch('');
                          }}
                          className="w-full text-left px-3 py-2 text-xs hover:bg-[#153D32] flex items-center justify-between gap-2 cursor-pointer"
                        >
                          <div>
                            <span className="font-bold text-white">{m.brandName}</span>{' '}
                            <span className="text-emerald-200/80">{m.strength} ({m.dosageForm})</span>
                            <div className="text-[11px] text-emerald-300/70">
                              {m.genericName} · <strong className="text-emerald-200">{m.companyName}</strong>
                            </div>
                          </div>
                          <div className="text-right font-mono tabular-nums shrink-0">
                            {canViewCostsAndProfit && (
                              <>
                                <span className="font-bold text-sky-300">ক্রয় ৳{getMedPurchasePrice(m).toFixed(2)}</span>
                                <span className="mx-1 text-emerald-700">|</span>
                              </>
                            )}
                            <span className="font-bold text-[#45EBBE]">বিক্রয় ৳{m.unitPrice.toFixed(2)}</span>
                            <div className="text-[10px] text-emerald-300/60">সিলেক্ট করুন</div>
                          </div>
                        </button>
                      ))
                    )}
                  </div>
                )}

                {/* Select Dropdown of filtered catalog */}
                <div>
                  <select
                    value={selectedMedId}
                    onChange={(e) => handleCatalogPick(e.target.value)}
                    aria-label="ক্যাটালগ থেকে ঔষধ নির্বাচন করুন"
                    className="w-full px-3 py-2 text-xs sm:text-sm text-white bg-[#0A1915] border border-emerald-800/60 rounded-lg focus:border-[#24CFA4] focus:outline-none"
                  >
                    {filteredModalCatalog.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.brandName} {c.strength} ({c.genericName}) — {c.companyName} — {canViewCostsAndProfit ? `ক্রয় ৳${getMedPurchasePrice(c).toFixed(2)} | ` : ''}বিক্রয় ৳{c.unitPrice.toFixed(2)}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Row 1: Medicine Name (ব্র্যান্ড নাম *) & Generic Name (জেনেরিক গ্রুপ *) with Search + Select Dropdowns */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {/* Brand / Medicine Name Searchable + Selectable Combobox */}
                <div className="relative">
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-xs font-semibold text-emerald-200 flex items-center gap-1">
                      <Pill className="w-3.5 h-3.5 text-[#45EBBE]" />
                      ব্র্যান্ড নাম (Medicine Name) *
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        setShowBrandListDropdown((v) => !v);
                        setShowCompanyListDropdown(false);
                        setShowGenericListDropdown(false);
                      }}
                      className="text-[11px] font-semibold text-[#45EBBE] hover:underline flex items-center gap-0.5 cursor-pointer"
                    >
                      লিস্ট থেকে সিলেক্ট <ChevronDown className="w-3 h-3" />
                    </button>
                  </div>

                  <div className="relative">
                    <input
                      type="text"
                      required
                      value={brandName}
                      onFocus={() => {
                        setShowBrandListDropdown(true);
                        setShowCompanyListDropdown(false);
                        setShowGenericListDropdown(false);
                      }}
                      onChange={(e) => {
                        setBrandName(e.target.value);
                        setShowBrandListDropdown(true);
                      }}
                      placeholder="ঔষধের নাম লিখুন বা লিস্ট থেকে সিলেক্ট করুন..."
                      className="w-full pl-3 pr-8 py-2 text-sm text-white bg-[#0A1915] border border-emerald-800/60 rounded-lg focus:border-[#24CFA4] focus:outline-none placeholder-emerald-300/40"
                    />
                    <button
                      type="button"
                      onClick={() => setShowBrandListDropdown((v) => !v)}
                      className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-emerald-300/60 hover:text-white cursor-pointer"
                      title="ঔষধের লিস্ট দেখুন"
                    >
                      <ChevronDown className="w-4 h-4" />
                    </button>
                  </div>

                  {showBrandListDropdown && (
                    <div className="absolute z-30 left-0 right-0 mt-1 bg-[#0A1915] border border-emerald-700/60 rounded-lg shadow-2xl max-h-52 overflow-y-auto divide-y divide-emerald-800/40">
                      <div className="px-2.5 py-1.5 bg-[#0E241E] text-[11px] font-semibold text-emerald-300/80 flex items-center justify-between sticky top-0">
                        <span>ঔষধের লিস্ট (ক্লিক করে সিলেক্ট করুন)</span>
                        <button
                          type="button"
                          onClick={() => setShowBrandListDropdown(false)}
                          className="text-emerald-300 hover:text-white cursor-pointer"
                        >
                          বন্ধ ✕
                        </button>
                      </div>
                      {matchingBrandSuggestions.map((m) => (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => applyMedicineSelection(m)}
                          className="w-full text-left px-3 py-2 text-xs hover:bg-[#153D32] flex items-center justify-between gap-2 cursor-pointer"
                        >
                          <div>
                            <div className="font-bold text-white">
                              {m.brandName} <span className="font-normal text-emerald-300/75">{m.strength}</span>
                            </div>
                            <div className="text-[11px] text-emerald-300/70">
                              {m.genericName} · {m.companyName}
                            </div>
                          </div>
                          <span className="font-mono tabular-nums font-semibold text-[#45EBBE] shrink-0">
                            ৳{m.unitPrice.toFixed(2)}
                          </span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {/* Generic Name Searchable + Selectable Combobox */}
                <div className="relative">
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-xs font-semibold text-emerald-200 flex items-center gap-1">
                      <FlaskConical className="w-3.5 h-3.5 text-[#45EBBE]" />
                      জেনেরিক গ্রুপ (Generic) *
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        setShowGenericListDropdown((v) => !v);
                        setShowBrandListDropdown(false);
                        setShowCompanyListDropdown(false);
                      }}
                      className="text-[11px] font-semibold text-[#45EBBE] hover:underline flex items-center gap-0.5 cursor-pointer"
                    >
                      ১,৮০০+ জেনেরিক লিস্ট <ChevronDown className="w-3 h-3" />
                    </button>
                  </div>

                  <div className="relative">
                    <input
                      type="text"
                      required
                      value={genericName}
                      onFocus={() => {
                        setShowGenericListDropdown(true);
                        setShowBrandListDropdown(false);
                        setShowCompanyListDropdown(false);
                      }}
                      onChange={(e) => {
                        setGenericName(e.target.value);
                        setShowGenericListDropdown(true);
                      }}
                      placeholder="জেনেরিক নাম লিখুন বা সিলেক্ট করুন..."
                      className="w-full pl-3 pr-8 py-2 text-sm text-white bg-[#0A1915] border border-emerald-800/60 rounded-lg focus:border-[#24CFA4] focus:outline-none placeholder-emerald-300/40"
                    />
                    <button
                      type="button"
                      onClick={() => setShowGenericListDropdown((v) => !v)}
                      className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-emerald-300/60 hover:text-white cursor-pointer"
                      title="জেনেরিক লিস্ট দেখুন"
                    >
                      <ChevronDown className="w-4 h-4" />
                    </button>
                  </div>

                  {showGenericListDropdown && (
                    <div className="absolute z-30 left-0 right-0 mt-1 bg-[#0A1915] border border-emerald-700/60 rounded-lg shadow-2xl max-h-52 overflow-y-auto divide-y divide-emerald-800/40">
                      <div className="px-2.5 py-1.5 bg-[#0E241E] text-[11px] font-semibold text-emerald-300/80 flex items-center justify-between sticky top-0">
                        <span>জেনেরিক লিস্ট ({BD_GENERICS_DIRECTORY.length}+ জেনেরিক)</span>
                        <button
                          type="button"
                          onClick={() => setShowGenericListDropdown(false)}
                          className="text-emerald-300 hover:text-white cursor-pointer"
                        >
                          বন্ধ ✕
                        </button>
                      </div>
                      {matchingGenerics.map((g) => (
                        <button
                          key={g.id}
                          type="button"
                          onClick={() => {
                            setGenericName(g.genericName);
                            setShowGenericListDropdown(false);
                          }}
                          className="w-full text-left px-3 py-2 text-xs hover:bg-[#153D32] flex items-center justify-between gap-2 cursor-pointer"
                        >
                          <div>
                            <div className="font-semibold text-white">{g.genericName}</div>
                            <div className="text-[11px] text-emerald-300/70">{g.therapeuticClass}</div>
                          </div>
                          <Check className="w-3.5 h-3.5 text-[#45EBBE] shrink-0 opacity-80" />
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {/* Row 2: Company Name (কোম্পানি * - Searchable & Selectable from 250+ Companies), Strength & Form */}
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                {/* Company Name Searchable + Selectable Combobox */}
                <div className="sm:col-span-6 relative">
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-xs font-semibold text-emerald-200 flex items-center gap-1">
                      <Building2 className="w-3.5 h-3.5 text-[#45EBBE]" />
                      কোম্পানি (Company Name) *
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        setShowCompanyListDropdown((v) => !v);
                        setShowBrandListDropdown(false);
                        setShowGenericListDropdown(false);
                      }}
                      className="text-[11px] font-semibold text-[#45EBBE] hover:underline flex items-center gap-0.5 cursor-pointer"
                    >
                      ২৫০+ কোম্পানি লিস্ট <ChevronDown className="w-3 h-3" />
                    </button>
                  </div>

                  <div className="relative">
                    <input
                      type="text"
                      required
                      value={companyName}
                      onFocus={() => {
                        setShowCompanyListDropdown(true);
                        setShowBrandListDropdown(false);
                        setShowGenericListDropdown(false);
                      }}
                      onChange={(e) => {
                        setCompanyName(e.target.value);
                        setShowCompanyListDropdown(true);
                      }}
                      placeholder="কোম্পানির নাম সার্চ বা সিলেক্ট করুন..."
                      className="w-full pl-3 pr-8 py-2 text-sm text-white bg-[#0A1915] border border-emerald-800/60 rounded-lg focus:border-[#24CFA4] focus:outline-none placeholder-emerald-300/40"
                    />
                    <button
                      type="button"
                      onClick={() => setShowCompanyListDropdown((v) => !v)}
                      className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-emerald-300/60 hover:text-white cursor-pointer"
                      title="২৫০+ কোম্পানির লিস্ট দেখুন"
                    >
                      <ChevronDown className="w-4 h-4" />
                    </button>
                  </div>

                  {showCompanyListDropdown && (
                    <div className="absolute z-30 left-0 right-0 mt-1 bg-[#0A1915] border border-emerald-700/60 rounded-lg shadow-2xl max-h-56 overflow-y-auto divide-y divide-emerald-800/40">
                      <div className="px-2.5 py-1.5 bg-[#0E241E] text-[11px] font-semibold text-emerald-300/80 flex items-center justify-between sticky top-0">
                        <span>কোম্পানি সিলেক্ট করুন ({matchingCompanies.length}টি কোম্পানি)</span>
                        <button
                          type="button"
                          onClick={() => setShowCompanyListDropdown(false)}
                          className="text-emerald-300 hover:text-white cursor-pointer"
                        >
                          বন্ধ ✕
                        </button>
                      </div>
                      {matchingCompanies.map((comp) => (
                        <button
                          key={comp}
                          type="button"
                          onClick={() => {
                            setCompanyName(comp);
                            setModalCompanyFilter(comp);
                            setShowCompanyListDropdown(false);
                          }}
                          className={`w-full text-left px-3 py-2 text-xs hover:bg-[#153D32] flex items-center justify-between cursor-pointer ${
                            companyName === comp ? 'bg-[#153D32] font-bold text-[#45EBBE]' : 'text-emerald-100'
                          }`}
                        >
                          <span>{comp}</span>
                          {companyName === comp && <Check className="w-3.5 h-3.5 text-[#45EBBE] shrink-0" />}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {/* Strength & Volume (mg / ml) */}
                <div className="sm:col-span-3">
                  <label className="block text-xs font-semibold text-emerald-200 mb-1">
                    মাত্রা / পরিমাণ (mg / ml) *
                  </label>
                  <input
                    type="text"
                    required
                    value={strength}
                    onChange={(e) => handleStrengthChangeWithProportionalPrice(e.target.value)}
                    placeholder="500 mg / 60 ml / 250 mg"
                    className="w-full px-3 py-2 text-sm text-white bg-[#0A1915] border border-emerald-800/60 rounded-lg focus:border-[#24CFA4] focus:outline-none"
                  />
                </div>

                {/* Dosage Form Selectable + Proportional Price Trigger */}
                <div className="sm:col-span-3">
                  <label className="block text-xs font-semibold text-emerald-200 mb-1">
                    ধরন (ফর্ম) *
                  </label>
                  <select
                    value={dosageForm}
                    onChange={(e) => handleDosageFormChange(e.target.value)}
                    className="w-full px-2.5 py-2 text-sm text-white bg-[#0A1915] border border-emerald-800/60 rounded-lg focus:border-[#24CFA4] focus:outline-none"
                  >
                    <option value="Tablet">Tab (Tablet - mg)</option>
                    <option value="Capsule">Cap (Capsule - mg)</option>
                    <option value="Syrup">Syp (Syrup - ml)</option>
                    <option value="Suspension">Susp (Suspension - ml)</option>
                    <option value="Suppository">Supp (Suppository - mg)</option>
                    <option value="Inhaler">Inhaler (mcg/puff)</option>
                    <option value="Sachet">Sachet (mg / g)</option>
                    <option value="Eye Drop">Eye Drop (চোখের ড্রপ - ml)</option>
                    <option value="Ear Drop">Ear Drop (কানের ড্রপ - ml)</option>
                    <option value="Nasal Drop">Nasal Drop (নাকের ড্রপ - ml)</option>
                    <option value="Drops">P-Drops (শিশুদের ড্রপ - ml)</option>
                    <option value="Injection">Inj (Injection - mg/ml)</option>
                    <option value="Gel">Gel / Cream (g / ml)</option>
                  </select>
                </div>
              </div>

              {/* Medicine-Specific Variants Selector */}
              <div className="p-3.5 bg-[#0E241E] border border-emerald-700/60 rounded-xl space-y-2">
                {brandFormAndStrengthVariants.length > 0 ? (
                  <div>
                    <div className="text-xs font-bold text-[#45EBBE] mb-2 flex flex-col sm:flex-row sm:items-center justify-between gap-1">
                      <span>
                        নির্বাচিত ওষুধ ({brandName})-এর উপলব্ধ সকল প্রকারভেদ ও মাত্রা ({brandFormAndStrengthVariants.length}টি প্রকার):
                      </span>
                      <span className="text-[11px] font-medium text-emerald-300/75">
                        যেকোনো প্রকারে ক্লিক করলে নাম, ফর্ম, মাত্রা ও দাম অটো-সেট হবে
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {brandFormAndStrengthVariants.map((v) => {
                        const vShort = getShortDosageForm(v.dosageForm);
                        const isSelected =
                          v.brandName.toLowerCase() === brandName.trim().toLowerCase() &&
                          vShort === getShortDosageForm(dosageForm) &&
                          v.strength.toLowerCase() === strength.trim().toLowerCase();
                        return (
                          <button
                            key={v.id}
                            type="button"
                            onClick={() => applyMedicineSelection(v)}
                            className={`px-3 py-1.5 text-xs font-mono tabular-nums rounded-lg border transition-all cursor-pointer flex items-center gap-1.5 ${
                              isSelected
                                ? 'bg-[#24CFA4] text-[#042A21] border-[#24CFA4] font-extrabold'
                                : 'bg-[#0A1915] text-emerald-100 border-emerald-800/60 hover:border-[#24CFA4] hover:bg-[#153D32]'
                            }`}
                          >
                            <span>{formatBrandVariantLabel(v, brandName)}</span>
                            <span
                              className={
                                isSelected ? 'text-[#042A21] font-extrabold' : 'text-[#45EBBE] font-bold'
                              }
                            >
                              — {canViewCostsAndProfit ? `ক্রয় ৳${getMedPurchasePrice(v).toFixed(2)} | ` : ''}বিক্রয় ৳{v.unitPrice.toFixed(2)}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ) : (
                  <div className="space-y-2">
                    <div className="text-[11px] font-semibold text-emerald-200">
                      নতুন কাস্টম ওষুধের ফর্ম ও মাত্রা নির্বাচন করুন:
                    </div>
                    <div className="flex flex-wrap gap-1">
                      {DOSAGE_FORM_OPTIONS.map((opt) => {
                        const active = getShortDosageForm(dosageForm) === opt.shortCode;
                        return (
                          <button
                            key={opt.value}
                            type="button"
                            onClick={() => handleDosageFormChange(opt.value)}
                            className={`px-2 py-1 text-[11px] font-medium rounded-lg border transition-colors cursor-pointer ${
                              active
                                ? 'bg-[#24CFA4] text-[#042A21] border-[#24CFA4] font-extrabold'
                                : 'bg-[#0A1915] text-emerald-200 border-emerald-800/60 hover:bg-[#153D32]'
                            }`}
                          >
                            {opt.labelBn}
                          </button>
                        );
                      })}
                    </div>
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {currentFormMeta.defaultStrengths.map((strOpt) => {
                        const active = strength.trim().toLowerCase() === strOpt.toLowerCase();
                        return (
                          <button
                            key={strOpt}
                            type="button"
                            onClick={() => handleStrengthChangeWithProportionalPrice(strOpt)}
                            className={`px-2 py-1 text-[11px] font-mono rounded-lg border transition-colors cursor-pointer ${
                              active
                                ? 'bg-[#24CFA4] text-[#042A21] border-[#24CFA4] font-extrabold'
                                : 'bg-[#0A1915] text-emerald-200 border-emerald-800/60 hover:border-[#24CFA4]'
                            }`}
                          >
                            {strOpt}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>

              <div className="p-3.5 bg-[#0E241E] border border-emerald-800/50 rounded-xl space-y-2.5">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <span className="text-xs font-bold text-white">
                    প্রোডাক্টের বিক্রয়, পাইকারি ও ক্রয় মূল্য (পরিবর্তনযোগ্য)
                  </span>
                  {canViewCostsAndProfit && (
                    <button
                      type="button"
                      onClick={() => {
                        const val = parseFloat(unitPrice) || 0;
                        if (val > 0) {
                          setPurchasePrice((val * 0.88).toFixed(2));
                        }
                      }}
                      className="text-[11px] font-semibold text-sky-300 hover:underline cursor-pointer"
                    >
                      বিক্রয় মূল্যের ৮৮% অটো-ক্রয়মূল্য বসাও
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  {canViewCostsAndProfit && (
                    <div>
                      <label className="block text-xs font-semibold text-sky-300 mb-1">
                        প্রতি {getUnitLabelForForm(dosageForm)} ক্রয় মূল্য (৳) *
                      </label>
                      <input
                        type="number"
                        step="any"
                        min="0"
                        required
                        value={purchasePrice}
                        onChange={(e) => setPurchasePrice(e.target.value)}
                        className="w-full px-3 py-2 text-sm font-mono tabular-nums font-bold text-sky-200 bg-[#0A1915] border border-sky-700/60 rounded-lg focus:border-sky-400 focus:outline-none"
                      />
                    </div>
                  )}
                  <div>
                    <label className="block text-xs font-semibold text-[#45EBBE] mb-1">
                      প্রতি {getUnitLabelForForm(dosageForm)} খুচরা MRP (৳) *
                    </label>
                    <input
                      type="number"
                      step="any"
                      min="0"
                      required
                      value={unitPrice}
                      onChange={(e) => {
                        setUnitPrice(e.target.value);
                        const val = parseFloat(e.target.value);
                        if (!Number.isNaN(val)) {
                          const mult = currentFormMeta.defaultUnitsPerStrip;
                          setStripPrice(formatCleanMoney(val * mult));
                        }
                      }}
                      className="w-full px-3 py-2 text-sm font-mono tabular-nums font-bold text-[#45EBBE] bg-[#0A1915] border border-emerald-700/60 rounded-lg focus:border-[#24CFA4] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-amber-300 mb-1">
                      পাইকারি দর / ইউনিট (৳)
                    </label>
                    <input
                      type="number"
                      step="any"
                      min="0"
                      value={wholesalePrice}
                      onChange={(e) => setWholesalePrice(e.target.value)}
                      className="w-full px-3 py-2 text-sm font-mono tabular-nums font-bold text-amber-200 bg-[#0A1915] border border-amber-700/60 rounded-lg focus:border-amber-400 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-emerald-200 mb-1">
                      প্রতি {currentFormMeta.packLabelBn} বিক্রয় (৳) *
                    </label>
                    <input
                      type="number"
                      step="any"
                      min="0"
                      required
                      value={stripPrice}
                      onChange={(e) => setStripPrice(e.target.value)}
                      className="w-full px-3 py-2 text-sm font-mono tabular-nums text-white bg-[#0A1915] border border-emerald-800/60 rounded-lg focus:border-[#24CFA4] focus:outline-none"
                    />
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-emerald-200 mb-1">
                    বর্তমান স্টক সংখ্যা ({getUnitLabelForForm(dosageForm)}) *
                  </label>
                  <input
                    type="number"
                    min="0"
                    required
                    value={stockQty}
                    onChange={(e) => setStockQty(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums text-white bg-[#0A1915] border border-emerald-800/60 rounded-lg focus:border-[#24CFA4] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-emerald-200 mb-1">
                    স্টক স্বল্পতা সতর্কতা সীমা ({getUnitLabelForForm(dosageForm)}) *
                  </label>
                  <input
                    type="number"
                    min="0"
                    required
                    value={minStockLevel}
                    onChange={(e) => setMinStockLevel(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums text-white bg-[#0A1915] border border-emerald-800/60 rounded-lg focus:border-[#24CFA4] focus:outline-none"
                  />
                </div>
              </div>

              {/* Live Proportional Stock Price Summary Card */}
              <div className="p-3 bg-[#0A1915] border border-emerald-800/60 text-white rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                <div>
                  <span className="text-emerald-300/75">নির্বাচিত ফর্ম ও মাত্রা:</span>{' '}
                  <strong className="text-[#45EBBE] font-mono">
                    {brandName || 'ওষুধ'} ({getShortDosageForm(dosageForm)} — {strength})
                  </strong>
                  <div className="text-[11px] text-emerald-300/65 mt-0.5 font-mono tabular-nums">
                    প্রতি {getUnitLabelForForm(dosageForm)} বিক্রয়: ৳{(parseFloat(unitPrice) || 0).toFixed(2)} {canViewCostsAndProfit ? `· ক্রয়: ৳${(parseFloat(purchasePrice) || 0).toFixed(2)} ` : ''}· স্টক: {parseInt(stockQty, 10) || 0} {getUnitLabelForForm(dosageForm)}
                  </div>
                </div>
                <div className="sm:text-right font-mono tabular-nums">
                  <div className="text-sm font-bold text-[#45EBBE]">
                    মোট স্টক বিক্রয়মূল্য: ৳{((parseInt(stockQty, 10) || 0) * (parseFloat(unitPrice) || 0)).toLocaleString('en-BD', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </div>
                  {canViewCostsAndProfit && (
                    <div className="text-[11px] text-emerald-200/80">
                      মোট ক্রয়মূল্য: ৳{((parseInt(stockQty, 10) || 0) * (parseFloat(purchasePrice) || 0)).toLocaleString('en-BD', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                    </div>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-emerald-200 mb-1">
                    ব্যাচ নম্বর (Batch No) *
                  </label>
                  <input
                    type="text"
                    required
                    value={batchNo}
                    onChange={(e) => setBatchNo(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono text-white bg-[#0A1915] border border-emerald-800/60 rounded-lg focus:border-[#24CFA4] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-emerald-200 mb-1">
                    মেয়াদ উত্তীর্ণের তারিখ *
                  </label>
                  <input
                    type="date"
                    required
                    value={expiryDate}
                    onChange={(e) => setExpiryDate(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono text-white bg-[#0A1915] border border-emerald-800/60 rounded-lg focus:border-[#24CFA4] focus:outline-none [color-scheme:dark]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-emerald-200 mb-1">
                    তাক / র‍্যাক লোকেশন *
                  </label>
                  <input
                    type="text"
                    required
                    value={shelfLocation}
                    onChange={(e) => setShelfLocation(e.target.value)}
                    placeholder="Rack A-1"
                    className="w-full px-3 py-2 text-sm text-white bg-[#0A1915] border border-emerald-800/60 rounded-lg focus:border-[#24CFA4] focus:outline-none placeholder-emerald-300/40"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-emerald-200 mb-1">
                  বারকোড / EAN (POS স্ক্যানার দিয়ে দ্রুত বিক্রির জন্য)
                </label>
                <input
                  type="text"
                  data-barcode-input="1"
                  value={barcode}
                  onChange={(e) => setBarcode(e.target.value)}
                  placeholder="বারকোড স্ক্যান করুন বা নম্বর লিখুন (ঐচ্ছিক)"
                  className="w-full px-3 py-2 text-sm font-mono text-white bg-[#0A1915] border border-emerald-800/60 rounded-lg focus:border-[#24CFA4] focus:outline-none placeholder-emerald-300/40"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-emerald-800/50">
                <button
                  type="button"
                  onClick={closeEditModalSafely}
                  className="px-4 py-2 text-xs font-semibold text-emerald-100 bg-[#0E241E] hover:bg-[#153D32] border border-emerald-800/60 rounded-xl cursor-pointer"
                >
                  বাতিল
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 text-xs font-extrabold text-[#042A21] bg-[#24CFA4] hover:bg-[#1EC097] rounded-xl cursor-pointer disabled:opacity-50"
                >
                  {saving ? 'সংরক্ষণ হচ্ছে...' : 'স্টক সংরক্ষণ করুন'}
                </button>
              </div>
            </form>
          </div>
        </div>,
        document.body
      )}

      {/* Quick Stock / Purchase Price / Selling Price Increase & Decrease Modal */}
      {quickAdjustItem && typeof document !== 'undefined' && (() => {
        const unitLbl = getUnitLabelForForm(quickAdjustItem.dosageForm);
        const isStockField = quickAdjustField === 'stockQty';
        const isPurchaseField = quickAdjustField === 'purchasePrice';
        const fieldTitle = isStockField
          ? 'স্টক বাড়ান / কমান'
          : isPurchaseField
          ? 'ক্রয় মূল্য বাড়ান / কমান'
          : 'বিক্রয় মূল্য (MRP) বাড়ান / কমান';

        const currentVal = isStockField
          ? quickAdjustItem.stockQty
          : isPurchaseField
          ? quickAdjustItem.purchasePrice
          : quickAdjustItem.unitPrice;

        const rawParsed = Math.max(0, parseFloat(quickAdjustAmountStr) || 0);
        const parsedVal = isStockField ? Math.floor(rawParsed) : Number(rawParsed.toFixed(2));

        const nextPreviewRaw =
          quickAdjustMode === 'add'
            ? currentVal + parsedVal
            : quickAdjustMode === 'sub'
            ? Math.max(0, currentVal - parsedVal)
            : parsedVal;

        const nextVal = isStockField
          ? Math.max(0, Math.round(nextPreviewRaw))
          : Number(Math.max(0, nextPreviewRaw).toFixed(2));
        const delta = isStockField
          ? nextVal - currentVal
          : Number((nextVal - currentVal).toFixed(2));

        const presetValues = isStockField ? [1, 10, 50, 100] : [0.5, 1, 5, 10];
        const formatVal = (val: number) =>
          isStockField ? `${val} ${unitLbl}` : `৳${val.toFixed(2)}`;

        return createPortal(
          <div
            className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto overscroll-contain"
            onClick={closeQuickAdjustSafely}
          >
            <div
              className="bg-[#112620] border border-emerald-800/60 rounded-2xl max-w-md w-full p-4 sm:p-5 shadow-2xl space-y-3.5 max-h-[90dvh] overflow-y-auto my-auto"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-start justify-between gap-2 pb-2.5 border-b border-emerald-800/50">
                <div className="min-w-0">
                  <h3 className="text-sm font-bold text-white flex items-center gap-2">
                    <PackagePlus className="w-4 h-4 text-[#45EBBE] shrink-0" />
                    <span>{fieldTitle}</span>
                  </h3>
                  <p className="text-xs text-emerald-200/80 mt-0.5 truncate">
                    {quickAdjustItem.brandName} {quickAdjustItem.strength} · বর্তমান:{' '}
                    <span className="font-mono font-bold text-[#45EBBE]">
                      {formatVal(currentVal)}
                    </span>
                  </p>
                </div>
                <button
                  type="button"
                  disabled={quickAdjustSaving}
                  onClick={closeQuickAdjustSafely}
                  className="p-1 text-emerald-300/70 hover:text-white rounded cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Field Switcher Tabs */}
              <div className="grid grid-cols-3 gap-1 bg-[#0A1915] p-1 rounded-xl border border-emerald-800/50 text-[11px]">
                {canViewCostsAndProfit && (
                  <button
                    type="button"
                    onClick={() => switchQuickAdjustField(quickAdjustItem, 'purchasePrice')}
                    className={`py-1.5 px-2 rounded-lg font-bold cursor-pointer transition-colors ${
                      quickAdjustField === 'purchasePrice'
                        ? 'bg-sky-600 text-white'
                        : 'text-sky-200/80 hover:text-white'
                    }`}
                  >
                    ক্রয় মূল্য
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => switchQuickAdjustField(quickAdjustItem, 'unitPrice')}
                  className={`py-1.5 px-2 rounded-lg font-bold cursor-pointer transition-colors ${
                    quickAdjustField === 'unitPrice'
                      ? 'bg-[#24CFA4] text-[#042A21]'
                      : 'text-emerald-200/80 hover:text-white'
                  } ${!canViewCostsAndProfit ? 'col-span-2' : ''}`}
                >
                  বিক্রয় MRP
                </button>
                <button
                  type="button"
                  onClick={() => switchQuickAdjustField(quickAdjustItem, 'stockQty')}
                  className={`py-1.5 px-2 rounded-lg font-bold cursor-pointer transition-colors ${
                    quickAdjustField === 'stockQty'
                      ? 'bg-amber-500 text-[#042A21]'
                      : 'text-amber-200/80 hover:text-white'
                  }`}
                >
                  স্টক
                </button>
              </div>

              {/* Mode Selector */}
              <div className="grid grid-cols-3 gap-1.5 bg-[#0A1915] p-1 rounded-xl border border-emerald-800/50 text-xs">
                <button
                  type="button"
                  onClick={() => {
                    setQuickAdjustMode('add');
                    if (quickAdjustMode === 'set') setQuickAdjustAmountStr(isStockField ? '100' : '1');
                  }}
                  className={`py-2 px-2 rounded-lg font-bold flex items-center justify-center gap-1 cursor-pointer transition-colors ${
                    quickAdjustMode === 'add'
                      ? 'bg-[#24CFA4] text-[#042A21]'
                      : 'text-emerald-200/80 hover:text-white'
                  }`}
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>বাড়ান (+)</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setQuickAdjustMode('sub');
                    if (quickAdjustMode === 'set') setQuickAdjustAmountStr(isStockField ? '10' : '1');
                  }}
                  className={`py-2 px-2 rounded-lg font-bold flex items-center justify-center gap-1 cursor-pointer transition-colors ${
                    quickAdjustMode === 'sub'
                      ? 'bg-rose-500 text-white'
                      : 'text-rose-200/80 hover:text-white'
                  }`}
                >
                  <Minus className="w-3.5 h-3.5" />
                  <span>কমান (-)</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setQuickAdjustMode('set');
                    setQuickAdjustAmountStr(isStockField ? String(currentVal) : currentVal.toFixed(2));
                  }}
                  className={`py-2 px-2 rounded-lg font-bold cursor-pointer transition-colors ${
                    quickAdjustMode === 'set'
                      ? 'bg-sky-500 text-white'
                      : 'text-sky-200/80 hover:text-white'
                  }`}
                >
                  মোট সেট
                </button>
              </div>

              {/* Quick Presets for Increase & Decrease */}
              <div className="space-y-2">
                <div className="grid grid-cols-4 gap-1.5">
                  {presetValues.map((val) => (
                    <button
                      key={`add-${val}`}
                      type="button"
                      onClick={() => {
                        setQuickAdjustMode('add');
                        setQuickAdjustAmountStr(String(val));
                      }}
                      className={`py-1.5 text-xs font-mono font-bold rounded-lg border cursor-pointer transition-colors ${
                        quickAdjustMode === 'add' && quickAdjustAmountStr === String(val)
                          ? 'bg-[#24CFA4] text-[#042A21] border-[#24CFA4]'
                          : 'bg-[#0E241E] hover:bg-[#153D32] text-[#45EBBE] border-emerald-700/60'
                      }`}
                    >
                      +{isStockField ? val : `৳${val}`}
                    </button>
                  ))}
                </div>
                <div className="grid grid-cols-4 gap-1.5">
                  {presetValues.map((val) => (
                    <button
                      key={`sub-${val}`}
                      type="button"
                      onClick={() => {
                        setQuickAdjustMode('sub');
                        setQuickAdjustAmountStr(String(val));
                      }}
                      className={`py-1.5 text-xs font-mono font-bold rounded-lg border cursor-pointer transition-colors ${
                        quickAdjustMode === 'sub' && quickAdjustAmountStr === String(val)
                          ? 'bg-rose-500 text-white border-rose-500'
                          : 'bg-rose-950/40 hover:bg-rose-950/70 text-rose-300 border-rose-800/60'
                      }`}
                    >
                      -{isStockField ? val : `৳${val}`}
                    </button>
                  ))}
                </div>
              </div>

              {/* Amount Input + Stepper */}
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (quickAdjustSaving) return;
                  const targetId = quickAdjustItem.id;
                  if (delta === 0) {
                    setQuickAdjustItem(null);
                    restoreRowScrollAnchor(targetId, false);
                    return;
                  }
                  setQuickAdjustSaving(true);
                  try {
                    setRecentlyAdjustedIds((prev) => ({ ...prev, [targetId]: true }));
                    if (isStockField) {
                      await onQuickRestock(quickAdjustItem, delta);
                    } else {
                      const nextPurchasePrice = isPurchaseField ? nextVal : quickAdjustItem.purchasePrice;
                      const nextUnitPrice = !isPurchaseField ? nextVal : quickAdjustItem.unitPrice;
                      let nextStripPrice = quickAdjustItem.stripPrice;
                      let nextWholesalePrice = quickAdjustItem.wholesalePrice;
                      if (!isPurchaseField) {
                        if (quickAdjustItem.unitPrice > 0 && quickAdjustItem.stripPrice > 0) {
                          const stripRatio = quickAdjustItem.stripPrice / quickAdjustItem.unitPrice;
                          nextStripPrice = Number((nextUnitPrice * stripRatio).toFixed(2));
                        } else {
                          nextStripPrice = nextUnitPrice;
                        }
                        if (quickAdjustItem.unitPrice > 0 && typeof quickAdjustItem.wholesalePrice === 'number' && quickAdjustItem.wholesalePrice > 0) {
                          const wsRatio = quickAdjustItem.wholesalePrice / quickAdjustItem.unitPrice;
                          nextWholesalePrice = Number((nextUnitPrice * wsRatio).toFixed(2));
                        }
                      }
                      await onSaveInventoryItem(
                        {
                          medicineId: quickAdjustItem.medicineId,
                          brandName: quickAdjustItem.brandName,
                          genericName: quickAdjustItem.genericName,
                          companyName: quickAdjustItem.companyName,
                          strength: quickAdjustItem.strength,
                          dosageForm: quickAdjustItem.dosageForm,
                          packSize: quickAdjustItem.packSize,
                          ...(typeof quickAdjustItem.unitsPerStrip === 'number' && quickAdjustItem.unitsPerStrip > 0
                            ? { unitsPerStrip: quickAdjustItem.unitsPerStrip }
                            : {}),
                          ...(typeof quickAdjustItem.unitsPerBox === 'number' && quickAdjustItem.unitsPerBox > 0
                            ? { unitsPerBox: quickAdjustItem.unitsPerBox }
                            : {}),
                          ...(typeof quickAdjustItem.unitsPerCarton === 'number' && quickAdjustItem.unitsPerCarton > 0
                            ? { unitsPerCarton: quickAdjustItem.unitsPerCarton }
                            : {}),
                          purchasePrice: nextPurchasePrice,
                          unitPrice: nextUnitPrice,
                          ...(typeof nextWholesalePrice === 'number' && nextWholesalePrice > 0
                            ? { wholesalePrice: nextWholesalePrice }
                            : {}),
                          stripPrice: nextStripPrice,
                          stockQty: quickAdjustItem.stockQty,
                          minStockLevel: quickAdjustItem.minStockLevel,
                          batchNo: quickAdjustItem.batchNo,
                          expiryDate: quickAdjustItem.expiryDate,
                          shelfLocation: quickAdjustItem.shelfLocation,
                          ...(quickAdjustItem.barcode ? { barcode: quickAdjustItem.barcode } : {}),
                        },
                        quickAdjustItem.id.startsWith('inv-') ? undefined : quickAdjustItem.id
                      );
                    }
                    setQuickAdjustItem(null);
                    restoreRowScrollAnchor(targetId, true);
                  } finally {
                    setQuickAdjustSaving(false);
                  }
                }}
                className="space-y-3"
              >
                <div>
                  <label className="block text-xs font-semibold text-emerald-200 mb-1">
                    {isStockField
                      ? quickAdjustMode === 'add'
                        ? `কত ${unitLbl} যোগ করবেন?`
                        : quickAdjustMode === 'sub'
                        ? `কত ${unitLbl} কমাবেন?`
                        : `নতুন মোট স্টক (${unitLbl})`
                      : quickAdjustMode === 'add'
                      ? 'কত টাকা (৳) বাড়াবেন?'
                      : quickAdjustMode === 'sub'
                      ? 'কত টাকা (৳) কমাবেন?'
                      : `নতুন ${isPurchaseField ? 'ক্রয় মূল্য' : 'বিক্রয় MRP'} (৳)`}
                  </label>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        const step = 1;
                        const nextInput = Math.max(0, parsedVal - step);
                        setQuickAdjustAmountStr(isStockField ? String(nextInput) : String(Number(nextInput.toFixed(2))));
                      }}
                      className="px-3 py-2 bg-[#0A1915] hover:bg-[#153D32] border border-emerald-800/60 rounded-lg text-white cursor-pointer"
                    >
                      <Minus className="w-4 h-4" />
                    </button>
                    <input
                      type="number"
                      min="0"
                      step={isStockField ? '1' : 'any'}
                      value={quickAdjustAmountStr}
                      onChange={(e) => setQuickAdjustAmountStr(e.target.value)}
                      className="flex-1 px-3 py-2 text-center font-mono text-base font-bold text-white bg-[#0A1915] border border-emerald-800/60 rounded-lg focus:border-[#24CFA4] focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        const step = 1;
                        const nextInput = parsedVal + step;
                        setQuickAdjustAmountStr(isStockField ? String(nextInput) : String(Number(nextInput.toFixed(2))));
                      }}
                      className="px-3 py-2 bg-[#0A1915] hover:bg-[#153D32] border border-emerald-800/60 rounded-lg text-white cursor-pointer"
                    >
                      <Plus className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {/* Live Calculation Summary */}
                <div className="p-3 bg-[#0A1915] border border-emerald-800/60 rounded-xl flex items-center justify-between text-xs font-mono tabular-nums">
                  <span className="text-emerald-200/80">
                    {isStockField
                      ? `${currentVal} ${delta >= 0 ? `+ ${delta}` : `- ${Math.abs(delta)}`}`
                      : `৳${currentVal.toFixed(2)} ${delta >= 0 ? `+ ৳${delta.toFixed(2)}` : `- ৳${Math.abs(delta).toFixed(2)}`}`}
                  </span>
                  <span
                    className={`text-sm font-extrabold ${
                      delta > 0
                        ? 'text-[#45EBBE]'
                        : delta < 0
                        ? 'text-rose-400'
                        : 'text-emerald-200'
                    }`}
                  >
                    নতুন {isStockField ? 'স্টক' : 'মূল্য'}: {formatVal(nextVal)}
                  </span>
                </div>

                <div className="flex items-center justify-end gap-2 pt-1">
                  <button
                    type="button"
                    disabled={quickAdjustSaving}
                    onClick={closeQuickAdjustSafely}
                    className="px-4 py-2 text-xs font-semibold text-emerald-100 bg-[#0E241E] hover:bg-[#153D32] border border-emerald-800/60 rounded-xl cursor-pointer"
                  >
                    বাতিল
                  </button>
                  <button
                    type="submit"
                    disabled={quickAdjustSaving}
                    className={`px-5 py-2 text-xs font-extrabold rounded-xl cursor-pointer disabled:opacity-50 ${
                      delta < 0
                        ? 'bg-rose-500 hover:bg-rose-400 text-white'
                        : 'bg-[#24CFA4] hover:bg-[#1EC097] text-[#042A21]'
                    }`}
                  >
                    {quickAdjustSaving
                      ? 'আপডেট হচ্ছে...'
                      : delta < 0
                      ? 'কমানো নিশ্চিত করুন'
                      : delta > 0
                      ? 'বাড়ানো নিশ্চিত করুন'
                      : 'ঠিক আছে'}
                  </button>
                </div>
              </form>
            </div>
          </div>,
          document.body
        );
      })()}

      {/* Packaging Size Configurator Modal (প্যাক সাইজ, পাতা সাইজ, বক্স সাইজ, কার্টুন সাইজ) */}
      {packagingEditItem && typeof document !== 'undefined' && (() => {
        const unitLbl = getUnitLabelForForm(packagingEditItem.dosageForm);
        const stripSize = Math.max(1, parseInt(pkgStripSizeStr, 10) || 1);
        const boxSize = Math.max(1, parseInt(pkgBoxSizeStr, 10) || 1);
        const cartonSize = Math.max(1, parseInt(pkgCartonSizeStr, 10) || 1);
        const stripsInBox = stripSize > 0 ? Number((boxSize / stripSize).toFixed(1)) : 0;
        const boxesInCarton = boxSize > 0 ? Number((cartonSize / boxSize).toFixed(1)) : 0;

        const applyAutoPackFormat = (nextStrip = stripSize, nextBox = boxSize) => {
          if (nextBox > nextStrip && nextBox % nextStrip === 0) {
            const count = nextBox / nextStrip;
            setPkgPackSizeStr(`${count} × ${nextStrip} (${nextBox} pcs)`);
          } else {
            setPkgPackSizeStr(`${nextBox} pcs`);
          }
        };

        return createPortal(
          <div
            className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto overscroll-contain"
            onClick={closePackagingModalSafely}
          >
            <div
              className="bg-[#112620] border border-emerald-800/60 rounded-2xl max-w-lg w-full p-4 sm:p-5 shadow-2xl space-y-4 my-auto max-h-[90dvh] overflow-y-auto"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-start justify-between gap-2 pb-2.5 border-b border-emerald-800/50">
                <div className="min-w-0">
                  <h3 className="text-sm font-bold text-white flex items-center gap-2">
                    <Package className="w-4 h-4 text-[#45EBBE] shrink-0" />
                    <span>প্যাক, পাতা, বক্স ও কার্টুন সাইজ সেটিংস</span>
                  </h3>
                  <p className="text-xs text-emerald-200/85 mt-0.5 truncate">
                    {packagingEditItem.brandName} · {getShortDosageForm(packagingEditItem.dosageForm)} {packagingEditItem.strength} ({packagingEditItem.companyName})
                  </p>
                </div>
                <button
                  type="button"
                  disabled={pkgSaving}
                  onClick={closePackagingModalSafely}
                  className="p-1 text-emerald-300/70 hover:text-white rounded cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (pkgSaving) return;
                  const targetId = packagingEditItem.id;
                  const cleanPack = pkgPackSizeStr.trim() || packagingEditItem.packSize || '10 × 10 (100 pcs)';
                  const nextStripPrice =
                    packagingEditItem.unitPrice > 0
                      ? Number((packagingEditItem.unitPrice * stripSize).toFixed(2))
                      : packagingEditItem.stripPrice;

                  setPkgSaving(true);
                  try {
                    setRecentlyAdjustedIds((prev) => ({ ...prev, [targetId]: true }));
                    await onSaveInventoryItem(
                      {
                        medicineId: packagingEditItem.medicineId,
                        brandName: packagingEditItem.brandName,
                        genericName: packagingEditItem.genericName,
                        companyName: packagingEditItem.companyName,
                        strength: packagingEditItem.strength,
                        dosageForm: packagingEditItem.dosageForm,
                        packSize: cleanPack,
                        unitsPerStrip: stripSize,
                        unitsPerBox: boxSize,
                        unitsPerCarton: cartonSize,
                        purchasePrice: packagingEditItem.purchasePrice,
                        unitPrice: packagingEditItem.unitPrice,
                        ...(typeof packagingEditItem.wholesalePrice === 'number' && packagingEditItem.wholesalePrice > 0
                          ? { wholesalePrice: packagingEditItem.wholesalePrice }
                          : {}),
                        stripPrice: nextStripPrice,
                        stockQty: packagingEditItem.stockQty,
                        minStockLevel: packagingEditItem.minStockLevel,
                        batchNo: packagingEditItem.batchNo,
                        expiryDate: packagingEditItem.expiryDate,
                        shelfLocation: packagingEditItem.shelfLocation,
                        ...(packagingEditItem.barcode ? { barcode: packagingEditItem.barcode } : {}),
                      },
                      packagingEditItem.id.startsWith('inv-') ? undefined : packagingEditItem.id
                    );
                    setPackagingEditItem(null);
                    restoreRowScrollAnchor(targetId, true);
                  } finally {
                    setPkgSaving(false);
                  }
                }}
                className="space-y-3.5"
              >
                {/* 1. প্যাক সাইজ (Pack Size) */}
                <div className="p-3 bg-[#0A1915] border border-emerald-800/50 rounded-xl space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-xs font-bold text-[#45EBBE]">
                      ১. প্যাক সাইজ (Pack Size Label) *
                    </label>
                    <button
                      type="button"
                      onClick={() => applyAutoPackFormat(stripSize, boxSize)}
                      className="text-[11px] font-semibold text-sky-300 hover:underline cursor-pointer"
                    >
                      পাতা × বক্স অনুযায়ী লিখুন
                    </button>
                  </div>
                  <input
                    type="text"
                    required
                    value={pkgPackSizeStr}
                    onChange={(e) => setPkgPackSizeStr(e.target.value)}
                    placeholder="যেমন: 10 × 10 (100 pcs) বা 100 ml"
                    className="w-full px-3 py-2 text-sm font-mono font-bold text-white bg-[#0E241E] border border-emerald-800/60 rounded-lg focus:border-[#24CFA4] focus:outline-none"
                  />
                  <div className="flex flex-wrap gap-1.5">
                    {['10 × 10 (100 pcs)', '10 × 6 (60 pcs)', '5 × 10 (50 pcs)', '3 × 10 (30 pcs)', '100 ml', '60 ml', '1 × 1'].map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setPkgPackSizeStr(preset)}
                        className={`px-2 py-0.5 text-[11px] font-mono rounded-md border cursor-pointer transition-colors ${
                          pkgPackSizeStr === preset
                            ? 'bg-[#24CFA4] text-[#042A21] border-[#24CFA4] font-bold'
                            : 'bg-[#0E241E] text-emerald-200/80 border-emerald-800/60 hover:border-[#24CFA4]'
                        }`}
                      >
                        {preset}
                      </button>
                    ))}
                  </div>
                </div>

                {/* 2. পাতা সাইজ (Strip Size) */}
                <div className="p-3 bg-[#0A1915] border border-emerald-800/50 rounded-xl space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-xs font-bold text-sky-300">
                      ২. পাতা সাইজ (প্রতি পাতায় {unitLbl} সংখ্যা) *
                    </label>
                    <span className="text-[11px] font-mono text-emerald-300/75">
                      ১ পাতা = {stripSize} {unitLbl}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setPkgStripSizeStr(String(Math.max(1, stripSize - 1)))}
                      className="px-2.5 py-1.5 bg-[#0E241E] hover:bg-[#153D32] border border-emerald-800/60 rounded-lg text-white cursor-pointer"
                    >
                      <Minus className="w-3.5 h-3.5" />
                    </button>
                    <input
                      type="number"
                      min="1"
                      required
                      value={pkgStripSizeStr}
                      onChange={(e) => setPkgStripSizeStr(e.target.value)}
                      className="flex-1 px-3 py-1.5 text-center font-mono text-sm font-bold text-white bg-[#0E241E] border border-emerald-800/60 rounded-lg focus:border-sky-400 focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setPkgStripSizeStr(String(stripSize + 1))}
                      className="px-2.5 py-1.5 bg-[#0E241E] hover:bg-[#153D32] border border-emerald-800/60 rounded-lg text-white cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {[1, 2, 4, 6, 8, 10, 12, 14, 15, 20].map((v) => (
                      <button
                        key={`strip-${v}`}
                        type="button"
                        onClick={() => setPkgStripSizeStr(String(v))}
                        className={`px-2 py-0.5 text-[11px] font-mono rounded-md border cursor-pointer transition-colors ${
                          stripSize === v
                            ? 'bg-sky-500 text-white border-sky-500 font-bold'
                            : 'bg-[#0E241E] text-sky-200/80 border-emerald-800/60 hover:border-sky-400'
                        }`}
                      >
                        {v}
                      </button>
                    ))}
                  </div>
                </div>

                {/* 3. বক্স সাইজ (Box Size) */}
                <div className="p-3 bg-[#0A1915] border border-emerald-800/50 rounded-xl space-y-2">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <label className="text-xs font-bold text-amber-300">
                      ৩. বক্স সাইজ (প্রতি বক্সে মোট {unitLbl} সংখ্যা) *
                    </label>
                    <span className="text-[11px] font-mono text-amber-200/80">
                      ১ বক্স = {stripsInBox} পাতা ({boxSize} {unitLbl})
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setPkgBoxSizeStr(String(Math.max(1, boxSize - stripSize)))}
                      className="px-2.5 py-1.5 bg-[#0E241E] hover:bg-[#153D32] border border-emerald-800/60 rounded-lg text-white cursor-pointer"
                      title={`-${stripSize} (১ পাতা)`}
                    >
                      <Minus className="w-3.5 h-3.5" />
                    </button>
                    <input
                      type="number"
                      min="1"
                      required
                      value={pkgBoxSizeStr}
                      onChange={(e) => setPkgBoxSizeStr(e.target.value)}
                      className="flex-1 px-3 py-1.5 text-center font-mono text-sm font-bold text-white bg-[#0E241E] border border-emerald-800/60 rounded-lg focus:border-amber-400 focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setPkgBoxSizeStr(String(boxSize + stripSize))}
                      className="px-2.5 py-1.5 bg-[#0E241E] hover:bg-[#153D32] border border-emerald-800/60 rounded-lg text-white cursor-pointer"
                      title={`+${stripSize} (১ পাতা)`}
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {[3, 5, 10].map((mult) => {
                      const val = stripSize * mult;
                      return (
                        <button
                          key={`box-mult-${mult}`}
                          type="button"
                          onClick={() => setPkgBoxSizeStr(String(val))}
                          className={`px-2 py-0.5 text-[11px] font-mono rounded-md border cursor-pointer transition-colors ${
                            boxSize === val
                              ? 'bg-amber-500 text-[#042A21] border-amber-500 font-bold'
                              : 'bg-amber-950/40 text-amber-200 border-amber-800/60 hover:border-amber-400'
                          }`}
                        >
                          {mult} পাতা ({val})
                        </button>
                      );
                    })}
                    {[12, 24, 30, 50, 60, 100, 200, 500].map((v) => (
                      <button
                        key={`box-val-${v}`}
                        type="button"
                        onClick={() => setPkgBoxSizeStr(String(v))}
                        className={`px-2 py-0.5 text-[11px] font-mono rounded-md border cursor-pointer transition-colors ${
                          boxSize === v
                            ? 'bg-amber-500 text-[#042A21] border-amber-500 font-bold'
                            : 'bg-[#0E241E] text-emerald-200/80 border-emerald-800/60 hover:border-amber-400'
                        }`}
                      >
                        {v}
                      </button>
                    ))}
                  </div>
                </div>

                {/* 4. কার্টুন সাইজ (Carton Size) */}
                <div className="p-3 bg-[#0A1915] border border-emerald-800/50 rounded-xl space-y-2">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <label className="text-xs font-bold text-purple-300">
                      ৪. কার্টুন সাইজ (প্রতি কার্টুনে মোট {unitLbl} সংখ্যা) *
                    </label>
                    <span className="text-[11px] font-mono text-purple-200/80">
                      ১ কার্টুন = {boxesInCarton} বক্স ({cartonSize} {unitLbl})
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setPkgCartonSizeStr(String(Math.max(1, cartonSize - boxSize)))}
                      className="px-2.5 py-1.5 bg-[#0E241E] hover:bg-[#153D32] border border-emerald-800/60 rounded-lg text-white cursor-pointer"
                      title={`-${boxSize} (১ বক্স)`}
                    >
                      <Minus className="w-3.5 h-3.5" />
                    </button>
                    <input
                      type="number"
                      min="1"
                      required
                      value={pkgCartonSizeStr}
                      onChange={(e) => setPkgCartonSizeStr(e.target.value)}
                      className="flex-1 px-3 py-1.5 text-center font-mono text-sm font-bold text-white bg-[#0E241E] border border-emerald-800/60 rounded-lg focus:border-purple-400 focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setPkgCartonSizeStr(String(cartonSize + boxSize))}
                      className="px-2.5 py-1.5 bg-[#0E241E] hover:bg-[#153D32] border border-emerald-800/60 rounded-lg text-white cursor-pointer"
                      title={`+${boxSize} (১ বক্স)`}
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {[10, 12, 20, 24].map((mult) => {
                      const val = boxSize * mult;
                      return (
                        <button
                          key={`ctn-mult-${mult}`}
                          type="button"
                          onClick={() => setPkgCartonSizeStr(String(val))}
                          className={`px-2 py-0.5 text-[11px] font-mono rounded-md border cursor-pointer transition-colors ${
                            cartonSize === val
                              ? 'bg-purple-500 text-white border-purple-500 font-bold'
                              : 'bg-purple-950/40 text-purple-200 border-purple-800/60 hover:border-purple-400'
                          }`}
                        >
                          {mult} বক্স ({val})
                        </button>
                      );
                    })}
                    {[48, 100, 500, 1000, 1200, 2400].map((v) => (
                      <button
                        key={`ctn-val-${v}`}
                        type="button"
                        onClick={() => setPkgCartonSizeStr(String(v))}
                        className={`px-2 py-0.5 text-[11px] font-mono rounded-md border cursor-pointer transition-colors ${
                          cartonSize === v
                            ? 'bg-purple-500 text-white border-purple-500 font-bold'
                            : 'bg-[#0E241E] text-emerald-200/80 border-emerald-800/60 hover:border-purple-400'
                        }`}
                      >
                        {v}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Live Price Breakdown by Strip / Box / Carton */}
                <div className="p-3 bg-[#0E241E] border border-emerald-800/60 rounded-xl grid grid-cols-3 gap-2 text-center font-mono tabular-nums text-[11px]">
                  <div>
                    <div className="text-sky-300 font-bold">১ পাতা ({stripSize} {unitLbl})</div>
                    <div className="text-white font-bold">বিক্রয়: ৳{(packagingEditItem.unitPrice * stripSize).toFixed(2)}</div>
                    {canViewCostsAndProfit && (
                      <div className="text-emerald-300/70">ক্রয়: ৳{(packagingEditItem.purchasePrice * stripSize).toFixed(2)}</div>
                    )}
                  </div>
                  <div>
                    <div className="text-amber-300 font-bold">১ বক্স ({boxSize} {unitLbl})</div>
                    <div className="text-white font-bold">বিক্রয়: ৳{(packagingEditItem.unitPrice * boxSize).toFixed(2)}</div>
                    {canViewCostsAndProfit && (
                      <div className="text-emerald-300/70">ক্রয়: ৳{(packagingEditItem.purchasePrice * boxSize).toFixed(2)}</div>
                    )}
                  </div>
                  <div>
                    <div className="text-purple-300 font-bold">১ কার্টুন ({cartonSize} {unitLbl})</div>
                    <div className="text-white font-bold">বিক্রয়: ৳{(packagingEditItem.unitPrice * cartonSize).toFixed(2)}</div>
                    {canViewCostsAndProfit && (
                      <div className="text-emerald-300/70">ক্রয়: ৳{(packagingEditItem.purchasePrice * cartonSize).toFixed(2)}</div>
                    )}
                  </div>
                </div>

                <div className="flex items-center justify-end gap-2 pt-1">
                  <button
                    type="button"
                    disabled={pkgSaving}
                    onClick={closePackagingModalSafely}
                    className="px-4 py-2 text-xs font-semibold text-emerald-100 bg-[#0E241E] hover:bg-[#153D32] border border-emerald-800/60 rounded-xl cursor-pointer"
                  >
                    বাতিল
                  </button>
                  <button
                    type="submit"
                    disabled={pkgSaving}
                    className="px-5 py-2 text-xs font-extrabold text-[#042A21] bg-[#24CFA4] hover:bg-[#1EC097] rounded-xl cursor-pointer disabled:opacity-50"
                  >
                    {pkgSaving ? 'সংরক্ষণ হচ্ছে...' : 'সাইজ সংরক্ষণ করুন'}
                  </button>
                </div>
              </form>
            </div>
          </div>,
          document.body
        );
      })()}
    </div>
  );
};
