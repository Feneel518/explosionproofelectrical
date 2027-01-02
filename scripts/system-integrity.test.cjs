const { test } = require('node:test');
const assert = require('node:assert/strict');
const { load } = require('./test-loader.cjs');
const user = { id: '11111111-1111-4111-8111-111111111111', email: 'feneelp@gmail.com', emailVerified: true };
const auth = { requireAuth: async () => ({ user }) };
const permissions = { requirePermission: async () => ({ user }) };

test('stopping and starting product serials controls generation and invoice requirements', async (t) => {
  t.mock.method(console, 'error', () => {});
  const product = { id: 'product', name: 'Fixture fitting', serialPrefix: 'FIT', serialTrackingEnabled: true, _count: { serials: 1 } };
  const serial = { id: '22222222-2222-4222-8222-222222222222', productId: product.id, status: 'AVAILABLE', serialNumber: 'EXEC-FIT-26-00001' };
  const invoice = { id: 'invoice', status: 'DRAFT', invoiceNo: 17, invoiceFy: 'FY2026-27', draftVersion: 1, draftData: { header: {}, items: [
    { id: 'item', title: product.name, productId: product.id, qty: 1, unitPrice: 100, selectedSerialIds: [serial.id] },
  ] } };
  let issuedDraft;
  let issuedItem;
  let lastNumber = 1;
  let generatedSerials = [];
  const tx = {
    invoice: { update: async ({ data }) => { if (data.draftData) issuedDraft = data.draftData; } },
    product: {
      findMany: async ({ where }) => where.id.in.includes(product.id) && product.serialTrackingEnabled === where.serialTrackingEnabled ? [product] : [],
      findUnique: async () => product,
      findFirst: async () => null,
      update: async ({ data }) => { Object.assign(product, data); },
      updateMany: async ({ where, data }) => {
        assert.deepEqual(where, { id: product.id, deletedAt: null, status: 'ACTIVE' });
        assert.deepEqual(Object.keys(data), ['serialTrackingEnabled']);
        Object.assign(product, data);
        return { count: 1 };
      },
    },
    stockLedger: { findMany: async () => [] },
    productMedia: { deleteMany: async () => {} },
    invoicePackageItem: { deleteMany: async () => {} },
    invoicePackage: { deleteMany: async () => {} },
    invoiceItem: { findMany: async () => [], deleteMany: async () => {}, create: async ({ data }) => { issuedItem = data; return { id: 'issued-item' }; } },
    productSerial: {
      findMany: async () => [serial],
      updateMany: async ({ data }) => { Object.assign(serial, data); return { count: 1 }; },
      createMany: async ({ data }) => { generatedSerials = data; },
    },
    productSerialCounter: { upsert: async ({ update }) => ({ lastNumber: lastNumber += update.lastNumber.increment }) },
  };
  const prisma = { ...tx, invoice: { findUnique: async () => invoice }, $transaction: async (operation) => operation(tx) };
  const mocks = {
    '@/lib/check/permissions': permissions, '@/lib/prisma/db': { prisma },
    '@/lib/prisma/withSerializableRetry': { withSerializableRetry: async (operation) => operation(tx) },
    'next/cache': { revalidatePath: () => {} },
  };
  const { finalizeInvoiceAction } = load('src/lib/actions/dashboard/sales/invoice/finalizeInvoiceAction', mocks);
  const { setProductSerialTrackingAction } = load('src/lib/actions/dashboard/serial/setProductSerialTrackingAction', mocks);
  const { generateProductSerialsAction } = load('src/lib/actions/dashboard/serial/generateProductSerialsAction', mocks);
  const batch = { productId: product.id, prefix: product.serialPrefix, year: 2026, quantity: 1 };

  assert.equal((await setProductSerialTrackingAction(product.id, false)).ok, true);
  assert.equal((await generateProductSerialsAction(batch)).ok, false);
  assert.equal(lastNumber, 1);
  const stopped = await finalizeInvoiceAction(invoice.id);
  assert.equal(stopped.ok, true, stopped.message);
  assert.equal(issuedItem.serialNumber, null);
  assert.deepEqual(issuedDraft.items[0].selectedSerialIds, []);
  assert.equal(serial.status, 'AVAILABLE');

  assert.equal((await setProductSerialTrackingAction(product.id, true)).ok, true);
  assert.equal((await generateProductSerialsAction(batch)).ok, true);
  assert.equal(generatedSerials[0].serialNumber, 'EXEC-FIT-26-00002');
  invoice.draftData.items[0].selectedSerialIds = [];
  assert.match((await finalizeInvoiceAction(invoice.id)).message, /requires exactly 1 serial number/);
  invoice.draftData.items[0].selectedSerialIds = [serial.id];
  const started = await finalizeInvoiceAction(invoice.id);
  assert.equal(started.ok, true, started.message);
  assert.equal(issuedItem.serialNumber, serial.serialNumber);
  assert.equal(serial.status, 'INVOICED');
});

