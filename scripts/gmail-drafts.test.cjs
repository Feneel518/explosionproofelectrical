const assert = require('node:assert/strict');
const { test } = require('node:test');
const { load } = require('./test-loader.cjs');

const { classifyMail, draftKindFor } = load('src/lib/gmail/category');
const mail = (subject, body = '', extra = {}) => classifyMail({ subject, body, sender: 'Buyer <buyer@customer.test>', mailbox: 'sales@us.test', ...extra });

test('mail is tagged by what the customer wants', () => {
  assert.equal(mail('Enquiry for FLP switches', 'Please send your best price'), 'ENQUIRY');
  assert.equal(mail('Purchase Order 4830009911', 'Please find attached our purchase order'), 'PURCHASE_ORDER');
  assert.equal(mail('Re: Quotation 26-27/118', 'Please find attached our PO. Kindly process.'), 'PURCHASE_ORDER');
  assert.equal(mail('Re: Quotation 26-27/118', 'Your price is high. Give your best discount so we can release PO.'), 'QUOTATION_REPLY');
  assert.equal(mail('Dispatch status PO 7781', 'Please share the LR copy'), 'ORDER_UPDATE');
  assert.equal(mail('Outstanding payment reminder for our invoice', 'Please release payment against our invoices'), 'SUPPLIER');
  assert.equal(mail('Out of office: Enquiry', ''), 'OTHER');
  assert.equal(mail('Enquiry for lights', 'need price', { sender: 'sales@us.test' }), 'OTHER');
});

test('only enquiries and purchase orders suggest a new record', () => {
  assert.equal(draftKindFor('ENQUIRY'), 'QUOTATION');
  assert.equal(draftKindFor('PURCHASE_ORDER'), 'ORDER');
  for (const category of ['QUOTATION_REPLY', 'ORDER_UPDATE', 'SUPPLIER', 'OTHER', null]) assert.equal(draftKindFor(category), null);
});

const { buildProductIndex, matchProducts, chosenMatch } = load('src/lib/gmail/productMatch');
const product = (variantId, productName, variantName, extra = {}) => ({ variantId, productId: 'p' + variantId, productName, productAliases: [], variantName, variantAliases: [], sku: null, typeNumber: null, rating: null, size: null, horsePower: null, cableEntry: null, ...extra });
const index = buildProductIndex([
  product('push2', 'FLP/WP Start Stop Push Button', '2 Entry'), product('push3', 'FLP/WP Start Stop Push Button', '3 Entry'),
  product('gland', 'FLP Double Compression Cable Gland', '3/4 inch'), product('light', 'FLP/WP Well Glass Fitting', '40W LED'), product('fan', 'FLP Exhaust Fan', '18 inch'),
]);
const request = (title, extra = {}) => ({ title, description: null, sku: null, typeNumber: null, unitPrice: null, ...extra });

test('a clear request is matched and an unknown one is left for the user', () => {
  assert.equal(chosenMatch(matchProducts(request('FLP/WP start stop push button 2 entry'), index))?.product.variantId, 'push2');
  assert.equal(chosenMatch(matchProducts(request('Office stationery, A4 paper'), index)), null);
});

test('an unrequested material or a non-flameproof version is offered but never filled in', () => {
  const glands = buildProductIndex([product('ss', 'FLP/WP Stainless Steel Cable Gland', '3/4 in ET'), product('non', 'Non-FLP Cable Gland (SC Type)', '3/4 in ET', { sold: 30 })]);
  const matches = matchProducts(request('FLP double compression cable gland 3/4"'), glands);
  assert.ok(matches.length); assert.equal(chosenMatch(matches), null);
  assert.equal(chosenMatch(matchProducts(request('FLP stainless steel cable gland 3/4 in ET'), glands))?.product.variantId, 'ss');
});

const { draftItems } = load('src/lib/gmail/draftItems', { '@/lib/prisma/db': { prisma: {} } });
const prepared = (item, extra = {}) => ({ poNumber: 'PO-1', poDate: null, buyerName: null, currency: 'INR', warnings: [], sources: ['Email'], items: [{ title: 'Special panel', description: null, sku: null, typeNumber: null, hsnCode: null, quantity: 3, unit: 'EA', unitPrice: 120.5, needsReview: false, source: 'Email', variantId: null, options: [], ...item }], ...extra });

test('quotation lines have no price until one is entered; orders take only the customer\'s rupee price', () => {
  assert.equal(draftItems('QUOTATION', prepared({}), new Map())[0].unitPrice, '');
  const [order] = draftItems('ORDER', prepared({}), new Map());
  assert.equal(order.unitPrice, 120.5); assert.equal(order.lineGrandTotal, 361.5); assert.equal(order.poReference, 'PO-1'); assert.equal(order.pendingQty, 3); assert.equal(order.unit, 'Nos');
  assert.equal(draftItems('ORDER', prepared({}, { currency: 'USD' }), new Map())[0].unitPrice, 0);
  assert.equal(draftItems('ORDER', prepared({ unitPrice: null }), new Map())[0].unitPrice, 0);
});

test('an unread or fractional quantity is flagged, never silently accepted', () => {
  for (const quantity of [null, 2.5]) assert.equal(draftItems('QUOTATION', prepared({ quantity }), new Map())[0].request.needsReview, true);
  assert.equal(draftItems('QUOTATION', prepared({}), new Map())[0].request.needsReview, false);
});

test('prepared lines pass the quotation and order validators only when priced', () => {
  const { QuotationSchema } = load('src/lib/validators/dashboard/sales/quotations/QuotationValidator');
  const [line] = draftItems('QUOTATION', prepared({}), new Map());
  assert.equal(QuotationSchema.safeParse({ header: {}, items: [line] }).success, false);
  assert.equal(QuotationSchema.safeParse({ header: {}, items: [{ ...line, unitPrice: '99' }] }).success, true);
});

