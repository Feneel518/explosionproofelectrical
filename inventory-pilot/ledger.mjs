export const stages = ["Raw", "Machined", "Drilled", "Ground", "Painted"];
export const locationTypes = ["Store", "Own foundry", "Job-work foundry", "Die holder", "Processing department", "Processing vendor"];
export const types = ["Ingot", "Casting", "Component", "Fitting", "Scrap"];
export const processNames = ["", "Machining", "Drilling", "Grinding", "Painting"];

export class InputError extends Error {}

function check(condition, message) {
  if (!condition) throw new InputError(message);
}

function label(value, field, required = true) {
  check(typeof value === "string" || (!required && value == null), "Enter " + field + ".");
  const clean = value?.trim() || "";
  check((!required || clean.length) && clean.length <= 180, "Enter " + field + " (up to 180 characters).");
  return clean;
}

function day(value) {
  check(typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value), "Enter a valid posting date.");
  const when = new Date(value + "T00:00:00Z");
  check(Number.isFinite(+when) && when.toISOString().slice(0, 10) === value, "Enter a valid posting date.");
  return value;
}

// Use integers internally so that several partial receipts can close to an exact balance.
function quantity(value, unit, allowZero = false) {
  const raw = String(value ?? "").trim();
  const pattern = unit === "pcs" ? /^\d{1,9}$/ : /^\d{1,9}(\.\d{1,3})?$/;
  const number = Math.round(Number(raw) * 1000);
  check(pattern.test(raw) && (number > 0 || allowZero), "Enter a valid quantity in " + unit + (allowZero ? " (zero is allowed)." : "."));
  return number;
}

function entries(lines, field, limit = 100) {
  check(Array.isArray(lines) && lines.length > 0 && lines.length <= limit, "Enter " + field + " (up to " + limit + " rows).");
  check(lines.every(line => line && typeof line === "object" && !Array.isArray(line)), "Check " + field + ".");
  return lines;
}

const rate = value => {
  const result = quantity(value, "%", true);
  check(result <= 100000, "Jalan must be between 0% and 100%.");
  return result;
};

const displayQty = (amount, unit) => (amount / 1000).toLocaleString("en-IN", { maximumFractionDigits: 3 }) + " " + unit;
const key = (...parts) => JSON.stringify(parts);

export function project(events) {
  const state = {
    items: new Map(), locations: new Map(), stock: new Map(), orders: new Map(),
    jobs: new Map(), processes: new Map(), boms: new Map(), history: [],
  };
  const reversed = new Set(events.filter(event => event.type === "reverse").map(event => event.data.target));
  const reversals = new Map(events.filter(event => event.type === "reverse").map(event => [event.data.target, event]));
  for (const event of events) {
    if (event.type === "reverse" || reversed.has(event.id)) continue;
    apply(state, event);
  }
  const records = new Map(state.history.map(record => [record.id, record]));
  state.history = events.map(event => records.get(event.id) ?? {
    ...event,
    description: event.type === "reverse" ? "Reversed " + event.data.target : reversals.get(event.id)?.reversal?.description ?? "Reversed entry",
    reversed: reversed.has(event.id),
    movements: event.type === "reverse" ? (event.reversal?.movements ?? []).slice().reverse().map(move => ({ ...move, delta: -move.delta })) : reversals.get(event.id)?.reversal?.movements ?? [],
  });
  state.nextReversal = events.findLast(event => event.type !== "reverse" && event.id !== "LOC-0001" && !reversed.has(event.id))?.id ?? null;
  return state;
}

export function snapshot(state) {
  return {
    items: [...state.items.values()], locations: [...state.locations.values()],
    stock: [...state.stock.values()].filter(row => row.qty > 0),
    orders: [...state.orders.values()].reverse(), jobs: [...state.jobs.values()].reverse(),
    processes: [...state.processes.values()].reverse(), boms: [...state.boms.values()],
    history: state.history.slice().reverse(), nextReversal: state.nextReversal,
  };
}

