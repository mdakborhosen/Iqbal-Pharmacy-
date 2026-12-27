import React, { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Activity,
  BookOpen,
  Building2,
  CalendarClock,
  Check,
  CheckCircle2,
  Copy,
  CreditCard,
  Download,
  Edit3,
  ExternalLink,
  Eye,
  FilePlus2,
  FileText,
  HeartPulse,
  ImagePlus,
  MessageCircle,
  Plus,
  RotateCcw,
  Search,
  Sparkles,
  Stethoscope,
  Trash2,
  UserPlus,
  Video,
  Wallet,
  X,
} from 'lucide-react';
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  ResponsiveContainer,
} from 'recharts';
import { formatCleanMoney, formatTransactionItemsList } from '../data/bdMedicines';
import {
  ClinicalAppointment,
  compareTransactionsByDate,
  Customer,
  DentalClinicalRecord,
  DigitalPrescription,
  getDueTransactionKind,
  InvoiceSealType,
  PatientTestReport,
  StaffMember,
  SupplierPharmacy,
  Transaction,
} from '../types';
import {
  getAllSupplierCompanySummaries,
  getAllSupplierDueSummaries,
  normalizeSupplierPartyName,
  SupplierCompanySummary,
} from '../utils/dueReconciliation';
import { exportCustomerDueCsv, exportSupplierDueCsv } from '../utils/exportReports';
import { extractPatientVitalsHistory } from '../utils/pharmacyIntelligence';
import { buildTelehealthMeetLink, CHAMBER_META, computeQueueSummaries } from '../utils/rxPadHelpers';
import { generateSafeId } from '../utils/safeId';
import {
  findMatchingSupplierPharmacy,
  formatWhatsAppPhoneDigits,
  getWhatsAppChatHref,
} from '../utils/whatsappShare';

interface CustomerLedgerViewProps {
  customers: Customer[];
  transactions: Transaction[];
  activeStaff: StaffMember;
  supplierPharmacies?: SupplierPharmacy[];
  shopName?: string;
  onSaveCustomer: (
    data: {
      name: string;
      phone: string;
      address: string;
      totalPurchased: number;
      totalPaid: number;
      totalDue: number;
      creditLimit?: number;
      loyaltyPoints?: number;
      pricingTier?: 'retail' | 'wholesale';
      allergies?: string[];
      chronicConditions?: string[];
      nextFollowUpDate?: string;
      dentalRecords?: DentalClinicalRecord[];
      testReports?: PatientTestReport[];
    },
    existingId?: string
  ) => Promise<void>;
  onDeleteCustomer: (id: string) => Promise<void>;
  onCollectDuePayment: (params: {
    customer: Customer;
    amount: number;
    paymentMethod: Transaction['paymentMethod'];
    note: string;
  }) => Promise<void>;
  onPaySupplierDue?: (params: {
    supplierName: string;
    supplierPhone: string;
    amount: number;
    paymentMethod: Transaction['paymentMethod'];
    note: string;
    invoiceTx?: Transaction;
  }) => Promise<void>;
  onAdjustSupplierDue?: (params: {
    supplierName: string;
    supplierPhone: string;
    newTotalDue: number;
  }) => Promise<void>;
  onRepeatCustomerOrder?: (tx: Transaction) => void;
  onStartEditInvoice?: (tx: Transaction) => void;
  onOpenInvoicePreview?: (tx: Transaction) => void;
  onDeleteTransaction: (tx: Transaction) => Promise<void>;
  onNavigate?: (
    section: 'dashboard' | 'pos_accounts' | 'inventory' | 'customer_ledger' | 'compare' | 'staff_shop' | 'rx_pad' | 'public_portal',
    subTab?: string,
    scrollTargetId?: string
  ) => void;
  appointments?: ClinicalAppointment[];
  prescriptions?: DigitalPrescription[];
  onSaveAppointment?: (appt: Omit<ClinicalAppointment, 'id' | 'createdAtMs'>) => Promise<void> | void;
  onUpdateAppointmentStatus?: (id: string, status: ClinicalAppointment['status']) => Promise<void> | void;
  onToggleAppointmentPaymentVerified?: (id: string, verified: boolean) => Promise<void> | void;
  onOpenRxPadForPatient?: (params: {
    customerId?: string;
    name: string;
    phone?: string;
    age?: string;
    allergies?: string;
    complaint?: string;
    chamber?: InvoiceSealType;
    repeatPrescription?: DigitalPrescription;
  }) => void;
  initialTab?: 'customer' | 'supplier' | 'appointments';
  initialSupplierKey?: string;
}

