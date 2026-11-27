import { parseTransactionItemsDetailed } from '../data/bdMedicines';
import {
  InventoryItem,
  MedicineCatalogItem,
  normalizeTxDateKey,
  parseTxDateMs,
  SupplierPharmacy,
  Transaction,
} from '../types';
import { formatCompactProductName, formatWhatsAppPhoneDigits, getWhatsAppChatHref } from './whatsappShare';

/**
 * Standard pharmacy bill rounding rule:
 * < x.5 rounds down (8795.49 -> 8795), >= x.5 rounds up (8795.5 -> 8796).
 */
export function roundFinalBillAmount(amount: number): number {
  if (!Number.isFinite(amount)) return 0;
  if (amount <= 0) return 0;
  return Math.round(Number(amount.toFixed(6)));
}

export function formatCleanMedicineOrderLine(
  brandName: string,
  dosageForm: string,
  strength: string,
  packSize: string,
  qtyLabel: string,
  catalog: MedicineCatalogItem[] = []
): string {
  const cleanName = formatCompactProductName(brandName, strength, dosageForm, packSize, catalog);
  return `${cleanName} — ${qtyLabel}`;
}

export function parseExpiryDateMs(expiryDate?: string): number {
  if (!expiryDate) return Number.MAX_SAFE_INTEGER;
  const cleaned = String(expiryDate).trim();
  if (!cleaned || cleaned === 'N/A' || cleaned === 'নতুন') return Number.MAX_SAFE_INTEGER;

  // YYYY-MM-DD
  const ymd = cleaned.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/);
  if (ymd) {
    return Date.UTC(Number(ymd[1]), Number(ymd[2]) - 1, Number(ymd[3]));
  }
  // MM/YYYY or MM-YYYY -> end of that month
  const mmyyyy = cleaned.match(/^(\d{1,2})[-/](\d{4})$/);
  if (mmyyyy) {
    const m = Number(mmyyyy[1]);
    const y = Number(mmyyyy[2]);
    return Date.UTC(y, m, 0);
  }
  // YYYY-MM
  const yyyymm = cleaned.match(/^(\d{4})[-/](\d{1,2})$/);
  if (yyyymm) {
    const y = Number(yyyymm[1]);
    const m = Number(yyyymm[2]);
    return Date.UTC(y, m, 0);
  }
  const parsed = Date.parse(cleaned);
  return Number.isNaN(parsed) ? Number.MAX_SAFE_INTEGER : parsed;
}

export function getDaysUntilExpiry(expiryDate?: string, nowMs = Date.now()): number | null {
  const expMs = parseExpiryDateMs(expiryDate);
  if (expMs === Number.MAX_SAFE_INTEGER) return null;
  return Math.ceil((expMs - nowMs) / (1000 * 60 * 60 * 24));
}

export interface FefoBatchReport {
  medicineKey: string;
  earliestBatch: InventoryItem | null;
  hasEarlierBatch: boolean;
  daysUntilEarliestExpiry: number | null;
  sortedBatches: InventoryItem[];
}

/**
 * Finds FEFO (First-Expired, First-Out) batch ordering for a given medicineId or brand+strength.
 */
export function getFefoBatchInfo(
  inventory: InventoryItem[],
  medicineId: string,
  selectedInventoryId?: string,
  nowMs = Date.now()
): FefoBatchReport {
  const matching = inventory
    .filter((i) => i.stockQty > 0 && (i.medicineId === medicineId || i.id === medicineId))
    .sort((a, b) => parseExpiryDateMs(a.expiryDate) - parseExpiryDateMs(b.expiryDate));

  const earliest = matching[0] || null;
  const days = earliest ? getDaysUntilExpiry(earliest.expiryDate, nowMs) : null;
  const hasEarlier =
    Boolean(selectedInventoryId && earliest && earliest.id !== selectedInventoryId) &&
    parseExpiryDateMs(earliest?.expiryDate) <
      parseExpiryDateMs(matching.find((m) => m.id === selectedInventoryId)?.expiryDate);

  return {
    medicineKey: medicineId,
    earliestBatch: earliest,
    hasEarlierBatch: hasEarlier,
    daysUntilEarliestExpiry: days,
    sortedBatches: matching,
  };
}

