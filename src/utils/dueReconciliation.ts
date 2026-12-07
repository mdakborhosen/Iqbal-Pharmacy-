import { computePurchaseItemMetrics, formatCleanMoney } from '../data/bdMedicines';
import {
  compareTransactionsByDate,
  getDueTransactionKind,
  parseTxDateMs,
  PurchaseCartItem,
  ReconciledInvoiceRef,
  Transaction,
} from '../types';
import { roundFinalBillAmount } from './pharmacyIntelligence';
import { isDueEntryItem } from './whatsappShare';

export interface SupplierDueSummary {
  normalizedKey: string;
  displayName: string;
  phone: string;
  totalDue: number;
  invoiceCount: number;
  invoices: Transaction[];
}

export interface CustomerDueSummary {
  totalDueFromInvoices: number;
  ledgerDue: number;
  suggestedDue: number;
  invoices: Transaction[];
}

export function normalizeSupplierPartyName(name: string): string {
  return (name || '')
    .replace(/(\s*\(ডিপো চালান\)\s*)+$/gi, '')
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase();
}

export function stripSupplierDepotSuffix(name: string): string {
  return (name || '')
    .replace(/(\s*\(ডিপো চালান\)\s*)+$/gi, '')
    .trim()
    .replace(/\s+/g, ' ');
}

export function getCanonicalDocIdSimple(rawId: string, shopId = ''): string {
  if (!rawId) return '';
  if (shopId && rawId.startsWith(`${shopId}__`)) {
    return rawId.slice(shopId.length + 2);
  }
  return rawId;
}

export function getUnpaidPurchaseInvoicesForSupplier(
  transactions: Transaction[],
  supplierName: string,
  excludeTxId?: string,
  shopId = ''
): Transaction[] {
  const targetKey = normalizeSupplierPartyName(supplierName);
  if (!targetKey || targetKey === 'সকল কোম্পানি' || targetKey === 'all companies') {
    return [];
  }
  const exCanon = excludeTxId ? getCanonicalDocIdSimple(excludeTxId, shopId) : '';
  return transactions
    .filter((tx) => {
      if (tx.txType !== 'purchase') return false;
      if ((tx.dueAmount || 0) <= 0.009) return false;
      if (exCanon && getCanonicalDocIdSimple(tx.id, shopId) === exCanon) return false;
      return normalizeSupplierPartyName(tx.partyName) === targetKey;
    })
    .sort((a, b) => {
      const dateCmp = parseTxDateMs(a.dateStr) - parseTxDateMs(b.dateStr);
      if (dateCmp !== 0) return dateCmp;
      return (a.updatedAtMs || 0) - (b.updatedAtMs || 0);
    });
}

export function getAllSupplierDueSummaries(
  transactions: Transaction[],
  excludeTxId?: string,
  shopId = ''
): SupplierDueSummary[] {
  const exCanon = excludeTxId ? getCanonicalDocIdSimple(excludeTxId, shopId) : '';
  const map = new Map<string, SupplierDueSummary>();

  for (const tx of transactions) {
    if (tx.txType !== 'purchase') continue;
    if ((tx.dueAmount || 0) <= 0.009) continue;
    if (exCanon && getCanonicalDocIdSimple(tx.id, shopId) === exCanon) continue;

    const norm = normalizeSupplierPartyName(tx.partyName);
    if (!norm) continue;
    const cleanName = stripSupplierDepotSuffix(tx.partyName);

    const existing = map.get(norm);
    if (existing) {
      existing.totalDue = Number((existing.totalDue + (tx.dueAmount || 0)).toFixed(2));
      existing.invoiceCount += 1;
      existing.invoices.push(tx);
      if (!existing.phone && tx.partyPhone && tx.partyPhone !== 'কোম্পানি ডিপো') {
        existing.phone = tx.partyPhone;
      }
    } else {
      map.set(norm, {
        normalizedKey: norm,
        displayName: cleanName,
        phone: tx.partyPhone && tx.partyPhone !== 'কোম্পানি ডিপো' ? tx.partyPhone : '',
        totalDue: Number((tx.dueAmount || 0).toFixed(2)),
        invoiceCount: 1,
        invoices: [tx],
      });
    }
  }

  const results = Array.from(map.values());
  for (const summary of results) {
    summary.invoices.sort((a, b) => {
      const d = parseTxDateMs(a.dateStr) - parseTxDateMs(b.dateStr);
      if (d !== 0) return d;
      return (a.updatedAtMs || 0) - (b.updatedAtMs || 0);
    });
  }
  return results.sort((a, b) => b.totalDue - a.totalDue);
}

export interface SupplierCompanySummary extends SupplierDueSummary {
  totalPurchaseBill: number;
  totalPaidAmount: number;
  totalInvoiceCount: number;
  unpaidInvoiceCount: number;
  allPurchaseInvoices: Transaction[];
}

