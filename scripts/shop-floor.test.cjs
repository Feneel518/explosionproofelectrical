const assert = require('node:assert/strict');
const test = require('node:test');
const { load } = require('./test-loader.cjs');
const { afterJalan, billCheck, canFinish, canMake, canStart, castingAmount, cellsFor, goingOn, moveCells, nextPlace, partsFor, partsLeaving, placeFor, placeWith, plansFor, stepsAt, takeFrom, undoPlans, weightChange } = load('src/lib/shopfloor/rules');
const all = { needsMachining: true, needsDrilling: true, needsPainting: true };

test('jalan leaves the castings a foundry man owes', () => {
  assert.deepEqual(afterJalan(100, 3), { burnt: 3, usable: 97 });
  assert.deepEqual(afterJalan(100, 5), { burnt: 5, usable: 95 });
  assert.deepEqual(afterJalan(33.333, 3), { burnt: 1, usable: 32.333 });
});

test('machining, drilling and painting work in any order', () => {
  assert.deepEqual(stepsAt('NEW', all), ['MACHINING', 'DRILLING', 'PAINTING']);
  const orders = [['MACHINING', 'DRILLING', 'PAINTING'], ['MACHINING', 'PAINTING', 'DRILLING'], ['DRILLING', 'MACHINING', 'PAINTING'], ['DRILLING', 'PAINTING', 'MACHINING'], ['PAINTING', 'MACHINING', 'DRILLING'], ['PAINTING', 'DRILLING', 'MACHINING']];
  for (const order of orders) {
    let place = 'NEW';
    for (const [index, step] of order.entries()) {
      place = nextPlace(place, step, all);
      assert.equal(place === 'STOCK', index === 2, order.join());
      if (index < 2) assert.deepEqual(stepsAt(place, all), order.slice(index + 1).sort((a, b) => ['MACHINING', 'DRILLING', 'PAINTING'].indexOf(a) - ['MACHINING', 'DRILLING', 'PAINTING'].indexOf(b)));
    }
  }
  assert.equal(nextPlace('NEW', 'PAINTING', all), 'PAINTED');
  assert.equal(nextPlace('MACHINED', 'DRILLING', all), 'PAINT');
  assert.throws(() => nextPlace('MACHINED', 'MACHINING', all), /cannot be done/);
  assert.throws(() => nextPlace('PAINTED', 'PAINTING', all), /cannot be done/);
  assert.deepEqual(stepsAt('STOCK', all), []);
});

test('pieces never get stuck when a step is switched off later', () => {
  const noPaint = { ...all, needsPainting: false };
  assert.deepEqual(stepsAt('NEW', noPaint), ['MACHINING', 'DRILLING']);
  assert.equal(nextPlace('PAINT', 'PAINTING', noPaint), 'STOCK');
});

test('part of a group can move while the rest stays', () => {
  const cells = [{ place: 'NEW', work: null, qty: 41 }];
  const started = moveCells(cells, cells[0], { place: 'NEW', work: 'DRILLING' }, 10);
  assert.deepEqual(started, [{ place: 'NEW', work: null, qty: 31 }, { place: 'NEW', work: 'DRILLING', qty: 10 }]);
  assert.deepEqual(moveCells(started, started[1], { place: 'NEW', work: null }, 10), cells);
});

test('completed pieces stay in their section and can be marked not done', () => {
  const drilled = { place: 'DRILLED', work: 'DRILLING' };
  assert.equal(goingOn({ place: 'NEW', work: 'DRILLING' }), 'DRILLING');
  assert.equal(goingOn(drilled), null);
  const [again, back] = undoPlans(drilled, 'DRILLING');
  assert.deepEqual([placeWith('DRILLED', again.done, all), again.work], ['NEW', 'DRILLING']);
  assert.deepEqual([placeWith('DRILLED', back.done, all), back.work], ['NEW', null]);
  assert.deepEqual(plansFor(all, drilled, 'MACHINING'), [{ label: 'Start machining', done: ['DRILLING'], work: 'MACHINING', kind: 'start' }]);
  assert.deepEqual(plansFor(all, drilled, 'stock').map((plan) => placeWith('DRILLED', plan.done, all)), ['DRILLED', 'NEW']);
});