export interface ExpiryBucketSummary {
  expired: Array<{ item: InventoryItem; daysLeft: number }>;
  within30: Array<{ item: InventoryItem; daysLeft: number }>;
  within60: Array<{ item: InventoryItem; daysLeft: number }>;
  within90: Array<{ item: InventoryItem; daysLeft: number }>;
}

export function classifyInventoryExpiryBuckets(
  inventory: InventoryItem[],
  nowMs = Date.now()
): ExpiryBucketSummary {
  const expired: Array<{ item: InventoryItem; daysLeft: number }> = [];
  const within30: Array<{ item: InventoryItem; daysLeft: number }> = [];
  const within60: Array<{ item: InventoryItem; daysLeft: number }> = [];
  const within90: Array<{ item: InventoryItem; daysLeft: number }> = [];

  for (const item of inventory) {
    if (item.stockQty <= 0) continue;
    const daysLeft = getDaysUntilExpiry(item.expiryDate, nowMs);
    if (daysLeft === null) continue;
    if (daysLeft <= 0) {
      expired.push({ item, daysLeft });
    } else if (daysLeft <= 30) {
      within30.push({ item, daysLeft });
    } else if (daysLeft <= 60) {
      within60.push({ item, daysLeft });
    } else if (daysLeft <= 90) {
      within90.push({ item, daysLeft });
    }
  }

  const byDays = (a: { daysLeft: number }, b: { daysLeft: number }) => a.daysLeft - b.daysLeft;
  expired.sort(byDays);
  within30.sort(byDays);
  within60.sort(byDays);
  within90.sort(byDays);

  return { expired, within30, within60, within90 };
}

export interface DepotReturnGroup {
  companyName: string;
  items: Array<{ item: InventoryItem; daysLeft: number; estimatedReturnValue: number }>;
  totalUnits: number;
  totalEstimatedValue: number;
}

export function groupReturnableExpiredByCompany(
  inventory: InventoryItem[],
  daysThreshold = 90,
  nowMs = Date.now()
): DepotReturnGroup[] {
  const byCompany = new Map<string, DepotReturnGroup>();

  for (const item of inventory) {
    if (item.stockQty <= 0) continue;
    const daysLeft = getDaysUntilExpiry(item.expiryDate, nowMs);
    if (daysLeft === null || daysLeft > daysThreshold) continue;

    const companyName = (item.companyName || 'অন্যান্য কোম্পানি').trim();
    const estVal = Number(((item.purchasePrice || item.unitPrice * 0.88) * item.stockQty).toFixed(2));
    const group = byCompany.get(companyName) || {
      companyName,
      items: [],
      totalUnits: 0,
      totalEstimatedValue: 0,
    };
    group.items.push({ item, daysLeft, estimatedReturnValue: estVal });
    group.totalUnits += item.stockQty;
    group.totalEstimatedValue = Number((group.totalEstimatedValue + estVal).toFixed(2));
    byCompany.set(companyName, group);
  }

  const result = Array.from(byCompany.values());
  for (const g of result) {
    g.items.sort((a, b) => a.daysLeft - b.daysLeft);
  }
  return result.sort((a, b) => b.totalEstimatedValue - a.totalEstimatedValue);
}

export interface ReorderSuggestion {
  inventoryItem: InventoryItem;
  soldLast30Days: number;
  dailyVelocity: number;
  daysOfStockLeft: number | null;
  suggestedOrderQty: number;
  estimatedCost: number;
  priority: 'critical' | 'high' | 'medium';
}