export function getAllSupplierCompanySummaries(
  transactions: Transaction[],
  excludeTxId?: string,
  shopId = ''
): SupplierCompanySummary[] {
  const exCanon = excludeTxId ? getCanonicalDocIdSimple(excludeTxId, shopId) : '';
  const map = new Map<string, SupplierCompanySummary>();

  const ensureEntry = (rawName: string, rawPhone?: string): SupplierCompanySummary | null => {
    const norm = normalizeSupplierPartyName(rawName);
    if (!norm) return null;
    const cleanName = stripSupplierDepotSuffix(rawName);
    let existing = map.get(norm);
    if (!existing) {
      existing = {
        normalizedKey: norm,
        displayName: cleanName,
        phone: rawPhone && rawPhone !== 'কোম্পানি ডিপো' ? rawPhone : '',
        totalDue: 0,
        invoiceCount: 0,
        invoices: [],
        totalPurchaseBill: 0,
        totalPaidAmount: 0,
        totalInvoiceCount: 0,
        unpaidInvoiceCount: 0,
        allPurchaseInvoices: [],
      };
      map.set(norm, existing);
    } else if (!existing.phone && rawPhone && rawPhone !== 'কোম্পানি ডিপো') {
      existing.phone = rawPhone;
    }
    return existing;
  };

  for (const tx of transactions) {
    if (exCanon && getCanonicalDocIdSimple(tx.id, shopId) === exCanon) continue;

    if (tx.txType === 'purchase') {
      const entry = ensureEntry(tx.partyName, tx.partyPhone);
      if (!entry) continue;

      entry.totalPurchaseBill = Number((entry.totalPurchaseBill + (tx.grandTotal || 0)).toFixed(2));
      entry.totalPaidAmount = Number((entry.totalPaidAmount + (tx.paidAmount || 0)).toFixed(2));
      entry.totalInvoiceCount += 1;
      entry.allPurchaseInvoices.push(tx);

      if ((tx.dueAmount || 0) > 0.009) {
        entry.totalDue = Number((entry.totalDue + (tx.dueAmount || 0)).toFixed(2));
        entry.invoiceCount += 1;
        entry.unpaidInvoiceCount += 1;
        entry.invoices.push(tx);
      }
    } else if (
      tx.txType === 'purchase_return' ||
      getDueTransactionKind(tx, transactions) === 'due_payment'
    ) {
      ensureEntry(tx.partyName, tx.partyPhone);
    }
  }

  const results = Array.from(map.values());
  for (const summary of results) {
    summary.invoices.sort((a, b) => {
      const d = parseTxDateMs(a.dateStr) - parseTxDateMs(b.dateStr);
      if (d !== 0) return d;
      return (a.updatedAtMs || 0) - (b.updatedAtMs || 0);
    });
    summary.allPurchaseInvoices.sort((a, b) => compareTransactionsByDate(a, b, 'desc'));
  }

  return results.sort((a, b) => {
    if (b.totalDue !== a.totalDue) return b.totalDue - a.totalDue;
    return b.totalPurchaseBill - a.totalPurchaseBill;
  });
}

export function matchesSaleInvoiceParty(
  tx: Transaction,
  opts: { customerId?: string; customerName?: string; customerPhone?: string },
  shopId = ''
): boolean {
  const cId = opts.customerId ? getCanonicalDocIdSimple(opts.customerId, shopId) : '';
  const txPartyId = tx.partyId ? getCanonicalDocIdSimple(tx.partyId, shopId) : '';
  if (cId && cId !== 'walk-in' && txPartyId === cId) {
    return true;
  }

  const cPhoneDigits = (opts.customerPhone || '').replace(/[^0-9]/g, '');
  const txPhoneDigits = (tx.partyPhone || '').replace(/[^0-9]/g, '');
  if (cPhoneDigits.length >= 6 && txPhoneDigits === cPhoneDigits) {
    return true;
  }

  const cNameNorm = (opts.customerName || '').trim().toLowerCase().replace(/\s+/g, ' ');
  const txNameNorm = (tx.partyName || '').trim().toLowerCase().replace(/\s+/g, ' ');
  if (
    cNameNorm &&
    cNameNorm !== 'সাধারণ ক্রেতা' &&
    cNameNorm !== 'সাধারণ ক্রেতা (walk-in)' &&
    cNameNorm !== 'সরাসরি ক্যাশ কাস্টমার' &&
    cNameNorm !== 'walk-in' &&
    txNameNorm === cNameNorm
  ) {
    return true;
  }

  return false;
}

export function getUnpaidSaleInvoicesForCustomer(
  transactions: Transaction[],
  opts: { customerId?: string; customerName?: string; customerPhone?: string },
  excludeTxId?: string,
  shopId = ''
): Transaction[] {
  const exCanon = excludeTxId ? getCanonicalDocIdSimple(excludeTxId, shopId) : '';
  return transactions
    .filter((tx) => {
      if (tx.txType !== 'sale') return false;
      if ((tx.dueAmount || 0) <= 0.009) return false;
      if (exCanon && getCanonicalDocIdSimple(tx.id, shopId) === exCanon) return false;
      return matchesSaleInvoiceParty(tx, opts, shopId);
    })
    .sort((a, b) => {
      const dateCmp = parseTxDateMs(a.dateStr) - parseTxDateMs(b.dateStr);
      if (dateCmp !== 0) return dateCmp;
      return (a.updatedAtMs || 0) - (b.updatedAtMs || 0);
    });
}

export function getCustomerDueSummary(
  transactions: Transaction[],
  opts: {
    customerId?: string;
    customerName?: string;
    customerPhone?: string;
    ledgerTotalDue?: number;
  },
  excludeTxId?: string,
  shopId = ''
): CustomerDueSummary {
  const invoices = getUnpaidSaleInvoicesForCustomer(transactions, opts, excludeTxId, shopId);
  const totalDueFromInvoices = Number(
    invoices.reduce((sum, tx) => sum + (tx.dueAmount || 0), 0).toFixed(2)
  );
  const ledgerDue = Math.max(0, Number((opts.ledgerTotalDue || 0).toFixed(2)));
  const suggestedDue =
    totalDueFromInvoices > 0 ? Math.max(totalDueFromInvoices, ledgerDue) : ledgerDue;
  return {
    totalDueFromInvoices,
    ledgerDue,
    suggestedDue,
    invoices,
  };
}

