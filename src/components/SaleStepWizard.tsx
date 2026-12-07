import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Barcode,
  Camera,
  CheckCircle2,
  Clock,
  Coins,
  Eye,
  FileText,
  Heart,
  Layers,
  Mic,
  MicOff,
  Minus,
  PauseCircle,
  PlayCircle,
  Plus,
  Printer,
  RefreshCw,
  Scale,
  Search,
  ShieldAlert,
  ShoppingCart,
  Sparkles,
  Stethoscope,
  Thermometer,
  Trash2,
  Upload,
  X,
  Zap,
} from 'lucide-react';
import {
  areSameMedicineIdentity,
  formatCleanMoney,
  getCanonicalMedicineIdentityKey,
} from '../data/bdMedicines';
import { getCustomerDueSummary } from '../utils/dueReconciliation';
import { isDueEntryItem, orderCartItemsWithDueLast } from '../utils/whatsappShare';
import { useBarcodeScanner, detectBarcodeFromVideoElement } from '../hooks/useBarcodeScanner';
import { checkCartDrugSafety, classifyControlledDrug } from '../utils/drugSafety';
import {
  calculateLoyaltyEarned,
  checkCustomerCreditLimit,
  getFefoBatchInfo,
} from '../utils/pharmacyIntelligence';
import { readPrescriptionViaAi, AiPrescriptionItem } from '../utils/persistentStorage';
import {
  CartItem,
  Customer,
  HeldPosCart,
  InventoryItem,
  InvoiceSealType,
  MedicineCatalogItem,
  PricingTier,
  StaffMember,
  Transaction,
} from '../types';

interface SpeechRecognitionResultEventLike {
  results?: ArrayLike<ArrayLike<{ transcript?: string }>>;
}

interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((ev: SpeechRecognitionResultEventLike) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

interface WindowWithSpeechRecognition extends Window {
  SpeechRecognition?: SpeechRecognitionCtor;
  webkitSpeechRecognition?: SpeechRecognitionCtor;
}

export interface SaleStepWizardProps {
  saleStep: 1 | 2 | 3 | 4;
  setSaleStep: (step: 1 | 2 | 3 | 4) => void;
  saleWorkflowMode: 'step_by_step' | 'all_in_one';
  setSaleWorkflowMode: (mode: 'step_by_step' | 'all_in_one') => void;

  // Patient Info & Chamber
  walkInName: string;
  setWalkInName: (name: string) => void;
  walkInPhone: string;
  setWalkInPhone: (phone: string) => void;
  patientAge: string;
  setPatientAge: (age: string) => void;
  patientSex: string;
  setPatientSex: (sex: string) => void;
  selectedSeal: InvoiceSealType;
  setSelectedSeal: (seal: InvoiceSealType) => void;

  // Clinical findings
  pharmacyFindings: Record<string, string>;
  setPharmacyFindings: React.Dispatch<React.SetStateAction<Record<string, string>>>;
  dentalFindings: Record<string, string>;
  setDentalFindings: React.Dispatch<React.SetStateAction<Record<string, string>>>;
  showClinicalPanel: boolean;
  setShowClinicalPanel: (show: boolean) => void;

  // Customer & Invoice
  customers: Customer[];
  selectedCustomerId: string;
  setSelectedCustomerId: (id: string) => void;
  saleInvoiceNo: string;
  setSaleInvoiceNo: (no: string) => void;
  saleDateStr: string;
  setSaleDateStr: (date: string) => void;
  paymentMethod: Transaction['paymentMethod'];
  setPaymentMethod: (m: Transaction['paymentMethod']) => void;

  // Custom Drug form
  saleCustomName: string;
  setSaleCustomName: (v: string) => void;
  saleCustomStrength: string;
  setSaleCustomStrength: (v: string) => void;
  saleCustomForm: string;
  setSaleCustomForm: (v: string) => void;
  saleCustomUnitPrice: string;
  setSaleCustomUnitPrice: (v: string) => void;
  saleCustomPurPrice: string;
  setSaleCustomPurPrice: (v: string) => void;
  saleCustomQty: string;
  setSaleCustomQty: (v: string) => void;
  saleCustomSaveCatalog: boolean;
  setSaleCustomSaveCatalog: (v: boolean) => void;
  saleCustomNameInputRef: React.RefObject<HTMLInputElement | null>;
  saleCustomPriceInputRef: React.RefObject<HTMLInputElement | null>;
  customProductForms: Array<{ value: string; label: string }>;

  // Search & Catalog
  medSearch: string;
  setMedSearch: (v: string) => void;
  saleSearchInputRef: React.RefObject<HTMLInputElement | null>;
  onOpenScanner?: () => void;
  quickSearchSaleMedicines: MedicineCatalogItem[];
  medexSaleSearching?: boolean;
  getStockForMed: (med: MedicineCatalogItem | CartItem) => number;
  getMedPurchasePrice: (med: MedicineCatalogItem | CartItem) => number;
  getOldEditedQtyForMed: (med: MedicineCatalogItem | CartItem) => number;

  // Cart operations
  posCart: CartItem[];
  cartSubTotal: number;
  discountStr: string;
  setDiscountStr: (v: string) => void;
  discountVal: number;
  grandTotal: number;
  paidAmountStr: string;
  setPaidAmountStr: (v: string) => void;
  dueAmount: number;
  totalSaleUnits: number;
  hasModifiedCartPrice: boolean;
  syncModifiedPrices: boolean;
  setSyncModifiedPrices: (v: boolean) => void;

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
  onUpdateCartItemDetails: (medId: string, updates: Partial<CartItem>) => void;
  onUpdateCartUnitPrice: (medId: string, price: number) => void;
  onUpdateCartPurchasePrice: (medId: string, price: number) => void;
  onUpdateCartQty: (medId: string, qty: number) => void;
  onRemoveFromCart: (medId: string) => void;
  onClearCart: () => void;

  // Status & Submit
  isEditingSale: boolean;
  submittingSale: boolean;
  handleSaleSubmit: (e: React.FormEvent) => void;
  submitSaleWithMode: (forceNew?: boolean) => Promise<void>;
  onPreviewCurrentSaleInvoice: (withPrice?: boolean) => void;
  activeStaff: StaffMember;
  transactions?: Transaction[];
  editingTxId?: string;
  inventory?: InventoryItem[];
  isPregnantOrLactating?: boolean;
  setIsPregnantOrLactating?: (v: boolean) => void;
  prescriptionImageDataUrl?: string;
  setPrescriptionImageDataUrl?: (v: string) => void;
  loyaltyPointsToRedeem?: number;
  setLoyaltyPointsToRedeem?: (n: number) => void;
  onRepeatCustomerOrder?: (tx: Transaction) => void;
  heldCarts?: HeldPosCart[];
  onHoldCurrentCart?: (label?: string) => void;
  onResumeHeldCart?: (holdId: string) => void;
  onDeleteHeldCart?: (holdId: string) => void;
  pricingTier?: PricingTier;
  onChangePricingTier?: (tier: PricingTier) => void;
  canViewCostsAndProfit?: boolean;
  paymentRefTxId?: string;
  setPaymentRefTxId?: (v: string) => void;
  patientWeightKg?: number;
  setPatientWeightKg?: (w: number | undefined) => void;
  onAddAiRxItemsToCart?: (items: AiPrescriptionItem[]) => Promise<void> | void;
}

export const SaleStepWizard: React.FC<SaleStepWizardProps> = ({
  saleStep,
  setSaleStep,
  saleWorkflowMode,
  setSaleWorkflowMode,
  walkInName,
  setWalkInName,
  walkInPhone,
  setWalkInPhone,
  patientAge,
  setPatientAge,
  patientSex,
  setPatientSex,
  selectedSeal,
  setSelectedSeal,
  pharmacyFindings,
  setPharmacyFindings,
  dentalFindings,
  setDentalFindings,
  showClinicalPanel,
  setShowClinicalPanel,
  customers,
  selectedCustomerId,
  setSelectedCustomerId,
  saleInvoiceNo,
  setSaleInvoiceNo,
  saleDateStr,
  setSaleDateStr,
  paymentMethod,
  setPaymentMethod,
  saleCustomName,
  setSaleCustomName,
  saleCustomStrength,
  setSaleCustomStrength,
  saleCustomForm,
  setSaleCustomForm,
  saleCustomUnitPrice,
  setSaleCustomUnitPrice,
  saleCustomPurPrice,
  setSaleCustomPurPrice,
  saleCustomQty,
  setSaleCustomQty,
  saleCustomSaveCatalog,
  setSaleCustomSaveCatalog,
  saleCustomNameInputRef,
  saleCustomPriceInputRef,
  customProductForms,
  medSearch,
  setMedSearch,
  saleSearchInputRef,
  onOpenScanner,
  quickSearchSaleMedicines,
  medexSaleSearching = false,
  getStockForMed,
  getMedPurchasePrice,
  getOldEditedQtyForMed,
  posCart,
  cartSubTotal,
  discountStr,
  setDiscountStr,
  grandTotal,
  paidAmountStr,
  setPaidAmountStr,
  dueAmount,
  totalSaleUnits,
  hasModifiedCartPrice,
  syncModifiedPrices,
  setSyncModifiedPrices,
  onAddToCart,
  onAddCustomToCart,
  onUpdateCartItemDetails,
  onUpdateCartUnitPrice,
  onUpdateCartPurchasePrice,
  onUpdateCartQty,
  onRemoveFromCart,
  onClearCart,
  isEditingSale,
  submittingSale,
  handleSaleSubmit,
  submitSaleWithMode,
  onPreviewCurrentSaleInvoice,
  activeStaff,
  transactions = [],
  editingTxId,
  inventory = [],
  isPregnantOrLactating = false,
  setIsPregnantOrLactating,
  prescriptionImageDataUrl = '',
  setPrescriptionImageDataUrl,
  loyaltyPointsToRedeem = 0,
  setLoyaltyPointsToRedeem,
  onRepeatCustomerOrder,
  heldCarts = [],
  onHoldCurrentCart,
  onResumeHeldCart,
  onDeleteHeldCart,
  pricingTier = 'retail',
  onChangePricingTier,
  canViewCostsAndProfit = true,
  paymentRefTxId = '',
  setPaymentRefTxId,
  patientWeightKg,
  setPatientWeightKg,
  onAddAiRxItemsToCart,
}) => {
  const hasAnyClinicalData = useMemo(() => {
    if (selectedSeal === 'iqbal_pharmacy') {
      return Object.values(pharmacyFindings).some((v) => v && v.trim().length > 0);
    }
    return Object.values(dentalFindings).some((v) => v && v.trim().length > 0);
  }, [selectedSeal, pharmacyFindings, dentalFindings]);

  const selectedCustomerObj = useMemo(
    () => (selectedCustomerId !== 'walk-in' ? customers.find((c) => c.id === selectedCustomerId) : undefined),
    [customers, selectedCustomerId]
  );

  const customerDueSummary = useMemo(
    () =>
      getCustomerDueSummary(
        transactions,
        {
          customerId: selectedCustomerId,
          customerName: selectedCustomerObj?.name || walkInName,
          customerPhone: selectedCustomerObj?.phone || walkInPhone,
          ledgerTotalDue: selectedCustomerObj?.totalDue || 0,
        },
        editingTxId
      ),
    [transactions, selectedCustomerId, selectedCustomerObj, walkInName, walkInPhone, editingTxId]
  );

  const dueAlreadyInCart = useMemo(
    () =>
      posCart
        .filter((i) => isDueEntryItem(i))
        .reduce((sum, i) => sum + i.unitPrice * Math.max(1, i.qty || 1), 0),
    [posCart]
  );

  const remainingSuggestedDue = useMemo(
    () => Math.max(0, Number((customerDueSummary.suggestedDue - dueAlreadyInCart).toFixed(2))),
    [customerDueSummary.suggestedDue, dueAlreadyInCart]
  );

  const customersWithDue = useMemo(() => {
    return customers
      .filter((c) => (c.totalDue || 0) > 0.009)
      .sort((a, b) => (b.totalDue || 0) - (a.totalDue || 0));
  }, [customers]);

  // Due (বকেয়া) Amount Entry Popup Modal State (amount starts strictly empty)
  const [showDueModal, setShowDueModal] = useState(false);
  const [dueAmountInput, setDueAmountInput] = useState('');
  const [editingDueMedId, setEditingDueMedId] = useState<string | null>(null);
  const [dueReconcileEnabled, setDueReconcileEnabled] = useState(true);
  const [dueSelectedInvoiceIds, setDueSelectedInvoiceIds] = useState<string[]>([]);

  const openDueModal = (existingDueItem?: CartItem) => {
    if (existingDueItem) {
      const amt = Number((existingDueItem.unitPrice * Math.max(1, existingDueItem.qty || 1)).toFixed(2));
      setEditingDueMedId(existingDueItem.medicineId);
      setDueAmountInput(amt > 0 ? String(amt) : '');
      setDueReconcileEnabled(existingDueItem.reconcilePreviousInvoices !== false);
      setDueSelectedInvoiceIds(
        existingDueItem.reconcileInvoiceIds || customerDueSummary.invoices.map((t) => t.id)
      );
    } else {
      setEditingDueMedId(null);
      setDueAmountInput('');
      setDueReconcileEnabled(true);
      setDueSelectedInvoiceIds([]);
    }
    setShowDueModal(true);
  };

  // Barcode Scanner + Camera BarcodeDetector + Safety + FEFO + Loyalty + Credit Limit
  const [barcodeInput, setBarcodeInput] = useState('');
  const [barcodeNotice, setBarcodeNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [showCameraBarcodeModal, setShowCameraBarcodeModal] = useState(false);
  const [cameraBarcodeError, setCameraBarcodeError] = useState<string | null>(null);
  const cameraVideoRef = useRef<HTMLVideoElement | null>(null);
  const cameraStreamRef = useRef<MediaStream | null>(null);
  const [rxCameraMode, setRxCameraMode] = useState<'attachment' | 'ai_scan' | null>(null);
  const [rxCameraFacing, setRxCameraFacing] = useState<'environment' | 'user'>('environment');
  const [rxCameraError, setRxCameraError] = useState<string | null>(null);
  const [rxUploadError, setRxUploadError] = useState<string | null>(null);
  const [showRxPreviewLightbox, setShowRxPreviewLightbox] = useState(false);
  const rxCameraVideoRef = useRef<HTMLVideoElement | null>(null);
  const rxCameraStreamRef = useRef<MediaStream | null>(null);

  const handleBarcodeScanned = (rawCode: string) => {
    const code = rawCode.trim();
    if (!code) return;
    const invHit =
      inventory.find((i) => (i.barcode || '').trim().toLowerCase() === code.toLowerCase()) ||
      inventory.find((i) => i.id.toLowerCase() === code.toLowerCase() || i.medicineId.toLowerCase() === code.toLowerCase());

    if (invHit) {
      const catHit = quickSearchSaleMedicines.find((m) => m.id === invHit.medicineId);
      const medObj: MedicineCatalogItem = catHit || {
        id: invHit.medicineId,
        brandName: invHit.brandName,
        genericName: invHit.genericName,
        companyName: invHit.companyName,
        strength: invHit.strength,
        dosageForm: (invHit.dosageForm as MedicineCatalogItem['dosageForm']) || 'Tablet',
        packSize: invHit.packSize,
        darNo: '',
        unitsPerStrip: invHit.unitsPerStrip || 10,
        ...(typeof invHit.unitsPerBox === 'number' && invHit.unitsPerBox > 0 ? { unitsPerBox: invHit.unitsPerBox } : {}),
        ...(typeof invHit.unitsPerCarton === 'number' && invHit.unitsPerCarton > 0 ? { unitsPerCarton: invHit.unitsPerCarton } : {}),
        purchasePrice: invHit.purchasePrice,
        unitPrice: invHit.unitPrice,
        stripPrice: invHit.stripPrice,
        therapeuticClass: '',
        indication: '',
      };
      onAddToCart(medObj, 1);
      setBarcodeNotice({ ok: true, text: `বারকোড যুক্ত হয়েছে: ${invHit.brandName} (${invHit.strength || ''})` });
      setBarcodeInput('');
      setTimeout(() => setBarcodeNotice(null), 2800);
      return;
    }

    const searchHit = quickSearchSaleMedicines.find(
      (m) => m.id.toLowerCase() === code.toLowerCase() || (m.darNo && m.darNo.toLowerCase() === code.toLowerCase())
    );
    if (searchHit) {
      onAddToCart(searchHit, 1);
      setBarcodeNotice({ ok: true, text: `যুক্ত হয়েছে: ${searchHit.brandName}` });
      setBarcodeInput('');
      setTimeout(() => setBarcodeNotice(null), 2800);
      return;
    }

    setMedSearch(code);
    setBarcodeNotice({ ok: false, text: `"${code}" বারকোডে সরাসরি স্টক মেলেনি — সার্চ বক্সে দেখানো হচ্ছে` });
    setTimeout(() => setBarcodeNotice(null), 3500);
  };

  useBarcodeScanner({
    enabled: !showDueModal && !showCameraBarcodeModal && rxCameraMode === null && !showRxPreviewLightbox,
    onScan: handleBarcodeScanned,
  });

  useEffect(() => {
    if (!showCameraBarcodeModal) {
      if (cameraStreamRef.current) {
        cameraStreamRef.current.getTracks().forEach((t) => t.stop());
        cameraStreamRef.current = null;
      }
      return;
    }
    let cancelled = false;
    let pollId: number | undefined;
    (async () => {
      setCameraBarcodeError(null);
      try {
        if (!navigator.mediaDevices?.getUserMedia) {
          setCameraBarcodeError('এই ব্রাউজারে ক্যামেরা অ্যাক্সেস সমর্থিত নয়। অনুগ্রহ করে USB বারকোড স্ক্যানার বা ম্যানুয়াল ইনপুট ব্যবহার করুন।');
          return;
        }
        const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        cameraStreamRef.current = stream;
        if (cameraVideoRef.current) {
          cameraVideoRef.current.srcObject = stream;
          await cameraVideoRef.current.play().catch((err) => {
            console.warn('Camera preview play warning:', err);
          });
        }
        pollId = window.setInterval(async () => {
          if (cancelled || !cameraVideoRef.current) return;
          const code = await detectBarcodeFromVideoElement(cameraVideoRef.current);
          if (code) {
            handleBarcodeScanned(code);
            setShowCameraBarcodeModal(false);
          }
        }, 450);
      } catch (err) {
        console.warn('Camera init warning:', err);
        setCameraBarcodeError('ক্যামেরা চালু করা যায়নি। অনুমতি প্রদান করুন অথবা বারকোড নম্বর লিখে Enter চাপুন।');
      }
    })();

    return () => {
      cancelled = true;
      if (pollId) window.clearInterval(pollId);
      if (cameraStreamRef.current) {
        cameraStreamRef.current.getTracks().forEach((t) => t.stop());
        cameraStreamRef.current = null;
      }
    };
  }, [showCameraBarcodeModal]);

  // Bengali Voice Search + Handwritten Rx AI Scanner + Out-of-Stock Generic Substitutes + Keyboard Shortcuts
  const [isListeningVoice, setIsListeningVoice] = useState(false);
  const [voiceFeedback, setVoiceFeedback] = useState<string | null>(null);
  const speechRecRef = useRef<SpeechRecognitionLike | null>(null);
  const [scanningRxAi, setScanningRxAi] = useState(false);
  const [rxAiStatus, setRxAiStatus] = useState<{ ok: boolean; text: string } | null>(null);

  const toggleBengaliVoiceSearch = () => {
    if (isListeningVoice && speechRecRef.current) {
      speechRecRef.current.stop();
      setIsListeningVoice(false);
      return;
    }
    const w = window as WindowWithSpeechRecognition;
    const RecCtor = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!RecCtor) {
      setVoiceFeedback('এই ব্রাউজারে বাংলা ভয়েস সার্চ সমর্থিত নয়।');
      setTimeout(() => setVoiceFeedback(null), 3200);
      return;
    }
    try {
      const rec = new RecCtor();
      rec.lang = 'bn-BD';
      rec.interimResults = false;
      rec.maxAlternatives = 1;
      rec.onresult = (ev) => {
        const transcript = ev.results?.[0]?.[0]?.transcript?.trim() || '';
        if (transcript) {
          const cleaned = transcript
            .replace(/(দাও|দিন|লাগবে|চাই|খোঁজো|খুঁজুন|ট্যাবলেট|ক্যাপসুল|সিরাপ)/g, ' ')
            .replace(/\s+/g, ' ')
            .trim();
          setMedSearch(cleaned || transcript);
          setVoiceFeedback(`শোনা হয়েছে: "${transcript}"`);
          setTimeout(() => setVoiceFeedback(null), 3200);
        }
      };
      rec.onerror = () => {
        setIsListeningVoice(false);
        setVoiceFeedback('ভয়েস শোনা যায়নি — আবার চেষ্টা করুন।');
        setTimeout(() => setVoiceFeedback(null), 2800);
      };
      rec.onend = () => {
        setIsListeningVoice(false);
      };
      speechRecRef.current = rec;
      setIsListeningVoice(true);
      rec.start();
    } catch (err) {
      console.warn('Voice recognition start failed:', err);
      setIsListeningVoice(false);
    }
  };

  const compressImageFileToDataUrl = (file: File, maxDim = 1100, maxBytes = 380000): Promise<string> =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('ছবির ফাইল পড়া যায়নি'));
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => reject(new Error('সঠিক ছবির ফরম্যাট নয়'));
        img.onload = () => {
          const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
          const canvas = document.createElement('canvas');
          canvas.width = Math.max(1, Math.round((img.width || 1) * scale));
          canvas.height = Math.max(1, Math.round((img.height || 1) * scale));
          const ctx = canvas.getContext('2d');
          if (!ctx) return reject(new Error('Canvas error'));
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          let q = 0.82;
          let url = canvas.toDataURL('image/jpeg', q);
          while (url.length > maxBytes && q > 0.35) {
            q -= 0.12;
            url = canvas.toDataURL('image/jpeg', q);
          }
          resolve(url);
        };
        img.src = String(reader.result || '');
      };
      reader.readAsDataURL(file);
    });

  useEffect(() => {
    if (!rxCameraMode) {
      if (rxCameraStreamRef.current) {
        rxCameraStreamRef.current.getTracks().forEach((t) => t.stop());
        rxCameraStreamRef.current = null;
      }
      setRxCameraError(null);
      return;
    }

    let cancelled = false;
    (async () => {
      setRxCameraError(null);
      if (rxCameraStreamRef.current) {
        rxCameraStreamRef.current.getTracks().forEach((t) => t.stop());
        rxCameraStreamRef.current = null;
      }
      try {
        if (!navigator.mediaDevices?.getUserMedia) {
          setRxCameraError(
            'এই ব্রাউজারে লাইভ ক্যামেরা সরাসরি চালু করা যাচ্ছে না। নিচের "ফোনের ক্যামেরা অ্যাপ" বাটনে চাপ দিন অথবা গ্যালারি থেকে আপলোড করুন।'
          );
          return;
        }
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: rxCameraFacing,
            width: { ideal: 1600 },
            height: { ideal: 1200 },
          },
          audio: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        rxCameraStreamRef.current = stream;
        if (rxCameraVideoRef.current) {
          rxCameraVideoRef.current.srcObject = stream;
          await rxCameraVideoRef.current.play().catch((err) => {
            console.warn('Prescription camera play warning:', err);
          });
        }
      } catch (err) {
        console.warn('Prescription camera init error:', err);
        setRxCameraError(
          'ক্যামেরা পারমিশন পাওয়া যায়নি বা ডিভাইসে ক্যামেরা চালু করা যায়নি। নিচের "ফোনের ক্যামেরা অ্যাপ" বাটন দিয়ে সরাসরি ছবি তুলুন অথবা ফাইল আপলোড করুন।'
        );
      }
    })();

    return () => {
      cancelled = true;
      if (rxCameraStreamRef.current) {
        rxCameraStreamRef.current.getTracks().forEach((t) => t.stop());
        rxCameraStreamRef.current = null;
      }
    };
  }, [rxCameraMode, rxCameraFacing]);

  const runAiRxScanFromDataUrl = async (dataUrl: string) => {
    setScanningRxAi(true);
    setRxAiStatus(null);
    try {
      if (setPrescriptionImageDataUrl && !prescriptionImageDataUrl) {
        setPrescriptionImageDataUrl(dataUrl);
      }
      const detected = await readPrescriptionViaAi(dataUrl);
      if (detected.length === 0) {
        setRxAiStatus({ ok: false, text: 'প্রেসক্রিপশনে কোনো ওষুধ শনাক্ত হয়নি — স্পষ্ট ছবি দিন।' });
      } else if (onAddAiRxItemsToCart) {
        await onAddAiRxItemsToCart(detected);
        setRxAiStatus({ ok: true, text: `${detected.length}টি ওষুধ প্রেসক্রিপশন থেকে কার্টে যুক্ত হয়েছে!` });
      } else {
        let added = 0;
        for (const item of detected) {
          const matched = quickSearchSaleMedicines.find((m) =>
            m.brandName.toLowerCase().includes(item.brandName.toLowerCase())
          );
          if (matched) {
            onAddToCart(matched, Math.max(1, item.suggestedQty || 10));
            onUpdateCartItemDetails(matched.id, {
              dosageSchedule: item.dosageInstruction || '',
              dosageDuration: item.durationDays ? `${item.durationDays} Days` : '',
            });
            added += 1;
          } else {
            await onAddCustomToCart({
              brandName: item.brandName,
              strength: item.strength || '',
              dosageForm: item.dosageForm || 'Tablet',
              unitPrice: 10,
              qty: Math.max(1, item.suggestedQty || 10),
              saveToCatalog: false,
            });
            added += 1;
          }
        }
        setRxAiStatus({ ok: true, text: `${added}টি ওষুধ প্রেসক্রিপশন থেকে কার্টে যুক্ত হয়েছে!` });
      }
    } catch (err) {
      setRxAiStatus({
        ok: false,
        text: err instanceof Error ? err.message : 'প্রেসক্রিপশন AI স্ক্যান ব্যর্থ হয়েছে।',
      });
    } finally {
      setScanningRxAi(false);
    }
  };

  const handleAiRxScanFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setScanningRxAi(true);
    setRxAiStatus(null);
    try {
      const dataUrl = await compressImageFileToDataUrl(file, 1280, 420000);
      await runAiRxScanFromDataUrl(dataUrl);
    } catch (err) {
      setRxAiStatus({
        ok: false,
        text: err instanceof Error ? err.message : 'প্রেসক্রিপশন ছবি প্রসেস করা যায়নি।',
      });
      setScanningRxAi(false);
    }
  };

  const handleCaptureRxFromCamera = async () => {
    const video = rxCameraVideoRef.current;
    if (!video || !video.videoWidth || !video.videoHeight) {
      setRxCameraError('ক্যামেরা ফ্রেম এখনো প্রস্তুত নয় — অনুগ্রহ করে ১ সেকেন্ড অপেক্ষা করে আবার চেষ্টা করুন।');
      return;
    }
    const maxDim = rxCameraMode === 'ai_scan' ? 1280 : 1100;
    const scale = Math.min(1, maxDim / Math.max(video.videoWidth, video.videoHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(video.videoWidth * scale));
    canvas.height = Math.max(1, Math.round(video.videoHeight * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      setRxCameraError('ছবি ক্যাপচার করা যায়নি।');
      return;
    }
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    let q = 0.84;
    let dataUrl = canvas.toDataURL('image/jpeg', q);
    while (dataUrl.length > 380000 && q > 0.38) {
      q -= 0.1;
      dataUrl = canvas.toDataURL('image/jpeg', q);
    }

    const mode = rxCameraMode;
    setRxCameraMode(null);
    setRxUploadError(null);

    if (mode === 'attachment') {
      setPrescriptionImageDataUrl?.(dataUrl);
    } else if (mode === 'ai_scan') {
      await runAiRxScanFromDataUrl(dataUrl);
    }
  };

  useEffect(() => {
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'F2') {
        ev.preventDefault();
        if (saleWorkflowMode === 'step_by_step' && saleStep !== 3) {
          setSaleStep(3);
        }
        setTimeout(() => saleSearchInputRef.current?.focus(), 40);
      } else if (ev.key === 'F4' && onHoldCurrentCart && posCart.length > 0) {
        ev.preventDefault();
        onHoldCurrentCart();
      } else if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === 'p') {
        if (posCart.length > 0) {
          ev.preventDefault();
          onPreviewCurrentSaleInvoice(true);
        }
      } else if ((ev.ctrlKey || ev.metaKey) && ev.key === 'Enter') {
        if (posCart.length > 0 && !submittingSale) {
          ev.preventDefault();
          void submitSaleWithMode(false);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [saleWorkflowMode, saleStep, posCart.length, submittingSale, onHoldCurrentCart]);

  const outOfStockSubstitutes = useMemo(() => {
    const q = medSearch.trim();
    if (q.length < 2 || quickSearchSaleMedicines.length === 0) return [];
    const zeroStockMatches = quickSearchSaleMedicines.filter((m) => getStockForMed(m) <= 0);
    if (zeroStockMatches.length === 0) return [];
    const targetGenerics = new Set(
      zeroStockMatches
        .map((m) => (m.genericName || '').trim().toLowerCase())
        .filter((g) => g.length >= 3 && g !== 'n/a')
    );
    if (targetGenerics.size === 0) return [];
    const subs: MedicineCatalogItem[] = [];
    const seenBuckets = new Map<string, InventoryItem[]>();
    for (const inv of inventory) {
      if ((inv.stockQty || 0) <= 0) continue;
      const g = (inv.genericName || '').trim().toLowerCase();
      if (!targetGenerics.has(g)) continue;
      const key = getCanonicalMedicineIdentityKey(inv);
      const bucket = seenBuckets.get(key) || [];
      if (bucket.some((existing) => areSameMedicineIdentity(existing, inv))) continue;
      bucket.push(inv);
      seenBuckets.set(key, bucket);
      subs.push({
        id: inv.medicineId || inv.id,
        brandName: inv.brandName,
        genericName: inv.genericName,
        companyName: inv.companyName,
        strength: inv.strength,
        dosageForm: (inv.dosageForm as MedicineCatalogItem['dosageForm']) || 'Tablet',
        packSize: inv.packSize,
        darNo: '',
        unitsPerStrip: inv.unitsPerStrip || 10,
        ...(typeof inv.unitsPerBox === 'number' && inv.unitsPerBox > 0 ? { unitsPerBox: inv.unitsPerBox } : {}),
        ...(typeof inv.unitsPerCarton === 'number' && inv.unitsPerCarton > 0 ? { unitsPerCarton: inv.unitsPerCarton } : {}),
        purchasePrice: inv.purchasePrice,
        unitPrice: inv.unitPrice,
        stripPrice: inv.stripPrice,
        therapeuticClass: '',
        indication: '',
      });
      if (subs.length >= 6) break;
    }
    return subs;
  }, [medSearch, quickSearchSaleMedicines, inventory]);

  const safetyAlerts = useMemo(
    () =>
      checkCartDrugSafety({
        items: posCart,
        patientAge,
        patientSex,
        patientWeightKg,
        patientAllergies: selectedCustomerObj?.allergies,
        isPregnantOrLactating,
      }),
    [posCart, patientAge, patientSex, patientWeightKg, selectedCustomerObj, isPregnantOrLactating]
  );

  const creditLimitCheck = useMemo(
    () =>
      checkCustomerCreditLimit({
        currentDue: selectedCustomerObj?.totalDue || 0,
        newDue: dueAmount,
        creditLimit: selectedCustomerObj?.creditLimit,
      }),
    [selectedCustomerObj, dueAmount]
  );

  const customerPastSales = useMemo(() => {
    if (!selectedCustomerObj && (!walkInPhone || walkInPhone === 'N/A')) return [];
    const targetId = selectedCustomerObj?.id;
    const targetDigits = (selectedCustomerObj?.phone || walkInPhone || '').replace(/[^0-9]/g, '');
    return transactions
      .filter((t) => {
        if (t.txType !== 'sale') return false;
        if (targetId && t.partyId === targetId) return true;
        if (targetDigits.length >= 6) {
          const pDigits = (t.partyPhone || '').replace(/[^0-9]/g, '');
          return pDigits.endsWith(targetDigits.slice(-10));
        }
        return false;
      })
      .slice(0, 3);
  }, [transactions, selectedCustomerObj, walkInPhone]);

  const projectedEarnedPoints = useMemo(() => {
    const paidNum = paidAmountStr.trim() === '' ? grandTotal : Math.max(0, Math.min(grandTotal, parseFloat(paidAmountStr) || 0));
    return calculateLoyaltyEarned(paidNum);
  }, [paidAmountStr, grandTotal]);

  const handlePrescriptionUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !setPrescriptionImageDataUrl) return;
    setRxUploadError(null);
    try {
      const dataUrl = await compressImageFileToDataUrl(file, 1100, 380000);
      setPrescriptionImageDataUrl(dataUrl);
      setRxCameraMode(null);
    } catch (err) {
      console.warn('Prescription image upload error:', err);
      setRxUploadError(err instanceof Error ? err.message : 'প্রেসক্রিপশনের ছবি আপলোড করা যায়নি।');
    }
  };

  const renderPrescriptionAttachmentCard = () => {
    if (!setPrescriptionImageDataUrl) return null;
    return (
      <div className="p-3 bg-[#0E241E] border border-emerald-800/60 rounded-xl space-y-2.5 text-xs">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Camera className="w-4 h-4 text-[#45EBBE] shrink-0" />
            <div className="min-w-0">
              <div className="font-bold text-white truncate">প্রেসক্রিপশন ছবি সংযুক্তি</div>
              <div className="text-[10.5px] text-emerald-300/70">
                সরাসরি ছবি তুলুন অথবা ডিভাইস থেকে আপলোড করুন
              </div>
            </div>
          </div>

          {prescriptionImageDataUrl && (
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => setShowRxPreviewLightbox(true)}
                className="group relative rounded-lg overflow-hidden border border-emerald-600/80 cursor-pointer"
                title="প্রেসক্রিপশন বড় করে দেখুন"
              >
                <img
                  src={prescriptionImageDataUrl}
                  alt="Rx"
                  className="w-9 h-9 object-cover"
                />
              </button>
              <button
                type="button"
                onClick={() => setShowRxPreviewLightbox(true)}
                className="px-2 py-1 text-[11px] font-bold bg-[#153D32] hover:bg-[#1B4E40] text-[#45EBBE] border border-emerald-700/60 rounded-lg inline-flex items-center gap-1 cursor-pointer"
              >
                <Eye className="w-3 h-3" />
                <span>দেখুন</span>
              </button>
              <button
                type="button"
                onClick={() => setPrescriptionImageDataUrl('')}
                className="p-1 text-rose-300 hover:text-rose-200 hover:bg-rose-950/60 rounded cursor-pointer"
                title="প্রেসক্রিপশন ছবি মুছুন"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}
        </div>

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => {
              setRxUploadError(null);
              setRxCameraMode('attachment');
            }}
            className="px-2.5 py-2 bg-[#24CFA4] hover:bg-[#1EC097] text-[#042A21] rounded-lg font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors"
          >
            <Camera className="w-3.5 h-3.5 shrink-0" />
            <span>{prescriptionImageDataUrl ? 'আবার ছবি তুলুন' : 'সরাসরি ছবি তুলুন'}</span>
          </button>

          <label className="px-2.5 py-2 bg-[#153D32] hover:bg-[#1B4E40] text-[#45EBBE] border border-emerald-700/60 rounded-lg font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors">
            <Upload className="w-3.5 h-3.5 shrink-0" />
            <span>{prescriptionImageDataUrl ? 'নতুন আপলোড' : 'ছবি আপলোড করুন'}</span>
            <input
              type="file"
              accept="image/*"
              onChange={handlePrescriptionUpload}
              className="hidden"
            />
          </label>
        </div>

        {rxUploadError && (
          <div className="text-[11px] font-semibold text-rose-200 bg-rose-950/50 border border-rose-700/60 rounded-lg px-2.5 py-1.5">
            {rxUploadError}
          </div>
        )}
      </div>
    );
  };

  const handleQuickAddPreviousDue = async (specificInvoice?: Transaction, explicitAmount?: number) => {
    const targetInvoices = specificInvoice ? [specificInvoice] : customerDueSummary.invoices;
    const amt =
      explicitAmount !== undefined
        ? explicitAmount
        : specificInvoice
        ? Number((specificInvoice.dueAmount || 0).toFixed(2))
        : remainingSuggestedDue;
    if (amt <= 0) return;

    await onAddCustomToCart({
      brandName: 'Due',
      genericName: '',
      companyName: '',
      strength: '',
      dosageForm: 'Due',
      unitPrice: amt,
      purchasePrice: 0,
      qty: 1,
      saveToCatalog: false,
      reconcilePreviousInvoices: true,
      reconcileInvoiceIds: targetInvoices.map((inv) => inv.id),
    });
  };

  const handleDueModalSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsedAmt = parseFloat(dueAmountInput);
    if (!Number.isFinite(parsedAmt) || parsedAmt <= 0) return;

    const effectiveInvoiceIds =
      dueSelectedInvoiceIds.length > 0
        ? dueSelectedInvoiceIds
        : customerDueSummary.invoices.map((t) => t.id);

    if (editingDueMedId) {
      onUpdateCartItemDetails(editingDueMedId, {
        brandName: 'Due',
        genericName: '',
        strength: '',
        dosageForm: 'Due',
        unitPrice: parsedAmt,
        purchasePrice: 0,
        qty: 1,
        updateStock: false,
        reconcilePreviousInvoices: dueReconcileEnabled,
        reconcileInvoiceIds: effectiveInvoiceIds,
      });
    } else {
      await onAddCustomToCart({
        brandName: 'Due',
        genericName: '',
        companyName: '',
        strength: '',
        dosageForm: 'Due',
        unitPrice: parsedAmt,
        purchasePrice: 0,
        qty: 1,
        saveToCatalog: false,
        reconcilePreviousInvoices: dueReconcileEnabled,
        reconcileInvoiceIds: effectiveInvoiceIds,
      });
    }
    setShowDueModal(false);
    setDueAmountInput('');
    setEditingDueMedId(null);
    setDueSelectedInvoiceIds([]);
  };

  return (
    <div className="bg-[#0B1F1A] text-emerald-50">
      {/* Top Workflow Navigator Bar */}
      <div className="p-3 sm:p-4 bg-[#112620] border-b border-emerald-800/50">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 mb-3">
          <div className="flex flex-wrap items-center justify-between sm:justify-start gap-2">
            <span className="font-extrabold text-xs text-[#45EBBE] bg-[#153D32] px-2.5 py-1 rounded-md border border-emerald-700/60 inline-flex items-center gap-1.5 whitespace-nowrap">
              <ShoppingCart className="w-3.5 h-3.5 text-[#3BE5B9] shrink-0" />
              <span>বিক্রয় ইনভয়েস ও মেমো</span>
            </span>
            {onChangePricingTier && (
              <div className="inline-flex items-center gap-0.5 bg-[#0A1915] p-0.5 rounded-lg border border-emerald-800/60 text-[11px]">
                <button
                  type="button"
                  onClick={() => onChangePricingTier('retail')}
                  className={`px-2 py-1 rounded font-bold cursor-pointer transition-colors ${
                    pricingTier === 'retail'
                      ? 'bg-[#24CFA4] text-[#042A21]'
                      : 'text-emerald-200/80 hover:text-white'
                  }`}
                >
                  খুচরা (Retail)
                </button>
                <button
                  type="button"
                  onClick={() => onChangePricingTier('wholesale')}
                  className={`px-2 py-1 rounded font-bold cursor-pointer transition-colors ${
                    pricingTier === 'wholesale'
                      ? 'bg-amber-400 text-[#042A21]'
                      : 'text-emerald-200/80 hover:text-white'
                  }`}
                >
                  পাইকারি (Wholesale)
                </button>
              </div>
            )}
            {onHoldCurrentCart && (
              <button
                type="button"
                disabled={posCart.length === 0}
                onClick={() => onHoldCurrentCart()}
                className="px-2.5 py-1 rounded-md bg-[#0E241E] hover:bg-[#153D32] border border-amber-600/60 text-amber-200 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-40 whitespace-nowrap"
                title="বর্তমান বিল হোল্ড করে নতুন কাস্টমারকে সার্ভ করুন (F4)"
              >
                <PauseCircle className="w-3.5 h-3.5 text-amber-300" />
                <span>বিল হোল্ড (F4)</span>
              </button>
            )}
            <span className="text-[10px] text-emerald-300/60 hidden xl:inline font-mono">
              F2 সার্চ · F4 হোল্ড · Ctrl+Enter সেভ · Ctrl+P প্রিন্ট
            </span>
          </div>

          <div className="grid grid-cols-2 sm:inline-flex items-center gap-1 bg-[#0A1915] p-1 rounded-lg border border-emerald-800/50 text-xs">
            <button
              type="button"
              onClick={() => setSaleWorkflowMode('step_by_step')}
              className={`px-2.5 sm:px-3 py-1.5 rounded-md font-bold transition-all cursor-pointer whitespace-nowrap text-center ${
                saleWorkflowMode === 'step_by_step'
                  ? 'bg-[#24CFA4] text-[#042A21]'
                  : 'text-emerald-200/80 hover:text-white'
              }`}
            >
              ধাপভিত্তিক (১–৪)
            </button>
            <button
              type="button"
              onClick={() => setSaleWorkflowMode('all_in_one')}
              className={`px-2.5 sm:px-3 py-1.5 rounded-md font-bold transition-all cursor-pointer whitespace-nowrap text-center ${
                saleWorkflowMode === 'all_in_one'
                  ? 'bg-[#24CFA4] text-[#042A21]'
                  : 'text-emerald-200/80 hover:text-white'
              }`}
            >
              একত্রে সব (All-in-One)
            </button>
          </div>
        </div>

        {/* Held Carts Switcher Strip */}
        {heldCarts.length > 0 && onResumeHeldCart && (
          <div className="mb-3 p-2 bg-amber-950/35 border border-amber-700/50 rounded-lg flex items-center gap-2 overflow-x-auto no-scrollbar">
            <span className="text-[11px] font-bold text-amber-200 whitespace-nowrap shrink-0">
              হোল্ড বিল ({heldCarts.length}):
            </span>
            {heldCarts.map((hc) => (
              <div
                key={hc.id}
                className="inline-flex items-center gap-1 bg-[#0A1915] border border-amber-700/60 rounded-md px-2 py-1 text-[11px] shrink-0"
              >
                <button
                  type="button"
                  onClick={() => onResumeHeldCart(hc.id)}
                  className="inline-flex items-center gap-1 text-amber-100 hover:text-[#45EBBE] font-bold cursor-pointer"
                  title="হোল্ড বিল চালু করুন"
                >
                  <PlayCircle className="w-3 h-3 text-[#24CFA4]" />
                  <span>{hc.label}</span>
                  <span className="font-mono text-[10px] text-emerald-300/80">
                    ({hc.items.length}টি)
                  </span>
                </button>
                {onDeleteHeldCart && (
                  <button
                    type="button"
                    onClick={() => onDeleteHeldCart(hc.id)}
                    className="ml-1 text-rose-400 hover:text-rose-200 cursor-pointer"
                    title="মুছে ফেলুন"
                  >
                    <X className="w-3 h-3" />
                  </button>
                )}
              </div>
            ))}
          </div>
        )}

        {/* 4 Interactive Steps Navigator */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
          {/* Step 1 Tab Button */}
          <button
            type="button"
            onClick={() => setSaleStep(1)}
            className={`p-2 sm:p-2.5 rounded-lg border text-left transition-all cursor-pointer flex items-center justify-between gap-1.5 ${
              saleStep === 1
                ? 'bg-[#24CFA4] text-[#042A21] border-[#24CFA4]'
                : walkInName.trim() || patientAge
                ? 'bg-[#153D32] border-emerald-700/60 text-white hover:bg-[#1B4E40]'
                : 'bg-[#0E241E] border-emerald-800/50 text-emerald-200/85 hover:bg-[#153D32]'
            }`}
          >
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-xs font-bold">
                <span
                  className={`w-5 h-5 rounded-full flex items-center justify-center text-[11px] font-mono tabular-nums shrink-0 ${
                    saleStep === 1 ? 'bg-[#042A21] text-[#45EBBE]' : 'bg-[#0A1915] text-[#45EBBE]'
                  }`}
                >
                  ১
                </span>
                <span className="truncate">রোগী ও চেম্বার</span>
              </div>
              <div
                className={`text-[10px] mt-0.5 truncate ${
                  saleStep === 1 ? 'text-[#042A21]/80 font-semibold' : 'text-emerald-300/70'
                }`}
              >
                {walkInName.trim() ? walkInName : 'নাম, বয়স, লিঙ্গ ও সিল'}
              </div>
            </div>
            {(walkInName.trim() || patientAge) && saleStep !== 1 && (
              <span className="text-[#3BE5B9] font-bold text-xs shrink-0">✓</span>
            )}
          </button>

          {/* Step 2 Tab Button */}
          <button
            type="button"
            onClick={() => setSaleStep(2)}
            className={`p-2 sm:p-2.5 rounded-lg border text-left transition-all cursor-pointer flex items-center justify-between gap-1.5 ${
              saleStep === 2
                ? 'bg-[#24CFA4] text-[#042A21] border-[#24CFA4]'
                : hasAnyClinicalData
                ? 'bg-[#153D32] border-emerald-700/60 text-white hover:bg-[#1B4E40]'
                : 'bg-[#0E241E] border-emerald-800/50 text-emerald-200/85 hover:bg-[#153D32]'
            }`}
          >
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-xs font-bold">
                <span
                  className={`w-5 h-5 rounded-full flex items-center justify-center text-[11px] font-mono tabular-nums shrink-0 ${
                    saleStep === 2 ? 'bg-[#042A21] text-[#45EBBE]' : 'bg-[#0A1915] text-[#45EBBE]'
                  }`}
                >
                  ২
                </span>
                <span className="truncate">ক্লিনিক্যাল ও ভাইটালস</span>
              </div>
              <div
                className={`text-[10px] mt-0.5 truncate ${
                  saleStep === 2 ? 'text-[#042A21]/80 font-semibold' : 'text-emerald-300/70'
                }`}
              >
                {hasAnyClinicalData ? 'পর্যবেক্ষণ যুক্ত আছে' : 'BP, RBS, জ্বর ও লক্ষণ'}
              </div>
            </div>
            {hasAnyClinicalData && saleStep !== 2 && (
              <span className="text-[#3BE5B9] font-bold text-xs shrink-0">✓</span>
            )}
          </button>

          {/* Step 3 Tab Button */}
          <button
            type="button"
            onClick={() => setSaleStep(3)}
            className={`p-2 sm:p-2.5 rounded-lg border text-left transition-all cursor-pointer flex items-center justify-between gap-1.5 ${
              saleStep === 3
                ? 'bg-[#24CFA4] text-[#042A21] border-[#24CFA4]'
                : posCart.length > 0
                ? 'bg-[#153D32] border-emerald-700/60 text-white hover:bg-[#1B4E40]'
                : 'bg-[#0E241E] border-emerald-800/50 text-emerald-200/85 hover:bg-[#153D32]'
            }`}
          >
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-xs font-bold">
                <span
                  className={`w-5 h-5 rounded-full flex items-center justify-center text-[11px] font-mono tabular-nums shrink-0 ${
                    saleStep === 3 ? 'bg-[#042A21] text-[#45EBBE]' : 'bg-[#0A1915] text-[#45EBBE]'
                  }`}
                >
                  ৩
                </span>
                <span className="truncate">ওষুধ ও ডোজ</span>
              </div>
              <div
                className={`text-[10px] mt-0.5 truncate tabular-nums ${
                  saleStep === 3 ? 'text-[#042A21]/80 font-semibold' : 'text-emerald-300/70'
                }`}
              >
                {posCart.length > 0 ? `${posCart.length}টি ওষুধ যুক্ত` : 'সার্চ, কাস্টম ও ডোজ'}
              </div>
            </div>
            {posCart.length > 0 && saleStep !== 3 && (
              <span className="px-1.5 py-0.5 text-[10px] bg-[#24CFA4] text-[#042A21] font-bold rounded font-mono tabular-nums shrink-0">
                {posCart.length}
              </span>
            )}
          </button>

          {/* Step 4 Tab Button */}
          <button
            type="button"
            onClick={() => setSaleStep(4)}
            className={`p-2 sm:p-2.5 rounded-lg border text-left transition-all cursor-pointer flex items-center justify-between gap-1.5 ${
              saleStep === 4
                ? 'bg-[#24CFA4] text-[#042A21] border-[#24CFA4]'
                : posCart.length > 0
                ? 'bg-[#153D32] border-emerald-700/60 text-white hover:bg-[#1B4E40]'
                : 'bg-[#0E241E] border-emerald-800/50 text-emerald-200/85 hover:bg-[#153D32]'
            }`}
          >
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-xs font-bold">
                <span
                  className={`w-5 h-5 rounded-full flex items-center justify-center text-[11px] font-mono tabular-nums shrink-0 ${
                    saleStep === 4 ? 'bg-[#042A21] text-[#45EBBE]' : 'bg-[#0A1915] text-[#45EBBE]'
                  }`}
                >
                  ৪
                </span>
                <span className="truncate">মেমো ও ফাইনাল বিল</span>
              </div>
              <div
                className={`text-[10px] mt-0.5 truncate font-mono tabular-nums ${
                  saleStep === 4 ? 'text-[#042A21]/80 font-semibold' : 'text-emerald-300/70'
                }`}
              >
                মোট: ৳{grandTotal.toFixed(0)} {dueAmount > 0 ? `(বাকি ৳${dueAmount.toFixed(0)})` : ''}
              </div>
            </div>
            {posCart.length > 0 && saleStep !== 4 && (
              <span className="font-mono tabular-nums text-xs font-bold text-[#45EBBE] shrink-0">
                ৳{grandTotal.toFixed(0)}
              </span>
            )}
          </button>
        </div>
      </div>

      {/* Main Content Area based on saleWorkflowMode */}
      {saleWorkflowMode === 'step_by_step' ? (
        <div className="p-3 sm:p-5 max-w-5xl mx-auto space-y-4">
          {/* =========================================================================
              STEP 1: PATIENT INFO & CHAMBER SELECTION
              ========================================================================= */}
          {saleStep === 1 && (
            <div className="bg-[#112620] p-3.5 sm:p-5 rounded-xl border border-emerald-800/50 space-y-4 animate-in fade-in duration-200">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-emerald-800/50">
                <div className="min-w-0">
                  <h3 className="text-sm font-bold text-white flex items-center gap-2">
                    <span className="w-6 h-6 rounded-full bg-[#24CFA4] text-[#042A21] flex items-center justify-center text-xs font-mono font-bold tabular-nums shrink-0">
                      ১
                    </span>
                    <span>রোগীর তথ্য ও চেম্বার নির্বাচন</span>
                  </h3>
                  <p className="text-[11px] text-emerald-200/70 mt-0.5">
                    ক্রেতা, তারিখ, রোগীর তথ্য এবং প্রেসক্রিপশন মেমোর চেম্বার/সিল সিলেক্ট করুন
                  </p>
                </div>
                <span className="text-xs font-mono tabular-nums font-bold text-[#45EBBE] bg-[#0E241E] px-2.5 py-1 rounded-lg border border-emerald-700/60 whitespace-nowrap shrink-0 self-start sm:self-auto">
                  মেমো নং: {saleInvoiceNo}
                </span>
              </div>

              {/* Customer & Invoice Meta (4 dedicated non-clipping fields) */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 bg-[#0E241E] p-3 rounded-xl border border-emerald-800/50">
                <div>
                  <label className="block text-xs font-semibold text-emerald-200/85 mb-1">
                    কাস্টমার / লেজার খাতা
                  </label>
                  <select
                    value={selectedCustomerId}
                    onChange={(e) => setSelectedCustomerId(e.target.value)}
                    className="w-full px-2.5 py-2 text-xs bg-[#0A1915] text-white border border-emerald-800/60 rounded-lg focus:border-[#24CFA4] focus:outline-none"
                  >
                    <option value="walk-in">সাধারণ ক্রেতা (নগদ / Walk-in)</option>
                    {customers.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} ({c.phone}) — বাকি: ৳{c.totalDue}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-emerald-200/85 mb-1">
                    বিক্রয় মেমো নং *
                  </label>
                  <input
                    type="text"
                    required
                    value={saleInvoiceNo}
                    onChange={(e) => setSaleInvoiceNo(e.target.value)}
                    className="w-full px-2.5 py-2 text-xs font-mono tabular-nums font-bold bg-[#0A1915] text-white border border-emerald-800/60 rounded-lg focus:border-[#24CFA4] focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-emerald-200/85 mb-1">
                    তারিখ
                  </label>
                  <input
                    type="date"
                    required
                    value={saleDateStr}
                    onChange={(e) => setSaleDateStr(e.target.value)}
                    aria-label="বিক্রয় তারিখ"
                    className="w-full min-w-0 px-2.5 py-2 text-xs font-mono tabular-nums bg-[#0A1915] text-white border border-emerald-800/60 rounded-lg focus:border-[#24CFA4] focus:outline-none [color-scheme:dark]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-emerald-200/85 mb-1">
                    পেমেন্ট মাধ্যম
                  </label>
                  <select
                    value={paymentMethod}
                    onChange={(e) =>
                      setPaymentMethod(e.target.value as Transaction['paymentMethod'])
                    }
                    aria-label="পেমেন্ট মাধ্যম"
                    className="w-full px-2.5 py-2 text-xs bg-[#0A1915] text-white border border-emerald-800/60 rounded-lg font-semibold focus:border-[#24CFA4] focus:outline-none"
                  >
                    <option value="cash">নগদ (Cash)</option>
                    <option value="bkash">বিকাশ</option>
                    <option value="nagad">নগদ MFS</option>
                    <option value="card">কার্ড</option>
                    <option value="due">বাকি (Due)</option>
                  </select>
                </div>
              </div>

              {/* Customer Previous Due Auto-Suggestion & Reconciliation Banner */}
              {customerDueSummary.suggestedDue > 0 && (
                <div className="p-3 bg-rose-950/50 border border-rose-700/60 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs">
                  <div className="space-y-1.5 min-w-0">
                    <div className="font-bold text-rose-200 flex flex-wrap items-center gap-1.5">
                      <span>
                        {selectedCustomerObj?.name || walkInName || 'ক্রেতা'}-এর পূর্বের বকেয়া:{' '}
                        <span className="font-mono tabular-nums text-rose-300">
                          ৳{formatCleanMoney(customerDueSummary.suggestedDue)}
                        </span>
                      </span>
                      {dueAlreadyInCart > 0 && (
                        <span className="px-2 py-0.5 text-[10.5px] bg-[#153D32] text-[#45EBBE] border border-emerald-700/60 rounded font-mono tabular-nums whitespace-nowrap">
                          কার্টে যুক্ত: ৳{formatCleanMoney(dueAlreadyInCart)}
                        </span>
                      )}
                    </div>
                    {customerDueSummary.invoices.length > 0 && (
                      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5 text-[11px] text-rose-200">
                        {customerDueSummary.invoices.map((inv) => (
                          <button
                            key={inv.id}
                            type="button"
                            onClick={() => handleQuickAddPreviousDue(inv)}
                            className="px-2.5 py-1 bg-[#0A1915] hover:bg-rose-900/50 border border-rose-700/60 rounded-lg font-mono tabular-nums text-[10.5px] text-rose-200 cursor-pointer whitespace-nowrap shrink-0"
                            title="এই একটি ইনভয়েসের বকেয়া কার্টে যোগ ও সমন্বয় করুন"
                          >
                            {inv.invoiceNo} ({inv.dateStr}) · ৳{formatCleanMoney(inv.dueAmount)} +
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  {remainingSuggestedDue > 0 && (
                    <button
                      type="button"
                      onClick={() => handleQuickAddPreviousDue()}
                      className="px-3.5 py-2 text-xs font-bold text-white bg-rose-600 hover:bg-rose-500 rounded-lg cursor-pointer whitespace-nowrap shrink-0 tabular-nums"
                    >
                      + পূর্বের Due (৳{formatCleanMoney(remainingSuggestedDue)}) যোগ ও সমন্বয়
                    </button>
                  )}
                </div>
              )}

              {customerDueSummary.suggestedDue === 0 && customersWithDue.length > 0 && (
                <div className="p-2.5 bg-[#0E241E] border border-amber-700/50 rounded-xl space-y-1.5 text-xs">
                  <div className="font-bold text-amber-300 text-[11px]">
                    পূর্বের বকেয়া থাকা ক্রেতা (এক ট্যাপে সিলেক্ট করুন):
                  </div>
                  <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                    {customersWithDue.slice(0, 8).map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => setSelectedCustomerId(c.id)}
                        className="px-2.5 py-1 bg-[#0A1915] hover:bg-[#153D32] border border-amber-700/50 rounded-lg text-[11px] font-semibold text-emerald-50 cursor-pointer inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                      >
                        <span>{c.name}</span>
                        <span className="font-mono tabular-nums font-bold text-rose-400">
                          ৳{formatCleanMoney(c.totalDue)}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Patient Name, Age, Sex (Compact mobile 2-col for Age & Sex) */}
              <div className="p-3.5 bg-[#0E241E] border border-emerald-800/50 rounded-xl space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-1">
                  <span className="text-xs font-bold text-[#45EBBE] flex items-center gap-1.5">
                    <FileText className="w-4 h-4 text-[#3BE5B9] shrink-0" />
                    <span>রোগীর ব্যক্তিগত তথ্য</span>
                  </span>
                  <span className="text-[10.5px] text-emerald-300/70">
                    মেমোর সিল বক্সে প্রদর্শিত হবে
                  </span>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                  {selectedCustomerId === 'walk-in' ? (
                    <div className="col-span-2 sm:col-span-1">
                      <label className="block text-[11px] font-semibold text-emerald-200/85 mb-1">
                        Name (রোগীর নাম)
                      </label>
                      <input
                        type="text"
                        value={walkInName}
                        onChange={(e) => setWalkInName(e.target.value)}
                        placeholder="যেমন: মো: রহিম / রোগীর নাম"
                        className="w-full px-3 py-2 text-xs bg-[#0A1915] text-white border border-emerald-800/60 rounded-lg focus:border-[#24CFA4] focus:outline-none"
                      />
                    </div>
                  ) : (
                    <div className="col-span-2 sm:col-span-1">
                      <label className="block text-[11px] font-semibold text-emerald-200/85 mb-1">
                        Name (রোগীর নাম)
                      </label>
                      <div className="px-3 py-2 text-xs bg-[#0A1915] border border-emerald-800/60 rounded-lg font-bold text-white truncate">
                        {customers.find((c) => c.id === selectedCustomerId)?.name || 'নাম'}
                      </div>
                    </div>
                  )}

                  <div>
                    <label className="block text-[11px] font-semibold text-emerald-200/85 mb-1">
                      Age (বয়স)
                    </label>
                    <input
                      type="text"
                      value={patientAge}
                      onChange={(e) => setPatientAge(e.target.value)}
                      placeholder="যেমন: 28Y"
                      className="w-full px-3 py-2 text-xs bg-[#0A1915] text-white border border-emerald-800/60 rounded-lg focus:border-[#24CFA4] focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-emerald-200/85 mb-1">
                      Sex (লিঙ্গ)
                    </label>
                    <select
                      value={patientSex}
                      onChange={(e) => setPatientSex(e.target.value)}
                      className="w-full px-2.5 py-2 text-xs bg-[#0A1915] text-white border border-emerald-800/60 rounded-lg focus:border-[#24CFA4] focus:outline-none font-medium"
                    >
                      <option value="Male">পুরুষ (Male)</option>
                      <option value="Female">মহিলা (Female)</option>
                      <option value="Other">অন্যান্য (Other)</option>
                    </select>
                  </div>
                </div>

                {setPatientWeightKg && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 items-center pt-1">
                    <div className="flex items-center gap-2">
                      <label className="text-[11px] font-semibold text-emerald-200/85 flex items-center gap-1 whitespace-nowrap">
                        <Scale className="w-3.5 h-3.5 text-[#3BE5B9]" />
                        <span>ওজন (Kg):</span>
                      </label>
                      <input
                        type="number"
                        min="1"
                        max="200"
                        step="0.5"
                        value={patientWeightKg ?? ''}
                        onChange={(e) => {
                          const v = parseFloat(e.target.value);
                          setPatientWeightKg(Number.isFinite(v) && v > 0 ? v : undefined);
                        }}
                        placeholder="যেমন: 18 (শিশুর ডোজ হিসাব)"
                        className="w-full px-2.5 py-1.5 text-xs font-mono bg-[#0A1915] text-white border border-emerald-800/60 rounded-lg focus:border-[#24CFA4] focus:outline-none"
                      />
                    </div>
                    {selectedCustomerObj?.allergies && selectedCustomerObj.allergies.length > 0 && (
                      <div className="text-[11px] font-bold text-rose-200 bg-rose-950/60 border border-rose-700/60 rounded-lg px-2.5 py-1.5">
                        সতর্কতা — রোগীর এলার্জি: {selectedCustomerObj.allergies.join(', ')}
                      </div>
                    )}
                  </div>
                )}

                {setIsPregnantOrLactating && (
                  <label className="inline-flex items-center gap-2 pt-1 text-xs text-amber-200 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={isPregnantOrLactating}
                      onChange={(e) => setIsPregnantOrLactating(e.target.checked)}
                      className="rounded accent-amber-400"
                    />
                    <span>গর্ভবতী বা স্তন্যদানকারী মা (Pregnancy / Lactation Safety Check চালু রাখুন)</span>
                  </label>
                )}

                {selectedCustomerObj && (
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-emerald-800/40 text-xs">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#153D32] text-[#45EBBE] border border-emerald-700/60 font-mono tabular-nums font-bold">
                        <Coins className="w-3.5 h-3.5" />
                        পয়েন্ট: {selectedCustomerObj.loyaltyPoints || 0}
                      </span>
                      {selectedCustomerObj.creditLimit && selectedCustomerObj.creditLimit > 0 ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#0A1915] text-amber-200 border border-amber-700/50 font-mono tabular-nums">
                          বাকির সীমা: ৳{formatCleanMoney(selectedCustomerObj.creditLimit)}
                        </span>
                      ) : null}
                    </div>

                    {onRepeatCustomerOrder && customerPastSales.length > 0 && (
                      <button
                        type="button"
                        onClick={() => onRepeatCustomerOrder(customerPastSales[0])}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#24CFA4] hover:bg-[#1EC097] text-[#042A21] font-extrabold text-xs cursor-pointer transition-colors"
                        title={`সর্বশেষ বিল ${customerPastSales[0].invoiceNo} (${customerPastSales[0].dateStr}) আবার কার্টে নিন`}
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                        <span>আগের মতো আবার দিন ({customerPastSales[0].invoiceNo})</span>
                      </button>
                    )}
                  </div>
                )}
              </div>

              {/* Seal / Chamber Selection */}
              <div className="space-y-2">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
                  <label className="text-xs font-bold text-white">
                    চেম্বার ও সিল নির্বাচন (মেমো ঠিকানা)
                  </label>
                  <span className="text-[11px] text-[#45EBBE] font-semibold">
                    ডেন্টিস্ট: ইকবাল মাহমুদ (DMTD, LMAF, RMP, Pharmacist)
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <label
                    className={`flex items-start gap-2.5 p-3 rounded-xl border cursor-pointer transition-all ${
                      selectedSeal === 'iqbal_pharmacy'
                        ? 'bg-[#153D32] border-[#24CFA4] text-white'
                        : 'bg-[#0E241E] border-emerald-800/50 text-emerald-100 hover:bg-[#153D32]/60'
                    }`}
                  >
                    <input
                      type="radio"
                      name="invoiceSeal"
                      value="iqbal_pharmacy"
                      checked={selectedSeal === 'iqbal_pharmacy'}
                      onChange={() => setSelectedSeal('iqbal_pharmacy')}
                      className="accent-[#24CFA4] mt-0.5 shrink-0"
                    />
                    <div className="min-w-0">
                      <div className="font-bold text-xs text-white">১. ইকবাল ফার্মেসী</div>
                      <div className="text-[11px] text-emerald-200/80 font-medium mt-0.5">
                        নতুনহাট, চন্দ্রগঞ্জ, লক্ষ্মীপুর।
                      </div>
                      <div className="text-[10px] text-[#45EBBE] mt-0.5">
                        (ফার্মেসী প্রেসক্রিপশন ও ডেলিভারি মেমো)
                      </div>
                    </div>
                  </label>

                  <label
                    className={`flex items-start gap-2.5 p-3 rounded-xl border cursor-pointer transition-all ${
                      selectedSeal === 'dental_care_1'
                        ? 'bg-[#153D32] border-[#24CFA4] text-white'
                        : 'bg-[#0E241E] border-emerald-800/50 text-emerald-100 hover:bg-[#153D32]/60'
                    }`}
                  >
                    <input
                      type="radio"
                      name="invoiceSeal"
                      value="dental_care_1"
                      checked={selectedSeal === 'dental_care_1'}
                      onChange={() => setSelectedSeal('dental_care_1')}
                      className="accent-[#24CFA4] mt-0.5 shrink-0"
                    />
                    <div className="min-w-0">
                      <div className="font-bold text-xs text-white">২. ইকবাল ডেন্টাল কেয়ার-১</div>
                      <div className="text-[11px] text-emerald-200/80 font-medium mt-0.5">
                        নতুনহাট, চন্দ্রগঞ্জ, লক্ষ্মীপুর।
                      </div>
                      <div className="text-[10px] text-[#45EBBE] mt-0.5">
                        (চন্দ্রগঞ্জ শাখা চেম্বার)
                      </div>
                    </div>
                  </label>

                  <label
                    className={`flex items-start gap-2.5 p-3 rounded-xl border cursor-pointer transition-all ${
                      selectedSeal === 'dental_care_2'
                        ? 'bg-[#153D32] border-[#24CFA4] text-white'
                        : 'bg-[#0E241E] border-emerald-800/50 text-emerald-100 hover:bg-[#153D32]/60'
                    }`}
                  >
                    <input
                      type="radio"
                      name="invoiceSeal"
                      value="dental_care_2"
                      checked={selectedSeal === 'dental_care_2'}
                      onChange={() => setSelectedSeal('dental_care_2')}
                      className="accent-[#24CFA4] mt-0.5 shrink-0"
                    />
                    <div className="min-w-0">
                      <div className="font-bold text-xs text-white">
                        ৩. ইকবাল ডেন্টাল কেয়ার-২ (ওদারহাট)
                      </div>
                      <div className="text-[11px] text-emerald-200/80 font-medium mt-0.5">
                        উদয় সাধুরহাট, পশ্চিম বাজার, পানা মিয়া স্কুল গেইট (ইউনিয়ন পরিষদ রোড), সদর, নোয়াখালী।
                      </div>
                      <div className="text-[10px] text-[#45EBBE] mt-0.5">
                        (নোয়াখালী সদর শাখা চেম্বার)
                      </div>
                    </div>
                  </label>
                </div>
              </div>

              {/* Step 1 Footer Navigation */}
              <div className="flex flex-col-reverse sm:flex-row sm:items-center justify-between gap-2.5 pt-3 border-t border-emerald-800/50">
                <div className="text-[11px] text-emerald-200/70 font-medium hidden sm:block">
                  পরবর্তী ধাপে রোগীর ক্লিনিক্যাল ভাইটালস বা ডেন্টাল পর্যবেক্ষণ পূরণ করুন
                </div>

                <div className="grid grid-cols-2 sm:flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setSaleStep(3)}
                    className="px-3 py-2.5 text-xs font-semibold text-emerald-100 bg-[#0E241E] hover:bg-[#153D32] border border-emerald-800/60 rounded-lg transition-colors cursor-pointer whitespace-nowrap text-center"
                  >
                    সরাসরি ওষুধ (ধাপ ৩) ⏩
                  </button>
                  <button
                    type="button"
                    onClick={() => setSaleStep(2)}
                    className="px-4 py-2.5 text-xs font-extrabold text-[#042A21] bg-[#24CFA4] hover:bg-[#1EC097] rounded-lg transition-colors cursor-pointer flex items-center justify-center gap-1.5 whitespace-nowrap active:scale-95"
                  >
                    <span>পরবর্তী ধাপ ২ (ভাইটালস)</span>
                    <span>➜</span>
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* =========================================================================
              STEP 2: CLINICAL VITALS / DENTAL FINDINGS
              ========================================================================= */}
          {saleStep === 2 && (
            <div className="bg-[#112620] p-3.5 sm:p-5 rounded-xl border border-emerald-800/50 space-y-4 animate-in fade-in duration-200">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-emerald-800/50">
                <div className="min-w-0">
                  <h3 className="text-sm font-bold text-white flex items-center gap-2">
                    <span className="w-6 h-6 rounded-full bg-[#24CFA4] text-[#042A21] flex items-center justify-center text-xs font-mono font-bold tabular-nums shrink-0">
                      ২
                    </span>
                    <span>
                      {selectedSeal === 'iqbal_pharmacy'
                        ? 'ফার্মেসী ক্লিনিক্যাল ভাইটালস (Pharmacy Vitals)'
                        : 'ডেন্টাল ক্লিনিক্যাল পর্যবেক্ষণ (Dental Exam)'}
                    </span>
                  </h3>
                  <p className="text-[11px] text-emerald-200/70 mt-0.5">
                    {selectedSeal === 'iqbal_pharmacy'
                      ? 'BP, RBS, Temp, Weight, Pulse ও লক্ষণ সংক্ষেপে লিখুন'
                      : 'দাঁতের সমস্যা, ক্যারিস, স্কেলিং, আরসিটি বা এক্সট্রাকশন তথ্য লিখুন'}
                  </p>
                </div>
                <span className="text-xs text-emerald-100 bg-[#0E241E] px-2.5 py-1 rounded-lg border border-emerald-800/50 whitespace-nowrap shrink-0 self-start sm:self-auto">
                  রোগী: <strong className="text-white">{walkInName.trim() || 'সাধারণ ক্রেতা'}</strong> ({patientAge || 'বয়স'})
                </span>
              </div>

              {/* Pharmacy Clinical Vitals — 2-col compact mobile grid */}
              {selectedSeal === 'iqbal_pharmacy' ? (
                <div className="p-3 sm:p-4 bg-[#0E241E] border border-emerald-800/50 rounded-xl space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-[#45EBBE] flex items-center gap-1.5 min-w-0">
                      <Stethoscope className="w-4 h-4 text-[#3BE5B9] shrink-0" />
                      <span className="truncate">ক্লিনিক্যাল ভাইটালস তথ্য</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => {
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
                      }}
                      className="px-2.5 py-1 text-[11px] font-semibold text-rose-300 bg-[#0A1915] hover:bg-rose-950/70 border border-rose-800/60 rounded-lg cursor-pointer whitespace-nowrap shrink-0"
                    >
                      সব তথ্য খালি করুন
                    </button>
                  </div>

                  <div className="grid grid-cols-2 md:grid-cols-4 gap-2 sm:gap-2.5">
                    {[
                      { key: 'রক্তচাপ (BP)', icon: Activity, placeholder: '120/80 mmHg' },
                      { key: 'ডায়াবেটিস (RBS)', icon: Heart, placeholder: '6.5 mmol/L' },
                      { key: 'তাপমাত্রা (Temp)', icon: Thermometer, placeholder: '98.6 °F' },
                      { key: 'ওজন (Weight)', placeholder: '65 kg' },
                      { key: 'নাড়ির গতি (Pulse)', placeholder: '72 bpm' },
                      { key: 'প্রধান লক্ষণ (Symptoms)', placeholder: 'সর্দি, কাশি, গ্যাস্ট্রিক' },
                      { key: 'প্রাথমিক পরামর্শ (Advice)', placeholder: 'পর্যাপ্ত পানি ও বিশ্রাম' },
                      { key: 'পরীক্ষা-নিরীক্ষা (Inv.)', placeholder: 'CBC, RBS, Urine R/E' },
                    ].map((field) => {
                      const val = pharmacyFindings[field.key] || '';
                      const IconComp = field.icon;
                      return (
                        <div key={field.key} className="bg-[#112620] p-2 sm:p-2.5 rounded-lg border border-emerald-800/50">
                          <label className="text-[11px] font-bold text-emerald-100 mb-1 flex items-center gap-1 truncate">
                            {IconComp && <IconComp className="w-3 h-3 text-[#3BE5B9] shrink-0" />}
                            <span className="truncate">{field.key}</span>
                          </label>
                          <input
                            type="text"
                            value={val}
                            onChange={(e) =>
                              setPharmacyFindings((prev) => ({
                                ...prev,
                                [field.key]: e.target.value,
                              }))
                            }
                            placeholder={field.placeholder}
                            className="w-full px-2 py-1.5 text-xs bg-[#0A1915] text-white border border-emerald-800/60 rounded-md focus:border-[#24CFA4] focus:outline-none"
                          />
                        </div>
                      );
                    })}
                  </div>
                </div>
              ) : (
                /* Dental Clinical Findings — 2-col compact mobile grid */
                <div className="p-3 sm:p-4 bg-[#0E241E] border border-amber-700/50 rounded-xl space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-amber-300 flex items-center gap-1.5 min-w-0">
                      <span className="truncate">ডেন্টাল ক্লিনিক্যাল পর্যবেক্ষণ</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => {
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
                      }}
                      className="px-2.5 py-1 text-[11px] font-semibold text-rose-300 bg-[#0A1915] hover:bg-rose-950/70 border border-rose-800/60 rounded-lg cursor-pointer whitespace-nowrap shrink-0"
                    >
                      সব তথ্য খালি করুন
                    </button>
                  </div>

                  <div className="grid grid-cols-2 md:grid-cols-3 gap-2 sm:gap-2.5">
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
                      'Inv.',
                    ].map((itemKey) => {
                      const val = dentalFindings[itemKey] || '';
                      return (
                        <div key={itemKey} className="bg-[#112620] p-2 sm:p-2.5 rounded-lg border border-emerald-800/50">
                          <label className="block text-[11px] font-bold text-emerald-100 mb-1 truncate">
                            {itemKey}:
                          </label>
                          <input
                            type="text"
                            value={val}
                            onChange={(e) =>
                              setDentalFindings((prev) => ({
                                ...prev,
                                [itemKey]: e.target.value,
                              }))
                            }
                            placeholder={`${itemKey} / দাঁতের নং...`}
                            className="w-full px-2 py-1.5 text-xs bg-[#0A1915] text-white border border-emerald-800/60 rounded-md focus:border-[#24CFA4] focus:outline-none"
                          />
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Step 2 Footer Navigation */}
              <div className="grid grid-cols-2 sm:flex sm:items-center sm:justify-between gap-2.5 pt-3 border-t border-emerald-800/50">
                <button
                  type="button"
                  onClick={() => setSaleStep(1)}
                  className="px-3 sm:px-4 py-2.5 text-xs font-semibold text-emerald-100 bg-[#0E241E] hover:bg-[#153D32] border border-emerald-800/60 rounded-lg transition-colors cursor-pointer flex items-center justify-center gap-1.5 whitespace-nowrap"
                >
                  <span>⬅ ধাপ ১ (রোগীর তথ্য)</span>
                </button>

                <button
                  type="button"
                  onClick={() => setSaleStep(3)}
                  className="px-3 sm:px-5 py-2.5 text-xs font-extrabold text-[#042A21] bg-[#24CFA4] hover:bg-[#1EC097] rounded-lg transition-colors cursor-pointer flex items-center justify-center gap-1.5 whitespace-nowrap active:scale-95"
                >
                  <span>পরবর্তী ধাপ ৩ (ওষুধ)</span>
                  <span>➜</span>
                </button>
              </div>
            </div>
          )}

          {/* =========================================================================
              STEP 3: MEDICINE SEARCH & DOSAGE PRESETS
              ========================================================================= */}
          {saleStep === 3 && (
            <div className="space-y-4 animate-in fade-in duration-200">
              <div className="bg-[#112620] p-3.5 sm:p-5 rounded-xl border border-emerald-800/50 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pb-3 border-b border-emerald-800/50">
                  <div className="min-w-0">
                    <h3 className="text-sm font-bold text-white flex items-center gap-2">
                      <span className="w-6 h-6 rounded-full bg-[#24CFA4] text-[#042A21] flex items-center justify-center text-xs font-mono font-bold tabular-nums shrink-0">
                        ৩
                      </span>
                      <span>ওষুধ সার্চ, কাস্টম আইটেম ও ডোজ নির্বাচন</span>
                    </h3>
                    <p className="text-[11px] text-emerald-200/70 mt-0.5">
                      ওষুধ যোগ করে এক ট্যাপে ডোজ ও মেয়াদ বসান (যেমন: 1+0+1, 7 Days)
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => openDueModal()}
                      className="px-3 py-1.5 bg-rose-950/60 hover:bg-rose-900/70 text-rose-200 border border-rose-700/60 font-bold text-xs rounded-lg cursor-pointer whitespace-nowrap shrink-0"
                      title="পূর্বের বকেয়া (Due) টাকা যোগ করুন"
                    >
                      + বকেয়া (Due)
                    </button>
                    <span className="px-3 py-1.5 bg-[#153D32] text-[#45EBBE] border border-emerald-700/60 font-bold text-xs rounded-lg font-mono tabular-nums whitespace-nowrap shrink-0">
                      {posCart.length}টি নির্বাচিত
                    </span>
                  </div>
                </div>

                {/* Custom Drug Quick Form */}
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    const name = saleCustomName.trim();
                    if (!name) {
                      saleCustomNameInputRef.current?.focus();
                      return;
                    }
                    if (isDueEntryItem({ brandName: name, dosageForm: saleCustomForm })) {
                      const dueAmt = parseFloat(saleCustomUnitPrice) || 0;
                      if (dueAmt <= 0) {
                        openDueModal();
                        return;
                      }
                      await onAddCustomToCart({
                        brandName: 'Due',
                        genericName: '',
                        companyName: '',
                        strength: '',
                        dosageForm: 'Due',
                        unitPrice: dueAmt,
                        purchasePrice: 0,
                        qty: 1,
                        saveToCatalog: false,
                        reconcilePreviousInvoices: true,
                        reconcileInvoiceIds: customerDueSummary.invoices.map((inv) => inv.id),
                      });
                      setSaleCustomName('');
                      setSaleCustomStrength('');
                      setSaleCustomUnitPrice('');
                      setSaleCustomPurPrice('');
                      setSaleCustomQty('1');
                      return;
                    }
                    const unitPrice = Math.max(0.1, parseFloat(saleCustomUnitPrice) || 10);
                    const purchasePrice =
                      saleCustomPurPrice.trim() !== ''
                        ? Math.max(0.01, parseFloat(saleCustomPurPrice) || Number((unitPrice * 0.88).toFixed(2)))
                        : Number((unitPrice * 0.88).toFixed(2));
                    const qty = Math.max(1, parseInt(saleCustomQty, 10) || 1);

                    await onAddCustomToCart({
                      brandName: name,
                      strength: saleCustomStrength.trim(),
                      dosageForm: saleCustomForm,
                      unitPrice,
                      purchasePrice,
                      qty,
                      saveToCatalog: saleCustomSaveCatalog,
                    });

                    setSaleCustomName('');
                    setSaleCustomStrength('');
                    setSaleCustomUnitPrice('');
                    setSaleCustomPurPrice('');
                    setSaleCustomQty('1');
                    setTimeout(() => {
                      saleCustomNameInputRef.current?.focus();
                    }, 60);
                  }}
                  className="p-3 bg-[#0E241E] border border-emerald-800/50 rounded-xl space-y-2.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="text-xs font-bold text-[#45EBBE] flex items-center gap-1.5">
                      <Plus className="w-3.5 h-3.5 text-[#3BE5B9] shrink-0" />
                      <span>কাস্টম ওষুধ / পণ্য যোগ করুন</span>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-12 gap-2">
                    <div className="col-span-2 sm:col-span-4">
                      <label className="block text-[11px] font-semibold text-emerald-200/80 mb-0.5">
                        প্রডাক্ট / ওষুধের নাম *
                      </label>
                      <input
                        ref={saleCustomNameInputRef}
                        type="text"
                        required
                        placeholder="যেমন: Napa Extra, Seclo"
                        value={saleCustomName}
                        onChange={(e) => {
                          const nextName = e.target.value;
                          setSaleCustomName(nextName);
                          if (isDueEntryItem({ brandName: nextName })) {
                            setSaleCustomStrength('');
                            setSaleCustomUnitPrice('');
                            setSaleCustomPurPrice('');
                            setSaleCustomQty('1');
                          }
                        }}
                        className="w-full px-2.5 py-1.5 text-xs bg-[#0A1915] text-white border border-emerald-800/60 rounded-md focus:border-[#24CFA4] focus:outline-none"
                      />
                    </div>

                    {!isDueEntryItem({ brandName: saleCustomName, dosageForm: saleCustomForm }) && (
                      <>
                        <div className="col-span-1 sm:col-span-2">
                          <label className="block text-[11px] font-semibold text-emerald-200/80 mb-0.5">
                            শক্তি/সাইজ
                          </label>
                          <input
                            type="text"
                            placeholder="500mg"
                            value={saleCustomStrength}
                            onChange={(e) => setSaleCustomStrength(e.target.value)}
                            className="w-full px-2.5 py-1.5 text-xs bg-[#0A1915] text-white border border-emerald-800/60 rounded-md focus:border-[#24CFA4] focus:outline-none"
                          />
                        </div>

                        <div className="col-span-1 sm:col-span-2">
                          <label className="block text-[11px] font-semibold text-emerald-200/80 mb-0.5">
                            ধরন / Form
                          </label>
                          <select
                            value={saleCustomForm}
                            onChange={(e) => setSaleCustomForm(e.target.value)}
                            className="w-full px-2 py-1.5 text-xs bg-[#0A1915] text-white border border-emerald-800/60 rounded-md focus:border-[#24CFA4] focus:outline-none"
                          >
                            {customProductForms.map((f) => (
                              <option key={f.value} value={f.value}>
                                {f.label}
                              </option>
                            ))}
                          </select>
                        </div>
                      </>
                    )}

                    <div className="col-span-1 sm:col-span-2">
                      <label className="block text-[11px] font-semibold text-emerald-200/80 mb-0.5">
                        {isDueEntryItem({ brandName: saleCustomName, dosageForm: saleCustomForm })
                          ? 'বকেয়া পরিমাণ (৳)'
                          : 'বিক্রয় দর (৳) *'}
                      </label>
                      <input
                        ref={saleCustomPriceInputRef}
                        type="number"
                        step="any"
                        min="0.1"
                        required={!isDueEntryItem({ brandName: saleCustomName, dosageForm: saleCustomForm })}
                        placeholder={
                          isDueEntryItem({ brandName: saleCustomName, dosageForm: saleCustomForm })
                            ? 'পপআপ'
                            : '12.00'
                        }
                        value={saleCustomUnitPrice}
                        onChange={(e) => setSaleCustomUnitPrice(e.target.value)}
                        className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums bg-[#0A1915] text-white border border-emerald-800/60 rounded-md focus:border-[#24CFA4] focus:outline-none"
                      />
                    </div>

                    {!isDueEntryItem({ brandName: saleCustomName, dosageForm: saleCustomForm }) && (
                      <div className="col-span-1 sm:col-span-2">
                        <label className="block text-[11px] font-semibold text-emerald-200/80 mb-0.5">
                          পরিমাণ (পিস) *
                        </label>
                        <input
                          type="number"
                          min="1"
                          step="1"
                          required
                          value={saleCustomQty}
                          onChange={(e) => setSaleCustomQty(e.target.value)}
                          className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums bg-[#0A1915] text-white border border-emerald-800/60 rounded-md focus:border-[#24CFA4] focus:outline-none"
                        />
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                    {!isDueEntryItem({ brandName: saleCustomName, dosageForm: saleCustomForm }) ? (
                      <label className="inline-flex items-center gap-1.5 text-[11px] text-emerald-200 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={saleCustomSaveCatalog}
                          onChange={(e) => setSaleCustomSaveCatalog(e.target.checked)}
                          className="rounded border-emerald-700 accent-[#24CFA4]"
                        />
                        <span>ক্যাটালগ ও স্টকেও সংরক্ষণ করুন</span>
                      </label>
                    ) : (
                      <span className="text-[11px] text-rose-300 font-medium">
                        Due আইটেম কার্টের নিচে যোগ হবে
                      </span>
                    )}

                    <button
                      type="submit"
                      className="px-3.5 py-1.5 text-xs font-extrabold text-[#042A21] bg-[#24CFA4] hover:bg-[#1EC097] rounded-lg flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>বিলে যুক্ত করুন</span>
                    </button>
                  </div>
                </form>

                {/* Medicine Search with Voice, AI Rx Reader & Barcode Scanner */}
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="relative flex-1 min-w-[200px]">
                      <Search className="w-4 h-4 text-emerald-300/60 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        ref={saleSearchInputRef}
                        type="text"
                        value={medSearch}
                        onChange={(e) => setMedSearch(e.target.value)}
                        placeholder="ওষুধের নাম লিখে দ্রুত সার্চ করুন (F2)..."
                        className="w-full pl-9 pr-14 py-2 text-xs sm:text-sm bg-[#0A1915] text-white placeholder-emerald-300/40 border border-emerald-800/60 rounded-lg focus:border-[#24CFA4] focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={toggleBengaliVoiceSearch}
                        className={`absolute right-2 top-1/2 -translate-y-1/2 p-1 rounded-full cursor-pointer transition-colors ${
                          isListeningVoice
                            ? 'bg-rose-600 text-white animate-pulse'
                            : 'text-[#45EBBE] hover:bg-[#153D32]'
                        }`}
                        title="বাংলা ভয়েস সার্চ (যেমন: নাপা এক্সট্রা দাও)"
                      >
                        {isListeningVoice ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
                      </button>
                      {medSearch && (
                        <button
                          type="button"
                          onClick={() => setMedSearch('')}
                          className="absolute right-8 top-1/2 -translate-y-1/2 p-1 text-emerald-300/70 hover:text-white hover:bg-[#153D32] rounded-full cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                    <div className="inline-flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        disabled={scanningRxAi}
                        onClick={() => setRxCameraMode('ai_scan')}
                        className="px-2.5 py-2 bg-[#153D32] hover:bg-[#1B4E40] text-amber-200 border border-amber-600/60 rounded-lg text-xs font-bold flex items-center gap-1 cursor-pointer whitespace-nowrap disabled:opacity-50"
                        title="সরাসরি ক্যামেরায় প্রেসক্রিপশনের ছবি তুলে AI দিয়ে ওষুধ কার্টে যোগ করুন"
                      >
                        <Camera className="w-3.5 h-3.5 text-amber-300" />
                        <span>{scanningRxAi ? 'AI...' : 'ছবি তুলে AI'}</span>
                      </button>
                      <label
                        className="px-2.5 py-2 bg-[#153D32] hover:bg-[#1B4E40] text-amber-200 border border-amber-600/60 rounded-lg text-xs font-bold flex items-center gap-1 cursor-pointer whitespace-nowrap"
                        title="গ্যালারি বা ফাইল থেকে প্রেসক্রিপশনের ছবি আপলোড করে AI দিয়ে পড়ুন"
                      >
                        <Sparkles className="w-3.5 h-3.5 text-amber-300" />
                        <span>{scanningRxAi ? 'AI পড়ছে...' : 'আপলোড AI'}</span>
                        <input
                          type="file"
                          accept="image/*"
                          disabled={scanningRxAi}
                          onChange={handleAiRxScanFile}
                          className="hidden"
                        />
                      </label>
                    </div>
                    <div className="flex items-center gap-1.5 flex-1 sm:flex-initial min-w-[165px]">
                      <div className="relative flex-1 sm:w-40">
                        <Barcode className="w-3.5 h-3.5 text-[#3BE5B9] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          type="text"
                          data-barcode-input="1"
                          value={barcodeInput}
                          onChange={(e) => setBarcodeInput(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              handleBarcodeScanned(barcodeInput);
                            }
                          }}
                          placeholder="বারকোড (USB)..."
                          className="w-full pl-8 pr-2 py-2 text-xs font-mono bg-[#0A1915] text-white placeholder-emerald-300/45 border border-emerald-700/60 rounded-lg focus:border-[#24CFA4] focus:outline-none"
                        />
                      </div>
                      <button
                        type="button"
                        onClick={() => setShowCameraBarcodeModal(true)}
                        className="px-2.5 py-2 bg-[#0E241E] hover:bg-[#153D32] text-[#45EBBE] border border-emerald-700/60 rounded-lg text-xs font-bold flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
                        title="ফোন/ওয়েবক্যাম ক্যামেরায় বারকোড স্ক্যান করুন"
                      >
                        <Barcode className="w-4 h-4" />
                        <span className="hidden md:inline">বারকোড ক্যামেরা</span>
                      </button>
                    </div>
                    {onOpenScanner && (
                      <button
                        type="button"
                        onClick={onOpenScanner}
                        className="px-3 py-2 bg-[#153D32] hover:bg-[#1B4E40] text-[#45EBBE] border border-emerald-700/60 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 active:scale-95 transition-all"
                      >
                        <Camera className="w-4 h-4 text-[#3BE5B9]" />
                        <span className="hidden sm:inline">বক্স স্ক্যানার</span>
                      </button>
                    )}
                  </div>

                  {voiceFeedback && (
                    <div className="text-xs font-semibold rounded-lg px-3 py-1.5 bg-[#153D32] border border-emerald-700/60 text-[#45EBBE]">
                      {voiceFeedback}
                    </div>
                  )}

                  {rxAiStatus && (
                    <div
                      className={`text-xs font-semibold rounded-lg px-3 py-1.5 border ${
                        rxAiStatus.ok
                          ? 'bg-[#153D32] border-[#24CFA4]/60 text-[#45EBBE]'
                          : 'bg-rose-950/60 border-rose-700/60 text-rose-200'
                      }`}
                    >
                      {rxAiStatus.text}
                    </div>
                  )}

                  {barcodeNotice && (
                    <div
                      className={`text-xs font-semibold rounded-lg px-3 py-1.5 flex items-center justify-between gap-2 border ${
                        barcodeNotice.ok
                          ? 'bg-[#153D32] border-[#24CFA4]/60 text-[#45EBBE]'
                          : 'bg-amber-950/50 border-amber-700/60 text-amber-200'
                      }`}
                    >
                      <span>{barcodeNotice.text}</span>
                    </div>
                  )}

                  {medexSaleSearching && medSearch.trim().length >= 2 && (
                    <div className="text-[11px] font-medium text-[#45EBBE] bg-[#0E241E] border border-emerald-700/60 rounded-lg px-2.5 py-1.5 flex items-center gap-2">
                      <span className="w-3 h-3 rounded-full border-2 border-[#3BE5B9] border-t-transparent animate-spin shrink-0" />
                      <span>medex.com.bd থেকে সরাসরি অনুসন্ধান ও লাইভ বিক্রয়মূল্য যাচাই হচ্ছে...</span>
                    </div>
                  )}

                  {outOfStockSubstitutes.length > 0 && (
                    <div className="p-2.5 bg-amber-950/40 border border-amber-700/60 rounded-xl space-y-1.5">
                      <div className="text-[11px] font-bold text-amber-200">
                        স্টক শেষ — সমতুল্য জেনেরিক বিকল্প (মজুত আছে):
                      </div>
                      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                        {outOfStockSubstitutes.map((sub) => (
                          <button
                            key={sub.id}
                            type="button"
                            onClick={() => onAddToCart(sub, sub.unitsPerStrip || 10)}
                            className="px-2.5 py-1 bg-[#0A1915] hover:bg-[#153D32] border border-emerald-700/60 rounded-lg text-[11px] font-semibold text-white cursor-pointer whitespace-nowrap shrink-0"
                          >
                            {sub.brandName} {sub.strength} ({sub.genericName}) · ৳{formatCleanMoney(sub.unitPrice)} +
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {safetyAlerts.length > 0 && (
                    <div className="space-y-1.5 pt-1">
                      {safetyAlerts.map((alert) => (
                        <div
                          key={alert.id}
                          className={`p-2.5 rounded-xl border text-xs flex items-start gap-2 ${
                            alert.severity === 'danger'
                              ? 'bg-rose-950/60 border-rose-600/70 text-rose-100'
                              : alert.severity === 'warning'
                              ? 'bg-amber-950/50 border-amber-600/70 text-amber-100'
                              : 'bg-[#0E241E] border-emerald-700/60 text-emerald-100'
                          }`}
                        >
                          <ShieldAlert
                            className={`w-4 h-4 shrink-0 mt-0.5 ${
                              alert.severity === 'danger'
                                ? 'text-rose-400'
                                : alert.severity === 'warning'
                                ? 'text-amber-300'
                                : 'text-[#45EBBE]'
                            }`}
                          />
                          <div>
                            <div className="font-extrabold">{alert.titleBn}</div>
                            <div className="text-[11px] opacity-90 mt-0.5">{alert.messageBn}</div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Search Results Grid */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 max-h-[260px] overflow-y-auto pr-0.5">
                    {quickSearchSaleMedicines.map((med) => {
                      const st = getStockForMed(med);
                      const inCart = posCart.find((c) => c.medicineId === med.id)?.qty || 0;
                      const purPrice = getMedPurchasePrice(med);
                      return (
                        <div
                          key={med.id}
                          className="p-2.5 border border-emerald-800/50 rounded-xl hover:border-[#24CFA4]/70 transition-colors flex flex-col justify-between gap-1.5 bg-[#0E241E]"
                        >
                          <div>
                            <div className="flex items-start justify-between gap-1.5">
                              <span className="font-bold text-xs text-white truncate">
                                {med.variantDisplayName || med.brandName}{' '}
                                {!(med.variantDisplayName && med.variantDisplayName !== med.brandName) && (
                                  <span className="font-normal text-emerald-200/75">
                                    {med.strength}
                                  </span>
                                )}
                              </span>
                              <div className="flex items-center gap-1 shrink-0">
                                {med.source === 'medex' && (
                                  <span className="text-[9px] font-bold px-1.5 py-0.5 bg-[#153D32] text-[#45EBBE] rounded whitespace-nowrap">
                                    MedEx
                                  </span>
                                )}
                                <span className="font-mono tabular-nums text-xs font-bold text-[#45EBBE]">
                                  ৳{formatCleanMoney(med.unitPrice)}
                                </span>
                              </div>
                            </div>
                            <div className="text-[11px] text-emerald-200/70 truncate flex items-center justify-between gap-2 mt-0.5">
                              <span className="truncate">
                                {med.genericName} · {med.dosageForm}
                                {med.strength ? ` (${med.strength})` : ''}
                              </span>
                              {canViewCostsAndProfit && (
                                <span className="font-mono tabular-nums text-[10px] text-sky-300 shrink-0">
                                  ক্রয়: ৳{formatCleanMoney(purPrice)}
                                </span>
                              )}
                            </div>
                          </div>

                          <div className="flex items-center justify-between pt-1.5 border-t border-emerald-800/40 text-xs">
                            <div className="text-[11px] font-mono tabular-nums">
                              {st > 0 ? (
                                <span className="text-emerald-100 font-semibold">
                                  স্টক: {st}
                                  {inCart > 0 && (
                                    <span className="text-amber-300 ml-1">
                                      ({inCart} যোগ)
                                    </span>
                                  )}
                                </span>
                              ) : (
                                <span className="text-rose-400 font-medium">স্টক: ০</span>
                              )}
                            </div>
                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                onClick={() => onAddToCart(med, 1)}
                                className="px-2 py-1 text-[11px] font-semibold bg-[#112620] hover:bg-[#153D32] text-emerald-100 border border-emerald-800/60 rounded-md cursor-pointer whitespace-nowrap"
                              >
                                +১ পিস
                              </button>
                              <button
                                type="button"
                                onClick={() => onAddToCart(med, med.unitsPerStrip || 10)}
                                className="px-2 py-1 text-[11px] font-bold bg-[#24CFA4] hover:bg-[#1EC097] text-[#042A21] rounded-md cursor-pointer flex items-center gap-1 whitespace-nowrap"
                              >
                                <ShoppingCart className="w-3 h-3" />
                                +১ পাতা
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Dedicated Medicine Dosage & Administration Card */}
              <div className="bg-[#112620] p-3.5 sm:p-5 rounded-xl border border-emerald-800/50 space-y-3.5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 pb-2.5 border-b border-emerald-800/50">
                  <div className="flex items-center gap-2">
                    <Clock className="w-4 h-4 text-[#3BE5B9] shrink-0" />
                    <h4 className="text-xs font-bold text-white">
                      নির্বাচিত ওষুধের ডোজ ও খাওয়ার নিয়মাবলী
                    </h4>
                  </div>
                  <span className="text-[11px] text-emerald-200/70">
                    ১-ট্যাপে ডোজ ও মেয়াদ বসান (যেমন: 1+0+1, 7 Days)
                  </span>
                </div>

                {posCart.length === 0 ? (
                  <div className="py-6 text-center text-xs text-emerald-200/70">
                    ওপরের সার্চ বা কাস্টম ফর্ম থেকে ওষুধ যোগ করলে এখানে ডোজ ও নিয়ম নির্ধারণ করার অপশন আসবে।
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {orderCartItemsWithDueLast(posCart).map((item, idx) => {
                      const isDue = isDueEntryItem(item);
                      if (isDue) {
                        return (
                          <div
                            key={item.medicineId}
                            className="p-3 bg-rose-950/40 border border-rose-700/60 rounded-xl flex flex-wrap items-center justify-between gap-2"
                          >
                            <div className="flex items-center gap-2">
                              <span className="font-mono tabular-nums text-xs font-bold text-rose-200 bg-rose-900/70 w-5 h-5 rounded-full flex items-center justify-center shrink-0">
                                {idx + 1}
                              </span>
                              <span className="text-xs font-bold text-rose-200">Due</span>
                              <span className="text-xs font-mono tabular-nums font-bold text-rose-300">
                                ৳{formatCleanMoney(item.unitPrice * Math.max(1, item.qty || 1))}
                              </span>
                              {item.reconcilePreviousInvoices !== false && customerDueSummary.suggestedDue > 0 && (
                                <span className="text-[10.5px] px-2 py-0.5 bg-[#153D32] text-[#45EBBE] rounded font-medium whitespace-nowrap">
                                  পূর্বের বকেয়া সমন্বয় হবে
                                </span>
                              )}
                            </div>

                            <div className="flex items-center gap-2 shrink-0">
                              <button
                                type="button"
                                onClick={() => openDueModal(item)}
                                className="px-2.5 py-1 text-[11px] font-semibold text-rose-200 bg-[#0A1915] hover:bg-rose-900/50 border border-rose-700/60 rounded-lg cursor-pointer whitespace-nowrap"
                              >
                                সংশোধন
                              </button>
                              <button
                                type="button"
                                onClick={() => onRemoveFromCart(item.medicineId)}
                                className="px-2 py-1 text-[11px] font-semibold text-rose-400 hover:bg-rose-950/80 rounded-lg cursor-pointer whitespace-nowrap"
                              >
                                বাদ দিন ✕
                              </button>
                            </div>
                          </div>
                        );
                      }
                      return (
                      <div
                        key={item.medicineId}
                        className="p-3 bg-[#0E241E] border border-emerald-800/50 rounded-xl space-y-2.5"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                            <span className="font-mono tabular-nums text-xs font-bold text-[#042A21] bg-[#24CFA4] w-5 h-5 rounded-full flex items-center justify-center shrink-0">
                              {idx + 1}
                            </span>
                            <span className="text-xs font-bold text-white">
                              {item.dosageForm} {item.brandName} {item.strength}
                            </span>
                            <span className="text-[11px] font-mono tabular-nums text-emerald-300/75 whitespace-nowrap">
                              ({item.qty} পিস · ৳{formatCleanMoney(item.unitPrice * item.qty)})
                            </span>
                            {(() => {
                              const ctrl = classifyControlledDrug(item.genericName, '', item.brandName);
                              if (!ctrl) return null;
                              return (
                                <span className="px-1.5 py-0.5 text-[9.5px] font-bold rounded bg-rose-950/70 text-rose-200 border border-rose-700/60">
                                  {ctrl}
                                </span>
                              );
                            })()}
                            {(() => {
                              if (inventory.length === 0) return null;
                              const fefo = getFefoBatchInfo(inventory, item.medicineId, item.inventoryId);
                              if (!fefo.earliestBatch) return null;
                              return (
                                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 text-[10px] font-mono rounded bg-[#153D32] text-[#45EBBE] border border-emerald-700/50">
                                  <Layers className="w-3 h-3" />
                                  FEFO: {fefo.earliestBatch.batchNo} ({fefo.earliestBatch.expiryDate})
                                  {fefo.hasEarlierBatch && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        onUpdateCartItemDetails(item.medicineId, {
                                          inventoryId: fefo.earliestBatch!.id,
                                        })
                                      }
                                      className="ml-1 underline text-amber-300 font-bold cursor-pointer"
                                    >
                                      আগে মেয়াদ নিন
                                    </button>
                                  )}
                                </span>
                              );
                            })()}
                          </div>

                          <button
                            type="button"
                            onClick={() => onRemoveFromCart(item.medicineId)}
                            className="px-2 py-0.5 text-[11px] font-semibold text-rose-400 hover:bg-rose-950/60 rounded-md cursor-pointer whitespace-nowrap shrink-0"
                          >
                            বাদ দিন ✕
                          </button>
                        </div>

                        <div className="grid grid-cols-2 md:grid-cols-12 gap-2 items-center">
                          <div className="col-span-1 md:col-span-4 flex items-center gap-1.5">
                            <label className="text-[11px] font-bold text-emerald-200 shrink-0">
                              ডোজ:
                            </label>
                            <input
                              type="text"
                              value={item.dosageSchedule || ''}
                              onChange={(e) =>
                                onUpdateCartItemDetails(item.medicineId, {
                                  dosageSchedule: e.target.value,
                                })
                              }
                              placeholder="1+0+1"
                              className="w-full min-w-0 px-2 py-1 text-xs font-mono font-bold text-amber-300 bg-[#0A1915] border border-emerald-800/60 rounded-md focus:border-[#24CFA4] focus:outline-none"
                            />
                          </div>

                          <div className="col-span-1 md:col-span-4 flex items-center gap-1.5">
                            <label className="text-[11px] font-bold text-emerald-200 shrink-0">
                              মেয়াদ:
                            </label>
                            <input
                              type="text"
                              value={item.dosageDuration || ''}
                              onChange={(e) =>
                                onUpdateCartItemDetails(item.medicineId, {
                                  dosageDuration: e.target.value,
                                })
                              }
                              placeholder="7 Days"
                              className="w-full min-w-0 px-2 py-1 text-xs font-mono text-white bg-[#0A1915] border border-emerald-800/60 rounded-md focus:border-[#24CFA4] focus:outline-none"
                            />
                          </div>

                          {/* Preset Chips — clean horizontal scroller on mobile */}
                          <div className="col-span-2 md:col-span-4 flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                            {['1+0+1', '1+1+1', '1+0+0', '0+0+1'].map((preset) => (
                              <button
                                key={preset}
                                type="button"
                                onClick={() =>
                                  onUpdateCartItemDetails(item.medicineId, {
                                    dosageSchedule: preset,
                                  })
                                }
                                className={`px-2 py-1 text-[10.5px] font-mono font-bold rounded-md cursor-pointer transition-colors whitespace-nowrap shrink-0 ${
                                  item.dosageSchedule === preset
                                    ? 'bg-[#24CFA4] text-[#042A21]'
                                    : 'bg-[#0A1915] hover:bg-[#153D32] text-emerald-200 border border-emerald-800/60'
                                }`}
                              >
                                {preset}
                              </button>
                            ))}
                            {['7 Days', '10 Day', '14 Days'].map((preset) => (
                              <button
                                key={preset}
                                type="button"
                                onClick={() =>
                                  onUpdateCartItemDetails(item.medicineId, {
                                    dosageDuration: preset,
                                  })
                                }
                                className={`px-2 py-1 text-[10.5px] font-mono rounded-md cursor-pointer transition-colors whitespace-nowrap shrink-0 ${
                                  item.dosageDuration === preset
                                    ? 'bg-[#24CFA4] text-[#042A21] font-bold'
                                    : 'bg-[#0A1915] hover:bg-[#153D32] text-emerald-200 border border-emerald-800/60'
                                }`}
                              >
                                {preset}
                              </button>
                            ))}
                          </div>
                        </div>
                      </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Step 3 Footer Navigation */}
              <div className="grid grid-cols-2 sm:flex sm:items-center sm:justify-between gap-2.5 bg-[#112620] p-3.5 sm:p-4 rounded-xl border border-emerald-800/50">
                <button
                  type="button"
                  onClick={() => setSaleStep(2)}
                  className="px-3 sm:px-4 py-2.5 text-xs font-semibold text-emerald-100 bg-[#0E241E] hover:bg-[#153D32] border border-emerald-800/60 rounded-lg transition-colors cursor-pointer flex items-center justify-center gap-1.5 whitespace-nowrap"
                >
                  <span>⬅ ধাপ ২ (ভাইটালস)</span>
                </button>

                <button
                  type="button"
                  onClick={() => setSaleStep(4)}
                  className="px-3 sm:px-5 py-2.5 text-xs font-extrabold text-[#042A21] bg-[#24CFA4] hover:bg-[#1EC097] rounded-lg transition-colors cursor-pointer flex items-center justify-center gap-1.5 whitespace-nowrap active:scale-95"
                >
                  <span>ধাপ ৪ (ফাইনাল বিল)</span>
                  <span>➜</span>
                </button>
              </div>
            </div>
          )}

          {/* =========================================================================
              STEP 4: POS MEMO TABLE, FINANCIAL TOTALS & SUBMIT
              ========================================================================= */}
          {saleStep === 4 && (
            <div className="bg-[#112620] p-3.5 sm:p-5 rounded-xl border border-emerald-800/50 space-y-4 animate-in fade-in duration-200">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pb-3 border-b border-emerald-800/50">
                <div className="min-w-0">
                  <h3 className="text-sm font-bold text-white flex items-center gap-2">
                    <span className="w-6 h-6 rounded-full bg-[#24CFA4] text-[#042A21] flex items-center justify-center text-xs font-mono font-bold tabular-nums shrink-0">
                      ৪
                    </span>
                    <span>বিক্রয় ইনভয়েস মেমো ও ফাইনাল বিল</span>
                  </h3>
                  <p className="text-[11px] text-emerald-200/70 mt-0.5">
                    ওষুধের বিক্রয় দর, পরিমাণ ও স্টক হ্রাস নিশ্চিত করে মেমো সম্পন্ন করুন
                  </p>
                </div>

                <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => onPreviewCurrentSaleInvoice(true)}
                    className="px-3 py-1.5 text-xs font-bold text-[#45EBBE] bg-[#153D32] hover:bg-[#1B4E40] border border-emerald-700/60 rounded-lg flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <Printer className="w-3.5 h-3.5 text-[#3BE5B9]" />
                    <span>A4 ইনভয়েস</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onPreviewCurrentSaleInvoice(false)}
                    className="px-3 py-1.5 text-xs font-bold text-amber-200 bg-amber-950/60 hover:bg-amber-900/70 border border-amber-700/60 rounded-lg flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <FileText className="w-3.5 h-3.5 text-amber-300" />
                    <span>দাম ছাড়া মেমো</span>
                  </button>
                  {posCart.length > 0 && (
                    <button
                      type="button"
                      onClick={onClearCart}
                      className="px-2.5 py-1.5 text-xs font-semibold text-rose-400 hover:bg-rose-950/60 rounded-lg cursor-pointer whitespace-nowrap shrink-0"
                    >
                      খালি করুন
                    </button>
                  )}
                </div>
              </div>

              {/* Sale Items Table */}
              <div className="border border-emerald-800/50 rounded-xl overflow-x-auto bg-[#0E241E]">
                {posCart.length === 0 ? (
                  <div className="py-10 px-4 text-center text-xs text-emerald-200/70 space-y-2">
                    <div>বিক্রয় ইনভয়েসে এখনো কোনো ওষুধ যোগ করা হয়নি।</div>
                    <button
                      type="button"
                      onClick={() => setSaleStep(3)}
                      className="px-4 py-2 text-xs font-extrabold text-[#042A21] bg-[#24CFA4] hover:bg-[#1EC097] rounded-lg cursor-pointer"
                    >
                      + ধাপ ৩ থেকে ওষুধ যোগ করুন
                    </button>
                  </div>
                ) : (
                  <table className="w-full min-w-[540px] text-left border-collapse">
                    <thead className="bg-[#0A1915] border-b border-emerald-800/50 text-xs font-semibold text-emerald-300/80">
                      <tr>
                        <th className="py-2.5 px-3">ওষুধ, ডোজ ও স্টক হ্রাস</th>
                        <th className="py-2.5 px-2 text-center">বিক্রয় দর (৳)</th>
                        <th className="py-2.5 px-2 text-center">পরিমাণ</th>
                        <th className="py-2.5 px-3 text-right">মোট (৳)</th>
                        <th className="py-2.5 px-2 text-center"></th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-emerald-800/40 text-sm">
                      {orderCartItemsWithDueLast(posCart).map((item, idx) => {
                        const isDue = isDueEntryItem(item);
                        const priceChanged =
                          !isDue &&
                          item.originalUnitPrice !== undefined &&
                          Math.abs(item.unitPrice - item.originalUnitPrice) > 0.001;
                        const lineTotal = item.unitPrice * item.qty;
                        const rawCurrentStock = isDue ? 0 : getStockForMed(item);
                        const oldEditedQty = !isDue && isEditingSale ? getOldEditedQtyForMed(item) : 0;
                        const currentStock = rawCurrentStock + oldEditedQty;
                        const remainingStock = Math.max(0, currentStock - item.qty);

                        if (isDue) {
                          return (
                            <tr key={item.medicineId} className="bg-rose-950/35 hover:bg-rose-950/50">
                              <td className="py-2.5 px-3">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span className="font-mono tabular-nums text-xs font-bold text-rose-300">
                                    {idx + 1}.
                                  </span>
                                  <span className="font-bold text-xs text-rose-200">Due</span>
                                  {item.reconcilePreviousInvoices !== false && customerDueSummary.suggestedDue > 0 && (
                                    <span className="text-[10px] px-1.5 py-0.5 bg-[#153D32] text-[#45EBBE] rounded font-medium whitespace-nowrap">
                                      পূর্বের বকেয়া সমন্বয়
                                    </span>
                                  )}
                                </div>
                              </td>
                              <td className="py-2.5 px-2 text-center">
                                <button
                                  type="button"
                                  onClick={() => openDueModal(item)}
                                  className="px-2.5 py-1 text-xs font-mono tabular-nums font-bold text-rose-200 bg-[#0A1915] border border-rose-700/60 hover:bg-rose-900/50 rounded cursor-pointer"
                                  title="ক্লিক করে Due টাকা পরিবর্তন করুন"
                                >
                                  ৳{formatCleanMoney(item.unitPrice)}
                                </button>
                              </td>
                              <td className="py-2.5 px-2 text-center text-xs font-mono text-emerald-300/50">
                                —
                              </td>
                              <td className="py-2.5 px-3 text-right font-mono tabular-nums font-bold text-rose-300 text-xs">
                                ৳{formatCleanMoney(lineTotal)}
                              </td>
                              <td className="py-2.5 px-2 text-center">
                                <button
                                  type="button"
                                  onClick={() => onRemoveFromCart(item.medicineId)}
                                  className="p-1 text-emerald-300/60 hover:text-rose-400 cursor-pointer"
                                  title="আইটেম মুছুন"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              </td>
                            </tr>
                          );
                        }

                        return (
                          <tr key={item.medicineId} className="hover:bg-[#153D32]/35">
                            <td className="py-2.5 px-3">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="font-mono tabular-nums text-xs font-bold text-emerald-300/75">
                                  {idx + 1}.
                                </span>
                                <span className="px-1.5 py-0.5 text-[10px] font-bold bg-[#153D32] text-[#45EBBE] rounded font-mono">
                                  {item.dosageForm}
                                </span>
                                <span className="font-bold text-xs text-white">
                                  {item.brandName}
                                </span>
                                {item.strength && (
                                  <span className="text-[11px] font-mono text-emerald-300/75">
                                    ({item.strength})
                                  </span>
                                )}
                              </div>

                              {(item.dosageSchedule || item.dosageDuration) && (
                                <div className="text-[11px] font-mono text-amber-300 mt-1 flex items-center gap-1.5">
                                  <span className="font-bold text-emerald-200">ডোজ:</span>
                                  <span className="bg-[#0A1915] px-1.5 py-0.5 rounded border border-emerald-800/60 font-bold">
                                    {item.dosageSchedule || 'নিয়ম অনুযায়ী'}
                                  </span>
                                  {item.dosageDuration && (
                                    <span className="bg-[#112620] px-1.5 py-0.5 rounded text-emerald-200">
                                      {item.dosageDuration}
                                    </span>
                                  )}
                                </div>
                              )}

                              <div className="flex flex-wrap items-center gap-2 mt-1.5">
                                <label
                                  className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-[11px] border cursor-pointer select-none ${
                                    item.updateStock !== false
                                      ? 'bg-[#153D32] border-emerald-700/60 text-[#45EBBE] font-bold'
                                      : 'bg-amber-950/60 border-amber-700/60 text-amber-200 font-medium'
                                  }`}
                                >
                                  <input
                                    type="checkbox"
                                    checked={item.updateStock !== false}
                                    onChange={(e) =>
                                      onUpdateCartItemDetails(item.medicineId, {
                                        updateStock: e.target.checked,
                                      })
                                    }
                                    className="w-3.5 h-3.5 rounded accent-[#24CFA4] cursor-pointer"
                                  />
                                  <span>
                                    {item.updateStock !== false
                                      ? 'স্টক কমবে'
                                      : 'স্টক অপরিবর্তিত'}
                                  </span>
                                </label>

                                {item.updateStock !== false && (
                                  <span className="text-[10.5px] font-mono tabular-nums text-emerald-300/75">
                                    স্টক: {currentStock} ➜ <strong className="text-white">{remainingStock} পিস</strong>
                                  </span>
                                )}
                              </div>
                            </td>

                            {/* Selling Price Input */}
                            <td className="py-2.5 px-2 text-center">
                              <input
                                type="number"
                                step="any"
                                min="0.1"
                                value={item.unitPrice}
                                onChange={(e) =>
                                  onUpdateCartUnitPrice(
                                    item.medicineId,
                                    Math.max(0, parseFloat(e.target.value) || 0)
                                  )
                                }
                                className={`w-20 text-center py-1 px-1 text-xs font-mono tabular-nums border rounded font-bold focus:outline-none ${
                                  priceChanged
                                    ? 'border-amber-500 bg-amber-950/50 text-amber-200'
                                    : 'border-emerald-800/60 bg-[#0A1915] text-white focus:border-[#24CFA4]'
                                }`}
                              />
                            </td>

                            {/* Qty +/- Controls */}
                            <td className="py-2.5 px-2">
                              <div className="flex items-center justify-center gap-1">
                                <button
                                  type="button"
                                  onClick={() =>
                                    onUpdateCartQty(item.medicineId, Math.max(1, item.qty - 1))
                                  }
                                  className="p-1 bg-[#0A1915] hover:bg-[#153D32] border border-emerald-800/60 rounded text-emerald-100 cursor-pointer"
                                >
                                  <Minus className="w-3 h-3" />
                                </button>
                                <input
                                  type="number"
                                  min="1"
                                  value={item.qty}
                                  onChange={(e) =>
                                    onUpdateCartQty(
                                      item.medicineId,
                                      Math.max(1, parseInt(e.target.value, 10) || 1)
                                    )
                                  }
                                  className="w-12 text-center py-1 text-xs font-mono font-bold tabular-nums bg-[#0A1915] text-white border border-emerald-800/60 rounded focus:border-[#24CFA4] focus:outline-none"
                                />
                                <button
                                  type="button"
                                  onClick={() => onUpdateCartQty(item.medicineId, item.qty + 1)}
                                  className="p-1 bg-[#0A1915] hover:bg-[#153D32] border border-emerald-800/60 rounded text-emerald-100 cursor-pointer"
                                >
                                  <Plus className="w-3 h-3" />
                                </button>
                              </div>
                            </td>

                            <td className="py-2.5 px-3 text-right font-mono tabular-nums font-bold text-[#45EBBE] text-xs whitespace-nowrap">
                              ৳{formatCleanMoney(lineTotal)}
                            </td>

                            <td className="py-2.5 px-2 text-center">
                              <button
                                type="button"
                                onClick={() => onRemoveFromCart(item.medicineId)}
                                className="p-1 text-emerald-300/60 hover:text-rose-400 cursor-pointer"
                                title="আইটেম মুছুন"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                )}
              </div>

              {dueAlreadyInCart > 0 &&
                (() => {
                  const dueItems = posCart.filter(
                    (i) => isDueEntryItem(i) && i.reconcilePreviousInvoices !== false
                  );
                  if (dueItems.length === 0) return null;
                  const explicitIds = Array.from(
                    new Set(dueItems.flatMap((i) => i.reconcileInvoiceIds || []))
                  );
                  const targetInvs =
                    explicitIds.length > 0
                      ? transactions.filter((t) => explicitIds.includes(t.id) && (t.dueAmount || 0) > 0)
                      : customerDueSummary.invoices;
                  if (targetInvs.length === 0) return null;
                  const targetTotal = targetInvs.reduce((s, t) => s + (t.dueAmount || 0), 0);
                  return (
                    <div className="p-3 bg-[#153D32]/60 border border-emerald-700/60 rounded-xl text-xs text-emerald-100">
                      <strong className="text-[#45EBBE]">✓ পূর্বের ইনভয়েস সমন্বয় সক্রিয়:</strong> এই ইনভয়েস সম্পন্ন হলে{' '}
                      <span className="font-mono tabular-nums font-bold text-white">
                        {targetInvs
                          .map((t) => `${t.invoiceNo} (৳${formatCleanMoney(t.dueAmount)})`)
                          .join(', ')}
                      </span>{' '}
                      থেকে ক্রমানুসারে ৳{formatCleanMoney(Math.min(dueAlreadyInCart, targetTotal))} বকেয়া সমন্বয় হয়ে ঐ ইনভয়েসগুলোর Due বাদ যাবে এবং লেখা থাকবে{' '}
                      <span className="font-bold text-[#45EBBE]">
                        &ldquo;সমন্বয় করা হয়েছে {saleInvoiceNo} নাম্বার ইনভয়েস এ&rdquo;
                      </span>
                      ।
                    </div>
                  );
                })()}

                {/* Financial Totals Calculation Box */}
              <form onSubmit={handleSaleSubmit} className="space-y-4">
                {safetyAlerts.some((a) => a.severity === 'danger' || a.severity === 'warning') && (
                  <div className="p-2.5 bg-rose-950/50 border border-rose-700/60 rounded-xl space-y-1 text-xs text-rose-100">
                    {safetyAlerts
                      .filter((a) => a.severity === 'danger' || a.severity === 'warning')
                      .map((a) => (
                        <div key={a.id} className="flex items-start gap-2">
                          <AlertTriangle className="w-3.5 h-3.5 text-rose-300 shrink-0 mt-0.5" />
                          <span>
                            <strong>{a.titleBn}:</strong> {a.messageBn}
                          </span>
                        </div>
                      ))}
                  </div>
                )}

                {!creditLimitCheck.allowed && creditLimitCheck.messageBn && (
                  <div className="p-2.5 bg-amber-950/60 border border-amber-600/70 rounded-xl text-xs font-bold text-amber-200 flex items-center gap-2">
                    <AlertTriangle className="w-4 h-4 text-amber-300 shrink-0" />
                    <span>{creditLimitCheck.messageBn}</span>
                  </div>
                )}

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 bg-[#0E241E] p-3 sm:p-4 rounded-xl border border-emerald-800/50">
                  <div>
                    <label className="block text-[11px] font-semibold text-emerald-300/75">
                      মোট বিক্রয় বিল (৳)
                    </label>
                    <div className="text-base sm:text-lg font-black font-mono tabular-nums text-white mt-1">
                      ৳{cartSubTotal.toFixed(2)}
                    </div>
                    <div className="text-[11px] font-bold font-mono tabular-nums text-[#45EBBE] mt-0.5">
                      চূড়ান্ত: ৳{grandTotal.toFixed(0)}
                    </div>
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-emerald-300/75">
                      ছাড় / ডিসকাউন্ট (৳)
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="1"
                      value={discountStr}
                      onChange={(e) => setDiscountStr(e.target.value)}
                      className="w-full mt-1 px-2.5 py-1.5 text-xs font-mono font-bold tabular-nums border border-emerald-800/60 rounded-md bg-[#0A1915] text-white focus:border-[#24CFA4] focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-emerald-300/75">
                      নগদ জমা / পেইড (৳)
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="1"
                      placeholder={grandTotal.toFixed(0)}
                      value={paidAmountStr}
                      onChange={(e) => setPaidAmountStr(e.target.value)}
                      className="w-full mt-1 px-2.5 py-1.5 text-xs font-mono font-bold tabular-nums border border-emerald-800/60 rounded-md bg-[#0A1915] text-[#45EBBE] focus:border-[#24CFA4] focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-emerald-300/75">
                      বকেয়া বিল (Due ৳)
                    </label>
                    <div
                      className={`text-base sm:text-lg font-black font-mono tabular-nums mt-1 ${
                        dueAmount > 0 ? 'text-rose-400' : 'text-[#3BE5B9]'
                      }`}
                    >
                      ৳{dueAmount.toFixed(2)}
                    </div>
                  </div>
                </div>

                {setPaymentRefTxId &&
                  (paymentMethod === 'bkash' || paymentMethod === 'nagad' || paymentMethod === 'card') && (
                    <div className="p-2.5 bg-[#0E241E] border border-emerald-700/60 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                      <span className="font-bold text-[#45EBBE] whitespace-nowrap">
                        {paymentMethod.toUpperCase()} পেমেন্ট ভেরিফিকেশন TxID / রেফারেন্স:
                      </span>
                      <input
                        type="text"
                        value={paymentRefTxId}
                        onChange={(e) => setPaymentRefTxId(e.target.value)}
                        placeholder="যেমন: BKH9X72KL9 বা কার্ড অনুমোদন কোড"
                        className="flex-1 px-2.5 py-1.5 font-mono text-xs bg-[#0A1915] text-white border border-emerald-800/60 rounded-lg focus:border-[#24CFA4] focus:outline-none"
                      />
                    </div>
                  )}

                {/* Loyalty Redemption & Prescription Attachment Bar */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                  {selectedCustomerObj && setLoyaltyPointsToRedeem && (
                    <div className="p-2.5 bg-[#0E241E] border border-emerald-800/50 rounded-xl flex items-center justify-between gap-3 text-xs">
                      <div>
                        <div className="font-bold text-[#45EBBE] flex items-center gap-1.5">
                          <Coins className="w-3.5 h-3.5" />
                          <span>লয়্যালটি পয়েন্ট ব্যবহার (মজুত: {selectedCustomerObj.loyaltyPoints || 0})</span>
                        </div>
                        <div className="text-[11px] text-emerald-200/70 mt-0.5 font-mono">
                          ১ পয়েন্ট = ৳১ ছাড় · নতুন অর্জিত হবে: +{projectedEarnedPoints}
                        </div>
                      </div>
                      <input
                        type="number"
                        min={0}
                        max={selectedCustomerObj.loyaltyPoints || 0}
                        value={loyaltyPointsToRedeem}
                        onChange={(e) => {
                          const maxPts = selectedCustomerObj.loyaltyPoints || 0;
                          const val = Math.max(0, Math.min(maxPts, Math.floor(Number(e.target.value) || 0)));
                          setLoyaltyPointsToRedeem(val);
                        }}
                        className="w-20 px-2 py-1.5 text-center font-mono font-bold bg-[#0A1915] text-white border border-emerald-800/60 rounded-lg focus:border-[#24CFA4] focus:outline-none"
                      />
                    </div>
                  )}

                  {renderPrescriptionAttachmentCard()}
                </div>

                {hasModifiedCartPrice && (
                  <label className="flex items-center gap-2 text-xs text-amber-200 bg-amber-950/50 border border-amber-700/60 rounded-lg px-3 py-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={syncModifiedPrices}
                      onChange={(e) => setSyncModifiedPrices(e.target.checked)}
                      className="rounded accent-[#24CFA4]"
                    />
                    <span>
                      ইনভয়েসে পরিবর্তিত ওষুধের নতুন দর মূল ক্যাটালগ ও ইনভেন্টরিতেও আপডেট করুন
                    </span>
                  </label>
                )}

                {/* Step 4 Footer Navigation & Submit */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pt-3 border-t border-emerald-800/50">
                  <button
                    type="button"
                    onClick={() => setSaleStep(3)}
                    className="px-3.5 py-2.5 text-xs font-semibold text-emerald-100 bg-[#0E241E] hover:bg-[#153D32] border border-emerald-800/60 rounded-lg transition-colors cursor-pointer flex items-center justify-center gap-1.5 whitespace-nowrap"
                  >
                    <span>⬅ ধাপ ৩ (ওষুধ ও ডোজ)</span>
                  </button>

                  <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onPreviewCurrentSaleInvoice(true)}
                      className="px-3 py-2.5 text-xs font-bold text-[#45EBBE] bg-[#153D32] hover:bg-[#1B4E40] border border-emerald-700/60 rounded-lg transition-colors cursor-pointer flex items-center justify-center gap-1.5 whitespace-nowrap"
                      title="দাম সহ A4 ইনভয়েস প্রিভিউ"
                    >
                      <Printer className="w-3.5 h-3.5 text-[#3BE5B9] shrink-0" />
                      <span>মেমো (দাম সহ)</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onPreviewCurrentSaleInvoice(false)}
                      className="px-3 py-2.5 text-xs font-bold text-amber-200 bg-amber-950/60 hover:bg-amber-900/70 border border-amber-700/60 rounded-lg transition-colors cursor-pointer flex items-center justify-center gap-1.5 whitespace-nowrap"
                      title="দাম ছাড়া ডেলিভারি মেমো প্রিভিউ"
                    >
                      <FileText className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                      <span>দাম ছাড়া মেমো</span>
                    </button>

                    <button
                      type="button"
                      disabled={posCart.length === 0 || submittingSale}
                      onClick={async () => {
                        setWalkInName('সরাসরি ক্যাশ কাস্টমার');
                        setSelectedCustomerId('walk-in');
                        setPaymentMethod('cash');
                        setPaidAmountStr(grandTotal.toString());
                        await submitSaleWithMode(false);
                      }}
                      className="px-3.5 py-2.5 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-500 rounded-lg transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap flex items-center justify-center gap-1.5 active:scale-95"
                    >
                      <Zap className="w-3.5 h-3.5 shrink-0" />
                      <span>সরাসরি নগদ বিক্রি</span>
                    </button>

                    <button
                      type="submit"
                      disabled={posCart.length === 0 || submittingSale}
                      className="px-4 py-2.5 text-xs font-extrabold text-[#042A21] bg-[#24CFA4] hover:bg-[#1EC097] rounded-lg transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap tabular-nums active:scale-95"
                    >
                      {submittingSale
                        ? 'সংরক্ষণ হচ্ছে...'
                        : isEditingSale
                        ? `এডিট সেভ (${saleInvoiceNo}) ✓`
                        : `বিক্রয় সম্পন্ন (-${totalSaleUnits} পিস) ✓`}
                    </button>
                  </div>
                </div>
              </form>
            </div>
          )}
        </div>
      ) : (
        /* =========================================================================
           ALL-IN-ONE TWO-COLUMN LAYOUT
           ========================================================================= */
        <div className="grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-emerald-800/50 bg-[#112620]">
          {/* Left 5 Cols: Custom Product Entry + Quick Medicine Picker for Sale */}
          <div className="lg:col-span-5 p-3.5 sm:p-5 space-y-4">
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const name = saleCustomName.trim();
                if (!name) {
                  saleCustomNameInputRef.current?.focus();
                  return;
                }
                if (isDueEntryItem({ brandName: name, dosageForm: saleCustomForm })) {
                  const dueAmt = parseFloat(saleCustomUnitPrice) || 0;
                  if (dueAmt <= 0) {
                    openDueModal();
                    return;
                  }
                  await onAddCustomToCart({
                    brandName: 'Due',
                    genericName: '',
                    companyName: '',
                    strength: '',
                    dosageForm: 'Due',
                    unitPrice: dueAmt,
                    purchasePrice: 0,
                    qty: 1,
                    saveToCatalog: false,
                    reconcilePreviousInvoices: true,
                    reconcileInvoiceIds: customerDueSummary.invoices.map((inv) => inv.id),
                  });
                  setSaleCustomName('');
                  setSaleCustomStrength('');
                  setSaleCustomUnitPrice('');
                  setSaleCustomPurPrice('');
                  setSaleCustomQty('1');
                  return;
                }
                const unitPrice = Math.max(0.1, parseFloat(saleCustomUnitPrice) || 10);
                const purchasePrice =
                  saleCustomPurPrice.trim() !== ''
                    ? Math.max(0.01, parseFloat(saleCustomPurPrice) || Number((unitPrice * 0.88).toFixed(2)))
                    : Number((unitPrice * 0.88).toFixed(2));
                const qty = Math.max(1, parseInt(saleCustomQty, 10) || 1);

                await onAddCustomToCart({
                  brandName: name,
                  strength: saleCustomStrength.trim(),
                  dosageForm: saleCustomForm,
                  unitPrice,
                  purchasePrice,
                  qty,
                  saveToCatalog: saleCustomSaveCatalog,
                });

                setSaleCustomName('');
                setSaleCustomStrength('');
                setSaleCustomUnitPrice('');
                setSaleCustomPurPrice('');
                setSaleCustomQty('1');
                setTimeout(() => {
                  saleCustomNameInputRef.current?.focus();
                }, 60);
              }}
              className="p-3 bg-[#0E241E] border border-emerald-800/50 rounded-xl space-y-2.5"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="text-xs font-extrabold text-[#45EBBE] flex items-center gap-1.5 min-w-0">
                  <Plus className="w-3.5 h-3.5 text-[#3BE5B9] shrink-0" />
                  <span className="truncate">কাস্টম প্রডাক্ট ও পরিমাণ যোগ করুন</span>
                </div>
                <button
                  type="button"
                  onClick={() => openDueModal()}
                  className="px-2.5 py-1 bg-rose-950/60 hover:bg-rose-900/70 text-rose-200 border border-rose-700/60 font-bold text-[11px] rounded-lg cursor-pointer whitespace-nowrap shrink-0"
                >
                  + বকেয়া (Due)
                </button>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-12 gap-2">
                <div className="col-span-2 sm:col-span-5">
                  <label className="block text-[11px] font-semibold text-emerald-200/80 mb-0.5">
                    প্রডাক্ট / ওষুধের নাম *
                  </label>
                  <input
                    ref={saleCustomNameInputRef}
                    type="text"
                    required
                    placeholder="যেমন: Napa Extra, Seclo 20"
                    value={saleCustomName}
                    onChange={(e) => {
                      const nextName = e.target.value;
                      setSaleCustomName(nextName);
                      if (isDueEntryItem({ brandName: nextName })) {
                        setSaleCustomStrength('');
                        setSaleCustomUnitPrice('');
                        setSaleCustomPurPrice('');
                        setSaleCustomQty('1');
                      }
                    }}
                    className="w-full px-2.5 py-1.5 text-xs bg-[#0A1915] text-white border border-emerald-800/60 rounded-md focus:border-[#24CFA4] focus:outline-none"
                  />
                </div>

                {!isDueEntryItem({ brandName: saleCustomName, dosageForm: saleCustomForm }) && (
                  <>
                    <div className="col-span-1 sm:col-span-3">
                      <label className="block text-[11px] font-semibold text-emerald-200/80 mb-0.5">
                        শক্তি/সাইজ
                      </label>
                      <input
                        type="text"
                        placeholder="500mg"
                        value={saleCustomStrength}
                        onChange={(e) => setSaleCustomStrength(e.target.value)}
                        className="w-full px-2 py-1.5 text-xs bg-[#0A1915] text-white border border-emerald-800/60 rounded-md focus:border-[#24CFA4] focus:outline-none"
                      />
                    </div>

                    <div className="col-span-1 sm:col-span-4">
                      <label className="block text-[11px] font-semibold text-emerald-200/80 mb-0.5">
                        ধরন / Form
                      </label>
                      <select
                        value={saleCustomForm}
                        onChange={(e) => setSaleCustomForm(e.target.value)}
                        className="w-full px-2 py-1.5 text-xs bg-[#0A1915] text-white border border-emerald-800/60 rounded-md focus:border-[#24CFA4] focus:outline-none"
                      >
                        {customProductForms.map((f) => (
                          <option key={f.value} value={f.value}>
                            {f.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  </>
                )}

                <div className="col-span-1 sm:col-span-4">
                  <label className="block text-[11px] font-semibold text-emerald-200/80 mb-0.5">
                    {isDueEntryItem({ brandName: saleCustomName, dosageForm: saleCustomForm })
                      ? 'বকেয়া পরিমাণ (৳)'
                      : 'বিক্রয় দর (৳) *'}
                  </label>
                  <input
                    ref={saleCustomPriceInputRef}
                    type="number"
                    step="any"
                    min="0.1"
                    required={!isDueEntryItem({ brandName: saleCustomName, dosageForm: saleCustomForm })}
                    placeholder={
                      isDueEntryItem({ brandName: saleCustomName, dosageForm: saleCustomForm })
                        ? 'পপআপ'
                        : '12.00'
                    }
                    value={saleCustomUnitPrice}
                    onChange={(e) => setSaleCustomUnitPrice(e.target.value)}
                    className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums bg-[#0A1915] text-white border border-emerald-800/60 rounded-md focus:border-[#24CFA4] focus:outline-none"
                  />
                </div>

                {!isDueEntryItem({ brandName: saleCustomName, dosageForm: saleCustomForm }) && (
                  <>
                    {canViewCostsAndProfit && (
                      <div className="col-span-1 sm:col-span-4">
                        <label className="block text-[11px] font-semibold text-emerald-200/80 mb-0.5">
                          ক্রয় দর (৳)
                        </label>
                        <input
                          type="number"
                          step="any"
                          min="0.01"
                          placeholder="১০.৫৬"
                          value={saleCustomPurPrice}
                          onChange={(e) => setSaleCustomPurPrice(e.target.value)}
                          className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums bg-[#0A1915] text-white border border-emerald-800/60 rounded-md focus:border-[#24CFA4] focus:outline-none"
                        />
                      </div>
                    )}

                    <div className="col-span-2 sm:col-span-4">
                      <label className="block text-[11px] font-semibold text-emerald-200/80 mb-0.5">
                        পরিমাণ (পিস) *
                      </label>
                      <input
                        type="number"
                        min="1"
                        step="1"
                        required
                        value={saleCustomQty}
                        onChange={(e) => setSaleCustomQty(e.target.value)}
                        className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums bg-[#0A1915] text-white border border-emerald-800/60 rounded-md focus:border-[#24CFA4] focus:outline-none"
                      />
                    </div>
                  </>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                <label className="inline-flex items-center gap-1.5 text-[11px] text-emerald-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={saleCustomSaveCatalog}
                    onChange={(e) => setSaleCustomSaveCatalog(e.target.checked)}
                    className="rounded accent-[#24CFA4]"
                  />
                  <span>ক্যাটালগ ও স্টকেও সংরক্ষণ করুন</span>
                </label>

                <button
                  type="submit"
                  className="px-3.5 py-1.5 text-xs font-extrabold text-[#042A21] bg-[#24CFA4] hover:bg-[#1EC097] rounded-lg flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>কাস্টম প্রডাক্ট যোগ</span>
                </button>
              </div>
            </form>

            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative flex-1 min-w-[160px]">
                  <Search className="w-4 h-4 text-emerald-300/60 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    ref={saleSearchInputRef}
                    type="text"
                    value={medSearch}
                    onChange={(e) => setMedSearch(e.target.value)}
                    placeholder="ওষুধের নাম লিখে সার্চ করুন..."
                    className="w-full pl-9 pr-8 py-2 text-sm bg-[#0A1915] text-white placeholder-emerald-300/40 border border-emerald-800/60 rounded-lg focus:border-[#24CFA4] focus:outline-none"
                  />
                  {medSearch && (
                    <button
                      type="button"
                      onClick={() => setMedSearch('')}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-emerald-300/70 hover:text-white hover:bg-[#153D32] rounded-full cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
                <input
                  type="text"
                  data-barcode-input="1"
                  value={barcodeInput}
                  onChange={(e) => setBarcodeInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleBarcodeScanned(barcodeInput);
                    }
                  }}
                  placeholder="বারকোড স্ক্যান"
                  className="w-32 px-2.5 py-2 text-xs font-mono bg-[#0A1915] text-white placeholder-emerald-300/45 border border-emerald-700/60 rounded-lg focus:border-[#24CFA4] focus:outline-none"
                />
                {onOpenScanner && (
                  <button
                    type="button"
                    onClick={onOpenScanner}
                    className="px-2.5 sm:px-3 py-2 bg-[#153D32] hover:bg-[#1B4E40] text-[#45EBBE] border border-emerald-700/60 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 active:scale-95 transition-all"
                  >
                    <Camera className="w-4 h-4 text-[#3BE5B9]" />
                    <span className="font-bold hidden sm:inline">বক্স স্ক্যানার</span>
                  </button>
                )}
              </div>
              {medexSaleSearching && medSearch.trim().length >= 2 && (
                <div className="text-[11px] font-medium text-[#45EBBE] bg-[#0E241E] border border-emerald-700/60 rounded-lg px-2.5 py-1.5 flex items-center gap-2">
                  <span className="w-3 h-3 rounded-full border-2 border-[#3BE5B9] border-t-transparent animate-spin shrink-0" />
                  <span>medex.com.bd থেকে সরাসরি অনুসন্ধান ও লাইভ বিক্রয়মূল্য যাচাই হচ্ছে...</span>
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-[340px] overflow-y-auto pr-1">
              {quickSearchSaleMedicines.map((med) => {
                const st = getStockForMed(med);
                const purPrice = getMedPurchasePrice(med);
                return (
                  <div
                    key={med.id}
                    className="p-3 border border-emerald-800/50 rounded-lg hover:border-[#24CFA4]/70 transition-colors flex flex-col justify-between gap-2 bg-[#0E241E]"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <span className="font-semibold text-sm text-white">
                          {med.brandName}{' '}
                          <span className="text-xs font-normal text-emerald-200/75">
                            {med.strength}
                          </span>
                        </span>
                        <span className="font-mono tabular-nums text-xs font-bold text-[#45EBBE]">
                          বিক্রয়: ৳{formatCleanMoney(med.unitPrice)}
                        </span>
                      </div>
                      <div className="text-xs text-emerald-200/70 truncate mt-0.5 flex items-center justify-between">
                        <span>{med.genericName} · {med.dosageForm}</span>
                        {canViewCostsAndProfit && (
                          <span className="font-mono text-[11px] font-semibold text-sky-300">
                            ক্রয়: ৳{formatCleanMoney(purPrice)}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center justify-between pt-2 border-t border-emerald-800/40">
                      <div className="text-xs font-mono tabular-nums">
                        {st > 0 ? (
                          <span className="text-emerald-100 font-semibold">
                            স্টক: {st} পিস
                          </span>
                        ) : (
                          <span className="text-rose-400 font-medium">স্টক: ০ পিস</span>
                        )}
                      </div>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => onAddToCart(med, 1)}
                          className="px-2 py-1 text-xs font-medium bg-[#112620] hover:bg-[#153D32] text-emerald-100 border border-emerald-800/60 rounded cursor-pointer"
                        >
                          +১ পিস
                        </button>
                        <button
                          type="button"
                          onClick={() => onAddToCart(med, med.unitsPerStrip || 10)}
                          className="px-2 py-1 text-xs font-bold bg-[#24CFA4] hover:bg-[#1EC097] text-[#042A21] rounded cursor-pointer flex items-center gap-1"
                        >
                          <ShoppingCart className="w-3 h-3" />
                          +১ পাতা
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Right 7 Cols: Active Sales Invoice Memo */}
          <div className="lg:col-span-7 p-3.5 sm:p-5 bg-[#0E241E] flex flex-col justify-between">
            <div>
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-emerald-800/50">
                <div>
                  <h3 className="text-sm font-bold text-white">
                    বিক্রয় ইনভয়েস ও ক্যাশ মেমো
                  </h3>
                  <p className="text-xs text-emerald-200/70 mt-0.5">
                    অপারেটর: <strong className="text-[#45EBBE]">{activeStaff.roleTitle === 'owner' ? 'Owner' : activeStaff.name}</strong>
                  </p>
                </div>
                <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => onPreviewCurrentSaleInvoice(true)}
                    className="px-2.5 py-1 text-xs font-semibold text-[#45EBBE] bg-[#153D32] hover:bg-[#1B4E40] border border-emerald-700/60 rounded-lg cursor-pointer flex items-center gap-1 whitespace-nowrap shrink-0"
                    title="দাম সহ সম্পূর্ণ বিক্রয় ইনভয়েস প্রিভিউ"
                  >
                    <Printer className="w-3 h-3" />
                    <span>মেমো (দাম সহ)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onPreviewCurrentSaleInvoice(false)}
                    className="px-2.5 py-1 text-xs font-semibold text-amber-200 bg-amber-950/60 hover:bg-amber-900/70 border border-amber-700/60 rounded-lg cursor-pointer flex items-center gap-1 whitespace-nowrap shrink-0"
                    title="দাম ছাড়া ডেলিভারি চালান প্রিভিউ (টাকার কথা ও কিউআরে টাকা থাকবে না)"
                  >
                    <FileText className="w-3 h-3" />
                    <span>দাম ছাড়া মেমো</span>
                  </button>
                  {posCart.length > 0 && (
                    <button
                      type="button"
                      onClick={onClearCart}
                      className="text-xs text-rose-400 hover:underline cursor-pointer ml-1 whitespace-nowrap shrink-0"
                    >
                      খালি করুন
                    </button>
                  )}
                </div>
              </div>

              {/* Sale Cart Items Table */}
              <div className="my-3 max-h-[290px] overflow-auto border border-emerald-800/50 rounded-xl bg-[#112620]">
                {posCart.length === 0 ? (
                  <div className="py-10 px-4 text-center text-xs text-emerald-200/70">
                    বিক্রয় ইনভয়েসে এখনো কোনো ওষুধ যোগ করা হয়নি।
                  </div>
                ) : (
                  <table className="w-full min-w-[500px] text-left border-collapse">
                    <thead className="bg-[#0A1915] border-b border-emerald-800/50 text-xs font-semibold text-emerald-300/80">
                      <tr>
                        <th className="py-2 px-3">ওষুধের নাম</th>
                        {canViewCostsAndProfit && <th className="py-2 px-1.5 text-center">ক্রয় দর (৳)</th>}
                        <th className="py-2 px-1.5 text-center">বিক্রয় দর (৳)</th>
                        <th className="py-2 px-2 text-center">পরিমাণ</th>
                        <th className="py-2 px-3 text-right">মোট (৳)</th>
                        <th className="py-2 px-2 text-right"></th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-emerald-800/40 text-sm">
                      {orderCartItemsWithDueLast(posCart).map((item, idx) => {
                        const isDue = isDueEntryItem(item);
                        const purPriceVal = isDue
                          ? 0
                          : typeof item.purchasePrice === 'number' && item.purchasePrice > 0
                          ? item.purchasePrice
                          : Number((item.unitPrice * 0.88).toFixed(2));
                        const lineTotal = item.unitPrice * item.qty;
                        return (
                          <tr key={item.medicineId} className={isDue ? 'bg-rose-950/35' : 'hover:bg-[#153D32]/30'}>
                            <td className="py-2 px-3">
                              <div className="flex flex-wrap items-center gap-1">
                                <span className="font-mono tabular-nums text-xs font-bold text-emerald-300/75">
                                  {idx + 1}.
                                </span>
                                <span className={`font-semibold text-xs ${isDue ? 'text-rose-200 font-bold' : 'text-white'}`}>
                                  {isDue ? 'Due' : `${item.brandName} ${item.strength}`}
                                </span>
                              </div>
                              {!isDue && (item.dosageSchedule || item.dosageDuration) && (
                                <div className="text-[10px] font-mono text-amber-300">
                                  ডোজ: {item.dosageSchedule || ''} {item.dosageDuration || ''}
                                </div>
                              )}
                            </td>
                            {canViewCostsAndProfit && (
                              <td className="py-2 px-1.5 text-center text-xs font-mono tabular-nums text-emerald-200/75">
                                {isDue ? '—' : `৳${formatCleanMoney(purPriceVal)}`}
                              </td>
                            )}
                            <td className="py-2 px-1.5 text-center text-xs font-mono tabular-nums font-bold text-[#45EBBE]">
                              {isDue ? (
                                <button
                                  type="button"
                                  onClick={() => openDueModal(item)}
                                  className="underline decoration-dotted text-rose-300 cursor-pointer"
                                >
                                  ৳{formatCleanMoney(item.unitPrice)}
                                </button>
                              ) : (
                                `৳${formatCleanMoney(item.unitPrice)}`
                              )}
                            </td>
                            <td className="py-2 px-2 text-center text-xs font-mono tabular-nums text-emerald-100">
                              {isDue ? '—' : item.qty}
                            </td>
                            <td className="py-2 px-3 text-right font-mono tabular-nums font-semibold text-white text-xs">
                              {formatCleanMoney(lineTotal)}
                            </td>
                            <td className="py-2 px-2 text-right">
                              <button
                                type="button"
                                onClick={() => onRemoveFromCart(item.medicineId)}
                                className="p-1 text-emerald-300/60 hover:text-rose-400 cursor-pointer"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                )}
              </div>

              {/* Patient & Seal Bar */}
              <div className="p-3 bg-[#112620] border border-emerald-800/50 rounded-xl space-y-2 mb-3">
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  <div className="col-span-2 sm:col-span-1">
                    <label className="block text-[11px] font-semibold text-emerald-200/80">রোগীর নাম:</label>
                    <input
                      type="text"
                      value={walkInName}
                      onChange={(e) => setWalkInName(e.target.value)}
                      placeholder="রোগীর নাম"
                      className="w-full px-2 py-1.5 text-xs bg-[#0A1915] text-white border border-emerald-800/60 rounded-md focus:border-[#24CFA4] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-emerald-200/80">বয়স:</label>
                    <input
                      type="text"
                      value={patientAge}
                      onChange={(e) => setPatientAge(e.target.value)}
                      placeholder="28Y"
                      className="w-full px-2 py-1.5 text-xs bg-[#0A1915] text-white border border-emerald-800/60 rounded-md focus:border-[#24CFA4] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-emerald-200/80">লিঙ্গ:</label>
                    <select
                      value={patientSex}
                      onChange={(e) => setPatientSex(e.target.value)}
                      className="w-full px-2 py-1.5 text-xs bg-[#0A1915] text-white border border-emerald-800/60 rounded-md focus:border-[#24CFA4] focus:outline-none"
                    >
                      <option value="Male">পুরুষ (Male)</option>
                      <option value="Female">মহিলা (Female)</option>
                      <option value="Other">অন্যান্য (Other)</option>
                    </select>
                  </div>
                </div>
              </div>
            </div>

            {/* Customer Selection & Sale Payment Form */}
            <form onSubmit={handleSaleSubmit} className="space-y-3 pt-2 border-t border-emerald-800/50">
              <div className="grid grid-cols-3 gap-2 sm:gap-3 bg-[#112620] p-3 rounded-xl border border-emerald-800/50">
                <div>
                  <label className="block text-[11px] text-emerald-300/75">মোট বিল (৳)</label>
                  <div className="text-sm sm:text-base font-bold font-mono tabular-nums text-white mt-1">
                    ৳{cartSubTotal.toFixed(2)}
                  </div>
                </div>
                <div>
                  <label className="block text-[11px] text-emerald-300/75">ছাড় (৳)</label>
                  <input
                    type="number"
                    min="0"
                    step="1"
                    value={discountStr}
                    onChange={(e) => setDiscountStr(e.target.value)}
                    className="w-full mt-0.5 px-2 py-1 text-xs font-mono tabular-nums bg-[#0A1915] text-white border border-emerald-800/60 rounded-md focus:border-[#24CFA4] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-emerald-300/75">নগদ জমা (৳)</label>
                  <input
                    type="number"
                    min="0"
                    step="1"
                    placeholder={grandTotal.toFixed(0)}
                    value={paidAmountStr}
                    onChange={(e) => setPaidAmountStr(e.target.value)}
                    className="w-full mt-0.5 px-2 py-1 text-xs font-mono tabular-nums bg-[#0A1915] text-[#45EBBE] border border-emerald-800/60 rounded-md focus:border-[#24CFA4] focus:outline-none"
                  />
                </div>
              </div>

              {renderPrescriptionAttachmentCard()}

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <div className="text-xs space-x-3 font-mono tabular-nums">
                  <span className="text-emerald-200/80">
                    নিট প্রদেয়: <strong className="text-white">৳{grandTotal.toFixed(2)}</strong>
                  </span>
                  <span className={dueAmount > 0 ? 'text-rose-400 font-bold' : 'text-[#3BE5B9]'}>
                    বাকি: ৳{dueAmount.toFixed(2)}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="submit"
                    disabled={posCart.length === 0 || submittingSale}
                    className="px-4 py-2 text-xs font-extrabold text-[#042A21] bg-[#24CFA4] hover:bg-[#1EC097] rounded-lg transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0 tabular-nums"
                  >
                    {submittingSale
                      ? 'সংরক্ষণ হচ্ছে...'
                      : isEditingSale
                      ? `এডিট সেভ (${saleInvoiceNo}) ✓`
                      : `বিক্রয় সম্পন্ন (-${totalSaleUnits} পিস) ✓`}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Due (বকেয়া) Amount Entry Popup Modal */}
      {showDueModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-xs p-4">
          <div className="bg-[#112620] text-emerald-50 rounded-xl shadow-2xl max-w-md w-full p-5 space-y-4 border border-emerald-800/60 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-emerald-800/50 pb-2.5">
              <h3 className="text-sm font-bold text-white">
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
                className="text-emerald-300/70 hover:text-white p-1 rounded cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleDueModalSubmit} className="space-y-3 text-xs">
              {(selectedCustomerObj || walkInName.trim()) && (
                <div className="text-[11px] text-emerald-200/80 bg-[#0E241E] px-2.5 py-1.5 rounded border border-emerald-800/50">
                  ক্রেতা: <strong className="text-white">{selectedCustomerObj?.name || walkInName}</strong>
                </div>
              )}

              {customerDueSummary.suggestedDue > 0 ? (
                <div className="p-2.5 bg-rose-950/40 border border-rose-700/60 rounded-lg space-y-2">
                  <div className="text-[11px] font-bold text-rose-200">
                    পূর্বের বকেয়া সাজেস্ট (ক্লিক করলে টাকার অংকে বসবে):
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setDueAmountInput(String(customerDueSummary.suggestedDue));
                      setDueSelectedInvoiceIds(customerDueSummary.invoices.map((t) => t.id));
                    }}
                    className="w-full text-left px-2.5 py-1.5 bg-[#0A1915] hover:bg-rose-900/50 border border-rose-700/60 rounded font-bold text-rose-200 cursor-pointer flex items-center justify-between"
                  >
                    <span>
                      মোট পূর্বের বকেয়া{' '}
                      {customerDueSummary.invoices.length > 0
                        ? `(${customerDueSummary.invoices.length}টি ইনভয়েস)`
                        : '(লেজার)'}
                    </span>
                    <span className="font-mono">৳{formatCleanMoney(customerDueSummary.suggestedDue)}</span>
                  </button>
                  {customerDueSummary.invoices.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {customerDueSummary.invoices.map((inv) => (
                        <button
                          key={inv.id}
                          type="button"
                          onClick={() => {
                            setDueAmountInput(String(inv.dueAmount));
                            setDueSelectedInvoiceIds([inv.id]);
                          }}
                          className="px-2 py-1 bg-[#0A1915] hover:bg-rose-900/50 border border-rose-800/60 rounded font-mono text-[10.5px] text-emerald-100 cursor-pointer"
                        >
                          {inv.invoiceNo} ({inv.dateStr}) · ৳{formatCleanMoney(inv.dueAmount)}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              ) : (
                customersWithDue.length > 0 && (
                  <div className="p-2.5 bg-[#0E241E] border border-amber-700/50 rounded-lg space-y-1.5">
                    <div className="text-[11px] font-bold text-amber-300">
                      পূর্বের বকেয়া থাকা ক্রেতা (ক্লিক করলে ক্রেতা ও টাকা সেট হবে):
                    </div>
                    <div className="flex flex-col gap-1.5 max-h-36 overflow-y-auto">
                      {customersWithDue.map((c) => (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() => {
                            setSelectedCustomerId(c.id);
                            setDueAmountInput(String(c.totalDue));
                          }}
                          className="w-full text-left px-2.5 py-1.5 bg-[#0A1915] hover:bg-[#153D32] border border-emerald-800/60 rounded text-[11px] font-semibold text-white cursor-pointer flex items-center justify-between gap-2"
                        >
                          <span className="truncate">{c.name}</span>
                          <span className="font-mono font-bold text-rose-400 shrink-0">
                            ৳{formatCleanMoney(c.totalDue)}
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
                  placeholder="টাকার পরিমাণ লিখুন"
                  className="w-full px-3 py-2 border border-emerald-800/60 rounded-lg bg-[#0A1915] font-mono font-bold text-base text-white focus:outline-none focus:border-[#24CFA4]"
                />
              </div>

              {customerDueSummary.invoices.length > 0 && (
                <label className="flex items-start gap-2 p-2 bg-[#153D32]/60 border border-emerald-700/60 rounded-lg cursor-pointer select-none text-[11px] text-emerald-100">
                  <input
                    type="checkbox"
                    checked={dueReconcileEnabled}
                    onChange={(e) => setDueReconcileEnabled(e.target.checked)}
                    className="mt-0.5 rounded accent-[#24CFA4]"
                  />
                  <span>
                    <strong className="text-[#45EBBE]">পূর্বের ইনভয়েস সহ সমন্বয় করুন</strong> (
                    {(dueSelectedInvoiceIds.length > 0
                      ? customerDueSummary.invoices.filter((t) => dueSelectedInvoiceIds.includes(t.id))
                      : customerDueSummary.invoices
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
                  className="px-3.5 py-2 text-xs font-semibold text-emerald-200 bg-[#0E241E] hover:bg-[#153D32] border border-emerald-800/60 rounded-lg cursor-pointer"
                >
                  বাতিল
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-xs font-extrabold text-[#042A21] bg-[#24CFA4] hover:bg-[#1EC097] rounded-lg cursor-pointer"
                >
                  {editingDueMedId ? 'আপডেট করুন' : 'কার্টে যোগ করুন'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Camera Barcode Scanner Modal */}
      {showCameraBarcodeModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-xs p-4">
          <div className="bg-[#112620] text-emerald-50 rounded-2xl shadow-2xl max-w-md w-full p-5 space-y-4 border border-emerald-800/60">
            <div className="flex items-center justify-between border-b border-emerald-800/50 pb-2.5">
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <Barcode className="w-4 h-4 text-[#45EBBE]" />
                <span>লাইভ বারকোড স্ক্যানার</span>
              </h3>
              <button
                type="button"
                onClick={() => setShowCameraBarcodeModal(false)}
                className="text-emerald-300/70 hover:text-white p-1 rounded cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {cameraBarcodeError ? (
              <div className="p-3 bg-rose-950/60 border border-rose-700/60 rounded-xl text-xs text-rose-200">
                {cameraBarcodeError}
              </div>
            ) : (
              <div className="relative rounded-xl overflow-hidden bg-black border border-emerald-800/60">
                <video ref={cameraVideoRef} className="w-full h-56 object-cover" playsInline muted />
                <div className="absolute inset-x-8 top-1/2 -translate-y-1/2 h-0.5 bg-[#24CFA4]/80 pointer-events-none" />
              </div>
            )}
            <div className="flex items-center gap-2">
              <input
                type="text"
                data-barcode-input="1"
                value={barcodeInput}
                onChange={(e) => setBarcodeInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleBarcodeScanned(barcodeInput);
                    setShowCameraBarcodeModal(false);
                  }
                }}
                placeholder="অথবা বারকোড লিখে Enter চাপুন..."
                className="flex-1 px-3 py-2 text-xs font-mono bg-[#0A1915] text-white border border-emerald-800/60 rounded-lg focus:border-[#24CFA4] focus:outline-none"
              />
              <button
                type="button"
                onClick={() => {
                  handleBarcodeScanned(barcodeInput);
                  setShowCameraBarcodeModal(false);
                }}
                className="px-3.5 py-2 text-xs font-extrabold bg-[#24CFA4] text-[#042A21] rounded-lg cursor-pointer"
              >
                খুঁজুন
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Live Prescription Camera Capture Modal */}
      {rxCameraMode && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-xs p-3 sm:p-4">
          <div className="bg-[#112620] text-emerald-50 rounded-2xl shadow-2xl max-w-lg w-full p-4 sm:p-5 space-y-3.5 border border-emerald-800/60">
            <div className="flex items-center justify-between border-b border-emerald-800/50 pb-2.5">
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <Camera className="w-4 h-4 text-[#45EBBE]" />
                <span>
                  {rxCameraMode === 'ai_scan'
                    ? 'ছবি তুলে AI প্রেসক্রিপশন স্ক্যান'
                    : 'প্রেসক্রিপশনের সরাসরি ছবি তুলুন'}
                </span>
              </h3>
              <button
                type="button"
                onClick={() => setRxCameraMode(null)}
                className="text-emerald-300/70 hover:text-white p-1 rounded cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {rxCameraError ? (
              <div className="p-3.5 bg-rose-950/60 border border-rose-700/60 rounded-xl text-xs text-rose-100 space-y-2.5">
                <p>{rxCameraError}</p>
              </div>
            ) : (
              <div className="relative rounded-xl overflow-hidden bg-black border border-emerald-800/60">
                <video
                  ref={rxCameraVideoRef}
                  className="w-full h-64 sm:h-72 object-cover"
                  playsInline
                  muted
                />
                <div className="absolute inset-3 border-2 border-dashed border-[#24CFA4]/60 rounded-lg pointer-events-none" />
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2">
              {!rxCameraError && (
                <button
                  type="button"
                  onClick={() =>
                    setRxCameraFacing((prev) => (prev === 'environment' ? 'user' : 'environment'))
                  }
                  className="px-3 py-2 text-xs font-bold text-emerald-100 bg-[#0E241E] hover:bg-[#153D32] border border-emerald-700/60 rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>ক্যামেরা ঘোরান</span>
                </button>
              )}

              <label className="px-3 py-2 text-xs font-bold text-[#45EBBE] bg-[#0E241E] hover:bg-[#153D32] border border-emerald-700/60 rounded-lg inline-flex items-center gap-1.5 cursor-pointer">
                <Camera className="w-3.5 h-3.5" />
                <span>ফোনের ক্যামেরা অ্যাপ</span>
                <input
                  type="file"
                  accept="image/*"
                  capture="environment"
                  onChange={
                    rxCameraMode === 'ai_scan'
                      ? (ev) => {
                          setRxCameraMode(null);
                          void handleAiRxScanFile(ev);
                        }
                      : handlePrescriptionUpload
                  }
                  className="hidden"
                />
              </label>

              <label className="px-3 py-2 text-xs font-bold text-emerald-100 bg-[#0E241E] hover:bg-[#153D32] border border-emerald-700/60 rounded-lg inline-flex items-center gap-1.5 cursor-pointer">
                <Upload className="w-3.5 h-3.5" />
                <span>ফাইল আপলোড</span>
                <input
                  type="file"
                  accept="image/*"
                  onChange={
                    rxCameraMode === 'ai_scan'
                      ? (ev) => {
                          setRxCameraMode(null);
                          void handleAiRxScanFile(ev);
                        }
                      : handlePrescriptionUpload
                  }
                  className="hidden"
                />
              </label>

              {!rxCameraError && (
                <button
                  type="button"
                  onClick={() => void handleCaptureRxFromCamera()}
                  className="ml-auto px-4 py-2 text-xs font-extrabold text-[#042A21] bg-[#24CFA4] hover:bg-[#1EC097] rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Camera className="w-4 h-4" />
                  <span>ছবি তুলুন</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Fullscreen Prescription Lightbox Modal */}
      {showRxPreviewLightbox && prescriptionImageDataUrl && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-xs p-4"
          onClick={() => setShowRxPreviewLightbox(false)}
        >
          <div
            className="bg-[#112620] border border-emerald-800/60 rounded-2xl max-w-3xl w-full p-4 space-y-3 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-emerald-800/50 pb-2">
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <FileText className="w-4 h-4 text-[#45EBBE]" />
                <span>সংযুক্ত প্রেসক্রিপশন ছবি</span>
              </h3>
              <button
                type="button"
                onClick={() => setShowRxPreviewLightbox(false)}
                className="p-1 text-emerald-300/70 hover:text-white rounded cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="bg-black rounded-xl overflow-hidden flex items-center justify-center max-h-[75vh]">
              <img
                src={prescriptionImageDataUrl}
                alt="সংযুক্ত প্রেসক্রিপশন"
                className="max-w-full max-h-[75vh] object-contain"
              />
            </div>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setShowRxPreviewLightbox(false);
                  setRxCameraMode('attachment');
                }}
                className="px-3 py-1.5 text-xs font-bold bg-[#24CFA4] text-[#042A21] rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Camera className="w-3.5 h-3.5" />
                <span>আবার ছবি তুলুন</span>
              </button>
              <button
                type="button"
                onClick={() => setShowRxPreviewLightbox(false)}
                className="px-3 py-1.5 text-xs font-semibold bg-[#0E241E] text-emerald-100 border border-emerald-700/60 rounded-lg cursor-pointer"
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