export function computeReorderSuggestions(
  inventory: InventoryItem[],
  transactions: Transaction[],
  catalog: MedicineCatalogItem[] = [],
  nowMs = Date.now()
): ReorderSuggestion[] {
  const cutoff30Ms = nowMs - 30 * 24 * 60 * 60 * 1000;
  const salesCountByBrand = new Map<string, number>();

  for (const tx of transactions) {
    if (tx.txType !== 'sale') continue;
    const txMs = parseTxDateMs(tx.dateStr) || tx.updatedAtMs || tx.timestamp || 0;
    if (txMs > 0 && txMs < cutoff30Ms) continue;
    const items = parseTransactionItemsDetailed(tx.itemsSummary || '', catalog);
    for (const it of items) {
      const key = (it.cleanName || it.brandAndStrength || '').trim().toLowerCase();
      if (!key) continue;
      salesCountByBrand.set(key, (salesCountByBrand.get(key) || 0) + Math.max(1, it.qty || 1));
    }
  }

  const suggestions: ReorderSuggestion[] = [];
  for (const item of inventory) {
    const key = (item.brandName || '').trim().toLowerCase();
    const soldLast30Days = salesCountByBrand.get(key) || 0;
    const dailyVelocity = Number((soldLast30Days / 30).toFixed(2));
    const daysOfStockLeft =
      dailyVelocity > 0 ? Number((item.stockQty / dailyVelocity).toFixed(1)) : null;

    const minLevel = Math.max(5, item.minStockLevel || 15);
    const needsReorder =
      item.stockQty <= minLevel || (daysOfStockLeft !== null && daysOfStockLeft <= 14);

    if (!needsReorder) continue;

    const targetStock = Math.max(minLevel * 2, Math.ceil(dailyVelocity * 30));
    const suggestedOrderQty = Math.max(10, targetStock - item.stockQty);
    const priority: ReorderSuggestion['priority'] =
      item.stockQty <= 0 || (daysOfStockLeft !== null && daysOfStockLeft <= 3)
        ? 'critical'
        : item.stockQty <= Math.ceil(minLevel / 2) || (daysOfStockLeft !== null && daysOfStockLeft <= 7)
        ? 'high'
        : 'medium';

    suggestions.push({
      inventoryItem: item,
      soldLast30Days,
      dailyVelocity,
      daysOfStockLeft,
      suggestedOrderQty,
      estimatedCost: Number(((item.purchasePrice || item.unitPrice * 0.88) * suggestedOrderQty).toFixed(2)),
      priority,
    });
  }

  const priRank = { critical: 0, high: 1, medium: 2 };
  return suggestions.sort(
    (a, b) =>
      priRank[a.priority] - priRank[b.priority] ||
      b.soldLast30Days - a.soldLast30Days ||
      a.inventoryItem.stockQty - b.inventoryItem.stockQty
  );
}

export function buildReorderWhatsAppUrl(
  shopName: string,
  supplier: Pick<SupplierPharmacy, 'name' | 'whatsappNumber' | 'phone'> | null,
  suggestions: ReorderSuggestion[],
  catalog: MedicineCatalogItem[] = []
): string {
  const lines = [
    `*${shopName || 'ইকবাল ফার্মেসী'} — স্টক অর্ডার তালিকা*`,
    `তারিখ: ${new Date().toLocaleDateString('bn-BD')}`,
    '',
    ...suggestions.slice(0, 30).map((s, idx) => {
      const cleanName = formatCompactProductName(
        s.inventoryItem.brandName,
        s.inventoryItem.strength,
        s.inventoryItem.dosageForm,
        s.inventoryItem.packSize,
        catalog
      );
      return `${idx + 1}. ${cleanName} — ${s.suggestedOrderQty} Pcs`;
    }),
  ];
  const phone = supplier?.whatsappNumber || supplier?.phone || '';
  const digits = formatWhatsAppPhoneDigits(phone);
  return digits
    ? getWhatsAppChatHref(digits, lines.join('\n'))
    : `https://wa.me/?text=${encodeURIComponent(lines.join('\n'))}`;
}

export interface AnalyticsOverview {
  totalSales: number;
  totalPurchases: number;
  totalReturns: number;
  totalCostOfGoodsSold: number;
  grossProfit: number;
  profitMarginPct: number;
  dailySeries: Array<{
    date: string;
    label: string;
    sales: number;
    purchases: number;
    profit: number;
  }>;
  categoryBreakdown: Array<{ name: string; sales: number; qty: number }>;
  companyBreakdown: Array<{ name: string; stockValue: number; units: number }>;
  fastMoving: Array<{ item: InventoryItem; soldQty: number; revenue: number }>;
  slowMoving: Array<{ item: InventoryItem; soldQty: number; revenue: number }>;
  deadStock: Array<{ item: InventoryItem; stockValue: number }>;
}