export interface ReconcileInvoiceResult {
  reconciledTotal: number;
  reconciledRefs: ReconciledInvoiceRef[];
  nextTransactions: Transaction[];
  modifiedOldInvoices: Transaction[];
}

/**
 * Reconciles Due cart items in a new/edited Purchase or Sale invoice against earlier unpaid invoices
 * of the same supplier/customer (FIFO, prioritizing explicit reconcileInvoiceIds).
 *
 * IMPORTANT: Never mutates oldTx.paidAmount (so daily cash-flow metrics never double-count)!
 * Instead, reduces oldTx.dueAmount and links oldTx.reconciledIntoInvoiceNo -> newInvoiceNo.
 */
export function reconcilePreviousInvoicesForOrder(params: {
  transactions: Transaction[];
  dueCartItems: Array<{
    brandName?: string;
    dosageForm?: string;
    medicineId?: string;
    unitPrice?: number;
    purchasePrice?: number;
    qty?: number;
    packRate?: number;
    packUnit?: string;
    packCount?: number;
    unitsPerPack?: number;
    customLineTotal?: number;
    reconcilePreviousInvoices?: boolean;
    reconcileInvoiceIds?: string[];
  }>;
  targetType: 'purchase' | 'sale';
  newTxId: string;
  newInvoiceNo: string;
  partyMatcher: (tx: Transaction) => boolean;
  existingEditedTx?: Transaction;
  shopId?: string;
  nowMs?: number;
}): ReconcileInvoiceResult {
  const {
    transactions,
    dueCartItems,
    targetType,
    newTxId,
    newInvoiceNo,
    partyMatcher,
    existingEditedTx,
    shopId = '',
    nowMs = Date.now(),
  } = params;

  const newCanonId = getCanonicalDocIdSimple(newTxId, shopId);
  const cloned = transactions.map((t) => ({ ...t }));
  const modifiedMap = new Map<string, Transaction>();

  // 1. If editing an existing invoice that previously reconciled older invoices, restore those old dues first
  if (existingEditedTx?.reconciledFromInvoices?.length) {
    for (const ref of existingEditedTx.reconciledFromInvoices) {
      const refCanonId = getCanonicalDocIdSimple(ref.txId, shopId);
      const oldTarget = cloned.find((t) => getCanonicalDocIdSimple(t.id, shopId) === refCanonId);
      if (oldTarget && ref.amount > 0) {
        const maxRestorable = Math.max(0, (oldTarget.grandTotal || 0) - (oldTarget.paidAmount || 0));
        const restoredDue = Math.min(
          maxRestorable > 0 ? maxRestorable : oldTarget.dueAmount + ref.amount,
          Number(((oldTarget.dueAmount || 0) + ref.amount).toFixed(2))
        );
        const remainingReconciledAmt = Math.max(
          0,
          Number(((oldTarget.reconciledDueAmount || 0) - ref.amount).toFixed(2))
        );
        oldTarget.dueAmount = restoredDue;
        oldTarget.reconciledDueAmount = remainingReconciledAmt > 0 ? remainingReconciledAmt : undefined;
        if (remainingReconciledAmt <= 0 || oldTarget.reconciledIntoTxId === newCanonId) {
          oldTarget.reconciledIntoInvoiceNo = undefined;
          oldTarget.reconciledIntoTxId = undefined;
        }
        oldTarget.updatedAtMs = nowMs;
        modifiedMap.set(getCanonicalDocIdSimple(oldTarget.id, shopId), oldTarget);
      }
    }
  }

  // 2. Compute total due budget to reconcile from active Due items in the cart
  let remainingBudget = 0;
  const preferredIds: string[] = [];

  for (const item of dueCartItems) {
    if (!isDueEntryItem(item)) continue;
    if (item.reconcilePreviousInvoices === false) continue;
    const itemAmount =
      targetType === 'purchase'
        ? computePurchaseItemMetrics(item as PurchaseCartItem).lineTotal
        : Number(((Number(item.unitPrice) || 0) * Math.max(1, Number(item.qty) || 1)).toFixed(2));
    if (itemAmount > 0) {
      remainingBudget = Number((remainingBudget + itemAmount).toFixed(2));
    }
    if (Array.isArray(item.reconcileInvoiceIds)) {
      for (const rid of item.reconcileInvoiceIds) {
        const cRid = getCanonicalDocIdSimple(rid, shopId);
        if (cRid && !preferredIds.includes(cRid)) {
          preferredIds.push(cRid);
        }
      }
    }
  }

  const reconciledRefs: ReconciledInvoiceRef[] = [];
  let reconciledTotal = 0;

  if (remainingBudget > 0) {
    const preferredIdSet = new Set(preferredIds);
    // Gather eligible unpaid invoices (explicitly selected IDs OR matching party)
    const eligible = cloned.filter((tx) => {
      if (tx.txType !== targetType) return false;
      if ((tx.dueAmount || 0) <= 0.009) return false;
      const txCanon = getCanonicalDocIdSimple(tx.id, shopId);
      if (txCanon === newCanonId) return false;
      return preferredIdSet.has(txCanon) || partyMatcher(tx);
    });

    // Prioritize explicitly selected invoice IDs first, then remaining oldest-first (FIFO)
    const prefRank = new Map<string, number>();
    preferredIds.forEach((id, idx) => prefRank.set(id, idx));

    eligible.sort((a, b) => {
      const aCanon = getCanonicalDocIdSimple(a.id, shopId);
      const bCanon = getCanonicalDocIdSimple(b.id, shopId);
      const aPref = prefRank.has(aCanon) ? prefRank.get(aCanon)! : Number.MAX_SAFE_INTEGER;
      const bPref = prefRank.has(bCanon) ? prefRank.get(bCanon)! : Number.MAX_SAFE_INTEGER;
      if (aPref !== bPref) return aPref - bPref;
      const d = parseTxDateMs(a.dateStr) - parseTxDateMs(b.dateStr);
      if (d !== 0) return d;
      return (a.updatedAtMs || 0) - (b.updatedAtMs || 0);
    });

    for (const oldTx of eligible) {
      if (remainingBudget <= 0.009) break;
      const availDue = Number((oldTx.dueAmount || 0).toFixed(2));
      if (availDue <= 0) continue;

      const deduct = Number(Math.min(remainingBudget, availDue).toFixed(2));
      if (deduct <= 0) continue;

      const nextDueRaw = Number((availDue - deduct).toFixed(2));
      oldTx.dueAmount = nextDueRaw < 0.01 ? 0 : nextDueRaw;
      oldTx.reconciledDueAmount = Number(((oldTx.reconciledDueAmount || 0) + deduct).toFixed(2));
      oldTx.reconciledIntoInvoiceNo = newInvoiceNo;
      oldTx.reconciledIntoTxId = newCanonId;
      oldTx.updatedAtMs = nowMs;

      const oldCanonId = getCanonicalDocIdSimple(oldTx.id, shopId);
      modifiedMap.set(oldCanonId, oldTx);
      reconciledRefs.push({
        txId: oldCanonId,
        invoiceNo: oldTx.invoiceNo,
        amount: deduct,
      });

      reconciledTotal = Number((reconciledTotal + deduct).toFixed(2));
      remainingBudget = Number((remainingBudget - deduct).toFixed(2));
    }
  }

  return {
    reconciledTotal,
    reconciledRefs,
    nextTransactions: cloned,
    modifiedOldInvoices: Array.from(modifiedMap.values()),
  };
}