export const CustomerLedgerView: React.FC<CustomerLedgerViewProps> = ({
  customers,
  transactions,
  activeStaff,
  supplierPharmacies = [],
  shopName = 'ইকবাল ফার্মেসী',
  onSaveCustomer,
  onDeleteCustomer,
  onCollectDuePayment,
  onPaySupplierDue,
  onAdjustSupplierDue,
  onRepeatCustomerOrder,
  onStartEditInvoice,
  onOpenInvoicePreview,
  onDeleteTransaction,
  onNavigate,
  appointments = [],
  prescriptions = [],
  onSaveAppointment,
  onUpdateAppointmentStatus,
  onToggleAppointmentPaymentVerified,
  onOpenRxPadForPatient,
  initialTab,
  initialSupplierKey,
}) => {
  const [ledgerTab, setLedgerTab] = useState<'customer' | 'supplier' | 'appointments'>(
    initialTab || 'customer'
  );
  const [searchQuery, setSearchQuery] = useState('');
  const deferredSearchQuery = useDeferredValue(searchQuery);
  const [dueFilter, setDueFilter] = useState<'ALL' | 'DUE_ONLY'>('ALL');
  const [selectedCustomerId, setSelectedCustomerId] = useState<string>(
    customers[0]?.id || ''
  );
  const detailPanelRef = useRef<HTMLDivElement | null>(null);

  // Add / Edit Customer Modal
  const [showCustModal, setShowCustModal] = useState(false);
  const [editingCustomer, setEditingCustomer] = useState<Customer | null>(null);
  const [custName, setCustName] = useState('');
  const [custPhone, setCustPhone] = useState('');
  const [custAddress, setCustAddress] = useState('');
  const [custPurchased, setCustPurchased] = useState('0');
  const [custPaid, setCustPaid] = useState('0');
  const [custDue, setCustDue] = useState('0');
  const [custCreditLimit, setCustCreditLimit] = useState('');
  const [custLoyaltyPoints, setCustLoyaltyPoints] = useState('0');
  const [custPricingTier, setCustPricingTier] = useState<'retail' | 'wholesale'>('retail');
  const [custAllergiesStr, setCustAllergiesStr] = useState('');
  const [custChronicStr, setCustChronicStr] = useState('');
  const [custFollowUpDate, setCustFollowUpDate] = useState('');
  const [savingCustomer, setSavingCustomer] = useState(false);

  // Dental treatment inline quick-add state
  const [showDentalForm, setShowDentalForm] = useState(false);
  const [dentalTooth, setDentalTooth] = useState('');
  const [dentalProcedure, setDentalProcedure] = useState('');
  const [dentalNotes, setDentalNotes] = useState('');
  const [dentalNextVisit, setDentalNextVisit] = useState('');
  const [dentalFee, setDentalFee] = useState('');
  const [dentalPaid, setDentalPaid] = useState('');
  const [savingDental, setSavingDental] = useState(false);

  // Clinic Appointment Queue states
  const [apptChamber, setApptChamber] = useState<InvoiceSealType>('dental_care_1');
  const [apptName, setApptName] = useState('');
  const [apptPhone, setApptPhone] = useState('');
  const [apptAge, setApptAge] = useState('');
  const [apptComplaint, setApptComplaint] = useState('');
  const [apptVisitType, setApptVisitType] = useState<'chamber' | 'telehealth'>('chamber');
  const [apptTimeSlot, setApptTimeSlot] = useState('');
  const [apptFilterType, setApptFilterType] = useState<'all' | 'chamber' | 'telehealth'>('all');
  const [savingAppt, setSavingAppt] = useState(false);

  // Patient Test Report Archive states
  const [showReportForm, setShowReportForm] = useState(false);
  const [reportTitle, setReportTitle] = useState('');
  const [reportCategory, setReportCategory] = useState<PatientTestReport['category']>('xray');
  const [reportNotes, setReportNotes] = useState('');
  const [reportImageDataUrl, setReportImageDataUrl] = useState('');
  const [savingReport, setSavingReport] = useState(false);
  const [previewReport, setPreviewReport] = useState<PatientTestReport | null>(null);

  // Collect Due Payment states
  const [collectAmountStr, setCollectAmountStr] = useState('');
  const [collectMethod, setCollectMethod] = useState<Transaction['paymentMethod']>('cash');
  const [collectNote, setCollectNote] = useState('পূর্বের বকেয়া বিল হতে নগদ জমা');
  const [collecting, setCollecting] = useState(false);
  const [collectSuccessMsg, setCollectSuccessMsg] = useState(false);

  // Supplier Payable Ledger states
  const [supSearch, setSupSearch] = useState('');
  const [supFilter, setSupFilter] = useState<'ALL' | 'DUE_ONLY'>('ALL');
  const [supInvoiceFilter, setSupInvoiceFilter] = useState<'ALL' | 'DUE_ONLY'>('ALL');
  const [selectedSupplierKey, setSelectedSupplierKey] = useState<string>(
    initialSupplierKey ? normalizeSupplierPartyName(initialSupplierKey) : ''
  );
  const [supPayAmountStr, setSupPayAmountStr] = useState('');
  const [supPayMethod, setSupPayMethod] = useState<Transaction['paymentMethod']>('cash');
  const [supPayNote, setSupPayNote] = useState('কোম্পানি/সাপ্লায়ার বকেয়া পরিশোধ');
  const [payingSupplier, setPayingSupplier] = useState(false);
  const [supPaySuccessMsg, setSupPaySuccessMsg] = useState('');
  const [editingSupDueKey, setEditingSupDueKey] = useState<string | null>(null);
  const [supDueEditStr, setSupDueEditStr] = useState('');
  const [savingSupDueEdit, setSavingSupDueEdit] = useState(false);

  useEffect(() => {
    if (initialTab) {
      setLedgerTab(initialTab);
    }
  }, [initialTab]);

  useEffect(() => {
    if (initialSupplierKey) {
      setLedgerTab('supplier');
      setSupFilter('ALL');
      setSupInvoiceFilter('ALL');
      setSelectedSupplierKey(normalizeSupplierPartyName(initialSupplierKey));
    }
  }, [initialSupplierKey]);

  const filteredCustomers = useMemo(() => {
    const q = deferredSearchQuery.trim().toLowerCase();
    return customers.filter((c) => {
      if (dueFilter === 'DUE_ONLY' && c.totalDue <= 0) return false;
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        c.phone.toLowerCase().includes(q) ||
        c.address.toLowerCase().includes(q)
      );
    });
  }, [customers, deferredSearchQuery, dueFilter]);

  const activeCustomer = useMemo(() => {
    return (
      customers.find((c) => c.id === selectedCustomerId) ||
      filteredCustomers[0] ||
      customers[0] ||
      null
    );
  }, [customers, selectedCustomerId, filteredCustomers]);

  const customerHistory = useMemo(() => {
    if (!activeCustomer) return [];
    return transactions
      .filter((tx) => {
        if (tx.txType === 'purchase') return false;
        if (getDueTransactionKind(tx, transactions) === 'due_payment') return false;
        return (
          tx.partyId === activeCustomer.id ||
          tx.partyName.toLowerCase() === activeCustomer.name.toLowerCase()
        );
      })
      .sort((a, b) => compareTransactionsByDate(a, b, 'desc'));
  }, [transactions, activeCustomer]);

  const totals = useMemo(() => {
    let totalDueAll = 0;
    let totalPurchasedAll = 0;
    let totalPaidAll = 0;
    let dueCustCount = 0;
    for (const c of customers) {
      totalDueAll += c.totalDue;
      totalPurchasedAll += c.totalPurchased;
      totalPaidAll += c.totalPaid;
      if (c.totalDue > 0) dueCustCount++;
    }
    return { totalDueAll, totalPurchasedAll, totalPaidAll, dueCustCount };
  }, [customers]);

  // Supplier Payable & All Challan computations
  const supplierDueSummaries = useMemo(
    () => getAllSupplierDueSummaries(transactions),
    [transactions]
  );

  const supplierCompanySummaries = useMemo(
    () => getAllSupplierCompanySummaries(transactions),
    [transactions]
  );

  const filteredSuppliers = useMemo(() => {
    const q = supSearch.trim().toLowerCase();
    return supplierCompanySummaries.filter((s) => {
      if (supFilter === 'DUE_ONLY' && s.totalDue <= 0.009) return false;
      if (!q) return true;
      return (
        s.displayName.toLowerCase().includes(q) ||
        s.phone.toLowerCase().includes(q) ||
        s.allPurchaseInvoices.some((inv) => (inv.invoiceNo || '').toLowerCase().includes(q))
      );
    });
  }, [supplierCompanySummaries, supFilter, supSearch]);

  const activeSupplier: SupplierCompanySummary | null = useMemo(() => {
    return (
      supplierCompanySummaries.find((s) => s.normalizedKey === selectedSupplierKey) ||
      filteredSuppliers[0] ||
      supplierCompanySummaries[0] ||
      null
    );
  }, [supplierCompanySummaries, selectedSupplierKey, filteredSuppliers]);

  const supplierPayableTotals = useMemo(() => {
    let totalPayable = 0;
    let unpaidInvoiceCount = 0;
    for (const s of supplierDueSummaries) {
      totalPayable += s.totalDue;
      unpaidInvoiceCount += s.invoiceCount;
    }
    return {
      totalPayable: Number(totalPayable.toFixed(2)),
      supplierCount: supplierDueSummaries.length,
      unpaidInvoiceCount,
    };
  }, [supplierDueSummaries]);

  const supplierPaymentHistory = useMemo(() => {
    if (!activeSupplier) return [];
    const targetNorm = activeSupplier.normalizedKey;
    return transactions
      .filter((tx) => {
        const isPay = getDueTransactionKind(tx, transactions) === 'due_payment';
        const isPurRet = tx.txType === 'purchase_return';
        if (!isPay && !isPurRet) return false;
        const pNorm = normalizeSupplierPartyName(tx.partyName || '');
        return pNorm === targetNorm || (tx.itemsSummary || '').toLowerCase().includes(targetNorm);
      })
      .sort((a, b) => compareTransactionsByDate(a, b, 'desc'));
  }, [transactions, activeSupplier]);

  const vitalsHistory = useMemo(() => {
    if (!activeCustomer) return [];
    return extractPatientVitalsHistory(transactions, activeCustomer.id, activeCustomer.phone);
  }, [transactions, activeCustomer]);

  const waitingAppointmentsCount = useMemo(
    () => appointments.filter((a) => a.status === 'waiting' || a.status === 'in_consultation').length,
    [appointments]
  );

  const openAddCustomerModal = () => {
    setEditingCustomer(null);
    setCustName('');
    setCustPhone('');
    setCustAddress('');
    setCustPurchased('0');
    setCustPaid('0');
    setCustDue('0');
    setCustCreditLimit('');
    setCustLoyaltyPoints('0');
    setCustPricingTier('retail');
    setCustAllergiesStr('');
    setCustChronicStr('');
    setCustFollowUpDate('');
    setShowCustModal(true);
  };

  const openEditCustomerModal = (cust: Customer) => {
    setEditingCustomer(cust);
    setCustName(cust.name);
    setCustPhone(cust.phone);
    setCustAddress(cust.address);
    setCustPurchased(String(cust.totalPurchased));
    setCustPaid(String(cust.totalPaid));
    setCustDue(String(cust.totalDue));
    setCustCreditLimit(cust.creditLimit ? String(cust.creditLimit) : '');
    setCustLoyaltyPoints(String(cust.loyaltyPoints || 0));
    setCustPricingTier(cust.pricingTier || 'retail');
    setCustAllergiesStr((cust.allergies || []).join(', '));
    setCustChronicStr((cust.chronicConditions || []).join(', '));
    setCustFollowUpDate(cust.nextFollowUpDate || '');
    setShowCustModal(true);
  };

  const handleSaveCustomerSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!custName.trim() || !custPhone.trim()) return;
    setSavingCustomer(true);
    try {
      const dueVal = Math.max(0, parseFloat(custDue) || 0);
      const paidVal = Math.max(0, parseFloat(custPaid) || 0);
      const purchasedVal = editingCustomer
        ? Math.max(0, parseFloat(custPurchased) || dueVal + paidVal)
        : dueVal;
      const limitVal = parseFloat(custCreditLimit);
      const loyaltyVal = Math.max(0, parseInt(custLoyaltyPoints, 10) || 0);
      const allergies = custAllergiesStr
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      const chronicConditions = custChronicStr
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);

      await onSaveCustomer(
        {
          name: custName.trim(),
          phone: custPhone.trim(),
          address: custAddress.trim() || 'ঢাকা',
          totalPurchased: purchasedVal,
          totalPaid: paidVal,
          totalDue: dueVal,
          creditLimit: Number.isFinite(limitVal) && limitVal > 0 ? limitVal : undefined,
          loyaltyPoints: loyaltyVal,
          pricingTier: custPricingTier,
          allergies,
          chronicConditions,
          nextFollowUpDate: custFollowUpDate.trim() || undefined,
          dentalRecords: editingCustomer?.dentalRecords,
          testReports: editingCustomer?.testReports,
        },
        editingCustomer?.id
      );
      setShowCustModal(false);
    } finally {
      setSavingCustomer(false);
    }
  };

  const handleSaveDentalRecord = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeCustomer || !dentalProcedure.trim()) return;
    setSavingDental(true);
    try {
      const todayStr = new Date().toISOString().slice(0, 10);
      const feeNum = parseFloat(dentalFee);
      const paidNum = parseFloat(dentalPaid);
      const newRec: DentalClinicalRecord = {
        id: generateSafeId('dental'),
        dateStr: todayStr,
        toothNumber: dentalTooth.trim() || undefined,
        procedure: dentalProcedure.trim(),
        notes: dentalNotes.trim() || undefined,
        nextVisitDate: dentalNextVisit.trim() || undefined,
        feeBdt: Number.isFinite(feeNum) ? feeNum : undefined,
        paidBdt: Number.isFinite(paidNum) ? paidNum : undefined,
      };
      const nextRecords = [newRec, ...(activeCustomer.dentalRecords || [])];
      await onSaveCustomer(
        {
          name: activeCustomer.name,
          phone: activeCustomer.phone,
          address: activeCustomer.address,
          totalPurchased: activeCustomer.totalPurchased,
          totalPaid: activeCustomer.totalPaid,
          totalDue: activeCustomer.totalDue,
          creditLimit: activeCustomer.creditLimit,
          loyaltyPoints: activeCustomer.loyaltyPoints,
          pricingTier: activeCustomer.pricingTier,
          allergies: activeCustomer.allergies,
          chronicConditions: activeCustomer.chronicConditions,
          nextFollowUpDate: dentalNextVisit.trim() || activeCustomer.nextFollowUpDate,
          dentalRecords: nextRecords,
          testReports: activeCustomer.testReports,
        },
        activeCustomer.id
      );
      setDentalTooth('');
      setDentalProcedure('');
      setDentalNotes('');
      setDentalNextVisit('');
      setDentalFee('');
      setDentalPaid('');
      setShowDentalForm(false);
    } finally {
      setSavingDental(false);
    }
  };

  const handleReportFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const maxDim = 1200;
        const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
        const w = Math.max(1, Math.round((img.width || 1) * scale));
        const h = Math.max(1, Math.round((img.height || 1) * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.drawImage(img, 0, 0, w, h);
        setReportImageDataUrl(canvas.toDataURL('image/jpeg', 0.78));
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  };

  const handleSaveReportRecord = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeCustomer || !reportTitle.trim() || !reportImageDataUrl) return;
    setSavingReport(true);
    try {
      const newReport: PatientTestReport = {
        id: generateSafeId('rpt'),
        dateStr: new Date().toISOString().slice(0, 10),
        title: reportTitle.trim(),
        category: reportCategory,
        imageDataUrl: reportImageDataUrl,
        notes: reportNotes.trim() || undefined,
        createdAtMs: Date.now(),
      };
      const nextReports = [newReport, ...(activeCustomer.testReports || [])];
      await onSaveCustomer(
        {
          name: activeCustomer.name,
          phone: activeCustomer.phone,
          address: activeCustomer.address,
          totalPurchased: activeCustomer.totalPurchased,
          totalPaid: activeCustomer.totalPaid,
          totalDue: activeCustomer.totalDue,
          creditLimit: activeCustomer.creditLimit,
          loyaltyPoints: activeCustomer.loyaltyPoints,
          pricingTier: activeCustomer.pricingTier,
          allergies: activeCustomer.allergies,
          chronicConditions: activeCustomer.chronicConditions,
          nextFollowUpDate: activeCustomer.nextFollowUpDate,
          dentalRecords: activeCustomer.dentalRecords,
          testReports: nextReports,
        },
        activeCustomer.id
      );
      setReportTitle('');
      setReportNotes('');
      setReportImageDataUrl('');
      setShowReportForm(false);
    } finally {
      setSavingReport(false);
    }
  };

  const handleDeleteReportRecord = async (reportId: string) => {
    if (!activeCustomer) return;
    const nextReports = (activeCustomer.testReports || []).filter((r) => r.id !== reportId);
    await onSaveCustomer(
      {
        name: activeCustomer.name,
        phone: activeCustomer.phone,
        address: activeCustomer.address,
        totalPurchased: activeCustomer.totalPurchased,
        totalPaid: activeCustomer.totalPaid,
        totalDue: activeCustomer.totalDue,
        creditLimit: activeCustomer.creditLimit,
        loyaltyPoints: activeCustomer.loyaltyPoints,
        pricingTier: activeCustomer.pricingTier,
        allergies: activeCustomer.allergies,
        chronicConditions: activeCustomer.chronicConditions,
        nextFollowUpDate: activeCustomer.nextFollowUpDate,
        dentalRecords: activeCustomer.dentalRecords,
        testReports: nextReports,
      },
      activeCustomer.id
    );
  };

  const activeCustomerPrescriptions = useMemo(() => {
    if (!activeCustomer) return [];
    const custDigits = (activeCustomer.phone || '').replace(/[^0-9]/g, '').slice(-10);
    return prescriptions
      .filter((p) => {
        if (p.customerId && p.customerId === activeCustomer.id) return true;
        if (custDigits && (p.patientPhone || '').replace(/[^0-9]/g, '').slice(-10) === custDigits) return true;
        return false;
      })
      .sort((a, b) => b.updatedAtMs - a.updatedAtMs);
  }, [activeCustomer, prescriptions]);

  const queueSummaries = useMemo(() => computeQueueSummaries(appointments), [appointments]);

  const filteredAppointments = useMemo(() => {
    if (apptFilterType === 'all') return appointments;
    return appointments.filter((a) => (a.visitType || 'chamber') === apptFilterType);
  }, [appointments, apptFilterType]);

  const handleCallNextSerial = (chamber: InvoiceSealType) => {
    if (!onUpdateAppointmentStatus) return;
    const todayStr = new Date().toISOString().slice(0, 10);
    const todays = appointments
      .filter((a) => a.chamber === chamber && a.dateStr === todayStr)
      .sort((a, b) => a.serialNo - b.serialNo);
    const currentIn = todays.find((a) => a.status === 'in_consultation');
    const nextWaiting = todays.find((a) => a.status === 'waiting');
    if (currentIn) onUpdateAppointmentStatus(currentIn.id, 'completed');
    if (nextWaiting) onUpdateAppointmentStatus(nextWaiting.id, 'in_consultation');
  };

  const handleCreateAppointmentSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onSaveAppointment || !apptName.trim() || !apptPhone.trim()) return;
    setSavingAppt(true);
    try {
      const todayStr = new Date().toISOString().slice(0, 10);
      const maxSerial = appointments
        .filter((a) => a.dateStr === todayStr && a.chamber === apptChamber)
        .reduce((mx, a) => Math.max(mx, a.serialNo), 0);
      await onSaveAppointment({
        serialNo: maxSerial + 1,
        dateStr: todayStr,
        chamber: apptChamber,
        patientName: apptName.trim(),
        patientPhone: apptPhone.trim(),
        patientAge: apptAge.trim() || undefined,
        complaint: apptComplaint.trim() || undefined,
        status: 'waiting',
        visitType: apptVisitType,
        telehealthMethod: apptVisitType === 'telehealth' ? 'whatsapp' : undefined,
        timeSlot: apptTimeSlot.trim() || undefined,
        source: 'staff',
      });
      setApptName('');
      setApptPhone('');
      setApptAge('');
      setApptComplaint('');
      setApptTimeSlot('');
    } finally {
      setSavingAppt(false);
    }
  };

  const handleDueCollectionSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeCustomer) return;
    const amt = parseFloat(collectAmountStr);
    if (Number.isNaN(amt) || amt <= 0) return;
    setCollecting(true);
    try {
      await onCollectDuePayment({
        customer: activeCustomer,
        amount: Math.min(activeCustomer.totalDue, amt),
        paymentMethod: collectMethod,
        note: collectNote.trim() || 'পূর্বের বকেয়া বিল হতে আদায়',
      });
      setCollectAmountStr('');
      setCollectSuccessMsg(true);
      setTimeout(() => setCollectSuccessMsg(false), 2000);
    } finally {
      setCollecting(false);
    }
  };

  const handleSupplierPaySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeSupplier || !onPaySupplierDue) return;
    const amt = parseFloat(supPayAmountStr);
    if (Number.isNaN(amt) || amt <= 0) return;
    setPayingSupplier(true);
    try {
      await onPaySupplierDue({
        supplierName: activeSupplier.displayName,
        supplierPhone: activeSupplier.phone || 'কোম্পানি ডিপো',
        amount: Math.min(activeSupplier.totalDue, amt),
        paymentMethod: supPayMethod,
        note: supPayNote.trim() || `${activeSupplier.displayName} বকেয়া পরিশোধ`,
        invoiceTx: activeSupplier.invoices[0],
      });
      setSupPayAmountStr('');
      setSupPaySuccessMsg(
        `৳${formatCleanMoney(Math.min(activeSupplier.totalDue, amt))} পরিশোধ সম্পন্ন হয়েছে!`
      );
      setTimeout(() => setSupPaySuccessMsg(''), 3000);
    } finally {
      setPayingSupplier(false);
    }
  };

  const handleSaveSupplierDueEdit = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!activeSupplier || !onAdjustSupplierDue || savingSupDueEdit) return;
    const parsed = parseFloat(supDueEditStr);
    if (Number.isNaN(parsed) || parsed < 0) return;
    const targetDue = Number(parsed.toFixed(2));
    if (Math.abs(targetDue - activeSupplier.totalDue) < 0.005) {
      setEditingSupDueKey(null);
      return;
    }
    setSavingSupDueEdit(true);
    try {
      await onAdjustSupplierDue({
        supplierName: activeSupplier.displayName,
        supplierPhone: activeSupplier.phone || 'কোম্পানি ডিপো',
        newTotalDue: targetDue,
      });
      setEditingSupDueKey(null);
      setSupPayAmountStr('');
      setSupPaySuccessMsg(
        `মোট প্রদেয় বিল আপডেট হয়েছে: ৳${formatCleanMoney(targetDue)}`
      );
      setTimeout(() => setSupPaySuccessMsg(''), 3000);
    } finally {
      setSavingSupDueEdit(false);
    }
  };

  const activeCustomerDueWaHref = useMemo(() => {
    if (!activeCustomer) return '';
    const digits = formatWhatsAppPhoneDigits(activeCustomer.phone);
    if (!digits) return '';
    const msg = [
      `আসসালামু আলাইকুম ${activeCustomer.name},`,
      `*${shopName}*-এ আপনার বর্তমান বকেয়া: *৳${formatCleanMoney(activeCustomer.totalDue)}*।`,
      `সুবিধামতো সময়ে বকেয়া পরিশোধ করার জন্য অনুরোধ করা হলো। ধন্যবাদ!`,
    ].join('\n');
    return getWhatsAppChatHref(digits, msg);
  }, [activeCustomer, shopName]);

  const activeCustomerRefillWaHref = useMemo(() => {
    if (!activeCustomer) return '';
    const digits = formatWhatsAppPhoneDigits(activeCustomer.phone);
    if (!digits) return '';
    const lastSale = customerHistory.find((t) => t.txType === 'sale');
    const msg = [
      `আসসালামু আলাইকুম ${activeCustomer.name},`,
      `*${shopName}* থেকে নিয়মিত ওষুধ রিফিল স্মরণিকা।`,
      lastSale
        ? `আপনার পূর্ববর্তী ইনভয়েস (${lastSale.invoiceNo}, তারিখ: ${lastSale.dateStr}) এর নিয়মিত ওষুধ শেষ হয়ে গেলে জানাবেন—আমরা হোম ডেলিভারি বা প্রস্তুত করে রাখব।`
        : `আপনার প্রয়োজনীয় ওষুধের অর্ডার করতে এই নম্বরে রিপ্লাই দিন।`,
    ].join('\n');
    return getWhatsAppChatHref(digits, msg);
  }, [activeCustomer, customerHistory, shopName]);

  const activeCustomerFollowUpWaHref = useMemo(() => {
    if (!activeCustomer?.nextFollowUpDate) return '';
    const digits = formatWhatsAppPhoneDigits(activeCustomer.phone);
    if (!digits) return '';
    const msg = [
      `আসসালামু আলাইকুম ${activeCustomer.name},`,
      `*${shopName}* ডেন্টাল ও ক্লিনিক থেকে ফলো-আপ রিমাইন্ডার।`,
      `আপনার পরবর্তী চেকআপ / ভিজিটের নির্ধারিত তারিখ: *${activeCustomer.nextFollowUpDate}*।`,
      `সময়মতো আসার জন্য অনুরোধ করা হলো। সিরিয়ালের জন্য রিপ্লাই দিন।`,
    ].join('\n');
    return getWhatsAppChatHref(digits, msg);
  }, [activeCustomer, shopName]);

  return (
    <div className="space-y-5 text-emerald-50">
      {/* Top Mode Switcher: Customer Receivable vs Supplier Payable vs Clinic Appointments + CSV Export */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-[#112620] border border-emerald-800/50 rounded-2xl p-3">
        <div className="inline-flex flex-wrap items-center gap-1 bg-[#0A1915] border border-emerald-800/60 p-1 rounded-xl">
          <button
            type="button"
            onClick={() => setLedgerTab('customer')}
            className={`px-3.5 py-2 text-xs font-bold rounded-lg transition-colors cursor-pointer flex items-center gap-1.5 ${
              ledgerTab === 'customer'
                ? 'bg-[#24CFA4] text-[#042A21]'
                : 'text-emerald-200/80 hover:text-white'
            }`}
          >
            <BookOpen className="w-3.5 h-3.5" />
            <span>ক্রেতার বাকি খাতা ({totals.dueCustCount})</span>
          </button>
          <button
            type="button"
            onClick={() => setLedgerTab('supplier')}
            className={`px-3.5 py-2 text-xs font-bold rounded-lg transition-colors cursor-pointer flex items-center gap-1.5 ${
              ledgerTab === 'supplier'
                ? 'bg-[#24CFA4] text-[#042A21]'
                : 'text-emerald-200/80 hover:text-white'
            }`}
          >
            <Building2 className="w-3.5 h-3.5" />
            <span>সাপ্লায়ার বাকি খাতা ({supplierPayableTotals.supplierCount})</span>
          </button>
          <button
            type="button"
            onClick={() => setLedgerTab('appointments')}
            className={`px-3.5 py-2 text-xs font-bold rounded-lg transition-colors cursor-pointer flex items-center gap-1.5 ${
              ledgerTab === 'appointments'
                ? 'bg-[#24CFA4] text-[#042A21]'
                : 'text-emerald-200/80 hover:text-white'
            }`}
          >
            <Stethoscope className="w-3.5 h-3.5" />
            <span>ক্লিনিক সিরিয়াল ({waitingAppointmentsCount})</span>
          </button>
        </div>

        <button
          type="button"
          onClick={() =>
            ledgerTab === 'supplier'
              ? exportSupplierDueCsv(supplierDueSummaries)
              : exportCustomerDueCsv(customers)
          }
          className="px-3.5 py-2 text-xs font-bold text-[#45EBBE] bg-[#153D32] hover:bg-[#1B4E40] border border-emerald-700/60 rounded-xl flex items-center gap-1.5 cursor-pointer transition-colors"
        >
          <Download className="w-3.5 h-3.5" />
          <span>Excel CSV ডাউনলোড</span>
        </button>
      </div>

      {ledgerTab === 'appointments' ? (
        <div className="space-y-4">
          {/* Live Running Serial Board */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {queueSummaries.map((q) => (
              <div
                key={q.chamber}
                className="bg-[#112620] border border-emerald-800/50 rounded-2xl p-4 flex items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <div className="text-xs font-bold text-white truncate">{CHAMBER_META[q.chamber].shortLabel}</div>
                  <div className="text-[11px] text-emerald-200/70 font-mono">
                    অপেক্ষমান: {q.waitingCount} · সম্পন্ন: {q.completedCount}
                    {q.telehealthCount > 0 ? ` · অনলাইন: ${q.telehealthCount}` : ''}
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <div className="text-right">
                    <div className="text-[10px] text-emerald-300/70">চলমান</div>
                    <div className="text-xl font-black font-mono tabular-nums text-[#45EBBE] leading-none">
                      #{q.runningSerial}
                    </div>
                  </div>
                  {onUpdateAppointmentStatus && q.waitingCount > 0 && (
                    <button
                      type="button"
                      onClick={() => handleCallNextSerial(q.chamber)}
                      className="px-2.5 py-2 rounded-xl bg-[#24CFA4] hover:bg-[#1EC097] text-[#042A21] text-[11px] font-extrabold whitespace-nowrap cursor-pointer"
                    >
                      পরবর্তী
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* New Appointment Form */}
          <div className="lg:col-span-5 bg-[#112620] border border-emerald-800/50 rounded-2xl p-5 space-y-4">
            <div>
              <h2 className="text-base font-bold text-white flex items-center gap-2">
                <CalendarClock className="w-4 h-4 text-[#45EBBE]" />
                নতুন রোগীর ক্লিনিক / টেলিহেলথ সিরিয়াল
              </h2>
              <p className="text-xs text-emerald-200/70 mt-0.5">
                চেম্বার ভিত্তিক রোগীর সিরিয়াল ও অনলাইন ভিডিও কনসালটেশন পরিচালনা করুন
              </p>
            </div>
            <form onSubmit={handleCreateAppointmentSubmit} className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setApptVisitType('chamber')}
                  className={`py-2 rounded-xl font-bold border cursor-pointer ${
                    apptVisitType === 'chamber'
                      ? 'bg-[#24CFA4] text-[#042A21] border-[#24CFA4]'
                      : 'bg-[#0A1915] text-emerald-200 border-emerald-800/70'
                  }`}
                >
                  চেম্বার ভিজিট
                </button>
                <button
                  type="button"
                  onClick={() => setApptVisitType('telehealth')}
                  className={`py-2 rounded-xl font-bold border inline-flex items-center justify-center gap-1 cursor-pointer ${
                    apptVisitType === 'telehealth'
                      ? 'bg-sky-500 text-white border-sky-400'
                      : 'bg-[#0A1915] text-emerald-200 border-emerald-800/70'
                  }`}
                >
                  <Video className="w-3.5 h-3.5" />
                  <span>টেলিহেলথ (অনলাইন)</span>
                </button>
              </div>
              <div>
                <label className="block font-semibold text-emerald-200/80 mb-1">চেম্বার নির্বাচন *</label>
                <select
                  value={apptChamber}
                  onChange={(e) => setApptChamber(e.target.value as InvoiceSealType)}
                  className="w-full px-3 py-2 bg-[#0A1915] border border-emerald-800/70 text-white rounded-xl focus:border-[#24CFA4] focus:outline-none"
                >
                  <option value="dental_care_1">ইকবাল ডেন্টাল কেয়ার-১ (নতুনহাট)</option>
                  <option value="dental_care_2">ইকবাল ডেন্টাল কেয়ার-২ (ওদারহাট)</option>
                  <option value="iqbal_pharmacy">ইকবাল ফার্মেসী কনসালটেশন</option>
                </select>
              </div>
              <div>
                <label className="block font-semibold text-emerald-200/80 mb-1">রোগীর নাম *</label>
                <input
                  type="text"
                  required
                  value={apptName}
                  onChange={(e) => setApptName(e.target.value)}
                  placeholder="রোগীর পূর্ণ নাম"
                  className="w-full px-3 py-2 bg-[#0A1915] border border-emerald-800/70 text-white rounded-xl focus:border-[#24CFA4] focus:outline-none"
                />
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block font-semibold text-emerald-200/80 mb-1">মোবাইল *</label>
                  <input
                    type="text"
                    required
                    value={apptPhone}
                    onChange={(e) => setApptPhone(e.target.value)}
                    placeholder="017XXXXXXXX"
                    className="w-full px-3 py-2 bg-[#0A1915] border border-emerald-800/70 text-white rounded-xl font-mono focus:border-[#24CFA4] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-emerald-200/80 mb-1">বয়স</label>
                  <input
                    type="text"
                    value={apptAge}
                    onChange={(e) => setApptAge(e.target.value)}
                    placeholder="যেমন: ৩২ বছর"
                    className="w-full px-3 py-2 bg-[#0A1915] border border-emerald-800/70 text-white rounded-xl focus:border-[#24CFA4] focus:outline-none"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block font-semibold text-emerald-200/80 mb-1">সমস্যা / বিবরণ</label>
                  <input
                    type="text"
                    value={apptComplaint}
                    onChange={(e) => setApptComplaint(e.target.value)}
                    placeholder="দাঁতে ব্যথা, স্কেলিং..."
                    className="w-full px-3 py-2 bg-[#0A1915] border border-emerald-800/70 text-white rounded-xl focus:border-[#24CFA4] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-emerald-200/80 mb-1">সময় স্লট</label>
                  <input
                    type="text"
                    value={apptTimeSlot}
                    onChange={(e) => setApptTimeSlot(e.target.value)}
                    placeholder="যেমন: বিকাল ৫টা"
                    className="w-full px-3 py-2 bg-[#0A1915] border border-emerald-800/70 text-white rounded-xl focus:border-[#24CFA4] focus:outline-none"
                  />
                </div>
              </div>
              <button
                type="submit"
                disabled={savingAppt || !onSaveAppointment}
                className="w-full py-2.5 bg-[#24CFA4] hover:bg-[#1EC097] text-[#042A21] font-extrabold rounded-xl flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Plus className="w-4 h-4" />
                <span>{savingAppt ? 'যুক্ত হচ্ছে...' : 'সিরিয়াল যুক্ত করুন'}</span>
              </button>
            </form>
          </div>

          {/* Appointment Queue List */}
          <div className="lg:col-span-7 bg-[#112620] border border-emerald-800/50 rounded-2xl overflow-hidden">
            <div className="p-4 border-b border-emerald-800/50 bg-[#0E241E] flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-white">আজকের ও চলমান সিরিয়াল তালিকা ({filteredAppointments.length}টি)</h3>
              <div className="inline-flex rounded-lg bg-[#0A1915] border border-emerald-800/60 p-0.5 text-[11px]">
                {(
                  [
                    { id: 'all', label: 'সকল' },
                    { id: 'chamber', label: 'চেম্বার' },
                    { id: 'telehealth', label: 'টেলিহেলথ' },
                  ] as const
                ).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setApptFilterType(f.id)}
                    className={`px-2.5 py-1 rounded-md font-bold cursor-pointer ${
                      apptFilterType === f.id
                        ? 'bg-[#24CFA4] text-[#042A21]'
                        : 'text-emerald-200/75 hover:text-white'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>
            <div className="divide-y divide-emerald-800/40 max-h-[560px] overflow-y-auto">
              {filteredAppointments.length === 0 ? (
                <div className="py-12 text-center text-xs text-emerald-200/60">
                  এখনো কোনো ক্লিনিক সিরিয়াল নেওয়া হয়নি।
                </div>
              ) : (
                filteredAppointments.map((appt) => (
                  <div key={appt.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="px-2 py-0.5 rounded-lg bg-[#24CFA4] text-[#042A21] font-mono text-xs font-extrabold">
                          #{appt.serialNo}
                        </span>
                        <span className="font-bold text-sm text-white">{appt.patientName}</span>
                        {appt.patientAge && (
                          <span className="text-xs text-emerald-200/70">({appt.patientAge})</span>
                        )}
                        <span className="px-2 py-0.5 rounded bg-[#0A1915] border border-emerald-800/60 text-[10px] text-[#45EBBE]">
                          {CHAMBER_META[appt.chamber].shortLabel}
                        </span>
                        {appt.visitType === 'telehealth' && (
                          <span className="px-2 py-0.5 rounded bg-sky-950/80 border border-sky-700/60 text-[10px] font-bold text-sky-200 inline-flex items-center gap-1">
                            <Video className="w-3 h-3" />
                            <span>টেলিহেলথ</span>
                          </span>
                        )}
                        {appt.source === 'online' && (
                          <span className="px-1.5 py-0.5 rounded bg-emerald-950 border border-emerald-700/60 text-[10px] font-bold text-emerald-300">
                            অনলাইন বুকিং
                          </span>
                        )}
                      </div>
                      <div className="text-xs font-mono text-emerald-200/75">
                        {appt.patientPhone} · {appt.dateStr}
                        {appt.timeSlot ? ` · ${appt.timeSlot}` : ''}
                        {appt.complaint ? ` · ${appt.complaint}` : ''}
                      </div>
                      {appt.paymentTxId && (
                        <div className="flex items-center gap-2 text-[11px] flex-wrap">
                          <span className="font-mono text-amber-300">
                            {appt.paymentMethod?.toUpperCase() || 'BKASH'} TxID: {appt.paymentTxId}
                          </span>
                          {onToggleAppointmentPaymentVerified && (
                            <button
                              type="button"
                              onClick={() =>
                                onToggleAppointmentPaymentVerified(appt.id, !appt.paymentVerified)
                              }
                              className={`px-2 py-0.5 rounded font-bold cursor-pointer border ${
                                appt.paymentVerified
                                  ? 'bg-emerald-900/80 border-emerald-500 text-emerald-200'
                                  : 'bg-amber-950/70 border-amber-600/60 text-amber-200'
                              }`}
                            >
                              {appt.paymentVerified ? '✓ পেমেন্ট নিশ্চিত' : 'ভেরিফাই করুন'}
                            </button>
                          )}
                        </div>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      {onOpenRxPadForPatient && (
                        <button
                          type="button"
                          onClick={() =>
                            onOpenRxPadForPatient({
                              name: appt.patientName,
                              phone: appt.patientPhone,
                              age: appt.patientAge,
                              complaint: appt.complaint,
                              chamber: appt.chamber,
                            })
                          }
                          className="px-2 py-1 rounded-lg bg-[#153D32] hover:bg-[#1B4E40] border border-emerald-700/60 text-[#45EBBE] text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                        >
                          <FilePlus2 className="w-3 h-3" />
                          <span>Rx লিখুন</span>
                        </button>
                      )}
                      {appt.visitType === 'telehealth' && (
                        <a
                          href={
                            appt.meetingLink ||
                            buildTelehealthMeetLink(
                              appt.telehealthMethod,
                              appt.patientPhone,
                              appt.patientName,
                              appt.serialNo
                            )
                          }
                          target="_blank"
                          rel="noopener noreferrer"
                          className="px-2 py-1 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-[11px] font-bold inline-flex items-center gap-1"
                        >
                          <Video className="w-3 h-3" />
                          <span>কল শুরু</span>
                        </a>
                      )}
                      {(() => {
                        const apptDigits = formatWhatsAppPhoneDigits(appt.patientPhone);
                        if (!apptDigits) return null;
                        const chamberLabel = CHAMBER_META[appt.chamber].label || shopName;
                        const apptMsg = `আসসালামু আলাইকুম ${appt.patientName}, *${chamberLabel}*-এ আপনার সিরিয়াল নং #${appt.serialNo} (${appt.dateStr}) নিশ্চিত রয়েছে।`;
                        return (
                          <a
                            href={getWhatsAppChatHref(apptDigits, apptMsg)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="px-2 py-1 rounded-lg bg-[#25D366] hover:bg-[#1ebe5d] text-white text-[11px] font-bold inline-flex items-center gap-1"
                            title="WhatsApp-এ সিরিয়াল রিমাইন্ডার পাঠান"
                          >
                            <MessageCircle className="w-3 h-3" />
                            <span>WhatsApp</span>
                          </a>
                        );
                      })()}
                      {onUpdateAppointmentStatus && (
                        <>
                          {(
                            [
                              { id: 'waiting', label: 'অপেক্ষমান' },
                              { id: 'in_consultation', label: 'ভেতরে' },
                              { id: 'completed', label: 'সম্পন্ন' },
                              { id: 'cancelled', label: 'বাতিল' },
                            ] as const
                          ).map((st) => (
                            <button
                              key={st.id}
                              type="button"
                              onClick={() => onUpdateAppointmentStatus(appt.id, st.id)}
                              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer border transition-colors ${
                                appt.status === st.id
                                  ? st.id === 'completed'
                                    ? 'bg-[#24CFA4] text-[#042A21] border-[#24CFA4]'
                                    : st.id === 'in_consultation'
                                    ? 'bg-sky-500 text-white border-sky-400'
                                    : st.id === 'cancelled'
                                    ? 'bg-rose-600 text-white border-rose-500'
                                    : 'bg-amber-400 text-[#042A21] border-amber-300'
                                  : 'bg-[#0A1915] text-emerald-200/75 border-emerald-800/60 hover:text-white'
                              }`}
                            >
                              {st.label}
                            </button>
                          ))}
                        </>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
          </div>
        </div>
      ) : ledgerTab === 'supplier' ? (
        <div className="space-y-5">
          {/* Supplier Quick Hub Navigation */}
          {onNavigate && (
            <div className="bg-[#112620] border border-emerald-800/50 rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="text-emerald-200/80 font-medium">
                সাপ্লায়ার ব্যবস্থাপনা, কোম্পানি-ভিত্তিক ক্রয় ফোল্ডার ও নতুন ক্রয় দ্রুত খুলুন:
              </span>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => onNavigate('pos_accounts', 'purchase_entry')}
                  className="px-3 py-1.5 bg-[#24CFA4] hover:bg-[#1EC097] text-[#042A21] font-extrabold rounded-lg cursor-pointer inline-flex items-center gap-1"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>নতুন ক্রয় ও ফোল্ডার</span>
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('staff_shop')}
                  className="px-3 py-1.5 bg-[#0E241E] hover:bg-[#153D32] text-[#45EBBE] border border-emerald-700/60 font-bold rounded-lg cursor-pointer inline-flex items-center gap-1"
                >
                  <Building2 className="w-3.5 h-3.5" />
                  <span>সাপ্লায়ার ফার্মেসী তালিকা</span>
                </button>
              </div>
            </div>
          )}

          {/* Supplier Payable Summary Strip */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4">
            <div className="bg-[#112620] border border-emerald-800/50 rounded-2xl p-4">
              <div className="text-xs text-emerald-200/70">বাকি থাকা কোম্পানি / ফার্মেসী</div>
              <div className="text-2xl font-bold font-mono tabular-nums text-white mt-1">
                {supplierPayableTotals.supplierCount}টি প্রতিষ্ঠান
              </div>
            </div>
            <div className="bg-[#112620] border border-emerald-800/50 rounded-2xl p-4">
              <div className="text-xs text-emerald-200/70">অপরিশোধিত ক্রয় চালান</div>
              <div className="text-2xl font-bold font-mono tabular-nums text-amber-300 mt-1">
                {supplierPayableTotals.unpaidInvoiceCount}টি চালান
              </div>
            </div>
            <div className="bg-[#112620] border border-emerald-800/50 rounded-2xl p-4">
              <div className="text-xs text-emerald-200/70">মোট সাপ্লায়ার বাকি (Payable)</div>
              <div className="text-2xl font-bold font-mono tabular-nums text-rose-400 mt-1">
                ৳{supplierPayableTotals.totalPayable.toLocaleString('en-BD', { minimumFractionDigits: 2 })}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            {/* Left 5 Cols: Supplier List */}
            <div className="lg:col-span-5 bg-[#112620] border border-emerald-800/50 rounded-2xl overflow-hidden">
              <div className="p-4 border-b border-emerald-800/50 bg-[#0E241E] space-y-2.5">
                <h2 className="text-sm font-bold text-white">সাপ্লায়ার ও কোম্পানি তালিকা</h2>
                <div className="relative">
                  <Search className="w-4 h-4 text-emerald-400/60 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={supSearch}
                    onChange={(e) => setSupSearch(e.target.value)}
                    placeholder="কোম্পানি, ডিপো বা চালান নং খুঁজুন..."
                    className="w-full pl-9 pr-8 py-2 text-xs bg-[#0A1915] text-white border border-emerald-800/60 rounded-xl focus:border-[#24CFA4] focus:outline-none"
                  />
                  {supSearch && (
                    <button
                      type="button"
                      onClick={() => setSupSearch('')}
                      className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-emerald-300/60 hover:text-white rounded-full cursor-pointer"
                      aria-label="সার্চ মুছে ফেলুন"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
                <div className="flex items-center gap-1 bg-[#0A1915] border border-emerald-800/50 p-1 rounded-xl">
                  <button
                    type="button"
                    onClick={() => setSupFilter('ALL')}
                    className={`flex-1 py-1.5 text-xs font-bold rounded-lg transition-colors cursor-pointer ${
                      supFilter === 'ALL'
                        ? 'bg-[#24CFA4] text-[#042A21]'
                        : 'text-emerald-200/70 hover:text-white'
                    }`}
                  >
                    সকল কোম্পানি ({supplierCompanySummaries.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setSupFilter('DUE_ONLY')}
                    className={`flex-1 py-1.5 text-xs font-bold rounded-lg transition-colors cursor-pointer ${
                      supFilter === 'DUE_ONLY'
                        ? 'bg-rose-600 text-white'
                        : 'text-emerald-200/70 hover:text-white'
                    }`}
                  >
                    বকেয়া আছে ({supplierPayableTotals.supplierCount})
                  </button>
                </div>
              </div>
              <div className="divide-y divide-emerald-800/40 max-h-[500px] overflow-y-auto">
                {filteredSuppliers.length === 0 ? (
                  <div className="py-12 px-4 text-center text-xs text-emerald-200/60">
                    {supFilter === 'DUE_ONLY'
                      ? 'কোনো অপরিশোধিত সাপ্লায়ার বাকি নেই।'
                      : 'কোনো সাপ্লায়ার বা ক্রয় চালান পাওয়া যায়নি।'}
                  </div>
                ) : (
                  filteredSuppliers.map((sup) => {
                    const isSel = activeSupplier?.normalizedKey === sup.normalizedKey;
                    return (
                      <div
                        key={sup.normalizedKey}
                        onClick={() => setSelectedSupplierKey(sup.normalizedKey)}
                        className={`p-4 cursor-pointer transition-colors ${
                          isSel ? 'bg-[#153D32] border-l-2 border-[#24CFA4]' : 'hover:bg-[#0E241E]'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="font-bold text-sm text-white truncate">{sup.displayName}</div>
                            <div className="text-xs font-mono text-emerald-300/75 mt-0.5">
                              {sup.phone || 'ফোন যুক্ত নেই'} · মোট {sup.totalInvoiceCount}টি চালান
                              {sup.unpaidInvoiceCount > 0 ? ` (${sup.unpaidInvoiceCount}টি বাকি)` : ''}
                            </div>
                          </div>
                          <div className="text-right font-mono tabular-nums shrink-0">
                            {sup.totalDue > 0.009 ? (
                              <>
                                <div className="text-[11px] font-sans text-emerald-200/60">প্রদেয় বাকি</div>
                                <div className="text-sm font-bold text-rose-400">
                                  ৳{formatCleanMoney(sup.totalDue)}
                                </div>
                              </>
                            ) : (
                              <>
                                <div className="text-[10.5px] font-sans text-[#45EBBE]">পরিশোধিত</div>
                                <div className="text-xs font-semibold text-emerald-200/75">
                                  ৳{formatCleanMoney(sup.totalPurchaseBill)}
                                </div>
                              </>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>

            {/* Right 7 Cols: Supplier Detail, All Challans & Pay Due */}
            <div className="lg:col-span-7 bg-[#112620] border border-emerald-800/50 rounded-2xl overflow-hidden">
              {activeSupplier ? (() => {
                const matchedSup = findMatchingSupplierPharmacy(
                  supplierPharmacies,
                  activeSupplier.displayName || activeSupplier.phone
                );
                const waPhone = matchedSup?.whatsappNumber || matchedSup?.phone || activeSupplier.phone;
                const waDigits = formatWhatsAppPhoneDigits(waPhone);
                const waMsg = [
                  `*${shopName}* — সাপ্লায়ার বকেয়া বিবরণী`,
                  `প্রতিষ্ঠান: ${activeSupplier.displayName}`,
                  `বর্তমান বকেয়া: ৳${formatCleanMoney(activeSupplier.totalDue)} (${activeSupplier.unpaidInvoiceCount}টি চালান)`,
                ].join('\n');

                const displayedInvoices =
                  supInvoiceFilter === 'DUE_ONLY'
                    ? activeSupplier.invoices
                    : activeSupplier.allPurchaseInvoices;

                return (
                  <div>
                    <div className="p-5 border-b border-emerald-800/50 bg-[#0E241E] space-y-4">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div>
                          <div className="text-xs font-semibold text-[#45EBBE]">সাপ্লায়ার পেয়্যাবল (Payable) খাতা</div>
                          <h2 className="text-xl font-bold text-white mt-0.5">{activeSupplier.displayName}</h2>
                          <div className="text-xs text-emerald-200/75 mt-0.5 font-mono">
                            {waPhone || 'ফোন নম্বর যুক্ত নেই'} · মোট {activeSupplier.totalInvoiceCount}টি চালান ({activeSupplier.unpaidInvoiceCount}টি বকেয়া) · মোট ক্রয় ৳{formatCleanMoney(activeSupplier.totalPurchaseBill)}
                          </div>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          {editingSupDueKey === activeSupplier.normalizedKey && onAdjustSupplierDue ? (
                            <form
                              onSubmit={handleSaveSupplierDueEdit}
                              className="px-3 py-2 bg-[#0A1915] border border-[#24CFA4] rounded-xl space-y-1.5"
                            >
                              <div className="text-[10px] font-sans font-semibold text-[#45EBBE]">
                                মোট প্রদেয় বিল পরিবর্তন (কমানো/বাড়ানো)
                              </div>
                              <div className="flex items-center gap-1.5">
                                <span className="text-xs font-mono text-emerald-200/80">৳</span>
                                <input
                                  type="number"
                                  step="any"
                                  min="0"
                                  inputMode="decimal"
                                  autoFocus
                                  required
                                  value={supDueEditStr}
                                  onChange={(e) => setSupDueEditStr(e.target.value)}
                                  onKeyDown={(e) => {
                                    if (e.key === 'Escape') {
                                      e.preventDefault();
                                      setEditingSupDueKey(null);
                                    }
                                  }}
                                  className="w-28 px-2 py-1 text-sm font-mono font-extrabold tabular-nums bg-[#112620] text-white border border-emerald-700/70 rounded-lg focus:border-[#24CFA4] focus:outline-none"
                                />
                                <button
                                  type="submit"
                                  disabled={savingSupDueEdit}
                                  title="সংরক্ষণ করুন"
                                  className="p-1.5 bg-[#24CFA4] hover:bg-[#1EC097] text-[#042A21] rounded-lg cursor-pointer disabled:opacity-50"
                                >
                                  <Check className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setEditingSupDueKey(null)}
                                  title="বাতিল করুন"
                                  className="p-1.5 bg-[#153D32] hover:bg-rose-900/60 text-emerald-200 hover:text-rose-200 rounded-lg cursor-pointer"
                                >
                                  <X className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </form>
                          ) : (
                            <button
                              type="button"
                              disabled={!onAdjustSupplierDue}
                              onClick={() => {
                                if (!onAdjustSupplierDue) return;
                                setSupDueEditStr(String(activeSupplier.totalDue));
                                setEditingSupDueKey(activeSupplier.normalizedKey);
                              }}
                              title={
                                onAdjustSupplierDue
                                  ? 'ক্লিক করে মোট প্রদেয় বিল এডিট (কমানো/বাড়ানো) করুন'
                                  : undefined
                              }
                              className={`px-3.5 py-2 bg-[#0A1915] border rounded-xl text-right font-mono tabular-nums transition-colors ${
                                activeSupplier.totalDue > 0.009
                                  ? 'border-rose-800/60'
                                  : 'border-emerald-700/60'
                              } ${
                                onAdjustSupplierDue
                                  ? 'hover:border-[#24CFA4]/80 hover:bg-[#102620] cursor-pointer group'
                                  : ''
                              }`}
                            >
                              <div
                                className={`text-[10px] font-sans flex items-center justify-end gap-1 ${
                                  activeSupplier.totalDue > 0.009 ? 'text-rose-300' : 'text-emerald-300'
                                }`}
                              >
                                <span>মোট প্রদেয় বাকি</span>
                                {onAdjustSupplierDue && (
                                  <Edit3 className="w-2.5 h-2.5 opacity-75 group-hover:opacity-100 text-[#45EBBE]" />
                                )}
                              </div>
                              <div
                                className={`text-base font-extrabold ${
                                  activeSupplier.totalDue > 0.009 ? 'text-rose-400' : 'text-[#45EBBE]'
                                }`}
                              >
                                ৳{formatCleanMoney(activeSupplier.totalDue)}
                              </div>
                            </button>
                          )}
                          {waDigits && (
                            <a
                              href={getWhatsAppChatHref(waDigits, waMsg)}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="px-3 py-2 bg-[#25D366] hover:bg-[#1ebe5d] text-white text-xs font-bold rounded-xl flex items-center gap-1.5"
                            >
                              <MessageCircle className="w-3.5 h-3.5" />
                              <span>WhatsApp</span>
                            </a>
                          )}
                        </div>
                      </div>

                      {onPaySupplierDue && activeSupplier.totalDue > 0.009 && (
                        <form onSubmit={handleSupplierPaySubmit} className="pt-3 border-t border-emerald-800/50 flex flex-col sm:flex-row items-stretch sm:items-end gap-2.5">
                          <div className="flex-1">
                            <label className="block text-xs font-semibold text-emerald-100 mb-1">
                              পরিশোধের পরিমাণ (সর্বোচ্চ ৳{formatCleanMoney(activeSupplier.totalDue)})
                            </label>
                            <input
                              type="number"
                              step="any"
                              min="1"
                              max={activeSupplier.totalDue}
                              required
                              value={supPayAmountStr}
                              onChange={(e) => setSupPayAmountStr(e.target.value)}
                              placeholder="টাকার অংক লিখুন..."
                              className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-[#0A1915] text-white border border-emerald-800/60 rounded-xl focus:border-[#24CFA4] focus:outline-none"
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-medium text-emerald-100 mb-1">মাধ্যম</label>
                            <select
                              value={supPayMethod}
                              onChange={(e) => setSupPayMethod(e.target.value as Transaction['paymentMethod'])}
                              className="w-full px-3 py-2 text-xs bg-[#0A1915] text-white border border-emerald-800/60 rounded-xl focus:border-[#24CFA4] focus:outline-none"
                            >
                              <option value="cash">নগদ (Cash)</option>
                              <option value="bkash">বিকাশ</option>
                              <option value="nagad">নগদ MFS</option>
                              <option value="card">ব্যাংক/কার্ড</option>
                            </select>
                          </div>
                          <button
                            type="submit"
                            disabled={payingSupplier}
                            className="px-4 py-2 text-xs font-extrabold text-white bg-rose-600 hover:bg-rose-500 rounded-xl flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                          >
                            <CreditCard className="w-3.5 h-3.5" />
                            <span>{payingSupplier ? 'পরিশোধ হচ্ছে...' : 'বকেয়া পরিশোধ করুন'}</span>
                          </button>
                        </form>
                      )}
                      {supPaySuccessMsg && (
                        <div className="text-xs font-semibold text-[#45EBBE] flex items-center gap-1.5">
                          <CheckCircle2 className="w-4 h-4" />
                          <span>{supPaySuccessMsg}</span>
                        </div>
                      )}
                    </div>

                    <div className="p-4 space-y-4">
                      <div>
                        <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                          <h3 className="text-xs font-bold text-white">
                            কোম্পানির ক্রয় চালানসমূহ ({displayedInvoices.length}টি)
                          </h3>
                          <div className="inline-flex items-center gap-1 bg-[#0A1915] border border-emerald-800/60 p-0.5 rounded-lg text-[11px]">
                            <button
                              type="button"
                              onClick={() => setSupInvoiceFilter('ALL')}
                              className={`px-2.5 py-1 rounded font-bold cursor-pointer transition-colors ${
                                supInvoiceFilter === 'ALL'
                                  ? 'bg-[#24CFA4] text-[#042A21]'
                                  : 'text-emerald-200/75 hover:text-white'
                              }`}
                            >
                              সকল চালান ({activeSupplier.allPurchaseInvoices.length})
                            </button>
                            <button
                              type="button"
                              onClick={() => setSupInvoiceFilter('DUE_ONLY')}
                              className={`px-2.5 py-1 rounded font-bold cursor-pointer transition-colors ${
                                supInvoiceFilter === 'DUE_ONLY'
                                  ? 'bg-rose-600 text-white'
                                  : 'text-emerald-200/75 hover:text-white'
                              }`}
                            >
                              বকেয়া ({activeSupplier.unpaidInvoiceCount})
                            </button>
                          </div>
                        </div>

                        {displayedInvoices.length === 0 ? (
                          <div className="p-6 text-center text-xs text-emerald-200/60 border border-emerald-800/50 rounded-xl bg-[#0E241E]">
                            {supInvoiceFilter === 'DUE_ONLY'
                              ? 'এই কোম্পানির কোনো বকেয়া চালান নেই।'
                              : 'এই কোম্পানির কোনো ক্রয় চালান পাওয়া যায়নি।'}
                          </div>
                        ) : (
                          <div className="overflow-x-auto border border-emerald-800/50 rounded-xl">
                            <table className="w-full text-left border-collapse text-xs">
                              <thead className="bg-[#0A1915] text-emerald-300/80 border-b border-emerald-800/50">
                                <tr>
                                  <th className="py-2 px-3">তারিখ ও চালান</th>
                                  <th className="py-2 px-3 text-right">মোট বিল</th>
                                  <th className="py-2 px-3 text-right">পরিশোধিত</th>
                                  <th className="py-2 px-3 text-right">বাকি / অবস্থা</th>
                                  <th className="py-2 px-3 text-right">চালান</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-emerald-800/40">
                                {displayedInvoices.map((inv) => {
                                  const isDue = (inv.dueAmount || 0) > 0.009;
                                  return (
                                    <tr key={inv.id} className="hover:bg-[#0E241E]">
                                      <td className="py-2 px-3">
                                        <div className="flex items-center gap-1.5 flex-wrap">
                                          {onOpenInvoicePreview ? (
                                            <button
                                              type="button"
                                              onClick={() => onOpenInvoicePreview(inv)}
                                              className="font-mono font-bold text-[#45EBBE] hover:underline cursor-pointer text-left"
                                              title="চালান প্রিভিউ ও প্রিন্ট দেখুন"
                                            >
                                              {inv.invoiceNo}
                                            </button>
                                          ) : (
                                            <span className="font-mono font-bold text-white">{inv.invoiceNo}</span>
                                          )}
                                          {inv.reconciledIntoInvoiceNo && (
                                            <span className="px-1.5 py-0.5 text-[9.5px] font-semibold bg-sky-950/80 text-sky-200 border border-sky-700/60 rounded">
                                              সমন্বিত → {inv.reconciledIntoInvoiceNo}
                                            </span>
                                          )}
                                        </div>
                                        <div className="text-emerald-300/70 font-mono text-[11px]">{inv.dateStr}</div>
                                        {inv.itemsSummary && (
                                          <div className="text-[10.5px] text-emerald-200/65 line-clamp-1 max-w-[220px] mt-0.5">
                                            {inv.itemsSummary}
                                          </div>
                                        )}
                                      </td>
                                      <td className="py-2 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                                        ৳{formatCleanMoney(inv.grandTotal)}
                                      </td>
                                      <td className="py-2 px-3 text-right font-mono tabular-nums text-[#3BE5B9] whitespace-nowrap">
                                        ৳{formatCleanMoney(inv.paidAmount)}
                                      </td>
                                      <td className="py-2 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                                        {isDue ? (
                                          <span className="font-bold text-rose-400">
                                            ৳{formatCleanMoney(inv.dueAmount)}
                                          </span>
                                        ) : inv.reconciledIntoInvoiceNo ? (
                                          <span className="px-1.5 py-0.5 text-[10px] font-sans font-bold bg-amber-950/70 text-amber-300 border border-amber-700/50 rounded">
                                            সমন্বিত (৳0)
                                          </span>
                                        ) : (
                                          <span className="px-1.5 py-0.5 text-[10px] font-sans font-bold bg-emerald-950/70 text-[#45EBBE] border border-emerald-700/50 rounded">
                                            পরিশোধিত
                                          </span>
                                        )}
                                      </td>
                                      <td className="py-2 px-3 text-right whitespace-nowrap">
                                        <div className="inline-flex items-center justify-end gap-1">
                                          {onOpenInvoicePreview && (
                                            <button
                                              type="button"
                                              onClick={() => onOpenInvoicePreview(inv)}
                                              className="px-2 py-1 text-[10.5px] font-bold bg-[#0A1915] hover:bg-[#153D32] text-[#45EBBE] border border-emerald-700/60 rounded inline-flex items-center gap-1 cursor-pointer"
                                              title="চালান দেখুন ও প্রিন্ট করুন"
                                            >
                                              <FileText className="w-3 h-3" />
                                              <span>দেখুন</span>
                                            </button>
                                          )}
                                          {isDue && (
                                            <button
                                              type="button"
                                              onClick={() => setSupPayAmountStr(String(inv.dueAmount))}
                                              className="px-2 py-1 text-[10.5px] font-bold bg-[#153D32] hover:bg-[#1B4E40] text-[#45EBBE] rounded cursor-pointer"
                                            >
                                              এই চালান দিন
                                            </button>
                                          )}
                                        </div>
                                      </td>
                                    </tr>
                                  );
                                })}
                              </tbody>
                            </table>
                          </div>
                        )}
                      </div>

                      {supplierPaymentHistory.length > 0 && (
                        <div>
                          <h3 className="text-xs font-bold text-emerald-200/85 mb-2">পূর্ববর্তী পরিশোধ ও ক্রয় রিটার্ন ইতিহাস</h3>
                          <div className="space-y-1.5 max-h-48 overflow-y-auto">
                            {supplierPaymentHistory.map((p) => (
                              <div
                                key={p.id}
                                onClick={() => onOpenInvoicePreview?.(p)}
                                className={`p-2.5 bg-[#0E241E] border border-emerald-800/50 rounded-xl flex items-center justify-between text-xs ${
                                  onOpenInvoicePreview ? 'cursor-pointer hover:border-[#24CFA4]/60 transition-colors' : ''
                                }`}
                              >
                                <div>
                                  <span className="font-mono font-bold text-white">{p.invoiceNo}</span>
                                  {p.txType === 'purchase_return' && (
                                    <span className="ml-2 px-1.5 py-0.5 text-[10px] font-bold bg-orange-950/80 text-orange-300 border border-orange-700/50 rounded">
                                      ক্রয় রিটার্ন
                                    </span>
                                  )}
                                  <span className="text-emerald-300/70 ml-2">{p.dateStr}</span>
                                  <div className="text-[11px] text-emerald-200/75">{p.itemsSummary}</div>
                                </div>
                                <span className={`font-mono tabular-nums font-bold ${p.txType === 'purchase_return' ? 'text-orange-300' : 'text-[#45EBBE]'}`}>
                                  ৳{formatCleanMoney(p.txType === 'purchase_return' ? p.grandTotal : p.paidAmount)}
                                </span>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })() : (
                <div className="p-12 text-center text-sm text-emerald-200/60">
                  এখনো কোনো সাপ্লায়ার বা ক্রয় চালান যুক্ত হয়নি।
                </div>
              )}
            </div>
          </div>
        </div>
      ) : (
        <>
          {/* Summary Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
            <div className="bg-[#112620] border border-emerald-800/50 rounded-2xl p-4">
              <div className="text-xs font-medium text-emerald-200/70">নিবন্ধিত লেজার কাস্টমার</div>
              <div className="text-2xl font-bold font-mono tabular-nums text-white mt-1">
                {customers.length} জন
              </div>
              <div className="text-xs text-emerald-200/60 mt-1">
                বাকি আছে এমন কাস্টমার: <span className="font-mono tabular-nums text-amber-300 font-semibold">{totals.dueCustCount} জন</span>
              </div>
            </div>

            <div className="bg-[#112620] border border-emerald-800/50 rounded-2xl p-4">
              <div className="text-xs font-medium text-emerald-200/70">কাস্টমারদের মোট ওষুধ ক্রয়</div>
              <div className="text-2xl font-bold font-mono tabular-nums text-white mt-1">
                ৳{totals.totalPurchasedAll.toLocaleString('en-BD', { minimumFractionDigits: 2 })}
              </div>
              <div className="text-xs text-emerald-200/60 mt-1">সকল লেজার খাতার সম্মিলিত হিসাব</div>
            </div>

            <div className="bg-[#112620] border border-emerald-800/50 rounded-2xl p-4">
              <div className="text-xs font-medium text-emerald-200/70">মোট পরিশোধিত (Total Paid)</div>
              <div className="text-2xl font-bold font-mono tabular-nums text-[#45EBBE] mt-1">
                ৳{totals.totalPaidAll.toLocaleString('en-BD', { minimumFractionDigits: 2 })}
              </div>
              <div className="text-xs text-emerald-200/60 mt-1">নগদ ও বিকাশ/নগদ জমা</div>
            </div>

            <div className="bg-[#112620] border border-emerald-800/50 rounded-2xl p-4">
              <div className="text-xs font-medium text-emerald-200/70">মোট বকেয়া পাওনা (Total Due)</div>
              <div className="text-2xl font-bold font-mono tabular-nums text-rose-400 mt-1">
                ৳{totals.totalDueAll.toLocaleString('en-BD', { minimumFractionDigits: 2 })}
              </div>
              <div className="text-xs text-emerald-200/60 mt-1">কাস্টমারদের নিকট বর্তমান পাওনা</div>
            </div>
          </div>

          {/* Main Split: Left 5 Cols Customer List, Right 7 Cols Individual Customer Ledger & Transaction History */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            {/* Left: Customer Directory */}
            <div className="lg:col-span-5 bg-[#112620] border border-emerald-800/50 rounded-2xl overflow-hidden">
              <div className="p-4 border-b border-emerald-800/50 flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-bold text-white">কাস্টমার লেজার তালিকা</h2>
                  <p className="text-xs text-emerald-200/70">
                    কাস্টমার দেখা, এডিট ও ডিলিট করার পূর্ণ সুবিধা
                  </p>
                </div>
                <button
                  type="button"
                  onClick={openAddCustomerModal}
                  className="px-3 py-2 text-xs font-extrabold text-[#042A21] bg-[#24CFA4] hover:bg-[#1EC097] rounded-xl flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
                >
                  <UserPlus className="w-3.5 h-3.5" /> নতুন কাস্টমার
                </button>
              </div>

              <div className="p-3 bg-[#0E241E] border-b border-emerald-800/50 space-y-2.5">
                <div className="relative">
                  <Search className="w-4 h-4 text-emerald-400/60 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="নাম বা মোবাইল নম্বর দিয়ে খুঁজুন..."
                    className="w-full pl-9 pr-8 py-2 text-xs bg-[#0A1915] text-white border border-emerald-800/60 rounded-xl placeholder-emerald-300/40 focus:border-[#24CFA4] focus:outline-none"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery('')}
                      className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-emerald-300/60 hover:text-white hover:bg-[#153D32] rounded-full cursor-pointer transition-colors"
                      title="সার্চ মুছে ফেলুন"
                      aria-label="সার্চ মুছে ফেলুন"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
                <div className="flex items-center gap-1 bg-[#0A1915] border border-emerald-800/50 p-1 rounded-xl">
                  <button
                    type="button"
                    onClick={() => setDueFilter('ALL')}
                    className={`flex-1 py-1.5 text-xs font-bold rounded-lg transition-colors cursor-pointer ${
                      dueFilter === 'ALL'
                        ? 'bg-[#24CFA4] text-[#042A21] shadow-xs'
                        : 'text-emerald-200/70 hover:text-white'
                    }`}
                  >
                    সকল কাস্টমার ({customers.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setDueFilter('DUE_ONLY')}
                    className={`flex-1 py-1.5 text-xs font-bold rounded-lg transition-colors cursor-pointer ${
                      dueFilter === 'DUE_ONLY'
                        ? 'bg-rose-600 text-white shadow-xs'
                        : 'text-emerald-200/70 hover:text-white'
                    }`}
                  >
                    বকেয়া আছে ({totals.dueCustCount})
                  </button>
                </div>
              </div>

              <div className="divide-y divide-emerald-800/40 max-h-[540px] overflow-y-auto">
                {filteredCustomers.length === 0 ? (
                  <div className="py-12 px-4 text-center text-xs text-emerald-200/60">
                    কোনো কাস্টমার পাওয়া যায়নি।
                  </div>
                ) : (
                  filteredCustomers.map((c) => {
                    const isSelected = activeCustomer?.id === c.id;
                    return (
                      <div
                        key={c.id}
                        onClick={() => {
                          setSelectedCustomerId(c.id);
                          if (typeof window !== 'undefined' && window.innerWidth < 1024) {
                            window.setTimeout(() => {
                              detailPanelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                            }, 60);
                          }
                        }}
                        className={`p-4 transition-colors cursor-pointer ${
                          isSelected ? 'bg-[#153D32] border-l-2 border-[#24CFA4]' : 'hover:bg-[#0E241E]'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="font-bold text-sm text-white truncate">{c.name}</div>
                            <div className="text-xs font-mono tabular-nums text-[#45EBBE] mt-0.5">{c.phone}</div>
                            <div className="text-xs text-emerald-200/60 mt-0.5 truncate">{c.address}</div>
                            {(c.creditLimit || c.loyaltyPoints) ? (
                              <div className="flex flex-wrap gap-1.5 mt-1 text-[10px] font-mono">
                                {c.creditLimit ? (
                                  <span className="px-1.5 py-0.5 bg-[#0A1915] border border-emerald-800/60 rounded text-amber-300">
                                    Limit: ৳{c.creditLimit}
                                  </span>
                                ) : null}
                                {c.loyaltyPoints ? (
                                  <span className="px-1.5 py-0.5 bg-[#0A1915] border border-emerald-800/60 rounded text-[#45EBBE]">
                                    ★ {c.loyaltyPoints} pts
                                  </span>
                                ) : null}
                              </div>
                            ) : null}
                          </div>
                          <div className="text-right font-mono tabular-nums shrink-0">
                            <div className="text-[11px] text-emerald-200/60">বর্তমান বাকি</div>
                            <div
                              className={`text-sm font-bold ${
                                c.totalDue > 0 ? 'text-rose-400' : 'text-[#45EBBE]'
                              }`}
                            >
                              ৳{c.totalDue.toFixed(2)}
                            </div>
                            <div
                              className="flex items-center justify-end gap-1 mt-1.5"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <button
                                type="button"
                                onClick={() => openEditCustomerModal(c)}
                                className="p-1.5 text-emerald-200 hover:text-white bg-[#0E241E] hover:bg-[#1B4E40] border border-emerald-800/60 rounded-lg cursor-pointer transition-colors"
                                title="কাস্টমার এডিট করুন"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => onDeleteCustomer(c.id)}
                                className="p-1.5 text-rose-300/70 hover:text-rose-200 bg-rose-950/30 hover:bg-rose-900/50 border border-rose-800/50 rounded-lg cursor-pointer transition-colors"
                                title="কাস্টমার ডিলিট করুন"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>

            {/* Right: Individual Customer Ledger Details & Transaction History */}
            <div ref={detailPanelRef} className="scroll-mt-20 lg:col-span-7 bg-[#112620] border border-emerald-800/50 rounded-2xl overflow-hidden">
              {activeCustomer ? (
                <div>
                  {/* Customer Header */}
                  <div className="p-5 border-b border-emerald-800/50 bg-[#0E241E]">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                      <div>
                        <div className="flex items-center gap-2 text-xs font-semibold text-[#45EBBE]">
                          <BookOpen className="w-4 h-4" />
                          কাস্টমারের ব্যক্তিগত লেজার খাতা ও ট্রানজেকশন হিস্ট্রি
                        </div>
                        <h2 className="text-xl font-bold text-white mt-1">
                          {activeCustomer.name}
                        </h2>
                        <div className="text-xs text-emerald-200/75 mt-0.5">
                          মোবাইল: <span className="font-mono tabular-nums text-white">{activeCustomer.phone}</span> · ঠিকানা:{' '}
                          {activeCustomer.address}
                        </div>
                        <div className="flex flex-wrap items-center gap-2 mt-2">
                          <span
                            className={`px-2 py-0.5 rounded text-[11px] font-bold border ${
                              activeCustomer.pricingTier === 'wholesale'
                                ? 'bg-sky-950/70 border-sky-700/60 text-sky-300'
                                : 'bg-[#0A1915] border-emerald-800/60 text-emerald-200'
                            }`}
                          >
                            {activeCustomer.pricingTier === 'wholesale' ? 'পাইকারি ক্রেতা (Wholesale)' : 'খুচরা ক্রেতা (Retail)'}
                          </span>
                          <span className="px-2 py-0.5 bg-[#0A1915] border border-emerald-800/60 rounded text-[11px] font-mono text-[#45EBBE] inline-flex items-center gap-1">
                            <Sparkles className="w-3 h-3" />
                            লয়্যালটি পয়েন্ট: {activeCustomer.loyaltyPoints || 0}
                          </span>
                          {activeCustomer.creditLimit && activeCustomer.creditLimit > 0 ? (
                            <span className="px-2 py-0.5 bg-[#0A1915] border border-amber-700/60 rounded text-[11px] font-mono text-amber-300">
                              বাকির সীমা: ৳{activeCustomer.creditLimit}
                            </span>
                          ) : null}
                          {activeCustomer.nextFollowUpDate && (
                            <span className="px-2 py-0.5 bg-[#153D32] border border-emerald-700/60 rounded text-[11px] font-mono text-[#45EBBE]">
                              ফলো-আপ: {activeCustomer.nextFollowUpDate}
                            </span>
                          )}
                          {(activeCustomer.allergies || []).map((al) => (
                            <span
                              key={al}
                              className="px-2 py-0.5 bg-rose-950/80 border border-rose-700/60 rounded text-[11px] font-bold text-rose-200"
                            >
                              অ্যালার্জি: {al}
                            </span>
                          ))}
                          {(activeCustomer.chronicConditions || []).map((ch) => (
                            <span
                              key={ch}
                              className="px-2 py-0.5 bg-amber-950/70 border border-amber-700/60 rounded text-[11px] font-semibold text-amber-200"
                            >
                              {ch}
                            </span>
                          ))}
                          {activeCustomerDueWaHref && activeCustomer.totalDue > 0 && (
                            <a
                              href={activeCustomerDueWaHref}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="px-2.5 py-1 bg-[#25D366] hover:bg-[#1ebe5d] text-white text-[11px] font-bold rounded-lg inline-flex items-center gap-1"
                            >
                              <MessageCircle className="w-3 h-3" />
                              <span>বকেয়া তাগাদা (WhatsApp)</span>
                            </a>
                          )}
                          {activeCustomerRefillWaHref && (
                            <a
                              href={activeCustomerRefillWaHref}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="px-2.5 py-1 bg-[#153D32] hover:bg-[#1B4E40] text-[#45EBBE] border border-emerald-700/60 text-[11px] font-bold rounded-lg inline-flex items-center gap-1"
                            >
                              <MessageCircle className="w-3 h-3" />
                              <span>রিফিল রিমাইন্ডার</span>
                            </a>
                          )}
                          {activeCustomerFollowUpWaHref && (
                            <a
                              href={activeCustomerFollowUpWaHref}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="px-2.5 py-1 bg-sky-950/80 hover:bg-sky-900/80 text-sky-200 border border-sky-700/60 text-[11px] font-bold rounded-lg inline-flex items-center gap-1"
                            >
                              <CalendarClock className="w-3 h-3" />
                              <span>ফলো-আপ রিমাইন্ডার</span>
                            </a>
                          )}
                        </div>
                      </div>

                      <div className="grid grid-cols-3 gap-3 bg-[#0A1915] p-3 rounded-xl border border-emerald-800/60 font-mono tabular-nums text-right shrink-0">
                        <div>
                          <div className="text-[11px] font-sans text-emerald-200/60">মোট ক্রয়</div>
                          <div className="text-sm font-bold text-white">
                            ৳{activeCustomer.totalPurchased.toFixed(2)}
                          </div>
                        </div>
                        <div>
                          <div className="text-[11px] font-sans text-emerald-200/60">মোট জমা</div>
                          <div className="text-sm font-bold text-[#45EBBE]">
                            ৳{activeCustomer.totalPaid.toFixed(2)}
                          </div>
                        </div>
                        <div>
                          <div className="text-[11px] font-sans text-emerald-200/60">বকেয়া বাকি</div>
                          <div
                            className={`text-sm font-bold ${
                              activeCustomer.totalDue > 0 ? 'text-rose-400' : 'text-white'
                            }`}
                          >
                            ৳{activeCustomer.totalDue.toFixed(2)}
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Collect Due Payment Form */}
                    {activeCustomer.totalDue > 0 && (
                      <form
                        onSubmit={handleDueCollectionSubmit}
                        className="mt-4 pt-4 border-t border-emerald-800/50 flex flex-col sm:flex-row items-stretch sm:items-end gap-3"
                      >
                        <div className="flex-1">
                          <label className="block text-xs font-semibold text-emerald-100 mb-1">
                            বকেয়া আদায় এন্ট্রি (সর্বোচ্চ <span className="font-mono tabular-nums text-amber-300">৳{activeCustomer.totalDue.toFixed(2)}</span>)
                          </label>
                          <input
                            type="number"
                            step="any"
                            min="0.00000001"
                            max={activeCustomer.totalDue}
                            required
                            value={collectAmountStr}
                            onChange={(e) => setCollectAmountStr(e.target.value)}
                            placeholder="আদায়কৃত টাকার পরিমাণ লিখুন..."
                            className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-[#0A1915] text-white border border-emerald-800/60 rounded-xl placeholder-emerald-300/40 focus:border-[#24CFA4] focus:outline-none"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-medium text-emerald-100 mb-1">
                            মাধ্যম
                          </label>
                          <select
                            value={collectMethod}
                            onChange={(e) =>
                              setCollectMethod(e.target.value as Transaction['paymentMethod'])
                            }
                            className="w-full px-3 py-2 text-xs bg-[#0A1915] text-white border border-emerald-800/60 rounded-xl focus:border-[#24CFA4] focus:outline-none"
                          >
                            <option value="cash">নগদ (Cash)</option>
                            <option value="bkash">বিকাশ (bKash)</option>
                            <option value="nagad">নগদ (Nagad)</option>
                          </select>
                        </div>
                        <button
                          type="submit"
                          disabled={collecting}
                          className="px-4 py-2 text-xs font-extrabold text-[#042A21] bg-[#24CFA4] hover:bg-[#1EC097] rounded-xl flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50 transition-colors"
                        >
                          <Wallet className="w-3.5 h-3.5" />
                          {collecting ? 'জমা হচ্ছে...' : 'বকেয়া জমা নিন'}
                        </button>
                      </form>
                    )}

                    {collectSuccessMsg && (
                      <div className="mt-2.5 text-xs text-[#45EBBE] font-semibold flex items-center gap-1.5">
                        <CheckCircle2 className="w-4 h-4" />
                        বকেয়া আদায় সফলভাবে লেজার খাতায় এবং দৈনিক ক্যাশবুকে লিপিবদ্ধ হয়েছে (
                        {activeStaff.roleTitle === 'owner' ? 'Owner' : activeStaff.name})।
                      </div>
                    )}
                  </div>

                  {/* Patient Vitals Trend & Dental Treatment Log */}
                  <div className="p-4 border-b border-emerald-800/50 bg-[#0D1E19] space-y-4">
                    {vitalsHistory.length > 0 && (
                      <div className="bg-[#112620] border border-emerald-800/50 rounded-xl p-3 space-y-2">
                        <div className="text-xs font-bold text-white flex items-center gap-1.5">
                          <HeartPulse className="w-4 h-4 text-[#45EBBE]" />
                          রোগীর ভাইটালস ট্রেন্ড (BP / Pulse / Sugar / Weight)
                        </div>
                        <div className="h-[170px] w-full">
                          <ResponsiveContainer width="100%" height="100%">
                            <LineChart data={vitalsHistory}>
                              <CartesianGrid strokeDasharray="3 3" stroke="#134E4A" opacity={0.4} />
                              <XAxis dataKey="dateStr" stroke="#A7F3D0" fontSize={10} />
                              <YAxis stroke="#A7F3D0" fontSize={10} />
                              <Tooltip
                                contentStyle={{
                                  backgroundColor: '#0A1915',
                                  borderColor: '#15803D',
                                  borderRadius: '10px',
                                  color: '#ECFDF5',
                                  fontSize: '11px',
                                }}
                              />
                              <Line type="monotone" dataKey="bpSystolic" name="BP (Systolic)" stroke="#24CFA4" strokeWidth={2} dot={{ r: 3 }} />
                              <Line type="monotone" dataKey="pulse" name="Pulse" stroke="#38BDF8" strokeWidth={2} dot={{ r: 3 }} />
                              <Line type="monotone" dataKey="sugar" name="Sugar" stroke="#FBBF24" strokeWidth={2} dot={{ r: 3 }} />
                              <Line type="monotone" dataKey="weight" name="Weight (kg)" stroke="#F472B6" strokeWidth={2} dot={{ r: 3 }} />
                            </LineChart>
                          </ResponsiveContainer>
                        </div>
                      </div>
                    )}

                    {/* Dental Treatment Continuity Log */}
                    <div className="bg-[#112620] border border-emerald-800/50 rounded-xl p-3 space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <div className="text-xs font-bold text-white flex items-center gap-1.5">
                          <Activity className="w-4 h-4 text-[#45EBBE]" />
                          ডেন্টাল চিকিৎসা রেকর্ড ও পরবর্তী ভিজিট ({(activeCustomer.dentalRecords || []).length}টি)
                        </div>
                        <button
                          type="button"
                          onClick={() => setShowDentalForm((p) => !p)}
                          className="px-2.5 py-1 bg-[#153D32] hover:bg-[#1B4E40] text-[#45EBBE] border border-emerald-700/60 rounded-lg text-[11px] font-bold cursor-pointer"
                        >
                          {showDentalForm ? 'ফর্ম বন্ধ' : '+ চিকিৎসা রেকর্ড যোগ'}
                        </button>
                      </div>

                      {showDentalForm && (
                        <form onSubmit={handleSaveDentalRecord} className="grid grid-cols-2 sm:grid-cols-3 gap-2 pt-2 border-t border-emerald-800/40 text-xs">
                          <input
                            type="text"
                            value={dentalTooth}
                            onChange={(e) => setDentalTooth(e.target.value)}
                            placeholder="দাঁত নং (যেমন: #16)"
                            className="px-2.5 py-1.5 bg-[#0A1915] border border-emerald-800/70 rounded-lg text-white focus:border-[#24CFA4] focus:outline-none"
                          />
                          <input
                            type="text"
                            required
                            value={dentalProcedure}
                            onChange={(e) => setDentalProcedure(e.target.value)}
                            placeholder="প্রসিডিউর * (যেমন: RCT, Scaling)"
                            className="px-2.5 py-1.5 bg-[#0A1915] border border-emerald-800/70 rounded-lg text-white focus:border-[#24CFA4] focus:outline-none col-span-1 sm:col-span-2"
                          />
                          <input
                            type="date"
                            value={dentalNextVisit}
                            onChange={(e) => setDentalNextVisit(e.target.value)}
                            title="পরবর্তী ভিজিট তারিখ"
                            className="px-2.5 py-1.5 bg-[#0A1915] border border-emerald-800/70 rounded-lg text-white font-mono focus:border-[#24CFA4] focus:outline-none"
                          />
                          <input
                            type="number"
                            min="0"
                            value={dentalFee}
                            onChange={(e) => setDentalFee(e.target.value)}
                            placeholder="ফি (৳)"
                            className="px-2.5 py-1.5 bg-[#0A1915] border border-emerald-800/70 rounded-lg text-white font-mono focus:border-[#24CFA4] focus:outline-none"
                          />
                          <input
                            type="number"
                            min="0"
                            value={dentalPaid}
                            onChange={(e) => setDentalPaid(e.target.value)}
                            placeholder="জমা (৳)"
                            className="px-2.5 py-1.5 bg-[#0A1915] border border-emerald-800/70 rounded-lg text-white font-mono focus:border-[#24CFA4] focus:outline-none"
                          />
                          <input
                            type="text"
                            value={dentalNotes}
                            onChange={(e) => setDentalNotes(e.target.value)}
                            placeholder="নোট..."
                            className="px-2.5 py-1.5 bg-[#0A1915] border border-emerald-800/70 rounded-lg text-white focus:border-[#24CFA4] focus:outline-none col-span-2"
                          />
                          <button
                            type="submit"
                            disabled={savingDental}
                            className="px-3 py-1.5 bg-[#24CFA4] hover:bg-[#1EC097] text-[#042A21] font-extrabold rounded-lg cursor-pointer disabled:opacity-50"
                          >
                            {savingDental ? 'সংরক্ষণ হচ্ছে...' : 'রেকর্ড সেভ'}
                          </button>
                        </form>
                      )}

                      {(activeCustomer.dentalRecords || []).length > 0 && (
                        <div className="space-y-1.5 max-h-40 overflow-y-auto">
                          {(activeCustomer.dentalRecords || []).map((rec) => (
                            <div
                              key={rec.id}
                              className="p-2 rounded-lg bg-[#0A1915] border border-emerald-800/50 flex items-center justify-between gap-2 text-xs"
                            >
                              <div>
                                <div className="font-bold text-white">
                                  {rec.toothNumber ? `[${rec.toothNumber}] ` : ''}
                                  {rec.procedure}
                                </div>
                                <div className="text-[11px] text-emerald-200/65">
                                  তারিখ: {rec.dateStr}
                                  {rec.nextVisitDate ? ` · পরবর্তী ভিজিট: ${rec.nextVisitDate}` : ''}
                                  {rec.notes ? ` · ${rec.notes}` : ''}
                                </div>
                              </div>
                              {rec.feeBdt !== undefined && (
                                <div className="text-right font-mono shrink-0">
                                  <div className="font-bold text-[#45EBBE]">ফি: ৳{rec.feeBdt}</div>
                                  {rec.paidBdt !== undefined && (
                                    <div className="text-[10px] text-emerald-200/70">জমা: ৳{rec.paidBdt}</div>
                                  )}
                                </div>
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* Prescription & Test Report Archive */}
                    <div className="bg-[#112620] border border-emerald-800/50 rounded-xl p-3 space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="text-xs font-bold text-white flex items-center gap-1.5">
                          <FileText className="w-4 h-4 text-[#45EBBE]" />
                          প্রেসক্রিপশন ও টেস্ট রিপোর্ট আর্কাইভ ({activeCustomerPrescriptions.length} Rx · {(activeCustomer.testReports || []).length} রিপোর্ট)
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          {onOpenRxPadForPatient && (
                            <button
                              type="button"
                              onClick={() =>
                                onOpenRxPadForPatient({
                                  customerId: activeCustomer.id,
                                  name: activeCustomer.name,
                                  phone: activeCustomer.phone,
                                  allergies: (activeCustomer.allergies || []).join(', '),
                                })
                              }
                              className="px-2.5 py-1 bg-[#24CFA4] hover:bg-[#1EC097] text-[#042A21] rounded-lg text-[11px] font-extrabold inline-flex items-center gap-1 cursor-pointer"
                            >
                              <FilePlus2 className="w-3 h-3" />
                              <span>নতুন Rx লিখুন</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setShowReportForm((p) => !p)}
                            className="px-2.5 py-1 bg-[#153D32] hover:bg-[#1B4E40] text-[#45EBBE] border border-emerald-700/60 rounded-lg text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                          >
                            <ImagePlus className="w-3 h-3" />
                            <span>{showReportForm ? 'বন্ধ করুন' : '+ এক্স-রে / রিপোর্ট'}</span>
                          </button>
                        </div>
                      </div>

                      {showReportForm && (
                        <form onSubmit={handleSaveReportRecord} className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-2 border-t border-emerald-800/40 text-xs">
                          <input
                            type="text"
                            required
                            value={reportTitle}
                            onChange={(e) => setReportTitle(e.target.value)}
                            placeholder="রিপোর্টের নাম * (যেমন: IOPA X-Ray #16, CBC)"
                            className="px-2.5 py-1.5 bg-[#0A1915] border border-emerald-800/70 rounded-lg text-white focus:border-[#24CFA4] focus:outline-none"
                          />
                          <select
                            value={reportCategory}
                            onChange={(e) => setReportCategory(e.target.value as PatientTestReport['category'])}
                            className="px-2.5 py-1.5 bg-[#0A1915] border border-emerald-800/70 rounded-lg text-white focus:border-[#24CFA4] focus:outline-none"
                          >
                            <option value="xray">এক্স-রে (X-Ray)</option>
                            <option value="dental_opg">ডেন্টাল OPG / IOPA</option>
                            <option value="blood_test">ব্লাড টেস্ট / ল্যাব রিপোর্ট</option>
                            <option value="prescription_scan">পুরনো প্রেসক্রিপশন</option>
                            <option value="other">অন্যান্য</option>
                          </select>
                          <input
                            type="text"
                            value={reportNotes}
                            onChange={(e) => setReportNotes(e.target.value)}
                            placeholder="নোট (ঐচ্ছিক)"
                            className="px-2.5 py-1.5 bg-[#0A1915] border border-emerald-800/70 rounded-lg text-white focus:border-[#24CFA4] focus:outline-none"
                          />
                          <label className="px-2.5 py-1.5 bg-[#0A1915] border border-dashed border-emerald-700/70 rounded-lg text-[#45EBBE] font-semibold flex items-center justify-center gap-1.5 cursor-pointer">
                            <ImagePlus className="w-3.5 h-3.5" />
                            <span>{reportImageDataUrl ? 'ছবি সংযুক্ত হয়েছে ✓' : 'ছবি নির্বাচন করুন *'}</span>
                            <input type="file" accept="image/*" onChange={handleReportFileChange} className="hidden" />
                          </label>
                          <div className="sm:col-span-2 flex justify-end">
                            <button
                              type="submit"
                              disabled={savingReport || !reportImageDataUrl}
                              className="px-4 py-1.5 bg-[#24CFA4] hover:bg-[#1EC097] text-[#042A21] font-extrabold rounded-lg cursor-pointer disabled:opacity-50"
                            >
                              {savingReport ? 'সংরক্ষণ হচ্ছে...' : 'রিপোর্ট সেভ করুন'}
                            </button>
                          </div>
                        </form>
                      )}

                      {activeCustomerPrescriptions.length > 0 && (
                        <div className="space-y-1.5">
                          <div className="text-[11px] font-bold text-emerald-300/80">পূর্ববর্তী ডিজিটাল প্রেসক্রিপশন</div>
                          {activeCustomerPrescriptions.slice(0, 6).map((rx) => (
                            <div
                              key={rx.id}
                              className="p-2 rounded-lg bg-[#0A1915] border border-emerald-800/50 flex items-center justify-between gap-2 text-xs"
                            >
                              <div className="min-w-0">
                                <div className="font-bold text-white truncate">
                                  <span className="font-mono text-[#45EBBE] mr-1.5">{rx.rxNo}</span>
                                  {rx.diagnosis || 'প্রেসক্রিপশন'}
                                </div>
                                <div className="text-[11px] text-emerald-200/65 font-mono">
                                  {rx.dateStr} · {rx.medicines.length}টি ওষুধ
                                </div>
                              </div>
                              {onOpenRxPadForPatient && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    onOpenRxPadForPatient({
                                      customerId: activeCustomer.id,
                                      name: activeCustomer.name,
                                      phone: activeCustomer.phone,
                                      repeatPrescription: rx,
                                    })
                                  }
                                  className="px-2 py-1 rounded-lg bg-[#153D32] hover:bg-[#1B4E40] text-[#45EBBE] text-[10.5px] font-bold inline-flex items-center gap-1 shrink-0 cursor-pointer"
                                >
                                  <Copy className="w-3 h-3" />
                                  <span>Repeat Rx</span>
                                </button>
                              )}
                            </div>
                          ))}
                        </div>
                      )}

                      {(activeCustomer.testReports || []).length > 0 && (
                        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                          {(activeCustomer.testReports || []).map((rep) => (
                            <div
                              key={rep.id}
                              className="rounded-lg bg-[#0A1915] border border-emerald-800/50 overflow-hidden"
                            >
                              <button
                                type="button"
                                onClick={() => setPreviewReport(rep)}
                                className="w-full h-24 bg-black flex items-center justify-center overflow-hidden cursor-pointer"
                              >
                                <img
                                  src={rep.imageDataUrl}
                                  alt={rep.title}
                                  className="w-full h-full object-cover"
                                />
                              </button>
                              <div className="p-2 flex items-start justify-between gap-1">
                                <div className="min-w-0">
                                  <div className="text-[11px] font-bold text-white truncate">{rep.title}</div>
                                  <div className="text-[10px] font-mono text-emerald-200/65">{rep.dateStr}</div>
                                </div>
                                <div className="flex items-center gap-0.5 shrink-0">
                                  <button
                                    type="button"
                                    onClick={() => setPreviewReport(rep)}
                                    className="p-1 text-[#45EBBE] hover:text-white cursor-pointer"
                                    aria-label="Preview report"
                                  >
                                    <Eye className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteReportRecord(rep.id)}
                                    className="p-1 text-rose-300 hover:text-rose-200 cursor-pointer"
                                    aria-label="Delete report"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Chronological Transaction Ledger Table */}
                  <div className="px-5 py-3 border-b border-emerald-800/50 flex items-center justify-between bg-[#112620]">
                    <h3 className="text-xs font-bold text-white">
                      লেনদেন হিস্ট্রি ও ওষুধের মেমো বিবরণী (<span className="font-mono tabular-nums text-[#45EBBE]">{customerHistory.length}টি</span> লেনদেন)
                    </h3>
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead className="bg-[#0A1915] border-b border-emerald-800/60">
                        <tr className="text-xs font-semibold text-emerald-300/80">
                          <th className="py-2.5 px-4">তারিখ ও মেমো</th>
                          <th className="py-2.5 px-3">ধরন</th>
                          <th className="py-2.5 px-3">ওষুধ / নোট বিবরণ</th>
                          <th className="py-2.5 px-3">অপারেটর</th>
                          <th className="py-2.5 px-3 text-right">মোট বিল (৳)</th>
                          <th className="py-2.5 px-3 text-right">জমা (৳)</th>
                          <th className="py-2.5 px-3 text-right">বাকি (৳)</th>
                          <th className="py-2.5 px-4 text-right">অ্যাকশন</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-emerald-800/40 text-sm">
                        {customerHistory.length === 0 ? (
                          <tr>
                            <td colSpan={8} className="py-10 px-4 text-center text-xs text-emerald-200/60">
                              এই কাস্টমারের নামে এখনো কোনো মেমো বা লেনদেন রেকর্ড করা হয়নি।
                            </td>
                          </tr>
                        ) : (
                          customerHistory.map((tx) => (
                            <tr key={tx.id} className="hover:bg-[#0E241E]/80 transition-colors">
                              <td className="py-2.5 px-4 font-mono tabular-nums text-xs">
                                <div className="font-semibold text-white">{tx.dateStr}</div>
                                <div className="text-emerald-200/60">{tx.invoiceNo}</div>
                              </td>
                              <td className="py-2.5 px-3 text-xs font-semibold">
                                {tx.txType === 'sale' ? (
                                  <span className="text-[#45EBBE]">ওষুধ ক্রয় মেমো</span>
                                ) : tx.txType === 'sales_return' ? (
                                  <span className="text-amber-300">সেলস রিটার্ন</span>
                                ) : (
                                  <span className="text-emerald-300">
                                    বকেয়া আদায় ({tx.paymentMethod})
                                  </span>
                                )}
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
                              <td className="py-2.5 px-3 text-xs font-medium text-emerald-100">
                                {tx.staffRole === 'owner' ? 'Owner' : tx.staffName}
                              </td>
                              <td className="py-2.5 px-3 text-right font-mono tabular-nums text-xs font-semibold text-white">
                                {tx.txType === 'sale' || tx.txType === 'sales_return' ? `৳${tx.grandTotal.toFixed(2)}` : '—'}
                              </td>
                              <td className="py-2.5 px-3 text-right font-mono tabular-nums text-xs font-semibold text-[#45EBBE]">
                                ৳{tx.paidAmount.toFixed(2)}
                              </td>
                              <td className="py-2.5 px-3 text-right font-mono tabular-nums text-xs font-semibold">
                                <div className={tx.dueAmount > 0 ? 'text-rose-400' : 'text-emerald-200/50'}>
                                  {tx.dueAmount > 0 ? `৳${tx.dueAmount.toFixed(2)}` : '৳0.00'}
                                </div>
                                {tx.reconciledIntoInvoiceNo && (
                                  <div className="mt-1 flex justify-end">
                                    <button
                                      type="button"
                                      onClick={() => {
                                        const normNo = (tx.reconciledIntoInvoiceNo || '').trim().toLowerCase();
                                        const target =
                                          (tx.reconciledIntoTxId &&
                                            transactions.find((t) => t.id === tx.reconciledIntoTxId)) ||
                                          transactions.find(
                                            (t) => (t.invoiceNo || '').trim().toLowerCase() === normNo
                                          );
                                        if (target && onOpenInvoicePreview) {
                                          onOpenInvoicePreview(target);
                                        }
                                      }}
                                      className="px-1.5 py-0.5 text-[9.5px] font-sans font-bold text-sky-200 bg-sky-950/60 hover:bg-sky-900/80 border border-sky-600/70 rounded whitespace-nowrap inline-flex items-center gap-1 cursor-pointer"
                                      title={`ক্লিক করে ${tx.reconciledIntoInvoiceNo} ইনভয়েস দেখুন`}
                                    >
                                      <span>
                                        সমন্বয় করা হয়েছে <span className="font-mono underline">{tx.reconciledIntoInvoiceNo}</span> নাম্বার ইনভয়েস এ
                                      </span>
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
                                        onClick={() => {
                                          const normNo = (r.invoiceNo || '').trim().toLowerCase();
                                          const target =
                                            (r.txId && transactions.find((t) => t.id === r.txId)) ||
                                            transactions.find(
                                              (t) => (t.invoiceNo || '').trim().toLowerCase() === normNo
                                            );
                                          if (target && onOpenInvoicePreview) {
                                            onOpenInvoicePreview(target);
                                          }
                                        }}
                                        className="px-1.5 py-0.5 text-[9.5px] font-sans font-bold text-[#45EBBE] bg-[#153D32] hover:bg-[#1B4E40] border border-emerald-600/70 rounded whitespace-nowrap inline-flex items-center gap-1 cursor-pointer"
                                        title={`ক্লিক করে ${r.invoiceNo} ইনভয়েস দেখুন`}
                                      >
                                        <span>
                                          পূর্বের সমন্বয়: <span className="font-mono underline">{r.invoiceNo}</span>
                                        </span>
                                        <ExternalLink className="w-2.5 h-2.5 shrink-0" />
                                      </button>
                                    ))}
                                  </div>
                                )}
                              </td>
                              <td className="py-2.5 px-4 text-right">
                                <div className="flex items-center justify-end gap-1.5">
                                  {tx.txType === 'sale' && onRepeatCustomerOrder && (
                                    <button
                                      type="button"
                                      onClick={() => onRepeatCustomerOrder(tx)}
                                      className="px-2 py-1 text-xs font-bold text-[#45EBBE] bg-[#153D32] hover:bg-[#1B4E40] border border-emerald-700/60 rounded-lg flex items-center gap-1 cursor-pointer transition-colors whitespace-nowrap"
                                      title="এই ইনভয়েসের ওষুধগুলো কার্টে আবার দিন"
                                    >
                                      <RotateCcw className="w-3 h-3" />
                                      আগের মতো
                                    </button>
                                  )}
                                  {tx.txType === 'sale' && onStartEditInvoice && (
                                    <button
                                      type="button"
                                      onClick={() => onStartEditInvoice(tx)}
                                      className="px-2 py-1 text-xs font-bold text-amber-200 bg-amber-950/50 hover:bg-amber-900/60 border border-amber-700/60 rounded-lg flex items-center gap-1 cursor-pointer transition-colors"
                                      title="ইনভয়েস বিল্ডারে এডিট করুন"
                                    >
                                      <Edit3 className="w-3 h-3" />
                                      এডিট
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() => onDeleteTransaction(tx)}
                                    className="p-1.5 text-rose-300/70 hover:text-rose-200 bg-rose-950/30 hover:bg-rose-900/50 border border-rose-800/50 rounded-lg cursor-pointer transition-colors"
                                    title="লেনদেন মুছে ফেলুন"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              ) : (
                <div className="p-12 text-center text-sm text-emerald-200/60">
                  বাম পাশ থেকে যেকোনো কাস্টমার নির্বাচন করুন অথবা নতুন কাস্টমার যুক্ত করুন।
                </div>
              )}
            </div>
          </div>
        </>
      )}

      {/* Add / Edit Customer Modal */}
      {showCustModal && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-[#112620] border border-emerald-800/60 rounded-2xl max-w-md w-full p-6 shadow-2xl text-emerald-50 max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-emerald-800/50">
              <h3 className="text-base font-bold text-white">
                {editingCustomer
                  ? 'কাস্টমার লেজার তথ্য এডিট করুন'
                  : 'নতুন কাস্টমার লেজার খাতা খুলুন'}
              </h3>
              <button
                type="button"
                onClick={() => setShowCustModal(false)}
                className="text-xs font-semibold text-emerald-200/70 hover:text-white cursor-pointer"
              >
                বন্ধ করুন ✕
              </button>
            </div>

            <form onSubmit={handleSaveCustomerSubmit} className="space-y-3.5 pt-4">
              <div>
                <label className="block text-xs font-medium text-emerald-200/80 mb-1">
                  কাস্টমারের নাম *
                </label>
                <input
                  type="text"
                  required
                  value={custName}
                  onChange={(e) => setCustName(e.target.value)}
                  placeholder="যেমন: মোঃ কামরুল হাসান"
                  className="w-full px-3 py-2 text-sm bg-[#0A1915] text-white border border-emerald-800/60 rounded-xl placeholder-emerald-300/40 focus:border-[#24CFA4] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-emerald-200/80 mb-1">
                  মোবাইল নম্বর *
                </label>
                <input
                  type="text"
                  required
                  value={custPhone}
                  onChange={(e) => setCustPhone(e.target.value)}
                  placeholder="017XXXXXXXX"
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-[#0A1915] text-white border border-emerald-800/60 rounded-xl placeholder-emerald-300/40 focus:border-[#24CFA4] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-emerald-200/80 mb-1">
                  ঠিকানা *
                </label>
                <input
                  type="text"
                  required
                  value={custAddress}
                  onChange={(e) => setCustAddress(e.target.value)}
                  placeholder="বাসা/রোড, এলাকা"
                  className="w-full px-3 py-2 text-sm bg-[#0A1915] text-white border border-emerald-800/60 rounded-xl placeholder-emerald-300/40 focus:border-[#24CFA4] focus:outline-none"
                />
              </div>

              {editingCustomer ? (
                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label className="block text-xs font-medium text-emerald-200/80 mb-1">
                      মোট ক্রয় (৳)
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="any"
                      value={custPurchased}
                      onChange={(e) => setCustPurchased(e.target.value)}
                      className="w-full px-2.5 py-2 text-xs font-mono tabular-nums bg-[#0A1915] text-white border border-emerald-800/60 rounded-xl focus:border-[#24CFA4] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-emerald-200/80 mb-1">
                      মোট জমা (৳)
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="any"
                      value={custPaid}
                      onChange={(e) => setCustPaid(e.target.value)}
                      className="w-full px-2.5 py-2 text-xs font-mono tabular-nums bg-[#0A1915] text-white border border-emerald-800/60 rounded-xl focus:border-[#24CFA4] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-emerald-200/80 mb-1">
                      বর্তমান বাকি (৳)
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="any"
                      value={custDue}
                      onChange={(e) => setCustDue(e.target.value)}
                      className="w-full px-2.5 py-2 text-xs font-mono tabular-nums bg-[#0A1915] text-white border border-emerald-800/60 rounded-xl focus:border-[#24CFA4] focus:outline-none"
                    />
                  </div>
                </div>
              ) : (
                <div>
                  <label className="block text-xs font-medium text-emerald-200/80 mb-1">
                    প্রারম্ভিক বকেয়া ব্যালেন্স (Opening Due ৳)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={custDue}
                    onChange={(e) => setCustDue(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-[#0A1915] text-white border border-emerald-800/60 rounded-xl focus:border-[#24CFA4] focus:outline-none"
                  />
                </div>
              )}

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-xs font-medium text-emerald-200/80 mb-1">
                    বাকির সীমা (Credit Limit ৳)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={custCreditLimit}
                    onChange={(e) => setCustCreditLimit(e.target.value)}
                    placeholder="যেমন: 5000 (ঐচ্ছিক)"
                    className="w-full px-2.5 py-2 text-xs font-mono tabular-nums bg-[#0A1915] text-white border border-emerald-800/60 rounded-xl focus:border-[#24CFA4] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-emerald-200/80 mb-1">
                    লয়্যালটি পয়েন্ট
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="1"
                    value={custLoyaltyPoints}
                    onChange={(e) => setCustLoyaltyPoints(e.target.value)}
                    className="w-full px-2.5 py-2 text-xs font-mono tabular-nums bg-[#0A1915] text-white border border-emerald-800/60 rounded-xl focus:border-[#24CFA4] focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-xs font-medium text-emerald-200/80 mb-1">
                    ক্রেতার ধরন (Pricing Tier)
                  </label>
                  <select
                    value={custPricingTier}
                    onChange={(e) => setCustPricingTier(e.target.value as 'retail' | 'wholesale')}
                    className="w-full px-2.5 py-2 text-xs bg-[#0A1915] text-white border border-emerald-800/60 rounded-xl focus:border-[#24CFA4] focus:outline-none"
                  >
                    <option value="retail">খুচরা (Retail)</option>
                    <option value="wholesale">পাইকারি (Wholesale)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-emerald-200/80 mb-1">
                    পরবর্তী ফলো-আপ তারিখ
                  </label>
                  <input
                    type="date"
                    value={custFollowUpDate}
                    onChange={(e) => setCustFollowUpDate(e.target.value)}
                    className="w-full px-2.5 py-2 text-xs font-mono bg-[#0A1915] text-white border border-emerald-800/60 rounded-xl focus:border-[#24CFA4] focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <div>
                  <label className="block text-xs font-medium text-emerald-200/80 mb-1">
                    ওষুধ অ্যালার্জি (কমা দিয়ে লিখুন)
                  </label>
                  <input
                    type="text"
                    value={custAllergiesStr}
                    onChange={(e) => setCustAllergiesStr(e.target.value)}
                    placeholder="যেমন: Penicillin, Sulfa"
                    className="w-full px-2.5 py-2 text-xs bg-[#0A1915] text-white border border-emerald-800/60 rounded-xl focus:border-[#24CFA4] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-emerald-200/80 mb-1">
                    দীর্ঘমেয়াদী রোগ (কমা দিয়ে)
                  </label>
                  <input
                    type="text"
                    value={custChronicStr}
                    onChange={(e) => setCustChronicStr(e.target.value)}
                    placeholder="যেমন: Diabetes, Hypertension"
                    className="w-full px-2.5 py-2 text-xs bg-[#0A1915] text-white border border-emerald-800/60 rounded-xl focus:border-[#24CFA4] focus:outline-none"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-emerald-800/50">
                <button
                  type="button"
                  onClick={() => setShowCustModal(false)}
                  className="px-4 py-2 text-xs font-semibold text-emerald-100 bg-[#0E241E] hover:bg-[#153D32] border border-emerald-800/60 rounded-xl cursor-pointer transition-colors"
                >
                  বাতিল
                </button>
                <button
                  type="submit"
                  disabled={savingCustomer}
                  className="px-4 py-2 text-xs font-extrabold text-[#042A21] bg-[#24CFA4] hover:bg-[#1EC097] rounded-xl cursor-pointer disabled:opacity-50 transition-colors"
                >
                  {savingCustomer ? 'সংরক্ষণ হচ্ছে...' : 'লেজার খাতা সংরক্ষণ করুন'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {previewReport &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/85 backdrop-blur-xs p-4"
            onClick={() => setPreviewReport(null)}
          >
            <div
              className="bg-[#112620] border border-emerald-800/60 rounded-2xl max-w-3xl w-full p-4 space-y-3 shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between border-b border-emerald-800/50 pb-2">
                <div>
                  <h3 className="text-sm font-bold text-white">{previewReport.title}</h3>
                  <div className="text-[11px] font-mono text-emerald-200/70">
                    {previewReport.dateStr}
                    {previewReport.notes ? ` · ${previewReport.notes}` : ''}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setPreviewReport(null)}
                  className="p-1.5 text-emerald-300/70 hover:text-white rounded cursor-pointer"
                  aria-label="Close report preview"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <div className="bg-black rounded-xl overflow-hidden flex items-center justify-center max-h-[75vh]">
                <img
                  src={previewReport.imageDataUrl}
                  alt={previewReport.title}
                  className="max-w-full max-h-[75vh] object-contain"
                />
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
};

