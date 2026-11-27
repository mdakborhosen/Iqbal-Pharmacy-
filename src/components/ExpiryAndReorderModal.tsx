import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CalendarClock,
  Download,
  MessageCircle,
  PackagePlus,
  RefreshCw,
  X,
} from 'lucide-react';
import { InventoryItem, MedicineCatalogItem, SupplierPharmacy, Transaction } from '../types';
import { exportInventoryCsv } from '../utils/exportReports';
import {
  buildReorderWhatsAppUrl,
  classifyInventoryExpiryBuckets,
  computeReorderSuggestions,
  groupReturnableExpiredByCompany,
} from '../utils/pharmacyIntelligence';
import { formatWhatsAppPhoneDigits, getWhatsAppChatHref } from '../utils/whatsappShare';

interface ExpiryAndReorderModalProps {
  isOpen: boolean;
  onClose: () => void;
  inventory: InventoryItem[];
  transactions: Transaction[];
  catalog: MedicineCatalogItem[];
  suppliers: SupplierPharmacy[];
  shopName?: string;
  initialTab?: 'expiry' | 'reorder';
  onQuickRestock?: (item: InventoryItem, addQty: number) => Promise<void> | void;
}

export const ExpiryAndReorderModal: React.FC<ExpiryAndReorderModalProps> = ({
  isOpen,
  onClose,
  inventory,
  transactions,
  catalog,
  suppliers,
  shopName = 'ইকবাল ফার্মেসী',
  initialTab = 'expiry',
  onQuickRestock,
}) => {
  const [activeTab, setActiveTab] = useState<'expiry' | 'reorder'>(initialTab);
  const [expiryBucket, setExpiryBucket] = useState<'all90' | 'expired' | 'd30' | 'd60' | 'd90' | 'depot'>('all90');
  const [selectedSupplierId, setSelectedSupplierId] = useState<string>(suppliers[0]?.id || '');
  const [restockingId, setRestockingId] = useState<string | null>(null);

  const buckets = useMemo(() => classifyInventoryExpiryBuckets(inventory), [inventory]);
  const depotGroups = useMemo(() => groupReturnableExpiredByCompany(inventory, 90), [inventory]);
  const suggestions = useMemo(
    () => computeReorderSuggestions(inventory, transactions, catalog),
    [inventory, transactions, catalog]
  );

  const selectedSupplier = useMemo(
    () => suppliers.find((s) => s.id === selectedSupplierId) || suppliers[0] || null,
    [suppliers, selectedSupplierId]
  );

  const whatsappReorderHref = useMemo(
    () => buildReorderWhatsAppUrl(shopName, selectedSupplier, suggestions, catalog),
    [shopName, selectedSupplier, suggestions, catalog]
  );

  const whatsappExpiryAlertHref = useMemo(() => {
    const urgent = [...buckets.expired, ...buckets.within30, ...buckets.within60].slice(0, 25);
    const lines = [
      `*${shopName} — মেয়াদোত্তীর্ণ ও নিকটবর্তী মেয়াদ তালিকা*`,
      `মেয়াদোত্তীর্ণ: ${buckets.expired.length} টি | ৩০ দিনে: ${buckets.within30.length} টি | ৬০ দিনে: ${buckets.within60.length} টি`,
      '',
      ...urgent.map(
        (u, idx) =>
          `${idx + 1}. ${u.item.brandName} ${u.item.strength} (ব্যাচ: ${u.item.batchNo || 'N/A'}) — স্টক: ${u.item.stockQty}, মেয়াদ: ${u.item.expiryDate}`
      ),
    ];
    const phoneDigits = formatWhatsAppPhoneDigits(selectedSupplier?.whatsappNumber || selectedSupplier?.phone || '');
    return phoneDigits
      ? getWhatsAppChatHref(phoneDigits, lines.join('\n'))
      : `https://wa.me/?text=${encodeURIComponent(lines.join('\n'))}`;
  }, [buckets, shopName, selectedSupplier]);

  const activeExpiryItems = useMemo(() => {
    if (expiryBucket === 'expired') return buckets.expired;
    if (expiryBucket === 'd30') return buckets.within30;
    if (expiryBucket === 'd60') return buckets.within60;
    if (expiryBucket === 'd90') return buckets.within90;
    return [...buckets.expired, ...buckets.within30, ...buckets.within60, ...buckets.within90];
  }, [buckets, expiryBucket]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4 overflow-y-auto">
      <div className="bg-[#0B1F1A] border border-emerald-800/60 rounded-2xl w-full max-w-5xl max-h-[92vh] flex flex-col shadow-2xl text-emerald-50 overflow-hidden my-auto">
        <div className="px-4 sm:px-6 py-4 bg-[#112620] border-b border-emerald-800/60 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-amber-500/20 border border-amber-500/40 text-amber-300 flex items-center justify-center">
              <CalendarClock className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-extrabold text-white">
                এক্সপায়ারি অ্যালার্ট, ডিপো রিটার্ন ও অটো রি-অর্ডার সেন্টার
              </h2>
              <p className="text-xs text-emerald-200/70">
                ৩০/৬০/৯০ দিনের ব্যাচ-ভিত্তিক মেয়াদ পর্যবেক্ষণ ও সাপ্লায়ার হোয়াটসঅ্যাপ অর্ডার
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => exportInventoryCsv(inventory)}
              className="px-3 py-1.5 rounded-xl bg-[#153D32] hover:bg-[#1B4E40] border border-emerald-700/50 text-[#45EBBE] text-xs font-bold flex items-center gap-1 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              স্টক CSV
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

        {/* Main Tabs */}
        <div className="p-4 sm:p-5 space-y-4 overflow-y-auto flex-1">
          <div className="flex flex-wrap items-center justify-between gap-3 bg-[#112620] p-2 rounded-2xl border border-emerald-800/50">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setActiveTab('expiry')}
                className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
                  activeTab === 'expiry'
                    ? 'bg-[#24CFA4] text-[#042A21]'
                    : 'text-emerald-200/80 hover:text-white'
                }`}
              >
                <AlertTriangle className="w-3.5 h-3.5" />
                মেয়াদ অ্যালার্ট ({buckets.expired.length + buckets.within30.length + buckets.within60.length + buckets.within90.length})
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('reorder')}
                className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
                  activeTab === 'reorder'
                    ? 'bg-[#24CFA4] text-[#042A21]'
                    : 'text-emerald-200/80 hover:text-white'
                }`}
              >
                <RefreshCw className="w-3.5 h-3.5" />
                অটো রি-অর্ডার সাজেশন ({suggestions.length})
              </button>
            </div>

            {suppliers.length > 0 && (
              <div className="flex items-center gap-2">
                <span className="text-[11px] text-emerald-200/75">সাপ্লায়ার:</span>
                <select
                  value={selectedSupplierId}
                  onChange={(e) => setSelectedSupplierId(e.target.value)}
                  className="px-2.5 py-1.5 rounded-xl bg-[#0A1915] border border-emerald-800/60 text-xs text-white focus:outline-none"
                >
                  {suppliers.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({s.whatsappNumber || s.phone})
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          {activeTab === 'expiry' ? (
            <div className="space-y-4">
              {/* Filter Pills + WhatsApp Alert */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  {(
                    [
                      { id: 'all90', label: `সব (≤৯০ দিন · ${buckets.expired.length + buckets.within30.length + buckets.within60.length + buckets.within90.length})` },
                      { id: 'expired', label: `মেয়াদোত্তীর্ণ (${buckets.expired.length})` },
                      { id: 'd30', label: `৩০ দিন (${buckets.within30.length})` },
                      { id: 'd60', label: `৬০ দিন (${buckets.within60.length})` },
                      { id: 'd90', label: `৯০ দিন (${buckets.within90.length})` },
                      { id: 'depot', label: `ডিপো রিটার্ন তালিকা (${depotGroups.length} কোম্পানি)` },
                    ] as Array<{ id: typeof expiryBucket; label: string }>
                  ).map((b) => (
                    <button
                      key={b.id}
                      type="button"
                      onClick={() => setExpiryBucket(b.id)}
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer border ${
                        expiryBucket === b.id
                          ? 'bg-amber-400 text-[#042A21] border-amber-300'
                          : 'bg-[#112620] text-emerald-200/80 border-emerald-800/50 hover:text-white'
                      }`}
                    >
                      {b.label}
                    </button>
                  ))}
                </div>

                <a
                  href={whatsappExpiryAlertHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center gap-1.5"
                >
                  <MessageCircle className="w-3.5 h-3.5" />
                  WhatsApp এ মেয়াদ রিমাইন্ডার পাঠান
                </a>
              </div>

              {expiryBucket === 'depot' ? (
                <div className="space-y-3">
                  {depotGroups.length === 0 ? (
                    <div className="bg-[#112620] border border-emerald-800/50 rounded-2xl p-8 text-center text-xs text-emerald-200/70">
                      ডিপোতে ফেরতযোগ্য মেয়াদোত্তীর্ণ বা ৯০ দিনের মধ্যে মেয়াদ শেষ এমন ওষুধ নেই।
                    </div>
                  ) : (
                    depotGroups.map((g) => (
                      <div key={g.companyName} className="bg-[#112620] border border-emerald-800/50 rounded-2xl overflow-hidden">
                        <div className="px-4 py-3 bg-[#0E241E] border-b border-emerald-800/50 flex flex-wrap items-center justify-between gap-2">
                          <div className="font-bold text-sm text-white">{g.companyName}</div>
                          <div className="flex items-center gap-3 text-xs font-mono tabular-nums">
                            <span className="text-emerald-200/80">মোট ইউনিট: {g.totalUnits}</span>
                            <span className="text-[#45EBBE] font-bold">
                              ফেরতযোগ্য মূল্য: ৳{g.totalEstimatedValue.toFixed(2)}
                            </span>
                          </div>
                        </div>
                        <div className="divide-y divide-emerald-800/40 text-xs">
                          {g.items.map(({ item, daysLeft, estimatedReturnValue }) => (
                            <div key={item.id} className="px-4 py-2.5 flex items-center justify-between gap-2">
                              <div>
                                <span className="font-bold text-white">{item.brandName}</span>{' '}
                                <span className="text-emerald-300/70">{item.strength}</span>
                                <span className="ml-2 text-emerald-200/60 font-mono">
                                  ব্যাচ: {item.batchNo || 'N/A'} · মেয়াদ: {item.expiryDate}
                                </span>
                              </div>
                              <div className="flex items-center gap-3 font-mono tabular-nums">
                                <span className={daysLeft <= 0 ? 'text-rose-400 font-bold' : 'text-amber-300'}>
                                  {daysLeft <= 0 ? 'মেয়াদোত্তীর্ণ' : `${daysLeft} দিন বাকি`}
                                </span>
                                <span className="text-white">{item.stockQty} পিস</span>
                                <span className="text-[#45EBBE] font-bold">৳{estimatedReturnValue.toFixed(2)}</span>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    ))
                  )}
                </div>
              ) : (
                <div className="bg-[#112620] border border-emerald-800/50 rounded-2xl overflow-hidden">
                  <div className="overflow-x-auto max-h-[380px]">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead className="bg-[#0A1915] text-emerald-300/80">
                        <tr>
                          <th className="py-2.5 px-4">ওষুধ ও কোম্পানি</th>
                          <th className="py-2.5 px-3">ব্যাচ নং</th>
                          <th className="py-2.5 px-3">মেয়াদ তারিখ</th>
                          <th className="py-2.5 px-3 text-right">স্টক</th>
                          <th className="py-2.5 px-4 text-right">অবস্থা</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-emerald-800/40">
                        {activeExpiryItems.length === 0 ? (
                          <tr>
                            <td colSpan={5} className="py-8 text-center text-emerald-200/60">
                              এই সময়ের মধ্যে মেয়াদ শেষ হচ্ছে এমন কোনো ব্যাচ নেই।
                            </td>
                          </tr>
                        ) : (
                          activeExpiryItems.map(({ item, daysLeft }) => (
                            <tr key={item.id} className="hover:bg-[#0E241E]">
                              <td className="py-2.5 px-4">
                                <div className="font-bold text-white">
                                  {item.brandName} <span className="text-emerald-300/70 font-normal">{item.strength}</span>
                                </div>
                                <div className="text-[11px] text-emerald-200/60">{item.companyName}</div>
                              </td>
                              <td className="py-2.5 px-3 font-mono text-emerald-100">{item.batchNo || 'N/A'}</td>
                              <td className="py-2.5 px-3 font-mono tabular-nums text-white">{item.expiryDate}</td>
                              <td className="py-2.5 px-3 text-right font-mono tabular-nums">{item.stockQty}</td>
                              <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                                <span
                                  className={`px-2 py-0.5 rounded-lg text-[11px] font-bold ${
                                    daysLeft <= 0
                                      ? 'bg-rose-950 text-rose-300 border border-rose-700/60'
                                      : daysLeft <= 30
                                      ? 'bg-amber-950 text-amber-300 border border-amber-700/60'
                                      : 'bg-[#153D32] text-[#45EBBE] border border-emerald-700/60'
                                  }`}
                                >
                                  {daysLeft <= 0 ? 'মেয়াদোত্তীর্ণ' : `${daysLeft} দিন বাকি`}
                                </span>
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="text-xs text-emerald-200/80">
                  গত ৩০ দিনের বিক্রয়ের গতি (Velocity) এবং ন্যূনতম স্টক সীমা অনুযায়ী প্রস্তাবিত অর্ডার তালিকা:
                </div>
                <a
                  href={whatsappReorderHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-4 py-2 rounded-xl bg-[#24CFA4] hover:bg-[#1EC097] text-[#042A21] text-xs font-extrabold flex items-center gap-1.5"
                >
                  <MessageCircle className="w-4 h-4" />
                  ১-ক্লিকে WhatsApp এ অর্ডার পাঠান
                </a>
              </div>

              <div className="bg-[#112620] border border-emerald-800/50 rounded-2xl overflow-hidden">
                <div className="overflow-x-auto max-h-[380px]">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead className="bg-[#0A1915] text-emerald-300/80">
                      <tr>
                        <th className="py-2.5 px-4">ওষুধ</th>
                        <th className="py-2.5 px-3 text-right">স্টক</th>
                        <th className="py-2.5 px-3 text-right">৩০ দিনে বিক্রি</th>
                        <th className="py-2.5 px-3 text-right">প্রস্তাবিত অর্ডার</th>
                        <th className="py-2.5 px-3 text-right">আনুমানিক খরচ</th>
                        <th className="py-2.5 px-4 text-right">অ্যাকশন</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-emerald-800/40 font-mono tabular-nums">
                      {suggestions.length === 0 ? (
                        <tr>
                          <td colSpan={6} className="py-8 text-center font-sans text-emerald-200/60">
                            সব ওষুধের স্টক পর্যাপ্ত আছে, রি-অর্ডারের প্রয়োজন নেই।
                          </td>
                        </tr>
                      ) : (
                        suggestions.map((s) => (
                          <tr key={s.inventoryItem.id} className="hover:bg-[#0E241E]">
                            <td className="py-2.5 px-4 font-sans">
                              <div className="font-bold text-white">
                                {s.inventoryItem.brandName}{' '}
                                <span className="text-emerald-300/70 font-normal">{s.inventoryItem.strength}</span>
                              </div>
                              <div className="text-[11px] text-emerald-200/60">{s.inventoryItem.companyName}</div>
                            </td>
                            <td className="py-2.5 px-3 text-right text-rose-300 font-bold">
                              {s.inventoryItem.stockQty}
                            </td>
                            <td className="py-2.5 px-3 text-right text-emerald-200">
                              {s.soldLast30Days} ({s.dailyVelocity}/দিন)
                            </td>
                            <td className="py-2.5 px-3 text-right font-bold text-[#45EBBE]">
                              +{s.suggestedOrderQty} পিস
                            </td>
                            <td className="py-2.5 px-3 text-right text-white">
                              ৳{s.estimatedCost.toFixed(0)}
                            </td>
                            <td className="py-2.5 px-4 text-right font-sans">
                              {onQuickRestock && (
                                <button
                                  type="button"
                                  disabled={restockingId === s.inventoryItem.id}
                                  onClick={async () => {
                                    setRestockingId(s.inventoryItem.id);
                                    try {
                                      await onQuickRestock(s.inventoryItem, s.suggestedOrderQty);
                                    } finally {
                                      setRestockingId(null);
                                    }
                                  }}
                                  className="px-2.5 py-1 rounded-lg bg-[#153D32] hover:bg-[#1B4E40] border border-emerald-700/50 text-[#45EBBE] font-bold inline-flex items-center gap-1 cursor-pointer"
                                >
                                  <PackagePlus className="w-3.5 h-3.5" />
                                  {restockingId === s.inventoryItem.id ? 'যোগ হচ্ছে...' : 'স্টক যোগ'}
                                </button>
                              )}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