/**
 * Restores dueAmount on previously reconciled source invoices when a consolidated invoice is deleted.
 */
export function restoreReconciledInvoicesOnDelete(params: {
  transactions: Transaction[];
  deletedTx: Transaction;
  shopId?: string;
  nowMs?: number;
}): {
  nextTransactions: Transaction[];
  modifiedSourceInvoices: Transaction[];
} {
  const { transactions, deletedTx, shopId = '', nowMs = Date.now() } = params;
  const deletedCanonId = getCanonicalDocIdSimple(deletedTx.id, shopId);
  const refs = deletedTx.reconciledFromInvoices || [];
  if (refs.length === 0) {
    return {
      nextTransactions: transactions.filter(
        (t) => getCanonicalDocIdSimple(t.id, shopId) !== deletedCanonId
      ),
      modifiedSourceInvoices: [],
    };
  }

  const modifiedSourceInvoices: Transaction[] = [];
  const nextTransactions = transactions
    .filter((t) => getCanonicalDocIdSimple(t.id, shopId) !== deletedCanonId)
    .map((t) => {
      const tCanon = getCanonicalDocIdSimple(t.id, shopId);
      const ref = refs.find((r) => getCanonicalDocIdSimple(r.txId, shopId) === tCanon);
      if (!ref || ref.amount <= 0) return t;

      const maxRestorable = Math.max(0, (t.grandTotal || 0) - (t.paidAmount || 0));
      const restoredDue = Math.min(
        maxRestorable > 0 ? maxRestorable : t.dueAmount + ref.amount,
        Number(((t.dueAmount || 0) + ref.amount).toFixed(2))
      );
      const remainingRec = Math.max(
        0,
        Number(((t.reconciledDueAmount || 0) - ref.amount).toFixed(2))
      );
      const updatedOld: Transaction = {
        ...t,
        dueAmount: restoredDue,
        reconciledDueAmount: remainingRec > 0 ? remainingRec : undefined,
        reconciledIntoInvoiceNo:
          remainingRec > 0 && t.reconciledIntoTxId !== deletedCanonId
            ? t.reconciledIntoInvoiceNo
            : undefined,
        reconciledIntoTxId:
          remainingRec > 0 && t.reconciledIntoTxId !== deletedCanonId
            ? t.reconciledIntoTxId
            : undefined,
        updatedAtMs: nowMs,
      };
      modifiedSourceInvoices.push(updatedOld);
      return updatedOld;
    });

  return { nextTransactions, modifiedSourceInvoices };
}

