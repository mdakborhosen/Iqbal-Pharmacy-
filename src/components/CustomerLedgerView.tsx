import React, { useDeferredValue, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  CheckCircle2,
  Edit3,
  Search,
  Trash2,
  UserPlus,
  Wallet,
  X,
} from 'lucide-react';
import { formatTransactionItemsList } from '../data/bdMedicines';
import {
  compareTransactionsByDate,
  Customer,
  getDueTransactionKind,
  StaffMember,
  Transaction,
} from '../types';

interface CustomerLedgerViewProps {
  customers: Customer[];
  transactions: Transaction[];
  activeStaff: StaffMember;
  onSaveCustomer: (
    data: {
      name: string;
      phone: string;
      address: string;
      totalPurchased: number;
      totalPaid: number;
      totalDue: number;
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
  onStartEditInvoice?: (tx: Transaction) => void;
  onDeleteTransaction: (tx: Transaction) => Promise<void>;
}

export const CustomerLedgerView: React.FC<CustomerLedgerViewProps> = ({
  customers,
  transactions,
  activeStaff,
  onSaveCustomer,
  onDeleteCustomer,
  onCollectDuePayment,
  onStartEditInvoice,
  onDeleteTransaction,
}) => {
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
  const [savingCustomer, setSavingCustomer] = useState(false);

  // Collect Due Payment states
  const [collectAmountStr, setCollectAmountStr] = useState('');
  const [collectMethod, setCollectMethod] = useState<Transaction['paymentMethod']>('cash');
  const [collectNote, setCollectNote] = useState('পূর্বের বকেয়া বিল হতে নগদ জমা');
  const [collecting, setCollecting] = useState(false);
  const [collectSuccessMsg, setCollectSuccessMsg] = useState(false);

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

  const openAddCustomerModal = () => {
    setEditingCustomer(null);
    setCustName('');
    setCustPhone('');
    setCustAddress('');
    setCustPurchased('0');
    setCustPaid('0');
    setCustDue('0');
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

      await onSaveCustomer(
        {
          name: custName.trim(),
          phone: custPhone.trim(),
          address: custAddress.trim() || 'ঢাকা',
          totalPurchased: purchasedVal,
          totalPaid: paidVal,
          totalDue: dueVal,
        },
        editingCustomer?.id
      );
      setShowCustModal(false);
    } finally {
      setSavingCustomer(false);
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

  return (
    <div className="space-y-5 text-emerald-50">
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
                            {tx.txType === 'sale' ? `৳${tx.grandTotal.toFixed(2)}` : '—'}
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
                                <span className="px-1.5 py-0.5 text-[9.5px] font-sans font-bold text-sky-200 bg-sky-950/60 border border-sky-700/60 rounded whitespace-nowrap">
                                  সমন্বয় করা হয়েছে {tx.reconciledIntoInvoiceNo} নাম্বার ইনভয়েস এ
                                </span>
                              </div>
                            )}
                            {tx.reconciledFromInvoices && tx.reconciledFromInvoices.length > 0 && (
                              <div className="mt-1 flex justify-end">
                                <span className="px-1.5 py-0.5 text-[9.5px] font-sans font-bold text-[#45EBBE] bg-[#153D32] border border-emerald-700/60 rounded whitespace-nowrap">
                                  পূর্বের সমন্বয়: {tx.reconciledFromInvoices.map((r) => r.invoiceNo).join(', ')}
                                </span>
                              </div>
                            )}
                          </td>
                          <td className="py-2.5 px-4 text-right">
                            <div className="flex items-center justify-end gap-1.5">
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

      {/* Add / Edit Customer Modal */}
      {showCustModal && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-[#112620] border border-emerald-800/60 rounded-2xl max-w-md w-full p-6 shadow-2xl text-emerald-50">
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
    </div>
  );
};
