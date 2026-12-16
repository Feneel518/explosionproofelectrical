const { test } = require('node:test');
const assert = require('node:assert/strict');
const { load } = require('./test-loader.cjs');

function fakeTx({ mode = 'SELECTED', raws = {}, castings = {}, balances = {}, allowNegativeStock = false, ledgerSums = {} } = {}) {
  const ledger = [];
  const balanceWrites = [];
  const keyOf = where => where.rawMaterialId || where.castingMasterId || where.productVariantId;
  const tx = {
    $executeRaw: async () => 0,
    inventorySetting: { findUnique: async () => ({ trackingMode: mode, allowNegativeStock }) },
    rawMaterial: {
      findUnique: async ({ where }) => raws[where.id] ? { trackStock: raws[where.id].trackStock } : null,
      findMany: async ({ where }) => where.id.in.map(id => ({ id, trackStock: Boolean(raws[id]?.trackStock) })),
    },
    castingMaster: {
      findUnique: async ({ where }) => castings[where.id] ? { trackStock: castings[where.id].trackStock } : null,
      findMany: async ({ where }) => where.id.in.map(id => ({ id, trackStock: Boolean(castings[id]?.trackStock) })),
    },
    stockBalance: {
      findFirst: async ({ where }) => balances[keyOf(where)] ? { id: `bal-${keyOf(where)}`, qtyOnHand: balances[keyOf(where)], qtyReserved: 0 } : null,
      update: async args => { balanceWrites.push(args); },
      create: async args => { balanceWrites.push(args); },
    },
    stockLedger: {
      create: async ({ data }) => { ledger.push(data); },
      aggregate: async ({ where }) => ({ _sum: ledgerSums[keyOf(where)] || { qtyIn: 0, qtyOut: 0 } }),
    },
  };
  return { tx, ledger, balanceWrites };
}

const { postStockMovement } = load('src/lib/helpers/inventory/postStockMovement');
const base = { referenceType: 'GRN', referenceId: 'grn-1', movementType: 'IN', qty: 5 };

test('limited tracking: documents for untracked materials do not move stock', async () => {
  const { tx, ledger, balanceWrites } = fakeTx({ raws: { r1: { trackStock: false } } });
  const result = await postStockMovement(tx, { ...base, rawMaterialId: 'r1' });
  assert.equal(result.skipped, true);
  assert.equal(ledger.length, 0);
  assert.equal(balanceWrites.length, 0);
});

test('limited tracking: manual adjustments on untracked materials are refused, not silently skipped', async () => {
  const { tx } = fakeTx({ raws: { r1: { trackStock: false } } });
  await assert.rejects(
    postStockMovement(tx, { ...base, referenceType: 'MANUAL_ADJUSTMENT', movementType: 'ADJUST_IN', rawMaterialId: 'r1' }),
    /not stock-tracked/,
  );
});

test('tracked materials, ALL mode, forced movements and product variants always post', async () => {
  for (const [options, entity] of [
    [{ raws: { r1: { trackStock: true } } }, { rawMaterialId: 'r1' }],
    [{ mode: 'ALL', raws: { r1: { trackStock: false } } }, { rawMaterialId: 'r1' }],
    [{ castings: { c1: { trackStock: false } } }, { castingMasterId: 'c1', force: true }],
    [{}, { productVariantId: 'v1' }],
  ]) {
    const { tx, ledger } = fakeTx(options);
    const result = await postStockMovement(tx, { ...base, ...entity });
    assert.equal(result.skipped, false);
    assert.equal(ledger.length, 1);
    assert.equal(ledger[0].qtyIn, 5);
  }
});

test('BOM consumption on a sale may go negative instead of blocking the invoice', async () => {
  const sale = { referenceType: 'INVOICE', referenceId: 'inv-1', movementType: 'OUT', qty: 3, rawMaterialId: 'r1' };
  const blocked = fakeTx({ raws: { r1: { trackStock: true } }, balances: { r1: 1 } });
  await assert.rejects(postStockMovement(blocked.tx, sale), /Insufficient stock/);

  const allowed = fakeTx({ raws: { r1: { trackStock: true } }, balances: { r1: 1 } });
  const result = await postStockMovement(allowed.tx, { ...sale, allowNegative: true });
  assert.equal(result.balanceAfter, -2);
  assert.equal(allowed.ledger[0].qtyOut, 3);
});

function loadActions(tx, calls) {
  return load('src/lib/actions/superadmin/inventoryTrackingActions', {
    'next/cache': { revalidatePath: () => {} },
    '@/lib/check/requireProductOwner': { requireProductOwner: async () => ({ user: { id: 'owner', email: 'owner@example.com' } }) },
    '@/lib/prisma/db': { prisma: { $transaction: async fn => { calls.tx += 1; return fn(tx); } } },
  });
}

test('clear all stock needs the typed confirmation', async () => {
  const calls = { tx: 0 };
  const { clearAllStockAction } = loadActions({}, calls);
  const result = await clearAllStockAction('yes');
  assert.equal(result.ok, false);
  assert.equal(calls.tx, 0);
});

