const { test } = require('node:test');
const assert = require('node:assert/strict');
const { load } = require('./test-loader.cjs');
const { calculateOrderTotals: totals, parseOrderDiscount: parse } = load('src/lib/helpers/globalHelpers/orderDiscount');

test('percentage discounts reduce the order total', () => {
  for (const text of ['10%', '10', ' 10 % ', '10 percent'])
    assert.deepEqual(totals(1000, text), { subtotal: 1000, discountTotal: 100, total: 900, error: null });
  assert.equal(totals(999.99, '12.5%').discountTotal, 125);
  assert.equal(totals(1000, '100%').total, 0);
});
test('amounts and empty discounts are supported', () => {
  for (const text of ['₹50', 'Rs. 50', '50/-']) assert.equal(totals(1000, text).total, 950);
  assert.equal(totals(5000, '1,000').total, 4000);
  for (const text of [null, undefined, '', '-', 'NIL', '0%']) assert.equal(totals(1000, text).total, 1000);
});
test('invalid discounts are rejected without changing the total', () => {
  for (const text of ['101%', '-5%', 'as agreed', '5%%']) assert.equal(parse(text), null, text);
  for (const text of ['101%', 'as agreed', '₹1001']) { const r = totals(1000, text); assert.ok(r.error); assert.equal(r.total, 1000); }
});

function finalize(discount) {
  let saved;
  const draftData = { header: { discount, discountTotal: 999, grandTotal: 1 }, items: [{ id: 'i', title: 'Light', qty: 2, unitPrice: 500 }] };
  const tx = {
    salesOrder: { update: async ({ data }) => { if (data.status) saved = data; } },
    salesOrderItem: { findMany: async () => [], create: async () => {} },
  };
  const prisma = { salesOrder: { findUnique: async () => ({ id: 'o', status: 'DRAFT', draftVersion: 1, draftData }) }, $transaction: (fn) => fn(tx) };
  const { finalizeSalesOrderAction } = load('src/lib/actions/dashboard/sales/order/finalizeSalesOrderAction', {
    '@/lib/check/permissions': { requirePermission: async () => ({ user: { id: 'u' } }) },
    '@/lib/prisma/db': { prisma }, 'next/cache': { revalidatePath() {} },
    '@/lib/quotations/recordDelivery': {}, '@/lib/gmail/salesConversation': {},
  });
  return finalizeSalesOrderAction('o').then((result) => ({ result, saved }));
}
test('finalizing recomputes and saves the discounted total', async (t) => {
  t.mock.method(console, 'log', () => {});
  const { result, saved } = await finalize('10%');
  assert.equal(result.ok, true);
  assert.deepEqual([saved.subtotal, saved.discountTotal, saved.taxableTotal, saved.grandTotal], [1000, 100, 900, 900]);
  const bad = await finalize('as agreed');
  assert.equal(bad.result.ok, false); assert.equal(bad.saved, undefined);
});
test('the order form schema validates the discount', () => {
  const { SalesOrderSchema } = load('src/lib/validators/dashboard/sales/orders/OrderValidator');
  const issue = (discount) => { const r = SalesOrderSchema.safeParse({ header: { clientName: 'Fixture', discount }, items: [{ id: 'i', title: 'Light', qty: 2, unitPrice: 500 }] });
    return r.success ? null : r.error.issues.map((i) => i.path.join('.')).join(); };
  assert.equal(issue('10%'), null); assert.equal(issue(''), null); assert.equal(issue(undefined), null);
  assert.match(issue('101%'), /header\.discount/); assert.match(issue('₹1001'), /header\.discount/);
});

async function invoiceDraft(action, order, given = 0) {
  let saved;
  const invoice = {
    findFirst: async () => null, create: async ({ data }) => { saved = data; return { id: 'n' }; }, update: async ({ data }) => { saved = data; },
    findUnique: async () => ({ id: 'n', status: 'DRAFT', salesOrderId: null, invoiceDate: new Date(), draftVersion: 1, draftData: {}, lrCopy: [] }),
    aggregate: async ({ where }) => { assert.deepEqual(where, { salesOrderId: 'order', status: 'FINALIZED' }); return { _sum: { discountTotal: given } }; },
  };
  const row = { id: 'order', status: 'CONFIRMED', orderVersion: 1, gst: 'CGST_SGST_18', items: [{ id: 'l', title: 'Light', qty: 4, invoicedQty: 2, dispatchedQty: 0, unitPrice: 500, sortOrder: 0 }], ...order };
  const prisma = { invoice, salesOrder: { findUnique: async () => row }, $transaction: (fn) => fn(prisma) };
  const actions = load('src/lib/actions/dashboard/sales/invoice/' + action, {
    '@/lib/check/permissions': { requirePermission: async () => ({ user: { id: 'u' } }) }, '@/lib/prisma/db': { prisma },
    'next/cache': { revalidatePath() {} }, './getInvoiceEditDataAction': { getInvoiceEditDataAction: async () => ({ ok: false }) },
  });
  const result = action.startsWith('create') ? await actions[action]('order', 'EXPLOSION_PROOF') : await actions[action]('n', 'order', 1);
  assert.equal(result.ok, true, result.message);
  const h = saved.draftData.header;
  assert.deepEqual([h.discountTotal, h.taxableTotal, h.grandTotal], [saved.discountTotal, saved.taxableTotal, saved.grandTotal]);
  const { normalizeInvoiceDraft } = load('src/lib/invoices/draft');
  assert.equal(normalizeInvoiceDraft(saved.draftData).header.discountTotal, saved.discountTotal);
  return [h.discountType, h.discountValue, saved.subtotal, saved.discountTotal, saved.grandTotal];
}
for (const action of ['createDraftInvoiceAction', 'attachSalesOrderToInvoiceDraftAction']) {
  test(action + ' carries the order discount without giving a fixed amount twice', async () => {
    assert.deepEqual(await invoiceDraft(action, { discount: '10%', discountTotal: '200' }), ['PERCENTAGE', 10, 1000, 100, 900]);
    assert.deepEqual(await invoiceDraft(action, { discount: '₹300', discountTotal: '300' }), ['AMOUNT', 300, 1000, 300, 700]);
    assert.deepEqual(await invoiceDraft(action, { discount: '₹300', discountTotal: '300' }, '120.50'), ['AMOUNT', 179.5, 1000, 179.5, 820.5]);
    assert.deepEqual(await invoiceDraft(action, { discount: '₹300', discountTotal: '300' }, '300'), ['AMOUNT', 0, 1000, 0, 1000]);
    assert.deepEqual(await invoiceDraft(action, { discount: '₹1500', discountTotal: '1500' }), ['AMOUNT', 1000, 1000, 1000, 0]);
    // Finalized before discounts were applied: the agreed total was full price.
    assert.deepEqual(await invoiceDraft(action, { discount: '5%', discountTotal: '0' }), ['AMOUNT', 0, 1000, 0, 1000]);
  });
}