function adjustDueLinesInItemsSummary(itemsSummary: string, delta: number): string {
  if (Math.abs(delta) < 0.009) return itemsSummary;
  const rawLines = (itemsSummary || '')
    .split(/\r?\n/)
    .filter((l) => l.trim().length > 0);
  const dueRegex =
    /^(\d+)\.([a-z\s/]+)\.(.+?)\s*\(৳([\d.]+)\)\s*[×x*]\s*(\d+)\s*=\s*([\d.]+)(.*)$/i;

  const dueLineIndices: number[] = [];
  for (let i = 0; i < rawLines.length; i++) {
    const line = rawLines[i];
    const m = line.match(dueRegex);
    if (m) {
      const formPrefix = m[2].trim().toLowerCase();
      const label = m[3].trim();
      if (
        formPrefix === 'due' ||
        /^(due|previous\s*due|prev\s*due|বকেয়া|পূর্বের\s*বকেয়া)$/i.test(label)
      ) {
        dueLineIndices.push(i);
      }
    }
  }

  if (dueLineIndices.length === 0) {
    if (delta > 0.009) {
      const amtStr = formatCleanMoney(delta);
      return [
        ...rawLines,
        `${rawLines.length + 1}.due.Due (৳${amtStr}) × 1=${amtStr} [নন-স্টক/শুধু-বিল]`,
      ].join('\n');
    }
    return itemsSummary;
  }

  let remainingDelta = Number(delta.toFixed(2));
  const indicesToRemove = new Set<number>();

  if (remainingDelta > 0.009) {
    const targetIdx = dueLineIndices[dueLineIndices.length - 1];
    const m = rawLines[targetIdx].match(dueRegex);
    if (m) {
      const serial = m[1];
      const label = m[3].trim() || 'Due';
      const oldUnit = parseFloat(m[4]) || 0;
      const oldQty = Math.max(1, parseInt(m[5], 10) || 1);
      const oldTotal = parseFloat(m[6]) || oldUnit * oldQty;
      const tail = m[7] || '';
      const nextTotal = Number((oldTotal + remainingDelta).toFixed(2));
      const amtStr = formatCleanMoney(nextTotal);
      rawLines[targetIdx] = `${serial}.due.${label} (৳${amtStr}) × 1=${amtStr}${tail}`;
    }
  } else if (remainingDelta < -0.009) {
    let toDeduct = Math.abs(remainingDelta);
    for (let k = dueLineIndices.length - 1; k >= 0 && toDeduct > 0.009; k--) {
      const idx = dueLineIndices[k];
      const m = rawLines[idx].match(dueRegex);
      if (!m) continue;
      const serial = m[1];
      const label = m[3].trim() || 'Due';
      const oldUnit = parseFloat(m[4]) || 0;
      const oldQty = Math.max(1, parseInt(m[5], 10) || 1);
      const oldTotal = parseFloat(m[6]) || oldUnit * oldQty;
      const tail = m[7] || '';
      const take = Math.min(oldTotal, toDeduct);
      const nextTotal = Math.max(0, Number((oldTotal - take).toFixed(2)));
      toDeduct = Number((toDeduct - take).toFixed(2));

      if (nextTotal <= 0.009 && rawLines.length - indicesToRemove.size > 1) {
        indicesToRemove.add(idx);
      } else {
        const amtStr = formatCleanMoney(nextTotal);
        rawLines[idx] = `${serial}.due.${label} (৳${amtStr}) × 1=${amtStr}${tail}`;
      }
    }
  }

  const finalLines = rawLines.filter((_, idx) => !indicesToRemove.has(idx));
  if (indicesToRemove.size > 0) {
    return finalLines.map((ln, idx) => ln.replace(/^\d+\./, `${idx + 1}.`)).join('\n');
  }
  return finalLines.join('\n');
}

export interface PropagateReconciliationResult {
  nextTransactions: Transaction[];
  updatedEditedTx: Transaction;
  modifiedDownstreamInvoices: Transaction[];
  downstreamCustomerDueDeltas: Array<{ partyId: string; dueDelta: number }>;
}

/**
 * When a previous invoice (oldTx -> editedTx) is edited and its unpaid balance changes,
 * automatically propagates that change to any subsequent invoice(s) where oldTx was reconciled,
 * updating their Due item line, subTotal, grandTotal, dueAmount, reconciledDueAmount, and refs.
 */
