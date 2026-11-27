import React, { useMemo, useState } from 'react';
import { Banknote, CheckCircle2, Download, Printer, X } from 'lucide-react';
import { getTodayDateStr } from '../data/demoSeedData';
import { CashClosingRecord, Transaction } from '../types';
import { downloadUtf8BomCsv } from '../utils/exportReports';
import { computeExpectedCashForDate } from '../utils/pharmacyIntelligence';
import { postCashClosing } from '../utils/persistentStorage';

interface CashClosingModalProps {
  isOpen: boolean;
  onClose: () => void;
  transactions: Transaction[];
  cashClosings: CashClosingRecord[];
  activeStaffName: string;
  shopId?: string;
  onSaved: (closing: CashClosingRecord, allClosings: CashClosingRecord[]) => void;
}

const BDT_NOTES = [1000, 500, 200, 100, 50, 20, 10, 5, 2, 1] as const;

export const CashClosingModal: React.FC<CashClosingModalProps> = ({
  isOpen,
  onClose,
  transactions,
  cashClosings,
  activeStaffName,
  shopId,
  onSaved,
}) => {
  const [dateStr, setDateStr] = useState(getTodayDateStr());
  const [openingCashStr, setOpeningCashStr] = useState('0');
  const [noteCounts, setNoteCounts] = useState<Record<string, string>>({});
  const [manualCountedStr, setManualCountedStr] = useState('');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; msg: string } | null>(null);

  const openingCash = Math.max(0, parseFloat(openingCashStr) || 0);

  const summary = useMemo(
    () => computeExpectedCashForDate(transactions, dateStr, openingCash),
    [transactions, dateStr, openingCash]
  );

  const denominationBreakdown = useMemo(() => {
    const out: Record<string, number> = {};
    for (const denom of BDT_NOTES) {
      const cnt = Math.max(0, Math.floor(Number(noteCounts[String(denom)] || 0)));
      if (cnt > 0) out[String(denom)] = cnt;
    }
    return out;
  }, [noteCounts]);

  const notesSum = useMemo(() => {
    let total = 0;
    for (const denom of BDT_NOTES) {
      total += denom * (denominationBreakdown[String(denom)] || 0);
    }
    return total;
  }, [denominationBreakdown]);

  const countedCash =
    manualCountedStr.trim() !== '' ? Math.max(0, parseFloat(manualCountedStr) || 0) : notesSum;

  const variance = Number((countedCash - summary.expectedCash).toFixed(2));

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    try {
      const res = await postCashClosing({
        shopId,
        dateStr,
        closedBy: activeStaffName || 'Owner',
        openingCash: summary.openingCash,
        cashSalesTotal: summary.cashSalesTotal,
        cashDueCollected: summary.cashDueCollected,
        cashPurchasesPaid: summary.cashPurchasesPaid,
        cashRefundsPaid: summary.cashRefundsPaid,
        expectedCash: summary.expectedCash,
        countedCash,
        variance,
        notes: notes.trim(),
        denominationBreakdown,
      });
      if (res.closing) {
        onSaved(res.closing, res.closings);
        setFeedback({ type: 'ok', msg: `${dateStr} তারিখের ক্যাশ ক্লোজিং সফলভাবে সংরক্ষিত হয়েছে!` });
        setNotes('');
      }
    } catch (err: any) {
      setFeedback({ type: 'err', msg: err?.message || 'ক্যাশ ক্লোজিং সংরক্ষণ করা যায়নি' });
    } finally {
      setSaving(false);
    }
  };

  const handleExportHistoryCsv = () => {
    downloadUtf8BomCsv(
      `iqbal-pharmacy-cash-closings-${dateStr}.csv`,
      ['তারিখ', 'ক্লোজকারী', 'প্রারম্ভিক ক্যাশ', 'নগদ বিক্রি', 'বকেয়া আদায়', 'নগদ ক্রয়', 'রিফান্ড', 'সম্ভাব্য ক্যাশ', 'গণনাকৃত ক্যাশ', 'পার্থক্য', 'নোট'],
      cashClosings.map((c) => [
        c.dateStr,
        c.closedBy,
        c.openingCash,
        c.cashSalesTotal,
        c.cashDueCollected,
        c.cashPurchasesPaid,
        c.cashRefundsPaid,
        c.expectedCash,
        c.countedCash,
        c.variance,
        c.notes || '',
      ])
    );
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4 overflow-y-auto">
      <div className="bg-[#0B1F1A] border border-emerald-800/60 rounded-2xl w-full max-w-4xl max-h-[92vh] flex flex-col shadow-2xl text-emerald-50 overflow-hidden my-auto">
        <div className="px-4 sm:px-6 py-4 bg-[#112620] border-b border-emerald-800/60 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#24CFA4]/20 border border-[#24CFA4]/40 text-[#45EBBE] flex items-center justify-center">
              <Banknote className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-extrabold text-white">
                দৈনিক ক্যাশ ক্লোজিং ও মিলকরণ (End-of-Day Cash Register)
              </h2>
              <p className="text-xs text-emerald-200/70">
                নোট গণনা, প্রত্যাশিত ক্যাশ এবং পার্থক্য (Variance) হিসাব সংরক্ষণ
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleExportHistoryCsv}
              className="px-3 py-1.5 rounded-xl bg-[#153D32] hover:bg-[#1B4E40] border border-emerald-700/50 text-[#45EBBE] text-xs font-bold flex items-center gap-1 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              CSV
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="hidden sm:flex px-3 py-1.5 rounded-xl bg-[#0E241E] border border-emerald-800/60 text-emerald-100 text-xs font-bold items-center gap-1 cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              প্রিন্ট
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-xl bg-[#0A1915] hover:bg-rose-950/60 border border-emerald-800/60 text-emerald-200 hover:text-white cursor-pointer"
              aria-label="বন্ধ করুন"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="p-4 sm:p-5 space-y-5 overflow-y-auto flex-1">
          <form onSubmit={handleSave} className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            {/* Left: System Expected Cash Calculation */}
            <div className="lg:col-span-5 bg-[#112620] border border-emerald-800/50 rounded-2xl p-4 space-y-3">
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] font-semibold text-emerald-200/80 mb-1">
                    তারিখ নির্বাচন
                  </label>
                  <input
                    type="date"
                    value={dateStr}
                    onChange={(e) => setDateStr(e.target.value)}
                    className="w-full px-2.5 py-2 rounded-xl bg-[#0A1915] border border-emerald-800/60 text-xs font-mono text-white focus:border-[#24CFA4] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-emerald-200/80 mb-1">
                    প্রারম্ভিক ক্যাশ (৳)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={openingCashStr}
                    onChange={(e) => setOpeningCashStr(e.target.value)}
                    className="w-full px-2.5 py-2 rounded-xl bg-[#0A1915] border border-emerald-800/60 text-xs font-mono tabular-nums text-white focus:border-[#24CFA4] focus:outline-none"
                  />
                </div>
              </div>

              <div className="bg-[#0A1915] border border-emerald-800/50 rounded-xl p-3 space-y-2 text-xs font-mono tabular-nums">
                <div className="flex justify-between text-emerald-200/80">
                  <span className="font-sans">+ প্রারম্ভিক ক্যাশ:</span>
                  <span>৳{summary.openingCash.toFixed(2)}</span>
                </div>
                <div className="flex justify-between text-[#45EBBE]">
                  <span className="font-sans">+ নগদ বিক্রি:</span>
                  <span>৳{summary.cashSalesTotal.toFixed(2)}</span>
                </div>
                <div className="flex justify-between text-emerald-300">
                  <span className="font-sans">+ নগদ বকেয়া আদায়:</span>
                  <span>৳{summary.cashDueCollected.toFixed(2)}</span>
                </div>
                <div className="flex justify-between text-rose-300">
                  <span className="font-sans">- নগদ ক্রয়/সাপ্লায়ার পেমেন্ট:</span>
                  <span>৳{summary.cashPurchasesPaid.toFixed(2)}</span>
                </div>
                <div className="flex justify-between text-amber-300">
                  <span className="font-sans">- ক্রেতা রিফান্ড (ফেরত):</span>
                  <span>৳{summary.cashRefundsPaid.toFixed(2)}</span>
                </div>
                <div className="pt-2 border-t border-emerald-800/60 flex justify-between text-sm font-extrabold text-white">
                  <span className="font-sans">প্রত্যাশিত ক্যাশ (Expected):</span>
                  <span className="text-[#45EBBE]">৳{summary.expectedCash.toFixed(2)}</span>
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-emerald-200/80 mb-1">
                  অথবা সরাসরি হাতে থাকা মোট ক্যাশ লিখুন (ঐচ্ছিক)
                </label>
                <input
                  type="number"
                  min="0"
                  step="any"
                  value={manualCountedStr}
                  onChange={(e) => setManualCountedStr(e.target.value)}
                  placeholder={`নোট গণনা অনুযায়ী: ৳${notesSum}`}
                  className="w-full px-3 py-2 rounded-xl bg-[#0A1915] border border-emerald-800/60 text-sm font-mono tabular-nums text-white focus:border-[#24CFA4] focus:outline-none"
                />
              </div>

              <div
                className={`p-3 rounded-xl border text-xs flex items-center justify-between font-mono tabular-nums ${
                  Math.abs(variance) < 0.01
                    ? 'bg-emerald-950/60 border-emerald-700/60 text-[#45EBBE]'
                    : variance > 0
                    ? 'bg-sky-950/60 border-sky-700/60 text-sky-300'
                    : 'bg-rose-950/60 border-rose-700/60 text-rose-300'
                }`}
              >
                <span className="font-sans font-bold">
                  পার্থক্য (Variance): {Math.abs(variance) < 0.01 ? 'একদম সঠিক ✓' : variance > 0 ? 'অতিরিক্ত ক্যাশ' : 'ক্যাশ ঘাটতি'}
                </span>
                <span className="text-sm font-extrabold">
                  {variance >= 0 ? '+' : ''}৳{variance.toFixed(2)}
                </span>
              </div>
            </div>

            {/* Right: BDT Denomination Counter & Save */}
            <div className="lg:col-span-7 bg-[#112620] border border-emerald-800/50 rounded-2xl p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-white">টাকার নোট গণনা (BDT Notes)</h3>
                <span className="text-xs font-mono tabular-nums font-bold text-[#45EBBE]">
                  নোটের মোট: ৳{notesSum.toLocaleString('en-BD')}
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                {BDT_NOTES.map((denom) => {
                  const cnt = noteCounts[String(denom)] || '';
                  const sub = denom * Math.max(0, Math.floor(Number(cnt || 0)));
                  return (
                    <div
                      key={denom}
                      className="bg-[#0A1915] border border-emerald-800/50 rounded-xl p-2 space-y-1"
                    >
                      <div className="flex items-center justify-between text-[11px] font-mono">
                        <span className="font-bold text-emerald-200">৳{denom}</span>
                        {sub > 0 && <span className="text-[#45EBBE]">={sub}</span>}
                      </div>
                      <input
                        type="number"
                        min="0"
                        step="1"
                        value={cnt}
                        onChange={(e) =>
                          setNoteCounts((prev) => ({ ...prev, [String(denom)]: e.target.value }))
                        }
                        placeholder="০ টি"
                        className="w-full px-2 py-1 rounded-lg bg-[#112620] border border-emerald-800/60 text-xs font-mono tabular-nums text-white text-center focus:border-[#24CFA4] focus:outline-none"
                      />
                    </div>
                  );
                })}
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-emerald-200/80 mb-1">
                  মন্তব্য / নোট (ঐচ্ছিক)
                </label>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="যেমন: রাত ১০টায় ক্যাশ মিলিয়ে বুঝে নেওয়া হলো..."
                  className="w-full px-3 py-2 rounded-xl bg-[#0A1915] border border-emerald-800/60 text-xs text-white focus:border-[#24CFA4] focus:outline-none"
                />
              </div>

              {feedback && (
                <div
                  className={`p-2.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 ${
                    feedback.type === 'ok'
                      ? 'bg-emerald-950/70 border border-emerald-700/60 text-[#45EBBE]'
                      : 'bg-rose-950/70 border border-rose-700/60 text-rose-300'
                  }`}
                >
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>{feedback.msg}</span>
                </div>
              )}

              <div className="flex items-center justify-between pt-2 border-t border-emerald-800/50">
                <div className="text-xs text-emerald-200/75">
                  ক্লোজকারী: <span className="font-bold text-white">{activeStaffName || 'Owner'}</span>
                </div>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2.5 rounded-xl bg-[#24CFA4] hover:bg-[#1EC097] text-[#042A21] text-xs font-extrabold cursor-pointer disabled:opacity-50"
                >
                  {saving ? 'সংরক্ষণ হচ্ছে...' : 'ক্যাশ ক্লোজিং সংরক্ষণ করুন'}
                </button>
              </div>
            </div>
          </form>

          {/* Past Closings Table */}
          <div className="bg-[#112620] border border-emerald-800/50 rounded-2xl overflow-hidden">
            <div className="px-4 py-3 border-b border-emerald-800/50 flex items-center justify-between">
              <h3 className="text-xs font-bold text-white">
                পূর্ববর্তী ক্যাশ ক্লোজিং হিস্ট্রি ({cashClosings.length} টি)
              </h3>
            </div>
            <div className="overflow-x-auto max-h-[240px]">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="bg-[#0A1915] text-emerald-300/80">
                  <tr>
                    <th className="py-2 px-4">তারিখ</th>
                    <th className="py-2 px-3">ক্লোজকারী</th>
                    <th className="py-2 px-3 text-right">প্রত্যাশিত (৳)</th>
                    <th className="py-2 px-3 text-right">গণনাকৃত (৳)</th>
                    <th className="py-2 px-3 text-right">পার্থক্য (৳)</th>
                    <th className="py-2 px-4">নোট</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-emerald-800/40 font-mono tabular-nums">
                  {cashClosings.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-6 text-center font-sans text-emerald-200/60">
                        এখনো কোনো ক্যাশ ক্লোজিং রেকর্ড করা হয়নি।
                      </td>
                    </tr>
                  ) : (
                    cashClosings.map((c) => (
                      <tr key={c.id} className="hover:bg-[#0E241E]">
                        <td className="py-2 px-4 text-white font-semibold">{c.dateStr}</td>
                        <td className="py-2 px-3 font-sans text-emerald-100">{c.closedBy}</td>
                        <td className="py-2 px-3 text-right">৳{c.expectedCash.toFixed(2)}</td>
                        <td className="py-2 px-3 text-right text-[#45EBBE] font-bold">
                          ৳{c.countedCash.toFixed(2)}
                        </td>
                        <td
                          className={`py-2 px-3 text-right font-bold ${
                            Math.abs(c.variance) < 0.01
                              ? 'text-emerald-300'
                              : c.variance > 0
                              ? 'text-sky-300'
                              : 'text-rose-400'
                          }`}
                        >
                          {c.variance >= 0 ? '+' : ''}৳{c.variance.toFixed(2)}
                        </td>
                        <td className="py-2 px-4 font-sans text-emerald-200/75">{c.notes || '—'}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