test('dropping on ready marks all the work left as done, and ready pieces can come back', () => {
  const [plan] = plansFor(all, { place: 'NEW', work: null }, 'ready');
  assert.equal(plan.label, 'Machining, drilling and painting done');
  assert.equal(placeWith('NEW', plan.done, all), 'STOCK');
  assert.equal(plansFor(all, { place: 'MACHINED', work: 'DRILLING' }, 'ready')[0].label, 'Drilling and painting done');
  assert.deepEqual(plansFor(all, { place: 'STOCK', work: null }, 'stock').map((row) => placeWith('STOCK', row.done, all)), ['DRILLED_PAINTED', 'MACHINED_PAINTED', 'PAINT', 'NEW']);
  const noPaint = { ...all, needsPainting: false };
  assert.equal(placeWith('STOCK', plansFor(noPaint, { place: 'STOCK', work: null }, 'DRILLING')[0].done, noPaint), 'MACHINED');
  assert.deepEqual(plansFor(noPaint, { place: 'STOCK', work: null }, 'PAINTING'), []);
});

test('castings skip work they do not need', () => {
  const fresh = { machined: false, drilled: false };
  assert.equal(placeFor(all, fresh), 'NEW');
  assert.equal(placeFor({ ...all, needsMachining: false }, fresh), 'MACHINED');
  assert.equal(placeFor({ ...all, needsDrilling: false }, fresh), 'DRILLED');
  assert.equal(placeFor({ needsMachining: false, needsDrilling: false, needsPainting: true }, fresh), 'PAINT');
  assert.equal(placeFor({ needsMachining: false, needsDrilling: false, needsPainting: false }, fresh), 'STOCK');
  assert.equal(nextPlace('MACHINED', 'DRILLING', { ...all, needsPainting: false }), 'STOCK');
});

test('weights are compared with the bill and with the usual casting', () => {
  assert.deepEqual(billCheck(990, 1000, 1), { difference: -10, percent: -1, within: true });
  assert.equal(billCheck(989.9, 1000, 1).within, false);
  assert.equal(billCheck(990, null, 1), null);
  assert.deepEqual(weightChange(1.06, 1), { percent: 6, alert: true });
  assert.deepEqual(weightChange(0.96, 1), { percent: -4, alert: false });
  assert.equal(weightChange(1, null), null);
});

test('makers are paid by weight or piece, plus their own metal', () => {
  assert.equal(castingAmount(20, 10, { ownMaterial: false, rateBasis: 'KG', rate: 35, materialRatePerKg: 0 }).total, 350);
  assert.deepEqual(castingAmount(20, 10, { ownMaterial: true, rateBasis: 'KG', rate: 35, materialRatePerKg: 200 }), { work: 350, material: 2000, total: 2350 });
  assert.equal(castingAmount(20, 0, { ownMaterial: true, rateBasis: 'PIECE', rate: 400, materialRatePerKg: 0 }).total, 8000);
});

test('the scarcest part limits how many can be made', () => {
  assert.equal(canMake([{ perUnit: 1, inStock: 9 }, { perUnit: 2, inStock: 7 }]), 3);
  assert.equal(canMake([{ perUnit: 1, inStock: -2 }]), 0);
  assert.equal(canMake([]), 0);
  assert.equal(canMake([{ perUnit: 0.5, inStock: 2 }]), 4);
  assert.equal(canMake([{ perUnit: 1, inStock: 5, counted: true }, { perUnit: 4, inStock: 0, counted: false }]), 5);
  assert.equal(canMake([{ perUnit: 1, inStock: 0, counted: false }]), null);
});

