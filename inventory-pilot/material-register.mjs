import { InputError } from "./ledger.mjs";

const scale = 10000;
const entryTypes = ["inward", "scrap", "ladi", "reject", "adjustment", "invoice"];
export const indiaDate = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format();

function requireValue(condition, message) {
  if (!condition) throw new InputError(message);
}

function weight(value, allowZero = false) {
  const raw = String(value ?? "");
  requireValue(/^\d{1,7}(\.\d{1,4})?$/.test(raw) && (allowZero || Number(raw) > 0),
    "Enter a weight in kg with up to four decimal places" + (allowZero ? "." : " and greater than zero."));
  return Math.round(Number(raw) * scale);
}

function jalanRate(value) {
  const raw = String(value ?? "");
  requireValue(/^\d{1,3}(\.\d{1,2})?$/.test(raw) && Number(raw) <= 100,
    "Enter jalan between 0 and 100% with up to two decimal places.");
  return Math.round(Number(raw) * 100);
}

function text(value, label, required = false) {
  requireValue(value == null || typeof value === "string", "Enter " + label + ".");
  const trimmed = value?.trim() ?? "";
  requireValue(trimmed.length <= 180 && (!required || trimmed.length > 0), "Enter " + label + " (up to 180 characters).");
  return trimmed;
}

function signed(amount, side) {
  requireValue(side === "foundry-owes" || side === "we-owe", "Choose which side the weight goes to.");
  return side === "foundry-owes" ? amount : -amount;
}

export function openMaterialRegister(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS material_register_archive (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      digest TEXT NOT NULL,
      payload TEXT NOT NULL
    ) STRICT;
    CREATE TABLE IF NOT EXISTS material_register_entries (
      id INTEGER PRIMARY KEY,
      request_id TEXT NOT NULL UNIQUE,
      request TEXT NOT NULL,
      type TEXT NOT NULL,
      date TEXT NOT NULL,
      payload TEXT NOT NULL
    ) STRICT;
    CREATE UNIQUE INDEX IF NOT EXISTS material_register_one_opening
      ON material_register_entries (type) WHERE type = 'opening';
  `);
  const archive = db.prepare("SELECT digest, payload FROM material_register_archive WHERE id = 1");
  const insertArchive = db.prepare("INSERT INTO material_register_archive VALUES (1, ?, ?)");
  const opening = db.prepare("SELECT id, date, payload FROM material_register_entries WHERE type = 'opening'");
  const list = db.prepare("SELECT id, type, date, payload FROM material_register_entries WHERE type <> 'opening' ORDER BY date, id");
  const previousRequest = db.prepare("SELECT id, request FROM material_register_entries WHERE request_id = ?");
  const insert = db.prepare("INSERT INTO material_register_entries (request_id, request, type, date, payload) VALUES (?, ?, ?, ?, ?)");
  const unpack = row => ({ ...row, ...JSON.parse(row.payload), payload: undefined });
  function transaction(work) {
    db.exec("BEGIN IMMEDIATE");
    try {
      const result = work();
      db.exec("COMMIT");
      return result;
    } catch (error) {
      db.exec("ROLLBACK");
      throw error;
    }
  }
  function getArchive() {
    const row = archive.get();
    return row ? JSON.parse(row.payload) : null;
  }
  function view() {
    const source = getArchive();
    const first = opening.get();
    const startingPoint = first ? unpack(first) : null;
    let balance = startingPoint?.delta ?? null;
    const entries = list.all().map(row => {
      const entry = unpack(row);
      balance += entry.delta;
      return { ...entry, balance };
    });
    return { opening: startingPoint, entries, balance, archive: source?.summary ?? null, today: indiaDate() };
  }
  function post(request) {
    const { requestId, type, date } = request;
    requireValue(typeof requestId === "string" && /^[a-z0-9-]{8,80}$/i.test(requestId), "Refresh the register before saving.");
    const when = typeof date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(date) ? new Date(date + "T00:00:00Z") : null;
    requireValue(when && Number.isFinite(+when) && when.toISOString().slice(0, 10) === date && date <= indiaDate(),
      "Enter a valid date up to today.");
    requireValue(type === "opening" || entryTypes.includes(type), "Select an entry type.");
    const input = JSON.stringify(request);
    return transaction(() => {
      const existing = previousRequest.get(requestId);
      if (existing) {
        requireValue(existing.request === input, "This request already saved different details. Refresh the register.");
        return existing.id;
      }
      const first = opening.get();
      const ref = text(request.ref, "a document reference", type === "invoice");
      const note = text(request.note, "a reason for the entry", type === "adjustment" || type === "reject");
      let entry;
      if (type === "opening") {
        requireValue(!first, "An opening balance is already recorded. Use an adjustment to correct it.");
        const gross = weight(request.weight, true);
        const delta = gross === 0 ? 0 : signed(gross, request.side);
        entry = { account: text(request.account, "the foundry account name", true), ref, note, delta };
      } else {
        requireValue(first, "Confirm the opening balance before adding entries.");
        requireValue(date >= first.date, "Use a date on or after the opening date.");
        const gross = type === "invoice" && (request.weight == null || request.weight === "") ? null : weight(request.weight);
        const rate = ["scrap", "ladi"].includes(type) ? jalanRate(request.rate) : null;
        const loss = rate === null ? 0 : Math.round(gross * rate / scale);
        const credit = type === "scrap" || type === "ladi" ? gross - loss : 0;
        const delta = type === "invoice" ? 0 : type === "inward" || type === "reject" ? -gross
          : type === "adjustment" ? signed(gross, request.side) : credit;
        entry = { gross, rate, loss, credit, delta, ref, note };
      }
      return Number(insert.run(requestId, input, type, date, JSON.stringify(entry)).lastInsertRowid);
    });
  }
  function importArchive(digest, source) {
    return transaction(() => {
      const existing = archive.get();
      if (existing?.digest === digest) return false;
      requireValue(!existing, "This database already contains a different workbook archive.");
      insertArchive.run(digest, JSON.stringify(source));
      return true;
    });
  }
  return { view, post, getArchive, importArchive };
}