test('a supplier-only job can issue ingot and receive castings without creating payroll entries', async () => {
  const supplier = { id: 'foundry', companyName: 'Fixture Die Holder' };
  const draft = { header: { workerType: 'JOB_WORK', supplierId: supplier.id }, items: [
    { id: 'metal', inputRawMaterialId: 'ingot', inputTitle: 'Ingot', inputUnit: 'Kg', issuedWeightKg: 50, expectedJalanPercent: 5 },
  ] };
  const job = { id: 'job', status: 'DRAFT', jobNo: 1, jobFy: '26-27', draftData: draft, draftVersion: 1 };
  const jobs = { findUnique: async () => job, update: async ({ data }) => { Object.assign(job, data); } };
  const stock = [];
  const tx = {
    $executeRaw: async () => undefined,
    castingJob: jobs,
    castingJobItem: {
      deleteMany: async () => undefined, create: async ({ data }) => { job.items = [data]; },
      update: async ({ data }) => { Object.assign(job.items[0], data); }, findMany: async () => job.items,
    },
    castingJobReceipt: { findFirst: async () => null, create: async () => ({ id: 'receipt' }) },
    castingJobReceiptItem: { create: async ({ data }) => assert.equal(data.laborAmount, 0) },
    castingWorkerRate: { upsert: async () => assert.fail('supplier receipts must not create payroll rates') },
  };
  const prisma = {
    castingJob: jobs, inventorySetting: { findUnique: async () => null }, worker: { findFirst: async () => null }, supplier: { findFirst: async () => supplier },
    rawMaterial: { findMany: async () => [{ id: 'ingot', unit: 'Kg' }] },
    stockBalance: { findMany: async () => [{ rawMaterialId: 'ingot', qtyOnHand: 50 }] },
    castingMaster: { findMany: async () => [{ id: 'body', castingItemName: 'Body', unit: 'Nos' }] },
    $transaction: async callback => callback(tx),
  };
  const mocks = {
    '@/lib/check/permissions': permissions, '@/lib/prisma/db': { prisma },
    '@/lib/helpers/inventory/postStockMovement': { postStockMovement: async (_, row) => stock.push(row) },
    '@/lib/contractors/periodLock': { assertPayrollPeriodOpen: async () => assert.fail('supplier receipts do not belong to a payroll period') },
    'next/cache': { revalidatePath: () => {} },
  };
  const directory = 'src/lib/actions/dashboard/manufacturing/casting-job/';
  const { finalizeCastingJobAction } = load(directory + 'finalizeCastingJobAction', mocks);
  const { postCastingJobReceiptAction } = load(directory + 'postCastingJobReceiptAction', mocks);
  const { closeCastingJobAction } = load(directory + 'closeCastingJobAction', mocks);
  const issued = await finalizeCastingJobAction(job.id);
  assert.equal(issued.ok, true, issued.message);
  assert.equal(job.workerNameSnapshot, supplier.companyName);
  assert.equal(job.workerId, null);
  assert.equal(job.items[0].expectedOutputWeightKg, 47.5);
  const received = await postCastingJobReceiptAction({ castingJobId: job.id, items: [
    { castingJobItemId: 'metal', outputCastingId: 'body', receivedQty: 95, receivedWeightKg: 47.5, ratePerKg: 0 },
  ] });
  assert.equal(received.ok, true, received.message);
  assert.deepEqual(stock.map(row => [row.movementType, row.qty, row.actorName]), [['OUT', 50, supplier.companyName], ['IN', 95, supplier.companyName]]);
  assert.equal(job.totalPendingWeightKg, 2.5);
  assert.equal((await closeCastingJobAction(job.id, 1.5)).ok, false);
  assert.equal(job.status, 'PARTIAL_RECEIVED');
  assert.equal((await closeCastingJobAction(job.id, 2.5)).ok, true);
  assert.equal(job.status, 'CLOSED');
});