test('parts leave assembly in step with the pieces, and the last ones clear it', () => {
  const held = [{ rawMaterialId: null, castingMasterId: 'body', qty: 40 }, { rawMaterialId: 'wire', castingMasterId: null, qty: 10 }];
  assert.deepEqual(partsFor(held, 40, 15).map(part => part.qty), [15, 3.75]);
  assert.deepEqual(partsFor(held, 40, 40).map(part => part.qty), [40, 10]);
  assert.deepEqual(partsFor([], 5, 2), []);
  assert.throws(() => partsFor(held, 40, 41), /Only 40 in assembly/);
});

test('assembly can start with one casting ready, and the short parts are taken at the finish', () => {
  const parts = [{ type: 'CASTING', perUnit: 1, inStock: 40 }, { type: 'CASTING', perUnit: 1, inStock: 10 }, { type: 'RAW', perUnit: 2, inStock: 900 }];
  assert.equal(canStart(parts), 40);
  assert.equal(canStart([{ type: 'CASTING', perUnit: 1, inStock: 0 }, { type: 'RAW', perUnit: 1, inStock: 900 }]), 0);
  assert.equal(canStart([{ type: 'RAW', perUnit: 2, inStock: 9 }]), 4);
  assert.equal(canStart([{ type: 'CASTING', perUnit: 1, inStock: 0, counted: false }]), null);
  assert.equal(canStart([]), 0);
  assert.equal(canFinish(40, [{ perUnit: 1, held: 40, inStock: 0 }, { perUnit: 1, held: 10, inStock: 5 }]), 15);
  assert.equal(canFinish(40, [{ perUnit: 1, held: 40, inStock: 0 }]), 40);
  assert.equal(canFinish(40, [{ perUnit: 1, held: 0, inStock: -3 }]), 0);
  const body = { rawMaterialId: null, castingMasterId: 'body' }, ring = { rawMaterialId: null, castingMasterId: 'ring' };
  const held = [{ ...body, qty: 40 }, { ...ring, qty: 10 }], needed = [{ ...body, perUnit: 1 }, { ...ring, perUnit: 1 }];
  assert.deepEqual(partsLeaving(held, needed, 40, 15, true), { table: [{ ...body, qty: 15 }, { ...ring, qty: 10 }], stock: [{ ...ring, qty: 5 }] });
  assert.deepEqual(partsLeaving(held, needed, 40, 5, false), { table: [{ ...body, qty: 5 }], stock: [] });
  assert.deepEqual(partsLeaving(held, needed, 40, 35, false), { table: [{ ...body, qty: 35 }, { ...ring, qty: 5 }], stock: [] });
  assert.deepEqual(partsLeaving(held, needed, 40, 40, false), { table: held, stock: [] });
  assert.throws(() => partsLeaving(held, needed, 40, 41, true), /Only 40 in assembly/);
});

test('a monthly statement adds up to the closing balance and leaves out undone entries', () => {
  const { makerStatement } = load('src/lib/shopfloor/statement');
  const move = extra => ({ castingMasterId: null, castingMaster: null, qty: 0, weightKg: null, accountKg: 0, ownMaterial: false, rateBasis: null, rate: null, materialRatePerKg: null, amount: 0, ...extra });
  const casting = extra => move({ castingMasterId: 'c', castingMaster: { castingItemName: 'Cover' }, rateBasis: 'KG', rate: 40, ...extra });
  const entry = (kind, day, moves, undoneAt = null) => ({ kind, date: new Date(`2026-12-${day}T12:00:00+05:30`), undoneAt, moves });
  const start = new Date('2026-12-05T00:00:00+05:30'), end = new Date('2026-12-28T00:00:00+05:30');
  const result = makerStatement([
    entry('METAL_GIVEN', '01', [move({ qty: 100, weightKg: 100, accountKg: 97 })]),
    entry('METAL_GIVEN', '10', [move({ qty: 100, weightKg: 100, accountKg: 95 })]),
    entry('METAL_RETURNED', '11', [move({ qty: 10, weightKg: 10, accountKg: -9.5 })]),
    entry('CASTINGS_IN', '12', [casting({ qty: 20, weightKg: 30, accountKg: -30, amount: 1200 })]),
    entry('CASTINGS_IN', '13', [casting({ qty: 20, weightKg: 30, accountKg: -30, amount: 1200 })], new Date()),
    entry('REJECT', '14', [casting({ qty: 2, weightKg: 3, accountKg: 3, amount: -120 })]),
    entry('BALANCE_SET', '29', [move({ accountKg: -5 })]),
  ], start, end);
  assert.deepEqual([result.opening, result.given, result.jalan, result.returned, result.received, result.rejected, result.closing], [97, 100, 4.5, 10, 30, 3, 155.5]);
  assert.equal(result.balance, 150.5);
  assert.equal(result.total, 1080);
  assert.deepEqual(result.lines.map(line => [line.rejected, line.qty, line.amount]), [[false, 20, 1200], [true, 2, -120]]);
});

