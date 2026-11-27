import { AuditLogEntry, Customer, InventoryItem, Transaction } from '../types';
import { classifyControlledDrug } from './drugSafety';
import { SupplierDueSummary } from './dueReconciliation';

function escapeCsvCell(val: unknown): string {
  const str = String(val ?? '').replace(/\r?\n/g, ' ');
  if (/[",]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function downloadUtf8BomCsv(filename: string, headers: string[], rows: unknown[][]): void {
  const csvLines = [
    headers.map(escapeCsvCell).join(','),
    ...rows.map((r) => r.map(escapeCsvCell).join(',')),
  ].join('\r\n');

  // Prepend UTF-8 BOM (\uFEFF) so Microsoft Excel opens Bengali text cleanly
  const blob = new Blob(['\uFEFF' + csvLines], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename.endsWith('.csv') ? filename : `${filename}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function exportTransactionsCsv(transactions: Transaction[], label = 'transactions'): void {
  const dateStr = new Date().toISOString().slice(0, 10);
  const headers = [
    'তারিখ (Date)',
    'ধরণ (Type)',
    'ইনভয়েস নং (Invoice No)',
    'কাস্টমার/সাপ্লায়ার (Party)',
    'মোবাইল (Phone)',
    'মোট (Grand Total)',
    'পরিশোধিত (Paid)',
    'বাকি (Due)',
    'মাধ্যম (Method)',
    'অপারেটর (Staff)',
    'বিবরণ (Items Summary)',
  ];
  const rows = transactions.map((tx) => [
    tx.dateStr,
    tx.txType,
    tx.invoiceNo,
    tx.partyName,
    tx.partyPhone,
    tx.grandTotal,
    tx.paidAmount,
    tx.dueAmount,
    tx.paymentMethod,
    tx.staffName,
    tx.itemsSummary,
  ]);
  downloadUtf8BomCsv(`iqbal-pharmacy-${label}-${dateStr}.csv`, headers, rows);
}

export function exportInventoryCsv(inventory: InventoryItem[]): void {
  const dateStr = new Date().toISOString().slice(0, 10);
  const headers = [
    'ব্র্যান্ড নাম',
    'জেনেরিক',
    'কোম্পানি',
    'শক্তি (Strength)',
    'ধরণ (Form)',
    'স্টক (Qty)',
    'ক্রয় মূল্য (TP)',
    'বিক্রয় মূল্য (MRP)',
    'ব্যাচ নং',
    'মেয়াদ (Expiry)',
    'বারকোড',
    'শেলফ',
  ];
  const rows = inventory.map((i) => [
    i.brandName,
    i.genericName,
    i.companyName,
    i.strength,
    i.dosageForm,
    i.stockQty,
    i.purchasePrice,
    i.unitPrice,
    i.batchNo,
    i.expiryDate,
    i.barcode || '',
    i.shelfLocation,
  ]);
  downloadUtf8BomCsv(`iqbal-pharmacy-stock-${dateStr}.csv`, headers, rows);
}

export function exportCustomerDueCsv(customers: Customer[]): void {
  const dateStr = new Date().toISOString().slice(0, 10);
  const headers = ['ক্রেতার নাম', 'মোবাইল', 'ঠিকানা', 'মোট ক্রয়', 'মোট জমা', 'বর্তমান বাকি', 'বাকির সীমা', 'লয়্যালটি পয়েন্ট'];
  const rows = customers.map((c) => [
    c.name,
    c.phone,
    c.address,
    c.totalPurchased,
    c.totalPaid,
    c.totalDue,
    c.creditLimit || '',
    c.loyaltyPoints || 0,
  ]);
  downloadUtf8BomCsv(`iqbal-pharmacy-customer-due-${dateStr}.csv`, headers, rows);
}

export function exportSupplierDueCsv(suppliers: SupplierDueSummary[]): void {
  const dateStr = new Date().toISOString().slice(0, 10);
  const headers = ['সাপ্লায়ার / কোম্পানি', 'মোবাইল', 'বকেয়া চালান সংখ্যা', 'মোট প্রদেয় বাকি (৳)'];
  const rows = suppliers.map((s) => [s.displayName, s.phone || '', s.invoiceCount, s.totalDue]);
  downloadUtf8BomCsv(`iqbal-pharmacy-supplier-payable-${dateStr}.csv`, headers, rows);
}

export function exportControlledRegisterCsv(transactions: Transaction[]): void {
  const dateStr = new Date().toISOString().slice(0, 10);
  const headers = ['তারিখ', 'ইনভয়েস নং', 'রোগীর নাম', 'বয়স/লিঙ্গ', 'মোবাইল', 'ক্যাটাগরি', 'বিক্রিত ওষুধসমূহ', 'মোট (৳)'];
  const rows: unknown[][] = [];
  for (const tx of transactions) {
    if (tx.txType !== 'sale') continue;
    const cat = classifyControlledDrug(tx.itemsSummary, '', tx.itemsSummary);
    if (!cat) continue;
    rows.push([
      tx.dateStr,
      tx.invoiceNo,
      tx.partyName,
      `${tx.patientAge || '-'} / ${tx.patientSex || '-'}`,
      tx.partyPhone,
      cat,
      tx.itemsSummary,
      tx.grandTotal,
    ]);
  }
  downloadUtf8BomCsv(`iqbal-pharmacy-dgda-controlled-register-${dateStr}.csv`, headers, rows);
}

export function exportAuditLogsCsv(logs: AuditLogEntry[]): void {
  const dateStr = new Date().toISOString().slice(0, 10);
  const headers = ['সময়', 'তারিখ', 'অপারেটর', 'ভূমিকা', 'অ্যাকশন', 'টার্গেট', 'বিবরণ', 'টাকা'];
  const rows = logs.map((l) => [
    new Date(l.timestampMs).toLocaleString('bn-BD'),
    l.dateStr,
    l.actorName,
    l.actorRole,
    l.actionType,
    l.targetLabel || l.targetId || '',
    l.summary,
    l.amount ?? '',
  ]);
  downloadUtf8BomCsv(`iqbal-pharmacy-audit-log-${dateStr}.csv`, headers, rows);
}

export function exportVatReturnCsv(transactions: Transaction[], monthPrefix?: string): void {
  const dateStr = new Date().toISOString().slice(0, 10);
  const filtered = monthPrefix
    ? transactions.filter((t) => (t.dateStr || '').startsWith(monthPrefix))
    : transactions;
  const headers = [
    'তারিখ',
    'ধরণ (Sale/Purchase)',
    'ইনভয়েস নং',
    'ক্রেতা/সাপ্লায়ার',
    'মূল বিল (Subtotal)',
    'ডিসকাউন্ট',
    'ভ্যাট %',
    'ভ্যাট পরিমাণ (৳)',
    'সর্বমোট (Grand Total)',
  ];
  const rows = filtered
    .filter((t) => t.txType === 'sale' || t.txType === 'purchase')
    .map((t) => [
      t.dateStr,
      t.txType === 'sale' ? 'Output VAT (বিক্রয়)' : 'Input VAT (ক্রয়)',
      t.invoiceNo,
      t.partyName,
      t.subTotal,
      t.discount,
      t.vatPercent ?? 0,
      t.vat ?? 0,
      t.grandTotal,
    ]);
  downloadUtf8BomCsv(`iqbal-pharmacy-vat-return-${monthPrefix || dateStr}.csv`, headers, rows);
}