test('the next PO receipt uses the finalized GRN balance and reopens an existing draft', async () => {
  const order = { id: 'order', status: 'FINALIZED', poFy: '26-27', poNo: 1, items: [
    { rawMaterialId: 'ingot', title: 'Ingot', qty: 1000, unit: 'Kg', unitPrice: 100, discountPercent: 5 },
  ] };
  let draft;
  const received = [{ rawMaterialId: 'ingot', _sum: { qty: 992.125 } }];
  const prisma = {
    purchaseOrder: { findUnique: async () => order },
    goodsReceiptNote: { findFirst: async () => draft, create: async ({ data }) => (draft = { id: 'draft', ...data }) },
    goodsReceiptNoteItem: { groupBy: async () => received },
    fiscalCounter: { upsert: async () => ({ value: 2 }) },
    $executeRaw: async () => undefined,
    $transaction: async callback => callback(prisma),
  };
  const { createGrnFromPurchaseOrderAction } = load('src/lib/actions/dashboard/purchase/order/purchaseOrderActions', {
    '@/lib/check/permissions': permissions, '@/lib/prisma/db': { prisma },
    '@/lib/email/nodemailer': {}, 'next/cache': { revalidatePath: () => {} },
  });
  const result = await createGrnFromPurchaseOrderAction(order.id);
  assert.equal(result.ok, true, result.message);
  assert.equal(draft.draftData.items[0].qty, 7.875);
  assert.equal(draft.draftData.items[0].grossAmount, 787.5);
  assert.equal((await createGrnFromPurchaseOrderAction(order.id)).existing, true);
  draft = null;
  received[0]._sum.qty = 1000;
  assert.match((await createGrnFromPurchaseOrderAction(order.id)).message, /fully received/i);
  assert.equal(draft, null);
});

test('a linked GRN posts the scale weight and rejects items outside its PO', async () => {
  const grn = { id: 'grn', status: 'DRAFT', grnFy: '26-27', grnNo: 1, purchaseOrderId: 'po', draftVersion: 1,
    draftData: { header: { supplierId: 'supplier' }, items: [{ id: 'line', rawMaterialId: 'metal', title: 'Ingot', qty: 992.125, unitCost: 10 }] } };
  const movements = [];
  const prisma = {
    goodsReceiptNote: { findUnique: async () => grn, update: async () => undefined },
    goodsReceiptNoteItem: { deleteMany: async () => undefined, create: async ({ data }) => assert.equal(data.qty, 992.125) },
    purchaseOrder: { findUnique: async () => ({ status: 'FINALIZED', supplierId: 'supplier', items: [{ rawMaterialId: 'metal' }] }) },
    stockLedger: { findMany: async () => [] },
    rawMaterial: { findMany: async () => [{ id: grn.draftData.items[0].rawMaterialId }], updateMany: async () => undefined },
    inventorySetting: { findUnique: async () => null },
    supplier: { findFirst: async () => ({ id: 'supplier', companyName: 'Fixture Supplier' }) },
    $executeRaw: async () => undefined,
    $transaction: async callback => callback(prisma),
  };
  const { finalizeGrnAction } = load('src/lib/actions/dashboard/purchase/grn/finalizeGrnAction', {
    '@/lib/check/inventoryAccess': { requireInventoryAccess: async () => ({ user }) },
    '@/lib/prisma/db': { prisma }, 'next/cache': { revalidatePath: () => {} },
    '@/lib/helpers/inventory/postStockMovement': { postStockMovement: async (_, movement) => movements.push(movement) },
  });
  assert.equal((await finalizeGrnAction(grn.id)).ok, true);
  assert.deepEqual(movements.map(row => [row.referenceId, row.rawMaterialId, row.qty]), [['grn', 'metal', 992.125]]);
  grn.draftData.items[0].rawMaterialId = 'different-metal';
  assert.match((await finalizeGrnAction(grn.id)).message, /outside the linked purchase order/);
  assert.equal(movements.length, 1);
});

