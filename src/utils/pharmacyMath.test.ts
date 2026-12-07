import assert from 'node:assert/strict';
import test from 'node:test';
import { InventoryItem, Transaction } from '../types';
import { checkCartDrugSafety, classifyControlledDrug } from './drugSafety';
import {
  getAllSupplierCompanySummaries,
  getAllSupplierDueSummaries,
  reconcilePreviousInvoicesForOrder,
  restoreReconciledInvoicesOnDelete,
} from './dueReconciliation';
import {
  calculateLoyaltyEarned,
  checkCustomerCreditLimit,
  classifyInventoryExpiryBuckets,
  getFefoBatchInfo,
  roundFinalBillAmount,
} from './pharmacyIntelligence';
import { formatCompactProductName } from './whatsappShare';

test('Bill rounding: < .5 rounds down, >= .5 rounds up (user rule #2)', () => {
  assert.equal(roundFinalBillAmount(8795.49), 8795);
  assert.equal(roundFinalBillAmount(8795.5), 8796);
  assert.equal(roundFinalBillAmount(8795.75), 8796);
  assert.equal(roundFinalBillAmount(0), 0);
});

test('Clean compact medicine display formatting matches user examples (#3)', () => {
  assert.equal(
    formatCompactProductName('Omidon Syp 60ml (10/5ml)', '60 ml (10 mg/5 ml)', 'Syrup', '60 ml'),
    'Syp. Omidon 60ml'
  );
  assert.equal(formatCompactProductName('Napa Rapid-500', '500 mg', 'Tablet', '10s'), 'Tab. Napa Rapid');
  assert.equal(formatCompactProductName('Napa Extra-500+65', '500 mg+65 mg', 'Tablet', '10s'), 'Tab. Napa Extra');
  assert.equal(formatCompactProductName('Osartil Plus-50', '50 mg', 'Tablet', '10s'), 'Tab. Osartil Plus-50');
  assert.equal(formatCompactProductName('Voltalin-50', '50 mg', 'Suppository', '10s'), 'Supp. Voltalin-50');
  assert.equal(formatCompactProductName('Burnsil-25', '25 gm', 'Gel', '25 gm'), 'Gel. Burnsil');
  assert.equal(
    formatCompactProductName('Orsaline-N-10.25g(500ml)', '10.25 g (500 ml)', 'Sachet', '10.25 g'),
    'Sachet. Orsaline-N'
  );
});

test('FEFO batch suggestion selects earliest expiring in-stock batch & classifies 30/60/90 expiry buckets', () => {
  const nowMs = Date.UTC(2026, 10, 1); // 2026-11-01
  const inv: InventoryItem[] = [
    {
      id: 'inv-late',
      ownerId: 'o1',
      medicineId: 'med-seclo-20',
      brandName: 'Seclo 20',
      genericName: 'Omeprazole',
      companyName: 'Square',
      strength: '20 mg',
      dosageForm: 'Capsule',
      packSize: '100',
      purchasePrice: 4.5,
      unitPrice: 6,
      stripPrice: 60,
      stockQty: 80,
      minStockLevel: 10,
      batchNo: 'B-LATE',
      expiryDate: '2027-06-01',
      shelfLocation: 'A1',
    },
    {
      id: 'inv-soon',
      ownerId: 'o1',
      medicineId: 'med-seclo-20',
      brandName: 'Seclo 20',
      genericName: 'Omeprazole',
      companyName: 'Square',
      strength: '20 mg',
      dosageForm: 'Capsule',
      packSize: '100',
      purchasePrice: 4.5,
      unitPrice: 6,
      stripPrice: 60,
      stockQty: 20,
      minStockLevel: 10,
      batchNo: 'B-SOON',
      expiryDate: '2026-11-25',
      shelfLocation: 'A1',
    },
  ];

  const fefo = getFefoBatchInfo(inv, 'med-seclo-20', 'inv-late', nowMs);
  assert.equal(fefo.earliestBatch?.id, 'inv-soon');
  assert.equal(fefo.hasEarlierBatch, true);

  const buckets = classifyInventoryExpiryBuckets(inv, nowMs);
  assert.equal(buckets.within30.length, 1);
  assert.equal(buckets.within30[0].item.id, 'inv-soon');
});

test('Due reconciliation settles previous invoice due and restores on consolidated invoice delete', () => {
  const oldTx: Transaction = {
    id: 'tx-old-1',
    ownerId: 'o1',
    txType: 'sale',
    invoiceNo: 'INV-1001',
    dateStr: '2026-10-01',
    partyId: 'cust-1',
    partyName: 'Karim',
    partyPhone: '01711000000',
    itemsSummary: 'Tab. Napa — 10 Pcs',
    totalCount: 10,
    subTotal: 100,
    discount: 0,
    grandTotal: 100,
    paidAmount: 0,
    dueAmount: 100,
    paymentMethod: 'due',
    staffName: 'Owner',
    staffRole: 'owner',
    counterName: 'C1',
  };

  const rec = reconcilePreviousInvoicesForOrder({
    transactions: [oldTx],
    dueCartItems: [{ brandName: 'Due', dosageForm: 'due', unitPrice: 100, qty: 1 }],
    targetType: 'sale',
    newTxId: 'tx-new-2',
    newInvoiceNo: 'INV-1002',
    partyMatcher: (t) => t.partyId === 'cust-1',
  });

  assert.equal(rec.reconciledTotal, 100);
  assert.equal(rec.modifiedOldInvoices[0].dueAmount, 0);
  assert.equal(rec.modifiedOldInvoices[0].reconciledIntoInvoiceNo, 'INV-1002');

  const consolidatedTx: Transaction = {
    ...oldTx,
    id: 'tx-new-2',
    invoiceNo: 'INV-1002',
    reconciledFromInvoices: rec.reconciledRefs,
  };

  const restored = restoreReconciledInvoicesOnDelete({
    transactions: [...rec.nextTransactions, consolidatedTx],
    deletedTx: consolidatedTx,
  });
  const oldAfterDelete = restored.nextTransactions.find((t) => t.id === 'tx-old-1');
  assert.equal(oldAfterDelete?.dueAmount, 100);
  assert.equal(oldAfterDelete?.reconciledIntoInvoiceNo, undefined);
});

