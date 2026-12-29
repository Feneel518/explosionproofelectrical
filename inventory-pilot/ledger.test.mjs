import assert from "node:assert/strict";
import test from "node:test";
import { openPilot, seedDemo } from "./server.mjs";

const date = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format();

function setup(t) {
  const pilot = openPilot(":memory:");
  t.after(() => pilot.db.close());
  let sequence = 0;
  const post = (type, data, version) => pilot.post("trial", {
    type, data, date, requestId: "test-" + ++sequence,
    ...(version === undefined ? {} : { version }),
  });
  return { pilot, post, view: () => pilot.view("trial") };
}

test("the demo matches the walkthrough and never seeds the trial", t => {
  const { pilot, view } = setup(t);
  seedDemo(pilot);
  seedDemo(pilot);
  assert.equal(view().stock.length, 0);
  const demo = pilot.view("demo");
  const balance = (code, stage = "") => demo.stock.filter(row => row.stage === stage && row.item === demo.items.find(item => item.code === code).id)
    .reduce((total, row) => total + row.qty / 1000, 0);
  assert.equal(demo.orders[0].lines[0].received / 1000, 992);
  assert.equal(balance("AL-INGOT"), 492);
  assert.equal(balance("AL-SCRAP"), 25);
  assert.equal(balance("CAST-PB", "Raw"), 780);
  assert.equal(balance("CAST-PB", "Painted"), 5);
  assert.equal(balance("PB-FIT"), 30);
  assert.equal(balance("SS-FIT"), 30);
  assert.equal(balance("RS-FIT"), 20);
  assert.equal(balance("SCR-M4"), 240);
});

test("partial receipts hold the outstanding metal and segregate rejects and rework", t => {
  const { post, view } = setup(t);
  const store = post("location", { name: "Warehouse", type: "Store" });
  const vendor = post("location", { name: "Die maker", type: "Die holder" });
  const processor = post("location", { name: "Drilling vendor", type: "Processing vendor" });
  const ingot = post("item", { name: "Alloy A", code: "AA", type: "Ingot", jalan: 3 });
  const cast = post("item", { name: "Body", code: "BDY", type: "Casting", route: ["Drilled", "Painted"] });
  const po = post("po", { supplier: "Example", lines: [{ item: ingot, qty: "100.000" }] });
  const grn = post("grn", { order: po, location: store, lines: [{ line: "1", qty: "99.900" }] });
  const job = post("castIssue", { item: ingot, location: store, destination: vendor, lot: grn + "/1", qty: 50 });
  const first = post("castReceive", { job, location: store, lines: [{ item: cast, qty: 16, weight: 20 }] });
  assert.equal(view().jobs[0].remaining, 30_000);
  assert.equal(view().stock.find(row => row.custody === job).qty, 30_000);
  const received = { job, location: store, lines: [{ item: cast, qty: 20, weight: "27.545" }], returned: "1.500", loss: "0.955", close: true };
  const version = view().version;
  assert.throws(() => post("castReceive", { ...received, loss: "0.954" }), /full remaining weight/);
  assert.equal(view().version, version);
  post("castReceive", received);
  assert.equal(view().jobs[0].remaining, 0);
  assert.equal(view().jobs[0].returned, 1_500);
  assert.equal(view().stock.some(row => row.custody === job), false);
  const process = post("processIssue", { item: cast, location: store, destination: processor, stage: "Raw", lot: first + "/1", qty: 10 });
  post("processReceive", { job: process, location: store, accepted: 5, rejected: 1, rework: 2 });
  assert.equal(view().processes[0].next, "Drilled");
  assert.equal(view().processes[0].remaining, 2_000);
  assert.equal(view().stock.find(row => row.stage === "Quarantine").qty, 1_000);
  assert.equal(view().stock.find(row => row.custody === process).qty, 2_000);
  assert.equal(view().stock.find(row => row.stage === "Drilled").lot, first + "/1");
  assert.throws(() => post("dispatch", { location: store, customer: "Customer", lines: [{ item: cast, stage: "Quarantine", qty: 1 }] }), /stage/);
});

test("a mixed dispatch posts atomically, accepts one retry, and keeps a reversal audit", t => {
  const { pilot, post, view } = setup(t);
  const store = post("location", { name: "Warehouse", type: "Store" });
  const cast = post("item", { name: "Body", code: "BODY", type: "Casting" });
  const fitting = post("item", { name: "Switch", code: "SW", type: "Fitting" });
  post("bom", { item: fitting, lines: [{ item: cast, stage: "Painted", qty: 1 }] });
  const opening = post("opening", { location: store, lines: [{ item: cast, stage: "Painted", qty: 4 }] });
  const dispatch = { location: store, customer: "Customer", lines: [
    { item: fitting, make: true, qty: 3 }, { item: cast, stage: "Painted", qty: 1 },
  ] };
  assert.throws(() => post("dispatch", { ...dispatch, lines: [...dispatch.lines, { item: fitting, qty: 1 }] }), /available/);
  assert.equal(view().stock[0].qty, 4_000);
  const request = { type: "dispatch", data: dispatch, date, version: view().version, requestId: "dispatch-retry" };
  const id = pilot.post("trial", request);
  assert.equal(pilot.post("trial", request), id);
  assert.throws(() => post("reverse", { target: opening, reason: "Earlier entry" }), /latest posting/);
  assert.throws(() => post("adjust", { item: cast, location: store }, request.version), /workspace changed/);
  assert.equal(view().stock.length, 0);
  post("reverse", { target: id, reason: "Wrong dispatch" });
  const reversed = view();
  assert.equal(reversed.stock[0].qty, 4_000);
  const original = reversed.history.find(row => row.id === id);
  assert.ok(original.reversed);
  assert.deepEqual(reversed.history[0].movements.map(move => move.delta), original.movements.map(move => -move.delta).reverse());
});