test('a worker finishes their own pieces first, then ready ones, and never those in another section', () => {
  const cells = [
    { place: 'NEW', work: null, qty: 40 }, { place: 'NEW', work: 'DRILLING', qty: 60 }, { place: 'NEW', work: 'MACHINING', qty: 9 },
    { place: 'MACHINED', work: 'MACHINING', qty: 10 }, { place: 'DRILLED', work: 'DRILLING', qty: 7 }, { place: 'STOCK', work: null, qty: 5 }, { place: 'ASSEMBLY', work: null, qty: 3 },
  ];
  const mine = cellsFor('DRILLING', all, cells);
  assert.deepEqual(mine.map((cell) => [cell.place, cell.work, cell.qty, cell.mine]), [['NEW', 'DRILLING', 60, true], ['MACHINED', 'MACHINING', 10, false], ['NEW', null, 40, false]]);
  assert.deepEqual(takeFrom(mine, 65).map((cell) => cell.qty), [60, 5]);
  assert.deepEqual(takeFrom(mine, 110).map((cell) => cell.qty), [60, 10, 40]);
  assert.deepEqual(cellsFor('PAINTING', { ...all, needsPainting: false }, [{ place: 'NEW', work: null, qty: 4 }]), []);
});

test('finished pieces can be sent only where they still have work', () => {
  const { sendOptions } = load('src/lib/shopfloor/rules');
  assert.deepEqual(sendOptions([{ place: 'MACHINED', qty: 30 }], 'MACHINING', all), [{ to: 'DRILLING', qty: 30 }, { to: 'PAINTING', qty: 30 }]);
  assert.deepEqual(sendOptions([{ place: 'PAINT', qty: 20 }, { place: 'DRILLED', qty: 5 }], 'DRILLING', all), [{ to: 'MACHINING', qty: 5 }, { to: 'PAINTING', qty: 25 }]);
  assert.deepEqual(sendOptions([{ place: 'MACHINED', qty: 30 }], 'MACHINING', { ...all, needsPainting: false }), [{ to: 'DRILLING', qty: 30 }]);
  assert.deepEqual(sendOptions([{ place: 'STOCK', qty: 30 }], 'PAINTING', all), []);
});

test('pieces that wait are listed even when the worker already has some of the same casting', () => {
  const { pilesFor, pileCells } = load('src/lib/shopfloor/rules');
  const cells = [{ place: 'NEW', work: 'MACHINING', qty: 20 }, { place: 'NEW', work: null, qty: 30 }, { place: 'DRILLED_PAINTED', work: 'PAINTING', qty: 12 }, { place: 'NEW', work: 'DRILLING', qty: 7 }];
  assert.deepEqual(pilesFor('MACHINING', all, cells), [
    { place: 'NEW', mine: true, qty: 20, max: 50, done: [], first: [] },
    { place: 'DRILLED_PAINTED', mine: false, qty: 12, max: 12, done: ['DRILLING', 'PAINTING'], first: [] },
    { place: 'NEW', mine: false, qty: 30, max: 30, done: [], first: [] },
  ]);
  const taken = (pile, qty) => takeFrom(pileCells('MACHINING', all, cells, pile), qty).map((cell) => [cell.place, cell.work, cell.qty]);
  // Reporting new pieces never uses up the drilled and painted ones, or the ones sent to this worker.
  assert.deepEqual(taken({ place: 'NEW', mine: false }, 30), [['NEW', null, 30]]);
  assert.deepEqual(taken({ place: 'NEW', mine: true }, 25), [['NEW', 'MACHINING', 20], ['NEW', null, 5]]);
  assert.deepEqual(taken({ place: 'DRILLED_PAINTED', mine: false }, 12), [['DRILLED_PAINTED', 'PAINTING', 12]]);
});

