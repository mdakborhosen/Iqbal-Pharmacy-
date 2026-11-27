import React, { useEffect, useMemo, useState } from 'react';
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
  Sparkles,
  ShieldAlert,
  RotateCcw,
  Send,
  FileSpreadsheet,
  Lock,
} from 'lucide-react';
import {
  AuditLogEntry,
  CashClosingRecord,
  InventoryItem,
  MedicineCatalogItem,
  ShopExpense,
  SyncSnapshotRecord,
  Transaction,
} from '../types';
import {
  computeAnalyticsOverview,
  computeExpiryAndDeadStockRiskScores,
  computeSeasonalDemandForecast,
  computeVatAndNetProfitSummary,
  detectPharmacyAnomalies,
} from '../utils/pharmacyIntelligence';
import {
  exportInventoryCsv,
  exportTransactionsCsv,
  exportVatReturnCsv,
} from '../utils/exportReports';
import {
  askPharmacyAssistantViaAi,
  fetchSnapshots,
  PharmacyPersistentState,
  restoreSnapshot,
} from '../utils/persistentStorage';

interface AnalyticsAndChartsPanelProps {
  isOpen: boolean;
  onClose: () => void;
  transactions: Transaction[];
  inventory: InventoryItem[];
  catalog: MedicineCatalogItem[];
  shopName?: string;
  expenses?: ShopExpense[];
  auditLogs?: AuditLogEntry[];
  cashClosings?: CashClosingRecord[];
  canViewCostsAndProfit?: boolean;
  onStateRestored?: (restoredState: PharmacyPersistentState) => void;
}

