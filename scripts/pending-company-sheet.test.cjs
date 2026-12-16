const { test } = require('node:test');
const assert = require('node:assert/strict');
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');
const { load } = require('./test-loader.cjs');

const { buildPendingCompanySheet, getPendingClientKey } = load('src/lib/helpers/dashboard/sales/pendingCompanySheet');

const line = (id, title, pendingQty, variantId = 'v-lamp', extra = {}) => ({
  id, title, variantId, productName: null, variantName: null, typeNumber: 'EX-1', unit: 'Nos',
  orderedQty: 10, dispatchedQty: 10 - pendingQty, invoicedQty: 10 - pendingQty, pendingQty, ...extra,
});
const order = (id, orderNo, items) => ({ id, orderNo, orderFy: '26-27', poNumber: `PO-${orderNo}`, orderDate: null, deliveryDate: null, status: 'CONFIRMED', items });

test('clubs identical products across orders with an order-wise split', () => {
  const sheet = buildPendingCompanySheet([
    order('o1', 5, [line('a', 'Flameproof Lamp', 3), line('b', 'Junction Box', 2, 'v-box')]),
    order('o2', 9, [line('c', 'Flameproof Lamp', 4)]),
  ], new Map());
  const lamp = sheet.products.find(row => row.label === 'Flameproof Lamp');
  assert.equal(lamp.pendingQty, 7);
  assert.deepEqual(lamp.breakdown.map(row => [row.orderLabel, row.qty]), [['26-27-005', 3], ['26-27-009', 4]]);
  assert.equal(sheet.totals.orders, 2);
  assert.equal(sheet.totals.pendingQty, 9);
});

test('keeps differently-titled lines of the same variant separate and drops fully-done lines', () => {
  const sheet = buildPendingCompanySheet([
    order('o1', 1, [line('a', 'Lamp 125W', 2), line('b', 'Lamp 250W', 1), line('c', 'Done lamp', 0)]),
  ], new Map());
  assert.equal(sheet.products.length, 2);
  assert.equal(sheet.orders[0].lines.length, 2);
});

test('clubs BOM raw material and castings with shortage against stock', () => {
  const bom = new Map([
    ['v-lamp', [
      { componentType: 'RAW_MATERIAL', componentId: 'al', name: 'Aluminium', code: 'AL', unit: 'kg', qtyPerUnit: 0.5, availableQty: 2 },
      { componentType: 'CASTING', componentId: 'body', name: 'Lamp body', code: null, unit: 'Nos', qtyPerUnit: 1, availableQty: 10 },
    ]],
    ['v-box', [{ componentType: 'RAW_MATERIAL', componentId: 'al', name: 'Aluminium', code: 'AL', unit: 'kg', qtyPerUnit: 1.25, availableQty: 2 }]],
  ]);
  const sheet = buildPendingCompanySheet([
    order('o1', 1, [line('a', 'Lamp', 3), line('b', 'Box', 2, 'v-box')]),
    order('o2', 2, [line('c', 'Lamp', 1), line('d', 'Free text item', 5, null)]),
  ], bom);
  const al = sheet.materials.find(row => row.name === 'Aluminium');
  assert.equal(al.requiredQty, 4.5); // 4 lamps x 0.5 + 2 boxes x 1.25
  assert.equal(al.shortageQty, 2.5);
  assert.deepEqual(al.usedIn, ['Box', 'Lamp']);
  assert.equal(sheet.materials.find(row => row.name === 'Lamp body').shortageQty, 0);
  assert.deepEqual(sheet.productsWithoutBom.map(row => row.label), ['Free text item']);
});

test('client key matches the pending board identity rule', () => {
  assert.equal(getPendingClientKey({ customerId: 'c-1', customer: null, clientNameSnapshot: null, clientName: null }), 'c-1');
  assert.equal(getPendingClientKey({ customerId: null, customer: null, clientNameSnapshot: '  ACME   Ltd ', clientName: null }), 'client:acme ltd');
});

test('printed sheet shows order numbers, clubbed products and clubbed material', () => {
  const { default: Sheet } = load('src/components/customerCopy/sales-order/PendingCompanySheet', {
    './PendingCompanySheetControls': () => null,
  });
  const sheet = buildPendingCompanySheet([order('o1', 7, [line('a', 'Lamp', 2)])], new Map([
    ['v-lamp', [{ componentType: 'RAW_MATERIAL', componentId: 'al', name: 'Aluminium', code: null, unit: 'kg', qtyPerUnit: 0.5, availableQty: 0 }]],
  ]));
  const html = renderToStaticMarkup(React.createElement(Sheet, {
    clients: [], selectedKey: 'c-1', company: { name: 'ACME Ltd', location: 'Vapi, Gujarat', gstin: null },
    sheet, generatedAt: '2026-12-14T09:00:00Z',
  }));
  assert.match(html, /ACME Ltd/);
  assert.match(html, /SO 26-27-007/);
  assert.match(html, /Clubbed material/);
  assert.match(html, /26-27-007 × 2/);
  assert.match(html, /Aluminium/);
});

test('board links the selected company to the printable sheet', () => {
  let hookIndex = 0;
  const filters = ['client-1', 'ALL', ''];
  const { default: Board } = load('src/components/dashboard/sales/order/PendingOrdersBoard', {
    react: { ...React, useState: () => [filters[hookIndex++], () => {}] },
    'next/link': ({ children, ...props }) => React.createElement('a', props, children),
    '@/components/customerCopy/sales-order/PrintSalesOrderButton': () => null,
  });
  const html = renderToStaticMarkup(React.createElement(Board, { generatedAt: '2026-12-14T06:00:00Z', orders: [] }));
  assert.match(html, /href="\/sales-orders\/pending\?client=client-1&amp;print=1"/);
});