test('manufacturing overview offers entry buttons only to operators who can write', async () => {
  const { renderToStaticMarkup } = require('react-dom/server');
  const none = async () => [];
  const render = async granted => {
    const { default: Manufacturing } = load('src/app/dashboard/manufacturing/page', {
      '@/lib/check/permissions': { requirePagePermission: async required => {
        assert.equal(required, 'production.read');
        return { user: { email: 'production@example.test', emailVerified: true } };
      } },
      '@/lib/check/permissionPolicy': { hasPermission: (_, permission) => granted.includes(permission) },
      '@/lib/shopfloor/queries': { getMetals: async () => [{ id: 'm', name: 'Ingot', inStock: 10, jalanPercent: 3, tolerancePercent: 2 }], getMakerBalances: async () => new Map(), getFloor: async () => new Map(), getBuildables: none, getAssemblyJobs: none },
      '@/components/dashboard/manufacturing/shop/MetalForms': { MetalMoveDialog: () => 'Metal given to foundry' },
      '@/lib/shopfloor/rejects': { countWaitingRejects: async () => 2 },
      '@/components/dashboard/manufacturing/shop/Rejects': { RejectNotice: ({ count }) => `${count} bad waiting` },
      '@/lib/shopfloor/live': { liveVersion: async () => '1' },
      '@/components/work/LiveRefresh': { LiveRefresh: () => null },
      '@/components/dashboard/manufacturing/shop/EntryList': { EntryList: () => null },
      '@/lib/prisma/db': { prisma: { castingMaker: { findMany: async () => [{ id: 'f', name: 'Foundry', kind: 'FOUNDRY' }] }, shopEntry: { findMany: none } } },
    });
    return renderToStaticMarkup(await Manufacturing());
  };
  const viewer = await render(['production.read']);
  assert.match(viewer, /href="\/dashboard\/manufacturing\/metal"/);
  assert.match(viewer, /2 bad waiting/);
  assert.doesNotMatch(viewer, /Metal given to foundry|Castings came/);
  assert.match(await render(['production.read', 'production.write']), /Metal given to foundry.*Castings came/s);
});

function meetTwo() {
  let count = 0, release;
  const ready = new Promise(resolve => { release = resolve; });
  return async () => { if (++count === 2) release(); await ready; };
}
test('concurrent stock receipts preserve both quantities and ledger balances', async () => {
  let unlock;
  const firstLock = new Promise(resolve => { unlock = resolve; });
  let lockCalls = 0;
  const rendezvous = meetTwo();
  const balance = { id: 'balance', qtyOnHand: 10, qtyReserved: 0 };
  const ledger = [];
  function transaction() {
    let locked = false;
    return {
      $executeRaw: async () => { locked = true; if (++lockCalls === 2) await firstLock; return []; },
      inventorySetting: { findUnique: async () => ({ allowNegativeStock: false }) },
      stockBalance: {
        findFirst: async () => { const snapshot = { ...balance }; if (!locked) await rendezvous(); return snapshot; },
        update: async ({ data }) => Object.assign(balance, data),
      },
      stockLedger: { create: async ({ data }) => { ledger.push(data); if (locked) unlock(); } },
    };
  }
  const { postStockMovement } = load('src/lib/helpers/inventory/postStockMovement');
  await Promise.all([5, 7].map(qty => postStockMovement(transaction(), { castingMasterId: 'casting', movementType: 'IN', referenceType: 'CASTING_JOB', referenceId: `job-${qty}`, qty })));
  assert.equal(balance.qtyOnHand, 22);
  assert.equal(ledger.reduce((sum, row) => sum + row.qtyIn, 0), 12);
  assert.equal(ledger.at(-1).balanceAfter, 22);
});
test('two autosaves with the same version yield one save and one conflict', async () => {
  const rendezvous = meetTwo();
  const invoice = { id: user.id, status: 'DRAFT', draftVersion: 1 };
  const prisma = { invoice: {
    findUnique: async () => { const snapshot = { ...invoice }; await rendezvous(); return snapshot; },
    update: async ({ where, data }) => {
      if ((where.draftVersion !== undefined && where.draftVersion !== invoice.draftVersion) || (where.status && where.status !== invoice.status)) throw Object.assign(new Error('Record not found'), { code: 'P2025' });
      invoice.draftData = data.draftData; invoice.draftVersion += data.draftVersion.increment;
      return { draftVersion: invoice.draftVersion, updatedAt: new Date() };
    },
  } };
  const { saveInvoiceDraftSnapshotAction: save } = load('src/lib/actions/dashboard/sales/invoice/saveInvoiceDraftSnapshotAction', {
    '@/lib/check/requireAuth': auth, '@/lib/check/permissions': permissions, '@/lib/prisma/db': { prisma },
  });
  const draft = { header: { invoiceDate: '2026-11-18', subtotal: 999, gstTotal: 999, grandTotal: 999 }, items: [], packages: [] };
  const results = await Promise.all([1, 2].map(note => save({ invoiceId: user.id, clientVersion: 1, draft: { ...draft, note } })));
  assert.equal(results.filter(result => result.ok).length, 1);
  assert.equal(results.filter(result => result.code === 'VERSION_CONFLICT').length, 1);
});

