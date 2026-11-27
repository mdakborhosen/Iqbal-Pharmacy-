import React, { useDeferredValue, useEffect, useMemo, useState } from 'react';
import {
  ArrowRightLeft,
  Bell,
  BellRing,
  Building2,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Copy,
  Edit3,
  ExternalLink,
  FlaskConical,
  Globe,
  Layers,
  Link2,
  Loader2,
  Package,
  PackagePlus,
  Pill,
  Plus,
  RefreshCw,
  Search,
  ShoppingCart,
  LayoutGrid,
  List,
  Trash2,
  TrendingDown,
  TrendingUp,
  X,
} from 'lucide-react';
import { MedExMedicineCard } from './MedExMedicineCard';
import {
  BD_COMPANIES_DIRECTORY,
  BD_GENERICS_DIRECTORY,
  BD_PHARMA_COMPANIES,
  buildDefaultVariantName,
  calculateProportionalMedicinePrice,
  DOSAGE_FORM_OPTIONS,
  formatBrandVariantLabel,
  getBrandFormAndStrengthVariants,
  getCompleteCompanyGenericItems,
  getMedicinesByGenericMap,
  getShortDosageForm,
  getUnitLabelForForm,
  matchesMedicineQuery,
  mergeMedexItemWithCatalogMatch,
  searchAndRankMedicines,
  formatCleanMoney,
} from '../data/bdMedicines';
import { InventoryItem, MedicineCatalogItem, MedicineVariant, PriceAlert, PriceWatch } from '../types';

interface MedicineCompareViewProps {
  catalog: MedicineCatalogItem[];
  inventory: InventoryItem[];
  priceWatches: PriceWatch[];
  priceAlerts: PriceAlert[];
  publicAppUrl: string;
  onAddToPosCart: (med: MedicineCatalogItem, qty: number) => void;
  onAddToPurchaseCart?: (med: MedicineCatalogItem, qty?: number) => void;
  onQuickAddInventory: (med: MedicineCatalogItem) => void;
  onSaveMedicineCatalog: (
    med: Omit<MedicineCatalogItem, 'id' | 'darNo' | 'unitsPerStrip' | 'dosageForm'> & {
      dosageForm: string;
      variants?: MedicineVariant[];
    },
    existingMed?: MedicineCatalogItem
  ) => Promise<void>;
  onDeleteCustomMedicine: (medId: string) => Promise<void>;
  onDeleteMedicineVariant?: (
    parentMed: MedicineCatalogItem,
    variantId: string,
    kind: 'explicit' | 'family',
    sourceMedId?: string
  ) => Promise<void>;
  onTogglePriceWatch: (med: MedicineCatalogItem) => Promise<void>;
  onMarkAlertRead: (alertId: string) => Promise<void>;
  onDeletePriceAlert: (alertId: string) => Promise<void>;
  onSearchMedexLive?: (
    query: string,
    opts?: { limit?: number; refresh?: boolean; signal?: AbortSignal; silent?: boolean }
  ) => Promise<MedicineCatalogItem[]>;
  onSyncSavedMedexPrices?: (opts?: { silent?: boolean }) => Promise<number>;
}

const ALPHABET = [
  'ALL',
  'A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'K', 'L', 'M',
  'N', 'O', 'P', 'Q', 'R', 'S', 'T', 'U', 'V', 'W', 'X', 'Y', 'Z',
];

const PAGE_SIZE = 50;