export function propagateEditedInvoiceReconciliation(params: {
  transactions: Transaction[];
  oldTx: Transaction;
  editedTx: Transaction;
  shopId?: string;
  nowMs?: number;
}): PropagateReconciliationResult {
  const { transactions, oldTx, editedTx, shopId = '', nowMs = Date.now() } = params;
  const cloned: Transaction[] = transactions.map((t) => ({
    ...t,
    reconciledFromInvoices: t.reconciledFromInvoices
      ? t.reconciledFromInvoices.map((r) => ({ ...r }))
      : undefined,
  }));
  const modifiedMap = new Map<string, Transaction>();
  const customerDueDeltaMap = new Map<string, number>();
  const visited = new Set<string>();

  const editedCanonId = getCanonicalDocIdSimple(editedTx.id, shopId);
  const editedIdx = cloned.findIndex(
    (t) => getCanonicalDocIdSimple(t.id, shopId) === editedCanonId
  );
  if (editedIdx >= 0) {
    cloned[editedIdx] = {
      ...editedTx,
      reconciledFromInvoices: editedTx.reconciledFromInvoices
        ? editedTx.reconciledFromInvoices.map((r) => ({ ...r }))
        : undefined,
    };
  }

  const processNode = (
    prevTxBeforeEdit: Transaction,
    currTxAfterEdit: Transaction
  ): Transaction => {
    const srcCanonId = getCanonicalDocIdSimple(currTxAfterEdit.id, shopId);
    if (visited.has(srcCanonId)) return currTxAfterEdit;
    visited.add(srcCanonId);

    const downstreamMatches: Array<{ txIdx: number; refIdx: number; oldAmount: number }> = [];
    for (let i = 0; i < cloned.length; i++) {
      const candidate = cloned[i];
      if (getCanonicalDocIdSimple(candidate.id, shopId) === srcCanonId) continue;
      const refs = candidate.reconciledFromInvoices;
      if (!refs || refs.length === 0) continue;
      const refIdx = refs.findIndex(
        (r) => getCanonicalDocIdSimple(r.txId, shopId) === srcCanonId
      );
      if (refIdx >= 0) {
        downstreamMatches.push({
          txIdx: i,
          refIdx,
          oldAmount: Number((refs[refIdx].amount || 0).toFixed(2)),
        });
      }
    }

    if (downstreamMatches.length === 0) {
      return currTxAfterEdit;
    }

    downstreamMatches.sort((a, b) => {
      const txA = cloned[a.txIdx];
      const txB = cloned[b.txIdx];
      const d = parseTxDateMs(txA.dateStr) - parseTxDateMs(txB.dateStr);
      if (d !== 0) return d;
      return (txA.updatedAtMs || 0) - (txB.updatedAtMs || 0);
    });

    const oldAbsorbedTotal = Number(
      downstreamMatches.reduce((sum, m) => sum + m.oldAmount, 0).toFixed(2)
    );
    const rawNewBalance = Math.max(
      0,
      Number(((currTxAfterEdit.grandTotal || 0) - (currTxAfterEdit.paidAmount || 0)).toFixed(2))
    );

    const wasFullyReconciled = (prevTxBeforeEdit.dueAmount || 0) <= 0.009;
    const targetAbsorbedTotal = wasFullyReconciled
      ? rawNewBalance
      : Math.min(oldAbsorbedTotal, rawNewBalance);

    const newAmounts = downstreamMatches.map((m) => m.oldAmount);
    const diff = Number((targetAbsorbedTotal - oldAbsorbedTotal).toFixed(2));

    if (diff > 0.009) {
      const preferredIntoCanon = prevTxBeforeEdit.reconciledIntoTxId
        ? getCanonicalDocIdSimple(prevTxBeforeEdit.reconciledIntoTxId, shopId)
        : '';
      let targetMatchIdx = downstreamMatches.findIndex(
        (m) => getCanonicalDocIdSimple(cloned[m.txIdx].id, shopId) === preferredIntoCanon
      );
      if (targetMatchIdx < 0) targetMatchIdx = downstreamMatches.length - 1;
      newAmounts[targetMatchIdx] = Number((newAmounts[targetMatchIdx] + diff).toFixed(2));
    } else if (diff < -0.009) {
      let toReduce = Math.abs(diff);
      for (let j = downstreamMatches.length - 1; j >= 0 && toReduce > 0.009; j--) {
        const take = Math.min(newAmounts[j], toReduce);
        newAmounts[j] = Number((newAmounts[j] - take).toFixed(2));
        toReduce = Number((toReduce - take).toFixed(2));
      }
    }

    const actualNewAbsorbedTotal = Number(
      newAmounts.reduce((sum, amt) => sum + amt, 0).toFixed(2)
    );

    const updatedSrc: Transaction = {
      ...currTxAfterEdit,
      dueAmount: Math.max(0, Number((rawNewBalance - actualNewAbsorbedTotal).toFixed(2))),
      updatedAtMs: nowMs,
    };

    const hasOwnFromRefs = Boolean(updatedSrc.reconciledFromInvoices?.length);
    if (actualNewAbsorbedTotal > 0.009) {
      let activeMatch = downstreamMatches[downstreamMatches.length - 1];
      for (let j = downstreamMatches.length - 1; j >= 0; j--) {
        if (newAmounts[j] > 0.009) {
          activeMatch = downstreamMatches[j];
          break;
        }
      }
      const targetDownstream = cloned[activeMatch.txIdx];
      updatedSrc.reconciledIntoTxId = getCanonicalDocIdSimple(targetDownstream.id, shopId);
      updatedSrc.reconciledIntoInvoiceNo = targetDownstream.invoiceNo;
      if (!hasOwnFromRefs) {
        updatedSrc.reconciledDueAmount = actualNewAbsorbedTotal;
      }
    } else {
      updatedSrc.reconciledIntoTxId = undefined;
      updatedSrc.reconciledIntoInvoiceNo = undefined;
      if (!hasOwnFromRefs) {
        updatedSrc.reconciledDueAmount = undefined;
      }
    }

    const srcIdxInCloned = cloned.findIndex(
      (t) => getCanonicalDocIdSimple(t.id, shopId) === srcCanonId
    );
    if (srcIdxInCloned >= 0) {
      cloned[srcIdxInCloned] = updatedSrc;
    }

    for (let j = 0; j < downstreamMatches.length; j++) {
      const m = downstreamMatches[j];
      const delta = Number((newAmounts[j] - m.oldAmount).toFixed(2));
      if (Math.abs(delta) < 0.009) {
        const dsOld = cloned[m.txIdx];
        if (
          dsOld.reconciledFromInvoices &&
          dsOld.reconciledFromInvoices[m.refIdx]?.invoiceNo !== updatedSrc.invoiceNo
        ) {
          const nextRefs = dsOld.reconciledFromInvoices.map((r, idx) =>
            idx === m.refIdx ? { ...r, invoiceNo: updatedSrc.invoiceNo } : r
          );
          const dsPatched: Transaction = {
            ...dsOld,
            reconciledFromInvoices: nextRefs,
            updatedAtMs: nowMs,
          };
          cloned[m.txIdx] = dsPatched;
          modifiedMap.set(getCanonicalDocIdSimple(dsPatched.id, shopId), dsPatched);
        }
        continue;
      }

      const dsOldSnapshot: Transaction = {
        ...cloned[m.txIdx],
        reconciledFromInvoices: cloned[m.txIdx].reconciledFromInvoices
          ? cloned[m.txIdx].reconciledFromInvoices!.map((r) => ({ ...r }))
          : undefined,
      };
      const dsCanonId = getCanonicalDocIdSimple(dsOldSnapshot.id, shopId);

      const nextRefs = (dsOldSnapshot.reconciledFromInvoices || [])
        .map((r, idx) => {
          if (idx !== m.refIdx) return r;
          return {
            ...r,
            invoiceNo: updatedSrc.invoiceNo,
            amount: newAmounts[j],
          };
        })
        .filter((r) => r.amount > 0.009);

      const nextReconciledDueTotal = Number(
        nextRefs.reduce((sum, r) => sum + (r.amount || 0), 0).toFixed(2)
      );

      const nextItemsSummary = adjustDueLinesInItemsSummary(dsOldSnapshot.itemsSummary, delta);
      const nextSubTotal = Math.max(0, Number(((dsOldSnapshot.subTotal || 0) + delta).toFixed(2)));
      const rawGrand = Math.max(
        0,
        Number(((dsOldSnapshot.grandTotal || 0) + delta).toFixed(2))
      );
      const nextGrandTotal =
        dsOldSnapshot.txType === 'sale' ? roundFinalBillAmount(rawGrand) : rawGrand;
      const nextDueAmount = Math.max(
        0,
        Number((nextGrandTotal - (dsOldSnapshot.paidAmount || 0)).toFixed(2))
      );

      const dsUpdatedRaw: Transaction = {
        ...dsOldSnapshot,
        itemsSummary: nextItemsSummary,
        subTotal: nextSubTotal,
        grandTotal: nextGrandTotal,
        dueAmount: nextDueAmount,
        reconciledFromInvoices: nextRefs.length > 0 ? nextRefs : undefined,
        reconciledDueAmount:
          nextReconciledDueTotal > 0.009 ? nextReconciledDueTotal : undefined,
        updatedAtMs: nowMs,
      };

      cloned[m.txIdx] = dsUpdatedRaw;
      const dsFinal = processNode(dsOldSnapshot, dsUpdatedRaw);
      cloned[m.txIdx] = dsFinal;
      modifiedMap.set(dsCanonId, dsFinal);

      if (dsFinal.txType === 'sale' && dsFinal.partyId && dsFinal.partyId !== 'walk-in') {
        const custCanon = getCanonicalDocIdSimple(dsFinal.partyId, shopId);
        const dueChange = Number(
          ((dsFinal.dueAmount || 0) - (dsOldSnapshot.dueAmount || 0)).toFixed(2)
        );
        if (Math.abs(dueChange) >= 0.009) {
          customerDueDeltaMap.set(
            custCanon,
            Number(((customerDueDeltaMap.get(custCanon) || 0) + dueChange).toFixed(2))
          );
        }
      }
    }

    return updatedSrc;
  };

  const finalEditedTx = processNode(oldTx, editedTx);
  if (editedIdx >= 0) {
    cloned[editedIdx] = finalEditedTx;
  }

  return {
    nextTransactions: cloned,
    updatedEditedTx: finalEditedTx,
    modifiedDownstreamInvoices: Array.from(modifiedMap.values()),
    downstreamCustomerDueDeltas: Array.from(customerDueDeltaMap.entries()).map(
      ([partyId, dueDelta]) => ({ partyId, dueDelta })
    ),
  };
}

