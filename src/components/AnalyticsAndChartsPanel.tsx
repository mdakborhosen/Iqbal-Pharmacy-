import React, { useMemo, useState } from 'react';
import {
  AreaChart,
  Area,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  ResponsiveContainer,
} from 'recharts';
import {
  BarChart3,
  Download,
  Printer,
  TrendingUp,
  Package,
  AlertCircle,
  X,
  Building2,
} from 'lucide-react';
import { InventoryItem, MedicineCatalogItem, Transaction } from '../types';
import { computeAnalyticsOverview } from '../utils/pharmacyIntelligence';
import { exportInventoryCsv, exportTransactionsCsv } from '../utils/exportReports';

interface AnalyticsAndChartsPanelProps {
  isOpen: boolean;
  onClose: () => void;
  transactions: Transaction[];
  inventory: InventoryItem[];
  catalog: MedicineCatalogItem[];
  shopName?: string;
}

export const AnalyticsAndChartsPanel: React.FC<AnalyticsAndChartsPanelProps> = ({
  isOpen,
  onClose,
  transactions,
  inventory,
  catalog,
  shopName = 'ইকবাল ফার্মেসী',
}) => {
  const [activeTab, setActiveTab] = useState<'overview' | 'stock_velocity' | 'companies'>('overview');
  const [velocitySubTab, setVelocitySubTab] = useState<'fast' | 'slow' | 'dead'>('fast');

  const analytics = useMemo(
    () => computeAnalyticsOverview(transactions, inventory, catalog),
    [transactions, inventory, catalog]
  );

  const netSales = Math.max(0, analytics.totalSales - analytics.totalReturns);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4 overflow-y-auto">
      <div className="bg-[#0B1F1A] border border-emerald-800/60 rounded-2xl w-full max-w-5xl max-h-[92vh] flex flex-col shadow-2xl text-emerald-50 overflow-hidden my-auto">
        {/* Header */}
        <div className="px-4 sm:px-6 py-4 bg-[#112620] border-b border-emerald-800/60 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#24CFA4]/20 border border-[#24CFA4]/40 text-[#45EBBE] flex items-center justify-center shrink-0">
              <BarChart3 className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-extrabold text-white">
                ব্যবসায়িক বিশ্লেষণ ও লাভ-ক্ষতি (P&L Analytics)
              </h2>
              <p className="text-xs text-emerald-200/70">
                {shopName} · বিক্রয়, ক্রয়, রিটার্ন, ক্যাটাগরি ও স্টক গতিবিধি
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => exportTransactionsCsv(transactions, 'analytics-transactions')}
              className="px-3 py-1.5 rounded-xl bg-[#153D32] hover:bg-[#1B4E40] border border-emerald-700/50 text-[#45EBBE] text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              লেনদেন CSV
            </button>
            <button
              type="button"
              onClick={() => exportInventoryCsv(inventory)}
              className="px-3 py-1.5 rounded-xl bg-[#153D32] hover:bg-[#1B4E40] border border-emerald-700/50 text-emerald-100 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              স্টক CSV
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="hidden sm:flex px-3 py-1.5 rounded-xl bg-[#0E241E] hover:bg-[#153D32] border border-emerald-800/60 text-emerald-100 text-xs font-bold items-center gap-1.5 cursor-pointer"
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

        {/* KPI Cards */}
        <div className="p-4 sm:p-5 space-y-4 overflow-y-auto flex-1">
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
            <div className="bg-[#112620] border border-emerald-800/50 rounded-2xl p-3.5">
              <div className="text-[11px] font-medium text-emerald-200/70">নিট বিক্রয় (Net Sales)</div>
              <div className="text-xl font-extrabold font-mono tabular-nums text-[#45EBBE] mt-1">
                ৳{netSales.toLocaleString('en-BD', { maximumFractionDigits: 0 })}
              </div>
              <div className="text-[10px] text-emerald-200/60 mt-0.5 font-mono tabular-nums">
                মোট: ৳{analytics.totalSales.toLocaleString('en-BD', { maximumFractionDigits: 0 })}
              </div>
            </div>

            <div className="bg-[#112620] border border-emerald-800/50 rounded-2xl p-3.5">
              <div className="text-[11px] font-medium text-emerald-200/70">মোট লাভ (Gross Profit)</div>
              <div
                className={`text-xl font-extrabold font-mono tabular-nums mt-1 ${
                  analytics.grossProfit >= 0 ? 'text-white' : 'text-rose-400'
                }`}
              >
                ৳{analytics.grossProfit.toLocaleString('en-BD', { maximumFractionDigits: 0 })}
              </div>
              <div className="text-[10px] text-emerald-200/60 mt-0.5 font-mono tabular-nums">
                COGS: ৳{analytics.totalCostOfGoodsSold.toLocaleString('en-BD', { maximumFractionDigits: 0 })}
              </div>
            </div>

            <div className="bg-[#112620] border border-emerald-800/50 rounded-2xl p-3.5">
              <div className="text-[11px] font-medium text-emerald-200/70">লাভের হার (Margin %)</div>
              <div className="text-xl font-extrabold font-mono tabular-nums text-[#24CFA4] mt-1">
                {analytics.profitMarginPct}%
              </div>
              <div className="text-[10px] text-emerald-200/60 mt-0.5">গড় গ্রস মার্জিন</div>
            </div>

            <div className="bg-[#112620] border border-emerald-800/50 rounded-2xl p-3.5">
              <div className="text-[11px] font-medium text-emerald-200/70">মোট ক্রয় (Purchases)</div>
              <div className="text-xl font-extrabold font-mono tabular-nums text-sky-300 mt-1">
                ৳{analytics.totalPurchases.toLocaleString('en-BD', { maximumFractionDigits: 0 })}
              </div>
              <div className="text-[10px] text-emerald-200/60 mt-0.5">ডিপো ও সাপ্লায়ার চালান</div>
            </div>

            <div className="bg-[#112620] border border-emerald-800/50 rounded-2xl p-3.5 col-span-2 lg:col-span-1">
              <div className="text-[11px] font-medium text-emerald-200/70">সেলস রিটার্ন (Returns)</div>
              <div className="text-xl font-extrabold font-mono tabular-nums text-amber-300 mt-1">
                ৳{analytics.totalReturns.toLocaleString('en-BD', { maximumFractionDigits: 0 })}
              </div>
              <div className="text-[10px] text-emerald-200/60 mt-0.5">ক্রেডিট নোট / ফেরত</div>
            </div>
          </div>

          {/* Sub Navigation Tabs */}
          <div className="flex flex-wrap items-center gap-2 bg-[#112620] p-1.5 rounded-xl border border-emerald-800/50">
            <button
              type="button"
              onClick={() => setActiveTab('overview')}
              className={`px-3.5 py-2 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors ${
                activeTab === 'overview'
                  ? 'bg-[#24CFA4] text-[#042A21]'
                  : 'text-emerald-200/80 hover:text-white'
              }`}
            >
              <TrendingUp className="w-3.5 h-3.5" />
              দৈনিক ট্রেন্ড ও ক্যাটাগরি
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('stock_velocity')}
              className={`px-3.5 py-2 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors ${
                activeTab === 'stock_velocity'
                  ? 'bg-[#24CFA4] text-[#042A21]'
                  : 'text-emerald-200/80 hover:text-white'
              }`}
            >
              <Package className="w-3.5 h-3.5" />
              Fast / Slow / Dead স্টক
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('companies')}
              className={`px-3.5 py-2 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors ${
                activeTab === 'companies'
                  ? 'bg-[#24CFA4] text-[#042A21]'
                  : 'text-emerald-200/80 hover:text-white'
              }`}
            >
              <Building2 className="w-3.5 h-3.5" />
              কোম্পানি স্টক মূল্যায়ন
            </button>
          </div>

          {activeTab === 'overview' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
              {/* Daily Sales & Profit Area Chart */}
              <div className="lg:col-span-7 bg-[#112620] border border-emerald-800/50 rounded-2xl p-4">
                <h3 className="text-sm font-bold text-white mb-1">
                  সাম্প্রতিক বিক্রয় ও মুনাফার গ্রাফ (১৪ দিন)
                </h3>
                <p className="text-xs text-emerald-200/70 mb-3">
                  প্রতিদিনের বিক্রয় (৳) বনাম আনুমানিক মুনাফা (৳)
                </p>
                {analytics.dailySeries.length === 0 ? (
                  <div className="h-[240px] flex items-center justify-center text-xs text-emerald-200/60">
                    চার্ট দেখানোর জন্য পর্যাপ্ত লেনদেন এখনো নেই।
                  </div>
                ) : (
                  <div className="h-[240px] w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <AreaChart data={analytics.dailySeries}>
                        <defs>
                          <linearGradient id="salesGrad" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="5%" stopColor="#24CFA4" stopOpacity={0.45} />
                            <stop offset="95%" stopColor="#24CFA4" stopOpacity={0.02} />
                          </linearGradient>
                          <linearGradient id="profitGrad" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="5%" stopColor="#38BDF8" stopOpacity={0.4} />
                            <stop offset="95%" stopColor="#38BDF8" stopOpacity={0.02} />
                          </linearGradient>
                        </defs>
                        <CartesianGrid strokeDasharray="3 3" stroke="#134E4A" opacity={0.4} />
                        <XAxis dataKey="label" stroke="#A7F3D0" fontSize={11} />
                        <YAxis stroke="#A7F3D0" fontSize={11} />
                        <Tooltip
                          contentStyle={{
                            backgroundColor: '#0A1915',
                            borderColor: '#15803D',
                            borderRadius: '12px',
                            color: '#ECFDF5',
                            fontSize: '12px',
                          }}
                        />
                        <Area
                          type="monotone"
                          dataKey="sales"
                          name="বিক্রয় (৳)"
                          stroke="#24CFA4"
                          strokeWidth={2}
                          fill="url(#salesGrad)"
                        />
                        <Area
                          type="monotone"
                          dataKey="profit"
                          name="মুনাফা (৳)"
                          stroke="#38BDF8"
                          strokeWidth={2}
                          fill="url(#profitGrad)"
                        />
                      </AreaChart>
                    </ResponsiveContainer>
                  </div>
                )}
              </div>

              {/* Category Breakdown Bar Chart */}
              <div className="lg:col-span-5 bg-[#112620] border border-emerald-800/50 rounded-2xl p-4">
                <h3 className="text-sm font-bold text-white mb-1">
                  ডোজ ফর্ম / ক্যাটাগরি ভিত্তিক বিক্রয়
                </h3>
                <p className="text-xs text-emerald-200/70 mb-3">
                  ট্যাবলেট, ক্যাপসুল, সিরাপ, ইনজেকশন ইত্যাদি
                </p>
                {analytics.categoryBreakdown.length === 0 ? (
                  <div className="h-[240px] flex items-center justify-center text-xs text-emerald-200/60">
                    কোনো ক্যাটাগরি ডাটা নেই।
                  </div>
                ) : (
                  <div className="h-[240px] w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={analytics.categoryBreakdown}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#134E4A" opacity={0.4} />
                        <XAxis dataKey="name" stroke="#A7F3D0" fontSize={10} />
                        <YAxis stroke="#A7F3D0" fontSize={11} />
                        <Tooltip
                          contentStyle={{
                            backgroundColor: '#0A1915',
                            borderColor: '#15803D',
                            borderRadius: '12px',
                            color: '#ECFDF5',
                            fontSize: '12px',
                          }}
                        />
                        <Bar dataKey="sales" name="বিক্রয় (৳)" fill="#24CFA4" radius={[6, 6, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                )}
              </div>
            </div>
          )}

          {activeTab === 'stock_velocity' && (
            <div className="bg-[#112620] border border-emerald-800/50 rounded-2xl overflow-hidden">
              <div className="p-3 bg-[#0E241E] border-b border-emerald-800/50 flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setVelocitySubTab('fast')}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer ${
                    velocitySubTab === 'fast'
                      ? 'bg-[#24CFA4] text-[#042A21]'
                      : 'bg-[#0A1915] text-emerald-200/80 border border-emerald-800/50'
                  }`}
                >
                  দ্রুত বিক্রি (Fast Moving · {analytics.fastMoving.length})
                </button>
                <button
                  type="button"
                  onClick={() => setVelocitySubTab('slow')}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer ${
                    velocitySubTab === 'slow'
                      ? 'bg-amber-400 text-[#042A21]'
                      : 'bg-[#0A1915] text-emerald-200/80 border border-emerald-800/50'
                  }`}
                >
                  ধীরগতি (Slow Moving · {analytics.slowMoving.length})
                </button>
                <button
                  type="button"
                  onClick={() => setVelocitySubTab('dead')}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer ${
                    velocitySubTab === 'dead'
                      ? 'bg-rose-500 text-white'
                      : 'bg-[#0A1915] text-emerald-200/80 border border-emerald-800/50'
                  }`}
                >
                  বিক্রিহীন স্টক (Dead Stock · {analytics.deadStock.length})
                </button>
              </div>

              <div className="overflow-x-auto max-h-[340px]">
                {velocitySubTab === 'dead' ? (
                  <table className="w-full text-left border-collapse text-xs">
                    <thead className="bg-[#0A1915] text-emerald-300/80">
                      <tr>
                        <th className="py-2.5 px-4">ওষুধের নাম</th>
                        <th className="py-2.5 px-3">কোম্পানি</th>
                        <th className="py-2.5 px-3 text-right">স্টক</th>
                        <th className="py-2.5 px-4 text-right">বদ্ধ মূলধন (৳)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-emerald-800/40">
                      {analytics.deadStock.length === 0 ? (
                        <tr>
                          <td colSpan={4} className="py-8 text-center text-emerald-200/60">
                            কোনো বিক্রিহীন ডেড স্টক পাওয়া যায়নি।
                          </td>
                        </tr>
                      ) : (
                        analytics.deadStock.map((entry) => (
                          <tr key={entry.item.id} className="hover:bg-[#0E241E]">
                            <td className="py-2.5 px-4 font-bold text-white">
                              {entry.item.brandName} <span className="text-emerald-300/70 font-normal">{entry.item.strength}</span>
                            </td>
                            <td className="py-2.5 px-3 text-emerald-200/80">{entry.item.companyName}</td>
                            <td className="py-2.5 px-3 text-right font-mono tabular-nums text-amber-300">
                              {entry.item.stockQty}
                            </td>
                            <td className="py-2.5 px-4 text-right font-mono tabular-nums text-rose-300 font-bold">
                              ৳{entry.stockValue.toFixed(2)}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                ) : (
                  <table className="w-full text-left border-collapse text-xs">
                    <thead className="bg-[#0A1915] text-emerald-300/80">
                      <tr>
                        <th className="py-2.5 px-4">ওষুধের নাম</th>
                        <th className="py-2.5 px-3">কোম্পানি</th>
                        <th className="py-2.5 px-3 text-right">বর্তমান স্টক</th>
                        <th className="py-2.5 px-3 text-right">বিক্রিত পরিমাণ</th>
                        <th className="py-2.5 px-4 text-right">আয় (৳)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-emerald-800/40">
                      {(velocitySubTab === 'fast' ? analytics.fastMoving : analytics.slowMoving).length === 0 ? (
                        <tr>
                          <td colSpan={5} className="py-8 text-center text-emerald-200/60">
                            এই ক্যাটাগরিতে এখনো কোনো আইটেম নেই।
                          </td>
                        </tr>
                      ) : (
                        (velocitySubTab === 'fast' ? analytics.fastMoving : analytics.slowMoving).map((entry) => (
                          <tr key={entry.item.id} className="hover:bg-[#0E241E]">
                            <td className="py-2.5 px-4 font-bold text-white">
                              {entry.item.brandName} <span className="text-emerald-300/70 font-normal">{entry.item.strength}</span>
                            </td>
                            <td className="py-2.5 px-3 text-emerald-200/80">{entry.item.companyName}</td>
                            <td className="py-2.5 px-3 text-right font-mono tabular-nums">{entry.item.stockQty}</td>
                            <td className="py-2.5 px-3 text-right font-mono tabular-nums font-bold text-[#45EBBE]">
                              {entry.soldQty}
                            </td>
                            <td className="py-2.5 px-4 text-right font-mono tabular-nums font-bold text-white">
                              ৳{entry.revenue.toFixed(2)}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                )}
              </div>
            </div>
          )}

          {activeTab === 'companies' && (
            <div className="bg-[#112620] border border-emerald-800/50 rounded-2xl overflow-hidden">
              <div className="p-4 border-b border-emerald-800/50 flex items-center justify-between">
                <h3 className="text-sm font-bold text-white">শীর্ষ কোম্পানি অনুযায়ী মজুদ স্টকের মূল্য</h3>
                <span className="text-xs text-emerald-200/70 flex items-center gap-1">
                  <AlertCircle className="w-3.5 h-3.5 text-[#3BE5B9]" />
                  ক্রয়মূল্য অনুযায়ী হিসাবকৃত
                </span>
              </div>
              <div className="overflow-x-auto max-h-[360px]">
                <table className="w-full text-left border-collapse text-xs">
                  <thead className="bg-[#0A1915] text-emerald-300/80">
                    <tr>
                      <th className="py-2.5 px-4">কোম্পানির নাম</th>
                      <th className="py-2.5 px-3 text-right">মোট পিস / ইউনিট</th>
                      <th className="py-2.5 px-4 text-right">স্টক মূল্য (৳)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-emerald-800/40">
                    {analytics.companyBreakdown.length === 0 ? (
                      <tr>
                        <td colSpan={3} className="py-8 text-center text-emerald-200/60">
                          কোনো কোম্পানি স্টক ডাটা পাওয়া যায়নি।
                        </td>
                      </tr>
                    ) : (
                      analytics.companyBreakdown.map((c) => (
                        <tr key={c.name} className="hover:bg-[#0E241E]">
                          <td className="py-2.5 px-4 font-bold text-white">{c.name}</td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums text-emerald-200">
                            {c.units.toLocaleString('en-BD')}
                          </td>
                          <td className="py-2.5 px-4 text-right font-mono tabular-nums font-bold text-[#45EBBE]">
                            ৳{c.stockValue.toLocaleString('en-BD')}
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
      </div>
    </div>
  );
};