test('missing prices are only checked on drafts read from an email', () => {
  const { missingPrices } = load('src/lib/sales/draftPriceCheck');
  assert.deepEqual(missingPrices([{ unitPrice: '' }]), { blank: 0, zero: 0 });
  assert.deepEqual(missingPrices([{ request: {}, unitPrice: '' }, { unitPrice: '0.00' }, { unitPrice: 5 }]), { blank: 1, zero: 1 });
});

test('the buyer on an order is used only when exactly one customer matches', async () => {
  const { findBuyer } = load('src/lib/gmail/fillDraft', { '@/lib/prisma/db': { prisma: {} } });
  const db = names => ({ customer: { findMany: async () => names.map((companyName, id) => ({ id, companyName })) } });
  assert.equal((await findBuyer(db(['Nirmal Chemicals Pvt Ltd', 'Nirmal Paints']), 'M/s. NIRMAL CHEMICALS PRIVATE LIMITED'))?.id, 0);
  assert.equal(await findBuyer(db(['Nirmal Chemicals', 'Nirmal Chemicals Ltd']), 'Nirmal Chemicals'), null);
});

function preparation({ auto = true, messages = [], links = [], existing = [], today = 0 }) {
  const started = [];
  const prisma = {
    gmailConnection: { findUnique: async () => ({ autoPrepareDrafts: auto }) },
    gmailNotification: { findMany: async () => messages, findFirst: async ({ where }) => { started.push(where.id); return null; } },
    gmailThreadLink: { findMany: async () => links },
    gmailDraftPreparation: { count: async () => today, findMany: async () => existing },
  };
  const { prepareRecentDrafts, repeatsRequest } = load('src/lib/gmail/prepareDraft', { '@/lib/prisma/db': { prisma }, './access': {}, './attachments': {}, './findCustomer': {}, './google': { GmailApiError: class extends Error {} }, './orderPdf': { OrderPdfError: class extends Error {} }, './pdfImport': {}, '@prisma/client': { Prisma: {} } });
  return { started, repeatsRequest, run: () => prepareRecentDrafts('owner', { limit: 4, startBefore: Date.now() + 1000 }).catch(() => undefined) };
}
const message = (id, extra = {}) => ({ id, threadId: 't-' + id, category: 'ENQUIRY', subject: 'Enquiry', bodyText: 'Please quote', snippet: '', ...extra });

test('nothing is read automatically until the mailbox owner turns it on', async () => {
  for (const auto of [null, false]) { const check = preparation({ auto, messages: [message('a')] }); assert.equal(await check.run(), 0); assert.deepEqual(check.started, []); }
  const on = preparation({ messages: [message('a')] }); await on.run(); assert.deepEqual(on.started, ['a']);
  const limited = preparation({ messages: [message('a')], today: 100 }); await limited.run(); assert.deepEqual(limited.started, []);
});

test('linked, hidden and already read conversations are not read again', async () => {
  const row = (status, notificationId = 'a') => [{ threadId: 't-a', kind: 'QUOTATION', notificationId, status, attempts: 1, updatedAt: new Date() }];
  for (const options of [{ links: [{ threadId: 't-a', salesOrderId: null }] }, { existing: row('READY') }, { existing: row('DISMISSED', 'older') }, { existing: row('NO_ITEMS') }]) {
    const check = preparation({ messages: [message('a')], ...options }); assert.equal(await check.run(), 0); assert.deepEqual(check.started, []);
  }
});

test('a short reminder keeps the prepared draft, a changed list does not', () => {
  const { repeatsRequest } = preparation({});
  assert.equal(repeatsRequest({ subject: 'Re: Enquiry', bodyText: 'Gentle reminder', snippet: '' }), true);
  assert.equal(repeatsRequest({ subject: 'Re: Enquiry', bodyText: 'Please revise the list as follows. '.repeat(12), snippet: '' }), false);
  assert.equal(repeatsRequest({ subject: 'Enquiry', bodyText: 'Short', snippet: '' }), false);
});

test('a save requested during another save waits, then sends the newest values', async () => {
  const { oneAtATime } = load('src/lib/sales/oneAtATime');
  let value = 1, version = 0; const sent = [];
  const queue = oneAtATime(); const save = () => queue(async () => { const row = [value, version]; await new Promise(resolve => setTimeout(resolve, 5)); sent.push(row); version++; if (row[0] === 2) throw new Error('offline'); return row[0]; });
  const first = save(); value = 2; const second = save().catch(() => 'failed'); value = 3; const third = save();
  assert.equal(await first, 1); await second; assert.equal(await third, 3);
  assert.deepEqual(sent.map(row => row[1]), [0, 1, 2]);
});

test('linked and hidden conversations leave the Needs lists', async () => {
  const prisma = {
    gmailThreadLink: { findMany: async () => [{ threadId: 'quoted', salesOrder: null }, { threadId: 'ordered', salesOrder: { deletedAt: null } }] },
    gmailDraftPreparation: { findMany: async () => [{ threadId: 'hidden', kind: 'QUOTATION' }] },
  };
  const { linkedThreadIds, needsWhere } = load('src/lib/gmail/needs', { '@/lib/prisma/db': { prisma } });
  const links = await linkedThreadIds('owner');
  assert.deepEqual(needsWhere('QUOTATION', links).threadId.notIn, ['quoted', 'ordered', 'hidden']);
  assert.deepEqual(needsWhere('ORDER', links).threadId.notIn, ['ordered']);
});