export function computeAnalyticsOverview(
  transactions: Transaction[],
  inventory: InventoryItem[],
  catalog: MedicineCatalogItem[] = []
): AnalyticsOverview {
  let totalSales = 0;
  let totalPurchases = 0;
  let totalReturns = 0;
  let totalCostOfGoodsSold = 0;

  const dailyMap = new Map<string, { sales: number; purchases: number; profit: number }>();
  const soldByName = new Map<string, { qty: number; revenue: number }>();
  const categoryMap = new Map<string, { sales: number; qty: number }>();

  for (const tx of transactions) {
    const key = normalizeTxDateKey(tx.dateStr) || new Date().toISOString().slice(0, 10);
    const day = dailyMap.get(key) || { sales: 0, purchases: 0, profit: 0 };

    if (tx.txType === 'sale') {
      totalSales += tx.grandTotal || 0;
      const cost = tx.totalPurchaseCost ?? Number(((tx.grandTotal || 0) * 0.85).toFixed(2));
      totalCostOfGoodsSold += cost;
      const profit = (tx.grandTotal || 0) - cost;

      day.sales = Number((day.sales + (tx.grandTotal || 0)).toFixed(2));
      day.profit = Number((day.profit + profit).toFixed(2));
      dailyMap.set(key, day);

      const parsed = parseTransactionItemsDetailed(tx.itemsSummary || '', catalog);
      for (const p of parsed) {
        const cleanBrand = (p.cleanName || p.brandAndStrength || '').trim().toLowerCase();
        if (cleanBrand) {
          const prev = soldByName.get(cleanBrand) || { qty: 0, revenue: 0 };
          soldByName.set(cleanBrand, {
            qty: prev.qty + Math.max(1, p.qty || 1),
            revenue: Number((prev.revenue + (p.lineTotal || 0)).toFixed(2)),
          });
        }
        const form = p.matchedMedicine?.dosageForm || p.formPrefix || 'Other';
        const cat = categoryMap.get(form) || { sales: 0, qty: 0 };
        categoryMap.set(form, {
          sales: Number((cat.sales + (p.lineTotal || 0)).toFixed(2)),
          qty: cat.qty + Math.max(1, p.qty || 1),
        });
      }
    } else if (tx.txType === 'purchase') {
      totalPurchases += tx.grandTotal || 0;
      day.purchases = Number((day.purchases + (tx.grandTotal || 0)).toFixed(2));
      dailyMap.set(key, day);
    } else if (tx.txType === 'sales_return') {
      totalReturns += Math.abs(tx.grandTotal || 0);
      day.sales = Number((day.sales - Math.abs(tx.grandTotal || 0)).toFixed(2));
      dailyMap.set(key, day);
    }
  }

  const netSales = Math.max(0, totalSales - totalReturns);
  const grossProfit = Number((netSales - totalCostOfGoodsSold).toFixed(2));
  const profitMarginPct = netSales > 0 ? Number(((grossProfit / netSales) * 100).toFixed(1)) : 0;

  const dailySeries = Array.from(dailyMap.entries())
    .sort((a, b) => a[0].localeCompare(b[0]))
    .slice(-14)
    .map(([date, v]) => ({
      date,
      label: date.slice(5),
      sales: Math.round(v.sales),
      purchases: Math.round(v.purchases),
      profit: Math.round(v.profit),
    }));

  const categoryBreakdown = Array.from(categoryMap.entries())
    .map(([name, v]) => ({ name, sales: Math.round(v.sales), qty: v.qty }))
    .sort((a, b) => b.sales - a.sales)
    .slice(0, 8);

  const companyMap = new Map<string, { stockValue: number; units: number }>();
  const fastMoving: Array<{ item: InventoryItem; soldQty: number; revenue: number }> = [];
  const slowMoving: Array<{ item: InventoryItem; soldQty: number; revenue: number }> = [];
  const deadStock: Array<{ item: InventoryItem; stockValue: number }> = [];

  for (const item of inventory) {
    const comp = (item.companyName || 'অন্যান্য').trim();
    const curComp = companyMap.get(comp) || { stockValue: 0, units: 0 };
    const val = (item.purchasePrice || item.unitPrice * 0.88) * Math.max(0, item.stockQty);
    companyMap.set(comp, {
      stockValue: Number((curComp.stockValue + val).toFixed(2)),
      units: curComp.units + Math.max(0, item.stockQty),
    });

    const stats = soldByName.get((item.brandName || '').trim().toLowerCase());
    if (!stats || stats.qty === 0) {
      if (item.stockQty > 0) {
        deadStock.push({ item, stockValue: Number(val.toFixed(2)) });
      }
    } else if (stats.qty >= 10) {
      fastMoving.push({ item, soldQty: stats.qty, revenue: stats.revenue });
    } else {
      slowMoving.push({ item, soldQty: stats.qty, revenue: stats.revenue });
    }
  }

  return {
    totalSales: Number(totalSales.toFixed(2)),
    totalPurchases: Number(totalPurchases.toFixed(2)),
    totalReturns: Number(totalReturns.toFixed(2)),
    totalCostOfGoodsSold: Number(totalCostOfGoodsSold.toFixed(2)),
    grossProfit,
    profitMarginPct,
    dailySeries,
    categoryBreakdown,
    companyBreakdown: Array.from(companyMap.entries())
      .map(([name, v]) => ({ name, stockValue: Math.round(v.stockValue), units: v.units }))
      .sort((a, b) => b.stockValue - a.stockValue)
      .slice(0, 10),
    fastMoving: fastMoving.sort((a, b) => b.soldQty - a.soldQty).slice(0, 15),
    slowMoving: slowMoving.sort((a, b) => a.soldQty - b.soldQty).slice(0, 15),
    deadStock: deadStock.sort((a, b) => b.stockValue - a.stockValue).slice(0, 20),
  };
}

