import React, { useEffect, useMemo, useRef, useState } from 'react';
import QRCode from 'qrcode';
import {
  Search,
  X,
  Printer,
  ShieldCheck,
  CheckCircle2,
  Calendar,
  User,
  Phone,
  Clock,
  FileText,
  AlertCircle,
  Copy,
  Check,
  ArrowLeft,
  Sparkles,
  Download,
  Stethoscope,
  Activity,
  Layers,
  ChevronRight,
  RefreshCw,
  QrCode
} from 'lucide-react';
import { Transaction } from '../types';
import { parseTransactionItemsDetailed, formatCleanMoney } from '../data/bdMedicines';
import { collection, doc, getDoc, getDocs, query, where } from 'firebase/firestore';
import { db, isFirebaseConfigured, withAsyncTimeout } from '../firebase';
import { fetchServerPharmacyState } from '../utils/persistentStorage';

interface InvoiceVerificationModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialQuery?: string;
  transactions?: Transaction[];
  onSendToPurchaseCart?: (
    items: ReturnType<typeof parseTransactionItemsDetailed>,
    partyName?: string
  ) => void;
}

export const InvoiceVerificationModal: React.FC<InvoiceVerificationModalProps> = ({
  isOpen,
  onClose,
  initialQuery = '',
  transactions = [],
  onSendToPurchaseCart,
}) => {
  const [searchTerm, setSearchTerm] = useState(initialQuery);
  const [isSearching, setIsSearching] = useState(false);
  const [matchedInvoices, setMatchedInvoices] = useState<Transaction[]>([]);
  const [activeInvoice, setActiveInvoice] = useState<Transaction | null>(null);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const printContainerRef = useRef<HTMLDivElement | null>(null);

  // Sync initial query when modal opens or query changes
  useEffect(() => {
    if (isOpen && initialQuery && initialQuery.trim()) {
      setSearchTerm(initialQuery);
      performSearch(initialQuery);
    }
  }, [isOpen, initialQuery]);

  // Generate QR for active invoice
  useEffect(() => {
    if (!activeInvoice) {
      setQrDataUrl('');
      return;
    }
    const invCode = encodeURIComponent(activeInvoice.invoiceNo || 'INV-01');
    const verifyUrl = `https://iqbal-pharmacy.pages.dev/?verify=${invCode}`;
    QRCode.toDataURL(verifyUrl, {
      margin: 1,
      width: 100,
      errorCorrectionLevel: 'M',
      color: {
        dark: '#0f172a',
        light: '#ffffff',
      },
    })
      .then(setQrDataUrl)
      .catch((err) => console.error('QR error:', err));
  }, [activeInvoice]);

  // Load all available local transactions
  const localTransactions = useMemo(() => {
    const list: Transaction[] = [...transactions];
    try {
      const stored = localStorage.getItem('iqbal_pharmacy_transactions_v1');
      if (stored) {
        const parsed = JSON.parse(stored);
        if (Array.isArray(parsed)) {
          const map = new Map<string, Transaction>();
          for (const t of list) map.set(t.invoiceNo || t.id, t);
          for (const t of parsed) {
            const key = t.invoiceNo || t.id;
            if (key && !map.has(key)) {
              map.set(key, t);
            }
          }
          return Array.from(map.values());
        }
      }
    } catch {
      // ignore
    }
    return list;
  }, [transactions]);

  const performSearch = async (queryTerm: string) => {
    const q = queryTerm.trim();
    if (!q) {
      setSearchError('অনুগ্রহ করে ইনভয়েস নম্বর অথবা পেশেন্ট আইডি/মোবাইল নম্বর লিখুন');
      return;
    }

    setIsSearching(true);
    setSearchError(null);
    setActiveInvoice(null);
    setMatchedInvoices([]);

    try {
      const cleanQ = q.toLowerCase();
      const digitsOnly = q.replace(/[^0-9]/g, '');

      // 1. Check local transactions first
      const localMatches = localTransactions.filter((tx) => {
        const invNo = (tx.invoiceNo || '').toLowerCase();
        const partyId = (tx.partyId || '').toLowerCase();
        const partyPhone = (tx.partyPhone || '').replace(/[^0-9]/g, '');
        const partyName = (tx.partyName || '').toLowerCase();

        if (invNo === cleanQ || invNo.includes(cleanQ)) return true;
        if (partyId && (partyId === cleanQ || partyId.includes(cleanQ))) return true;
        if (partyName && partyName.includes(cleanQ)) return true;
        if (digitsOnly.length >= 5 && partyPhone && partyPhone.includes(digitsOnly)) return true;
        return false;
      });

      let allFound: Transaction[] = [...localMatches];

      // 2. Query Firestore in parallel with strict timeout if online & configured
      if (isFirebaseConfigured) {
        try {
          const invQ = query(collection(db, 'transactions'), where('invoiceNo', '==', q));
          const patQueryPromise =
            q.startsWith('PAT-') || q.startsWith('pat-') || q.length > 2
              ? withAsyncTimeout(
                  getDocs(query(collection(db, 'transactions'), where('partyId', '==', q))),
                  3000,
                  null
                ).catch(() => null)
              : Promise.resolve(null);

          const [invSnap, pubDoc, patSnap] = await Promise.all([
            withAsyncTimeout(getDocs(invQ), 3000, null).catch(() => null),
            withAsyncTimeout(getDoc(doc(db, 'public_invoices', q.replace(/\//g, '_'))), 3000, null).catch(
              () => null
            ),
            patQueryPromise,
          ]);

        if (invSnap) {
          invSnap.forEach((d) => {
            const item = { id: d.id, ...(d.data() as Omit<Transaction, 'id'>) };
            if (!allFound.some((x) => x.invoiceNo === item.invoiceNo)) {
              allFound.push(item);
            }
          });
        }

        if (pubDoc && pubDoc.exists()) {
          const item = { id: pubDoc.id, ...(pubDoc.data() as Omit<Transaction, 'id'>) };
          if (!allFound.some((x) => x.invoiceNo === item.invoiceNo)) {
            allFound.push(item);
          }
        }

        if (patSnap) {
          patSnap.forEach((d) => {
            const item = { id: d.id, ...(d.data() as Omit<Transaction, 'id'>) };
            if (!allFound.some((x) => x.invoiceNo === item.invoiceNo)) {
              allFound.push(item);
            }
          });
        }
        } catch (firestoreErr) {
          console.warn('Firestore invoice search fallback:', firestoreErr);
        }
      }

      // 3. Fallback to universal backend server state so public verification works on any mobile device
      if (allFound.length === 0) {
        try {
          const fallbackNull: Awaited<ReturnType<typeof fetchServerPharmacyState>> | null = null;
          const snap = await withAsyncTimeout(fetchServerPharmacyState(), 2500, fallbackNull);
          const serverTxs = snap?.hasData && Array.isArray(snap.state?.transactions)
            ? snap.state.transactions
            : [];
          for (const tx of serverTxs) {
            if (!tx) continue;
            const invNo = (tx.invoiceNo || '').toLowerCase();
            const partyId = (tx.partyId || '').toLowerCase();
            const partyPhone = (tx.partyPhone || '').replace(/[^0-9]/g, '');
            const partyName = (tx.partyName || '').toLowerCase();
            const matched =
              invNo === cleanQ ||
              invNo.includes(cleanQ) ||
              (partyId && (partyId === cleanQ || partyId.includes(cleanQ))) ||
              (partyName && partyName.includes(cleanQ)) ||
              (digitsOnly.length >= 5 && partyPhone && partyPhone.includes(digitsOnly));
            if (matched && !allFound.some((x) => x.invoiceNo === tx.invoiceNo)) {
              allFound.push(tx);
            }
          }
        } catch {
          // ignore fallback error
        }
      }

      // Sort results descending by latest date first (সর্বশেষ তারিখের ক্রম অনুসারে)
      allFound.sort((a, b) => {
        const dateA = a.dateStr || '';
        const dateB = b.dateStr || '';
        if (dateB !== dateA) return dateB.localeCompare(dateA);
        return (b.updatedAtMs || 0) - (a.updatedAtMs || 0);
      });

      if (allFound.length === 0) {
        setSearchError(`"${q}" দিয়ে কোনো ইনভয়েস বা রোগীর রেকর্ড পাওয়া যায়নি। অনুগ্রহ করে সঠিক কোড দিন।`);
      } else {
        setMatchedInvoices(allFound);
        // If an exact single invoice match, or only 1 invoice found, show it directly
        const exactInv = allFound.find(
          (t) => (t.invoiceNo || '').toLowerCase() === cleanQ
        );
        if (exactInv) {
          setActiveInvoice(exactInv);
        } else if (allFound.length === 1 && !q.toLowerCase().startsWith('pat-') && digitsOnly.length < 10) {
          setActiveInvoice(allFound[0]);
        }
      }
    } catch (err) {
      console.error('Invoice search error:', err);
      setSearchError('ইনভয়েস তথ্য লোড করতে সমস্যা হয়েছে। অনুগ্রহ করে আবার চেষ্টা করুন।');
    } finally {
      setIsSearching(false);
    }
  };

  const handlePrint = () => {
    window.print();
  };

  const handleCopyVerificationLink = (invNo: string) => {
    const url = `https://iqbal-pharmacy.pages.dev/?verify=${encodeURIComponent(invNo)}`;
    try {
      navigator.clipboard?.writeText(url)?.catch(() => {});
    } catch {
      // ignore clipboard permission error
    }
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2500);
  };

  // Determine patient summary if multiple invoices found for a patient
  // MUST stay before early `if (!isOpen) return null` so React hook count stays constant across renders
  const patientSummary = useMemo(() => {
    if (matchedInvoices.length === 0) return null;
    const first = matchedInvoices[0];
    const totalAmount = matchedInvoices.reduce((sum, t) => sum + (Number(t.grandTotal ?? t.amount) || 0), 0);
    const totalPaid = matchedInvoices.reduce((sum, t) => sum + (Number(t.paidAmount) || 0), 0);
    const totalDue = matchedInvoices.reduce((sum, t) => sum + (Number(t.dueAmount) || 0), 0);
    return {
      name: first.partyName || 'সাধারণ ক্রেতা / রোগী',
      patientId: first.partyId || 'N/A',
      phone: first.partyPhone || 'N/A',
      totalInvoices: matchedInvoices.length,
      totalAmount,
      totalPaid,
      totalDue,
    };
  }, [matchedInvoices]);

  if (!isOpen) return null;

  const parsedItems = activeInvoice ? parseTransactionItemsDetailed(activeInvoice.itemsSummary || '') : [];

  const getFacilityName = (seal?: string) => {
    if (seal === 'dental_1') return 'ইকবাল ডেন্টাল কেয়ার-১';
    if (seal === 'dental_2') return 'ইকবাল ডেন্টাল কেয়ার-২';
    return 'ইকবাল ফার্মেসী';
  };

  const getFacilitySubtitle = (seal?: string) => {
    if (seal === 'dental_1' || seal === 'dental_2') {
      return 'আধুনিক ডিজিটাল ডেন্টাল ক্লিনিক ও বিশেষায়িত দন্ত চিকিৎসা সেবা';
    }
    return 'মডেল ফার্মেসী · আসল ঔষধ ও সার্বক্ষণিক চিকিৎসাসেবা';
  };

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-950/80 backdrop-blur-sm flex items-start justify-center p-2 sm:p-4 md:p-6">
      {/* Print Specific CSS */}
      <style>{`
        @media print {
          body * {
            visibility: hidden;
          }
          #printable-verified-invoice, #printable-verified-invoice * {
            visibility: visible;
          }
          #printable-verified-invoice {
            position: absolute;
            left: 0;
            top: 0;
            width: 100%;
            background: white !important;
            padding: 10px;
          }
          .no-print {
            display: none !important;
          }
        }
      `}</style>

      <div className="relative bg-[#112620] rounded-2xl max-w-3xl w-full shadow-2xl border border-emerald-800/60 overflow-hidden my-4 sm:my-8 flex flex-col max-h-[92vh] text-emerald-50">
        {/* Modal Top Header */}
        <div className="bg-[#0A1915] border-b border-emerald-800/60 text-white px-4 sm:px-6 py-3.5 flex items-center justify-between shadow-md shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-[#153D32] border border-emerald-700/60 flex items-center justify-center">
              <QrCode className="w-4 h-4 text-[#45EBBE]" />
            </div>
            <div>
              <h3 className="text-sm sm:text-base font-black tracking-tight flex flex-wrap items-center gap-2">
                <span>ইনভয়েস ও প্রেসক্রিপশন যাচাই</span>
                <span className="text-[10px] bg-[#153D32] text-[#45EBBE] border border-emerald-700/60 px-2 py-0.5 rounded-full font-bold">
                  ডিজিটাল ভেরিফিকেশন
                </span>
              </h3>
              <p className="text-[11px] text-emerald-200/75">
                ইকবাল ফার্মেসী ও ইকবাল ডেন্টাল কেয়ার (শাখা ১ ও ২)
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-xl text-emerald-300/70 hover:text-white hover:bg-[#153D32] transition-colors cursor-pointer"
            aria-label="Close"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Search Input Bar (Sticky under header) */}
        <div className="p-4 sm:p-5 bg-[#0E241E] border-b border-emerald-800/60 shrink-0">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              performSearch(searchTerm);
            }}
            className="flex flex-col sm:flex-row gap-2"
          >
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-emerald-400/60 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="ইনভয়েস কোড (যেমন: INV-261020-187) বা পেশেন্ট আইডি / ফোন..."
                className="w-full pl-10 pr-9 py-2.5 bg-[#0A1915] border border-emerald-800/60 rounded-xl text-xs sm:text-sm font-medium text-white placeholder:text-emerald-300/40 focus:outline-none focus:border-[#24CFA4] transition-all"
              />
              {searchTerm && (
                <button
                  type="button"
                  onClick={() => setSearchTerm('')}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-emerald-300/60 hover:text-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>
            <button
              type="submit"
              disabled={isSearching}
              className="px-5 py-2.5 bg-[#24CFA4] hover:bg-[#1EC097] disabled:opacity-50 text-[#042A21] rounded-xl text-xs sm:text-sm font-extrabold shadow-xs flex items-center justify-center gap-1.5 transition-all cursor-pointer shrink-0"
            >
              {isSearching ? (
                <>
                  <RefreshCw className="w-4 h-4 animate-spin" />
                  <span>যাচাই হচ্ছে...</span>
                </>
              ) : (
                <>
                  <Search className="w-4 h-4" />
                  <span>যাচাই করুন</span>
                </>
              )}
            </button>
          </form>

          {/* Quick Helper / Sample Tags */}
          <div className="mt-2.5 flex items-center flex-wrap gap-1.5 text-[11px] text-emerald-200/70">
            <span className="font-semibold text-emerald-100">উদাহরণ:</span>
            {localTransactions.filter((t) => t && t.invoiceNo).slice(0, 3).map((t) => (
              <button
                key={t.id || t.invoiceNo}
                type="button"
                onClick={() => {
                  setSearchTerm(t.invoiceNo);
                  performSearch(t.invoiceNo);
                }}
                className="px-2 py-0.5 rounded-lg bg-[#0A1915] border border-emerald-800/60 text-[#45EBBE] hover:border-[#24CFA4] hover:bg-[#153D32] font-mono text-[10.5px] transition-colors cursor-pointer"
              >
                {t.invoiceNo}
              </button>
            ))}
            <span className="text-emerald-700">|</span>
            <span className="text-[10.5px]">পেশেন্ট আইডি দিলে সকল ইনভয়েস সর্বশেষ তারিখ অনুসারে দেখতে পারবেন।</span>
          </div>
        </div>

        {/* Modal Main Content Area */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 bg-[#0B1F1A]">
          {searchError && (
            <div className="p-4 rounded-xl bg-rose-950/50 border border-rose-700/60 text-rose-200 text-xs sm:text-sm flex items-start gap-3 mb-4">
              <AlertCircle className="w-5 h-5 text-rose-400 shrink-0 mt-0.5" />
              <div>
                <p className="font-bold text-white">ইনভয়েস তথ্য পাওয়া যায়নি</p>
                <p className="mt-0.5 text-rose-200/80">{searchError}</p>
              </div>
            </div>
          )}

          {/* If an active invoice is selected: SHOW AUTHENTIC CASH MEMO */}
          {activeInvoice ? (
            <div className="space-y-4">
              {/* Top Controls Bar for Memo */}
              <div className="flex flex-wrap items-center justify-between gap-2 bg-[#112620] p-3 rounded-xl border border-emerald-800/60 shadow-xs no-print">
                <div className="flex items-center gap-2">
                  {matchedInvoices.length > 1 && (
                    <button
                      type="button"
                      onClick={() => setActiveInvoice(null)}
                      className="px-3 py-1.5 bg-[#0E241E] hover:bg-[#153D32] text-emerald-100 border border-emerald-800/60 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer"
                    >
                      <ArrowLeft className="w-3.5 h-3.5" />
                      <span>সকল ইনভয়েস তালিকা ({matchedInvoices.length})</span>
                    </button>
                  )}
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#153D32] text-[#45EBBE] text-xs font-bold border border-emerald-700/60">
                    <CheckCircle2 className="w-3.5 h-3.5 text-[#24CFA4]" />
                    <span>যাচাইকৃত আসল ক্যাশ মেমো</span>
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {onSendToPurchaseCart && parsedItems.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        onSendToPurchaseCart(parsedItems, activeInvoice.partyName);
                        onClose();
                      }}
                      className="px-3 py-1.5 bg-indigo-500/20 hover:bg-indigo-500/35 text-indigo-200 border border-indigo-500/50 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer"
                    >
                      <Layers className="w-3.5 h-3.5" />
                      <span>ক্রয় কার্টে যুক্ত করুন</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => handleCopyVerificationLink(activeInvoice.invoiceNo)}
                    className="px-3 py-1.5 bg-[#0E241E] hover:bg-[#153D32] text-emerald-100 border border-emerald-800/60 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer"
                  >
                    {copiedLink ? <Check className="w-3.5 h-3.5 text-[#45EBBE]" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedLink ? 'লিংক কপি হয়েছে!' : 'লিংক কপি'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={handlePrint}
                    className="px-4 py-1.5 bg-[#24CFA4] hover:bg-[#1EC097] text-[#042A21] rounded-xl text-xs font-extrabold flex items-center gap-1.5 shadow-xs transition-colors cursor-pointer"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    <span>প্রিন্ট / ডাউনলোড</span>
                  </button>
                </div>
              </div>

              {/* Printable Cash Memo & Prescription Pad */}
              <div
                id="printable-verified-invoice"
                ref={printContainerRef}
                className="bg-white rounded-xl border-2 border-[#2a6d70] shadow-md overflow-hidden text-slate-900 max-w-2xl mx-auto"
              >
                {/* Top Thin Teal Rule */}
                <div className="h-1.5 bg-gradient-to-r from-[#1b6b57] via-[#2a6d70] to-[#1b6b57]" />

                {/* Split Doctor/Pharmacy Header + Dark Teal Chamber Box */}
                <div className="p-3 sm:p-4 bg-white flex flex-col sm:flex-row sm:items-stretch justify-between gap-3">
                  <div className="sm:w-[44%] text-left space-y-0.5">
                    <div className="border-t-2 border-[#2a6d70] pt-1">
                      <h2 className="text-lg sm:text-xl font-black text-[#8b1538] tracking-tight leading-tight">
                        ডেন্টিস্ট: ইকবাল মাহমুদ
                      </h2>
                    </div>
                    <p className="text-[10.5px] font-bold text-slate-800 leading-snug">
                      ডি.এম.টি.ডি (ডেন্টাল) · এস.ডি.এম.এস (ঢাকা) · এস.ডি.এস.পি (ঢাকা)
                    </p>
                    <p className="text-[11px] font-extrabold text-[#1b6b57]">
                      ফার্মাসিস্ট: {getFacilityName(activeInvoice.selectedSeal)}
                    </p>
                    <p className="text-[10.5px] font-semibold text-slate-800">
                      ওরাল এন্ড ডেন্টাল টেকনোলজিষ্ট
                    </p>
                    <p className="text-[11px] font-mono font-black text-[#8b1538]">
                      মোবাইল: 01812-358839, 01315645076
                    </p>
                  </div>

                  <div className="flex-1 bg-[#2a6d70] text-white rounded-md p-2.5 shadow-2xs">
                    <div className="text-center font-extrabold text-xs text-teal-100 border-b border-teal-400/40 pb-1 mb-1.5">
                      চেম্বার:
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[10px] leading-snug">
                      <div className="sm:border-r border-teal-400/40 sm:pr-2">
                        <div className="font-bold text-white text-[11px]">ইকবাল ডেন্টাল কেয়ার-২</div>
                        <div className="text-teal-100 text-[9.5px]">(ওদারহাট ডেন্টাল কেয়ার)</div>
                        <div className="text-teal-50/90 mt-0.5 text-[9px]">
                          উদয় সাধুরহাট, পশ্চিম বাজার, পানা মিয়া স্কুল গেইট (ইউনিয়ন পরিষদ রোড), সদর, নোয়াখালী।
                        </div>
                      </div>
                      <div className="sm:pl-1">
                        <div className="font-bold text-white text-[11px]">ইকবাল ডেন্টাল কেয়ার-১</div>
                        <div className="text-teal-50/90 mt-0.5 text-[9.5px]">
                          নতুনহাট, দক্ষিণ বাজার, চন্দ্রগঞ্জ, লক্ষ্মীপুর।
                        </div>
                        <div className="mt-1 text-[9px] text-teal-100 border-t border-teal-400/40 pt-0.5">
                          ড্রাগ লাইসেন্স: LP-3577 · DGDA-12904
                        </div>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Soft Pink Patient / Memo Strip */}
                <div className="bg-[#f4c6de] border-y border-[#df9ec0] px-3 sm:px-4 py-1.5 text-[11px] font-semibold text-slate-900 flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
                  <div>
                    <span className="font-bold italic">Name:</span>{' '}
                    <span className="font-bold">{activeInvoice.partyName || 'সাধারণ ক্রেতা'}</span>
                    {activeInvoice.partyPhone && (
                      <span className="ml-1.5 font-mono text-[10px] text-slate-700">({activeInvoice.partyPhone})</span>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-0.5">
                    <span>
                      <span className="font-bold italic">Age:</span> {activeInvoice.patientAge || '—'}
                    </span>
                    <span>
                      <span className="font-bold italic">Sex:</span> {activeInvoice.patientSex || '—'}
                    </span>
                    <span>
                      <span className="font-bold italic">Date:</span>{' '}
                      <span className="font-mono font-bold">{activeInvoice.dateStr}</span>
                    </span>
                    <span className="font-mono text-[10px] px-1.5 py-0.2 bg-white/80 rounded border border-[#d082aa] font-bold">
                      {activeInvoice.invoiceNo}
                    </span>
                  </div>
                </div>

                {/* Two-Column Pad Body: Pale-Yellow Left Checklist + Ice-Blue Right Rx Area */}
                <div className="flex flex-row items-stretch">
                  {/* Left Pale-Yellow Clinical Column */}
                  <div className="w-[27%] shrink-0 bg-[#eef0aa] border-r-2 border-slate-500 p-2.5 flex flex-col justify-between text-[10px] text-slate-900">
                    <div className="space-y-1">
                      {(activeInvoice.selectedSeal === 'dental_care_1' ||
                      activeInvoice.selectedSeal === 'dental_care_2' ||
                      String(activeInvoice.selectedSeal || '') === 'dental_1' ||
                      String(activeInvoice.selectedSeal || '') === 'dental_2'
                        ? [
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
                          ]
                        : [
                            'রক্তচাপ (BP)',
                            'ডায়াবেটিস (RBS)',
                            'তাপমাত্রা (Temp)',
                            'ওজন (Weight)',
                            'নাড়ির গতি (Pulse)',
                            'প্রধান লক্ষণ (Symptoms)',
                            'প্রাথমিক পরামর্শ (Advice)',
                          ]
                      ).map((label) => {
                        const val = activeInvoice.dentalClinical?.[label];
                        return (
                          <div key={label} className="leading-tight border-b border-amber-700/15 pb-0.5">
                            <span className="font-bold block">{label}:</span>
                            {val && val.trim() ? (
                              <span className="text-[9.5px] font-mono text-teal-950 font-semibold break-words">
                                {val}
                              </span>
                            ) : null}
                          </div>
                        );
                      })}
                    </div>
                    <div className="pt-3 border-t border-amber-700/20 mt-2">
                      <span className="font-bold">Inv.</span>{' '}
                      <span className="font-mono text-[9.5px]">
                        {activeInvoice.dentalClinical?.['Inv.'] ||
                          activeInvoice.dentalClinical?.['পরীক্ষা-নিরীক্ষা (Inv.)'] ||
                          ''}
                      </span>
                    </div>
                  </div>

                  {/* Right Ice-Blue Rx Area */}
                  <div className="flex-1 min-w-0 bg-[#eef4f8] p-3 sm:p-4 flex flex-col justify-between relative">
                    <div>
                      <div className="flex items-center justify-between border-b border-slate-300 pb-1.5 mb-2.5">
                        <span className="text-2xl font-serif font-black italic text-slate-900 underline decoration-2">
                          R<sub>x</sub>
                        </span>
                        <div className="text-right text-[10px] font-mono">
                          {activeInvoice.txType === 'sales_return' && (
                            <span className="px-2 py-0.5 rounded bg-rose-700 text-white font-bold mr-1">
                              CREDIT NOTE / RETURN
                            </span>
                          )}
                          <span className="text-slate-600 font-semibold">
                            অপারেটর: {activeInvoice.staffRole === 'owner' ? 'Owner' : activeInvoice.staffName || 'Staff'}
                          </span>
                        </div>
                      </div>

                      {/* Medicines Table */}
                      <div className="bg-white/85 border border-slate-300 rounded-lg overflow-hidden mb-3">
                        <table className="w-full text-xs text-left">
                          <thead className="bg-[#dce8f0] text-slate-800 text-[10.5px] font-bold border-b border-slate-300">
                            <tr>
                              <th className="py-1.5 px-2 text-center w-8">ক্র.</th>
                              <th className="py-1.5 px-2">ওষুধের নাম ও সেবনবিধি</th>
                              <th className="py-1.5 px-2 text-right">দর</th>
                              <th className="py-1.5 px-2 text-center">পরিমাণ</th>
                              <th className="py-1.5 px-2 text-right">মোট</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-200 font-medium text-[11px]">
                            {parsedItems.map((item, idx) => (
                              <tr key={idx}>
                                <td className="py-1.5 px-2 text-center font-mono text-[10.5px] text-slate-500">
                                  {idx + 1}
                                </td>
                                <td className="py-1.5 px-2">
                                  <span className="font-bold text-slate-900 block leading-tight">
                                    {item.formPrefix ? `${item.formPrefix.charAt(0).toUpperCase() + item.formPrefix.slice(1)}. ` : ''}
                                    {item.cleanName || item.brandAndStrength}
                                  </span>
                                  {item.dosageInstruction && (
                                    <span className="text-[10px] font-mono text-rose-700 font-bold block mt-0.5">
                                      {item.dosageInstruction}
                                    </span>
                                  )}
                                </td>
                                <td className="py-1.5 px-2 text-right font-mono tabular-nums">
                                  ৳{formatCleanMoney(item.unitPrice)}
                                </td>
                                <td className="py-1.5 px-2 text-center font-mono font-bold tabular-nums">
                                  {item.qty}
                                </td>
                                <td className="py-1.5 px-2 text-right font-mono font-bold tabular-nums text-slate-900">
                                  ৳{formatCleanMoney(item.lineTotal)}
                                </td>
                              </tr>
                            ))}
                            {parsedItems.length === 0 && (
                              <tr>
                                <td colSpan={5} className="py-3 px-3 text-center text-slate-500 text-xs">
                                  {activeInvoice.itemsSummary || 'কোনো আইটেম রেকর্ড পাওয়া যায়নি'}
                                </td>
                              </tr>
                            )}
                          </tbody>
                        </table>
                      </div>

                      {/* Financial Summary */}
                      <div className="bg-white/90 p-2.5 rounded-lg border border-slate-300 text-xs space-y-1">
                        <div className="flex justify-between text-slate-600">
                          <span>মোট মূল্য (Sub-total):</span>
                          <span className="font-mono font-semibold tabular-nums">
                            ৳{formatCleanMoney(activeInvoice.subTotal ?? activeInvoice.grandTotal ?? 0)}
                          </span>
                        </div>
                        {Number(activeInvoice.vat || 0) > 0 && (
                          <div className="flex justify-between text-amber-800 font-medium">
                            <span>ভ্যাট (VAT):</span>
                            <span className="font-mono tabular-nums">+৳{formatCleanMoney(activeInvoice.vat ?? 0)}</span>
                          </div>
                        )}
                        {Number(activeInvoice.discount || 0) > 0 && (
                          <div className="flex justify-between text-rose-700 font-medium">
                            <span>ছাড় (Discount):</span>
                            <span className="font-mono tabular-nums">-৳{formatCleanMoney(activeInvoice.discount ?? 0)}</span>
                          </div>
                        )}
                        <div className="flex justify-between text-slate-900 font-black text-sm border-t border-slate-300 pt-1">
                          <span>সর্বমোট বিল:</span>
                          <span className="font-mono tabular-nums text-[#1b6b57]">
                            ৳{formatCleanMoney(activeInvoice.grandTotal ?? 0)}
                          </span>
                        </div>
                        <div className="flex justify-between text-emerald-800 font-semibold">
                          <span>পরিশোধ ({(activeInvoice.paymentMethod || 'CASH').toUpperCase()}):</span>
                          <span className="font-mono tabular-nums">৳{formatCleanMoney(activeInvoice.paidAmount ?? 0)}</span>
                        </div>
                        <div className="flex justify-between font-bold border-t border-slate-200 pt-0.5">
                          <span
                            className={
                              Number(activeInvoice.dueAmount || 0) > 0
                                ? 'text-rose-700'
                                : activeInvoice.reconciledIntoInvoiceNo
                                ? 'text-indigo-700'
                                : 'text-emerald-700'
                            }
                          >
                            {Number(activeInvoice.dueAmount || 0) > 0
                              ? 'বকেয়া (DUE):'
                              : activeInvoice.reconciledIntoInvoiceNo
                              ? 'বকেয়া (Due):'
                              : 'স্ট্যাটাস:'}
                          </span>
                          <span
                            className={`font-mono tabular-nums ${
                              Number(activeInvoice.dueAmount || 0) > 0
                                ? 'text-rose-700 font-black'
                                : activeInvoice.reconciledIntoInvoiceNo
                                ? 'text-indigo-700 font-bold'
                                : 'text-emerald-700 font-bold'
                            }`}
                          >
                            {Number(activeInvoice.dueAmount || 0) > 0
                              ? `৳${formatCleanMoney(activeInvoice.dueAmount ?? 0)}`
                              : activeInvoice.reconciledIntoInvoiceNo
                              ? '৳0.00 (বাদ দেওয়া হয়েছে)'
                              : 'সম্পূর্ণ পরিশোধিত (PAID)'}
                          </span>
                        </div>
                        {activeInvoice.reconciledIntoInvoiceNo && (
                          <div className="mt-1 p-1.5 rounded bg-indigo-50 border border-indigo-200 text-indigo-900 font-sans font-bold text-[10.5px]">
                            ✓ সমন্বয় করা হয়েছে{' '}
                            <button
                              type="button"
                              onClick={() => {
                                const normNo = (activeInvoice.reconciledIntoInvoiceNo || '').trim().toLowerCase();
                                const target =
                                  (activeInvoice.reconciledIntoTxId &&
                                    localTransactions.find((t) => t.id === activeInvoice.reconciledIntoTxId)) ||
                                  localTransactions.find(
                                    (t) => (t.invoiceNo || '').trim().toLowerCase() === normNo
                                  );
                                if (target) setActiveInvoice(target);
                              }}
                              className="font-mono underline hover:text-indigo-700 cursor-pointer"
                              title="ক্লিক করে সমন্বয় করা ইনভয়েসটিতে যান"
                            >
                              {activeInvoice.reconciledIntoInvoiceNo}
                            </button>{' '}
                            নাম্বার ইনভয়েস এ
                          </div>
                        )}
                        {activeInvoice.reconciledFromInvoices && activeInvoice.reconciledFromInvoices.length > 0 && (
                          <div className="mt-1 p-1.5 rounded bg-emerald-50 border border-emerald-200 text-emerald-900 font-sans font-bold text-[10.5px] flex flex-wrap items-center gap-1">
                            <span>✓ পূর্বের সমন্বয়:</span>
                            {activeInvoice.reconciledFromInvoices.map((r, idx) => (
                              <React.Fragment key={r.txId || r.invoiceNo}>
                                {idx > 0 && <span>,</span>}
                                <button
                                  type="button"
                                  onClick={() => {
                                    const normNo = (r.invoiceNo || '').trim().toLowerCase();
                                    const target =
                                      (r.txId && localTransactions.find((t) => t.id === r.txId)) ||
                                      localTransactions.find(
                                        (t) => (t.invoiceNo || '').trim().toLowerCase() === normNo
                                      );
                                    if (target) setActiveInvoice(target);
                                  }}
                                  className="font-mono underline hover:text-emerald-700 cursor-pointer"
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

                    {/* Bottom Right Circular Seal + Date + QR Code */}
                    <div className="pt-4 mt-3 border-t border-slate-300 flex flex-wrap items-end justify-between gap-3">
                      {qrDataUrl && (
                        <div className="flex items-center gap-2">
                          <div className="p-0.5 bg-white border border-slate-300 rounded">
                            <img
                              src={qrDataUrl}
                              alt={`QR Verification for ${activeInvoice.invoiceNo}`}
                              className="w-14 h-14"
                            />
                          </div>
                          <div className="text-[8.5px] font-mono text-slate-700 leading-tight">
                            <div className="font-bold">যাচাই QR কোড</div>
                            <div>{activeInvoice.invoiceNo}</div>
                            <div>৳{Math.round(activeInvoice.grandTotal)}</div>
                          </div>
                        </div>
                      )}

                      <div className="flex flex-col items-center ml-auto">
                        <div className="w-24 h-24 rounded-full border-2 border-slate-900 p-1 flex items-center justify-center bg-white/75">
                          <div className="w-full h-full rounded-full border border-slate-800 flex flex-col items-center justify-center text-center p-1 text-slate-950">
                            <div className="text-[9px] font-black leading-tight">ইকবাল ফার্মেসী</div>
                            <div className="text-[7px] tracking-widest text-slate-600 my-1">.............</div>
                            <div className="text-[7px] font-bold leading-tight">নতুনহাট, চন্দ্রগঞ্জ, লক্ষ্মীপুর</div>
                          </div>
                        </div>
                        <div className="text-[10.5px] font-mono font-bold text-slate-900 mt-1">
                          Date: {activeInvoice.dateStr || '---/-----/-----'}
                        </div>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Bottom Full-Width Dark Teal Strip */}
                <div className="bg-[#1b6b57] text-white text-center font-bold py-2 px-3 text-xs tracking-wide">
                  পরবর্তী সাক্ষাতের সময় ব্যবস্থাপত্র সঙ্গে আনবেন।
                </div>
              </div>
            </div>
          ) : matchedInvoices.length > 0 ? (
            /* Mode 2: Multiple Invoices / Patient Invoices sorted latest first */
            <div className="space-y-4">
              {patientSummary && (
                <div className="bg-[#112620] border border-emerald-700/60 text-white p-4 rounded-2xl shadow-md">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-emerald-800/60">
                    <div>
                      <span className="text-[10px] uppercase tracking-wider text-[#45EBBE] font-bold block">
                        রোগী / গ্রাহকের প্রোফাইল ও ইনভয়েস হিস্টোরি
                      </span>
                      <h4 className="text-base sm:text-lg font-black text-white">{patientSummary.name}</h4>
                      <p className="text-xs text-emerald-200/80 font-mono">
                        পেশেন্ট আইডি: <span className="font-bold text-white">{patientSummary.patientId}</span> · ফোন: {patientSummary.phone}
                      </p>
                    </div>
                    <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#153D32] border border-emerald-700/60 text-[#45EBBE] text-xs font-bold self-start sm:self-auto">
                      <Clock className="w-3.5 h-3.5 text-[#24CFA4]" />
                      <span>সর্বশেষ তারিখের ক্রম অনুসারে ({patientSummary.totalInvoices} টি ইনভয়েস)</span>
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-2 mt-3 text-center">
                    <div className="bg-[#0A1915] border border-emerald-800/60 rounded-xl p-2.5">
                      <p className="text-[10px] text-emerald-200/70">মোট সেবা/বিল</p>
                      <p className="text-sm font-black font-mono tabular-nums text-white">৳{formatCleanMoney(patientSummary.totalAmount)}</p>
                    </div>
                    <div className="bg-[#0A1915] border border-emerald-800/60 rounded-xl p-2.5">
                      <p className="text-[10px] text-emerald-200/70">পরিশোধিত</p>
                      <p className="text-sm font-black font-mono tabular-nums text-[#45EBBE]">৳{formatCleanMoney(patientSummary.totalPaid)}</p>
                    </div>
                    <div className="bg-[#0A1915] border border-emerald-800/60 rounded-xl p-2.5">
                      <p className="text-[10px] text-emerald-200/70">মোট বকেয়া</p>
                      <p className={`text-sm font-black font-mono tabular-nums ${patientSummary.totalDue > 0 ? 'text-rose-400 font-bold' : 'text-emerald-200/60'}`}>
                        ৳{formatCleanMoney(patientSummary.totalDue)}
                      </p>
                    </div>
                  </div>
                </div>
              )}

              <div className="space-y-2.5">
                <div className="flex items-center justify-between text-xs font-bold text-emerald-100 px-1">
                  <span>ইনভয়েস সমূহের তালিকা (সর্বশেষ তারিখ প্রথমে)</span>
                  <span className="text-emerald-200/60 font-normal">যেকোনো ইনভয়েসে ক্লিক করে মূল মেমো দেখুন</span>
                </div>

                {matchedInvoices.map((inv) => (
                  <div
                    key={inv.id || inv.invoiceNo}
                    onClick={() => setActiveInvoice(inv)}
                    className="bg-[#112620] p-3.5 rounded-2xl border border-emerald-800/60 hover:border-[#24CFA4] hover:bg-[#0E241E] transition-all cursor-pointer flex flex-col sm:flex-row sm:items-center justify-between gap-3 group"
                  >
                    <div className="flex items-start gap-3">
                      <div className="w-10 h-10 rounded-xl bg-[#153D32] border border-emerald-700/60 text-[#45EBBE] flex items-center justify-center shrink-0 group-hover:bg-[#24CFA4] group-hover:text-[#042A21] transition-colors">
                        <FileText className="w-5 h-5" />
                      </div>
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono font-bold text-white text-sm">
                            {inv.invoiceNo}
                          </span>
                          <span className="text-[10.5px] px-2 py-0.5 rounded-full font-bold bg-[#0A1915] text-emerald-200 border border-emerald-800/60">
                            {getFacilityName(inv.selectedSeal)}
                          </span>
                        </div>
                        <p className="text-xs text-emerald-200/70 mt-0.5 flex flex-wrap items-center gap-2">
                          <span className="flex items-center gap-1">
                            <Calendar className="w-3 h-3 text-emerald-400/70" />
                            <span className="font-mono tabular-nums">তারিখ: {inv.dateStr}</span>
                          </span>
                          <span>·</span>
                          <span>{inv.partyName || 'সাধারণ ক্রেতা'}</span>
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center justify-between sm:justify-end gap-3 pt-2 sm:pt-0 border-t sm:border-t-0 border-emerald-800/50">
                      <div className="text-left sm:text-right">
                        <p className="text-sm font-black font-mono tabular-nums text-white">
                          ৳{formatCleanMoney(inv.grandTotal)}
                        </p>
                        <span
                          className={`text-[10px] font-bold px-2 py-0.5 rounded-full inline-block ${
                            inv.dueAmount > 0
                              ? 'bg-rose-950/60 text-rose-300 border border-rose-700/60'
                              : inv.reconciledIntoInvoiceNo
                              ? 'bg-sky-950/60 text-sky-200 border border-sky-700/60'
                              : 'bg-[#153D32] text-[#45EBBE] border border-emerald-700/60'
                          }`}
                        >
                          {inv.dueAmount > 0
                            ? `বকেয়া ৳${formatCleanMoney(inv.dueAmount)}`
                            : inv.reconciledIntoInvoiceNo
                            ? `সমন্বয় করা হয়েছে ${inv.reconciledIntoInvoiceNo} নাম্বার ইনভয়েস এ`
                            : 'পরিশোধিত (PAID)'}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setActiveInvoice(inv);
                        }}
                        className="px-3 py-1.5 bg-[#24CFA4] hover:bg-[#1EC097] text-[#042A21] rounded-xl text-xs font-extrabold flex items-center gap-1 transition-colors shadow-xs cursor-pointer"
                      >
                        <span>মেমো দেখুন</span>
                        <ChevronRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            /* Mode 3: Initial Empty State */
            <div className="text-center py-10 px-4 space-y-4 max-w-md mx-auto">
              <div className="w-16 h-16 rounded-2xl bg-[#153D32] border border-emerald-700/60 text-[#45EBBE] flex items-center justify-center mx-auto shadow-inner">
                <QrCode className="w-8 h-8" />
              </div>
              <div className="space-y-1">
                <h4 className="text-base font-bold text-white">
                  ইনভয়েস বা প্রেসক্রিপশন নম্বর দিয়ে খুঁজুন
                </h4>
                <p className="text-xs text-emerald-200/75 leading-relaxed">
                  আপনার ক্যাশ মেমোতে থাকা QR কোডটি স্ক্যান করলে বা উপরের সার্চ বক্সে ইনভয়েস নম্বর অথবা পেশেন্ট আইডি লিখলে সম্পূর্ণ মেমো দেখতে পারবেন এবং পুনরায় প্রিন্ট বা সংরক্ষণ করতে পারবেন।
                </p>
              </div>

              <div className="bg-[#112620] p-4 rounded-2xl border border-emerald-800/60 text-left text-xs space-y-2">
                <p className="font-bold text-white flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4 text-[#45EBBE]" />
                  <span>ডিজিটাল যাচাই সুবিধার বৈশিষ্ট্য:</span>
                </p>
                <ul className="text-emerald-200/75 space-y-1 pl-5 list-disc text-[11px]">
                  <li>আসল ঔষধ ও নির্ধারিত দামের সঠিক নিশ্চয়তা</li>
                  <li>রোগীর পূর্ববর্তী সকল প্রেসক্রিপশন ও বিলের ইতিহাস</li>
                  <li>যেকোনো সময় পুনরায় প্রিন্ট বা ডাউনলোড করার সুযোগ</li>
                  <li>ড্রাগ লাইসেন্স ও রেজিস্টার্ড ফার্মাসিস্ট সিল সংবলিত মেমো</li>
                </ul>
              </div>
            </div>
          )}
        </div>

        {/* Modal Footer */}
        <div className="px-4 py-3 bg-[#0A1915] border-t border-emerald-800/60 flex items-center justify-between text-xs text-emerald-200/70 shrink-0">
          <span className="flex items-center gap-1.5">
            <ShieldCheck className="w-4 h-4 text-[#45EBBE]" />
            <span className="font-semibold text-white">ইকবাল হেলথকেয়ার নিরাপদ ভেরিফিকেশন সিস্টেম</span>
          </span>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 bg-[#0E241E] hover:bg-[#153D32] border border-emerald-800/60 text-emerald-100 rounded-xl font-bold transition-colors cursor-pointer"
          >
            বন্ধ করুন
          </button>
        </div>
      </div>
    </div>
  );
};