test('a casting machined last is drilled and painted first, but can still be entered in any order', () => {
  const { neededSteps, pilesFor, sendOptions } = load('src/lib/shopfloor/rules');
  const last = { ...all, machiningLast: true };
  assert.deepEqual(neededSteps(last), ['DRILLING', 'PAINTING', 'MACHINING']);
  const first = (place) => pilesFor('MACHINING', last, [{ place, work: null, qty: 5 }])[0].first;
  assert.deepEqual([first('NEW'), first('DRILLED'), first('DRILLED_PAINTED')], [['DRILLING', 'PAINTING'], ['PAINTING'], []]);
  assert.deepEqual(pilesFor('DRILLING', last, [{ place: 'NEW', work: null, qty: 5 }])[0].first, []);
  assert.deepEqual(sendOptions([{ place: 'DRILLED', qty: 5 }], 'DRILLING', last).map((row) => row.to), ['PAINTING', 'MACHINING']);
  assert.equal(nextPlace('NEW', 'MACHINING', last), 'MACHINED');
  assert.equal(nextPlace('DRILLED_PAINTED', 'MACHINING', last), 'STOCK');
});

test('the order of work is kept next to the description and the Hindi name', () => {
  const { isMachiningLast, withMachiningLast } = load('src/lib/shopfloor/workOrder');
  const { hindiName, withHindi } = load('src/lib/shopfloor/hindiName');
  const casting = { castingItemName: 'Control Body', description: 'Use new pattern' };
  const description = withMachiningLast(withHindi(casting, 'डब्बा'), true);
  assert.equal(description, 'Use new pattern\nHindi name: डब्बा\nWork order: machining last');
  assert.equal(isMachiningLast(description), true);
  assert.equal(hindiName({ ...casting, description }), 'डब्बा');
  assert.equal(withMachiningLast(withHindi({ ...casting, description }, 'डब्बा'), true), 'Use new pattern\nHindi name: डब्बा\nWork order: machining last');
  assert.equal(withMachiningLast(description, false), 'Use new pattern\nHindi name: डब्बा');
  assert.equal(withMachiningLast(null, false), null);
  assert.equal(isMachiningLast(null), false);
});

test('castings get a Hindi name by themselves, and the office can type another', () => {
  const { hindiName, toHindi, withHindi } = load('src/lib/shopfloor/hindiName');
  assert.equal(toHindi('Small Flood Light Body'), 'स्मॉल फ्लड लाइट बॉडी');
  assert.equal(toHindi('BIG CONTROL COVERS'), 'बिग कंट्रोल कवर');
  assert.equal(toHindi('200 X 250 MCB Box'), '200 x 250 एमसीबी बॉक्स');
  assert.equal(toHindi('FLP Light 45W / LED'), 'एफएलपी लाइट 45 वॉट / एलईडी');
  // A word that is not known stays as it is.
  assert.equal(toHindi('Qwerty Body'), 'Qwerty बॉडी');
  const casting = { castingItemName: 'Control Body', description: 'Use new pattern\nsecond line' };
  const description = withHindi(casting, ' कंट्रोल  डब्बा ');
  assert.equal(description, 'Use new pattern\nsecond line\nHindi name: कंट्रोल डब्बा');
  assert.equal(hindiName({ ...casting, description }), 'कंट्रोल डब्बा');
  assert.equal(withHindi({ ...casting, description }, 'कंट्रोल बॉडी'), casting.description);
  assert.equal(withHindi({ castingItemName: 'Control Body', description: null }, ''), null);
});