test('clear all stock offsets every ledger balance to zero, untracks everything and enables limited mode', async () => {
  const writes = {};
  const tx = {
    $executeRaw: async () => 0,
    stockLedger: {
      groupBy: async () => [
        { rawMaterialId: 'r1', castingMasterId: null, productVariantId: null, _sum: { qtyIn: 12, qtyOut: 2 } },
        { rawMaterialId: null, castingMasterId: 'c1', productVariantId: null, _sum: { qtyIn: 0, qtyOut: 2 } },
        { rawMaterialId: 'r2', castingMasterId: null, productVariantId: null, _sum: { qtyIn: 4, qtyOut: 4 } },
      ],
      createMany: async ({ data }) => { writes.ledger = data; },
    },
    stockBalance: { updateMany: async ({ data }) => { writes.balances = data; return { count: 3 }; } },
    rawMaterial: { updateMany: async ({ data }) => { writes.raw = data; } },
    castingMaster: { updateMany: async ({ data }) => { writes.casting = data; } },
    inventorySetting: { upsert: async args => { writes.settings = args; } },
  };
  const { clearAllStockAction } = loadActions(tx, { tx: 0 });
  const result = await clearAllStockAction('clear stock');
  assert.equal(result.ok, true, result.message);
  assert.equal(writes.ledger.length, 2, 'zero-net items need no reset row');
  const raw = writes.ledger.find(row => row.rawMaterialId === 'r1');
  assert.deepEqual([raw.movementType, raw.qtyOut, raw.qtyIn, raw.balanceAfter, raw.referenceNo], ['ADJUST_OUT', 10, 0, 0, 'STOCK-RESET']);
  const casting = writes.ledger.find(row => row.castingMasterId === 'c1');
  assert.deepEqual([casting.movementType, casting.qtyIn], ['ADJUST_IN', 2]);
  assert.equal(writes.balances.qtyOnHand, 0);
  assert.equal(writes.raw.openingStockQty, 0);
  assert.equal(writes.raw.trackStock, false);
  assert.equal(writes.raw.inventoryActivatedAt, null);
  assert.equal(writes.casting.trackStock, false);
  assert.equal(writes.settings.update.trackingMode, 'SELECTED');
});

function trackingTx({ ledgerSums, existingBalance = null }) {
  const writes = { ledger: [], balance: [] };
  const tx = {
    $executeRaw: async () => 0,
    rawMaterial: {
      findFirst: async () => ({ companyItemName: 'Aluminium ingot' }),
      update: async ({ data }) => { writes.material = data; },
    },
    castingMaster: { findFirst: async () => ({ castingItemName: 'Body casting' }), update: async ({ data }) => { writes.material = data; } },
    stockLedger: {
      aggregate: async () => ({ _sum: ledgerSums }),
      create: async ({ data }) => { writes.ledger.push(data); },
    },
    stockBalance: {
      findFirst: async () => existingBalance,
      update: async ({ data }) => { writes.balance.push(data); },
      create: async ({ data }) => { writes.balance.push(data); },
    },
  };
  return { tx, writes };
}

const ID = '11111111-1111-4111-8111-111111111111';

test('start tracking brings the ledger to exactly the physical count via an OPENING-STOCK row', async () => {
  const { tx, writes } = trackingTx({ ledgerSums: { qtyIn: 40, qtyOut: 10 }, existingBalance: { id: 'b1', qtyReserved: 0 } });
  const { startStockTrackingAction } = loadActions(tx, { tx: 0 });
  const result = await startStockTrackingAction({ kind: 'RAW', id: ID, countedQty: 12.5 });
  assert.equal(result.ok, true, result.message);
  assert.equal(writes.ledger.length, 1);
  assert.deepEqual(
    [writes.ledger[0].referenceNo, writes.ledger[0].movementType, writes.ledger[0].qtyOut, writes.ledger[0].balanceAfter],
    ['OPENING-STOCK', 'ADJUST_OUT', 17.5, 12.5],
  );
  assert.equal(writes.balance[0].qtyOnHand, 12.5);
  assert.equal(writes.material.trackStock, true);
  assert.equal(writes.material.openingStockQty, 12.5, 'opening qty must match so later opening-stock edits compute the right delta');
  assert.ok(writes.material.inventoryActivatedAt instanceof Date);
});

test('start tracking writes the OPENING-STOCK marker even when the count already matches', async () => {
  const { tx, writes } = trackingTx({ ledgerSums: { qtyIn: 0, qtyOut: 0 } });
  const { startStockTrackingAction } = loadActions(tx, { tx: 0 });
  const result = await startStockTrackingAction({ kind: 'RAW', id: ID, countedQty: 0 });
  assert.equal(result.ok, true, result.message);
  assert.equal(writes.ledger[0].qtyIn + writes.ledger[0].qtyOut, 0);
  assert.equal(writes.balance[0].qtyOnHand, 0);
});

test('castings must be counted in whole pieces', async () => {
  const { tx } = trackingTx({ ledgerSums: { qtyIn: 0, qtyOut: 0 } });
  const { startStockTrackingAction } = loadActions(tx, { tx: 0 });
  const result = await startStockTrackingAction({ kind: 'CASTING', id: ID, countedQty: 2.5 });
  assert.equal(result.ok, false);
});

test('BOM accepts fractional raw-material quantities but whole castings only', () => {
  const { VariantBomItemSchema } = load('src/lib/validators/dashboard/manufacturing/bom/BomValidator');
  const raw = qty => VariantBomItemSchema.safeParse({ componentType: 'RAW_MATERIAL', rawMaterialId: ID, qtyPerUnit: qty }).success;
  const casting = qty => VariantBomItemSchema.safeParse({ componentType: 'CASTING', castingMasterId: ID, qtyPerUnit: qty }).success;
  assert.equal(raw(0.25), true);
  assert.equal(raw(1.125), true);
  assert.equal(raw(0), false);
  assert.equal(raw(0.0001), false);
  assert.equal(casting(2), true);
  assert.equal(casting(1.5), false);
});
