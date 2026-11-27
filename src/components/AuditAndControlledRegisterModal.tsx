import React, { useEffect, useMemo, useState } from 'react';
import {
  DatabaseBackup,
  Download,
  History,
  Printer,
  RefreshCw,
  ShieldAlert,
  X,
} from 'lucide-react';
import { AuditLogEntry, SyncSnapshotRecord, Transaction } from '../types';
import { classifyControlledDrug } from '../utils/drugSafety';
import { exportAuditLogsCsv, exportControlledRegisterCsv } from '../utils/exportReports';
import {
  fetchSnapshots,
  PharmacyPersistentState,
  restoreSnapshot,
} from '../utils/persistentStorage';

interface AuditAndControlledRegisterModalProps {
  isOpen: boolean;
  onClose: () => void;
  auditLogs: AuditLogEntry[];
  transactions: Transaction[];
  initialTab?: 'audit' | 'dgda' | 'snapshots';
  onRestoreState?: (restored: PharmacyPersistentState) => void;
  onRefreshAuditLogs?: () => Promise<void>;
}

export const AuditAndControlledRegisterModal: React.FC<AuditAndControlledRegisterModalProps> = ({
  isOpen,
  onClose,
  auditLogs,
  transactions,
  initialTab = 'audit',
  onRestoreState,
  onRefreshAuditLogs,
}) => {
  const [activeTab, setActiveTab] = useState<'audit' | 'dgda' | 'snapshots'>(initialTab);
  const [auditSearch, setAuditSearch] = useState('');
  const [snapshots, setSnapshots] = useState<SyncSnapshotRecord[]>([]);
  const [loadingSnapshots, setLoadingSnapshots] = useState(false);
  const [confirmRestoreId, setConfirmRestoreId] = useState<string | null>(null);
  const [restoringId, setRestoringId] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    if (activeTab === 'snapshots') {
      setLoadingSnapshots(true);
      fetchSnapshots()
        .then((list) => setSnapshots(list))
        .finally(() => setLoadingSnapshots(false));
    } else if (activeTab === 'audit' && onRefreshAuditLogs) {
      onRefreshAuditLogs().catch(() => {});
    }
  }, [isOpen, activeTab]);

  const filteredLogs = useMemo(() => {
    const q = auditSearch.trim().toLowerCase();
    if (!q) return auditLogs;
    return auditLogs.filter(
      (l) =>
        (l.actorName || '').toLowerCase().includes(q) ||
        (l.summary || '').toLowerCase().includes(q) ||
        (l.targetLabel || '').toLowerCase().includes(q) ||
        (l.actionType || '').toLowerCase().includes(q)
    );
  }, [auditLogs, auditSearch]);

  const controlledSales = useMemo(() => {
    return transactions
      .filter((tx) => tx.txType === 'sale')
      .map((tx) => ({
        tx,
        scheduleCategory: classifyControlledDrug(tx.itemsSummary, '', tx.itemsSummary),
      }))
      .filter((entry): entry is { tx: Transaction; scheduleCategory: NonNullable<ReturnType<typeof classifyControlledDrug>> } =>
        Boolean(entry.scheduleCategory)
      );
  }, [transactions]);

  const handleConfirmRestore = async (snapId: string) => {
    setRestoringId(snapId);
    setStatusMsg(null);
    try {
      const restored = await restoreSnapshot(snapId);
      if (restored && onRestoreState) {
        onRestoreState(restored);
        setStatusMsg('স্ন্যাপশট সফলভাবে রিস্টোর করা হয়েছে!');
        setConfirmRestoreId(null);
      }
    } catch (err: any) {
      setStatusMsg(err?.message || 'স্ন্যাপশট রিস্টোর করা যায়নি');
    } finally {
      setRestoringId(null);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4 overflow-y-auto">
      <div className="bg-[#0B1F1A] border border-emerald-800/60 rounded-2xl w-full max-w-5xl max-h-[92vh] flex flex-col shadow-2xl text-emerald-50 overflow-hidden my-auto">
        <div className="px-4 sm:px-6 py-4 bg-[#112620] border-b border-emerald-800/60 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#24CFA4]/20 border border-[#24CFA4]/40 text-[#45EBBE] flex items-center justify-center">
              <ShieldAlert className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-extrabold text-white">
                অডিট লগ, DGDA কন্ট্রোল্ড রেজিস্টার ও ব্যাকআপ রিস্টোর
              </h2>
              <p className="text-xs text-emerald-200/70">
                কার্যক্রম ট্রেইল, অ্যান্টিবায়োটিক/শিডিউল ড্রাগ রেজিস্টার এবং অটো-স্ন্যাপশট রিকভারি
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl bg-[#0A1915] hover:bg-rose-950/60 border border-emerald-800/60 text-emerald-200 hover:text-white cursor-pointer"
            aria-label="বন্ধ করুন"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 sm:p-5 space-y-4 overflow-y-auto flex-1">
          <div className="flex flex-wrap items-center justify-between gap-2 bg-[#112620] p-2 rounded-2xl border border-emerald-800/50">
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setActiveTab('audit')}
                className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
                  activeTab === 'audit'
                    ? 'bg-[#24CFA4] text-[#042A21]'
                    : 'text-emerald-200/80 hover:text-white'
                }`}
              >
                <History className="w-3.5 h-3.5" />
                অডিট লগ ({auditLogs.length})
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('dgda')}
                className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
                  activeTab === 'dgda'
                    ? 'bg-[#24CFA4] text-[#042A21]'
                    : 'text-emerald-200/80 hover:text-white'
                }`}
              >
                <ShieldAlert className="w-3.5 h-3.5" />
                DGDA কন্ট্রোল্ড রেজিস্টার ({controlledSales.length})
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('snapshots')}
                className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
                  activeTab === 'snapshots'
                    ? 'bg-[#24CFA4] text-[#042A21]'
                    : 'text-emerald-200/80 hover:text-white'
                }`}
              >
                <DatabaseBackup className="w-3.5 h-3.5" />
                অটো স্ন্যাপশট ও রিস্টোর
              </button>
            </div>

            <div className="flex items-center gap-2">
              {activeTab === 'audit' && (
                <button
                  type="button"
                  onClick={() => exportAuditLogsCsv(filteredLogs)}
                  className="px-3 py-1.5 rounded-xl bg-[#153D32] border border-emerald-700/50 text-[#45EBBE] text-xs font-bold flex items-center gap-1 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  অডিট CSV
                </button>
              )}
              {activeTab === 'dgda' && (
                <>
                  <button
                    type="button"
                    onClick={() => exportControlledRegisterCsv(transactions)}
                    className="px-3 py-1.5 rounded-xl bg-[#153D32] border border-emerald-700/50 text-[#45EBBE] text-xs font-bold flex items-center gap-1 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    DGDA CSV
                  </button>
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="px-3 py-1.5 rounded-xl bg-[#0E241E] border border-emerald-800/60 text-emerald-100 text-xs font-bold flex items-center gap-1 cursor-pointer"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    প্রিন্ট
                  </button>
                </>
              )}
            </div>
          </div>

          {statusMsg && (
            <div className="p-3 rounded-xl bg-emerald-950/70 border border-emerald-700/60 text-xs font-bold text-[#45EBBE]">
              {statusMsg}
            </div>
          )}

          {activeTab === 'audit' && (
            <div className="space-y-3">
              <input
                type="text"
                value={auditSearch}
                onChange={(e) => setAuditSearch(e.target.value)}
                placeholder="অপারেটর, ইনভয়েস বা অ্যাকশন দিয়ে খুঁজুন..."
                className="w-full px-3.5 py-2 rounded-xl bg-[#112620] border border-emerald-800/60 text-xs text-white placeholder-emerald-300/40 focus:border-[#24CFA4] focus:outline-none"
              />
              <div className="bg-[#112620] border border-emerald-800/50 rounded-2xl overflow-hidden">
                <div className="overflow-x-auto max-h-[380px]">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead className="bg-[#0A1915] text-emerald-300/80">
                      <tr>
                        <th className="py-2.5 px-4">তারিখ ও সময়</th>
                        <th className="py-2.5 px-3">অপারেটর</th>
                        <th className="py-2.5 px-3">অ্যাকশন</th>
                        <th className="py-2.5 px-3">বিবরণ</th>
                        <th className="py-2.5 px-4 text-right">পরিমাণ (৳)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-emerald-800/40">
                      {filteredLogs.length === 0 ? (
                        <tr>
                          <td colSpan={5} className="py-8 text-center text-emerald-200/60">
                            কোনো অডিট লগ পাওয়া যায়নি।
                          </td>
                        </tr>
                      ) : (
                        filteredLogs.map((l) => (
                          <tr key={l.id} className="hover:bg-[#0E241E]">
                            <td className="py-2.5 px-4 font-mono text-emerald-200/80 whitespace-nowrap">
                              {new Date(l.timestampMs).toLocaleString('bn-BD')}
                            </td>
                            <td className="py-2.5 px-3 font-bold text-white">{l.actorName}</td>
                            <td className="py-2.5 px-3 font-mono text-[#45EBBE]">{l.actionType}</td>
                            <td className="py-2.5 px-3 text-emerald-100">{l.summary}</td>
                            <td className="py-2.5 px-4 text-right font-mono tabular-nums text-white">
                              {typeof l.amount === 'number' ? `৳${l.amount.toFixed(2)}` : '—'}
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

          {activeTab === 'dgda' && (
            <div className="bg-[#112620] border border-emerald-800/50 rounded-2xl overflow-hidden">
              <div className="overflow-x-auto max-h-[420px]">
                <table className="w-full text-left border-collapse text-xs">
                  <thead className="bg-[#0A1915] text-emerald-300/80">
                    <tr>
                      <th className="py-2.5 px-4">তারিখ ও ইনভয়েস</th>
                      <th className="py-2.5 px-3">রোগীর নাম ও মোবাইল</th>
                      <th className="py-2.5 px-3">শিডিউল ক্যাটাগরি</th>
                      <th className="py-2.5 px-3">বিক্রিত ওষুধসমূহ</th>
                      <th className="py-2.5 px-4 text-right">মোট (৳)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-emerald-800/40">
                    {controlledSales.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="py-8 text-center text-emerald-200/60">
                          অ্যান্টিবায়োটিক বা শিডিউল ড্রাগ বিক্রয়ের রেকর্ড এখনো নেই।
                        </td>
                      </tr>
                    ) : (
                      controlledSales.map(({ tx, scheduleCategory }) => (
                        <tr key={tx.id} className="hover:bg-[#0E241E]">
                          <td className="py-2.5 px-4 font-mono whitespace-nowrap">
                            <div className="text-white font-bold">{tx.dateStr}</div>
                            <div className="text-emerald-200/60">{tx.invoiceNo}</div>
                          </td>
                          <td className="py-2.5 px-3">
                            <div className="font-bold text-white">{tx.partyName}</div>
                            <div className="text-[11px] font-mono text-emerald-200/70">
                              {tx.partyPhone || '—'} · বয়স: {tx.patientAge || '-'}
                            </div>
                          </td>
                          <td className="py-2.5 px-3">
                            <span className="px-2 py-0.5 rounded-lg bg-amber-950/70 border border-amber-700/60 text-amber-300 font-bold">
                              {scheduleCategory}
                            </span>
                          </td>
                          <td className="py-2.5 px-3 font-mono text-emerald-100">{tx.itemsSummary}</td>
                          <td className="py-2.5 px-4 text-right font-mono tabular-nums font-bold text-[#45EBBE]">
                            ৳{tx.grandTotal.toFixed(2)}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {activeTab === 'snapshots' && (
            <div className="bg-[#112620] border border-emerald-800/50 rounded-2xl overflow-hidden">
              <div className="px-4 py-3 border-b border-emerald-800/50 flex items-center justify-between">
                <span className="text-xs font-bold text-white">সার্ভার অটো-স্ন্যাপশট তালিকা</span>
                <button
                  type="button"
                  onClick={() => {
                    setLoadingSnapshots(true);
                    fetchSnapshots()
                      .then((list) => setSnapshots(list))
                      .finally(() => setLoadingSnapshots(false));
                  }}
                  className="px-2.5 py-1 rounded-lg bg-[#0E241E] border border-emerald-800/60 text-xs text-[#45EBBE] flex items-center gap-1 cursor-pointer"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${loadingSnapshots ? 'animate-spin' : ''}`} />
                  রিফ্রেশ
                </button>
              </div>
              <div className="divide-y divide-emerald-800/40 max-h-[380px] overflow-y-auto text-xs">
                {loadingSnapshots ? (
                  <div className="py-8 text-center text-emerald-200/70">লোড হচ্ছে...</div>
                ) : snapshots.length === 0 ? (
                  <div className="py-8 text-center text-emerald-200/60">
                    কোনো অটো-স্ন্যাপশট পাওয়া যায়নি। ডাটা সেভ হলে স্বয়ংক্রিয়ভাবে স্ন্যাপশট তৈরি হয়।
                  </div>
                ) : (
                  snapshots.map((snap) => (
                    <div key={snap.id} className="px-4 py-3 flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <div className="font-bold text-white">
                          {new Date(snap.createdAtMs).toLocaleString('bn-BD')} ·{' '}
                          <span className="text-[#45EBBE]">{snap.reason}</span>
                        </div>
                        <div className="text-[11px] font-mono text-emerald-200/70 mt-0.5">
                          ওষুধ: {snap.inventoryCount} · ইনভয়েস: {snap.transactionsCount} · কাস্টমার: {snap.customersCount}
                        </div>
                      </div>
                      {confirmRestoreId === snap.id ? (
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            disabled={restoringId === snap.id}
                            onClick={() => handleConfirmRestore(snap.id)}
                            className="px-3 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-bold cursor-pointer"
                          >
                            {restoringId === snap.id ? 'রিস্টোর হচ্ছে...' : 'হ্যাঁ, রিস্টোর করুন'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmRestoreId(null)}
                            className="px-2.5 py-1.5 rounded-xl bg-[#0A1915] border border-emerald-800/60 text-emerald-200 cursor-pointer"
                          >
                            বাতিল
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmRestoreId(snap.id)}
                          className="px-3 py-1.5 rounded-xl bg-[#153D32] hover:bg-[#1B4E40] border border-emerald-700/50 text-[#45EBBE] font-bold cursor-pointer"
                        >
                          রিস্টোর করুন
                        </button>
                      )}
                    </div>
                  ))
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