export const MedicineCompareView: React.FC<MedicineCompareViewProps> = ({
  catalog,
  inventory,
  priceWatches,
  priceAlerts,
  publicAppUrl,
  onAddToPosCart,
  onAddToPurchaseCart,
  onQuickAddInventory,
  onSaveMedicineCatalog,
  onDeleteCustomMedicine,
  onDeleteMedicineVariant,
  onTogglePriceWatch,
  onMarkAlertRead,
  onDeletePriceAlert,
  onSearchMedexLive,
  onSyncSavedMedexPrices,
}) => {
  const [directoryTab, setDirectoryTab] = useState<'medicines' | 'companies' | 'generics'>('medicines');
  const [searchQuery, setSearchQuery] = useState('');
  const deferredSearchQuery = useDeferredValue(searchQuery);
  const [selectedCompany, setSelectedCompany] = useState<string>('ALL');
  const [selectedGeneric, setSelectedGeneric] = useState<string>('ALL');
  const [selectedDosageForm, setSelectedDosageForm] = useState<string>('ALL');
  const [selectedLetter, setSelectedLetter] = useState<string>('ALL');
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [activeMedicineId, setActiveMedicineId] = useState<string>('med-a-cal-dx-500');
  const [medViewMode, setMedViewMode] = useState<'cards' | 'table'>('cards');
  const [addedFeedbackId, setAddedFeedbackId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [confirmDeleteDetailVarKey, setConfirmDeleteDetailVarKey] = useState<string | null>(null);
  const [showWatchCenter, setShowWatchCenter] = useState<boolean>(false);
  const [copiedLink, setCopiedLink] = useState<boolean>(false);
  const [medexLiveResults, setMedexLiveResults] = useState<MedicineCatalogItem[]>([]);
  const [medexSearching, setMedexSearching] = useState<boolean>(false);
  const [medexSyncingAll, setMedexSyncingAll] = useState<boolean>(false);
  const [medexStatusMsg, setMedexStatusMsg] = useState<string>('');
  const [medexRefreshTick, setMedexRefreshTick] = useState<number>(0);

  // Live direct search against https://medex.com.bd/ whenever user searches any medicine
  useEffect(() => {
    const q = searchQuery.trim();
    if (!onSearchMedexLive || q.length < 2) {
      setMedexLiveResults([]);
      setMedexSearching(false);
      setMedexStatusMsg('');
      return;
    }

    const controller = new AbortController();
    const forceRefresh = medexRefreshTick > 0;
    const timer = setTimeout(async () => {
      setMedexSearching(true);
      setMedexStatusMsg('medex.com.bd থেকে সরাসরি অনুসন্ধান ও বিক্রয়মূল্য যাচাই হচ্ছে...');
      try {
        const items = await onSearchMedexLive(q, {
          limit: 20,
          refresh: forceRefresh,
          signal: controller.signal,
        });
        if (!controller.signal.aborted) {
          setMedexLiveResults(items);
          setMedexStatusMsg(
            items.length > 0
              ? `medex.com.bd থেকে সরাসরি ${items.length}টি ঔষধের লাইভ মূল্য পাওয়া গেছে ও ডাটাবেসে সংরক্ষিত হয়েছে`
              : 'medex.com.bd এ সরাসরি পাওয়া যায়নি; স্থানীয় ডাটাবেস থেকে ফলাফল দেখানো হচ্ছে'
          );
        }
      } catch (err: any) {
        if (!controller.signal.aborted && err?.name !== 'AbortError') {
          setMedexStatusMsg('medex.com.bd সংযোগ সাময়িক ব্যস্ত; স্থানীয় ডাটাবেস থেকে ফলাফল দেখানো হচ্ছে');
        }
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
  }, [searchQuery, medexRefreshTick]);

  // Add / Edit Medicine Modal states
  const [showMedModal, setShowMedModal] = useState(false);
  const [editingMed, setEditingMed] = useState<MedicineCatalogItem | null>(null);
  const [medBrand, setMedBrand] = useState('');
  const [medGeneric, setMedGeneric] = useState('Omeprazole');
  const [medCompany, setMedCompany] = useState<string>(BD_PHARMA_COMPANIES[0]);
  const [medStrength, setMedStrength] = useState('20 mg');
  const [medForm, setMedForm] = useState<MedicineCatalogItem['dosageForm']>('Capsule');
  const [medPackSize, setMedPackSize] = useState('10 × 10 (100 pcs)');
  const [medPurchasePrice, setMedPurchasePrice] = useState('5.28');
  const [medUnitPrice, setMedUnitPrice] = useState('6.00');
  const [medStripPrice, setMedStripPrice] = useState('60.00');
  const [medClass, setMedClass] = useState('Proton Pump Inhibitor');
  const [medIndication, setMedIndication] = useState('গ্যাস্ট্রিক ও অ্যাসিডিটি নিরাময়ে ব্যবহৃত');
  const [submittingMed, setSubmittingMed] = useState(false);
  const [modalVariants, setModalVariants] = useState<MedicineVariant[]>([]);
  const [variantDbSearch, setVariantDbSearch] = useState('');
  const [showModalBrandList, setShowModalBrandList] = useState(false);
  const [showModalGenericList, setShowModalGenericList] = useState(false);
  const [showModalCompanyList, setShowModalCompanyList] = useState(false);

  const getMedPurchasePrice = (med: MedicineCatalogItem): number => {
    const invMatch = inventory.find(
      (i) =>
        i.medicineId === med.id ||
        (i.brandName.trim().toLowerCase() === med.brandName.trim().toLowerCase() &&
          i.strength.trim().toLowerCase() === med.strength.trim().toLowerCase() &&
          getShortDosageForm(i.dosageForm) === getShortDosageForm(med.dosageForm))
    );
    if (med.purchasePrice !== undefined && med.purchasePrice > 0) {
      return med.purchasePrice;
    }
    if (invMatch && invMatch.purchasePrice > 0) {
      return invMatch.purchasePrice;
    }
    return Number((med.unitPrice * 0.88).toFixed(2));
  };

  const deferredMedBrand = useDeferredValue(medBrand);
  const modalBrandMatches = useMemo(() => {
    const q = deferredMedBrand.trim();
    const list: MedicineCatalogItem[] = [];
    for (let i = 0; i < catalog.length && list.length < 60; i++) {
      const m = catalog[i];
      if (!q || matchesMedicineQuery(m, q)) {
        list.push(m);
      }
    }
    return list;
  }, [catalog, deferredMedBrand]);

  const modalGenericMatches = useMemo(() => {
    const q = medGeneric.trim().toLowerCase();
    if (!q) return BD_GENERICS_DIRECTORY.slice(0, 60);
    return BD_GENERICS_DIRECTORY.filter((g) => g.genericName.toLowerCase().includes(q)).slice(0, 60);
  }, [medGeneric]);

  const modalCompanyMatches = useMemo(() => {
    const q = medCompany.trim().toLowerCase();
    if (!q) return BD_PHARMA_COMPANIES;
    const filtered = BD_PHARMA_COMPANIES.filter((c) => c.toLowerCase().includes(q));
    return filtered.length > 0 ? filtered : BD_PHARMA_COMPANIES;
  }, [medCompany]);

  const handleCopyPublicLink = () => {
    navigator.clipboard?.writeText(publicAppUrl);
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2000);
  };

  const watchedIds = useMemo(() => {
    const set = new Set<string>();
    for (const w of priceWatches) {
      set.add(w.medicineId);
      set.add(w.brandName.toLowerCase());
    }
    return set;
  }, [priceWatches]);

  const unreadAlertsCount = useMemo(
    () => priceAlerts.filter((a) => !a.isRead).length,
    [priceAlerts]
  );

  // Map inventory stock by medicineId and exact brand+strength+form
  const stockByMedicine = useMemo(() => {
    const map = new Map<string, number>();
    for (const item of inventory) {
      map.set(item.medicineId, (map.get(item.medicineId) || 0) + item.stockQty);
      const compositeKey = `${item.brandName.trim().toLowerCase()}__${item.strength.trim().toLowerCase()}__${getShortDosageForm(item.dosageForm).toLowerCase()}`;
      map.set(compositeKey, (map.get(compositeKey) || 0) + item.stockQty);
    }
    return map;
  }, [inventory]);

  // Compute available dosages per generic name
  const dosagesByGeneric = useMemo(() => {
    const map = new Map<string, Set<string>>();
    for (const m of catalog) {
      const key = m.genericName.toLowerCase();
      if (!map.has(key)) map.set(key, new Set());
      const set = map.get(key)!;
      if (set.size < 6) {
        set.add(`${m.strength} (${m.dosageForm})`);
      }
    }
    return map;
  }, [catalog]);

  // Filtered Medicines + Live MedEx Direct Results Merged with Updated Selling Prices
  const filteredMedicines = useMemo(() => {
    const q = deferredSearchQuery.trim();
    const visibleCatalog = catalog.filter((m) => !m.mergedIntoParentId);

    const baseFiltered = getCompleteCompanyGenericItems({
      catalog: visibleCatalog,
      selectedCompany,
      selectedGeneric,
      selectedDosageForm,
      selectedLetter,
    });

    const rankedLocal = q ? searchAndRankMedicines(baseFiltered, q) : baseFiltered;

    if (!q || medexLiveResults.length === 0) {
      return rankedLocal;
    }

    // Merge live MedEx items first (respecting dosage form filter if active), deduplicating with local matches
    const liveFiltered = medexLiveResults.filter((m) => {
      if (
        selectedDosageForm !== 'ALL' &&
        getShortDosageForm(m.dosageForm) !== getShortDosageForm(selectedDosageForm)
      ) {
        return false;
      }
      return true;
    });

    const seenKeys = new Set<string>();
    const merged: MedicineCatalogItem[] = [];
    for (const mx of liveFiltered) {
      const key = `${mx.brandName.trim().toLowerCase()}__${(mx.strength || '').trim().toLowerCase()}__${getShortDosageForm(mx.dosageForm).toLowerCase()}`;
      if (!seenKeys.has(key)) {
        seenKeys.add(key);
        // Prefer canonical DB item if it already carries the synced MedEx price & variants
        const dbMatch =
          rankedLocal.find(
            (l) =>
              (mx.medexBrandId && l.medexBrandId === mx.medexBrandId) ||
              `${l.brandName.trim().toLowerCase()}__${(l.strength || '').trim().toLowerCase()}__${getShortDosageForm(l.dosageForm).toLowerCase()}` === key
          ) ||
          catalog.find(
            (l) =>
              (mx.medexBrandId && l.medexBrandId === mx.medexBrandId) ||
              `${l.brandName.trim().toLowerCase()}__${(l.strength || '').trim().toLowerCase()}__${getShortDosageForm(l.dosageForm).toLowerCase()}` === key
          );
        merged.push(mergeMedexItemWithCatalogMatch(mx, dbMatch));
      }
    }

    for (const loc of rankedLocal) {
      const key = `${loc.brandName.trim().toLowerCase()}__${(loc.strength || '').trim().toLowerCase()}__${getShortDosageForm(loc.dosageForm).toLowerCase()}`;
      if (!seenKeys.has(key)) {
        seenKeys.add(key);
        merged.push(loc);
      }
    }

    return merged;
  }, [catalog, deferredSearchQuery, selectedCompany, selectedGeneric, selectedDosageForm, selectedLetter, medexLiveResults]);

  // Filtered 250+ Companies
  const filteredCompanies = useMemo(() => {
    const q = deferredSearchQuery.trim().toLowerCase();
    const letter = selectedLetter === 'ALL' ? '' : selectedLetter.toLowerCase();
    return BD_COMPANIES_DIRECTORY.filter((c) => {
      if (letter && !c.companyName.toLowerCase().startsWith(letter)) return false;
      if (!q) return true;
      return (
        c.companyName.toLowerCase().includes(q) ||
        c.topGenerics.some((g) => g.toLowerCase().includes(q))
      );
    });
  }, [deferredSearchQuery, selectedLetter]);

  // Filtered 1,800+ Generics
  const filteredGenerics = useMemo(() => {
    const q = deferredSearchQuery.trim().toLowerCase();
    const letter = selectedLetter === 'ALL' ? '' : selectedLetter.toLowerCase();
    return BD_GENERICS_DIRECTORY.filter((g) => {
      if (letter && !g.genericName.toLowerCase().startsWith(letter)) return false;
      if (!q) return true;
      return (
        g.genericName.toLowerCase().includes(q) ||
        g.therapeuticClass.toLowerCase().includes(q) ||
        g.indication.toLowerCase().includes(q)
      );
    });
  }, [deferredSearchQuery, selectedLetter]);

  // Paginated Slices for 60fps rendering
  const totalMedicinePages = Math.max(1, Math.ceil(filteredMedicines.length / PAGE_SIZE));
  const safeMedPage = Math.min(currentPage, totalMedicinePages);
  const paginatedMedicines = useMemo(() => {
    const start = (safeMedPage - 1) * PAGE_SIZE;
    return filteredMedicines.slice(start, start + PAGE_SIZE);
  }, [filteredMedicines, safeMedPage]);

  const totalGenericPages = Math.max(1, Math.ceil(filteredGenerics.length / PAGE_SIZE));
  const safeGenPage = Math.min(currentPage, totalGenericPages);
  const paginatedGenerics = useMemo(() => {
    const start = (safeGenPage - 1) * PAGE_SIZE;
    return filteredGenerics.slice(start, start + PAGE_SIZE);
  }, [filteredGenerics, safeGenPage]);

  const activeMedicine = useMemo(() => {
    if (activeMedicineId.includes('__var__')) {
      const [parentId, varId] = activeMedicineId.split('__var__');
      const parent = catalog.find((m) => m.id === parentId);
      const foundVar = parent?.variants?.find((v) => v.id === varId);
      if (parent && foundVar) {
        return {
          ...parent,
          id: `${parent.id}__var__${foundVar.id}`,
          brandName: foundVar.variantName,
          variantDisplayName: foundVar.variantName,
          dosageForm: (foundVar.dosageForm as MedicineCatalogItem['dosageForm']) || parent.dosageForm,
          strength: foundVar.strength || parent.strength,
          packSize: foundVar.packSize || parent.packSize,
          purchasePrice: foundVar.purchasePrice,
          unitPrice: foundVar.unitPrice,
          stripPrice: foundVar.stripPrice,
          parentMedicineId: parent.id,
          variantId: foundVar.id,
          variants: parent.variants,
        } as MedicineCatalogItem;
      }
    }
    return (
      catalog.find((m) => m.id === activeMedicineId) ||
      filteredMedicines.find((m) => m.id === activeMedicineId) ||
      filteredMedicines[0] ||
      catalog[0]
    );
  }, [catalog, activeMedicineId, filteredMedicines]);

  // Same Generic Group + Strength Substitutes sorted by Unit Price ascending (O(1) generic bucket lookup)
  const genericSubstitutes = useMemo(() => {
    if (!activeMedicine) return [];
    const targetGen = activeMedicine.genericName.trim().toLowerCase();
    const targetStr = activeMedicine.strength.toLowerCase();
    const pool = getMedicinesByGenericMap(catalog).get(targetGen) || [];
    return pool
      .filter((m) => m.strength.toLowerCase() === targetStr)
      .sort((a, b) => a.unitPrice - b.unitPrice)
      .slice(0, 45);
  }, [catalog, activeMedicine]);

  const otherStrengthBrands = useMemo(() => {
    if (!activeMedicine) return [];
    const targetGen = activeMedicine.genericName.trim().toLowerCase();
    const targetStr = activeMedicine.strength.toLowerCase();
    const pool = getMedicinesByGenericMap(catalog).get(targetGen) || [];
    return pool
      .filter((m) => m.strength.toLowerCase() !== targetStr)
      .slice(0, 14);
  }, [catalog, activeMedicine]);

  const activeBrandFormStrengthVariants = useMemo(() => {
    if (!activeMedicine) return [];
    return getBrandFormAndStrengthVariants(
      catalog,
      activeMedicine.brandName,
      activeMedicine.genericName
    );
  }, [catalog, activeMedicine]);

  const modalBrandVariants = useMemo(() => {
    if (!medBrand.trim()) return [];
    return getBrandFormAndStrengthVariants(catalog, medBrand, medGeneric);
  }, [catalog, medBrand, medGeneric]);

  const modalFormMeta = useMemo(() => {
    const short = getShortDosageForm(medForm);
    return (
      DOSAGE_FORM_OPTIONS.find((o) => o.shortCode === short) ||
      DOSAGE_FORM_OPTIONS[0]
    );
  }, [medForm]);

  const handleModalFormChange = (newForm: MedicineCatalogItem['dosageForm']) => {
    setMedForm(newForm);
    const short = getShortDosageForm(newForm);
    const meta =
      DOSAGE_FORM_OPTIONS.find((o) => o.shortCode === short) ||
      DOSAGE_FORM_OPTIONS[0];
    const nextStrength = meta.defaultStrengths[2] || meta.defaultStrengths[0];
    setMedStrength(nextStrength);
    const calc = calculateProportionalMedicinePrice({
      catalog,
      brandName: medBrand,
      genericName: medGeneric,
      targetForm: newForm,
      targetStrength: nextStrength,
      currentUnitPrice: parseFloat(medUnitPrice) || 6.0,
    });
    setMedPurchasePrice(calc.purchasePrice.toFixed(2));
    setMedUnitPrice(calc.unitPrice.toFixed(2));
    setMedStripPrice(calc.stripPrice.toFixed(2));
    setMedPackSize(calc.packSize);
  };

  const handleModalStrengthChange = (newStrength: string) => {
    setMedStrength(newStrength);
    if (!newStrength.trim()) return;
    const calc = calculateProportionalMedicinePrice({
      catalog,
      brandName: medBrand,
      genericName: medGeneric,
      targetForm: medForm,
      targetStrength: newStrength,
      currentUnitPrice: parseFloat(medUnitPrice) || 6.0,
    });
    setMedPurchasePrice(calc.purchasePrice.toFixed(2));
    setMedUnitPrice(calc.unitPrice.toFixed(2));
    setMedStripPrice(calc.stripPrice.toFixed(2));
    setMedPackSize(calc.packSize);
  };

  const highestPriceInGroup = useMemo(() => {
    if (genericSubstitutes.length === 0) return 0;
    return Math.max(...genericSubstitutes.map((m) => m.unitPrice));
  }, [genericSubstitutes]);

  const lowestPriceInGroup = useMemo(() => {
    if (genericSubstitutes.length === 0) return 0;
    return Math.min(...genericSubstitutes.map((m) => m.unitPrice));
  }, [genericSubstitutes]);

  const handleAddPos = (med: MedicineCatalogItem, qty = 10) => {
    onAddToPosCart(med, qty);
    setAddedFeedbackId(med.id);
    setTimeout(() => setAddedFeedbackId(null), 1200);
  };

  const variantDbMatches = useMemo(() => {
    const q = variantDbSearch.trim();
    if (q) {
      return searchAndRankMedicines(catalog, q, 24);
    }
    if (medBrand.trim()) {
      return getBrandFormAndStrengthVariants(catalog, medBrand, medGeneric).slice(0, 20);
    }
    return catalog.slice(0, 12);
  }, [catalog, variantDbSearch, medBrand, medGeneric]);

  const makeVariantFromCatalogMed = (med: MedicineCatalogItem): MedicineVariant => ({
    id: `var_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    variantName: buildDefaultVariantName(med),
    strength: med.strength || 'Standard',
    dosageForm: med.dosageForm || 'Tablet',
    packSize: med.packSize || '10 × 10 (100 pcs)',
    purchasePrice: getMedPurchasePrice(med),
    unitPrice: med.unitPrice,
    stripPrice: med.stripPrice || Number((med.unitPrice * (med.unitsPerStrip || 10)).toFixed(2)),
    sourceMedicineId: med.parentMedicineId || med.id,
  });

  const handleAttachDbMedicineAsVariant = (dbMed: MedicineCatalogItem) => {
    const candidate = makeVariantFromCatalogMed(dbMed);
    setModalVariants((prev) => {
      const exists = prev.some(
        (v) =>
          (v.sourceMedicineId && v.sourceMedicineId === candidate.sourceMedicineId) ||
          v.variantName.trim().toLowerCase() === candidate.variantName.trim().toLowerCase()
      );
      if (exists) return prev;
      return [...prev, candidate];
    });
  };

  const handleAddCustomVariantRow = () => {
    const unitP = Math.max(0.1, parseFloat(medUnitPrice) || 6);
    const purP = Math.max(0.01, parseFloat(medPurchasePrice) || Number((unitP * 0.88).toFixed(2)));
    const baseName = medBrand.trim() || 'Medicine';
    setModalVariants((prev) => [
      ...prev,
      {
        id: `var_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        variantName: `${baseName} Variant ${prev.length + 1}`,
        strength: medStrength.trim() || '20 mg',
        dosageForm: medForm || 'Tablet',
        packSize: medPackSize.trim() || '10 × 10 (100 pcs)',
        purchasePrice: purP,
        unitPrice: unitP,
        stripPrice: Math.max(1, parseFloat(medStripPrice) || Number((unitP * 10).toFixed(2))),
      },
    ]);
  };

  const openAddMedicineModal = () => {
    setEditingMed(null);
    setMedBrand('');
    setMedGeneric('Omeprazole');
    setMedCompany(BD_PHARMA_COMPANIES[0]);
    setMedStrength('20 mg');
    setMedForm('Capsule');
    setMedPackSize('10 × 10 (100 pcs)');
    setMedPurchasePrice('5.28');
    setMedUnitPrice('6.00');
    setMedStripPrice('60.00');
    setMedClass('Proton Pump Inhibitor');
    setMedIndication('গ্যাস্ট্রিক ও অ্যাসিডিটি নিরাময়ে ব্যবহৃত');
    setModalVariants([]);
    setVariantDbSearch('');
    setShowMedModal(true);
  };

  const openEditMedicineModal = (med: MedicineCatalogItem) => {
    const parentMed = med.parentMedicineId
      ? catalog.find((m) => m.id === med.parentMedicineId) || med
      : med;
    setEditingMed(parentMed);
    setMedBrand(parentMed.brandName);
    setMedGeneric(parentMed.genericName);
    setMedCompany(parentMed.companyName);
    setMedStrength(parentMed.strength);
    setMedForm(parentMed.dosageForm);
    setMedPackSize(parentMed.packSize);
    setMedPurchasePrice(getMedPurchasePrice(parentMed).toFixed(2));
    setMedUnitPrice(parentMed.unitPrice.toFixed(2));
    setMedStripPrice(parentMed.stripPrice.toFixed(2));
    setMedClass(parentMed.therapeuticClass);
    setMedIndication(parentMed.indication);
    setModalVariants(
      Array.isArray(parentMed.variants) ? parentMed.variants.map((v) => ({ ...v })) : []
    );
    setVariantDbSearch('');
    setShowMedModal(true);
  };

  const openAddVariantModal = (baseMed: MedicineCatalogItem) => {
    const parentMed = baseMed.parentMedicineId
      ? catalog.find((m) => m.id === baseMed.parentMedicineId) || baseMed
      : baseMed;
    setEditingMed(parentMed);
    setMedBrand(parentMed.brandName);
    setMedGeneric(parentMed.genericName);
    setMedCompany(parentMed.companyName);
    setMedStrength(parentMed.strength);
    setMedUnitPrice(parentMed.unitPrice.toFixed(2));
    setMedPurchasePrice(getMedPurchasePrice(parentMed).toFixed(2));
    setMedStripPrice(parentMed.stripPrice.toFixed(2));
    setMedForm(parentMed.dosageForm);
    setMedPackSize(parentMed.packSize);
    setMedClass(parentMed.therapeuticClass);
    setMedIndication(parentMed.indication);

    const existingVars =
      Array.isArray(parentMed.variants) && parentMed.variants.length > 0
        ? parentMed.variants.map((v) => ({ ...v }))
        : [makeVariantFromCatalogMed(parentMed)];

    setModalVariants(existingVars);
    setVariantDbSearch('');
    setShowMedModal(true);
  };

  const handleSaveMedSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!medBrand.trim() || !medGeneric.trim()) return;
    setSubmittingMed(true);
    try {
      const parsedSellingPrice = Math.max(0.1, parseFloat(medUnitPrice) || 1);
      const parsedPurchasePrice = Math.max(
        0.01,
        parseFloat(medPurchasePrice) || Number((parsedSellingPrice * 0.88).toFixed(2))
      );
      const cleanModalVariants = modalVariants
        .filter((v) => v.variantName.trim().length > 0)
        .map((v) => ({
          ...v,
          variantName: v.variantName.trim(),
          strength: v.strength.trim() || 'Standard',
          dosageForm: String(v.dosageForm || medForm || 'Tablet'),
          packSize: (v.packSize || medPackSize || '10 × 10').trim(),
          purchasePrice: Math.max(0.01, Number(v.purchasePrice) || Number((Number(v.unitPrice || 1) * 0.88).toFixed(2))),
          unitPrice: Math.max(0.1, Number(v.unitPrice) || 1),
          stripPrice: Math.max(0.1, Number(v.stripPrice) || Number((Number(v.unitPrice || 1) * 10).toFixed(2))),
        }));

      await onSaveMedicineCatalog(
        {
          brandName: medBrand.trim(),
          genericName: medGeneric.trim(),
          companyName: medCompany,
          strength: medStrength.trim(),
          dosageForm: medForm,
          packSize: medPackSize.trim(),
          purchasePrice: parsedPurchasePrice,
          unitPrice: parsedSellingPrice,
          stripPrice: Math.max(1, parseFloat(medStripPrice) || 10),
          therapeuticClass: medClass.trim(),
          indication: medIndication.trim(),
          variants: cleanModalVariants,
        },
        editingMed || undefined
      );
      setShowMedModal(false);
    } finally {
      setSubmittingMed(false);
    }
  };

  const selectCompanyFromDirectory = (companyName: string) => {
    setSelectedCompany(companyName);
    setSelectedGeneric('ALL');
    setSelectedLetter('ALL');
    setSearchQuery('');
    setCurrentPage(1);
    setDirectoryTab('medicines');
    const firstMed = catalog.find((m) => m.companyName === companyName);
    if (firstMed) setActiveMedicineId(firstMed.id);
  };

  const selectGenericFromDirectory = (genericName: string) => {
    setSelectedGeneric(genericName);
    setSelectedCompany('ALL');
    setSelectedLetter('ALL');
    setSearchQuery('');
    setCurrentPage(1);
    setDirectoryTab('medicines');
    const firstMed = catalog.find(
      (m) => m.genericName.toLowerCase() === genericName.toLowerCase()
    );
    if (firstMed) setActiveMedicineId(firstMed.id);
  };

  return (
    <div className="space-y-4">
      {/* Compact Search & Filter Controls */}
      <div className="bg-[#112620] border border-emerald-800/50 rounded-2xl p-3 sm:p-4 space-y-2.5">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-2">
          <div className="md:col-span-5 relative">
            <Search className="w-4 h-4 text-emerald-400/60 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setCurrentPage(1);
              }}
              placeholder="ওষুধের নাম, জেনেরিক বা কোম্পানি খুঁজুন..."
              className="w-full pl-9 pr-8 py-2 text-xs sm:text-sm text-white bg-[#0A1915] border border-emerald-800/60 rounded-xl focus:border-[#24CFA4] focus:outline-none placeholder-emerald-300/40"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setCurrentPage(1);
                }}
                className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-emerald-300/60 hover:text-white hover:bg-[#153D32] rounded-full cursor-pointer transition-colors"
                title="সার্চ মুছে ফেলুন"
                aria-label="সার্চ মুছে ফেলুন"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="grid grid-cols-2 md:contents gap-2">
            <div className="md:col-span-3">
              <select
                value={selectedGeneric}
                onChange={(e) => {
                  setSelectedGeneric(e.target.value);
                  setDirectoryTab('medicines');
                  setCurrentPage(1);
                }}
                aria-label="জেনেরিক গ্রুপ ফিল্টার"
                className="w-full px-2.5 py-2 text-xs sm:text-sm text-white bg-[#0A1915] border border-emerald-800/60 rounded-xl focus:border-[#24CFA4] focus:outline-none truncate"
              >
                <option value="ALL">সকল জেনেরিক</option>
                {BD_GENERICS_DIRECTORY.slice(0, 350).map((g) => (
                  <option key={g.id} value={g.genericName}>
                    {g.genericName}
                  </option>
                ))}
              </select>
            </div>

            <div className="md:col-span-2">
              <select
                value={selectedCompany}
                onChange={(e) => {
                  setSelectedCompany(e.target.value);
                  setDirectoryTab('medicines');
                  setCurrentPage(1);
                }}
                aria-label="কোম্পানি ফিল্টার"
                className="w-full px-2.5 py-2 text-xs sm:text-sm text-white bg-[#0A1915] border border-emerald-800/60 rounded-xl focus:border-[#24CFA4] focus:outline-none truncate"
              >
                <option value="ALL">সকল কোম্পানি</option>
                {BD_PHARMA_COMPANIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="md:col-span-2 flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setSelectedCompany('ALL');
                setSelectedGeneric('ALL');
                setSelectedDosageForm('ALL');
                setSelectedLetter('ALL');
                setCurrentPage(1);
              }}
              className="px-3 py-2 text-xs font-semibold text-emerald-100 hover:text-white bg-[#0E241E] hover:bg-[#153D32] border border-emerald-800/60 rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              রিসেট
            </button>
            <button
              type="button"
              onClick={openAddMedicineModal}
              className="flex-1 px-3 py-2 text-xs font-extrabold text-[#042A21] bg-[#24CFA4] hover:bg-[#1EC097] rounded-xl transition-colors flex items-center justify-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>নতুন ওষুধ</span>
            </button>
          </div>
        </div>

        {/* Compact MedEx Live Search & Sync Strip */}
        {(searchQuery.trim().length >= 2 || onSyncSavedMedexPrices) && (
          <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-[#0E241E] border border-emerald-800/50 text-xs">
            <div className="flex items-center gap-1.5 text-emerald-100 min-w-0">
              {medexSearching ? (
                <Loader2 className="w-3.5 h-3.5 text-[#45EBBE] animate-spin shrink-0" />
              ) : (
                <Globe className="w-3.5 h-3.5 text-[#45EBBE] shrink-0" />
              )}
              <span className="font-medium truncate">
                {searchQuery.trim().length >= 2
                  ? medexStatusMsg || 'medex.com.bd লাইভ সার্চ ও অটো-আপডেট'
                  : 'MedEx লাইভ সার্চ ও দাম সিঙ্ক সক্রিয়'}
              </span>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              {searchQuery.trim().length >= 2 && onSearchMedexLive && (
                <button
                  type="button"
                  disabled={medexSearching}
                  onClick={() => setMedexRefreshTick((t) => t + 1)}
                  className="px-2.5 py-1 bg-[#153D32] hover:bg-[#1B4E40] text-[#45EBBE] border border-emerald-700/60 rounded-lg font-semibold flex items-center gap-1 cursor-pointer disabled:opacity-60 whitespace-nowrap shrink-0"
                >
                  <RefreshCw className={`w-3 h-3 ${medexSearching ? 'animate-spin' : ''}`} />
                  <span>রিফ্রেশ</span>
                </button>
              )}
              {onSyncSavedMedexPrices && (
                <button
                  type="button"
                  disabled={medexSyncingAll}
                  onClick={async () => {
                    setMedexSyncingAll(true);
                    try {
                      await onSyncSavedMedexPrices({ silent: false });
                    } finally {
                      setMedexSyncingAll(false);
                    }
                  }}
                  className="px-2.5 py-1 bg-[#24CFA4] hover:bg-[#1EC097] text-[#042A21] rounded-lg font-extrabold flex items-center gap-1 cursor-pointer disabled:opacity-60 whitespace-nowrap shrink-0"
                  title="ডাটাবেসে সংরক্ষিত MedEx ঔষধগুলোর মূল্য পরিবর্তন হয়েছে কিনা যাচাই ও সংশোধন করুন"
                >
                  <RefreshCw className={`w-3 h-3 ${medexSyncingAll ? 'animate-spin' : ''}`} />
                  <span>{medexSyncingAll ? 'সিঙ্ক হচ্ছে...' : 'MedEx দাম সিঙ্ক'}</span>
                </button>
              )}
            </div>
          </div>
        )}

        {/* Compact Single-Row A–Z Index */}
        <div className="flex items-center gap-1 overflow-x-auto no-scrollbar pt-0.5">
          <span className="text-[11px] font-bold text-emerald-300/75 mr-1 whitespace-nowrap shrink-0">
            A–Z:
          </span>
          {ALPHABET.map((letter) => {
            const active = selectedLetter === letter;
            return (
              <button
                key={letter}
                type="button"
                onClick={() => {
                  setSelectedLetter(letter);
                  setCurrentPage(1);
                }}
                className={`px-2 py-1 text-[11px] font-mono tabular-nums font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'bg-[#24CFA4] text-[#042A21] font-extrabold'
                    : 'bg-[#0A1915] text-emerald-200/80 border border-emerald-800/50 hover:bg-[#153D32] hover:text-white'
                }`}
              >
                {letter === 'ALL' ? 'সব' : letter}
              </button>
            );
          })}
        </div>

        {/* Single-Line Combined Quick-Pick Generics & Popular Medicines */}
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
          <span className="text-[11px] font-semibold text-[#45EBBE] mr-0.5 whitespace-nowrap shrink-0">
            জনপ্রিয়:
          </span>
          {[
            { label: 'Paracetamol', type: 'generic', value: 'Paracetamol' },
            { label: 'Omeprazole', type: 'generic', value: 'Omeprazole' },
            { label: 'Esomeprazole', type: 'generic', value: 'Esomeprazole' },
            { label: 'Cefixime', type: 'generic', value: 'Cefixime Trihydrate' },
            { label: 'Azithromycin', type: 'generic', value: 'Azithromycin' },
            { label: 'Montelukast', type: 'generic', value: 'Montelukast Sodium' },
            { label: 'Noret-28', type: 'query', value: 'Noret' },
            { label: 'Femicon', type: 'query', value: 'Femicon' },
            { label: 'Ximeclav', type: 'query', value: 'Ximeclav' },
            { label: 'Cefotil Plus', type: 'query', value: 'Cefotil Plus' },
            { label: 'Entacyd Plus', type: 'query', value: 'Entacyd Plus' },
            { label: 'Probio', type: 'query', value: 'Probio' },
          ].map((chip) => {
            const isActive =
              (chip.type === 'generic' && selectedGeneric === chip.value && directoryTab === 'medicines') ||
              (chip.type === 'query' && searchQuery.toLowerCase() === chip.value.toLowerCase());
            return (
              <button
                key={chip.label}
                type="button"
                onClick={() => {
                  setDirectoryTab('medicines');
                  setSelectedCompany('ALL');
                  setSelectedLetter('ALL');
                  if (chip.type === 'generic') {
                    setSelectedGeneric(isActive ? 'ALL' : chip.value);
                    setSearchQuery('');
                  } else {
                    setSelectedGeneric('ALL');
                    setSearchQuery(isActive ? '' : chip.value);
                  }
                  setCurrentPage(1);
                }}
                className={`px-2.5 py-1 text-[11px] font-semibold rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  isActive
                    ? 'bg-[#24CFA4] text-[#042A21] border-[#24CFA4] font-extrabold'
                    : 'bg-[#0E241E] text-[#45EBBE] border-emerald-800/60 hover:bg-[#153D32]'
                }`}
              >
                {chip.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Price Monitoring & Automatic Alert Notification System Panel */}
      {showWatchCenter && (
        <div className="bg-[#112620] border border-emerald-800/50 rounded-2xl overflow-hidden">
          <div className="px-5 py-3.5 bg-[#0E241E] border-b border-emerald-800/50 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <BellRing className="w-4 h-4 text-[#45EBBE]" />
              <h2 className="text-sm font-bold text-white">
                ওষুধের মূল্য নিরীক্ষণ (Price Tracker) ও স্বয়ংক্রিয় মূল্য পরিবর্তন অ্যালার্ট সিস্টেম
              </h2>
            </div>
            <div className="text-xs text-emerald-300/75">
              যেকোনো ওষুধের মূল্য পরিবর্তন/এডিট করা হলে এখানে তাৎক্ষণিক স্বয়ংক্রিয় বিজ্ঞপ্তি তৈরি হয়
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-emerald-800/50">
            {/* Left 5 Cols: Tracked Medicines Watchlist */}
            <div className="lg:col-span-5 p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold text-emerald-100">
                  ট্র্যাককৃত ওষুধের তালিকা ({priceWatches.length}টি)
                </h3>
                <span className="text-xs text-emerald-300/65">
                  নিচের সারণি থেকে বেল আইকনে ক্লিক করে ট্র্যাক করুন
                </span>
              </div>

              <div className="divide-y divide-emerald-800/40 border border-emerald-800/50 rounded-xl bg-[#0A1915] max-h-[210px] overflow-y-auto">
                {priceWatches.length === 0 ? (
                  <div className="p-6 text-center text-xs text-emerald-300/65">
                    কোনো ওষুধ ট্র্যাক করা হয়নি। ওষুধের তালিকার পাশে &ldquo;ট্র্যাক&rdquo; বাটনে ক্লিক করুন।
                  </div>
                ) : (
                  priceWatches.map((w) => {
                    const liveMed = catalog.find(
                      (m) =>
                        m.id === w.medicineId ||
                        m.brandName.toLowerCase() === w.brandName.toLowerCase()
                    );
                    const currentPrice = liveMed ? liveMed.unitPrice : w.currentUnitPrice;
                    const diff = currentPrice - w.baselineUnitPrice;
                    return (
                      <div
                        key={w.id}
                        className="p-2.5 flex items-center justify-between gap-3 text-xs hover:bg-[#0E241E]"
                      >
                        <div>
                          <div className="font-semibold text-white">
                            {w.brandName} {w.strength}
                          </div>
                          <div className="text-emerald-300/70">
                            {w.genericName} · {w.companyName.replace(' Pharmaceuticals', '')}
                          </div>
                        </div>

                        <div className="text-right font-mono tabular-nums shrink-0 flex items-center gap-3">
                          <div>
                            <div className="font-bold text-[#45EBBE]">
                              বর্তমান: ৳{currentPrice.toFixed(2)}
                            </div>
                            <div className="text-emerald-300/70">
                              পূর্বের: ৳{w.baselineUnitPrice.toFixed(2)}{' '}
                              {diff !== 0 && (
                                <span
                                  className={
                                    diff > 0
                                      ? 'text-rose-400 font-semibold'
                                      : 'text-[#45EBBE] font-semibold'
                                  }
                                >
                                  ({diff > 0 ? `+৳${diff.toFixed(2)}` : `৳${diff.toFixed(2)}`})
                                </span>
                              )}
                            </div>
                          </div>

                          {liveMed && (
                            <button
                              type="button"
                              onClick={() => openEditMedicineModal(liveMed)}
                              className="px-2 py-1 text-xs font-medium bg-[#153D32] hover:bg-[#1B4E40] text-[#45EBBE] border border-emerald-700/60 rounded-lg cursor-pointer"
                              title="মূল্য পরিবর্তন করে অ্যালার্ট পরীক্ষা করুন"
                            >
                              মূল্য এডিট
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>

            {/* Right 7 Cols: Automatic Price Change Notifications Log */}
            <div className="lg:col-span-7 p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold text-emerald-100">
                  স্বয়ংক্রিয় মূল্য পরিবর্তন বিজ্ঞপ্তি ও হিস্ট্রি ({priceAlerts.length}টি অ্যালার্ট)
                </h3>
                <span className="text-xs text-[#45EBBE] font-medium">
                  সকল ব্যবহারকারী দেখতে ও ডিলিট করতে পারবেন
                </span>
              </div>

              <div className="divide-y divide-emerald-800/40 border border-emerald-800/50 rounded-xl bg-[#0A1915] max-h-[210px] overflow-y-auto">
                {priceAlerts.length === 0 ? (
                  <div className="p-6 text-center text-xs text-emerald-300/65">
                    এখনো কোনো ওষুধের মূল্য পরিবর্তনের বিজ্ঞপ্তি নেই। যেকোনো ওষুধের &ldquo;এডিট&rdquo; বাটনে ক্লিক করে নতুন মূল্য সংরক্ষণ করলে স্বয়ংক্রিয় বিজ্ঞপ্তি তৈরি হবে।
                  </div>
                ) : (
                  priceAlerts.map((alert) => {
                    const isIncrease = alert.newUnitPrice >= alert.oldUnitPrice;
                    const diff = Math.abs(alert.newUnitPrice - alert.oldUnitPrice);
                    return (
                      <div
                        key={alert.id}
                        className={`p-3 flex items-center justify-between gap-3 text-xs ${
                          !alert.isRead ? 'bg-amber-950/35' : 'hover:bg-[#0E241E]'
                        }`}
                      >
                        <div className="flex items-start gap-2.5">
                          <div
                            className={`p-1.5 rounded-lg mt-0.5 ${
                              isIncrease
                                ? 'bg-rose-950/70 text-rose-400 border border-rose-700/50'
                                : 'bg-[#153D32] text-[#45EBBE] border border-emerald-700/50'
                            }`}
                          >
                            {isIncrease ? (
                              <TrendingUp className="w-3.5 h-3.5" />
                            ) : (
                              <TrendingDown className="w-3.5 h-3.5" />
                            )}
                          </div>
                          <div>
                            <div className="font-semibold text-white">
                              {alert.brandName} {alert.strength}{' '}
                              <span className="font-normal text-emerald-300/70">
                                ({alert.genericName} · {alert.companyName})
                              </span>
                            </div>
                            <div className="font-mono tabular-nums text-emerald-200 mt-0.5">
                              পূর্বের মূল্য: <strong>৳{alert.oldUnitPrice.toFixed(2)}</strong> → নতুন মূল্য:{' '}
                              <strong
                                className={isIncrease ? 'text-rose-400' : 'text-[#45EBBE]'}
                              >
                                ৳{alert.newUnitPrice.toFixed(2)}
                              </strong>{' '}
                              ({isIncrease ? `বৃদ্ধি +৳${diff.toFixed(2)}` : `হ্রাস -৳${diff.toFixed(2)}`} / পিস · পাতা: ৳{alert.newStripPrice.toFixed(2)})
                            </div>
                            <div className="text-emerald-300/70 mt-0.5">
                              পরিবর্তনকারী: <strong className="text-emerald-100">{alert.changedBy}</strong> · তারিখ: {alert.dateStr}
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          {!alert.isRead && (
                            <button
                              type="button"
                              onClick={() => onMarkAlertRead(alert.id)}
                              className="px-2 py-1 text-xs font-medium bg-[#153D32] border border-emerald-700/60 hover:bg-[#1B4E40] text-[#45EBBE] rounded-lg cursor-pointer"
                            >
                              পঠিত ✓
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => onDeletePriceAlert(alert.id)}
                            className="p-1 text-emerald-300/60 hover:text-rose-400 rounded cursor-pointer"
                            title="বিজ্ঞপ্তি মুছে ফেলুন"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* DIRECTORY TAB 2: 250+ PHARMACEUTICAL COMPANIES DIRECTORY */}
      {directoryTab === 'companies' && (
        <div className="bg-[#112620] border border-emerald-800/50 rounded-2xl overflow-hidden">
          <div className="px-5 py-4 border-b border-emerald-800/50 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-white">
                বাংলাদেশের সকল ফার্মাসিউটিক্যাল কোম্পানির ডিরেক্টরি ({filteredCompanies.length}টি কোম্পানি)
              </h2>
              <p className="text-xs text-emerald-300/75 mt-0.5">
                যেকোনো কোম্পানির নামের ওপর ক্লিক করলে উক্ত কোম্পানির সকল ব্র্যান্ড ঔষধ ও মূল্য তালিকা দেখতে পাবেন
              </p>
            </div>
            <button
              type="button"
              onClick={() => setDirectoryTab('medicines')}
              className="px-3 py-1.5 text-xs font-semibold text-[#45EBBE] bg-[#153D32] hover:bg-[#1B4E40] border border-emerald-700/60 rounded-xl cursor-pointer self-start sm:self-auto"
            >
              ← সকল ঔষধের তালিকায় ফিরে যান
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-px bg-emerald-800/40">
            {filteredCompanies.map((comp, idx) => (
              <div
                key={comp.id}
                onClick={() => selectCompanyFromDirectory(comp.companyName)}
                className="bg-[#112620] p-4 hover:bg-[#0E241E] transition-colors cursor-pointer flex items-start justify-between gap-3"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-mono tabular-nums text-emerald-400/60">
                      #{idx + 1}
                    </span>
                    <h3 className="text-sm font-bold text-white hover:text-[#45EBBE]">
                      {comp.companyName}
                    </h3>
                  </div>
                  <div className="text-xs text-emerald-300/70 mt-1">
                    প্রধান জেনেরিক:{' '}
                    <span className="text-emerald-100">
                      {comp.topGenerics.slice(0, 3).join(', ') || 'Allopathic Formulations'}
                    </span>
                  </div>
                </div>
                <div className="text-right font-mono tabular-nums shrink-0">
                  <div className="text-xs font-bold text-[#45EBBE]">
                    {comp.brandCount}টি ব্র্যান্ড
                  </div>
                  <div className="text-xs text-emerald-300/70 mt-0.5">
                    {comp.genericCount}টি জেনেরিক
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* DIRECTORY TAB 3: 1,800+ GENERICS DIRECTORY */}
      {directoryTab === 'generics' && (
        <div className="bg-[#112620] border border-emerald-800/50 rounded-2xl overflow-hidden">
          <div className="px-5 py-4 border-b border-emerald-800/50 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-white">
                বাংলাদেশের সকল জেনেরিক নাম ও থেরাপিউটিক ইনডেক্স ({filteredGenerics.length.toLocaleString()}টি জেনেরিক)
              </h2>
              <p className="text-xs text-emerald-300/75 mt-0.5">
                যেকোনো জেনেরিক নামের ওপর ক্লিক করলে সেই গ্রুপের সকল কোম্পানির ঔষধের নামের তালিকা ও মূল্যের তুলনা দেখতে পাবেন
              </p>
            </div>

            <div className="flex items-center gap-2">
              <span className="text-xs font-mono tabular-nums text-emerald-200/80">
                পৃষ্ঠা {safeGenPage} / {totalGenericPages}
              </span>
              <button
                type="button"
                disabled={safeGenPage <= 1}
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                className="p-1.5 border border-emerald-800/60 bg-[#0A1915] text-emerald-100 rounded-lg hover:bg-[#153D32] disabled:opacity-40 cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                disabled={safeGenPage >= totalGenericPages}
                onClick={() => setCurrentPage((p) => Math.min(totalGenericPages, p + 1))}
                className="p-1.5 border border-emerald-800/60 bg-[#0A1915] text-emerald-100 rounded-lg hover:bg-[#153D32] disabled:opacity-40 cursor-pointer"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead className="bg-[#0A1915] border-b border-emerald-800/50 text-xs font-semibold text-emerald-300/80">
                <tr>
                  <th className="py-2.5 px-4">জেনেরিক নাম (Generic Name)</th>
                  <th className="py-2.5 px-3">থেরাপিউটিক ক্লাস</th>
                  <th className="py-2.5 px-3">ব্যবহার ও নির্দেশনা (Indication)</th>
                  <th className="py-2.5 px-3 text-right">মোট ব্র্যান্ড ঔষধ</th>
                  <th className="py-2.5 px-4 text-right">তুলনা দেখুন</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-emerald-800/40 text-sm">
                {paginatedGenerics.map((gen) => (
                  <tr
                    key={gen.id}
                    onClick={() => selectGenericFromDirectory(gen.genericName)}
                    className="hover:bg-[#0E241E] transition-colors cursor-pointer"
                  >
                    <td className="py-3 px-4 font-bold text-white">
                      {gen.genericName}
                      <div className="text-xs font-normal text-emerald-300/70">
                        সাধারণ ডোজ: {gen.sampleStrength} ({gen.sampleForm})
                      </div>
                    </td>
                    <td className="py-3 px-3 text-xs text-emerald-200/85">
                      {gen.therapeuticClass}
                    </td>
                    <td className="py-3 px-3 text-xs text-emerald-300/75">
                      {gen.indication}
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums font-bold text-[#45EBBE]">
                      {gen.brandCount}টি ব্র্যান্ড
                    </td>
                    <td className="py-3 px-4 text-right">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          selectGenericFromDirectory(gen.genericName);
                        }}
                        className="px-3 py-1 text-xs font-extrabold text-[#042A21] bg-[#24CFA4] hover:bg-[#1EC097] rounded-lg cursor-pointer"
                      >
                        সকল ব্র্যান্ড ও দাম দেখুন →
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* DIRECTORY TAB 1: 21,000+ MEDICINES DIRECTORY & SAME-GENERIC PRICE COMPARISON */}
      {directoryTab === 'medicines' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
          {/* Left 7 Cols: Searchable & Paginated 21,000+ Medicine Directory */}
          <div className="xl:col-span-7 bg-[#112620] border border-emerald-800/50 rounded-2xl overflow-hidden">
            <div className="px-3.5 sm:px-5 py-3 border-b border-emerald-800/50 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-bold text-white">
                    ওষুধ তালিকা ও দাম
                  </h2>
                  <p className="text-xs text-emerald-300/75 mt-0.5 tabular-nums">
                    মোট <strong className="text-[#45EBBE] font-mono tabular-nums">{filteredMedicines.length.toLocaleString()}</strong>টি · পৃষ্ঠা{' '}
                    <span className="font-mono tabular-nums">{safeMedPage}/{totalMedicinePages}</span>
                  </p>
                </div>

                <div className="flex items-center bg-[#0A1915] p-0.5 rounded-xl border border-emerald-800/60 shrink-0">
                  <button
                    type="button"
                    onClick={() => setMedViewMode('cards')}
                    className={`px-2.5 py-1 text-xs font-semibold rounded-lg flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap ${
                      medViewMode === 'cards'
                        ? 'bg-[#24CFA4] text-[#042A21] font-extrabold'
                        : 'text-emerald-200/80 hover:text-white'
                    }`}
                  >
                    <LayoutGrid className="w-3 h-3" />
                    <span>কার্ড</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setMedViewMode('table')}
                    className={`px-2.5 py-1 text-xs font-semibold rounded-lg flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap ${
                      medViewMode === 'table'
                        ? 'bg-[#24CFA4] text-[#042A21] font-extrabold'
                        : 'text-emerald-200/80 hover:text-white'
                    }`}
                  >
                    <List className="w-3 h-3" />
                    <span>টেবিল</span>
                  </button>
                </div>
              </div>

              {/* Single-Line Horizontal Scrolling Dosage Form Pills */}
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar whitespace-nowrap bg-[#0A1915] p-1 rounded-xl border border-emerald-800/50">
                {[
                  { value: 'ALL', label: 'সকল ফর্ম' },
                  { value: 'Tablet', label: 'Tab' },
                  { value: 'Capsule', label: 'Cap' },
                  { value: 'Syrup', label: 'Syp' },
                  { value: 'Suspension', label: 'Susp' },
                  { value: 'Sachet', label: 'Sachet' },
                  { value: 'Drops', label: 'Drops' },
                  { value: 'Eye Drop', label: 'Eye Drop' },
                  { value: 'Ear Drop', label: 'Ear Drop' },
                  { value: 'Nasal Drop', label: 'Nasal Drop' },
                  { value: 'Suppository', label: 'Supp' },
                  { value: 'Inhaler', label: 'Inhaler' },
                  { value: 'Injection', label: 'Inj' },
                  { value: 'Gel', label: 'Gel/Cream' },
                ].map((f) => (
                  <button
                    key={f.value}
                    type="button"
                    onClick={() => {
                      setSelectedDosageForm(f.value);
                      setCurrentPage(1);
                    }}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      selectedDosageForm === f.value
                        ? 'bg-[#24CFA4] text-[#042A21] font-extrabold'
                        : 'text-emerald-200/85 hover:text-white hover:bg-[#153D32]'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Active Filter Banner if filtered by Company or Generic */}
            {(selectedCompany !== 'ALL' || selectedGeneric !== 'ALL' || selectedLetter !== 'ALL') && (
              <div className="px-5 py-2 bg-[#153D32] border-b border-emerald-700/60 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="text-[#45EBBE]">
                  সক্রিয় ফিল্টার:{' '}
                  {selectedCompany !== 'ALL' && (
                    <strong className="mr-2 text-white">কোম্পানি: {selectedCompany}</strong>
                  )}
                  {selectedGeneric !== 'ALL' && (
                    <strong className="mr-2 text-white">জেনেরিক: {selectedGeneric}</strong>
                  )}
                  {selectedLetter !== 'ALL' && (
                    <strong className="mr-2 text-white">অক্ষর: {selectedLetter}</strong>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedCompany('ALL');
                    setSelectedGeneric('ALL');
                    setSelectedLetter('ALL');
                    setCurrentPage(1);
                  }}
                  className="text-[#45EBBE] font-semibold hover:underline cursor-pointer"
                >
                  ফিল্টার মুছে সব ২১,০০০+ ঔষধ দেখুন ✕
                </button>
              </div>
            )}

            {medViewMode === 'cards' ? (
              <div className="p-3 sm:p-4 space-y-3 max-h-[680px] overflow-y-auto bg-[#0B1F1A]">
                {paginatedMedicines.length === 0 ? (
                  <div className="py-12 px-4 text-center text-emerald-300/70 bg-[#112620] rounded-xl border border-emerald-800/50">
                    আপনার অনুসন্ধানের সাথে মিলে এমন কোনো ঔষধ পাওয়া যায়নি। অন্য নাম বা জেনেরিক দিয়ে চেষ্টা করুন।
                  </div>
                ) : (
                  paginatedMedicines.map((med) => (
                    <div
                      key={med.id}
                      onClick={() => setActiveMedicineId(med.id)}
                      className={`cursor-pointer transition-all rounded-2xl ${
                        activeMedicine?.id === med.id ? 'ring-2 ring-[#24CFA4]' : ''
                      }`}
                    >
                      <MedExMedicineCard
                        medicine={med}
                        allMedicines={catalog}
                        onSelectMedicine={(m) => setActiveMedicineId(m.id)}
                        onAddToPosCart={(m, q) => handleAddPos(m, q)}
                        onAddToPurchaseCart={
                          onAddToPurchaseCart
                            ? (m, q) => {
                                onAddToPurchaseCart(m, q);
                                setAddedFeedbackId(m.id);
                                setTimeout(() => setAddedFeedbackId(null), 1200);
                              }
                            : undefined
                        }
                        onOpenEditPrice={(m) => openEditMedicineModal(m)}
                        onAddVariant={(m) => openAddVariantModal(m)}
                        onDeleteMedicine={(m) => {
                          void onDeleteCustomMedicine(m.id);
                          setMedexLiveResults((prev) => prev.filter((item) => item.id !== m.id));
                          if (activeMedicine?.id === m.id) {
                            const fallback = filteredMedicines.find((item) => item.id !== m.id);
                            if (fallback) setActiveMedicineId(fallback.id);
                          }
                        }}
                        onDeleteVariant={
                          onDeleteMedicineVariant
                            ? (parentMed, varId, kind, sourceMedId) => {
                                void onDeleteMedicineVariant(parentMed, varId, kind, sourceMedId);
                                if (kind === 'family') {
                                  setMedexLiveResults((prev) => prev.filter((item) => item.id !== varId));
                                }
                              }
                            : undefined
                        }
                      />
                    </div>
                  ))
                )}
              </div>
            ) : (
              <div className="overflow-x-auto max-h-[680px] overflow-y-auto">
              <table className="w-full text-left border-collapse">
                <thead className="bg-[#0A1915] border-b border-emerald-800/50 sticky top-0 z-10">
                  <tr className="text-xs font-semibold text-emerald-300/80">
                    <th className="py-2.5 px-4">ব্র্যান্ড ও উপলব্ধ ডোজ</th>
                    <th className="py-2.5 px-3">জেনেরিক নাম</th>
                    <th className="py-2.5 px-3">প্রস্তুতকারক কোম্পানি</th>
                    <th className="py-2.5 px-3 text-right">ক্রয় মূল্য (৳)</th>
                    <th className="py-2.5 px-3 text-right">বিক্রয় মূল্য (৳)</th>
                    <th className="py-2.5 px-3 text-right">দোকানে স্টক</th>
                    <th className="py-2.5 px-4 text-right">মূল্য পরিবর্তন / মেমো</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-emerald-800/40 text-sm">
                  {paginatedMedicines.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-12 px-4 text-center text-emerald-300/70">
                        আপনার অনুসন্ধানের সাথে মিলে এমন কোনো ঔষধ পাওয়া যায়নি। অন্য নাম বা জেনেরিক দিয়ে চেষ্টা করুন।
                      </td>
                    </tr>
                  ) : (
                    paginatedMedicines.map((med) => {
                      const isSelected = activeMedicine?.id === med.id;
                      const stockQty =
                        stockByMedicine.get(med.id) ??
                        stockByMedicine.get(
                          `${med.brandName.trim().toLowerCase()}__${med.strength.trim().toLowerCase()}__${getShortDosageForm(med.dosageForm).toLowerCase()}`
                        ) ??
                        0;
                      const isWatched =
                        watchedIds.has(med.id) ||
                        watchedIds.has(med.brandName.toLowerCase());
                      const purchasePriceVal = getMedPurchasePrice(med);
                      const genericDosages =
                        med.availableDosages ||
                        Array.from(
                          dosagesByGeneric.get(med.genericName.toLowerCase()) || [
                            `${med.strength} (${med.dosageForm})`,
                          ]
                        ).join(', ');

                      return (
                        <tr
                          key={med.id}
                          onClick={() => setActiveMedicineId(med.id)}
                          className={`cursor-pointer transition-colors ${
                            isSelected
                              ? 'bg-[#153D32] font-medium'
                              : 'hover:bg-[#0E241E]'
                          }`}
                        >
                          <td className="py-3 px-4">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="font-bold text-white">
                                {med.brandName}
                              </span>
                              {/* Cart Action Buttons right beside product name */}
                              <div className="inline-flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
                                <button
                                  type="button"
                                  onClick={() => {
                                    handleAddPos(med, med.unitsPerStrip || 10);
                                  }}
                                  title="বিক্রয় কার্ট / Sell Cart-এ যোগ করুন"
                                  className="px-2 py-0.5 text-[11px] font-bold text-[#042A21] bg-[#24CFA4] hover:bg-[#1EC097] rounded inline-flex items-center gap-1 transition-all cursor-pointer active:scale-95 whitespace-nowrap"
                                >
                                  <ShoppingCart className="w-3 h-3" />
                                  <span>বিক্রয়</span>
                                </button>
                                {onAddToPurchaseCart && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      onAddToPurchaseCart(med, med.unitsPerStrip || 10);
                                      setAddedFeedbackId(med.id);
                                      setTimeout(() => setAddedFeedbackId(null), 1200);
                                    }}
                                    title="ক্রয় কার্ট / Purchase Cart-এ যোগ করুন"
                                    className="px-2 py-0.5 text-[11px] font-bold text-sky-200 bg-sky-950/70 hover:bg-sky-900/80 border border-sky-700/60 rounded inline-flex items-center gap-1 transition-all cursor-pointer active:scale-95 whitespace-nowrap"
                                  >
                                    <Package className="w-3 h-3 text-sky-300" />
                                    <span>ক্রয়</span>
                                  </button>
                                )}
                              </div>
                              <span className="px-1.5 py-0.5 text-[11px] font-mono font-bold bg-[#0E241E] text-[#45EBBE] border border-emerald-700/60 rounded">
                                {getShortDosageForm(med.dosageForm)} · {med.strength}
                              </span>
                              {med.hasPriceOverride && (
                                <span className="px-1.5 py-0.5 text-[10px] font-semibold bg-amber-950/60 text-amber-300 border border-amber-700/60 rounded">
                                  মূল্য আপডেটকৃত
                                </span>
                              )}
                            </div>
                            <div className="text-xs text-emerald-300/70 mt-0.5">
                              {med.dosageForm} · {med.packSize}
                            </div>
                            <div className="text-xs text-[#45EBBE] mt-0.5">
                              উপলব্ধ ডোজ: {genericDosages}
                            </div>
                          </td>

                          <td className="py-3 px-3 text-emerald-100">
                            <div className="font-medium text-xs sm:text-sm">
                              {med.genericName}
                            </div>
                            <div className="text-xs text-emerald-300/65 truncate max-w-[160px]">
                              {med.indication}
                            </div>
                          </td>

                          <td className="py-3 px-3 text-xs text-emerald-200/80">
                            {med.companyName}
                          </td>

                          <td className="py-3 px-3 text-right font-mono tabular-nums text-emerald-100">
                            <div className="font-semibold text-sky-300">
                              ৳{purchasePriceVal.toFixed(2)}
                            </div>
                            <div className="text-[10px] font-normal text-emerald-300/60">
                              প্রতি {getUnitLabelForForm(med.dosageForm)} ক্রয়
                            </div>
                          </td>

                          <td className="py-3 px-3 text-right font-mono tabular-nums font-semibold text-white">
                            <div className="text-[#45EBBE] font-bold">
                              ৳{med.unitPrice.toFixed(2)}
                            </div>
                            <div className="text-[10px] font-normal text-emerald-300/70">
                              পাতা: ৳{med.stripPrice.toFixed(2)}
                            </div>
                          </td>

                          <td className="py-3 px-3 text-right font-mono tabular-nums text-xs">
                            {stockQty > 0 ? (
                              <div>
                                <div className="text-[#45EBBE] font-semibold">
                                  {stockQty} {getUnitLabelForForm(med.dosageForm)}
                                </div>
                                <div className="text-[11px] font-bold text-white">
                                  বিক্রয়: ৳{(stockQty * med.unitPrice).toLocaleString('en-BD', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                                </div>
                              </div>
                            ) : (
                              <span className="text-emerald-300/50">স্টকে নেই</span>
                            )}
                          </td>

                          <td
                            className="py-3 px-4 text-right"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <div className="flex items-center justify-end gap-1">
                              <button
                                type="button"
                                onClick={() => onTogglePriceWatch(med)}
                                title={
                                  isWatched
                                    ? 'মূল্য নিরীক্ষণ চালু আছে (বাতিল করতে ক্লিক করুন)'
                                    : 'এই ঔষধের দাম ট্র্যাক করুন'
                                }
                                className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                                  isWatched
                                    ? 'bg-amber-950/70 text-amber-300 border border-amber-700/60'
                                    : 'text-emerald-300/60 hover:text-white hover:bg-[#153D32]'
                                }`}
                              >
                                {isWatched ? (
                                  <BellRing className="w-3.5 h-3.5" />
                                ) : (
                                  <Bell className="w-3.5 h-3.5" />
                                )}
                              </button>

                              <button
                                type="button"
                                onClick={() => openEditMedicineModal(med)}
                                title="ক্রয় মূল্য ও বিক্রয় মূল্য পরিবর্তন করুন"
                                className="px-2 py-1 text-xs font-medium text-emerald-100 bg-[#0E241E] hover:bg-[#153D32] border border-emerald-800/60 rounded-lg transition-colors flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
                              >
                                <Edit3 className="w-3 h-3" />
                                <span>মূল্য পরিবর্তন</span>
                              </button>

                              {confirmDeleteId === `tbl::${med.id}` ? (
                                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 bg-rose-950/70 border border-rose-700/60 rounded-lg text-[11px]">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      void onDeleteCustomMedicine(med.id);
                                      setMedexLiveResults((prev) => prev.filter((item) => item.id !== med.id));
                                      setConfirmDeleteId(null);
                                    }}
                                    className="px-1.5 py-0.5 bg-rose-600 text-white font-bold rounded cursor-pointer"
                                  >
                                    ডিলিট
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteId(null)}
                                    className="px-1 text-emerald-200 hover:text-white cursor-pointer"
                                  >
                                    ✕
                                  </button>
                                </span>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(`tbl::${med.id}`)}
                                  title="এই ঔষধটি ডিলিট করুন"
                                  className="p-1.5 text-emerald-300/60 hover:text-rose-400 hover:bg-rose-950/60 rounded-lg transition-colors cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}

                              <button
                                type="button"
                                onClick={() => handleAddPos(med, med.unitsPerStrip || 10)}
                                title="বিক্রয় কার্ট (POS)-এ যোগ করুন"
                                className="px-2 py-1 text-xs font-bold text-[#042A21] bg-[#24CFA4] hover:bg-[#1EC097] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer flex items-center gap-1"
                              >
                                <ShoppingCart className="w-3 h-3" />
                                <span>{addedFeedbackId === med.id ? 'যুক্ত ✓' : '+বিক্রয়'}</span>
                              </button>

                              {onAddToPurchaseCart && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    onAddToPurchaseCart(med, med.unitsPerStrip || 10);
                                    setAddedFeedbackId(med.id);
                                    setTimeout(() => setAddedFeedbackId(null), 1200);
                                  }}
                                  title="ক্রয় কার্ট (Purchase)-এ যোগ করুন"
                                  className="px-2 py-1 text-xs font-semibold text-sky-200 bg-sky-950/70 hover:bg-sky-900/80 border border-sky-700/60 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer flex items-center gap-1"
                                >
                                  <Package className="w-3 h-3 text-sky-300" />
                                  <span>+ক্রয়</span>
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
            )}

            {/* Pagination Footer for 21,000+ Medicines */}
            <div className="px-5 py-3 bg-[#0E241E] border-t border-emerald-800/50 flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="text-emerald-200/80 font-mono tabular-nums">
                দেখানো হচ্ছে: {filteredMedicines.length === 0 ? 0 : (safeMedPage - 1) * PAGE_SIZE + 1}–
                {Math.min(safeMedPage * PAGE_SIZE, filteredMedicines.length)} (মোট{' '}
                {filteredMedicines.length.toLocaleString()}টি ঔষধ)
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={safeMedPage <= 1}
                  onClick={() => setCurrentPage(1)}
                  className="px-2 py-1 bg-[#0A1915] border border-emerald-800/60 text-emerald-100 rounded-lg hover:bg-[#153D32] disabled:opacity-40 cursor-pointer"
                >
                  প্রথম
                </button>
                <button
                  type="button"
                  disabled={safeMedPage <= 1}
                  onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                  className="px-2.5 py-1 bg-[#0A1915] border border-emerald-800/60 text-emerald-100 rounded-lg hover:bg-[#153D32] disabled:opacity-40 flex items-center gap-1 cursor-pointer"
                >
                  <ChevronLeft className="w-3.5 h-3.5" /> পূর্ববর্তী
                </button>
                <span className="px-2.5 py-1 font-mono tabular-nums font-semibold text-white">
                  পৃষ্ঠা {safeMedPage} / {totalMedicinePages}
                </span>
                <button
                  type="button"
                  disabled={safeMedPage >= totalMedicinePages}
                  onClick={() => setCurrentPage((p) => Math.min(totalMedicinePages, p + 1))}
                  className="px-2.5 py-1 bg-[#0A1915] border border-emerald-800/60 text-emerald-100 rounded-lg hover:bg-[#153D32] disabled:opacity-40 flex items-center gap-1 cursor-pointer"
                >
                  পরবর্তী <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>

          {/* Right 5 Cols: Selected Medicine Details & Same Generic Group Price Comparison */}
          <div className="xl:col-span-5 space-y-5">
            {activeMedicine ? (
              <>
                <div className="space-y-1.5">
                  <div className="text-xs font-bold text-[#45EBBE] flex items-center justify-between px-1">
                    <span>নির্বাচিত ঔষধের অফিসিয়াল MedEx ভিউ:</span>
                    <span className="text-[11px] font-medium text-emerald-300/75 font-mono">
                      {activeMedicine.companyName}
                    </span>
                  </div>
                  <MedExMedicineCard
                    medicine={activeMedicine}
                    allMedicines={catalog}
                    onSelectMedicine={(m) => setActiveMedicineId(m.id)}
                    onAddToPosCart={(m, q) => handleAddPos(m, q)}
                    onAddToPurchaseCart={
                      onAddToPurchaseCart
                        ? (m, q) => {
                            onAddToPurchaseCart(m, q);
                            setAddedFeedbackId(m.id);
                            setTimeout(() => setAddedFeedbackId(null), 1200);
                          }
                        : undefined
                    }
                    onOpenEditPrice={(m) => openEditMedicineModal(m)}
                    onAddVariant={(m) => openAddVariantModal(m)}
                    onDeleteMedicine={(m) => {
                      void onDeleteCustomMedicine(m.id);
                      setMedexLiveResults((prev) => prev.filter((item) => item.id !== m.id));
                      const fallback = filteredMedicines.find((item) => item.id !== m.id);
                      if (fallback) setActiveMedicineId(fallback.id);
                    }}
                    onDeleteVariant={
                      onDeleteMedicineVariant
                        ? (parentMed, varId, kind, sourceMedId) => {
                            void onDeleteMedicineVariant(parentMed, varId, kind, sourceMedId);
                            if (kind === 'family') {
                              setMedexLiveResults((prev) => prev.filter((item) => item.id !== varId));
                            }
                          }
                        : undefined
                    }
                  />
                </div>

                <div className="bg-[#112620] border border-emerald-800/50 rounded-2xl overflow-hidden">
                {/* Active Medicine Header Card */}
                <div className="p-4 sm:p-5 border-b border-emerald-800/50 bg-[#0E241E]">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="text-xs font-medium text-[#45EBBE]">
                        নির্বাচিত ঔষধের বিস্তারিত তথ্য ও ক্রয়-বিক্রয় মূল্যের তুলনা
                      </div>
                      <h2 className="text-lg font-bold text-white mt-0.5">
                        {activeMedicine.brandName} ({activeMedicine.strength})
                      </h2>
                      <p className="text-xs text-emerald-200/80 mt-0.5">
                        জেনেরিক: <strong className="text-white">{activeMedicine.genericName}</strong> · প্রস্তুতকারক:{' '}
                        <strong className="text-emerald-100">{activeMedicine.companyName}</strong>
                      </p>
                    </div>
                    <div className="text-right font-mono tabular-nums shrink-0 bg-[#0A1915] border border-emerald-800/60 rounded-xl px-3 py-2">
                      <div className="text-xs text-sky-300 font-semibold">
                        ক্রয় মূল্য: ৳{getMedPurchasePrice(activeMedicine).toFixed(2)}
                      </div>
                      <div className="text-base font-bold text-[#45EBBE] mt-0.5">
                        বিক্রয় (MRP): ৳{activeMedicine.unitPrice.toFixed(2)}
                      </div>
                      <div className="text-[11px] text-emerald-300/70">
                        পাতা বিক্রয়: ৳{activeMedicine.stripPrice.toFixed(2)}
                      </div>
                    </div>
                  </div>

                  <div className="mt-3 pt-3 border-t border-emerald-800/40 text-xs text-emerald-200/80 space-y-1">
                    <div>
                      <span className="font-semibold text-emerald-100">উপলব্ধ ডোজ (Available Dosages):</span>{' '}
                      {activeMedicine.availableDosages ||
                        Array.from(
                          dosagesByGeneric.get(activeMedicine.genericName.toLowerCase()) || [
                            `${activeMedicine.strength} (${activeMedicine.dosageForm})`,
                          ]
                        ).join(', ')}
                    </div>
                    <div>
                      <span className="font-semibold text-emerald-100">প্যাক সাইজ ও রেজিস্ট্রেশন:</span>{' '}
                      {activeMedicine.packSize} · DAR No: {activeMedicine.darNo}
                    </div>
                    <div>
                      <span className="font-semibold text-emerald-100">কাজ ও নির্দেশনা:</span>{' '}
                      {activeMedicine.indication}
                    </div>
                    <div>
                      <span className="font-semibold text-emerald-100">থেরাপিউটিক ক্লাস:</span>{' '}
                      {activeMedicine.therapeuticClass}
                    </div>
                  </div>

                  {/* Explicit Saved Variants Switcher */}
                  {activeMedicine.variants && activeMedicine.variants.length > 0 && (
                    <div className="mt-3 pt-3 border-t border-emerald-800/40">
                      <div className="flex items-center justify-between gap-2 mb-1.5">
                        <div className="text-[11px] font-bold text-[#45EBBE] flex items-center gap-1">
                          <Layers className="w-3.5 h-3.5 text-[#45EBBE]" />
                          <span>সংরক্ষিত ভ্যারিয়েন্টসমূহ ({activeMedicine.variants.length}টি আলাদা নাম):</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => openAddVariantModal(activeMedicine)}
                          className="text-[10px] font-bold text-[#45EBBE] hover:underline cursor-pointer"
                        >
                          + ভ্যারিয়েন্ট ম্যানেজ/যুক্ত করুন
                        </button>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {activeMedicine.variants.map((v) => {
                          const varCompId = `${activeMedicine.parentMedicineId || activeMedicine.id}__var__${v.id}`;
                          const isCurr = activeMedicine.id === varCompId;
                          const delKey = `dexp::${v.id}`;
                          const isConfirming = confirmDeleteDetailVarKey === delKey;
                          return (
                            <div
                              key={v.id}
                              className={`inline-flex items-center rounded-lg border overflow-hidden transition-all ${
                                isCurr
                                  ? 'bg-[#24CFA4] text-[#042A21] border-[#24CFA4] font-extrabold'
                                  : 'bg-[#0A1915] text-emerald-100 border-emerald-700/60'
                              }`}
                            >
                              <button
                                type="button"
                                onClick={() => setActiveMedicineId(varCompId)}
                                className="px-2.5 py-1 text-xs cursor-pointer flex items-center gap-1.5 hover:opacity-90"
                              >
                                <span className="font-bold">{v.variantName}</span>
                                <span className={`text-[10px] ${isCurr ? 'text-[#042A21]/80' : 'text-emerald-300/75'}`}>
                                  ({v.dosageForm} · {v.strength})
                                </span>
                                <span className={`font-mono tabular-nums font-bold ${isCurr ? 'text-[#042A21]' : 'text-[#45EBBE]'}`}>
                                  — ক্রয় ৳{Number(v.purchasePrice || v.unitPrice * 0.88).toFixed(2)} | বিক্রয় ৳{Number(v.unitPrice).toFixed(2)}
                                </span>
                              </button>
                              {onDeleteMedicineVariant && (
                                isConfirming ? (
                                  <span className="inline-flex items-center gap-1 px-1.5 py-1 bg-rose-950/80 text-rose-100 border-l border-rose-700/60 text-[10px]">
                                    <button
                                      type="button"
                                      onClick={() => {
                                        void onDeleteMedicineVariant(activeMedicine, v.id, 'explicit', v.sourceMedicineId);
                                        setConfirmDeleteDetailVarKey(null);
                                      }}
                                      className="px-1.5 py-0.5 bg-rose-600 text-white font-bold rounded cursor-pointer"
                                    >
                                      ডিলিট
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setConfirmDeleteDetailVarKey(null)}
                                      className="px-1 text-emerald-200 hover:text-white cursor-pointer"
                                    >
                                      ✕
                                    </button>
                                  </span>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteDetailVarKey(delKey)}
                                    className={`px-1.5 py-1 border-l transition-colors cursor-pointer ${
                                      isCurr
                                        ? 'border-[#042A21]/20 text-[#042A21] hover:bg-rose-600 hover:text-white'
                                        : 'border-emerald-800/60 text-rose-400 hover:bg-rose-950/60 hover:text-rose-200'
                                    }`}
                                    title={`${v.variantName} ভ্যারিয়েন্ট ডিলিট করুন`}
                                  >
                                    <Trash2 className="w-3 h-3" />
                                  </button>
                                )
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Quick Switcher for Specific Brand Family Variants */}
                  {activeBrandFormStrengthVariants.length > 0 && (
                    <div className="mt-3 pt-3 border-t border-emerald-800/40">
                      <div className="flex items-center justify-between gap-2 mb-1.5">
                        <div className="text-[11px] font-bold text-[#45EBBE]">
                          {activeMedicine.brandName}-এর উপলব্ধ সকল প্রকারভেদ ও মাত্রা ({activeBrandFormStrengthVariants.length}টি ধরন):
                        </div>
                        <span className="text-[10px] text-emerald-300/75 font-medium">
                          ক্লিক করে দেখুন অথবা ডিলিট করুন
                        </span>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {activeBrandFormStrengthVariants.map((v) => {
                          const isCurr = v.id === activeMedicine.id;
                          const delKey = `dfam::${v.id}`;
                          const isConfirming = confirmDeleteDetailVarKey === delKey;
                          return (
                            <div
                              key={v.id}
                              className={`inline-flex items-center rounded-lg border overflow-hidden transition-all ${
                                isCurr
                                  ? 'bg-[#24CFA4] text-[#042A21] border-[#24CFA4] font-extrabold'
                                  : 'bg-[#0A1915] text-emerald-100 border-emerald-800/60'
                              }`}
                            >
                              <button
                                type="button"
                                onClick={() => setActiveMedicineId(v.id)}
                                className="px-2.5 py-1 text-xs cursor-pointer flex items-center gap-1.5 hover:opacity-90"
                              >
                                <span>{formatBrandVariantLabel(v, activeMedicine.brandName)}</span>
                                <span
                                  className={`font-mono tabular-nums font-bold ${
                                    isCurr ? 'text-[#042A21]' : 'text-[#45EBBE]'
                                  }`}
                                >
                                  — ক্রয় ৳{getMedPurchasePrice(v).toFixed(2)} | বিক্রয় ৳{v.unitPrice.toFixed(2)}
                                </span>
                              </button>
                              {isConfirming ? (
                                <span className="inline-flex items-center gap-1 px-1.5 py-1 bg-rose-950/80 text-rose-100 border-l border-rose-700/60 text-[10px]">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      void onDeleteCustomMedicine(v.id);
                                      setMedexLiveResults((prev) => prev.filter((item) => item.id !== v.id));
                                      setConfirmDeleteDetailVarKey(null);
                                      if (isCurr) {
                                        const nextVar = activeBrandFormStrengthVariants.find((x) => x.id !== v.id);
                                        if (nextVar) setActiveMedicineId(nextVar.id);
                                      }
                                    }}
                                    className="px-1.5 py-0.5 bg-rose-600 text-white font-bold rounded cursor-pointer"
                                  >
                                    ডিলিট
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteDetailVarKey(null)}
                                    className="px-1 text-emerald-200 hover:text-white cursor-pointer"
                                  >
                                    ✕
                                  </button>
                                </span>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteDetailVarKey(delKey)}
                                  className={`px-1.5 py-1 border-l transition-colors cursor-pointer ${
                                    isCurr
                                      ? 'border-[#042A21]/20 text-[#042A21] hover:bg-rose-600 hover:text-white'
                                      : 'border-emerald-800/60 text-rose-400 hover:bg-rose-950/60 hover:text-rose-200'
                                  }`}
                                  title={`${v.brandName} ${v.strength} ভ্যারিয়েন্টটি ডিলিট করুন`}
                                >
                                  <Trash2 className="w-3 h-3" />
                                </button>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Action buttons on selected medicine */}
                  <div className="flex flex-wrap items-center gap-2 mt-3 pt-3 border-t border-emerald-800/40">
                    <button
                      type="button"
                      onClick={() => openEditMedicineModal(activeMedicine)}
                      className="px-3 py-1.5 text-xs font-extrabold bg-[#24CFA4] hover:bg-[#1EC097] text-[#042A21] rounded-xl flex items-center gap-1.5 cursor-pointer"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      ক্রয় ও বিক্রয় মূল্য পরিবর্তন করুন
                    </button>

                    <button
                      type="button"
                      onClick={() => onTogglePriceWatch(activeMedicine)}
                      className={`px-3 py-1.5 text-xs font-semibold rounded-xl flex items-center gap-1.5 cursor-pointer ${
                        watchedIds.has(activeMedicine.id) ||
                        watchedIds.has(activeMedicine.brandName.toLowerCase())
                          ? 'bg-amber-950/70 border border-amber-700/60 text-amber-300'
                          : 'bg-[#0A1915] border border-emerald-800/60 text-emerald-100 hover:bg-[#153D32]'
                      }`}
                    >
                      <BellRing className="w-3.5 h-3.5" />
                      {watchedIds.has(activeMedicine.id) ||
                      watchedIds.has(activeMedicine.brandName.toLowerCase())
                        ? 'মূল্য ট্র্যাকিং সক্রিয় আছে'
                        : 'মূল্য ট্র্যাক করুন'}
                    </button>

                    {confirmDeleteId === `det::${activeMedicine.id}` ? (
                      <div className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-rose-950/60 border border-rose-700/60 rounded-xl text-xs">
                        <span className="font-semibold text-rose-200">সত্যিই ডিলিট করবেন?</span>
                        <button
                          type="button"
                          onClick={() => {
                            const targetId = activeMedicine.id;
                            void onDeleteCustomMedicine(targetId);
                            setMedexLiveResults((prev) => prev.filter((item) => item.id !== targetId));
                            setConfirmDeleteId(null);
                            const nextMed = filteredMedicines.find((m) => m.id !== targetId);
                            if (nextMed) setActiveMedicineId(nextMed.id);
                          }}
                          className="px-2 py-0.5 bg-rose-600 hover:bg-rose-700 text-white font-bold rounded cursor-pointer"
                        >
                          হ্যাঁ, ডিলিট
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="px-2 py-0.5 bg-[#0A1915] border border-emerald-800/60 text-emerald-200 rounded cursor-pointer"
                        >
                          বাতিল
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(`det::${activeMedicine.id}`)}
                        className="px-3 py-1.5 text-xs font-semibold bg-rose-950/50 border border-rose-700/60 hover:bg-rose-900/60 text-rose-300 rounded-xl flex items-center gap-1.5 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        এই ঔষধটি ডিলিট করুন
                      </button>
                    )}
                  </div>

                  {/* Price Spread Summary inside this Generic Group */}
                  <div className="grid grid-cols-3 gap-3 mt-4 pt-3 border-t border-emerald-800/40">
                    <div>
                      <div className="text-xs text-emerald-300/70">একই গ্রুপের বিকল্প</div>
                      <div className="text-sm font-bold font-mono tabular-nums text-white mt-0.5">
                        {genericSubstitutes.length}টি ব্র্যান্ড
                      </div>
                    </div>
                    <div>
                      <div className="text-xs text-emerald-300/70">সর্বনিম্ন দর (পিস)</div>
                      <div className="text-sm font-bold font-mono tabular-nums text-[#45EBBE] mt-0.5">
                        ৳{lowestPriceInGroup.toFixed(2)}
                      </div>
                    </div>
                    <div>
                      <div className="text-xs text-emerald-300/70">সর্বোচ্চ দর (পিস)</div>
                      <div className="text-sm font-bold font-mono tabular-nums text-white mt-0.5">
                        ৳{highestPriceInGroup.toFixed(2)}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Comparison Table of All Brands in Same Generic + Strength */}
                <div className="px-5 py-3 border-b border-emerald-800/50 bg-[#0A1915] flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <ArrowRightLeft className="w-4 h-4 text-[#45EBBE]" />
                    <h3 className="text-xs font-semibold text-white">
                      একই জেনেরিক গ্রুপের ({activeMedicine.genericName} {activeMedicine.strength}) অন্য কোম্পানির ঔষধের দাম যাচাই ও তুলনা
                    </h3>
                  </div>
                </div>

                <div className="divide-y divide-emerald-800/40 max-h-[440px] overflow-y-auto">
                  {genericSubstitutes.map((sub, idx) => {
                    const isCurrent = sub.id === activeMedicine.id;
                    const isCheapest =
                      sub.unitPrice === lowestPriceInGroup &&
                      lowestPriceInGroup < highestPriceInGroup;
                    const priceDiffFromHighest = highestPriceInGroup - sub.unitPrice;
                    const savingsPct =
                      highestPriceInGroup > 0
                        ? Math.round((priceDiffFromHighest / highestPriceInGroup) * 100)
                        : 0;
                    const stockQty =
                      stockByMedicine.get(sub.id) ??
                      stockByMedicine.get(
                        `${sub.brandName.trim().toLowerCase()}__${sub.strength.trim().toLowerCase()}__${getShortDosageForm(sub.dosageForm).toLowerCase()}`
                      ) ??
                      0;
                    const subPurchasePrice = getMedPurchasePrice(sub);

                    return (
                      <div
                        key={sub.id}
                        className={`p-4 transition-colors ${
                          isCurrent ? 'bg-[#153D32]/60' : 'hover:bg-[#0E241E]'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div>
                            <div className="flex items-center gap-2">
                              <span className="text-xs font-mono tabular-nums text-emerald-400/60">
                                {String(idx + 1).padStart(2, '0')}.
                              </span>
                              <span className="font-semibold text-white text-sm">
                                {sub.brandName}
                              </span>
                              <span className="text-xs text-emerald-300/75">
                                {sub.strength} · {sub.dosageForm}
                              </span>
                            </div>
                            <div className="text-xs text-emerald-200/80 mt-0.5 pl-6">
                              {sub.companyName}
                            </div>
                            <div className="text-xs text-emerald-300/70 mt-1 pl-6 flex flex-wrap items-center gap-2">
                              <span>
                                দোকানে স্টক:{' '}
                                <strong
                                  className={
                                    stockQty > 0
                                      ? 'text-[#45EBBE] font-mono tabular-nums'
                                      : 'text-emerald-300/50'
                                  }
                                >
                                  {stockQty > 0
                                    ? `${stockQty} ${getUnitLabelForForm(sub.dosageForm)} (৳${(
                                        stockQty * sub.unitPrice
                                      ).toLocaleString('en-BD', {
                                        minimumFractionDigits: 2,
                                        maximumFractionDigits: 2,
                                      })})`
                                    : 'নেই'}
                                </strong>
                              </span>
                              <span>·</span>
                              {isCheapest ? (
                                <span className="text-[#45EBBE] font-semibold">
                                  সবচেয়ে সাশ্রয়ী বিকল্প ({savingsPct}% কম দাম)
                                </span>
                              ) : savingsPct > 0 ? (
                                <span className="text-emerald-200">
                                  সর্বোচ্চ দর থেকে {savingsPct}% সাশ্রয়ী
                                </span>
                              ) : (
                                <span>স্ট্যান্ডার্ড এমআরপি রেট</span>
                              )}
                            </div>
                          </div>

                          <div className="text-right shrink-0">
                            <div className="font-mono tabular-nums text-xs font-semibold text-sky-300">
                              ক্রয়: ৳{subPurchasePrice.toFixed(2)} / পিস
                            </div>
                            <div className="font-mono tabular-nums text-sm font-bold text-white">
                              বিক্রয়: ৳{sub.unitPrice.toFixed(2)} / পিস
                            </div>
                            <div className="font-mono tabular-nums text-xs text-emerald-300/70">
                              পাতা ({sub.unitsPerStrip}টি): ৳{sub.stripPrice.toFixed(2)}
                            </div>
                            <div className="flex items-center justify-end gap-1.5 mt-2">
                              <button
                                type="button"
                                onClick={() => openEditMedicineModal(sub)}
                                className="px-2 py-1 text-xs font-medium text-emerald-100 bg-[#0E241E] hover:bg-[#153D32] border border-emerald-800/60 rounded-lg transition-colors cursor-pointer"
                                title="ক্রয় মূল্য ও বিক্রয় মূল্য পরিবর্তন করুন"
                              >
                                মূল্য পরিবর্তন
                              </button>
                              <button
                                type="button"
                                onClick={() => onQuickAddInventory(sub)}
                                className="px-2 py-1 text-xs font-medium text-[#45EBBE] bg-[#153D32] hover:bg-[#1B4E40] border border-emerald-700/60 rounded-lg transition-colors flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
                                title="ইনভেন্টরি স্টকে যুক্ত করুন"
                              >
                                <PackagePlus className="w-3.5 h-3.5" />
                                স্টকে যোগ
                              </button>
                              <button
                                type="button"
                                onClick={() => handleAddPos(sub, 10)}
                                className="px-2.5 py-1 text-xs font-extrabold text-[#042A21] bg-[#24CFA4] hover:bg-[#1EC097] rounded-lg transition-colors flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
                              >
                                {addedFeedbackId === sub.id ? (
                                  <>
                                    <Check className="w-3.5 h-3.5" /> যুক্ত
                                  </>
                                ) : (
                                  <>
                                    <ShoppingCart className="w-3.5 h-3.5" /> ১ পাতা বিক্রি
                                  </>
                                )}
                              </button>
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {otherStrengthBrands.length > 0 && (
                  <div className="p-4 bg-[#0E241E] border-t border-emerald-800/50">
                    <div className="text-xs font-semibold text-emerald-100 mb-2">
                      একই জেনেরিকের অন্যান্য উপলব্ধ ডোজ (Available Dosages):
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {otherStrengthBrands.map((ob) => (
                        <button
                          key={ob.id}
                          type="button"
                          onClick={() => setActiveMedicineId(ob.id)}
                          className="px-2.5 py-1 text-xs bg-[#0A1915] border border-emerald-800/60 hover:border-[#24CFA4] rounded-lg text-emerald-100 font-medium transition-colors cursor-pointer font-mono tabular-nums"
                        >
                          {ob.brandName} {ob.strength} — ৳{ob.unitPrice.toFixed(2)}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </>
            ) : null}
          </div>
        </div>
      )}

      {/* Modal to Add or Edit Medicine & Change Purchase/Selling Price */}
      {showMedModal && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-[#112620] border border-emerald-800/60 rounded-2xl max-w-xl w-full p-5 sm:p-6 shadow-2xl max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-emerald-800/50">
              <h3 className="text-base font-bold text-white">
                {editingMed
                  ? `${editingMed.brandName} (${editingMed.strength})-এর ক্রয় মূল্য ও বিক্রয় মূল্য পরিবর্তন করুন`
                  : 'নতুন ওষুধ ও ক্রয়-বিক্রয় মূল্য তালিকা যুক্ত করুন'}
              </h3>
              <button
                type="button"
                onClick={() => setShowMedModal(false)}
                className="text-xs font-medium text-emerald-300/75 hover:text-white cursor-pointer"
              >
                বন্ধ করুন ✕
              </button>
            </div>

            {editingMed && (
              <div className="mt-3 p-3 bg-[#0E241E] border border-emerald-700/60 rounded-xl text-xs text-emerald-100 space-y-1">
                <div>
                  <strong className="text-[#45EBBE]">মূল ডাটাবেস প্রোডাক্ট সুরক্ষা:</strong> ডাটাবেসে থাকা মূল প্রোডাক্ট ডিলিট করা যাবে না, তবে এর <strong>ক্রয় মূল্য (Purchase Price)</strong> এবং <strong>বিক্রয় মূল্য (Selling Price / MRP)</strong> যেকোনো সময় পরিবর্তন করে সংরক্ষণ করা যাবে।
                </div>
                <div className="font-mono tabular-nums text-[11px] text-[#45EBBE]">
                  বর্তমান ক্রয় মূল্য: <strong>৳{getMedPurchasePrice(editingMed).toFixed(2)}</strong> · বর্তমান বিক্রয় মূল্য: <strong>৳{editingMed.unitPrice.toFixed(2)}</strong>
                </div>
              </div>
            )}

            <form onSubmit={handleSaveMedSubmit} className="space-y-3.5 pt-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {/* Brand Name Searchable & Selectable */}
                <div className="relative">
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-xs font-medium text-emerald-200">
                      ব্র্যান্ডের নাম (Medicine Name) *
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        setShowModalBrandList((v) => !v);
                        setShowModalGenericList(false);
                        setShowModalCompanyList(false);
                      }}
                      className="text-[11px] font-semibold text-[#45EBBE] hover:underline flex items-center gap-0.5 cursor-pointer"
                    >
                      লিস্ট দেখুন <ChevronDown className="w-3 h-3" />
                    </button>
                  </div>
                  <div className="relative">
                    <input
                      type="text"
                      required
                      value={medBrand}
                      onFocus={() => {
                        setShowModalBrandList(true);
                        setShowModalGenericList(false);
                        setShowModalCompanyList(false);
                      }}
                      onChange={(e) => {
                        setMedBrand(e.target.value);
                        setShowModalBrandList(true);
                      }}
                      placeholder="ঔষধের নাম সার্চ বা সিলেক্ট করুন..."
                      className="w-full pl-3 pr-8 py-2 text-sm text-white bg-[#0A1915] border border-emerald-800/60 rounded-lg focus:border-[#24CFA4] focus:outline-none placeholder-emerald-300/40"
                    />
                    <button
                      type="button"
                      onClick={() => setShowModalBrandList((v) => !v)}
                      className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-emerald-300/60 hover:text-white cursor-pointer"
                    >
                      <ChevronDown className="w-4 h-4" />
                    </button>
                  </div>
                  {showModalBrandList && (
                    <div className="absolute z-30 left-0 right-0 mt-1 bg-[#0A1915] border border-emerald-700/60 rounded-lg shadow-2xl max-h-48 overflow-y-auto divide-y divide-emerald-800/40">
                      {modalBrandMatches.map((m) => (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => {
                            setEditingMed(m);
                            setMedBrand(m.brandName);
                            setMedGeneric(m.genericName);
                            setMedCompany(m.companyName);
                            setMedStrength(m.strength);
                            setMedForm(m.dosageForm);
                            setMedPackSize(m.packSize);
                            setMedPurchasePrice(getMedPurchasePrice(m).toFixed(2));
                            setMedUnitPrice(m.unitPrice.toFixed(2));
                            setMedStripPrice(m.stripPrice.toFixed(2));
                            setMedClass(m.therapeuticClass);
                            setMedIndication(m.indication);
                            setModalVariants(Array.isArray(m.variants) ? m.variants.map((vr) => ({ ...vr })) : []);
                            setShowModalBrandList(false);
                          }}
                          className="w-full text-left px-3 py-1.5 text-xs hover:bg-[#153D32] flex items-center justify-between cursor-pointer"
                        >
                          <div>
                            <div className="font-bold text-white">
                              {m.brandName} <span className="font-normal text-emerald-300/75">{m.strength}</span>
                            </div>
                            <div className="text-[11px] text-emerald-300/70">{m.genericName} · {m.companyName}</div>
                          </div>
                          <span className="font-mono tabular-nums text-[#45EBBE] font-semibold">
                            ক্রয় ৳{getMedPurchasePrice(m).toFixed(2)} | বিক্রয় ৳{m.unitPrice.toFixed(2)}
                          </span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {/* Generic Name Searchable & Selectable */}
                <div className="relative">
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-xs font-medium text-emerald-200">
                      জেনেরিক নাম (Generic Name) *
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        setShowModalGenericList((v) => !v);
                        setShowModalBrandList(false);
                        setShowModalCompanyList(false);
                      }}
                      className="text-[11px] font-semibold text-[#45EBBE] hover:underline flex items-center gap-0.5 cursor-pointer"
                    >
                      লিস্ট দেখুন <ChevronDown className="w-3 h-3" />
                    </button>
                  </div>
                  <div className="relative">
                    <input
                      type="text"
                      required
                      value={medGeneric}
                      onFocus={() => {
                        setShowModalGenericList(true);
                        setShowModalBrandList(false);
                        setShowModalCompanyList(false);
                      }}
                      onChange={(e) => {
                        setMedGeneric(e.target.value);
                        setShowModalGenericList(true);
                      }}
                      placeholder="জেনেরিক নাম সার্চ বা সিলেক্ট করুন..."
                      className="w-full pl-3 pr-8 py-2 text-sm text-white bg-[#0A1915] border border-emerald-800/60 rounded-lg focus:border-[#24CFA4] focus:outline-none placeholder-emerald-300/40"
                    />
                    <button
                      type="button"
                      onClick={() => setShowModalGenericList((v) => !v)}
                      className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-emerald-300/60 hover:text-white cursor-pointer"
                    >
                      <ChevronDown className="w-4 h-4" />
                    </button>
                  </div>
                  {showModalGenericList && (
                    <div className="absolute z-30 left-0 right-0 mt-1 bg-[#0A1915] border border-emerald-700/60 rounded-lg shadow-2xl max-h-48 overflow-y-auto divide-y divide-emerald-800/40">
                      {modalGenericMatches.map((g) => (
                        <button
                          key={g.id}
                          type="button"
                          onClick={() => {
                            setMedGeneric(g.genericName);
                            setMedClass(g.therapeuticClass);
                            setMedIndication(g.indication);
                            setShowModalGenericList(false);
                          }}
                          className="w-full text-left px-3 py-1.5 text-xs hover:bg-[#153D32] cursor-pointer"
                        >
                          <div className="font-semibold text-white">{g.genericName}</div>
                          <div className="text-[11px] text-emerald-300/70">{g.therapeuticClass}</div>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {/* Company Name Searchable & Selectable */}
                <div className="relative">
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-xs font-medium text-emerald-200">
                      প্রস্তুতকারক কোম্পানি (Company Name) *
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        setShowModalCompanyList((v) => !v);
                        setShowModalBrandList(false);
                        setShowModalGenericList(false);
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
                      value={medCompany}
                      onFocus={() => {
                        setShowModalCompanyList(true);
                        setShowModalBrandList(false);
                        setShowModalGenericList(false);
                      }}
                      onChange={(e) => {
                        setMedCompany(e.target.value);
                        setShowModalCompanyList(true);
                      }}
                      placeholder="কোম্পানির নাম সার্চ বা সিলেক্ট করুন..."
                      className="w-full pl-3 pr-8 py-2 text-sm text-white bg-[#0A1915] border border-emerald-800/60 rounded-lg focus:border-[#24CFA4] focus:outline-none placeholder-emerald-300/40"
                    />
                    <button
                      type="button"
                      onClick={() => setShowModalCompanyList((v) => !v)}
                      className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-emerald-300/60 hover:text-white cursor-pointer"
                    >
                      <ChevronDown className="w-4 h-4" />
                    </button>
                  </div>
                  {showModalCompanyList && (
                    <div className="absolute z-30 left-0 right-0 mt-1 bg-[#0A1915] border border-emerald-700/60 rounded-lg shadow-2xl max-h-52 overflow-y-auto divide-y divide-emerald-800/40">
                      {modalCompanyMatches.map((c) => (
                        <button
                          key={c}
                          type="button"
                          onClick={() => {
                            setMedCompany(c);
                            setShowModalCompanyList(false);
                          }}
                          className={`w-full text-left px-3 py-1.5 text-xs hover:bg-[#153D32] flex items-center justify-between cursor-pointer ${
                            medCompany === c ? 'bg-[#153D32] font-bold text-[#45EBBE]' : 'text-emerald-100'
                          }`}
                        >
                          <span>{c}</span>
                          {medCompany === c && <Check className="w-3.5 h-3.5 text-[#45EBBE] shrink-0" />}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
                <div>
                  <label className="block text-xs font-medium text-emerald-200 mb-1">
                    উপলব্ধ ডোজ / মাত্রা (mg / ml) *
                  </label>
                  <input
                    type="text"
                    required
                    value={medStrength}
                    onChange={(e) => handleModalStrengthChange(e.target.value)}
                    placeholder="যেমন: 500 mg / 60 ml / 250 mg"
                    className="w-full px-3 py-2 text-sm text-white bg-[#0A1915] border border-emerald-800/60 rounded-lg focus:border-[#24CFA4] focus:outline-none"
                  />
                </div>
              </div>

              {/* Medicine-Specific Variants or Fallback Strength Chips in Modal */}
              {modalBrandVariants.length > 0 ? (
                <div className="p-2.5 bg-[#0E241E] border border-emerald-800/50 rounded-xl space-y-1.5">
                  <div className="text-[11px] font-semibold text-[#45EBBE]">
                    {medBrand}-এর উপলব্ধ প্রকারভেদ ({modalBrandVariants.length}টি) — সিলেক্ট করলে সঠিক ফর্ম, মাত্রা ও ক্রয়-বিক্রয় দাম বসে যাবে:
                  </div>
                  <div className="flex flex-wrap gap-1.5 max-h-36 overflow-y-auto pr-1">
                    {modalBrandVariants.map((v) => {
                      const active =
                        medBrand.trim().toLowerCase() === v.brandName.toLowerCase() &&
                        medForm === v.dosageForm &&
                        medStrength.trim().toLowerCase() === v.strength.toLowerCase();
                      return (
                        <button
                          key={v.id}
                          type="button"
                          onClick={() => {
                            setEditingMed(v);
                            setMedBrand(v.brandName);
                            setMedGeneric(v.genericName);
                            setMedCompany(v.companyName);
                            setMedForm(v.dosageForm);
                            setMedStrength(v.strength);
                            setMedPackSize(v.packSize);
                            setMedPurchasePrice(getMedPurchasePrice(v).toFixed(2));
                            setMedUnitPrice(v.unitPrice.toFixed(2));
                            setMedStripPrice(v.stripPrice.toFixed(2));
                            setMedClass(v.therapeuticClass);
                            setMedIndication(v.indication);
                          }}
                          className={`px-2 py-1 text-[11px] rounded-lg border transition-colors cursor-pointer font-mono tabular-nums ${
                            active
                              ? 'bg-[#24CFA4] text-[#042A21] border-[#24CFA4] font-extrabold'
                              : 'bg-[#0A1915] text-emerald-100 border-emerald-800/60 hover:border-[#24CFA4]'
                          }`}
                        >
                          {formatBrandVariantLabel(v, medBrand)} (ক্রয় ৳{getMedPurchasePrice(v).toFixed(2)} | বিক্রয় ৳{v.unitPrice.toFixed(2)})
                        </button>
                      );
                    })}
                  </div>
                </div>
              ) : (
                <div className="p-2.5 bg-[#0E241E] border border-emerald-800/50 rounded-xl space-y-1.5">
                  <div className="text-[11px] font-semibold text-[#45EBBE]">
                    {modalFormMeta.shortCode} এর মাত্রা (mg / ml) সিলেক্ট করলে সে অনুপাতে দাম অটো-সেট হবে:
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {modalFormMeta.defaultStrengths.map((sOpt) => {
                      const active = medStrength.trim().toLowerCase() === sOpt.toLowerCase();
                      const pCalc = calculateProportionalMedicinePrice({
                        catalog,
                        brandName: medBrand,
                        genericName: medGeneric,
                        targetForm: medForm,
                        targetStrength: sOpt,
                        currentUnitPrice: parseFloat(medUnitPrice) || 6.0,
                      });
                      return (
                        <button
                          key={sOpt}
                          type="button"
                          onClick={() => handleModalStrengthChange(sOpt)}
                          className={`px-2 py-0.5 text-[11px] font-mono rounded-lg border transition-colors cursor-pointer ${
                            active
                              ? 'bg-[#24CFA4] text-[#042A21] border-[#24CFA4] font-extrabold'
                              : 'bg-[#0A1915] text-emerald-100 border-emerald-800/60 hover:border-[#24CFA4]'
                          }`}
                        >
                          {sOpt} (৳{pCalc.unitPrice.toFixed(2)})
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-emerald-200 mb-1">
                    ওষুধের ধরন / ফর্ম *
                  </label>
                  <select
                    value={medForm}
                    onChange={(e) => {
                      const nextForm = e.target.value as MedicineCatalogItem['dosageForm'];
                      const matchedVar = modalBrandVariants.find((v) => v.dosageForm === nextForm);
                      if (matchedVar) {
                        setEditingMed(matchedVar);
                        setMedBrand(matchedVar.brandName);
                        setMedGeneric(matchedVar.genericName);
                        setMedCompany(matchedVar.companyName);
                        setMedForm(matchedVar.dosageForm);
                        setMedStrength(matchedVar.strength);
                        setMedPackSize(matchedVar.packSize);
                        setMedPurchasePrice(getMedPurchasePrice(matchedVar).toFixed(2));
                        setMedUnitPrice(matchedVar.unitPrice.toFixed(2));
                        setMedStripPrice(matchedVar.stripPrice.toFixed(2));
                      } else {
                        handleModalFormChange(nextForm);
                      }
                    }}
                    className="w-full px-2.5 py-2 text-sm text-white border border-emerald-800/60 rounded-lg bg-[#0A1915] focus:border-[#24CFA4] focus:outline-none"
                  >
                    {modalBrandVariants.length > 0 ? (
                      <>
                        <optgroup label={`${medBrand}-এর উপলব্ধ ধরন`}>
                          {Array.from(new Set(modalBrandVariants.map((v) => v.dosageForm))).map(
                            (df) => (
                              <option key={df} value={df}>
                                {df} ({getShortDosageForm(df)})
                              </option>
                            )
                          )}
                        </optgroup>
                        <optgroup label="অন্যান্য কাস্টম ধরন">
                          {DOSAGE_FORM_OPTIONS.map((o) => (
                            <option key={o.value} value={o.value}>
                              {o.labelBn}
                            </option>
                          ))}
                        </optgroup>
                      </>
                    ) : (
                      DOSAGE_FORM_OPTIONS.map((o) => (
                        <option key={o.value} value={o.value}>
                          {o.labelBn}
                        </option>
                      ))
                    )}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-emerald-200 mb-1">
                    প্যাক সাইজ (Pack Size)
                  </label>
                  <input
                    type="text"
                    value={medPackSize}
                    onChange={(e) => setMedPackSize(e.target.value)}
                    className="w-full px-3 py-2 text-sm text-white bg-[#0A1915] border border-emerald-800/60 rounded-lg focus:border-[#24CFA4] focus:outline-none"
                  />
                </div>
              </div>

              {/* Purchase Price & Selling Price Editing Box */}
              <div className="p-3.5 bg-[#0E241E] border border-emerald-800/50 rounded-xl space-y-2.5">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <span className="text-xs font-bold text-white">
                    প্রোডাক্টের ক্রয় মূল্য এবং বিক্রয় মূল্য (পরিবর্তনযোগ্য)
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      const sell = parseFloat(medUnitPrice) || 0;
                      if (sell > 0) {
                        setMedPurchasePrice((sell * 0.88).toFixed(2));
                      }
                    }}
                    className="text-[11px] font-semibold text-sky-300 hover:underline cursor-pointer"
                  >
                    বিক্রয় মূল্যের ৮৮% অটো-ক্রয়মূল্য বসাও
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-sky-300 mb-1">
                      প্রতি {getUnitLabelForForm(medForm)} ক্রয় মূল্য (৳) *
                    </label>
                    <input
                      type="number"
                      step="any"
                      min="0.01"
                      required
                      value={medPurchasePrice}
                      onChange={(e) => setMedPurchasePrice(e.target.value)}
                      className="w-full px-3 py-2 text-sm font-mono tabular-nums font-bold text-sky-200 bg-[#0A1915] border border-sky-700/60 rounded-lg focus:border-sky-400 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#45EBBE] mb-1">
                      প্রতি {getUnitLabelForForm(medForm)} বিক্রয় মূল্য (৳) *
                    </label>
                    <input
                      type="number"
                      step="any"
                      min="0.01"
                      required
                      value={medUnitPrice}
                      onChange={(e) => {
                        setMedUnitPrice(e.target.value);
                        const val = parseFloat(e.target.value);
                        if (!Number.isNaN(val)) {
                          setMedStripPrice(formatCleanMoney(val * modalFormMeta.defaultUnitsPerStrip));
                        }
                      }}
                      className="w-full px-3 py-2 text-sm font-mono tabular-nums font-bold text-[#45EBBE] bg-[#0A1915] border border-emerald-700/60 rounded-lg focus:border-[#24CFA4] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-emerald-200 mb-1">
                      প্রতি {modalFormMeta.packLabelBn} বিক্রয় মূল্য (৳) *
                    </label>
                    <input
                      type="number"
                      step="any"
                      min="0.01"
                      required
                      value={medStripPrice}
                      onChange={(e) => setMedStripPrice(e.target.value)}
                      className="w-full px-3 py-2 text-sm font-mono tabular-nums text-white bg-[#0A1915] border border-emerald-800/60 rounded-lg focus:border-[#24CFA4] focus:outline-none"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between text-xs font-mono tabular-nums pt-1 text-emerald-200/80">
                  <span>
                    ক্রয় মূল্য: <strong className="text-sky-300">৳{(parseFloat(medPurchasePrice) || 0).toFixed(2)}</strong>
                  </span>
                  <span>
                    বিক্রয় মূল্য: <strong className="text-[#45EBBE]">৳{(parseFloat(medUnitPrice) || 0).toFixed(2)}</strong>
                  </span>
                  <span>
                    প্রতি এককে লাভ:{' '}
                    <strong className="text-[#45EBBE]">
                      ৳{Math.max(0, (parseFloat(medUnitPrice) || 0) - (parseFloat(medPurchasePrice) || 0)).toFixed(2)}
                    </strong>
                  </span>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-emerald-200 mb-1">
                  ব্যবহার ও নির্দেশনা (Indication)
                </label>
                <input
                  type="text"
                  value={medIndication}
                  onChange={(e) => setMedIndication(e.target.value)}
                  className="w-full px-3 py-2 text-sm text-white bg-[#0A1915] border border-emerald-800/60 rounded-lg focus:border-[#24CFA4] focus:outline-none"
                />
              </div>

              {/* Variants Management Section */}
              <div className="p-3.5 bg-[#0E241E] border border-emerald-700/60 rounded-xl space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-xs font-bold text-[#45EBBE] flex items-center gap-1.5">
                      <Layers className="w-4 h-4 text-[#45EBBE]" />
                      <span>ভ্যারিয়েন্ট ব্যবস্থাপনা (ডাটাবেসে &quot;{medBrand || 'মূল নাম'}&quot; নামে সংরক্ষণ হবে)</span>
                    </div>
                    <p className="text-[11px] text-emerald-300/75 mt-0.5">
                      এখানে যুক্ত প্রতিটি ভ্যারিয়েন্ট (যেমন: {medBrand || 'Seclo'} 20, {medBrand || 'Seclo'} 40, {medBrand || 'Seclo'} MUPS 20) ইনভয়েসে সার্চ করলে আলাদা নামে দেখাবে।
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleAddCustomVariantRow}
                    className="px-2.5 py-1 text-[11px] font-bold text-[#45EBBE] bg-[#153D32] hover:bg-[#1B4E40] border border-emerald-700/60 rounded-lg flex items-center gap-1 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>কাস্টম ভ্যারিয়েন্ট যোগ করুন</span>
                  </button>
                </div>

                {/* Attach existing medicine from database as a variant */}
                <div className="bg-[#0A1915] p-2.5 rounded-lg border border-emerald-800/60 space-y-2">
                  <label className="block text-[11px] font-bold text-emerald-100">
                    ডাটাবেস এ থাকা অন্য ঔষধ ভ্যারিয়েন্ট হিসেবে যুক্ত করুন (যেমন: Seclo 40, Seclo MUPS 20):
                  </label>
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-emerald-400/60 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={variantDbSearch}
                      onChange={(e) => setVariantDbSearch(e.target.value)}
                      placeholder="ডাটাবেস থেকে ঔষধ সার্চ করুন (নাম, মাত্রা বা জেনেরিক)..."
                      className="w-full pl-8 pr-7 py-1.5 text-xs text-white bg-[#112620] border border-emerald-800/60 rounded-lg focus:border-[#24CFA4] focus:outline-none placeholder-emerald-300/40"
                    />
                    {variantDbSearch && (
                      <button
                        type="button"
                        onClick={() => setVariantDbSearch('')}
                        className="absolute right-2 top-1/2 -translate-y-1/2 text-emerald-300/60 hover:text-white cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>

                  {variantDbMatches.length > 0 && (
                    <div className="max-h-40 overflow-y-auto divide-y divide-emerald-800/40 border border-emerald-800/50 rounded-lg">
                      {variantDbMatches.map((dbMed) => {
                        const suggestedVarName = buildDefaultVariantName(dbMed);
                        const alreadyAdded = modalVariants.some(
                          (v) =>
                            v.sourceMedicineId === dbMed.id ||
                            v.variantName.trim().toLowerCase() === suggestedVarName.trim().toLowerCase()
                        );
                        return (
                          <div
                            key={dbMed.id}
                            className="px-2.5 py-1.5 flex items-center justify-between gap-2 text-xs hover:bg-[#153D32]/60"
                          >
                            <div className="min-w-0">
                              <div className="font-bold text-white truncate">
                                {suggestedVarName}{' '}
                                <span className="font-normal text-emerald-300/75">
                                  ({dbMed.dosageForm} · {dbMed.strength})
                                </span>
                              </div>
                              <div className="text-[10px] text-emerald-300/70 truncate font-mono tabular-nums">
                                {dbMed.genericName} · {dbMed.companyName} · ক্রয় ৳{getMedPurchasePrice(dbMed).toFixed(2)} | বিক্রয় ৳{dbMed.unitPrice.toFixed(2)}
                              </div>
                            </div>
                            <button
                              type="button"
                              disabled={alreadyAdded}
                              onClick={() => handleAttachDbMedicineAsVariant(dbMed)}
                              className={`px-2 py-1 text-[11px] font-bold rounded-lg shrink-0 cursor-pointer ${
                                alreadyAdded
                                  ? 'bg-[#153D32] text-[#45EBBE] border border-emerald-700/60 cursor-default'
                                  : 'bg-[#24CFA4] hover:bg-[#1EC097] text-[#042A21]'
                              }`}
                            >
                              {alreadyAdded ? 'যুক্ত আছে ✓' : '+ যুক্ত করুন'}
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Editable List of Attached / Custom Variants */}
                {modalVariants.length > 0 && (
                  <div className="space-y-2">
                    <div className="text-[11px] font-bold text-[#45EBBE]">
                      সংরক্ষিত ভ্যারিয়েন্ট তালিকা ({modalVariants.length}টি — ইনভয়েসে এই নামগুলোতে সার্চ হবে):
                    </div>
                    <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                      {modalVariants.map((v, idx) => (
                        <div
                          key={v.id}
                          className="p-2.5 bg-[#0A1915] border border-emerald-800/60 rounded-lg space-y-2 text-xs"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[11px] font-bold text-[#45EBBE]">
                              ভ্যারিয়েন্ট #{idx + 1}
                              {v.sourceMedicineId ? ' (ডাটাবেস থেকে যুক্ত)' : ' (কাস্টম)'}
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                setModalVariants((prev) => prev.filter((item) => item.id !== v.id))
                              }
                              className="text-[11px] text-rose-400 hover:underline flex items-center gap-0.5 cursor-pointer"
                            >
                              <Trash2 className="w-3 h-3" /> মুছুন
                            </button>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                            <div>
                              <label className="block text-[10px] font-semibold text-emerald-300/75 mb-0.5">
                                ভ্যারিয়েন্ট নাম (ইনভয়েস সার্চ নাম) *
                              </label>
                              <input
                                type="text"
                                value={v.variantName}
                                onChange={(e) => {
                                  const val = e.target.value;
                                  setModalVariants((prev) =>
                                    prev.map((item) =>
                                      item.id === v.id ? { ...item, variantName: val } : item
                                    )
                                  );
                                }}
                                placeholder="যেমন: Seclo 20 / Seclo MUPS 20"
                                className="w-full px-2 py-1 text-xs font-bold text-white bg-[#112620] border border-emerald-800/60 rounded"
                              />
                            </div>
                            <div>
                              <label className="block text-[10px] font-semibold text-emerald-300/75 mb-0.5">
                                ধরণ (Form)
                              </label>
                              <select
                                value={v.dosageForm}
                                onChange={(e) => {
                                  const val = e.target.value;
                                  setModalVariants((prev) =>
                                    prev.map((item) =>
                                      item.id === v.id ? { ...item, dosageForm: val } : item
                                    )
                                  );
                                }}
                                className="w-full px-2 py-1 text-xs text-white border border-emerald-800/60 rounded bg-[#112620]"
                              >
                                {DOSAGE_FORM_OPTIONS.map((o) => (
                                  <option key={o.value} value={o.value}>
                                    {o.value}
                                  </option>
                                ))}
                              </select>
                            </div>
                            <div>
                              <label className="block text-[10px] font-semibold text-emerald-300/75 mb-0.5">
                                মাত্রা (Strength)
                              </label>
                              <input
                                type="text"
                                value={v.strength}
                                onChange={(e) => {
                                  const val = e.target.value;
                                  setModalVariants((prev) =>
                                    prev.map((item) =>
                                      item.id === v.id ? { ...item, strength: val } : item
                                    )
                                  );
                                }}
                                placeholder="20 mg / 40 mg"
                                className="w-full px-2 py-1 text-xs text-white bg-[#112620] border border-emerald-800/60 rounded"
                              />
                            </div>
                          </div>

                          <div className="grid grid-cols-3 gap-2">
                            <div>
                              <label className="block text-[10px] font-semibold text-sky-300 mb-0.5">
                                ক্রয় মূল্য (৳)
                              </label>
                              <input
                                type="number"
                                step="any"
                                value={v.purchasePrice}
                                onChange={(e) => {
                                  const val = parseFloat(e.target.value) || 0;
                                  setModalVariants((prev) =>
                                    prev.map((item) =>
                                      item.id === v.id ? { ...item, purchasePrice: val } : item
                                    )
                                  );
                                }}
                                className="w-full px-2 py-1 text-xs font-mono tabular-nums font-bold text-sky-200 bg-[#112620] border border-sky-700/60 rounded"
                              />
                            </div>
                            <div>
                              <label className="block text-[10px] font-semibold text-[#45EBBE] mb-0.5">
                                বিক্রয় মূল্য (৳)
                              </label>
                              <input
                                type="number"
                                step="any"
                                value={v.unitPrice}
                                onChange={(e) => {
                                  const val = parseFloat(e.target.value) || 0;
                                  setModalVariants((prev) =>
                                    prev.map((item) =>
                                      item.id === v.id
                                        ? {
                                            ...item,
                                            unitPrice: val,
                                            stripPrice: Number((val * 10).toFixed(2)),
                                          }
                                        : item
                                    )
                                  );
                                }}
                                className="w-full px-2 py-1 text-xs font-mono tabular-nums font-bold text-[#45EBBE] bg-[#112620] border border-emerald-700/60 rounded"
                              />
                            </div>
                            <div>
                              <label className="block text-[10px] font-semibold text-emerald-300/75 mb-0.5">
                                পাতা দর (৳)
                              </label>
                              <input
                                type="number"
                                step="any"
                                value={v.stripPrice}
                                onChange={(e) => {
                                  const val = parseFloat(e.target.value) || 0;
                                  setModalVariants((prev) =>
                                    prev.map((item) =>
                                      item.id === v.id ? { ...item, stripPrice: val } : item
                                    )
                                  );
                                }}
                                className="w-full px-2 py-1 text-xs font-mono tabular-nums text-white bg-[#112620] border border-emerald-800/60 rounded"
                              />
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-emerald-800/50">
                <button
                  type="button"
                  onClick={() => setShowMedModal(false)}
                  className="px-4 py-2 text-xs font-semibold text-emerald-100 bg-[#0E241E] hover:bg-[#153D32] border border-emerald-800/60 rounded-xl cursor-pointer"
                >
                  বাতিল
                </button>
                <button
                  type="submit"
                  disabled={submittingMed}
                  className="px-4 py-2 text-xs font-extrabold text-[#042A21] bg-[#24CFA4] hover:bg-[#1EC097] rounded-xl cursor-pointer disabled:opacity-50"
                >
                  {submittingMed ? 'সংরক্ষণ হচ্ছে...' : 'তথ্য ও ভ্যারিয়েন্ট সংরক্ষণ করুন'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