export function computeExpectedCashForDate(
  transactions: Transaction[],
  dateStr: string,
  openingCash = 0
) {
  const targetKey = normalizeTxDateKey(dateStr);
  let cashSalesTotal = 0;
  let cashDueCollected = 0;
  let cashPurchasesPaid = 0;
  let cashRefundsPaid = 0;

  for (const tx of transactions) {
    if (normalizeTxDateKey(tx.dateStr) !== targetKey) continue;
    const isCash = (tx.paymentMethod || 'cash') === 'cash';
    if (!isCash && tx.txType !== 'sales_return') continue;

    if (tx.txType === 'sale') {
      cashSalesTotal += tx.paidAmount || 0;
    } else if (tx.txType === 'due_collection' || (tx.txType === 'due_payment' && tx.category === 'sale_due_collection')) {
      cashDueCollected += tx.paidAmount || 0;
    } else if (tx.txType === 'purchase' || tx.txType === 'due_payment') {
      cashPurchasesPaid += tx.paidAmount || 0;
    } else if (tx.txType === 'sales_return') {
      cashRefundsPaid += Math.abs(tx.paidAmount || 0);
    }
  }

  const expectedCash = Number(
    (openingCash + cashSalesTotal + cashDueCollected - cashPurchasesPaid - cashRefundsPaid).toFixed(2)
  );
  return {
    openingCash: Number(openingCash.toFixed(2)),
    cashSalesTotal: Number(cashSalesTotal.toFixed(2)),
    cashDueCollected: Number(cashDueCollected.toFixed(2)),
    cashPurchasesPaid: Number(cashPurchasesPaid.toFixed(2)),
    cashRefundsPaid: Number(cashRefundsPaid.toFixed(2)),
    expectedCash,
  };
}

export function calculateLoyaltyEarned(paidAmount: number): number {
  if (!Number.isFinite(paidAmount) || paidAmount <= 0) return 0;
  // 1 point per ৳100 paid
  return Math.floor(paidAmount / 100);
}

export function checkCustomerCreditLimit(params: {
  currentDue: number;
  newDue: number;
  creditLimit?: number;
}): { allowed: boolean; exceededBy: number; messageBn?: string } {
  const { currentDue, newDue, creditLimit } = params;
  if (!creditLimit || creditLimit <= 0 || newDue <= 0) {
    return { allowed: true, exceededBy: 0 };
  }
  const projectedDue = Number((currentDue + newDue).toFixed(2));
  if (projectedDue > creditLimit) {
    const exceededBy = Number((projectedDue - creditLimit).toFixed(2));
    return {
      allowed: false,
      exceededBy,
      messageBn: `সতর্কতা: ক্রেতার বাকির সীমা ৳${creditLimit} অতিক্রম করছে (প্রস্তাবিত বাকি ৳${projectedDue}, অতিরিক্ত ৳${exceededBy})।`,
    };
  }
  return { allowed: true, exceededBy: 0 };
}