test('worker history groups work by Indian day and adds the same work together', () => {
  const { dayWords, groupDays, isMonth, monthRange, monthWords } = load('src/lib/shopfloor/history');
  const entry = (at, key, qty, section = 'MACHINING', bad = false) => ({ at: new Date(at), key, qty, section, bad, name: key, hindi: key, photoUrl: null });
  const days = groupDays([entry('2026-12-31T18:45:00Z', 'a', 11), entry('2026-12-31T18:15:00Z', 'b', 7), entry('2026-12-31T09:00:00Z', 'a', 5), entry('2026-12-31T08:00:00Z', 'a', 20), entry('2026-12-31T07:00:00Z', 'a', 2, 'DRILLING'), entry('2026-12-31T06:00:00Z', 'a', 3, 'MACHINING', true)]);
  assert.deepEqual(days.map(({ date, total, bad, items }) => [date, total, bad, items.map((item) => [item.key, item.section, item.qty])]), [
    ['2027-01-01', 11, 0, [['a', 'MACHINING', 11]]],
    ['2026-12-31', 34, 3, [['b', 'MACHINING', 7], ['a', 'MACHINING', 25], ['a', 'DRILLING', 2], ['a', 'MACHINING', 3]]],
  ]);
  assert.deepEqual(Object.values(monthRange('2026-12')).map((date) => date.toISOString()), ['2026-11-30T18:30:00.000Z', '2026-12-31T18:30:00.000Z']);
  assert.deepEqual(['2026-12', '2026-13', '', null, ['2026-12']].map(isMonth), [true, false, false, false, false]);
  assert.deepEqual([...dayWords('2027-01-02')], ['शनिवार, 2 जनवरी', 'Saturday, 2 January']);
  assert.deepEqual([...monthWords('2027-01')], ['जनवरी 2027', 'January 2027']);
});

test('shares of a weight or an amount always add up', () => {
  const { kg, money, shareOut } = load('src/lib/shopfloor/rules');
  assert.deepEqual([...shareOut(10, [1, 1, 1], kg)], [3.333, 3.333, 3.334]);
  assert.deepEqual([...shareOut(100, [2, 1], money)], [66.67, 33.33]);
  assert.deepEqual([...shareOut(0, [2, 1], kg)], [0, 0]);
  assert.deepEqual([...shareOut(4.5, [7], kg)], [4.5]);
});

test('a reported reject waits for the office, and its scrap metal is not counted as pieces', () => {
  const { describeEntry } = load('src/lib/shopfloor/book');
  const { REJECT_WAITING } = load('src/lib/shopfloor/rules');
  const move = (qty, more) => ({ qty, castingMasterId: 'c', castingMaster: { castingItemName: 'Body' }, rawMaterial: null, fromPlace: 'NEW', fromWork: 'MACHINING', toPlace: null, toWork: null, reason: 'Crack', ...more });
  const entry = { kind: 'REJECT', maker: null, notes: REJECT_WAITING, workerName: 'Ramesh', billNo: null, moves: [move(3), move(2, { fromWork: null })] };
  assert.equal(describeEntry(entry).title, '5 bad Body reported');
  const scrap = move(7.5, { castingMasterId: null, castingMaster: null, rawMaterial: { companyItemName: 'Scrap' }, fromPlace: null, toPlace: 'STOCK' });
  assert.equal(describeEntry({ ...entry, notes: null, moves: [...entry.moves, scrap] }).title, '5 bad Body spoiled in shop');
  assert.equal(describeEntry({ ...entry, notes: null, maker: { name: 'Foundry A' } }).title, '5 bad Body sent back to Foundry A');
});
