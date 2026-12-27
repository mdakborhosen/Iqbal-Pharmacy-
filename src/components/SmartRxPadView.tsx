import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import QRCode from 'qrcode';
import {
  AlertTriangle,
  ArrowLeftRight,
  Check,
  Copy,
  FilePlus2,
  Globe,
  History,
  Languages,
  Loader2,
  MessageCircle,
  Plus,
  Printer,
  RotateCcw,
  Save,
  Search,
  Settings2,
  ShoppingCart,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  areSameMedicineIdentity,
  expandCatalogWithVariantsForSearch,
  getInvoiceFormPrefix,
  mergeMedicineListsDeduplicated,
  mergeMedexItemWithCatalogMatch,
  searchCatalogVariantsForInvoice,
} from '../data/bdMedicines';
import type {
  Customer,
  DigitalPrescription,
  InvoiceSealType,
  MedicineCatalogItem,
  RxPadMedicineItem,
  RxPadSettings,
  RxPadTemplate,
} from '../types';
import { checkCartDrugSafety } from '../utils/drugSafety';
import {
  CHAMBER_META,
  DEFAULT_RX_PAD_SETTINGS,
  DEFAULT_RX_TEMPLATES,
  formatAdviceLine,
  formatMedicineInstructionLine,
  MEAL_TIMING_LABELS,
  toBanglaDigits,
} from '../utils/rxPadHelpers';
import { formatWhatsAppPhoneDigits, getWhatsAppChatHref } from '../utils/whatsappShare';

export interface RxPadPrefillPatient {
  customerId?: string;
  name: string;
  phone?: string;
  age?: string;
  allergies?: string;
  complaint?: string;
  chamber?: InvoiceSealType;
  repeatPrescription?: DigitalPrescription;
  timestampMs: number;
}

interface SmartRxPadViewProps {
  catalog: MedicineCatalogItem[];
  customers: Customer[];
  prescriptions: DigitalPrescription[];
  rxPadSettings?: RxPadSettings;
  shopName?: string;
  prefill?: RxPadPrefillPatient | null;
  onClearPrefill?: () => void;
  onSavePrescription: (rx: DigitalPrescription) => void;
  onDeletePrescription: (id: string) => void;
  onSaveRxPadSettings: (settings: RxPadSettings) => void;
  onSendRxToPosCart?: (items: RxPadMedicineItem[], patientName: string, patientPhone?: string) => void;
  onNotify?: (msg: string) => void;
  onSearchMedexLive?: (
    query: string,
    options?: { limit?: number; refresh?: boolean; signal?: AbortSignal; silent?: boolean }
  ) => Promise<MedicineCatalogItem[]>;
}

function makeRxNo(): string {
  const d = new Date();
  const y = String(d.getFullYear()).slice(2);
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  const rnd = Math.floor(100 + Math.random() * 900);
  return `RX-${y}${m}${day}-${rnd}`;
}

function makeId(prefix: string): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}

async function readImageFileAsDataUrl(file: File, maxDim = 1400): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('ফাইল পড়া যায়নি'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('ছবিটি সঠিক ফরম্যাটে নেই'));
      img.onload = () => {
        const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
        const w = Math.max(1, Math.round((img.width || 1) * scale));
        const h = Math.max(1, Math.round((img.height || 1) * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('ছবি প্রসেস করা যায়নি'));
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL('image/jpeg', 0.8));
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}