test('sensitive analytics actions reject unauthorized callers before querying data', async () => {
  for (const [file, name] of [
    ['getDashboardOverviewAction', 'getDashboardOverviewAction'], ['getDashboardMonthlyTrendsAction', 'getDashboardMonthlyTrendsAction'],
    ['getWebsiteVisitorAnalyticsAction', 'getWebsiteVisitorAnalyticsAction'], ['sales/order/analytics/getOrderDashboardAnalytics', 'getOrderDashboardAnalytics'],
  ]) {
    const actions = load('src/lib/actions/dashboard/' + file, { '@/lib/prisma/db': { prisma: {} }, '@/lib/check/permissions': { requirePermission: async () => { throw new Error('FORBIDDEN'); } } });
    await assert.rejects(actions[name](), /FORBIDDEN/);
  }
});
test('generic auth email utility is internal, with no exported Server Action module', () => {
  const fs = require('node:fs');
  assert.equal(fs.existsSync('src/lib/actions/emails/send-emails.action.ts'), false);
  const source = fs.readFileSync('src/lib/email/sendAuthEmail.ts', 'utf8');
  assert.ok(source.includes('import "server-only"'));
  assert.ok(!source.includes('"use server"'));
});
test('staff permissions deny financial changes and explicit owner configuration replaces the legacy owner', () => {
  const { hasPermission } = load('src/lib/check/permissionPolicy');
  const original = { ...process.env };
  try {
    process.env.DASHBOARD_OWNER_EMAILS = 'owner@example.com';
    process.env.INVENTORY_STOREKEEPER_EMAILS = 'stores@example.com';
    process.env.ACCOUNTS_EMAILS = 'accounts@example.com';
    assert.equal(hasPermission({ email: 'feneelp@gmail.com', emailVerified: true }, 'accounts.write'), false);
    assert.equal(hasPermission({ email: 'stores@example.com', emailVerified: true }, 'inventory.write'), true);
    assert.equal(hasPermission({ email: 'stores@example.com', emailVerified: true }, 'inventory.manage'), false);
    assert.equal(hasPermission({ email: 'stores@example.com', emailVerified: true }, 'accounts.write'), false);
    assert.equal(hasPermission({ email: 'accounts@example.com', emailVerified: true }, 'master.read'), true);
    assert.equal(hasPermission({ email: 'owner@example.com', emailVerified: false }, 'accounts.write'), false);
    assert.equal(hasPermission({ email: 'owner@example.com', emailVerified: true }, 'accounts.write'), true);
  } finally { process.env = original; }
});
test('supplier links require the right token, eligible status and unexpired grant; revocation and replacement invalidate old links', () => {
  const { issuePurchaseOrderShare, validPurchaseOrderShare } = load('src/lib/purchase/sharing');
  const now = new Date('2026-11-18T00:00:00Z');
  const first = issuePurchaseOrderShare(now), second = issuePurchaseOrderShare(now);
  const order = { status: 'SENT', shareTokenHash: first.hash, shareExpiresAt: first.expiresAt };
  assert.equal(validPurchaseOrderShare(order, first.token, now), true);
  assert.equal(validPurchaseOrderShare(order, second.token, now), false);
  assert.equal(validPurchaseOrderShare({ ...order, status: 'DRAFT' }, first.token, now), false);
  assert.equal(validPurchaseOrderShare(order, first.token, new Date('2026-12-01')), false);
  assert.equal(validPurchaseOrderShare({ ...order, shareTokenHash: null }, first.token, now), false);
  assert.equal(validPurchaseOrderShare({ ...order, shareTokenHash: second.hash }, first.token, now), false);
});
test('invoice finalization ignores tampered line/header totals and rejects invalid money', () => {
  const { normalizeInvoiceDraft } = load('src/lib/invoices/draft');
  const draft = { header: { grandTotal: 1, gstTotal: -100 }, items: [{ title: 'Switch', qty: 3, unitPrice: 100, lineGstTotal: 0, lineGrandTotal: 1 }], packages: [] };
  const result = normalizeInvoiceDraft(draft, 'CGST_SGST_18', true);
  assert.equal(result.header.subtotal, 300); assert.equal(result.header.gstTotal, 54); assert.equal(result.header.grandTotal, 354);
  assert.equal(result.items[0].lineGrandTotal, 354);
  assert.throws(() => normalizeInvoiceDraft({ ...draft, items: [{ title: 'x', qty: -1, unitPrice: 100 }] }, undefined, true));
  assert.throws(() => normalizeInvoiceDraft({ ...draft, items: [{ title: 'x', qty: 1, unitPrice: Infinity }] }, undefined, true));
  assert.throws(() => normalizeInvoiceDraft({ ...draft, items: [] }, undefined, true));
});
test('invoice calculations use exact paise and configured tax rates', () => {
  const { calculateInvoiceAmounts: calculate } = load('src/lib/invoices/amounts');
  assert.equal(calculate([{ qty: 1, unitPrice: 1.005 }], 'IGST_0_SEZ').grandTotal, 1.01);
  assert.equal(calculate([{ qty: 0.1, unitPrice: 0.2 }], 'IGST_0_SEZ').grandTotal, 0.02);
  assert.equal(calculate([{ qty: 1, unitPrice: 100 }], 'IGST_5').grandTotal, 105);
  assert.equal(calculate([{ qty: 1, unitPrice: 100 }], 'IGST_0_1').grandTotal, 100.1);
});
test('captured invoice identity survives a later master-data change', async () => {
  const { captureInvoiceCustomerSnapshot, readInvoiceCustomerSnapshot } = load('src/lib/invoices/customerSnapshot');
  const customer = { companyName: 'Original company', city: 'Vapi', state: 'Gujarat', gstin: null, addressLine1: 'Original address', addressLine2: null, country: 'India', pincode: '396195', companyPhone: '123', companyEmail: 'buyer@example.com' };
  const tx = { customer: { findUnique: async () => customer } };
  const snapshot = await captureInvoiceCustomerSnapshot(tx, 'customer', null, { clientNameSnapshot: 'Original company' });
  customer.companyName = 'Changed'; customer.addressLine1 = 'Changed address';
  const stored = readInvoiceCustomerSnapshot(JSON.parse(JSON.stringify(snapshot)));
  assert.equal(stored.companyNameSnapshot, 'Original company'); assert.equal(stored.addressLine1, 'Original address');
});