test('Drug safety engine catches QT interaction, pediatric warning, and controlled drug schedule', () => {
  const alerts = checkCartDrugSafety({
    items: [
      { brandName: 'Zimax 500', genericName: 'Azithromycin', dosageForm: 'Tablet' },
      { brandName: 'Omidon 10', genericName: 'Domperidone', dosageForm: 'Tablet' },
      { brandName: 'Ciprocin 500', genericName: 'Ciprofloxacin', dosageForm: 'Tablet' },
    ],
    patientAge: '6',
  });

  assert.ok(alerts.some((a) => a.category === 'interaction' && a.severity === 'danger'));
  assert.ok(alerts.some((a) => a.category === 'pediatric' && a.severity === 'danger'));
  assert.equal(classifyControlledDrug('Clonazepam', 'Anxiolytic'), 'Narcotic/Sedative');
  assert.equal(classifyControlledDrug('Azithromycin', 'Antibiotic'), 'Antibiotic');
});

test('Customer credit limit and loyalty point calculation', () => {
  const limitCheck = checkCustomerCreditLimit({ currentDue: 900, newDue: 250, creditLimit: 1000 });
  assert.equal(limitCheck.allowed, false);
  assert.equal(limitCheck.exceededBy, 150);

  assert.equal(calculateLoyaltyEarned(540), 5);
  assert.equal(calculateLoyaltyEarned(90), 0);
});

test('Supplier company summary includes all purchase challans (paid, reconciled, and unpaid)', () => {
  const txList: Transaction[] = [
    {
      id: 'tx-pur-1',
      ownerId: 'o1',
      txType: 'purchase',
      invoiceNo: 'PUR-261207-334',
      dateStr: '2026-12-07',
      partyId: 'supplier-company',
      partyName: 'Belal Pharmacy (ডিপো চালান)',
      partyPhone: '+880 1765-542111',
      itemsSummary: '1.cap...',
      totalCount: 1039,
      subTotal: 11479,
      discount: 0,
      grandTotal: 11479,
      paidAmount: 0,
      dueAmount: 11479,
      paymentMethod: 'due',
      staffName: 'Owner',
      staffRole: 'owner',
      counterName: 'C1',
    },
    {
      id: 'tx-pur-2',
      ownerId: 'o1',
      txType: 'purchase',
      invoiceNo: 'PUR-261207-262',
      dateStr: '2026-12-06',
      partyId: 'supplier-company',
      partyName: 'Belal Pharmacy (ডিপো চালান)',
      partyPhone: '+880 1765-542111',
      itemsSummary: '1.cap...',
      totalCount: 721,
      subTotal: 5000,
      discount: 0,
      grandTotal: 5000,
      paidAmount: 0,
      dueAmount: 0,
      reconciledIntoInvoiceNo: 'PUR-261207-334',
      paymentMethod: 'due',
      staffName: 'Owner',
      staffRole: 'owner',
      counterName: 'C1',
    },
    {
      id: 'tx-pur-3',
      ownerId: 'o1',
      txType: 'purchase',
      invoiceNo: 'PUR-261201-101',
      dateStr: '2026-12-01',
      partyId: 'supplier-company',
      partyName: 'Square Pharmaceuticals (ডিপো চালান)',
      partyPhone: '01700000000',
      itemsSummary: '1.tab...',
      totalCount: 100,
      subTotal: 2000,
      discount: 0,
      grandTotal: 2000,
      paidAmount: 2000,
      dueAmount: 0,
      paymentMethod: 'cash',
      staffName: 'Owner',
      staffRole: 'owner',
      counterName: 'C1',
    },
  ];

  const dueOnly = getAllSupplierDueSummaries(txList);
  assert.equal(dueOnly.length, 1);
  assert.equal(dueOnly[0].invoices.length, 1);

  const allCompanies = getAllSupplierCompanySummaries(txList);
  assert.equal(allCompanies.length, 2);
  assert.equal(allCompanies[0].displayName, 'Belal Pharmacy');
  assert.equal(allCompanies[0].totalInvoiceCount, 2);
  assert.equal(allCompanies[0].unpaidInvoiceCount, 1);
  assert.deepEqual(
    allCompanies[0].allPurchaseInvoices.map((i) => i.invoiceNo),
    ['PUR-261207-334', 'PUR-261207-262']
  );
  assert.equal(allCompanies[1].displayName, 'Square Pharmaceuticals');
  assert.equal(allCompanies[1].totalDue, 0);
  assert.equal(allCompanies[1].totalInvoiceCount, 1);
});
