import assert from 'node:assert/strict';
import test from 'node:test';
import { InventoryItem, MedicineCatalogItem, Transaction } from '../types';
import {
  areSameMedicineIdentity,
  BD_MEDICINES_CATALOG,
  deduplicateCatalogItems,
  deduplicateInventoryItems,
  getCanonicalMedicineIdentityKey,
  mergeMedicineListsDeduplicated,
} from '../data/bdMedicines';
import { checkCartDrugSafety, classifyControlledDrug } from './drugSafety';
import {
  adjustSupplierPayableDue,
  getAllSupplierCompanySummaries,
  getAllSupplierDueSummaries,
  propagateEditedInvoiceReconciliation,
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

test('Editing previous invoice propagates Due decrease, increase, payoff, and chained invoices to subsequent reconciled invoices', () => {
  const txA: Transaction = {
    id: 'tx-a',
    ownerId: 'o1',
    txType: 'purchase',
    invoiceNo: 'PUR-1',
    dateStr: '2026-12-01',
    partyId: 'supplier-company',
    partyName: 'Belal Pharmacy (ডিপো চালান)',
    partyPhone: '01700',
    itemsSummary: '1.cap.Seclo 20 mg (৳500) × 10=5000',
    totalCount: 10,
    subTotal: 5000,
    discount: 0,
    grandTotal: 5000,
    paidAmount: 0,
    dueAmount: 0,
    reconciledDueAmount: 5000,
    reconciledIntoTxId: 'tx-b',
    reconciledIntoInvoiceNo: 'PUR-2',
    paymentMethod: 'due',
    staffName: 'Owner',
    staffRole: 'owner',
    counterName: 'C1',
  };

  const txB: Transaction = {
    id: 'tx-b',
    ownerId: 'o1',
    txType: 'purchase',
    invoiceNo: 'PUR-2',
    dateStr: '2026-12-05',
    partyId: 'supplier-company',
    partyName: 'Belal Pharmacy (ডিপো চালান)',
    partyPhone: '01700',
    itemsSummary: '1.tab.Napa (৳100) × 20=2000\n2.due.Due (৳5000) × 1=5000 [নন-স্টক/শুধু-বিল]',
    totalCount: 20,
    subTotal: 7000,
    discount: 0,
    grandTotal: 7000,
    paidAmount: 0,
    dueAmount: 0,
    reconciledDueAmount: 5000,
    reconciledFromInvoices: [{ txId: 'tx-a', invoiceNo: 'PUR-1', amount: 5000 }],
    reconciledIntoTxId: 'tx-c',
    reconciledIntoInvoiceNo: 'PUR-3',
    paymentMethod: 'due',
    staffName: 'Owner',
    staffRole: 'owner',
    counterName: 'C1',
  };

  const txC: Transaction = {
    id: 'tx-c',
    ownerId: 'o1',
    txType: 'purchase',
    invoiceNo: 'PUR-3',
    dateStr: '2026-12-07',
    partyId: 'supplier-company',
    partyName: 'Belal Pharmacy (ডিপো চালান)',
    partyPhone: '01700',
    itemsSummary: '1.tab.Ace (৳100) × 10=1000\n2.due.Due (৳7000) × 1=7000 [নন-স্টক/শুধু-বিল]',
    totalCount: 10,
    subTotal: 8000,
    discount: 0,
    grandTotal: 8000,
    paidAmount: 500,
    dueAmount: 7500,
    reconciledDueAmount: 7000,
    reconciledFromInvoices: [{ txId: 'tx-b', invoiceNo: 'PUR-2', amount: 7000 }],
    paymentMethod: 'due',
    staffName: 'Owner',
    staffRole: 'owner',
    counterName: 'C1',
  };

  // 1. Decrease PUR-1 from 5000 -> 3500 (e.g. paid 1500 during edit)
  const editedADecreased: Transaction = {
    ...txA,
    paidAmount: 1500,
    dueAmount: 3500,
    reconciledDueAmount: undefined,
    reconciledIntoTxId: undefined,
    reconciledIntoInvoiceNo: undefined,
  };
  const decRes = propagateEditedInvoiceReconciliation({
    transactions: [txC, txB, editedADecreased],
    oldTx: txA,
    editedTx: editedADecreased,
  });

  assert.equal(decRes.updatedEditedTx.dueAmount, 0);
  assert.equal(decRes.updatedEditedTx.reconciledIntoInvoiceNo, 'PUR-2');
  assert.equal(decRes.updatedEditedTx.reconciledDueAmount, 3500);

  const bAfterDec = decRes.nextTransactions.find((t) => t.id === 'tx-b')!;
  assert.equal(bAfterDec.subTotal, 5500);
  assert.equal(bAfterDec.grandTotal, 5500);
  assert.equal(bAfterDec.reconciledDueAmount, 3500);
  assert.equal(bAfterDec.dueAmount, 0);
  assert.ok(bAfterDec.itemsSummary.includes('2.due.Due (৳3500) × 1=3500'));

  const cAfterDec = decRes.nextTransactions.find((t) => t.id === 'tx-c')!;
  assert.equal(cAfterDec.subTotal, 6500);
  assert.equal(cAfterDec.grandTotal, 6500);
  assert.equal(cAfterDec.dueAmount, 6000);
  assert.equal(cAfterDec.reconciledDueAmount, 5500);
  assert.ok(cAfterDec.itemsSummary.includes('2.due.Due (৳5500) × 1=5500'));

  // 2. Increase PUR-1 from 3500 -> 4500 (items edited up to 6000 with 1500 paid)
  const bPrev = { ...bAfterDec };
  const aPrev = { ...decRes.updatedEditedTx };
  const editedAIncreased: Transaction = {
    ...aPrev,
    subTotal: 6000,
    grandTotal: 6000,
    paidAmount: 1500,
    dueAmount: 4500,
    reconciledDueAmount: undefined,
    reconciledIntoTxId: undefined,
    reconciledIntoInvoiceNo: undefined,
  };
  const incRes = propagateEditedInvoiceReconciliation({
    transactions: [cAfterDec, bPrev, editedAIncreased],
    oldTx: aPrev,
    editedTx: editedAIncreased,
  });

  const bAfterInc = incRes.nextTransactions.find((t) => t.id === 'tx-b')!;
  const cAfterInc = incRes.nextTransactions.find((t) => t.id === 'tx-c')!;
  assert.equal(bAfterInc.grandTotal, 6500);
  assert.equal(cAfterInc.grandTotal, 7500);
  assert.equal(cAfterInc.dueAmount, 7000);
  assert.ok(bAfterInc.itemsSummary.includes('2.due.Due (৳4500) × 1=4500'));
  assert.ok(cAfterInc.itemsSummary.includes('2.due.Due (৳6500) × 1=6500'));

  // 3. Fully pay off PUR-1 (due = 0) -> PUR-2 drops empty due line & removes ref cleanly
  const aBeforePayoff = { ...incRes.updatedEditedTx };
  const editedAPayoff: Transaction = {
    ...aBeforePayoff,
    paidAmount: 6000,
    dueAmount: 0,
    reconciledDueAmount: undefined,
    reconciledIntoTxId: undefined,
    reconciledIntoInvoiceNo: undefined,
  };
  const payOffRes = propagateEditedInvoiceReconciliation({
    transactions: [cAfterInc, bAfterInc, editedAPayoff],
    oldTx: aBeforePayoff,
    editedTx: editedAPayoff,
  });

  assert.equal(payOffRes.updatedEditedTx.reconciledIntoTxId, undefined);
  const bAfterPayoff = payOffRes.nextTransactions.find((t) => t.id === 'tx-b')!;
  assert.equal(bAfterPayoff.grandTotal, 2000);
  assert.equal(bAfterPayoff.reconciledFromInvoices, undefined);
  assert.equal(bAfterPayoff.itemsSummary, '1.tab.Napa (৳100) × 20=2000');

  const cAfterPayoff = payOffRes.nextTransactions.find((t) => t.id === 'tx-c')!;
  assert.equal(cAfterPayoff.grandTotal, 3000);
  assert.equal(cAfterPayoff.dueAmount, 2500);
});

test('Canonical medicine deduplication keeps forms/strengths separate while collapsing duplicates of same name+form+mg/ml', () => {
  // 1. Different dosage forms and strengths of Napa stay distinct
  const napaSyp60 = { brandName: 'Napa', strength: '60 ml (120 mg/5 ml)', dosageForm: 'Syrup' };
  const napaTab500 = { brandName: 'Napa', strength: '500 mg', dosageForm: 'Tablet' };
  const napaSupp500 = { brandName: 'Napa', strength: '500 mg', dosageForm: 'Suppository' };
  const napaSyp100 = { brandName: 'Napa', strength: '100 ml (120 mg/5 ml)', dosageForm: 'Syrup' };

  const distinctKeys = new Set([
    getCanonicalMedicineIdentityKey(napaSyp60),
    getCanonicalMedicineIdentityKey(napaTab500),
    getCanonicalMedicineIdentityKey(napaSupp500),
    getCanonicalMedicineIdentityKey(napaSyp100),
  ]);
  assert.equal(distinctKeys.size, 4);

  // 2. Clinical percentage concentrations (Adult vs Paediatric drops) stay distinct
  assert.equal(
    areSameMedicineIdentity(
      { brandName: 'Antazol', strength: '15 ml (0.1%)', dosageForm: 'Nasal Drop' },
      { brandName: 'Antazol', strength: '15 ml (0.05%)', dosageForm: 'Nasal Drop' }
    ),
    false
  );

  // 3. Duplicate representations of Syp. Napa 60 ml and Tab. Napa 500 collapse to strictly 1 each
  const dupCatalogInputs: MedicineCatalogItem[] = [
    {
      id: 'c1',
      brandName: 'Napa',
      genericName: 'Paracetamol',
      companyName: 'Beximco',
      strength: '60 ml (120 mg/5 ml)',
      dosageForm: 'Syrup',
      packSize: '60 ml bottle',
      unitsPerStrip: 1,
      unitPrice: 35,
      stripPrice: 35,
      therapeuticClass: 'Analgesic',
      indication: 'Fever',
      darNo: '1',
    },
    {
      id: 'c2',
      brandName: 'Napa 60ml',
      genericName: 'Paracetamol',
      companyName: 'Beximco',
      strength: '120 mg/5 ml',
      dosageForm: 'Syrup',
      packSize: '60 ml bottle',
      unitsPerStrip: 1,
      unitPrice: 35,
      stripPrice: 35,
      therapeuticClass: 'Analgesic',
      indication: 'Fever',
      darNo: '2',
      medexLastSyncedMs: 1000,
    },
    {
      id: 'c3',
      brandName: 'Napa',
      genericName: 'Paracetamol',
      companyName: 'Beximco',
      strength: '60 ml',
      dosageForm: 'Syp.' as MedicineCatalogItem['dosageForm'],
      packSize: '60 ml',
      unitsPerStrip: 1,
      unitPrice: 35,
      stripPrice: 35,
      therapeuticClass: 'Analgesic',
      indication: 'Fever',
      darNo: '3',
    },
    {
      id: 'c4',
      brandName: 'Napa',
      genericName: 'Paracetamol',
      companyName: 'Beximco',
      strength: '500 mg',
      dosageForm: 'Tablet',
      packSize: '10s',
      unitsPerStrip: 10,
      unitPrice: 1.2,
      stripPrice: 12,
      therapeuticClass: 'Analgesic',
      indication: 'Fever',
      darNo: '4',
    },
    {
      id: 'c5',
      brandName: 'Napa 500',
      genericName: 'Paracetamol',
      companyName: 'Beximco',
      strength: '500mg',
      dosageForm: 'Tab' as MedicineCatalogItem['dosageForm'],
      packSize: '10s',
      unitsPerStrip: 10,
      unitPrice: 1.2,
      stripPrice: 12,
      therapeuticClass: 'Analgesic',
      indication: 'Fever',
      darNo: '5',
    },
    {
      id: 'c6',
      brandName: 'Napa',
      genericName: 'Paracetamol',
      companyName: 'Beximco',
      strength: '500 mg',
      dosageForm: 'Suppository',
      packSize: '10s',
      unitsPerStrip: 10,
      unitPrice: 15,
      stripPrice: 150,
      therapeuticClass: 'Analgesic',
      indication: 'Fever',
      darNo: '6',
    },
  ];

  const dedupedCatalog = deduplicateCatalogItems(dupCatalogInputs);
  assert.equal(dedupedCatalog.length, 3);
  assert.equal(dedupedCatalog.filter((m) => m.dosageForm === 'Syrup').length, 1);

  const mergedLists = mergeMedicineListsDeduplicated(dupCatalogInputs.slice(0, 3), dupCatalogInputs.slice(3));
  assert.equal(mergedLists.length, 3);

  // 4. Duplicate inventory entries collapse cleanly
  const dupInventory: InventoryItem[] = [
    {
      id: 'inv-1',
      ownerId: 'o1',
      medicineId: 'c1',
      brandName: 'Napa',
      genericName: 'Paracetamol',
      companyName: 'Beximco',
      strength: '60 ml (120 mg/5 ml)',
      dosageForm: 'Syrup',
      packSize: '60 ml',
      purchasePrice: 30,
      unitPrice: 35,
      stripPrice: 35,
      stockQty: 0,
      minStockLevel: 5,
      batchNo: 'B1',
      expiryDate: '2028-01-01',
      shelfLocation: 'A1',
      updatedAtMs: 100,
    },
    {
      id: 'inv-2',
      ownerId: 'o1',
      medicineId: 'c3',
      brandName: 'Napa 60ml',
      genericName: 'Paracetamol',
      companyName: 'Beximco',
      strength: '60 ml',
      dosageForm: 'Syrup',
      packSize: '60 ml bottle',
      purchasePrice: 30,
      unitPrice: 35,
      stripPrice: 35,
      stockQty: 12,
      minStockLevel: 5,
      batchNo: 'B2',
      expiryDate: '2028-01-01',
      shelfLocation: 'A1',
      updatedAtMs: 200,
    },
  ];
  const dedupedInv = deduplicateInventoryItems(dupInventory);
  assert.equal(dedupedInv.items.length, 1);
  assert.equal(dedupedInv.items[0].stockQty, 12);
  assert.deepEqual(dedupedInv.duplicateIds, ['inv-1']);

  // 5. Static catalog itself has zero duplicate canonical identities
  assert.equal(deduplicateCatalogItems(BD_MEDICINES_CATALOG).length, BD_MEDICINES_CATALOG.length);
});

test('adjustSupplierPayableDue decreases, increases, and zeroes supplier total payable due cleanly', () => {
  const baseTxs: Transaction[] = [
    {
      id: 'tx-belal-new',
      ownerId: 'o1',
      txType: 'purchase',
      invoiceNo: 'PUR-261207-334',
      dateStr: '2026-12-07',
      partyId: 'supplier-company',
      partyName: 'Belal Pharmacy (ডিপো চালান)',
      partyPhone: '+880 1765-542111',
      itemsSummary: '1.cap...',
      totalCount: 100,
      subTotal: 8464,
      discount: 0,
      grandTotal: 8464,
      paidAmount: 0,
      dueAmount: 8464,
      paymentMethod: 'due',
      staffName: 'Owner',
      staffRole: 'owner',
      counterName: 'C1',
    },
    {
      id: 'tx-belal-old-paid',
      ownerId: 'o1',
      txType: 'purchase',
      invoiceNo: 'PUR-261201-100',
      dateStr: '2026-12-01',
      partyId: 'supplier-company',
      partyName: 'Belal Pharmacy (ডিপো চালান)',
      partyPhone: '+880 1765-542111',
      itemsSummary: '1.tab...',
      totalCount: 50,
      subTotal: 5000,
      discount: 0,
      grandTotal: 5000,
      paidAmount: 5000,
      dueAmount: 0,
      paymentMethod: 'cash',
      staffName: 'Owner',
      staffRole: 'owner',
      counterName: 'C1',
    },
  ];

  // 1. Decrease 8464 -> 8000
  const dec = adjustSupplierPayableDue({
    transactions: baseTxs,
    supplierName: 'Belal Pharmacy',
    supplierPhone: '+880 1765-542111',
    newTotalDue: 8000,
    nowMs: 1000,
  });
  assert.equal(dec.oldTotalDue, 8464);
  assert.equal(dec.newTotalDue, 8000);
  assert.equal(getAllSupplierCompanySummaries(dec.nextTransactions)[0].totalDue, 8000);
  assert.equal(dec.modifiedTransactions[0].grandTotal, 8000);
  assert.equal(dec.modifiedTransactions[0].paidAmount, 0);

  // 2. Increase 8000 -> 9500
  const inc = adjustSupplierPayableDue({
    transactions: dec.nextTransactions,
    supplierName: 'Belal Pharmacy',
    supplierPhone: '+880 1765-542111',
    newTotalDue: 9500,
    nowMs: 2000,
  });
  assert.equal(inc.oldTotalDue, 8000);
  assert.equal(inc.newTotalDue, 9500);
  assert.equal(getAllSupplierCompanySummaries(inc.nextTransactions)[0].totalDue, 9500);
  assert.equal(inc.modifiedTransactions[0].grandTotal, 9500);

  // 3. Zero out 9500 -> 0, then increase back from 0 -> 1200
  const zeroed = adjustSupplierPayableDue({
    transactions: inc.nextTransactions,
    supplierName: 'Belal Pharmacy',
    newTotalDue: 0,
    nowMs: 3000,
  });
  assert.equal(getAllSupplierCompanySummaries(zeroed.nextTransactions)[0].totalDue, 0);
  const reAdded = adjustSupplierPayableDue({
    transactions: zeroed.nextTransactions,
    supplierName: 'Belal Pharmacy',
    newTotalDue: 1200,
    nowMs: 4000,
  });
  assert.equal(getAllSupplierCompanySummaries(reAdded.nextTransactions)[0].totalDue, 1200);
});

test('rxPadHelpers converts dosage schedule and duration between EN and BN', async () => {
  const { formatMedicineInstructionLine, formatDuration, computeQueueSummaries } = await import(
    './rxPadHelpers.ts'
  );

  assert.equal(
    formatMedicineInstructionLine(
      {
        doseSchedule: '1+0+1',
        mealTiming: 'after_meal',
        duration: '7 Days',
      },
      'bn'
    ),
    'সকাল ১টি + রাত ১টি · খাওয়ার পর · ৭ দিন'
  );

  assert.equal(
    formatMedicineInstructionLine(
      {
        doseSchedule: '1+0+1',
        mealTiming: 'before_meal',
        duration: '১৪ দিন',
      },
      'en'
    ),
    '1+0+1 · Before meal · 14 Days'
  );

  assert.equal(formatDuration('2 Weeks', 'bn'), '২ সপ্তাহ');

  const summaries = computeQueueSummaries(
    [
      {
        id: 'a1',
        serialNo: 1,
        dateStr: '2026-12-27',
        chamber: 'dental_care_1',
        patientName: 'Rahim',
        patientPhone: '01700000001',
        status: 'completed',
        createdAtMs: 1,
      },
      {
        id: 'a2',
        serialNo: 2,
        dateStr: '2026-12-27',
        chamber: 'dental_care_1',
        patientName: 'Karim',
        patientPhone: '01700000002',
        status: 'in_consultation',
        visitType: 'telehealth',
        createdAtMs: 2,
      },
      {
        id: 'a3',
        serialNo: 3,
        dateStr: '2026-12-27',
        chamber: 'dental_care_1',
        patientName: 'Salma',
        patientPhone: '01700000003',
        status: 'waiting',
        createdAtMs: 3,
      },
    ],
    '2026-12-27'
  );

  const d1 = summaries.find((s) => s.chamber === 'dental_care_1')!;
  assert.equal(d1.runningSerial, 2);
  assert.equal(d1.lastSerial, 3);
  assert.equal(d1.waitingCount, 1);
  assert.equal(d1.completedCount, 1);
  assert.equal(d1.telehealthCount, 1);
});