test('payroll preview uses outstanding advances, unpaid wages and India month boundaries', () => {
  const { calculatePayoutAmounts, payrollMonthBounds } = load('src/lib/contractors/payoutAmounts');
  const inputs = { earnings: 500, bonus: 25, deductions: 50, lifetimeAdvances: 1000, priorAdvanceApplied: 700, priorUnpaidWages: 100, applyAdvances: true };
  const amounts = calculatePayoutAmounts(inputs);
  assert.equal(Number(amounts.advances), 300);
  assert.equal(Number(amounts.netPayable), 275);
  assert.equal(Number(calculatePayoutAmounts({ ...inputs, applyAdvances: false }).netPayable), 575);
  const bounds = payrollMonthBounds('2026-11');
  assert.equal(bounds.start.toISOString(), '2026-10-31T18:30:00.000Z');
  assert.equal(bounds.end.toISOString(), '2026-11-30T18:30:00.000Z');
  assert.throws(() => payrollMonthBounds('2026-13'), /valid payroll month/);
});

test('authorization reads the current database role and rejects revoked or unverified users', async () => {
  let current = { ...user, role: 'STAFF', emailVerified: true };
  const { requireAuth } = load('src/lib/check/requireAuth', {
    '../auth/session': { getAuthSession: async () => ({ user: { ...user, role: 'ADMIN' } }) },
    '@/lib/prisma/db': { prisma: { user: { findUnique: async () => current } } },
    './dashboardAccess': { isDashboardEmailAllowed: email => email === user.email },
    'next/navigation': { redirect: url => { throw new Error('REDIRECT:' + url); }, unstable_rethrow: () => {} },
  });
  assert.equal((await requireAuth()).user.role, 'STAFF');
  current = { ...current, emailVerified: false };
  await assert.rejects(requireAuth(), /REDIRECT:\/auth\/login/);
  current = { ...current, emailVerified: true, email: 'revoked@example.invalid' };
  await assert.rejects(requireAuth(), /REDIRECT:\/auth\/login/);
});
function payrollFixture() {
  const { Prisma } = require('@prisma/client');
  const state = { payouts: [], ledger: [], advances: 1000, earnings: 400, failLedger: false };
  const tx = {
    $executeRaw: async () => [], worker: { findFirst: async () => ({ id: user.id }) },
    workEntry: { aggregate: async () => ({ _sum: { amount: state.earnings } }) },
    castingJobReceiptItem: { aggregate: async () => ({ _sum: { laborAmount: 0 } }) },
    workerLedgerEntry: {
      aggregate: async () => ({ _sum: { amount: state.advances } }), findMany: async () => [],
      create: async ({ data }) => { if (state.failLedger) throw new Error('LEDGER_FAILURE'); state.ledger.push(data); },
    },
    workerPayout: {
      findUnique: async ({ where }) => state.payouts.find(row => row.monthYear === where.workerId_monthYear.monthYear) || null,
      findFirst: async ({ where }) => state.payouts.filter(row => where.monthYear.gt ? row.monthYear > where.monthYear.gt : row.monthYear < where.monthYear.lt).sort((a, b) => b.monthYear.localeCompare(a.monthYear))[0] || null,
      aggregate: async ({ where }) => ({ _sum: { advanceApplied: state.payouts.filter(row => row.monthYear < where.monthYear.lt).reduce((sum, row) => sum.plus(row.advanceApplied), new Prisma.Decimal(0)) } }),
      upsert: async ({ create, update }) => { const index = state.payouts.findIndex(row => row.monthYear === create.monthYear); const row = index < 0 ? { id: String(state.payouts.length), ...create } : { ...state.payouts[index], ...update }; if (index < 0) state.payouts.push(row); else state.payouts[index] = row; return { id: row.id }; },
    },
  };
  const withSerializableRetry = async operation => {
    const before = { payouts: [...state.payouts], ledger: [...state.ledger] };
    try { return await operation(tx); } catch (error) { state.payouts = before.payouts; state.ledger = before.ledger; throw error; }
  };
  const { settlePayoutAction } = load('src/lib/actions/dashboard/contractors/payouts/SettlePayout', {
    '@/lib/check/permissions': permissions, '@/lib/prisma/withSerializableRetry': { withSerializableRetry }, 'next/cache': { revalidatePath: () => {} },
  });
  return { state, settle: (monthYear, amountPaid = 0, applyAdvances = true) => settlePayoutAction({ workerId: user.id, monthYear, amountPaid, applyAdvances }) };
}
test('payroll keeps excess and deferred advances across months', async () => {
  const first = payrollFixture();
  assert.equal((await first.settle('2026-10')).ok, true);
  assert.equal(Number(first.state.payouts[0].carryForward), 600);
  first.state.earnings = 300;
  assert.equal((await first.settle('2026-11')).ok, true);
  assert.equal(Number(first.state.payouts[1].carryForward), 300);
  const deferred = payrollFixture();
  assert.equal((await deferred.settle('2026-10', 0, false)).ok, true);
  assert.equal(Number(deferred.state.payouts[0].carryForward), 1000);
  assert.equal(Number(deferred.state.payouts[0].unpaidWagesForward), 400);
});
test('payout and ledger roll back together; payment retries do not duplicate or erase history', async () => {
  const env = payrollFixture(); env.state.advances = 0; env.state.earnings = 1000; env.state.failLedger = true;
  assert.equal((await env.settle('2026-11', 250)).ok, false);
  assert.equal(env.state.payouts.length, 0); assert.equal(env.state.ledger.length, 0);
  env.state.failLedger = false;
  assert.equal((await env.settle('2026-11', 250)).ok, true);
  assert.equal((await env.settle('2026-11', 250)).ok, true); assert.equal(env.state.ledger.length, 1);
  assert.equal((await env.settle('2026-11', 100)).ok, false); assert.equal(env.state.ledger.length, 1);
  assert.equal(Number(env.state.payouts[0].amountPaid), 250);
});
test('invalid payroll months, overpayment and changing an earlier settled month are blocked', async () => {
  const env = payrollFixture(); env.state.advances = 0;
  assert.equal((await env.settle('2026-13')).ok, false);
  assert.equal((await env.settle('2026-11', 401)).ok, false);
  assert.equal((await env.settle('2026-11')).ok, true);
  assert.equal((await env.settle('2026-10')).ok, false);
});