export function adjustSupplierPayableDue(params: {
  transactions: Transaction[];
  supplierName: string;
  supplierPhone?: string;
  newTotalDue: number;
  shopId?: string;
  ownerId?: string;
  staffName?: string;
  staffRole?: 'owner' | 'staff';
  counterName?: string;
  dateStr?: string;
  nowMs?: number;
  newAdjustmentTxId?: string;
  newAdjustmentInvoiceNo?: string;
}): {
  nextTransactions: Transaction[];
  modifiedTransactions: Transaction[];
  createdAdjustmentTx?: Transaction;
  oldTotalDue: number;
  newTotalDue: number;
} {
  const targetNorm = normalizeSupplierPartyName(params.supplierName);
  const targetDue = Math.max(0, Number((Number.isFinite(params.newTotalDue) ? params.newTotalDue : 0).toFixed(2)));
  const nowMs = params.nowMs ?? Date.now();
  const shopId = params.shopId || '';

  const supplierPurchaseIndices: number[] = [];
  let oldTotalDue = 0;

  for (let i = 0; i < params.transactions.length; i++) {
    const tx = params.transactions[i];
    if (tx.txType === 'purchase' && normalizeSupplierPartyName(tx.partyName) === targetNorm) {
      supplierPurchaseIndices.push(i);
      if ((tx.dueAmount || 0) > 0.009) {
        oldTotalDue = Number((oldTotalDue + (tx.dueAmount || 0)).toFixed(2));
      }
    }
  }

  if (Math.abs(targetDue - oldTotalDue) < 0.005) {
    return {
      nextTransactions: params.transactions,
      modifiedTransactions: [],
      oldTotalDue,
      newTotalDue: oldTotalDue,
    };
  }

  const nextTransactions = params.transactions.map((t) => ({ ...t }));
  const modifiedTransactions: Transaction[] = [];

  if (targetDue < oldTotalDue) {
    let remainingReduction = Number((oldTotalDue - targetDue).toFixed(2));
    const unpaidIndices = supplierPurchaseIndices
      .filter((idx) => (nextTransactions[idx].dueAmount || 0) > 0.009)
      .sort((aIdx, bIdx) =>
        compareTransactionsByDate(nextTransactions[aIdx], nextTransactions[bIdx], 'desc')
      );

    for (const idx of unpaidIndices) {
      if (remainingReduction <= 0.005) break;
      const t = nextTransactions[idx];
      const currentDue = Math.max(0, Number((t.dueAmount || 0).toFixed(2)));
      const reduceBy = Math.min(currentDue, remainingReduction);
      const nextDue = Math.max(0, Number((currentDue - reduceBy).toFixed(2)));
      const paidAmt = Math.max(0, Number((t.paidAmount || 0).toFixed(2)));
      const nextGrand = Math.max(
        paidAmt,
        Number(((t.grandTotal || 0) - reduceBy).toFixed(2))
      );
      const nextSub = Math.max(
        paidAmt,
        Number(((t.subTotal ?? t.grandTotal ?? 0) - reduceBy).toFixed(2))
      );

      const updated: Transaction = {
        ...t,
        subTotal: nextSub,
        grandTotal: nextGrand,
        dueAmount: nextDue,
        paymentMethod:
          nextDue <= 0.009 && t.paymentMethod === 'due'
            ? paidAmt > 0
              ? 'cash'
              : t.paymentMethod
            : t.paymentMethod,
        updatedAtMs: nowMs,
      };
      nextTransactions[idx] = updated;
      modifiedTransactions.push(updated);
      remainingReduction = Number((remainingReduction - reduceBy).toFixed(2));
    }

    return {
      nextTransactions,
      modifiedTransactions,
      oldTotalDue,
      newTotalDue: targetDue,
    };
  }

  // targetDue > oldTotalDue: increase due on the most recent active purchase challan, or create an opening balance challan
  const increaseBy = Number((targetDue - oldTotalDue).toFixed(2));
  const sortedPurchaseIndices = [...supplierPurchaseIndices].sort((aIdx, bIdx) =>
    compareTransactionsByDate(nextTransactions[aIdx], nextTransactions[bIdx], 'desc')
  );

  const targetIdx =
    sortedPurchaseIndices.find((idx) => (nextTransactions[idx].dueAmount || 0) > 0.009) ??
    sortedPurchaseIndices.find((idx) => !nextTransactions[idx].reconciledIntoInvoiceNo) ??
    sortedPurchaseIndices[0];

  if (targetIdx !== undefined) {
    const t = nextTransactions[targetIdx];
    const nextDue = Number(((t.dueAmount || 0) + increaseBy).toFixed(2));
    const nextGrand = Number(((t.grandTotal || 0) + increaseBy).toFixed(2));
    const nextSub = Number(((t.subTotal ?? t.grandTotal ?? 0) + increaseBy).toFixed(2));
    const paidAmt = Math.max(0, Number((t.paidAmount || 0).toFixed(2)));

    const updated: Transaction = {
      ...t,
      subTotal: nextSub,
      grandTotal: nextGrand,
      dueAmount: nextDue,
      paymentMethod:
        nextDue > 0.009 && paidAmt === 0
          ? 'due'
          : t.paymentMethod,
      updatedAtMs: nowMs,
    };
    nextTransactions[targetIdx] = updated;
    modifiedTransactions.push(updated);

    return {
      nextTransactions,
      modifiedTransactions,
      oldTotalDue,
      newTotalDue: targetDue,
    };
  }

  const adjId = params.newAdjustmentTxId || `tx_sup_adj_${nowMs}`;
  const dateKey = (params.dateStr || new Date().toISOString().slice(0, 10)).replace(/-/g, '').slice(2);
  const adjInvNo = params.newAdjustmentInvoiceNo || `ADJ-${dateKey}-${String(nowMs).slice(-3)}`;
  const cleanName = stripSupplierDepotSuffix(params.supplierName) || params.supplierName;
  const createdAdjustmentTx: Transaction = {
    id: adjId,
    ...(shopId ? { shopId } : {}),
    ownerId: params.ownerId || 'shared_iqbal_pharmacy',
    txType: 'purchase',
    invoiceNo: adjInvNo,
    dateStr: params.dateStr || new Date().toISOString().slice(0, 10),
    partyId: 'supplier-company',
    partyName: `${cleanName} (ডিপো চালান)`,
    partyPhone: params.supplierPhone || 'কোম্পানি ডিপো',
    itemsSummary: `1.due.পূর্বের/সমন্বিত প্রদেয় বিল (৳${formatCleanMoney(increaseBy)}) × 1=${formatCleanMoney(increaseBy)} [নন-স্টক/শুধু-বিল]`,
    totalCount: 1,
    subTotal: increaseBy,
    discount: 0,
    grandTotal: increaseBy,
    paidAmount: 0,
    dueAmount: increaseBy,
    paymentMethod: 'due',
    staffName: params.staffName || 'Owner',
    staffRole: params.staffRole || 'owner',
    counterName: params.counterName || 'কাউন্টার ১',
    updatedAtMs: nowMs,
  };

  return {
    nextTransactions: [createdAdjustmentTx, ...nextTransactions],
    modifiedTransactions: [createdAdjustmentTx],
    createdAdjustmentTx,
    oldTotalDue,
    newTotalDue: targetDue,
  };
}

