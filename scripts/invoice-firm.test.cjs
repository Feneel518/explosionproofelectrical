const { test } = require('node:test');
const assert = require('node:assert/strict');
const { load } = require('./test-loader.cjs');

const dir = 'src/lib/actions/dashboard/sales/invoice/';

function setup(seed = []) {
  const invoices = seed.map((row, index) => ({ id: 'seed-' + index, status: 'DRAFT', draftVersion: 1, gstMode: 'CGST_SGST_18', ...row }));
  const matches = (row, where) => Object.entries(where).every(([key, value]) => (key === 'NOT' ? !matches(row, value) : row[key] === value));
  const invoice = {
    findFirst: async ({ where }) => invoices.filter((row) => matches(row, where)).sort((a, b) => b.invoiceNo - a.invoiceNo)[0] ?? null,
    findUnique: async ({ where }) => invoices.find((row) => row.id === where.id) ?? null,
    create: async ({ data }) => { const row = { id: 'new-' + invoices.length, ...data }; invoices.push(row); return row; },
    update: async ({ where, data }) => {
      const row = invoices.find((candidate) => candidate.id === where.id);
      return Object.assign(row, data, { draftVersion: row.draftVersion + 1 });
    },
  };
  const order = { id: 'order', status: 'CONFIRMED', orderVersion: 1, gst: 'CGST_SGST_18', items: [{ id: 'line', title: 'Light', qty: 2, invoicedQty: 0, dispatchedQty: 0, unitPrice: 10, sortOrder: 0 }] };
  const prisma = { invoice, salesOrder: { findUnique: async () => order }, $transaction: async (run) => run(prisma) };
  const mocks = { '@/lib/check/permissions': { requirePermission: async () => ({ user: { id: 'user' } }) }, '@/lib/prisma/db': { prisma } };
  return { invoices, action: (file) => load(dir + file, mocks) };
}

test('each firm counts its own invoices, with and without a sales order', async () => {
  const { invoices, action } = setup();
  const { createDraftInvoiceAction } = action('createDraftInvoiceAction');
  const { createOfflineDraftInvoiceAction } = action('createOfflineDraftInvoiceAction');
  for (const result of [
    await createDraftInvoiceAction('order', 'EXPLOSION_PROOF'),
    await createOfflineDraftInvoiceAction('EXPLOSION_PROOF'),
    await createDraftInvoiceAction('order', 'EXPROOF'),
    await createOfflineDraftInvoiceAction('EXPROOF'),
    await createDraftInvoiceAction('order', 'EXPLOSION_PROOF'),
  ]) assert.equal(result.ok, true, result.message);
  assert.deepEqual(invoices.map((row) => [row.firm, row.invoiceNo]), [
    ['EXPLOSION_PROOF', 1], ['EXPLOSION_PROOF', 2], ['EXPROOF', 1], ['EXPROOF', 2], ['EXPLOSION_PROOF', 3],
  ]);
});

test('a draft can move to the other firm but cannot take a number used there', async () => {
  const fy = { invoiceFy: 'FY2026-27' };
  const { invoices, action } = setup([
    { ...fy, firm: 'EXPLOSION_PROOF', invoiceNo: 41 }, { ...fy, firm: 'EXPROOF', invoiceNo: 6 }, { ...fy, firm: 'EXPLOSION_PROOF', invoiceNo: 6 },
  ]);
  const { getInvoiceNumberForFirmAction } = action('getInvoiceNumberForFirmAction');
  const { updateInvoiceDraftAction } = action('updateInvoiceDraftData');
  assert.equal((await getInvoiceNumberForFirmAction('seed-0', 'EXPROOF')).invoiceNo, 7);
  assert.equal((await getInvoiceNumberForFirmAction('seed-0', 'EXPLOSION_PROOF')).invoiceNo, 41);

  const payload = (firm, invoiceNo) => ({ header: { firm, invoiceNo, invoiceDate: '2026-12-29' }, items: [], packages: [] });
  const taken = await updateInvoiceDraftAction('seed-0', payload('EXPROOF', 6), 1);
  assert.equal(taken.ok, false);
  assert.match(taken.message, /EXPROOF-FY2026-27-006 already exists/);
  assert.equal((await updateInvoiceDraftAction('seed-0', payload('EXPROOF', 7), 1)).ok, true);
  assert.deepEqual([invoices[0].firm, invoices[0].invoiceNo], ['EXPROOF', 7]);
});

test('Exproof numbers are distinguishable and existing numbers keep their format', () => {
  const { formatInvoiceNumber, formatPrintedInvoiceNumber, parseInvoiceFirm } = load('src/lib/invoices/firm');
  const number = { invoiceFy: 'FY2026-27', invoiceNo: 1 };
  assert.equal(formatInvoiceNumber({ ...number, firm: 'EXPLOSION_PROOF' }), 'FY2026-27-001');
  assert.equal(formatPrintedInvoiceNumber({ ...number, firm: 'EXPLOSION_PROOF' }), 'ExIN-FY2026-27-001');
  assert.equal(formatInvoiceNumber({ ...number, firm: 'EXPROOF' }), 'EXPROOF-FY2026-27-001');
  assert.equal(formatPrintedInvoiceNumber({ ...number, firm: 'EXPROOF' }), 'EXPROOF-FY2026-27-001');
  assert.equal(parseInvoiceFirm('nonsense'), 'EXPLOSION_PROOF');
});