test('invoice discounts reconcile to line amounts and cannot exceed the subtotal', () => {
  const { calculateInvoiceAmounts: calculate } = load('src/lib/invoices/amounts');
  const result = calculate([{ qty: 1, unitPrice: 100 }, { qty: 1, unitPrice: 200 }], 'IGST_18', { type: 'PERCENTAGE', value: 10 });
  assert.equal(result.discountTotal, 30); assert.equal(result.taxableTotal, 270); assert.equal(result.gstTotal, 48.6); assert.equal(result.grandTotal, 318.6);
  assert.equal(result.items.reduce((sum, item) => sum + item.lineGrandTotal, 0), result.grandTotal);
  assert.throws(() => calculate([{ qty: 1, unitPrice: 100 }], 'IGST_18', { type: 'AMOUNT', value: 101 }));
});
test('settled payroll periods and direct payment-history mutations are blocked', async () => {
  const { assertPayrollPeriodOpen } = load('src/lib/contractors/periodLock');
  const tx = { $executeRaw: async () => 1, workerPayout: { findFirst: async () => ({ monthYear: '2026-11' }) } };
  await assert.rejects(assertPayrollPeriodOpen(tx, user.id, new Date('2026-10-10')), /settled/);
  const { createLedgerEntryAction } = load('src/lib/actions/dashboard/contractors/ledger/CreateLedgerEntry', { '@/lib/check/permissions': permissions, 'next/cache': { revalidatePath: () => {} }, '@/lib/prisma/db': { prisma: {} } });
  assert.equal((await createLedgerEntryAction({ workerId: user.id, date: new Date(), kind: 'PAYOUT', amount: 100 })).ok, false);
});
test('unverified products do not publish invented Ex markings or certified zones', () => {
  const { toCatalogProductDetail, formatGasGroupLabel } = load('src/lib/marketing/catalog', { '@/lib/prisma/db': { prisma: {} } });
  const row = { name: 'Test', slug: 'test', flpType: null, protection: null, gasGroup: 'IIA, IIB', zones: ['Zone-0'], material: null, categoryId: user.id, category: { id: user.id, name: 'Test', slug: 'test' }, variants: [] };
  const data = toCatalogProductDetail(row);
  assert.ok(!formatGasGroupLabel(row.gasGroup).includes('Ex d'));
  assert.equal(data.group, ''); assert.deepEqual(data.zones, []); assert.equal(data.gasGroup, null);
  const verified = toCatalogProductDetail({ ...row, certificationMarking: 'Exact certificate marking', certificationReference: 'Certificate revision 1', certificationVerifiedAt: new Date() });
  assert.equal(verified.group, 'Exact certificate marking');
});