export const AnalyticsAndChartsPanel: React.FC<AnalyticsAndChartsPanelProps> = ({
  isOpen,
  onClose,
  transactions,
  inventory,
  catalog,
  shopName = 'ইকবাল ফার্মেসী',
  expenses = [],
  auditLogs = [],
  cashClosings = [],
  canViewCostsAndProfit = true,
  onStateRestored,
}) => {
  const [activeTab, setActiveTab] = useState<
    'overview' | 'stock_velocity' | 'companies' | 'forecast_risk' | 'vat_audit_backup' | 'ai_assistant'
  >('overview');
  const [velocitySubTab, setVelocitySubTab] = useState<'fast' | 'slow' | 'dead'>('fast');

  // Snapshot state
  const [snapshots, setSnapshots] = useState<SyncSnapshotRecord[]>([]);
  const [loadingSnapshots, setLoadingSnapshots] = useState(false);
  const [restoringId, setRestoringId] = useState<string | null>(null);
  const [confirmRestoreId, setConfirmRestoreId] = useState<string | null>(null);
  const [snapshotFeedback, setSnapshotFeedback] = useState<string | null>(null);

  // AI Assistant state
  const [aiQuestion, setAiQuestion] = useState('');
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiHistory, setAiHistory] = useState<Array<{ q: string; a: string }>>([]);

  const analytics = useMemo(
    () => computeAnalyticsOverview(transactions, inventory, catalog),
    [transactions, inventory, catalog]
  );

  const vatAndNetSummary = useMemo(
    () => computeVatAndNetProfitSummary(transactions, expenses),
    [transactions, expenses]
  );

  const seasonalForecasts = useMemo(
    () => computeSeasonalDemandForecast(inventory, transactions, catalog),
    [inventory, transactions, catalog]
  );

  const riskScores = useMemo(
    () => computeExpiryAndDeadStockRiskScores(inventory, transactions, catalog),
    [inventory, transactions, catalog]
  );

  const anomalies = useMemo(
    () => detectPharmacyAnomalies(transactions, auditLogs, cashClosings),
    [transactions, auditLogs, cashClosings]
  );

  const netSales = Math.max(0, analytics.totalSales - analytics.totalReturns);

  useEffect(() => {
    if (!isOpen || activeTab !== 'vat_audit_backup') return;
    let cancelled = false;
    setLoadingSnapshots(true);
    fetchSnapshots()
      .then((list) => {
        if (!cancelled) setSnapshots(list);
      })
      .catch((err) => {
        console.warn('Failed to load snapshots:', err);
      })
      .finally(() => {
        if (!cancelled) setLoadingSnapshots(false);
      });
    return () => {
      cancelled = true;
    };
  }, [isOpen, activeTab]);

  const handleRestoreSnapshot = async (snapshotId: string) => {
    setRestoringId(snapshotId);
    setSnapshotFeedback(null);
    try {
      const restored = await restoreSnapshot(snapshotId);
      if (restored) {
        if (onStateRestored) {
          onStateRestored(restored);
        }
        setConfirmRestoreId(null);
        setSnapshotFeedback('ব্যাকআপ স্ন্যাপশট সফলভাবে রিস্টোর হয়েছে!');
      }
    } catch (err: unknown) {
      setSnapshotFeedback(
        err instanceof Error ? err.message : 'স্ন্যাপশট রিস্টোর করতে সমস্যা হয়েছে।'
      );
    } finally {
      setRestoringId(null);
    }
  };

  const handleAskAi = async (e: React.FormEvent, presetQ?: string) => {
    e.preventDefault();
    const q = (presetQ ?? aiQuestion).trim();
    if (!q || aiLoading) return;
    setAiLoading(true);
    setAiError(null);
    try {
      const topSelling = analytics.fastMoving.slice(0, 8).map((f) => ({
        brand: `${f.item.brandName} ${f.item.strength}`.trim(),
        soldQty: f.soldQty,
        revenue: f.revenue,
        stockLeft: f.item.stockQty,
      }));
      const contextSummary: Record<string, unknown> = {
        shopName,
        totalSales: analytics.totalSales,
        netSales,
        totalReturns: analytics.totalReturns,
        inventoryItemsCount: inventory.length,
        topSellingMedicines: topSelling,
        deadStockCount: analytics.deadStock.length,
        highRiskExpiryCount: riskScores.filter((r) => r.riskScore >= 60).length,
        anomalyCount: anomalies.length,
        categorySales: analytics.categoryBreakdown,
        seasonalDemandHints: seasonalForecasts.map((s) => ({
          category: s.categoryBn,
          season: s.seasonLabelBn,
          recommendedReorderUnits: s.recommendedStockCount,
        })),
        ...(canViewCostsAndProfit
          ? {
              grossProfit: analytics.grossProfit,
              profitMarginPct: analytics.profitMarginPct,
              totalPurchases: analytics.totalPurchases,
              totalOperatingExpenses: vatAndNetSummary.totalOperatingExpenses,
              netProfitAfterExpenses: vatAndNetSummary.netProfitAfterExpenses,
            }
          : {
              roleRestrictionNote:
                'Purchase costs and profit figures are restricted for this staff role.',
            }),
      };
      const answer = await askPharmacyAssistantViaAi(q, contextSummary);
      setAiHistory((prev) => [{ q, a: answer }, ...prev]);
      if (!presetQ) setAiQuestion('');
    } catch (err: unknown) {
      setAiError(err instanceof Error ? err.message : 'AI অ্যাসিস্ট্যান্ট উত্তর দিতে পারেনি।');
    } finally {
      setAiLoading(false);
    }
  };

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
                ব্যবসায়িক বিশ্লেষণ, পূর্বাভাস ও AI অ্যাসিস্ট্যান্ট
              </h2>
              <p className="text-xs text-emerald-200/70">
                {shopName} · বিক্রয়, ভ্যাট, স্টক গতিবিধি, ঝুঁকি স্কোর ও স্মার্ট পরামর্শ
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

            {canViewCostsAndProfit ? (
              <>
                <div className="bg-[#112620] border border-emerald-800/50 rounded-2xl p-3.5">
                  <div className="text-[11px] font-medium text-emerald-200/70">নিট লাভ (খরচ বাদে)</div>
                  <div
                    className={`text-xl font-extrabold font-mono tabular-nums mt-1 ${
                      vatAndNetSummary.netProfitAfterExpenses >= 0 ? 'text-white' : 'text-rose-400'
                    }`}
                  >
                    ৳{vatAndNetSummary.netProfitAfterExpenses.toLocaleString('en-BD', { maximumFractionDigits: 0 })}
                  </div>
                  <div className="text-[10px] text-emerald-200/60 mt-0.5 font-mono tabular-nums">
                    গ্রস: ৳{analytics.grossProfit.toLocaleString('en-BD', { maximumFractionDigits: 0 })} · খরচ: ৳{vatAndNetSummary.totalOperatingExpenses.toLocaleString('en-BD', { maximumFractionDigits: 0 })}
                  </div>
                </div>

                <div className="bg-[#112620] border border-emerald-800/50 rounded-2xl p-3.5">
                  <div className="text-[11px] font-medium text-emerald-200/70">লাভের হার (Margin %)</div>
                  <div className="text-xl font-extrabold font-mono tabular-nums text-[#24CFA4] mt-1">
                    {analytics.profitMarginPct}%
                  </div>
                  <div className="text-[10px] text-emerald-200/60 mt-0.5 font-mono tabular-nums">
                    COGS: ৳{analytics.totalCostOfGoodsSold.toLocaleString('en-BD', { maximumFractionDigits: 0 })}
                  </div>
                </div>

                <div className="bg-[#112620] border border-emerald-800/50 rounded-2xl p-3.5">
                  <div className="text-[11px] font-medium text-emerald-200/70">মোট ক্রয় (Purchases)</div>
                  <div className="text-xl font-extrabold font-mono tabular-nums text-sky-300 mt-1">
                    ৳{analytics.totalPurchases.toLocaleString('en-BD', { maximumFractionDigits: 0 })}
                  </div>
                  <div className="text-[10px] text-emerald-200/60 mt-0.5">ডিপো ও সাপ্লায়ার চালান</div>
                </div>
              </>
            ) : (
              <div className="col-span-2 lg:col-span-3 bg-[#112620] border border-amber-700/40 rounded-2xl p-3.5 flex items-center gap-3">
                <Lock className="w-5 h-5 text-amber-300 shrink-0" />
                <div className="text-xs text-amber-100/90">
                  ক্রয়মূল্য, COGS ও মুনাফার হিসাব শুধুমাত্র মালিক / সাব-মালিক / ম্যানেজার রোলের জন্য সংরক্ষিত।
                </div>
              </div>
            )}

            <div className="bg-[#112620] border border-emerald-800/50 rounded-2xl p-3.5 col-span-2 lg:col-span-1">
              <div className="text-[11px] font-medium text-emerald-200/70">সেলস রিটার্ন (Returns)</div>
              <div className="text-xl font-extrabold font-mono tabular-nums text-amber-300 mt-1">
                ৳{analytics.totalReturns.toLocaleString('en-BD', { maximumFractionDigits: 0 })}
              </div>
              <div className="text-[10px] text-emerald-200/60 mt-0.5">ক্রেডিট নোট / ফেরত</div>
            </div>
          </div>

          {/* Sub Navigation Tabs */}
          <div className="flex flex-wrap items-center gap-1.5 bg-[#112620] p-1.5 rounded-xl border border-emerald-800/50">
            <button
              type="button"
              onClick={() => setActiveTab('overview')}
              className={`px-3 py-2 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors ${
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
              className={`px-3 py-2 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors ${
                activeTab === 'stock_velocity'
                  ? 'bg-[#24CFA4] text-[#042A21]'
                  : 'text-emerald-200/80 hover:text-white'
              }`}
            >
              <Package className="w-3.5 h-3.5" />
              Fast / Slow / Dead স্টক
            </button>
            {canViewCostsAndProfit && (
              <button
                type="button"
                onClick={() => setActiveTab('companies')}
                className={`px-3 py-2 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors ${
                  activeTab === 'companies'
                    ? 'bg-[#24CFA4] text-[#042A21]'
                    : 'text-emerald-200/80 hover:text-white'
                }`}
              >
                <Building2 className="w-3.5 h-3.5" />
                কোম্পানি স্টক মূল্যায়ন
              </button>
            )}
            <button
              type="button"
              onClick={() => setActiveTab('forecast_risk')}
              className={`px-3 py-2 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors ${
                activeTab === 'forecast_risk'
                  ? 'bg-[#24CFA4] text-[#042A21]'
                  : 'text-emerald-200/80 hover:text-white'
              }`}
            >
              <AlertCircle className="w-3.5 h-3.5" />
              পূর্বাভাস ও ঝুঁকি ({riskScores.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('vat_audit_backup')}
              className={`px-3 py-2 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors ${
                activeTab === 'vat_audit_backup'
                  ? 'bg-[#24CFA4] text-[#042A21]'
                  : 'text-emerald-200/80 hover:text-white'
              }`}
            >
              <ShieldAlert className="w-3.5 h-3.5" />
              অসঙ্গতি, ভ্যাট ও ব্যাকআপ
              {anomalies.length > 0 && (
                <span className="px-1.5 py-0.2 rounded-full bg-rose-600 text-white text-[10px] font-mono">
                  {anomalies.length}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('ai_assistant')}
              className={`px-3 py-2 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors ${
                activeTab === 'ai_assistant'
                  ? 'bg-[#24CFA4] text-[#042A21]'
                  : 'text-emerald-200/80 hover:text-white'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5" />
              AI অ্যাসিস্ট্যান্ট
            </button>
          </div>

          {activeTab === 'overview' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
              <div className="lg:col-span-7 bg-[#112620] border border-emerald-800/50 rounded-2xl p-4">
                <h3 className="text-sm font-bold text-white mb-1">
                  সাম্প্রতিক বিক্রয়{canViewCostsAndProfit ? ' ও মুনাফার' : ''} গ্রাফ (১৪ দিন)
                </h3>
                <p className="text-xs text-emerald-200/70 mb-3">
                  প্রতিদিনের বিক্রয় (৳){canViewCostsAndProfit ? ' বনাম আনুমানিক মুনাফা (৳)' : ''}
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
                        {canViewCostsAndProfit && (
                          <Area
                            type="monotone"
                            dataKey="profit"
                            name="মুনাফা (৳)"
                            stroke="#38BDF8"
                            strokeWidth={2}
                            fill="url(#profitGrad)"
                          />
                        )}
                      </AreaChart>
                    </ResponsiveContainer>
                  </div>
                )}
              </div>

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
                        {canViewCostsAndProfit && (
                          <th className="py-2.5 px-4 text-right">বদ্ধ মূলধন (৳)</th>
                        )}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-emerald-800/40">
                      {analytics.deadStock.length === 0 ? (
                        <tr>
                          <td colSpan={canViewCostsAndProfit ? 4 : 3} className="py-8 text-center text-emerald-200/60">
                            কোনো বিক্রিহীন ডেড স্টক পাওয়া যায়নি।
                          </td>
                        </tr>
                      ) : (
                        analytics.deadStock.map((entry) => (
                          <tr key={entry.item.id} className="hover:bg-[#0E241E]">
                            <td className="py-2.5 px-4 font-bold text-white">
                              {entry.item.brandName}{' '}
                              <span className="text-emerald-300/70 font-normal">{entry.item.strength}</span>
                            </td>
                            <td className="py-2.5 px-3 text-emerald-200/80">{entry.item.companyName}</td>
                            <td className="py-2.5 px-3 text-right font-mono tabular-nums text-amber-300">
                              {entry.item.stockQty}
                            </td>
                            {canViewCostsAndProfit && (
                              <td className="py-2.5 px-4 text-right font-mono tabular-nums text-rose-300 font-bold">
                                ৳{entry.stockValue.toFixed(2)}
                              </td>
                            )}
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
                              {entry.item.brandName}{' '}
                              <span className="text-emerald-300/70 font-normal">{entry.item.strength}</span>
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

          {activeTab === 'companies' && canViewCostsAndProfit && (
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

          {activeTab === 'forecast_risk' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
              {/* Seasonal Demand Forecast */}
              <div className="lg:col-span-6 bg-[#112620] border border-emerald-800/50 rounded-2xl p-4 space-y-3">
                <div>
                  <h3 className="text-sm font-bold text-white">মৌসুমি চাহিদা পূর্বাভাস (Seasonal Forecast)</h3>
                  <p className="text-xs text-emerald-200/70">
                    বাংলাদেশের বর্তমান মৌসুম ও বিগত ৩০ দিনের বিক্রির ভিত্তিতে আগামী ৩০ দিনের প্রস্তাবিত মজুদ
                  </p>
                </div>
                <div className="space-y-2.5">
                  {seasonalForecasts.map((sf) => (
                    <div
                      key={sf.categoryBn}
                      className="p-3 rounded-xl bg-[#0A1915] border border-emerald-800/60 space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div>
                          <div className="text-xs font-bold text-white">{sf.categoryBn}</div>
                          <div className="text-[11px] text-[#45EBBE]">{sf.seasonLabelBn} (+{sf.growthFactorPct}%)</div>
                        </div>
                        <span className="px-2 py-0.5 rounded-lg bg-[#153D32] text-[#45EBBE] text-[11px] font-mono font-bold">
                          অতিরিক্ত প্রয়োজন: {sf.recommendedStockCount} পিস
                        </span>
                      </div>
                      {sf.matchedBrands.length > 0 && (
                        <div className="grid grid-cols-2 gap-1.5 text-[11px]">
                          {sf.matchedBrands.map((b) => (
                            <div
                              key={b.brandName}
                              className="px-2 py-1 rounded bg-[#112620] border border-emerald-800/40 flex items-center justify-between gap-1"
                            >
                              <span className="truncate text-emerald-100">{b.brandName}</span>
                              <span className="font-mono text-amber-300 shrink-0">
                                {b.currentStock}→{b.predicted30DayNeed}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>

              {/* Expiry & Dead Stock Risk Score */}
              <div className="lg:col-span-6 bg-[#112620] border border-emerald-800/50 rounded-2xl overflow-hidden">
                <div className="p-4 border-b border-emerald-800/50">
                  <h3 className="text-sm font-bold text-white">মেয়াদ ও ডেড-স্টক ঝুঁকি স্কোর (Risk Score)</h3>
                  <p className="text-xs text-emerald-200/70">
                    ০–১০০ স্কেলে মেয়াদ উত্তীর্ণ ও অচল স্টকের অগ্রাধিকার তালিকা
                  </p>
                </div>
                <div className="overflow-x-auto max-h-[360px]">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead className="bg-[#0A1915] text-emerald-300/80">
                      <tr>
                        <th className="py-2 px-3">ওষুধ</th>
                        <th className="py-2 px-3">কারণ</th>
                        <th className="py-2 px-3 text-right">স্কোর</th>
                        {canViewCostsAndProfit && <th className="py-2 px-3 text-right">মূল্য (৳)</th>}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-emerald-800/40">
                      {riskScores.length === 0 ? (
                        <tr>
                          <td colSpan={canViewCostsAndProfit ? 4 : 3} className="py-8 text-center text-emerald-200/60">
                            উচ্চ ঝুঁকিপূর্ণ কোনো স্টক নেই।
                          </td>
                        </tr>
                      ) : (
                        riskScores.slice(0, 25).map((r) => (
                          <tr key={r.item.id} className="hover:bg-[#0E241E]">
                            <td className="py-2 px-3 font-bold text-white">
                              {r.item.brandName} <span className="text-emerald-300/70 font-normal">{r.item.strength}</span>
                              <div className="text-[10px] font-mono text-emerald-200/60">
                                স্টক: {r.item.stockQty} · ব্যাচ: {r.item.batchNo || 'N/A'}
                              </div>
                            </td>
                            <td className="py-2 px-3 text-emerald-200/80">{r.reasonBn}</td>
                            <td className="py-2 px-3 text-right font-mono">
                              <span
                                className={`px-2 py-0.5 rounded font-bold ${
                                  r.riskScore >= 70
                                    ? 'bg-rose-950 text-rose-300 border border-rose-700/60'
                                    : r.riskScore >= 45
                                    ? 'bg-amber-950 text-amber-300 border border-amber-700/60'
                                    : 'bg-[#153D32] text-[#45EBBE]'
                                }`}
                              >
                                {r.riskScore}
                              </span>
                            </td>
                            {canViewCostsAndProfit && (
                              <td className="py-2 px-3 text-right font-mono text-rose-300 font-bold">
                                ৳{r.stockValue.toFixed(0)}
                              </td>
                            )}
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'vat_audit_backup' && (
            <div className="space-y-4">
              {/* VAT & Expense Net Summary + CSV Export */}
              <div className="bg-[#112620] border border-emerald-800/50 rounded-2xl p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-bold text-white">ভ্যাট (VAT) রিটার্ন ও পরিচালন খরচ সারাংশ</h3>
                    <p className="text-xs text-emerald-200/70">
                      Output VAT (বিক্রয়) বনাম Input VAT (ক্রয়) এবং নিট ভ্যাট হিসাব
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => exportVatReturnCsv(transactions)}
                    className="px-3.5 py-2 rounded-xl bg-[#24CFA4] hover:bg-[#1EC097] text-[#042A21] text-xs font-extrabold flex items-center gap-1.5 cursor-pointer"
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5" />
                    ভ্যাট রিটার্ন CSV ডাউনলোড
                  </button>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                  <div className="p-3 rounded-xl bg-[#0A1915] border border-emerald-800/50">
                    <div className="text-emerald-200/70">আদায়কৃত Output VAT</div>
                    <div className="text-base font-extrabold font-mono text-[#45EBBE] mt-1">
                      ৳{vatAndNetSummary.outputVatCollected.toFixed(2)}
                    </div>
                  </div>
                  <div className="p-3 rounded-xl bg-[#0A1915] border border-emerald-800/50">
                    <div className="text-emerald-200/70">পরিশোধিত Input VAT</div>
                    <div className="text-base font-extrabold font-mono text-sky-300 mt-1">
                      ৳{vatAndNetSummary.inputVatPaid.toFixed(2)}
                    </div>
                  </div>
                  <div className="p-3 rounded-xl bg-[#0A1915] border border-emerald-800/50">
                    <div className="text-emerald-200/70">প্রদেয় নিট ভ্যাট</div>
                    <div className="text-base font-extrabold font-mono text-amber-300 mt-1">
                      ৳{vatAndNetSummary.netVatPayable.toFixed(2)}
                    </div>
                  </div>
                  <div className="p-3 rounded-xl bg-[#0A1915] border border-emerald-800/50">
                    <div className="text-emerald-200/70">মোট পরিচালন খরচ</div>
                    <div className="text-base font-extrabold font-mono text-rose-300 mt-1">
                      ৳{vatAndNetSummary.totalOperatingExpenses.toFixed(2)}
                    </div>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
                {/* Anomaly Detection */}
                <div className="lg:col-span-6 bg-[#112620] border border-emerald-800/50 rounded-2xl p-4 space-y-3">
                  <h3 className="text-sm font-bold text-white flex items-center gap-2">
                    <ShieldAlert className="w-4 h-4 text-rose-400" />
                    স্বয়ংক্রিয় অসঙ্গতি সতর্কতা (Anomaly Alerts · {anomalies.length})
                  </h3>
                  {anomalies.length === 0 ? (
                    <div className="py-6 text-center text-xs text-emerald-200/60">
                      অতিরিক্ত ডিসকাউন্ট, মেমো ডিলিট বা ক্যাশ গরমিল পাওয়া যায়নি।
                    </div>
                  ) : (
                    <div className="space-y-2 max-h-60 overflow-y-auto">
                      {anomalies.map((a) => (
                        <div
                          key={a.id}
                          className={`p-3 rounded-xl border text-xs ${
                            a.severity === 'high'
                              ? 'bg-rose-950/40 border-rose-700/60 text-rose-100'
                              : 'bg-amber-950/40 border-amber-700/60 text-amber-100'
                          }`}
                        >
                          <div className="font-bold">{a.titleBn}</div>
                          <div className="text-[11px] opacity-85 mt-0.5">{a.detailBn}</div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Cloud Snapshot Restore */}
                <div className="lg:col-span-6 bg-[#112620] border border-emerald-800/50 rounded-2xl p-4 space-y-3">
                  <div>
                    <h3 className="text-sm font-bold text-white flex items-center gap-2">
                      <RotateCcw className="w-4 h-4 text-[#45EBBE]" />
                      অটো ব্যাকআপ স্ন্যাপশট ও রিস্টোর (Cloud Snapshots)
                    </h3>
                    <p className="text-xs text-emerald-200/70">
                      সার্ভারে স্বয়ংক্রিয়ভাবে সংরক্ষিত পূর্ববর্তী ডাটাবেস অবস্থা রিস্টোর করুন
                    </p>
                  </div>

                  {snapshotFeedback && (
                    <div className="p-2.5 rounded-xl bg-[#153D32] border border-emerald-700/60 text-xs text-[#45EBBE] font-semibold">
                      {snapshotFeedback}
                    </div>
                  )}

                  {loadingSnapshots ? (
                    <div className="py-6 text-center text-xs text-emerald-200/60">স্ন্যাপশট লোড হচ্ছে...</div>
                  ) : snapshots.length === 0 ? (
                    <div className="py-6 text-center text-xs text-emerald-200/60">
                      এখনো কোনো সার্ভার স্ন্যাপশট পাওয়া যায়নি (সার্ভার সিঙ্ক সক্রিয় হলে এখানে দেখাবে)।
                    </div>
                  ) : (
                    <div className="space-y-2 max-h-60 overflow-y-auto">
                      {snapshots.map((sn) => (
                        <div
                          key={sn.id}
                          className="p-2.5 rounded-xl bg-[#0A1915] border border-emerald-800/60 flex items-center justify-between gap-2 text-xs"
                        >
                          <div className="min-w-0">
                            <div className="font-bold text-white truncate">
                              {sn.reason || 'অটো স্ন্যাপশট'}
                            </div>
                            <div className="text-[11px] font-mono text-emerald-200/65">
                              {new Date(sn.createdAtMs).toLocaleString('bn-BD')} · স্টক {sn.inventoryCount}, বিল {sn.transactionsCount}
                            </div>
                          </div>
                          {confirmRestoreId === sn.id ? (
                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                disabled={restoringId === sn.id}
                                onClick={() => handleRestoreSnapshot(sn.id)}
                                className="px-2.5 py-1 bg-rose-600 hover:bg-rose-500 text-white font-bold rounded-lg cursor-pointer text-[11px]"
                              >
                                {restoringId === sn.id ? 'রিস্টোর হচ্ছে...' : 'নিশ্চিত রিস্টোর'}
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmRestoreId(null)}
                                className="px-2 py-1 bg-[#153D32] text-emerald-200 rounded-lg cursor-pointer text-[11px]"
                              >
                                বাতিল
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmRestoreId(sn.id)}
                              className="px-2.5 py-1 bg-[#153D32] hover:bg-[#1B4E40] text-[#45EBBE] border border-emerald-700/60 font-bold rounded-lg cursor-pointer shrink-0"
                            >
                              রিস্টোর
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {activeTab === 'ai_assistant' && (
            <div className="bg-[#112620] border border-emerald-800/50 rounded-2xl p-4 space-y-4">
              <div>
                <h3 className="text-sm font-bold text-white flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-[#45EBBE]" />
                  ফার্মেসী AI বিজনেস অ্যাসিস্ট্যান্ট
                </h3>
                <p className="text-xs text-emerald-200/70">
                  আপনার দোকানের বিক্রি, দ্রুত বিক্রি হওয়া ওষুধ, মেয়াদ ও স্টক সম্পর্কে বাংলা বা ইংরেজিতে প্রশ্ন করুন।
                </p>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {[
                  canViewCostsAndProfit
                    ? 'গত মাসে কোন ক্যাটাগরি ও ওষুধে সবচেয়ে বেশি লাভ ও বিক্রি হয়েছে?'
                    : 'সবচেয়ে বেশি বিক্রি হওয়া ওষুধগুলো কী কী?',
                  'কোন ওষুধগুলো দ্রুত রি-অর্ডার করা জরুরি এবং মেয়াদ ঝুঁকি কেমন?',
                  'ডেড স্টক কমাতে কী পদক্ষেপ নেওয়া উচিত?',
                ].map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    disabled={aiLoading}
                    onClick={(e) => handleAskAi(e, preset)}
                    className="px-2.5 py-1.5 rounded-lg bg-[#0A1915] hover:bg-[#153D32] border border-emerald-800/60 text-[11px] text-[#45EBBE] cursor-pointer text-left"
                  >
                    {preset}
                  </button>
                ))}
              </div>

              <form onSubmit={(e) => handleAskAi(e)} className="flex items-center gap-2">
                <input
                  type="text"
                  value={aiQuestion}
                  onChange={(e) => setAiQuestion(e.target.value)}
                  placeholder="প্রশ্ন লিখুন... যেমন: কোন ওষুধগুলো রি-অর্ডার করা দরকার?"
                  className="flex-1 px-3 py-2.5 text-xs bg-[#0A1915] border border-emerald-800/70 rounded-xl text-white placeholder:text-emerald-200/40 focus:border-[#24CFA4] focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={aiLoading || !aiQuestion.trim()}
                  className="px-4 py-2.5 bg-[#24CFA4] hover:bg-[#1EC097] text-[#042A21] text-xs font-extrabold rounded-xl flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>{aiLoading ? 'বিশ্লেষণ হচ্ছে...' : 'জিজ্ঞাসা করুন'}</span>
                </button>
              </form>

              {aiError && (
                <div className="p-3 rounded-xl bg-rose-950/60 border border-rose-700/60 text-xs text-rose-200">
                  {aiError}
                </div>
              )}

              <div className="space-y-3 max-h-64 overflow-y-auto">
                {aiHistory.map((item, idx) => (
                  <div
                    key={idx}
                    className="p-3.5 rounded-xl bg-[#0A1915] border border-emerald-800/60 space-y-2 text-xs"
                  >
                    <div className="font-bold text-[#45EBBE]">প্রশ্ন: {item.q}</div>
                    <div className="text-emerald-50 whitespace-pre-wrap leading-relaxed">
                      {item.a}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