export const SmartRxPadView: React.FC<SmartRxPadViewProps> = ({
  catalog,
  customers,
  prescriptions,
  rxPadSettings,
  shopName = 'ইকবাল ফার্মেসী',
  prefill,
  onClearPrefill,
  onSavePrescription,
  onDeletePrescription,
  onSaveRxPadSettings,
  onSendRxToPosCart,
  onNotify,
  onSearchMedexLive,
}) => {
  const settings: RxPadSettings = useMemo(
    () => ({ ...DEFAULT_RX_PAD_SETTINGS, ...(rxPadSettings || {}) }),
    [rxPadSettings]
  );

  const [activeTab, setActiveTab] = useState<'editor' | 'history' | 'settings'>('editor');
  const [mobileShowPreview, setMobileShowPreview] = useState(false);

  // Active prescription state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [rxNo, setRxNo] = useState<string>(() => makeRxNo());
  const [dateStr, setDateStr] = useState<string>(() => new Date().toISOString().slice(0, 10));
  const [chamber, setChamber] = useState<InvoiceSealType>('dental_care_1');
  const [customerId, setCustomerId] = useState<string>('');
  const [patientName, setPatientName] = useState('');
  const [patientPhone, setPatientPhone] = useState('');
  const [patientAge, setPatientAge] = useState('');
  const [patientSex, setPatientSex] = useState<'male' | 'female' | 'other'>('male');
  const [patientWeightKg, setPatientWeightKg] = useState('');
  const [bloodPressure, setBloodPressure] = useState('');
  const [pulse, setPulse] = useState('');
  const [temp, setTemp] = useState('');
  const [allergies, setAllergies] = useState('');
  const [chiefComplaints, setChiefComplaints] = useState('');
  const [examination, setExamination] = useState('');
  const [diagnosis, setDiagnosis] = useState('');
  const [investigations, setInvestigations] = useState('');
  const [advice, setAdvice] = useState('');
  const [nextVisitDate, setNextVisitDate] = useState('');
  const [medicines, setMedicines] = useState<RxPadMedicineItem[]>([]);
  const [language, setLanguage] = useState<'bn' | 'en'>(settings.defaultLanguage || 'bn');

  // Medicine search & quick add (Local + Live MedEx)
  const [medSearch, setMedSearch] = useState('');
  const [medexLiveResults, setMedexLiveResults] = useState<MedicineCatalogItem[]>([]);
  const [medexSearching, setMedexSearching] = useState(false);
  const [medexError, setMedexError] = useState(false);
  const [showAltForId, setShowAltForId] = useState<string | null>(null);

  // History search
  const [historySearch, setHistorySearch] = useState('');

  // Print preview QR
  const [qrDataUrl, setQrDataUrl] = useState<string>('');

  // Settings form state
  const [draftSettings, setDraftSettings] = useState<RxPadSettings>(settings);
  const [settingsSavedNotice, setSettingsSavedNotice] = useState(false);
  const [saveNotice, setSaveNotice] = useState<string | null>(null);
  const [noticeTone, setNoticeTone] = useState<'success' | 'error'>('success');
  const [showPrintModal, setShowPrintModal] = useState(false);
  const [copiedWa, setCopiedWa] = useState(false);
  const noticeTimerRef = useRef<number | null>(null);
  const patientNameInputRef = useRef<HTMLInputElement | null>(null);
  const lastPrefillRef = useRef<number>(0);

  useEffect(() => {
    setDraftSettings(settings);
  }, [settings]);

  // Apply prefill from Customer Ledger / Appointments
  useEffect(() => {
    if (!prefill || prefill.timestampMs === lastPrefillRef.current) return;
    lastPrefillRef.current = prefill.timestampMs;

    if (prefill.repeatPrescription) {
      const rp = prefill.repeatPrescription;
      setEditingId(null);
      setRxNo(makeRxNo());
      setDateStr(new Date().toISOString().slice(0, 10));
      setChamber(rp.chamber);
      setCustomerId(rp.customerId || '');
      setPatientName(rp.patientName);
      setPatientPhone(rp.patientPhone || '');
      setPatientAge(rp.patientAge || '');
      setPatientSex(rp.patientSex || 'male');
      setPatientWeightKg(rp.patientWeightKg || '');
      setBloodPressure(rp.bloodPressure || '');
      setPulse(rp.pulse || '');
      setTemp(rp.temp || '');
      setAllergies(rp.allergies || '');
      setChiefComplaints(rp.chiefComplaints);
      setExamination(rp.examination);
      setDiagnosis(rp.diagnosis);
      setInvestigations(rp.investigations);
      setAdvice(rp.advice);
      setNextVisitDate('');
      setMedicines(rp.medicines.map((m) => ({ ...m, id: makeId('rxm') })));
      setLanguage(rp.language || settings.defaultLanguage || 'bn');
    } else {
      setEditingId(null);
      setRxNo(makeRxNo());
      setDateStr(new Date().toISOString().slice(0, 10));
      setChamber(prefill.chamber || 'dental_care_1');
      setCustomerId(prefill.customerId || '');
      setPatientName(prefill.name || '');
      setPatientPhone(prefill.phone || '');
      setPatientAge(prefill.age || '');
      setAllergies(prefill.allergies || '');
      setChiefComplaints(prefill.complaint || '');
    }
    setActiveTab('editor');
    onClearPrefill?.();
  }, [prefill, onClearPrefill, settings.defaultLanguage]);

  // Generate QR code for print sheet
  useEffect(() => {
    const origin =
      typeof window !== 'undefined' && window.location?.origin
        ? window.location.origin
        : 'https://iqbalpharmacy.bd';
    const url = `${origin}/?verify=${encodeURIComponent(rxNo)}`;
    QRCode.toDataURL(url, { width: 120, margin: 1 })
      .then(setQrDataUrl)
      .catch(() => setQrDataUrl(''));
  }, [rxNo]);

  // Live Drug Safety Checks (reusing app's existing drugSafety.ts)
  const safetyAlerts = useMemo(() => {
    if (medicines.length === 0) return [];
    const parsedWeight = Number(patientWeightKg);
    return checkCartDrugSafety({
      items: medicines.map((m) => ({
        medicineId: m.medicineId,
        brandName: m.brandName,
        genericName: m.genericName || '',
        strength: m.strength,
        dosageForm: m.dosageForm,
      })),
      patientAge,
      patientSex,
      patientWeightKg: Number.isFinite(parsedWeight) && parsedWeight > 0 ? parsedWeight : undefined,
      patientAllergies: allergies
        .split(/[,;\n]/)
        .map((s) => s.trim())
        .filter(Boolean),
    });
  }, [medicines, patientAge, patientSex, patientWeightKg, allergies]);

  const onSearchMedexLiveRef = useRef(onSearchMedexLive);
  useEffect(() => {
    onSearchMedexLiveRef.current = onSearchMedexLive;
  }, [onSearchMedexLive]);

  // Live direct search against https://medex.com.bd/ inside Rx medicine builder
  useEffect(() => {
    const q = medSearch.trim();
    const searchFn = onSearchMedexLiveRef.current;
    if (!searchFn || q.length < 2) {
      setMedexLiveResults([]);
      setMedexSearching(false);
      setMedexError(false);
      return;
    }
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setMedexSearching(true);
      setMedexError(false);
      try {
        const items = await searchFn(q, {
          limit: 20,
          signal: controller.signal,
          silent: true,
        });
        if (!controller.signal.aborted) {
          setMedexLiveResults(items);
        }
      } catch {
        if (!controller.signal.aborted) {
          setMedexLiveResults([]);
          setMedexError(true);
        }
      } finally {
        if (!controller.signal.aborted) {
          setMedexSearching(false);
        }
      }
    }, 350);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [medSearch]);

  const expandedCatalog = useMemo(() => {
    return expandCatalogWithVariantsForSearch(catalog);
  }, [catalog]);

  // Combined search results: Live MedEx database prioritized + deduplicated local catalog
  const catalogMatches = useMemo(() => {
    const q = medSearch.trim();
    if (!q) return [];
    const localMatches = searchCatalogVariantsForInvoice(expandedCatalog, q, 20);
    if (medexLiveResults.length === 0) {
      return mergeMedicineListsDeduplicated(localMatches, [], 20);
    }
    const medexMapped = medexLiveResults.map((mx) => {
      const dbMatch =
        localMatches.find(
          (l) =>
            (mx.medexBrandId && l.medexBrandId === mx.medexBrandId && areSameMedicineIdentity(l, mx)) ||
            areSameMedicineIdentity(l, mx)
        ) ||
        expandedCatalog.find(
          (l) =>
            (mx.medexBrandId && l.medexBrandId === mx.medexBrandId && areSameMedicineIdentity(l, mx)) ||
            areSameMedicineIdentity(l, mx)
        );
      return mergeMedexItemWithCatalogMatch(mx, dbMatch);
    });
    return mergeMedicineListsDeduplicated(medexMapped, localMatches, 24);
  }, [expandedCatalog, medSearch, medexLiveResults]);

  // Same-generic cheaper alternatives helper
  const getCheaperAlternatives = (med: RxPadMedicineItem): MedicineCatalogItem[] => {
    if (!med.genericName) return [];
    const gen = med.genericName.trim().toLowerCase();
    return catalog
      .filter(
        (c) =>
          c.genericName.trim().toLowerCase() === gen &&
          c.brandName.trim().toLowerCase() !== med.brandName.trim().toLowerCase()
      )
      .sort((a, b) => a.unitPrice - b.unitPrice)
      .slice(0, 5);
  };

  // Filtered prescription history
  const filteredHistory = useMemo(() => {
    const q = historySearch.trim().toLowerCase();
    const sorted = [...prescriptions].sort((a, b) => b.updatedAtMs - a.updatedAtMs);
    if (!q) return sorted;
    return sorted.filter(
      (p) =>
        p.patientName.toLowerCase().includes(q) ||
        (p.patientPhone || '').toLowerCase().includes(q) ||
        p.rxNo.toLowerCase().includes(q) ||
        p.diagnosis.toLowerCase().includes(q)
    );
  }, [prescriptions, historySearch]);

  const showNotice = (msg: string, tone: 'success' | 'error' = 'success') => {
    setNoticeTone(tone);
    setSaveNotice(msg);
    onNotify?.(msg);
    if (noticeTimerRef.current) {
      window.clearTimeout(noticeTimerRef.current);
    }
    noticeTimerRef.current = window.setTimeout(() => {
      setSaveNotice(null);
      noticeTimerRef.current = null;
    }, 3600);
  };

  useEffect(() => {
    return () => {
      if (noticeTimerRef.current) {
        window.clearTimeout(noticeTimerRef.current);
      }
    };
  }, []);

  const resetForNewRx = () => {
    setEditingId(null);
    setRxNo(makeRxNo());
    setDateStr(new Date().toISOString().slice(0, 10));
    setCustomerId('');
    setPatientName('');
    setPatientPhone('');
    setPatientAge('');
    setPatientWeightKg('');
    setBloodPressure('');
    setPulse('');
    setTemp('');
    setAllergies('');
    setChiefComplaints('');
    setExamination('');
    setDiagnosis('');
    setInvestigations('');
    setAdvice('');
    setNextVisitDate('');
    setMedicines([]);
    setMedSearch('');
  };

  const handleSelectCustomer = (custId: string) => {
    setCustomerId(custId);
    const c = customers.find((x) => x.id === custId);
    if (!c) return;
    setPatientName(c.name);
    setPatientPhone(c.phone);
    setAllergies((c.allergies || []).join(', '));
  };

  const applyTemplate = (tpl: RxPadTemplate) => {
    setChiefComplaints(tpl.chiefComplaints);
    setExamination(tpl.examination);
    setDiagnosis(tpl.diagnosis);
    setInvestigations(tpl.investigations);
    setAdvice(tpl.advice);
    setMedicines(tpl.medicines.map((m) => ({ ...m, id: makeId('rxm') })));
    showNotice(`টেমপ্লেট "${tpl.name}" লোড হয়েছে`);
  };

  const addCatalogMedicine = (item: MedicineCatalogItem) => {
    const newMed: RxPadMedicineItem = {
      id: makeId('rxm'),
      medicineId: item.id,
      brandName: item.brandName,
      genericName: item.genericName,
      strength: item.strength,
      dosageForm: item.dosageForm,
      doseSchedule: item.dosageForm === 'Syrup' || item.dosageForm === 'Suspension' ? '1+1+1' : '1+0+1',
      mealTiming: 'after_meal',
      duration: '7 Days',
      instructionNote: '',
      unitPrice: item.unitPrice,
    };
    setMedicines((prev) => [...prev, newMed]);
    setMedSearch('');
  };

  const addCustomMedicineFromSearch = () => {
    const text = medSearch.trim();
    if (!text) return;
    setMedicines((prev) => [
      ...prev,
      {
        id: makeId('rxm'),
        brandName: text,
        doseSchedule: '1+0+1',
        mealTiming: 'after_meal',
        duration: '7 Days',
        instructionNote: '',
      },
    ]);
    setMedSearch('');
  };

  const updateMedicine = (id: string, patch: Partial<RxPadMedicineItem>) => {
    setMedicines((prev) => prev.map((m) => (m.id === id ? { ...m, ...patch } : m)));
  };

  const removeMedicine = (id: string) => {
    setMedicines((prev) => prev.filter((m) => m.id !== id));
  };

  const buildCurrentRxObject = (): DigitalPrescription => {
    const now = Date.now();
    return {
      id: editingId || makeId('rx'),
      rxNo,
      dateStr,
      chamber,
      customerId: customerId || undefined,
      patientName: patientName.trim() || 'রোগী',
      patientPhone: patientPhone.trim() || undefined,
      patientAge: patientAge.trim() || undefined,
      patientSex,
      patientWeightKg: patientWeightKg.trim() || undefined,
      bloodPressure: bloodPressure.trim() || undefined,
      pulse: pulse.trim() || undefined,
      temp: temp.trim() || undefined,
      allergies: allergies.trim() || undefined,
      chiefComplaints,
      examination,
      diagnosis,
      investigations,
      advice,
      nextVisitDate: nextVisitDate || undefined,
      medicines,
      language,
      doctorName: settings.doctorName,
      createdAtMs: editingId
        ? prescriptions.find((p) => p.id === editingId)?.createdAtMs || now
        : now,
      updatedAtMs: now,
    };
  };

  const focusPatientName = () => {
    setActiveTab('editor');
    setMobileShowPreview(false);
    requestAnimationFrame(() => {
      patientNameInputRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      patientNameInputRef.current?.focus();
    });
  };

  const handleSave = () => {
    if (!patientName.trim()) {
      showNotice('অনুগ্রহ করে রোগীর নাম লিখুন', 'error');
      focusPatientName();
      return;
    }
    const rx = buildCurrentRxObject();
    onSavePrescription(rx);
    setEditingId(rx.id);
    showNotice(`প্রেসক্রিপশন ${rx.rxNo} সংরক্ষিত হয়েছে!`, 'success');
  };

  const handlePrint = () => {
    if (patientName.trim() && medicines.length > 0) {
      const rx = buildCurrentRxObject();
      onSavePrescription(rx);
      setEditingId(rx.id);
      showNotice(`প্রেসক্রিপশন ${rx.rxNo} প্রিন্ট প্রিভিউ খোলা হয়েছে`, 'success');
    }
    setShowPrintModal(true);
  };

  const loadFromHistory = (rx: DigitalPrescription, asRepeat: boolean) => {
    setEditingId(asRepeat ? null : rx.id);
    setRxNo(asRepeat ? makeRxNo() : rx.rxNo);
    setDateStr(asRepeat ? new Date().toISOString().slice(0, 10) : rx.dateStr);
    setChamber(rx.chamber);
    setCustomerId(rx.customerId || '');
    setPatientName(rx.patientName);
    setPatientPhone(rx.patientPhone || '');
    setPatientAge(rx.patientAge || '');
    setPatientSex(rx.patientSex || 'male');
    setPatientWeightKg(rx.patientWeightKg || '');
    setBloodPressure(rx.bloodPressure || '');
    setPulse(rx.pulse || '');
    setTemp(rx.temp || '');
    setAllergies(rx.allergies || '');
    setChiefComplaints(rx.chiefComplaints);
    setExamination(rx.examination);
    setDiagnosis(rx.diagnosis);
    setInvestigations(rx.investigations);
    setAdvice(rx.advice);
    setNextVisitDate(asRepeat ? '' : rx.nextVisitDate || '');
    setMedicines(rx.medicines.map((m) => ({ ...m, id: asRepeat ? makeId('rxm') : m.id })));
    setLanguage(rx.language || 'bn');
    setActiveTab('editor');
    showNotice(asRepeat ? 'পূর্ববর্তী প্রেসক্রিপশন কপি হয়েছে (Repeat Rx)' : 'প্রেসক্রিপশন এডিটের জন্য খোলা হয়েছে');
  };

  const handleBgUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await readImageFileAsDataUrl(file);
      setDraftSettings((prev) => ({ ...prev, customPadBgDataUrl: dataUrl }));
    } catch {
      showNotice('প্যাডের ছবি লোড করা যায়নি');
    }
  };

  const handleSaveSettingsSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSaveRxPadSettings(draftSettings);
    setLanguage(draftSettings.defaultLanguage);
    setSettingsSavedNotice(true);
    setTimeout(() => setSettingsSavedNotice(false), 2600);
  };

  const rxShareText = useMemo(() => {
    const medLines = medicines
      .map((m, i) => {
        const line = `${i + 1}. ${m.brandName}${m.strength ? ` ${m.strength}` : ''} — ${formatMedicineInstructionLine(m, language)}`;
        return line;
      })
      .join('\n');
    return [
      `*${settings.chamberTitle || shopName}*`,
      `প্রেসক্রিপশন নং: ${rxNo} (${dateStr})`,
      `রোগী: ${patientName.trim() || 'সাধারণ রোগী'}${patientAge ? ` (${patientAge})` : ''}`,
      diagnosis ? `রোগ নির্ণয়: ${diagnosis}` : '',
      '',
      '*Rx:*',
      medLines || 'কোনো ওষুধ যুক্ত নেই',
      advice ? `\nপরামর্শ:\n${formatAdviceLine(advice, language)}` : '',
      nextVisitDate ? `\nপরবর্তী সাক্ষাৎ: ${nextVisitDate}` : '',
    ]
      .filter(Boolean)
      .join('\n');
  }, [settings.chamberTitle, shopName, rxNo, dateStr, patientName, patientAge, diagnosis, medicines, language, advice, nextVisitDate]);

  const waHref = useMemo(() => {
    const digits = formatWhatsAppPhoneDigits(patientPhone);
    if (!digits) return null;
    return getWhatsAppChatHref(digits, rxShareText);
  }, [patientPhone, rxShareText]);

  const handleCopyRxText = async () => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(rxShareText);
      } else {
        const ta = document.createElement('textarea');
        ta.value = rxShareText;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
      }
      setCopiedWa(true);
      showNotice('প্রেসক্রিপশন টেক্সট কপি হয়েছে!', 'success');
      window.setTimeout(() => setCopiedWa(false), 2000);
    } catch {
      showNotice('কপি করা যায়নি, অনুগ্রহ করে আবার চেষ্টা করুন', 'error');
    }
  };

  const paperDimensionsStyle: React.CSSProperties =
    settings.paperSize === 'A5'
      ? { width: '148mm', minHeight: '210mm' }
      : { width: '210mm', minHeight: '297mm' };

  const printablePaddingStyle: React.CSSProperties = {
    paddingTop: `${settings.marginTopMm}mm`,
    paddingBottom: `${settings.marginBottomMm}mm`,
    paddingLeft: `${settings.marginLeftMm}mm`,
    paddingRight: `${settings.marginRightMm}mm`,
  };

  const renderPrintableSheet = (isPrintContainer: boolean) => (
    <div
      id={isPrintContainer ? 'printable-rx-sheet' : undefined}
      data-rx-paper={settings.paperSize.toLowerCase()}
      style={{
        ...paperDimensionsStyle,
        ...printablePaddingStyle,
        position: 'relative',
      }}
      className={`bg-white text-slate-900 border border-slate-300 shadow-lg mx-auto overflow-hidden flex flex-col justify-between ${
        isPrintContainer ? 'print-rx-root' : ''
      }`}
    >
      {/* Optional Custom Pre-Printed Pad Background Image (previewed faintly; hidden in print if user prints on actual pre-printed paper) */}
      {settings.customPadBgDataUrl && (
        <img
          src={settings.customPadBgDataUrl}
          alt="Pre-printed pad background"
          style={{ opacity: settings.customPadOpacity ?? 0.25 }}
          className="absolute inset-0 w-full h-full object-fill pointer-events-none select-none rx-pad-bg-preview"
        />
      )}

      <div className="relative z-10 flex flex-col flex-1">
        {/* Header (hidden when user turns off for real physical pre-printed pads) */}
        {settings.showHeaderFooter ? (
          <div className="border-b-2 border-emerald-800 pb-3 mb-3 flex items-start justify-between gap-4">
            <div className="space-y-0.5">
              <div className="text-lg font-black text-emerald-950 leading-tight">
                {settings.doctorName}
              </div>
              <div className="text-[10.5px] font-semibold text-slate-700 leading-snug max-w-md">
                {settings.degrees}
              </div>
              {settings.bmdcNo && (
                <div className="text-[10px] font-mono font-bold text-emerald-900">
                  BMDC Reg No: {settings.bmdcNo}
                </div>
              )}
            </div>
            <div className="text-right space-y-0.5 shrink-0">
              <div className="text-sm font-extrabold text-emerald-900">
                {CHAMBER_META[chamber].label}
              </div>
              <div className="text-[10px] text-slate-600 max-w-[180px] ml-auto">
                {CHAMBER_META[chamber].address}
              </div>
              <div className="text-[10px] font-mono font-semibold text-slate-800">
                {settings.phone}
              </div>
              {settings.visitingHours && (
                <div className="text-[9.5px] text-slate-500">{settings.visitingHours}</div>
              )}
            </div>
          </div>
        ) : (
          <div className="h-4 mb-2" />
        )}

        {/* Patient Info Strip */}
        <div className="border border-slate-300 rounded px-3 py-1.5 mb-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-[11px] bg-slate-50/70">
          <div>
            <span className="font-bold text-slate-600">{language === 'bn' ? 'রোগী:' : 'Patient:'}</span>{' '}
            <span className="font-extrabold text-slate-950">{patientName || '_______________'}</span>
          </div>
          <div>
            <span className="font-bold text-slate-600">{language === 'bn' ? 'বয়স/লিঙ্গ:' : 'Age/Sex:'}</span>{' '}
            <span className="font-mono">
              {patientAge || '__'} / {patientSex === 'male' ? (language === 'bn' ? 'পুরুষ' : 'M') : patientSex === 'female' ? (language === 'bn' ? 'মহিলা' : 'F') : (language === 'bn' ? 'অন্যান্য' : 'O')}
            </span>
          </div>
          {patientWeightKg && (
            <div>
              <span className="font-bold text-slate-600">{language === 'bn' ? 'ওজন:' : 'Wt:'}</span>{' '}
              <span className="font-mono">{patientWeightKg} kg</span>
            </div>
          )}
          <div>
            <span className="font-bold text-slate-600">{language === 'bn' ? 'তারিখ:' : 'Date:'}</span>{' '}
            <span className="font-mono">{language === 'bn' ? toBanglaDigits(dateStr) : dateStr}</span>
          </div>
          <div className="font-mono text-[10px] text-slate-600">#{rxNo}</div>
        </div>

        {/* Two-Column Rx Body (Left Clinical Column, Right Rx List) */}
        <div className="grid grid-cols-12 gap-4 flex-1 border-t border-slate-200 pt-3">
          {/* Left Column */}
          <div className="col-span-4 border-r border-slate-300 pr-3 space-y-3 text-[10.5px]">
            {(bloodPressure || pulse || temp) && (
              <div>
                <div className="font-extrabold text-emerald-900 uppercase tracking-wide text-[9.5px] mb-0.5">
                  Vitals
                </div>
                <div className="font-mono text-slate-800 space-y-0.5">
                  {bloodPressure && <div>BP: {bloodPressure}</div>}
                  {pulse && <div>Pulse: {pulse}</div>}
                  {temp && <div>Temp: {temp}</div>}
                </div>
              </div>
            )}

            {allergies && (
              <div className="p-1.5 rounded bg-rose-50 border border-rose-200 text-rose-900">
                <div className="font-bold text-[9.5px]">
                  {language === 'bn' ? 'অ্যালার্জি:' : 'Allergy:'}
                </div>
                <div>{allergies}</div>
              </div>
            )}

            {chiefComplaints && (
              <div>
                <div className="font-extrabold text-emerald-900 text-[10px] mb-0.5">C/C</div>
                <div className="whitespace-pre-line text-slate-800">{chiefComplaints}</div>
              </div>
            )}

            {examination && (
              <div>
                <div className="font-extrabold text-emerald-900 text-[10px] mb-0.5">O/E</div>
                <div className="whitespace-pre-line text-slate-800">{examination}</div>
              </div>
            )}

            {diagnosis && (
              <div>
                <div className="font-extrabold text-emerald-900 text-[10px] mb-0.5">
                  {language === 'bn' ? 'রোগ নির্ণয় (Dx)' : 'Diagnosis (Dx)'}
                </div>
                <div className="whitespace-pre-line font-semibold text-slate-900">{diagnosis}</div>
              </div>
            )}

            {investigations && (
              <div>
                <div className="font-extrabold text-emerald-900 text-[10px] mb-0.5">
                  {language === 'bn' ? 'পরীক্ষা (Inv)' : 'Investigations'}
                </div>
                <div className="whitespace-pre-line text-slate-800">{investigations}</div>
              </div>
            )}
          </div>

          {/* Right Column: Rx Medicines + Advice */}
          <div className="col-span-8 flex flex-col justify-between space-y-4">
            <div>
              <div className="text-2xl font-serif font-black text-emerald-950 mb-2 leading-none">
                Rx
              </div>
              {medicines.length === 0 ? (
                <div className="text-xs text-slate-400 italic py-4">
                  {language === 'bn' ? 'এখনো কোনো ওষুধ যুক্ত করা হয়নি' : 'No medicines added yet'}
                </div>
              ) : (
                <ol className="space-y-2.5 text-[11.5px]">
                  {medicines.map((m, idx) => (
                    <li key={m.id} className="leading-snug">
                      <div className="font-bold text-slate-950">
                        <span className="font-mono mr-1.5">
                          {language === 'bn' ? toBanglaDigits(idx + 1) : idx + 1}.
                        </span>
                        {m.dosageForm ? (
                          <span className="text-[10px] font-semibold text-slate-600 mr-1">
                            {m.dosageForm.slice(0, 3)}.
                          </span>
                        ) : null}
                        {m.brandName}
                        {m.strength ? (
                          <span className="font-semibold text-slate-700 ml-1">{m.strength}</span>
                        ) : null}
                      </div>
                      <div className="pl-5 text-[10.5px] text-slate-700 font-medium">
                        {formatMedicineInstructionLine(m, language)}
                      </div>
                    </li>
                  ))}
                </ol>
              )}
            </div>

            <div className="space-y-2.5 pt-3 border-t border-slate-200 text-[10.5px]">
              {advice && (
                <div>
                  <div className="font-extrabold text-emerald-900 mb-0.5">
                    {language === 'bn' ? 'পরামর্শ (Advice):' : 'Advice:'}
                  </div>
                  <div className="whitespace-pre-line text-slate-800 leading-relaxed">
                    {formatAdviceLine(advice, language)}
                  </div>
                </div>
              )}
              {nextVisitDate && (
                <div className="font-bold text-emerald-950">
                  {language === 'bn' ? 'পরবর্তী সাক্ষাৎ: ' : 'Next Visit: '}
                  <span className="font-mono">
                    {language === 'bn' ? toBanglaDigits(nextVisitDate) : nextVisitDate}
                  </span>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Footer & Signature */}
      <div className="relative z-10 mt-6 pt-3 flex items-end justify-between gap-4 border-t border-slate-200">
        <div className="flex items-center gap-2">
          {qrDataUrl && (
            <img src={qrDataUrl} alt="Rx Verification QR" className="w-12 h-12 border border-slate-200 rounded" />
          )}
          {settings.showHeaderFooter && (
            <div className="text-[9px] text-slate-500 leading-snug max-w-[180px]">
              {language === 'bn'
                ? 'QR কোড স্ক্যান করে প্রেসক্রিপশন যাচাই বা অনলাইন সিরিয়াল নিন।'
                : 'Scan QR to verify prescription or book follow-up serial.'}
            </div>
          )}
        </div>
        <div className="text-center min-w-[150px]">
          <div className="border-b border-slate-500 mb-1 h-6" />
          <div className="text-[10.5px] font-bold text-slate-900">
            {settings.signatureLabel || (language === 'bn' ? 'ডাক্তারের স্বাক্ষর' : 'Doctor Signature')}
          </div>
          {settings.showHeaderFooter && (
            <div className="text-[9px] text-slate-500">{settings.doctorName}</div>
          )}
        </div>
      </div>
    </div>
  );

  return (
    <div className="space-y-4 pb-24 lg:pb-6">
      {/* Top Toolbar */}
      <div className="bg-[#112620] border border-emerald-800/50 rounded-2xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3 no-print">
        <div>
          <h1 className="text-lg font-extrabold text-white flex items-center gap-2">
            <FilePlus2 className="w-5 h-5 text-[#24CFA4]" />
            <span>ডিজিটাল Rx প্যাড ও প্রেসক্রিপশন</span>
          </h1>
          <p className="text-xs text-emerald-200/70 mt-0.5">
            স্মার্ট প্রেসক্রিপশন টেমপ্লেট, ১-ট্যাপ বাংলা↔ইংরেজি ডোজ ও প্রি-প্রিন্টেড প্যাড মার্জিন প্রিন্ট
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-xl bg-[#0A1915] border border-emerald-800/70 p-1">
            {(
              [
                { id: 'editor', label: 'নতুন Rx', icon: FilePlus2 },
                { id: 'history', label: `হিস্ট্রি (${prescriptions.length})`, icon: History },
                { id: 'settings', label: 'প্যাড সেটিংস', icon: Settings2 },
              ] as const
            ).map((t) => {
              const Icon = t.icon;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setActiveTab(t.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors ${
                    activeTab === t.id
                      ? 'bg-[#24CFA4] text-[#042A21]'
                      : 'text-emerald-200/80 hover:text-white'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{t.label}</span>
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() => setLanguage((prev) => (prev === 'bn' ? 'en' : 'bn'))}
            className="px-3 py-2 rounded-xl bg-[#0E241E] hover:bg-[#153D32] border border-emerald-700/70 text-[#45EBBE] text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
            title="১-ট্যাপে বাংলা ও ইংরেজি নির্দেশনা পরিবর্তন করুন"
          >
            <Languages className="w-4 h-4" />
            <span>{language === 'bn' ? 'বাংলা → EN' : 'EN → বাংলা'}</span>
          </button>
        </div>
      </div>

      {saveNotice && (
        <div
          className={`no-print px-4 py-2.5 rounded-xl border text-xs font-bold flex items-center justify-between gap-2 ${
            noticeTone === 'error'
              ? 'bg-rose-950/90 border-rose-500/70 text-rose-100'
              : 'bg-[#153D32] border-[#24CFA4]/60 text-[#45EBBE]'
          }`}
        >
          <span>{saveNotice}</span>
          <button
            type="button"
            onClick={() => setSaveNotice(null)}
            className="text-white/70 hover:text-white cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {activeTab === 'editor' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
          {/* Mobile preview switch */}
          <div className="xl:hidden col-span-1 no-print flex gap-2">
            <button
              type="button"
              onClick={() => setMobileShowPreview(false)}
              className={`flex-1 py-2 rounded-xl text-xs font-bold border cursor-pointer ${
                !mobileShowPreview
                  ? 'bg-[#24CFA4] text-[#042A21] border-[#24CFA4]'
                  : 'bg-[#112620] text-emerald-200 border-emerald-800/60'
              }`}
            >
              Rx এডিটর
            </button>
            <button
              type="button"
              onClick={() => setMobileShowPreview(true)}
              className={`flex-1 py-2 rounded-xl text-xs font-bold border cursor-pointer ${
                mobileShowPreview
                  ? 'bg-[#24CFA4] text-[#042A21] border-[#24CFA4]'
                  : 'bg-[#112620] text-emerald-200 border-emerald-800/60'
              }`}
            >
              প্রিন্ট প্রিভিউ ({settings.paperSize})
            </button>
          </div>

          {/* Editor Panel */}
          <div
            className={`xl:col-span-6 space-y-4 no-print ${
              mobileShowPreview ? 'hidden xl:block' : 'block'
            }`}
          >
            {/* Templates Bar */}
            <div className="bg-[#112620] border border-emerald-800/50 rounded-2xl p-4 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-white">দ্রুত প্রেসক্রিপশন টেমপ্লেট</span>
                <button
                  type="button"
                  onClick={resetForNewRx}
                  className="text-[11px] font-semibold text-emerald-200/80 hover:text-white inline-flex items-center gap-1 cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>নতুন ফর্ম</span>
                </button>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {DEFAULT_RX_TEMPLATES.map((tpl) => (
                  <button
                    key={tpl.id}
                    type="button"
                    onClick={() => applyTemplate(tpl)}
                    className="px-2.5 py-1.5 rounded-lg bg-[#0A1915] hover:bg-[#153D32] border border-emerald-800/60 text-[11px] font-semibold text-emerald-100 cursor-pointer"
                  >
                    {tpl.name}
                  </button>
                ))}
              </div>
            </div>

            {/* Patient Details */}
            <div className="bg-[#112620] border border-emerald-800/50 rounded-2xl p-4 space-y-3 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-bold text-white">রোগীর তথ্য ও চেম্বার</span>
                <span className="font-mono text-[11px] text-[#45EBBE]">{rxNo}</span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] text-emerald-200/75 mb-1">চেম্বার</label>
                  <select
                    value={chamber}
                    onChange={(e) => setChamber(e.target.value as InvoiceSealType)}
                    className="w-full px-3 py-2 bg-[#0A1915] border border-emerald-800/70 rounded-xl text-white focus:border-[#24CFA4] focus:outline-none"
                  >
                    <option value="dental_care_1">ইকবাল ডেন্টাল কেয়ার-১</option>
                    <option value="dental_care_2">ইকবাল ডেন্টাল কেয়ার-২</option>
                    <option value="iqbal_pharmacy">ইকবাল ফার্মেসী কনসালটেশন</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] text-emerald-200/75 mb-1">
                    সংরক্ষিত রোগী থেকে নির্বাচন (ঐচ্ছিক)
                  </label>
                  <select
                    value={customerId}
                    onChange={(e) => handleSelectCustomer(e.target.value)}
                    className="w-full px-3 py-2 bg-[#0A1915] border border-emerald-800/70 rounded-xl text-white focus:border-[#24CFA4] focus:outline-none"
                  >
                    <option value="">-- নতুন / সাধারণ রোগী --</option>
                    {customers.slice(0, 150).map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} ({c.phone})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <div className="col-span-2">
                  <label className="block text-[11px] text-emerald-200/75 mb-1">রোগীর নাম *</label>
                  <input
                    ref={patientNameInputRef}
                    type="text"
                    value={patientName}
                    onChange={(e) => setPatientName(e.target.value)}
                    placeholder="পূর্ণ নাম"
                    className="w-full px-3 py-2 bg-[#0A1915] border border-emerald-800/70 rounded-xl text-white focus:border-[#24CFA4] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-emerald-200/75 mb-1">বয়স</label>
                  <input
                    type="text"
                    value={patientAge}
                    onChange={(e) => setPatientAge(e.target.value)}
                    placeholder="৩২ বছর"
                    className="w-full px-3 py-2 bg-[#0A1915] border border-emerald-800/70 rounded-xl text-white focus:border-[#24CFA4] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-emerald-200/75 mb-1">লিঙ্গ</label>
                  <select
                    value={patientSex}
                    onChange={(e) => setPatientSex(e.target.value as 'male' | 'female' | 'other')}
                    className="w-full px-3 py-2 bg-[#0A1915] border border-emerald-800/70 rounded-xl text-white focus:border-[#24CFA4] focus:outline-none"
                  >
                    <option value="male">পুরুষ</option>
                    <option value="female">মহিলা</option>
                    <option value="other">অন্যান্য</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                <input
                  type="text"
                  value={patientPhone}
                  onChange={(e) => setPatientPhone(e.target.value)}
                  placeholder="মোবাইল"
                  className="col-span-2 px-3 py-1.5 bg-[#0A1915] border border-emerald-800/70 rounded-lg text-white font-mono focus:border-[#24CFA4] focus:outline-none"
                />
                <input
                  type="text"
                  value={patientWeightKg}
                  onChange={(e) => setPatientWeightKg(e.target.value)}
                  placeholder="ওজন (kg)"
                  className="px-2.5 py-1.5 bg-[#0A1915] border border-emerald-800/70 rounded-lg text-white font-mono focus:border-[#24CFA4] focus:outline-none"
                />
                <input
                  type="text"
                  value={bloodPressure}
                  onChange={(e) => setBloodPressure(e.target.value)}
                  placeholder="BP 120/80"
                  className="px-2.5 py-1.5 bg-[#0A1915] border border-emerald-800/70 rounded-lg text-white font-mono focus:border-[#24CFA4] focus:outline-none"
                />
                <input
                  type="text"
                  value={temp}
                  onChange={(e) => setTemp(e.target.value)}
                  placeholder="Temp °F"
                  className="px-2.5 py-1.5 bg-[#0A1915] border border-emerald-800/70 rounded-lg text-white font-mono focus:border-[#24CFA4] focus:outline-none"
                />
              </div>

              <input
                type="text"
                value={allergies}
                onChange={(e) => setAllergies(e.target.value)}
                placeholder="অ্যালার্জি (যদি থাকে, কমা দিয়ে লিখুন যেমন: Penicillin, Aspirin)"
                className="w-full px-3 py-1.5 bg-[#0A1915] border border-emerald-800/70 rounded-lg text-white focus:border-[#24CFA4] focus:outline-none"
              />
            </div>

            {/* Clinical Left Column Fields */}
            <div className="bg-[#112620] border border-emerald-800/50 rounded-2xl p-4 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block text-[11px] font-semibold text-emerald-200/80 mb-1">
                  C/C (মূল সমস্যা)
                </label>
                <textarea
                  rows={2}
                  value={chiefComplaints}
                  onChange={(e) => setChiefComplaints(e.target.value)}
                  placeholder="যেমন: দাঁতে ব্যথা ২ দিন ধরে..."
                  className="w-full px-3 py-2 bg-[#0A1915] border border-emerald-800/70 rounded-xl text-white focus:border-[#24CFA4] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-emerald-200/80 mb-1">
                  O/E (পরীক্ষা-নিরীক্ষা)
                </label>
                <textarea
                  rows={2}
                  value={examination}
                  onChange={(e) => setExamination(e.target.value)}
                  placeholder="যেমন: Deep caries #16..."
                  className="w-full px-3 py-2 bg-[#0A1915] border border-emerald-800/70 rounded-xl text-white focus:border-[#24CFA4] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-emerald-200/80 mb-1">
                  Dx (রোগ নির্ণয়)
                </label>
                <input
                  type="text"
                  value={diagnosis}
                  onChange={(e) => setDiagnosis(e.target.value)}
                  placeholder="যেমন: Acute Pulpitis"
                  className="w-full px-3 py-2 bg-[#0A1915] border border-emerald-800/70 rounded-xl text-white focus:border-[#24CFA4] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-emerald-200/80 mb-1">
                  Investigation (টেস্ট)
                </label>
                <input
                  type="text"
                  value={investigations}
                  onChange={(e) => setInvestigations(e.target.value)}
                  placeholder="যেমন: IOPA X-Ray, CBC, RBS"
                  className="w-full px-3 py-2 bg-[#0A1915] border border-emerald-800/70 rounded-xl text-white focus:border-[#24CFA4] focus:outline-none"
                />
              </div>
            </div>

            {/* Rx Medicine Builder */}
            <div className="bg-[#112620] border border-emerald-800/50 rounded-2xl p-4 space-y-3 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-white">Rx ওষুধ তালিকা ({medicines.length}টি)</span>
              </div>

              <div className="relative">
                <div className="flex gap-2">
                  <div className="relative flex-1">
                    <Search className="w-4 h-4 text-emerald-300/60 absolute left-3 top-2.5" />
                    <input
                      type="text"
                      value={medSearch}
                      onChange={(e) => setMedSearch(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          if (catalogMatches.length > 0) {
                            addCatalogMedicine(catalogMatches[0]);
                            setMedexLiveResults([]);
                          } else {
                            addCustomMedicineFromSearch();
                          }
                        }
                      }}
                      placeholder="MedEx থেকে ওষুধ খুঁজুন (যেমন: Napa, Seclo, Moxacil)..."
                      className="w-full pl-9 pr-8 py-2 bg-[#0A1915] border border-emerald-800/70 rounded-xl text-white focus:border-[#24CFA4] focus:outline-none"
                    />
                    {medexSearching ? (
                      <Loader2 className="w-4 h-4 text-[#45EBBE] animate-spin absolute right-2.5 top-2.5" />
                    ) : medSearch ? (
                      <button
                        type="button"
                        onClick={() => {
                          setMedSearch('');
                          setMedexLiveResults([]);
                          setMedexError(false);
                        }}
                        className="text-emerald-300/60 hover:text-white absolute right-2.5 top-2.5 cursor-pointer"
                        aria-label="মুছে ফেলুন"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    ) : null}
                  </div>
                  <button
                    type="button"
                    onClick={addCustomMedicineFromSearch}
                    className="px-3 py-2 rounded-xl bg-[#153D32] hover:bg-[#1B4E40] border border-emerald-700/60 text-[#45EBBE] font-bold inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>যোগ</span>
                  </button>
                </div>

                {onSearchMedexLive && medSearch.trim().length >= 2 && (medexSearching || medexError || medexLiveResults.length > 0) && (
                  <div className="mt-1.5 flex items-center justify-between gap-2 text-[10.5px] px-1">
                    {medexSearching ? (
                      <span className="inline-flex items-center gap-1.5 text-[#45EBBE] font-semibold">
                        <Loader2 className="w-3 h-3 animate-spin" />
                        <span>MedEx ডাটাবেস থেকে খোঁজা হচ্ছে...</span>
                      </span>
                    ) : medexError ? (
                      <span className="text-amber-300 font-medium">
                        MedEx সার্ভারের সাথে সংযোগ হয়নি — লোকাল তালিকা দেখানো হচ্ছে
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-emerald-300 font-semibold">
                        <Globe className="w-3 h-3 text-[#45EBBE]" />
                        <span>MedEx থেকে {medexLiveResults.length}টি ফলাফল পাওয়া গেছে</span>
                      </span>
                    )}
                  </div>
                )}

                {catalogMatches.length > 0 && (
                  <div className="mt-1.5 max-h-60 overflow-y-auto bg-[#0A1915] border border-emerald-700/70 rounded-xl divide-y divide-emerald-900/70">
                    {catalogMatches.map((m) => {
                      const isMedex = Boolean(m.medexBrandId || m.medexUrl || m.source === 'medex');
                      const prefix = getInvoiceFormPrefix(m.dosageForm);
                      return (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => {
                            addCatalogMedicine(m);
                            setMedexLiveResults([]);
                            setMedexError(false);
                          }}
                          className="w-full text-left px-3 py-2 hover:bg-[#153D32] flex items-center justify-between gap-2 cursor-pointer"
                        >
                          <div className="min-w-0">
                            <div className="font-bold text-white flex items-center gap-1.5 flex-wrap">
                              <span className="truncate">
                                {prefix ? `${prefix} ` : ''}{m.brandName}{m.strength ? ` ${m.strength}` : ''}
                              </span>
                              {isMedex && (
                                <span className="px-1.5 py-0.5 rounded bg-emerald-500/20 border border-emerald-400/40 text-[#45EBBE] text-[9px] font-bold leading-none shrink-0">
                                  MedEx
                                </span>
                              )}
                            </div>
                            <div className="text-[10.5px] text-emerald-200/70 truncate">
                              {m.genericName}{m.companyName ? ` · ${m.companyName}` : ''}
                            </div>
                          </div>
                          <span className="font-mono text-[11px] text-[#45EBBE] shrink-0">
                            ৳{Number(m.unitPrice || 0).toFixed(2)}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}

                {!medexSearching && medSearch.trim().length >= 2 && catalogMatches.length === 0 && (
                  <div className="mt-1.5 px-3 py-2 bg-[#0A1915] border border-emerald-900/70 rounded-xl text-[11px] text-emerald-200/70 flex items-center justify-between gap-2">
                    <span>"{medSearch.trim()}" নামে কোনো ওষুধ পাওয়া যায়নি</span>
                    <button
                      type="button"
                      onClick={addCustomMedicineFromSearch}
                      className="text-[#45EBBE] font-bold hover:underline whitespace-nowrap cursor-pointer"
                    >
                      + কাস্টম যোগ করুন
                    </button>
                  </div>
                )}
              </div>

              {/* Live Drug Safety Alerts */}
              {safetyAlerts.length > 0 && (
                <div className="space-y-1.5">
                  {safetyAlerts.map((alert) => (
                    <div
                      key={alert.id}
                      className={`p-2.5 rounded-xl border text-[11px] flex items-start gap-2 ${
                        alert.severity === 'danger'
                          ? 'bg-rose-950/70 border-rose-700/70 text-rose-100'
                          : 'bg-amber-950/60 border-amber-700/60 text-amber-100'
                      }`}
                    >
                      <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                      <div>
                        <div className="font-bold">{alert.titleBn}</div>
                        <div className="opacity-90">{alert.messageBn}</div>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* Selected Medicines */}
              <div className="space-y-2.5">
                {medicines.map((med, idx) => {
                  const alternatives = showAltForId === med.id ? getCheaperAlternatives(med) : [];
                  return (
                    <div
                      key={med.id}
                      className="p-3 rounded-xl bg-[#0A1915] border border-emerald-800/60 space-y-2"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="font-bold text-white">
                            {idx + 1}. {med.brandName} {med.strength}
                          </div>
                          {med.genericName && (
                            <div className="text-[10.5px] text-emerald-200/65">{med.genericName}</div>
                          )}
                        </div>
                        <div className="flex items-center gap-1.5">
                          {med.genericName && (
                            <button
                              type="button"
                              onClick={() =>
                                setShowAltForId((prev) => (prev === med.id ? null : med.id))
                              }
                              className="px-2 py-1 rounded-lg bg-[#153D32] hover:bg-[#1B4E40] text-[#45EBBE] text-[10px] font-bold inline-flex items-center gap-1 cursor-pointer"
                              title="একই জেনেরিকের সাশ্রয়ী বিকল্প দেখুন"
                            >
                              <ArrowLeftRight className="w-3 h-3" />
                              <span>বিকল্প</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => removeMedicine(med.id)}
                            className="p-1 text-rose-300 hover:text-rose-200 cursor-pointer"
                            aria-label="Remove medicine"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                        <input
                          type="text"
                          value={med.doseSchedule}
                          onChange={(e) => updateMedicine(med.id, { doseSchedule: e.target.value })}
                          placeholder="1+0+1"
                          className="px-2.5 py-1.5 bg-[#112620] border border-emerald-800/70 rounded-lg text-white font-mono focus:border-[#24CFA4] focus:outline-none"
                        />
                        <select
                          value={med.mealTiming}
                          onChange={(e) =>
                            updateMedicine(med.id, {
                              mealTiming: e.target.value as RxPadMedicineItem['mealTiming'],
                            })
                          }
                          className="px-2 py-1.5 bg-[#112620] border border-emerald-800/70 rounded-lg text-white focus:border-[#24CFA4] focus:outline-none"
                        >
                          {(Object.keys(MEAL_TIMING_LABELS) as RxPadMedicineItem['mealTiming'][]).map(
                            (k) => (
                              <option key={k} value={k}>
                                {k === 'custom'
                                  ? 'নিজস্ব নোট'
                                  : MEAL_TIMING_LABELS[k][language]}
                              </option>
                            )
                          )}
                        </select>
                        <input
                          type="text"
                          value={med.duration}
                          onChange={(e) => updateMedicine(med.id, { duration: e.target.value })}
                          placeholder="7 Days"
                          className="px-2.5 py-1.5 bg-[#112620] border border-emerald-800/70 rounded-lg text-white focus:border-[#24CFA4] focus:outline-none"
                        />
                        <input
                          type="text"
                          value={med.instructionNote || ''}
                          onChange={(e) => updateMedicine(med.id, { instructionNote: e.target.value })}
                          placeholder="অতিরিক্ত নোট"
                          className="px-2.5 py-1.5 bg-[#112620] border border-emerald-800/70 rounded-lg text-white focus:border-[#24CFA4] focus:outline-none"
                        />
                      </div>

                      <div className="flex flex-wrap gap-1">
                        {['1+0+1', '1+1+1', '0+0+1', '1+0+0', 'SOS'].map((p) => (
                          <button
                            key={p}
                            type="button"
                            onClick={() => updateMedicine(med.id, { doseSchedule: p })}
                            className="px-1.5 py-0.5 rounded bg-[#112620] hover:bg-[#153D32] text-[10px] font-mono text-emerald-200/80 border border-emerald-800/60 cursor-pointer"
                          >
                            {p}
                          </button>
                        ))}
                        {['3 Days', '5 Days', '7 Days', '14 Days', '1 Month'].map((d) => (
                          <button
                            key={d}
                            type="button"
                            onClick={() => updateMedicine(med.id, { duration: d })}
                            className="px-1.5 py-0.5 rounded bg-[#112620] hover:bg-[#153D32] text-[10px] text-[#45EBBE] border border-emerald-800/60 cursor-pointer"
                          >
                            {d}
                          </button>
                        ))}
                      </div>

                      {showAltForId === med.id && (
                        <div className="pt-2 border-t border-emerald-800/50 space-y-1">
                          <div className="text-[10.5px] font-bold text-[#45EBBE]">
                            একই জেনেরিকের বিকল্প ব্র্যান্ড:
                          </div>
                          {alternatives.length === 0 ? (
                            <div className="text-[10.5px] text-emerald-200/60">
                              অন্য কোনো বিকল্প ব্র্যান্ড পাওয়া যায়নি।
                            </div>
                          ) : (
                            alternatives.map((alt) => (
                              <button
                                key={alt.id}
                                type="button"
                                onClick={() => {
                                  updateMedicine(med.id, {
                                    medicineId: alt.id,
                                    brandName: alt.brandName,
                                    strength: alt.strength,
                                    dosageForm: alt.dosageForm,
                                    unitPrice: alt.unitPrice,
                                  });
                                  setShowAltForId(null);
                                }}
                                className="w-full px-2.5 py-1.5 rounded-lg bg-[#112620] hover:bg-[#153D32] flex items-center justify-between text-left cursor-pointer"
                              >
                                <span className="text-white font-semibold">
                                  {alt.brandName} {alt.strength} ({alt.companyName})
                                </span>
                                <span className="font-mono text-[#45EBBE]">
                                  ৳{alt.unitPrice.toFixed(2)}
                                </span>
                              </button>
                            ))
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Advice & Follow-up */}
            <div className="bg-[#112620] border border-emerald-800/50 rounded-2xl p-4 space-y-3 text-xs">
              <div>
                <label className="block text-[11px] font-semibold text-emerald-200/80 mb-1">
                  পরামর্শ (Advice)
                </label>
                <textarea
                  rows={2}
                  value={advice}
                  onChange={(e) => setAdvice(e.target.value)}
                  placeholder="যেমন: কুসুম গরম লবণ পানি দিয়ে কুলি করুন..."
                  className="w-full px-3 py-2 bg-[#0A1915] border border-emerald-800/70 rounded-xl text-white focus:border-[#24CFA4] focus:outline-none"
                />
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] font-semibold text-emerald-200/80 mb-1">
                    প্রেসক্রিপশনের তারিখ
                  </label>
                  <input
                    type="date"
                    value={dateStr}
                    onChange={(e) => setDateStr(e.target.value)}
                    className="w-full px-3 py-2 bg-[#0A1915] border border-emerald-800/70 rounded-xl text-white font-mono focus:border-[#24CFA4] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-emerald-200/80 mb-1">
                    পরবর্তী সাক্ষাৎ (Next Visit)
                  </label>
                  <input
                    type="date"
                    value={nextVisitDate}
                    onChange={(e) => setNextVisitDate(e.target.value)}
                    className="w-full px-3 py-2 bg-[#0A1915] border border-emerald-800/70 rounded-xl text-white font-mono focus:border-[#24CFA4] focus:outline-none"
                  />
                </div>
              </div>
            </div>

            {/* Inline Action Feedback right above the buttons */}
            {saveNotice && (
              <div
                className={`no-print px-3.5 py-2.5 rounded-xl border text-xs font-bold flex items-center justify-between gap-2 ${
                  noticeTone === 'error'
                    ? 'bg-rose-950/90 border-rose-500/70 text-rose-100'
                    : 'bg-[#153D32] border-[#24CFA4]/60 text-[#45EBBE]'
                }`}
              >
                <span>{saveNotice}</span>
                {noticeTone === 'error' && !patientName.trim() ? (
                  <button
                    type="button"
                    onClick={focusPatientName}
                    className="px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-[11px] font-bold whitespace-nowrap cursor-pointer"
                  >
                    নাম লিখুন
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setSaveNotice(null)}
                    className="text-white/70 hover:text-white cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            )}

            {/* Action Buttons */}
            <div className="flex flex-wrap gap-2 no-print">
              <button
                type="button"
                onClick={handleSave}
                className="flex-1 min-w-[130px] py-2.5 px-4 rounded-xl bg-[#24CFA4] hover:bg-[#1EC097] text-[#042A21] font-extrabold text-xs inline-flex items-center justify-center gap-1.5 cursor-pointer active:scale-[0.98] transition-transform"
              >
                <Save className="w-4 h-4" />
                <span>সংরক্ষণ করুন</span>
              </button>
              <button
                type="button"
                onClick={handlePrint}
                className="flex-1 min-w-[130px] py-2.5 px-4 rounded-xl bg-[#153D32] hover:bg-[#1B4E40] border border-emerald-700/60 text-white font-bold text-xs inline-flex items-center justify-center gap-1.5 cursor-pointer active:scale-[0.98] transition-transform"
              >
                <Printer className="w-4 h-4 text-[#45EBBE]" />
                <span>প্রিন্ট ({settings.paperSize})</span>
              </button>
              {onSendRxToPosCart && (
                <button
                  type="button"
                  onClick={() => {
                    if (medicines.length === 0) {
                      showNotice('POS বিলে পাঠাতে প্রথমে অন্তত ১টি ওষুধ যোগ করুন', 'error');
                      return;
                    }
                    onSendRxToPosCart(medicines, patientName, patientPhone);
                  }}
                  className="py-2.5 px-3.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-[#042A21] font-extrabold text-xs inline-flex items-center justify-center gap-1.5 cursor-pointer active:scale-[0.98] transition-transform"
                >
                  <ShoppingCart className="w-4 h-4" />
                  <span>POS বিলে পাঠান</span>
                </button>
              )}
              {waHref ? (
                <a
                  href={waHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="py-2.5 px-3.5 rounded-xl bg-[#25D366] hover:bg-[#1ebe5d] text-white font-bold text-xs inline-flex items-center justify-center gap-1.5 active:scale-[0.98] transition-transform"
                >
                  <MessageCircle className="w-4 h-4" />
                  <span>WhatsApp</span>
                </a>
              ) : (
                <button
                  type="button"
                  onClick={() => showNotice('WhatsApp-এ পাঠাতে রোগীর মোবাইল নম্বর লিখুন', 'error')}
                  className="py-2.5 px-3.5 rounded-xl bg-[#25D366]/80 hover:bg-[#25D366] text-white font-bold text-xs inline-flex items-center justify-center gap-1.5 cursor-pointer active:scale-[0.98] transition-transform"
                >
                  <MessageCircle className="w-4 h-4" />
                  <span>WhatsApp</span>
                </button>
              )}
              <button
                type="button"
                onClick={handleCopyRxText}
                className="py-2.5 px-3 rounded-xl bg-[#0E241E] hover:bg-[#153D32] border border-emerald-700/60 text-emerald-100 font-bold text-xs inline-flex items-center justify-center gap-1.5 cursor-pointer active:scale-[0.98] transition-transform"
                title="প্রেসক্রিপশন টেক্সট কপি করুন"
              >
                {copiedWa ? <Check className="w-4 h-4 text-[#45EBBE]" /> : <Copy className="w-4 h-4 text-[#45EBBE]" />}
                <span>{copiedWa ? 'কপি হয়েছে' : 'কপি'}</span>
              </button>
            </div>
          </div>

          {/* Live A4/A5 Preview Column */}
          <div
            className={`xl:col-span-6 overflow-x-auto rx-print-column ${
              mobileShowPreview ? 'block' : 'hidden xl:block'
            }`}
          >
            <div className="no-print mb-2 flex items-center justify-between text-xs text-emerald-200/80">
              <span>
                লাইভ প্রিন্ট প্রিভিউ ({settings.paperSize} · মার্জিন T:{settings.marginTopMm} B:{settings.marginBottomMm} L:{settings.marginLeftMm} R:{settings.marginRightMm} mm)
              </span>
              <button
                type="button"
                onClick={() => setActiveTab('settings')}
                className="text-[#45EBBE] hover:underline font-semibold cursor-pointer"
              >
                মার্জিন / প্রি-প্রিন্টেড প্যাড সেটিংস
              </button>
            </div>
            <div className="bg-[#0A1915] border border-emerald-800/50 rounded-2xl p-3 overflow-auto rx-print-outer">
              <div className="origin-top-left xl:scale-[0.72] 2xl:scale-[0.82] print:scale-100 rx-print-scale-wrap">
                {renderPrintableSheet(!showPrintModal)}
              </div>
            </div>
          </div>
        </div>
      )}

      {activeTab === 'history' && (
        <div className="bg-[#112620] border border-emerald-800/50 rounded-2xl overflow-hidden no-print">
          <div className="p-4 border-b border-emerald-800/50 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <h2 className="text-sm font-bold text-white">সংরক্ষিত প্রেসক্রিপশন আর্কাইভ ({filteredHistory.length}টি)</h2>
            <div className="relative w-full sm:w-72">
              <Search className="w-4 h-4 text-emerald-300/60 absolute left-3 top-2.5" />
              <input
                type="text"
                value={historySearch}
                onChange={(e) => setHistorySearch(e.target.value)}
                placeholder="রোগীর নাম, ফোন বা Rx নং খুঁজুন..."
                className="w-full pl-9 pr-3 py-2 bg-[#0A1915] border border-emerald-800/70 rounded-xl text-xs text-white focus:border-[#24CFA4] focus:outline-none"
              />
            </div>
          </div>
          <div className="divide-y divide-emerald-800/40 max-h-[600px] overflow-y-auto">
            {filteredHistory.length === 0 ? (
              <div className="py-12 text-center text-xs text-emerald-200/60">
                এখনো কোনো ডিজিটাল প্রেসক্রিপশন সংরক্ষিত নেই।
              </div>
            ) : (
              filteredHistory.map((rx) => (
                <div
                  key={rx.id}
                  className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-[#0E241E]/70"
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-mono text-xs font-bold text-[#45EBBE]">{rx.rxNo}</span>
                      <span className="font-bold text-sm text-white">{rx.patientName}</span>
                      {rx.patientAge && (
                        <span className="text-xs text-emerald-200/70">({rx.patientAge})</span>
                      )}
                      <span className="px-2 py-0.5 rounded bg-[#0A1915] border border-emerald-800/60 text-[10px] text-emerald-200">
                        {CHAMBER_META[rx.chamber].shortLabel}
                      </span>
                    </div>
                    <div className="text-xs text-emerald-200/75">
                      <span className="font-mono">{rx.dateStr}</span>
                      {rx.diagnosis ? ` · Dx: ${rx.diagnosis}` : ''}
                      {` · ${rx.medicines.length}টি ওষুধ`}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => loadFromHistory(rx, true)}
                      className="px-2.5 py-1.5 rounded-lg bg-[#24CFA4] hover:bg-[#1EC097] text-[#042A21] text-[11px] font-extrabold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Copy className="w-3 h-3" />
                      <span>Repeat Rx</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => loadFromHistory(rx, false)}
                      className="px-2.5 py-1.5 rounded-lg bg-[#153D32] hover:bg-[#1B4E40] text-emerald-100 border border-emerald-700/60 text-[11px] font-bold cursor-pointer"
                    >
                      খুলুন / প্রিন্ট
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeletePrescription(rx.id)}
                      className="p-1.5 rounded-lg bg-rose-950/60 hover:bg-rose-900/70 text-rose-200 cursor-pointer"
                      aria-label="Delete prescription"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {activeTab === 'settings' && (
        <form
          onSubmit={handleSaveSettingsSubmit}
          className="bg-[#112620] border border-emerald-800/50 rounded-2xl p-5 space-y-5 text-xs no-print max-w-4xl"
        >
          <div>
            <h2 className="text-base font-bold text-white">প্যাড ডিজাইন, মার্জিন ও প্রি-প্রিন্টেড প্যাড সেটিংস</h2>
            <p className="text-emerald-200/70 mt-0.5">
              আপনার ছাপানো ফিজিক্যাল প্যাডের ছবি আপলোড করে মার্জিন মিলিয়ে নিন, যেন প্রিন্ট করলে লেখা ঠিক জায়গায় বসে।
            </p>
          </div>

          {settingsSavedNotice && (
            <div className="p-3 rounded-xl bg-[#153D32] border border-[#24CFA4]/60 text-[#45EBBE] font-bold">
              Rx প্যাড সেটিংস সফলভাবে সংরক্ষিত হয়েছে!
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold text-emerald-200/80 mb-1">ডাক্তারের নাম</label>
              <input
                type="text"
                value={draftSettings.doctorName}
                onChange={(e) => setDraftSettings({ ...draftSettings, doctorName: e.target.value })}
                className="w-full px-3 py-2 bg-[#0A1915] border border-emerald-800/70 rounded-xl text-white focus:border-[#24CFA4] focus:outline-none"
              />
            </div>
            <div>
              <label className="block font-semibold text-emerald-200/80 mb-1">BMDC / রেজিস্ট্রেশন নং</label>
              <input
                type="text"
                value={draftSettings.bmdcNo || ''}
                onChange={(e) => setDraftSettings({ ...draftSettings, bmdcNo: e.target.value })}
                placeholder="যেমন: A-12345"
                className="w-full px-3 py-2 bg-[#0A1915] border border-emerald-800/70 rounded-xl text-white font-mono focus:border-[#24CFA4] focus:outline-none"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block font-semibold text-emerald-200/80 mb-1">ডিগ্রি ও পদবী</label>
              <input
                type="text"
                value={draftSettings.degrees}
                onChange={(e) => setDraftSettings({ ...draftSettings, degrees: e.target.value })}
                className="w-full px-3 py-2 bg-[#0A1915] border border-emerald-800/70 rounded-xl text-white focus:border-[#24CFA4] focus:outline-none"
              />
            </div>
            <div>
              <label className="block font-semibold text-emerald-200/80 mb-1">চেম্বার ফোন নম্বর</label>
              <input
                type="text"
                value={draftSettings.phone}
                onChange={(e) => setDraftSettings({ ...draftSettings, phone: e.target.value })}
                className="w-full px-3 py-2 bg-[#0A1915] border border-emerald-800/70 rounded-xl text-white font-mono focus:border-[#24CFA4] focus:outline-none"
              />
            </div>
            <div>
              <label className="block font-semibold text-emerald-200/80 mb-1">রোগী দেখার সময়</label>
              <input
                type="text"
                value={draftSettings.visitingHours || ''}
                onChange={(e) => setDraftSettings({ ...draftSettings, visitingHours: e.target.value })}
                className="w-full px-3 py-2 bg-[#0A1915] border border-emerald-800/70 rounded-xl text-white focus:border-[#24CFA4] focus:outline-none"
              />
            </div>
            <div>
              <label className="block font-semibold text-emerald-200/80 mb-1">পেপার সাইজ</label>
              <select
                value={draftSettings.paperSize}
                onChange={(e) =>
                  setDraftSettings({ ...draftSettings, paperSize: e.target.value as 'A4' | 'A5' })
                }
                className="w-full px-3 py-2 bg-[#0A1915] border border-emerald-800/70 rounded-xl text-white focus:border-[#24CFA4] focus:outline-none"
              >
                <option value="A4">A4 (210 × 297 mm)</option>
                <option value="A5">A5 (148 × 210 mm)</option>
              </select>
            </div>
            <div>
              <label className="block font-semibold text-emerald-200/80 mb-1">ডিফল্ট নির্দেশনা ভাষা</label>
              <select
                value={draftSettings.defaultLanguage}
                onChange={(e) =>
                  setDraftSettings({
                    ...draftSettings,
                    defaultLanguage: e.target.value as 'bn' | 'en',
                  })
                }
                className="w-full px-3 py-2 bg-[#0A1915] border border-emerald-800/70 rounded-xl text-white focus:border-[#24CFA4] focus:outline-none"
              >
                <option value="bn">বাংলা (খাওয়ার পর · ৭ দিন)</option>
                <option value="en">English (After meal · 7 Days)</option>
              </select>
            </div>
          </div>

          {/* Margins */}
          <div className="border-t border-emerald-800/50 pt-4 space-y-3">
            <div className="font-bold text-white">প্রি-প্রিন্টেড প্যাড মার্জিন (mm)</div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {(
                [
                  { key: 'marginTopMm', label: 'উপরে (Top)' },
                  { key: 'marginBottomMm', label: 'নিচে (Bottom)' },
                  { key: 'marginLeftMm', label: 'বামে (Left)' },
                  { key: 'marginRightMm', label: 'ডানে (Right)' },
                ] as const
              ).map((m) => (
                <div key={m.key}>
                  <label className="block text-[11px] text-emerald-200/75 mb-1">{m.label}</label>
                  <input
                    type="number"
                    min="0"
                    max="100"
                    value={draftSettings[m.key]}
                    onChange={(e) =>
                      setDraftSettings({
                        ...draftSettings,
                        [m.key]: Math.max(0, Math.min(100, Number(e.target.value) || 0)),
                      })
                    }
                    className="w-full px-3 py-2 bg-[#0A1915] border border-emerald-800/70 rounded-xl text-white font-mono focus:border-[#24CFA4] focus:outline-none"
                  />
                </div>
              ))}
            </div>

            <label className="flex items-center gap-2 text-emerald-100 cursor-pointer">
              <input
                type="checkbox"
                checked={draftSettings.showHeaderFooter}
                onChange={(e) =>
                  setDraftSettings({ ...draftSettings, showHeaderFooter: e.target.checked })
                }
                className="accent-[#24CFA4]"
              />
              <span>ডিজিটাল হেডার ও ফুটার প্রিন্ট করুন (আসল ছাপানো প্যাডে প্রিন্ট করতে আনচেক করুন)</span>
            </label>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <label className="px-3.5 py-2 rounded-xl bg-[#153D32] hover:bg-[#1B4E40] border border-emerald-700/60 text-[#45EBBE] font-bold inline-flex items-center gap-1.5 cursor-pointer">
                <Upload className="w-4 h-4" />
                <span>প্যাডের ছবি আপলোড করুন (ব্যাকগ্রাউন্ড প্রিভিউ)</span>
                <input type="file" accept="image/*" onChange={handleBgUpload} className="hidden" />
              </label>
              {draftSettings.customPadBgDataUrl && (
                <>
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] text-emerald-200/75">স্বচ্ছতা:</span>
                    <input
                      type="range"
                      min="0.05"
                      max="0.9"
                      step="0.05"
                      value={draftSettings.customPadOpacity ?? 0.25}
                      onChange={(e) =>
                        setDraftSettings({
                          ...draftSettings,
                          customPadOpacity: Number(e.target.value),
                        })
                      }
                      className="accent-[#24CFA4]"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => setDraftSettings({ ...draftSettings, customPadBgDataUrl: undefined })}
                    className="px-2.5 py-1.5 rounded-lg bg-rose-950/60 text-rose-200 inline-flex items-center gap-1 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                    <span>ছবি মুছুন</span>
                  </button>
                </>
              )}
            </div>
          </div>

          {/* Telehealth Settings */}
          <div className="border-t border-emerald-800/50 pt-4 grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold text-emerald-200/80 mb-1">
                টেলিহেলথ / অনলাইন কনসালটেশন ফি (৳)
              </label>
              <input
                type="number"
                min="0"
                value={draftSettings.telehealthFeeBdt ?? 300}
                onChange={(e) =>
                  setDraftSettings({
                    ...draftSettings,
                    telehealthFeeBdt: Math.max(0, Number(e.target.value) || 0),
                  })
                }
                className="w-full px-3 py-2 bg-[#0A1915] border border-emerald-800/70 rounded-xl text-white font-mono focus:border-[#24CFA4] focus:outline-none"
              />
            </div>
            <div>
              <label className="block font-semibold text-emerald-200/80 mb-1">
                বিকাশ / নগদ পেমেন্ট নম্বর
              </label>
              <input
                type="text"
                value={draftSettings.telehealthPaymentNumber || ''}
                onChange={(e) =>
                  setDraftSettings({ ...draftSettings, telehealthPaymentNumber: e.target.value })
                }
                className="w-full px-3 py-2 bg-[#0A1915] border border-emerald-800/70 rounded-xl text-white font-mono focus:border-[#24CFA4] focus:outline-none"
              />
            </div>
          </div>

          <button
            type="submit"
            className="px-6 py-2.5 rounded-xl bg-[#24CFA4] hover:bg-[#1EC097] text-[#042A21] font-extrabold text-xs inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Save className="w-4 h-4" />
            <span>প্যাড সেটিংস সংরক্ষণ করুন</span>
          </button>
        </form>
      )}

      {/* Portaled Print / PDF Preview Modal */}
      {showPrintModal &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            id="printable-rx-modal"
            className="fixed inset-0 z-[9995] bg-black/80 backdrop-blur-sm flex flex-col p-2 sm:p-4 overflow-y-auto"
          >
            <div className="no-print w-full max-w-4xl mx-auto mb-3 bg-[#112620] border border-emerald-700/60 rounded-2xl p-3 flex flex-wrap items-center justify-between gap-2 shadow-2xl sticky top-0 z-10">
              <div className="text-xs sm:text-sm font-bold text-white flex items-center gap-2">
                <Printer className="w-4 h-4 text-[#45EBBE]" />
                <span>প্রেসক্রিপশন প্রিন্ট প্রিভিউ ({settings.paperSize})</span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="px-4 py-2 rounded-xl bg-[#24CFA4] hover:bg-[#1EC097] text-[#042A21] font-extrabold text-xs inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Printer className="w-4 h-4" />
                  <span>প্রিন্ট / PDF সেভ করুন</span>
                </button>
                <button
                  type="button"
                  onClick={handleCopyRxText}
                  className="px-3 py-2 rounded-xl bg-[#0E241E] hover:bg-[#153D32] border border-emerald-700/70 text-emerald-100 font-bold text-xs inline-flex items-center gap-1.5 cursor-pointer"
                >
                  {copiedWa ? <Check className="w-3.5 h-3.5 text-[#45EBBE]" /> : <Copy className="w-3.5 h-3.5 text-[#45EBBE]" />}
                  <span>{copiedWa ? 'কপি হয়েছে' : 'টেক্সট কপি'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowPrintModal(false)}
                  className="px-3 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-bold text-xs inline-flex items-center gap-1 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                  <span>বন্ধ করুন</span>
                </button>
              </div>
            </div>

            <div className="flex-1 w-full overflow-auto pb-8 rx-print-outer">
              <div className="rx-print-scale-wrap w-fit mx-auto">
                {renderPrintableSheet(true)}
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
};