export function apply(state, event) {
  const { type, data: d, id, date } = event;
  day(date);
  check(d && typeof d === "object" && !Array.isArray(d), "Enter the details for this entry.");
  const movements = [];
  let description;
  const item = id => {
    const result = state.items.get(id);
    check(result, "Select an item from the catalog.");
    return result;
  };
  const location = (id, allowed = locationTypes) => {
    const result = state.locations.get(id);
    check(result && allowed.includes(result.type), "Select a location for this operation.");
    return result;
  };
  const store = loc => location(loc, ["Store"]);
  const locateStage = (product, stage, quarantine = false) => {
    const valid = product.type === "Casting" ? product.route : [""];
    check(valid.includes(stage) || (quarantine && stage === "Quarantine"), "Select a stage on this item's route.");
    return stage;
  };
  const ref = () => label(d.ref, "document reference", false);
  function move(product, loc, stage, lot, delta, custody = "") {
    if (!delta) return;
    const position = key(product.id, loc.id, stage, lot, custody);
    const previous = state.stock.get(position);
    check((previous?.qty ?? 0) + delta >= 0, "Insufficient " + product.name + " stock at " + loc.name + " for lot " + lot + ".");
    const row = { item: product.id, location: loc.id, stage, lot, custody, qty: (previous?.qty ?? 0) + delta };
    state.stock.set(position, row);
    movements.push({ ...row, delta, name: product.name, place: loc.name, unit: product.unit });
  }
  function allocate(product, loc, stage, amount, lot) {
    const positions = [...state.stock.values()].filter(row =>
      row.item === product.id && row.location === loc.id && row.stage === stage && !row.custody &&
      row.qty > 0 && (!lot || row.lot === lot)
    );
    const balance = positions.reduce((total, row) => total + row.qty, 0);
    check(balance >= amount, product.name + " has " + displayQty(balance, product.unit) + " available at " + loc.name + (stage ? " (" + stage + ")" : "") + ".");
    const used = [];
    for (const position of positions) {
      const take = Math.min(position.qty, amount);
      move(product, loc, stage, position.lot, -take);
      used.push({ lot: position.lot, qty: take });
      amount -= take;
      if (!amount) break;
    }
    return used;
  }
  function addItem(row, itemId) {
    const name = label(row.name, "item name");
    const code = label(row.code, "item code");
    check(types.includes(row.type), "Select an item type.");
    check(!state.items.has(itemId) && ![...state.items.values()].some(value => value.code.toLowerCase() === code.toLowerCase()), "Item code " + code + " is already in use.");
    const unit = ["Casting", "Fitting"].includes(row.type) ? "pcs" : ["Ingot", "Scrap"].includes(row.type) ? "kg" : label(row.unit, "unit");
    check(unit.length <= 24, "Use a unit abbreviation of up to 24 characters.");
    check(row.route === undefined || Array.isArray(row.route), "Use an array of casting stages.");
    const route = row.type === "Casting" ? ["Raw", ...stages.slice(1).filter(stage => (row.route ?? stages).includes(stage))] : [""];
    state.items.set(itemId, { id: itemId, name, code, type: row.type, unit, route, jalan: row.type === "Ingot" ? rate(row.jalan ?? 0) : 0 });
    return name;
  }
  function addLocation(row, locationId) {
    const name = label(row.name, "location name");
    check(locationTypes.includes(row.type), "Select a location type.");
    check(!state.locations.has(locationId) && ![...state.locations.values()].some(value => value.name.toLowerCase() === name.toLowerCase()), "Location " + name + " already exists.");
    state.locations.set(locationId, { id: locationId, name, type: row.type });
    return name;
  }
  function saveBom(row, needsReview = false) {
    const fitting = item(row.item);
    check(fitting.type === "Fitting", "Select a finished fitting.");
    const components = new Map();
    for (const line of entries(row.lines, "BOM components")) {
      const component = item(line.item);
      check(["Casting", "Component", "Ingot"].includes(component.type), "Choose a casting or raw material for the BOM.");
      const stage = locateStage(component, line.stage || "");
      const amount = quantity(line.qty, component.unit);
      const componentKey = key(component.id, stage);
      const previous = components.get(componentKey);
      components.set(componentKey, { item: component.id, stage, qty: (previous?.qty ?? 0) + amount });
    }
    const revision = (state.boms.get(fitting.id)?.revision ?? 0) + 1;
    state.boms.set(fitting.id, { item: fitting.id, revision, needsReview, lines: [...components.values()] });
    return fitting;
  }
  function orderFor(orderId) {
    const order = state.orders.get(orderId);
    check(order && !order.closed, "Select an open purchase order.");
    check(order.date <= date, "The posting date must be on or after the purchase order date.");
    return order;
  }

  switch (type) {
    case "item":
      description = "Added " + addItem(d, id);
      break;
    case "rate": {
      const ingot = item(d.item);
      check(ingot.type === "Ingot", "Select an ingot grade.");
      ingot.jalan = rate(d.jalan);
      description = "Updated expected jalan for " + ingot.name;
      break;
    }
    case "route": {
      const casting = item(d.item);
      check(casting.type === "Casting" && Array.isArray(d.route), "Select a casting and its processing operations.");
      const route = ["Raw", ...stages.slice(1).filter(stage => d.route.includes(stage))];
      check(![...state.processes.values()].some(job => job.item === casting.id && job.remaining), "Receive outstanding processing jobs before changing this route.");
      check(![...state.stock.values()].some(row => row.item === casting.id && row.qty > 0 && row.stage !== "Quarantine" && !route.includes(row.stage)), "Keep stages with stock on hand in this route.");
      check(![...state.boms.values()].some(bom => bom.lines.some(line => line.item === casting.id && !route.includes(line.stage))), "Update BOMs that use a stage before removing it from this route.");
      casting.route = route;
      description = "Updated processing route for " + casting.name;
      break;
    }
    case "location":
      description = "Added " + addLocation(d, id);
      break;
    case "bom": {
      const fitting = saveBom(d);
      description = "Saved BOM revision " + state.boms.get(fitting.id).revision + " for " + fitting.name;
      break;
    }
    case "catalog": {
      const rows = entries(d.items, "catalog items", 5000);
      for (const row of rows) addItem(row, "CAT:" + label(row.source, "catalog item ID"));
      if (d.boms?.length || (d.boms && !Array.isArray(d.boms))) {
        for (const row of entries(d.boms, "catalog BOMs", 5000)) saveBom(row, true);
      }
      description = "Imported " + rows.length + " catalog items";
      break;
    }
    case "opening": {
      const loc = store(d.location);
      for (const line of entries(d.lines, "opening balances")) {
        const product = item(line.item);
        move(product, loc, locateStage(product, line.stage || ""), id, quantity(line.qty, product.unit));
      }
      description = "Opening stock at " + loc.name;
      break;
    }
    case "po": {
      const supplier = label(d.supplier, "supplier name");
      const lines = entries(d.lines, "purchase order items").map((line, index) => {
        const product = item(line.item);
        return { id: String(index + 1), item: product.id,
          stage: locateStage(product, line.stage || ""), qty: quantity(line.qty, product.unit), received: 0 };
      });
      state.orders.set(id, { id, date, supplier, ref: ref(), lines, closed: false });
      description = "Purchase order for " + supplier;
      break;
    }
    case "grn": {
      const order = orderFor(d.order);
      const loc = store(d.location);
      const receiptLines = entries(d.lines, "actual receipt quantities");
      const lineIds = new Set();
      for (const received of receiptLines) {
        const line = order.lines.find(entry => entry.id === received.line);
        check(line && !lineIds.has(line.id), "Select each purchase order line once per GRN.");
        lineIds.add(line.id);
        const product = item(line.item);
        const actual = quantity(received.qty, product.unit);
        line.received += actual;
        if (line.received > line.qty) label(d.reason, "reason for the excess receipt");
        const actualWeight = label(String(received.weight ?? ""), "casting weight", false);
        if (actualWeight) check(product.type === "Casting" && quantity(actualWeight, "kg") > 0, "Enter an actual casting weight in kg.");
        move(product, loc, line.stage, id + "/" + line.id, actual);
      }
      description = "GRN for " + order.id + " from " + order.supplier;
      break;
    }
    case "closePo": {
      const order = orderFor(d.order);
      label(d.reason, "reason for closing the order");
      order.closed = true;
      description = "Closed " + order.id;
      break;
    }
    case "castIssue": {
      const ingot = item(d.item);
      check(ingot.type === "Ingot", "Select an ingot grade.");
      const from = store(d.location);
      const to = location(d.destination, ["Own foundry", "Job-work foundry", "Die holder"]);
      const amount = quantity(d.qty, "kg");
      const lot = label(d.lot, "ingot lot");
      allocate(ingot, from, "", amount, lot);
      move(ingot, to, "", lot, amount, id);
      state.jobs.set(id, { id, ref: ref(), date, item: ingot.id, from: from.id, location: to.id, lot, qty: amount, remaining: amount,
        jalan: ingot.jalan, acceptedWeight: 0, scrapWeight: 0, returned: 0, actualLoss: 0, receipts: 0 });
      description = "Ingot issued to " + to.name;
      break;
    }
    case "castReceive": {
      const job = state.jobs.get(d.job);
      check(job?.remaining > 0, "Select a casting job with metal outstanding.");
      check(job.date <= date, "The receipt date must be on or after the issue date.");
      const ingot = item(job.item);
      const foundry = location(job.location);
      const loc = store(d.location);
      let acceptedWeight = 0;
      const lines = d.lines ?? [];
      check(Array.isArray(lines), "Enter the accepted casting output lines.");
      if (lines.length) {
        for (const [index, line] of entries(lines, "casting outputs").entries()) {
          const casting = item(line.item);
          check(casting.type === "Casting", "Select an accepted casting type.");
          acceptedWeight += quantity(line.weight, "kg");
          move(casting, loc, "Raw", id + "/" + (index + 1), quantity(line.qty, "pcs"));
        }
      }
      const scrapWeight = quantity(d.scrap || "0", "kg", true);
      const returned = quantity(d.returned || "0", "kg", true);
      const actualLoss = quantity(d.loss || "0", "kg", true);
      const accounted = acceptedWeight + scrapWeight + returned + actualLoss;
      check(accounted > 0 && accounted <= job.remaining, "Account for a positive weight up to " + displayQty(job.remaining, "kg") + " remaining on the job.");
      if (d.close === true) check(accounted === job.remaining, "Account for the full remaining weight before closing the job.");
      move(ingot, foundry, "", job.lot, -accounted, job.id);
      move(ingot, loc, "", job.lot, returned);
      if (scrapWeight) {
        const scrap = item(d.scrapItem);
        check(scrap.type === "Scrap", "Select the recoverable scrap item.");
        move(scrap, d.keepScrap === true ? foundry : loc, "", id, scrapWeight);
      }
      job.remaining -= accounted;
      job.acceptedWeight += acceptedWeight;
      job.scrapWeight += scrapWeight;
      job.returned += returned;
      job.actualLoss += actualLoss;
      job.receipts++;
      description = "Casting receipt for " + job.id + " · " + displayQty(accounted, "kg") + " accounted";
      break;
    }
    case "processIssue": {
      const casting = item(d.item);
      check(casting.type === "Casting", "Select a casting.");
      const from = store(d.location);
      const to = location(d.destination, ["Processing department", "Processing vendor"]);
      const stage = locateStage(casting, d.stage);
      const next = casting.route[casting.route.indexOf(stage) + 1];
      check(next, "This casting is already at the last stage on its route.");
      const amount = quantity(d.qty, "pcs");
      const lot = label(d.lot, "casting lot");
      allocate(casting, from, stage, amount, lot);
      move(casting, to, stage, lot, amount, id);
      const operation = processNames[stages.indexOf(next)];
      state.processes.set(id, { id, date, ref: ref(), item: casting.id, location: to.id, from: from.id, stage, next, operation, lot, qty: amount, remaining: amount, accepted: 0, rejected: 0, rework: 0 });
      description = "Sent " + casting.name + " for " + operation.toLowerCase();
      break;
    }
    case "processReceive": {
      const job = state.processes.get(d.job);
      check(job?.remaining > 0, "Select a processing job with pieces outstanding.");
      check(job.date <= date, "The receipt date must be on or after the issue date.");
      const casting = item(job.item);
      const loc = store(d.location);
      const accepted = quantity(d.accepted || "0", "pcs", true);
      const rejected = quantity(d.rejected || "0", "pcs", true);
      const rework = quantity(d.rework || "0", "pcs", true);
      const amount = accepted + rejected + rework;
      check(amount > 0 && amount <= job.remaining, "Enter up to " + displayQty(job.remaining, "pcs") + " outstanding across accepted, rejected, and rework.");
      move(casting, location(job.location), job.stage, job.lot, -amount, job.id);
      move(casting, loc, job.next, job.lot, accepted);
      move(casting, loc, job.stage, job.lot, rework);
      move(casting, loc, "Quarantine", job.lot, rejected);
      job.remaining -= amount;
      job.accepted += accepted;
      job.rejected += rejected;
      job.rework += rework;
      description = job.operation + " receipt for " + job.id;
      break;
    }
    case "transfer": {
      const product = item(d.item);
      const from = location(d.location);
      const to = store(d.destination);
      check(from.id !== to.id, "Choose a different destination store.");
      check(from.type === "Store" || product.type === "Scrap", "Post a job receipt to move stock still held against a job.");
      const stage = locateStage(product, d.stage || "", product.type === "Casting");
      const lot = label(d.lot, "source lot");
      const amount = quantity(d.qty, product.unit);
      allocate(product, from, stage, amount, lot);
      move(product, to, stage, lot, amount);
      description = "Transferred " + product.name + " to " + to.name;
      break;
    }
    case "adjust": {
      const product = item(d.item);
      const loc = store(d.location);
      const stage = locateStage(product, d.stage || "", product.type === "Casting");
      const amount = quantity(d.qty, product.unit);
      label(d.reason, "adjustment reason");
      check(d.direction === "Add" || d.direction === "Deduct", "Choose whether to add or deduct stock.");
      if (d.direction === "Add") move(product, loc, stage, id, amount);
      else allocate(product, loc, stage, amount, d.lot || "");
      description = "Stock adjustment for " + product.name;
      break;
    }
    case "assemble":
    case "dispatch": {
      const loc = store(d.location);
      const lines = type === "assemble" ? [d] : entries(d.lines, "dispatch lines");
      for (const line of lines) {
        const product = item(line.item);
        const stage = locateStage(product, line.stage || "");
        const amount = quantity(line.qty, product.unit);
        if (type === "assemble" || line.make === true) {
          check(product.type === "Fitting", "Only a finished fitting can be assembled.");
          const bom = state.boms.get(product.id);
          check(bom && !bom.needsReview, "Save a reviewed BOM for " + product.name + " before assembling.");
          for (const input of bom.lines) {
            allocate(item(input.item), loc, input.stage, input.qty * (amount / 1000));
          }
          move(product, loc, "", id, amount);
          if (type === "dispatch") move(product, loc, "", id, -amount);
        } else {
          allocate(product, loc, stage, amount, line.lot || "");
        }
      }
      description = type === "assemble" ? "Assembled " + item(d.item).name : "Dispatched to " + label(d.customer, "customer or delivery reference");
      break;
    }
    default:
      throw new InputError("Choose a supported action.");
  }
  state.history.push({ ...event, description, movements });
}
