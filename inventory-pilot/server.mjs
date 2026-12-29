import { DatabaseSync, backup } from "node:sqlite";
import { createServer } from "node:http";
import { mkdir, readFile, mkdtemp, rm, rmdir } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { apply, InputError, project, snapshot } from "./ledger.mjs";
import { openMaterialRegister } from "./material-register.mjs";

const here = dirname(fileURLToPath(import.meta.url));
export const pilotDatabasePath = () => process.env.PILOT_DB ? resolve(process.env.PILOT_DB) : join(here, ".data", "inventory.sqlite");
const prefixes = {
  item: "ITEM", rate: "RATE", route: "ROUTE", location: "LOC", catalog: "CAT", bom: "BOM", opening: "OPEN",
  po: "PO", grn: "GRN", closePo: "CLOSE", castIssue: "CJ", castReceive: "CR", processIssue: "PJ",
  processReceive: "PR", transfer: "TR", adjust: "ADJ", assemble: "ASM", dispatch: "DC", reverse: "REV",
};
const dateInIndia = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format();
const originFor = port => "http://127.0.0.1:" + port;

export function openPilot(filename) {
  const db = new DatabaseSync(filename);
  db.exec(
    "PRAGMA busy_timeout = 5000; PRAGMA journal_mode = WAL; PRAGMA synchronous = FULL;" +
    "CREATE TABLE IF NOT EXISTS journal (" +
    "workspace TEXT NOT NULL, seq INTEGER NOT NULL, request_id TEXT NOT NULL, event TEXT NOT NULL," +
    "PRIMARY KEY(workspace, seq), UNIQUE(workspace, request_id)) STRICT;",
  );
  const list = db.prepare("SELECT event FROM journal WHERE workspace = ? ORDER BY seq");
  const byRequest = db.prepare("SELECT event FROM journal WHERE workspace = ? AND request_id = ?");
  const insert = db.prepare("INSERT INTO journal (workspace, seq, request_id, event) VALUES (?, ?, ?, ?)");

  const eventsFor = workspace => list.all(workspace).map(row => JSON.parse(row.event));
  function result(events) {
    const view = snapshot(project(events));
    // The import rows remain in the backup. The on-screen journal only needs the import summary.
    for (const record of view.history) if (record.type === "catalog") record.data = {};
    return { ...view, version: events.length };
  }
  function post(workspace, request) {
    const { type, date, data, requestId } = request;
    if (!Object.hasOwn(prefixes, type)) throw new InputError("Choose a supported entry.");
    if (typeof requestId !== "string" || !/^[a-z0-9-]{3,80}$/i.test(requestId)) throw new InputError("Missing or invalid request ID.");
    if (typeof date !== "string" || date > dateInIndia()) throw new InputError("Choose a posting date up to today.");
    db.exec("BEGIN IMMEDIATE");
    try {
      const existing = byRequest.get(workspace, requestId);
      if (existing) {
        const saved = JSON.parse(existing.event);
        if (saved.type !== type || saved.date !== date || JSON.stringify(saved.data) !== JSON.stringify(data)) {
          throw new InputError("This request already saved different details. Refresh before posting.");
        }
        db.exec("COMMIT");
        return saved.id;
      }
      const events = eventsFor(workspace);
      const state = project(events);
      if (Object.hasOwn(request, "version") && request.version !== events.length) {
        throw new InputError("The workspace changed after you opened this form. Close it, refresh the page, and enter the posting again.");
      }
      const seq = events.length + 1;
      const event = { id: prefixes[type] + "-" + String(seq).padStart(4, "0"), type, date, createdAt: new Date().toISOString(), data };
      if (type === "reverse") {
        const target = state.history.find(record => record.id === state.nextReversal);
        if (!target || target.id === "LOC-0001" || data?.target !== target.id || date < target.date ||
            typeof data.reason !== "string" || !data.reason.trim() || data.reason.trim().length > 180 ||
            !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
          throw new InputError("Select the latest posting and give a reason of up to 180 characters.");
        }
        event.reversal = { description: target.description, movements: target.movements };
      } else {
        apply(state, event);
      }
      insert.run(workspace, seq, requestId, JSON.stringify(event));
      db.exec("COMMIT");
      return event.id;
    } catch (error) {
      db.exec("ROLLBACK");
      throw error;
    }
  }

  return { db, view: workspace => result(eventsFor(workspace)), post };
}

export function seedDemo(pilot) {
  if (pilot.view("demo").version) return;
  const date = dateInIndia();
  let seq = 0;
  const post = (type, data) => pilot.post("demo", { type, data, date, requestId: "demo-" + ++seq });
  const store = post("location", { name: "Main store", type: "Store" });
  const foundry = post("location", { name: "Foundry A", type: "Job-work foundry" });
  const shop = post("location", { name: "Production floor", type: "Processing department" });
  const ingot = post("item", { name: "Aluminium ingot", code: "AL-INGOT", type: "Ingot", jalan: 5 });
  const scrap = post("item", { name: "Recoverable aluminium scrap", code: "AL-SCRAP", type: "Scrap" });
  const casting = post("item", { name: "Push-button body", code: "CAST-PB", type: "Casting" });
  const screw = post("item", { name: "M4 fitting screw", code: "SCR-M4", type: "Component", unit: "pcs" });
  const fits = [
    ["Push-button fitting", "PB-FIT", "Push-button module", "PB-MOD", 40],
    ["Switch socket", "SS-FIT", "Socket insert", "SS-INS", 30],
    ["Rotary switch", "RS-FIT", "Rotary switch mechanism", "RS-MECH", 20],
  ].map(([name, code, component, componentCode, qty]) => {
    const item = post("item", { name, code, type: "Fitting" });
    const input = post("item", { name: component, code: componentCode, type: "Component", unit: "pcs" });
    post("bom", { item, lines: [{ item: casting, stage: "Painted", qty: 1 }, { item: screw, qty: 4 }, { item: input, qty: 1 }] });
    return { item, input, qty };
  });
  post("opening", { location: store, lines: [{ item: screw, qty: 600 }, ...fits.map(({ input }) => ({ item: input, qty: 100 }))] });
  const po = post("po", { supplier: "Example Alloy Supplier", ref: "AL-1000", lines: [{ item: ingot, qty: 1000 }] });
  const grn = post("grn", { order: po, location: store, ref: "WEIGH-992", lines: [{ line: "1", qty: 992 }] });
  const job = post("castIssue", { item: ingot, location: store, destination: foundry, lot: grn + "/1", qty: 500, ref: "FOUNDRY-A-01" });
  const cast = post("castReceive", { job, location: store, lines: [{ item: casting, qty: 900, weight: 450 }],
    scrap: 25, scrapItem: scrap, keepScrap: true, loss: 25, close: true });
  let stage = "Raw";
  for (const next of ["Machined", "Drilled", "Ground", "Painted"]) {
    const process = post("processIssue", { item: casting, location: store, destination: shop, stage, lot: cast + "/1", qty: 100 });
    post("processReceive", { job: process, location: store, accepted: 100 });
    stage = next;
  }
  for (const { item, qty } of fits) post("assemble", { item, location: store, qty });
  post("dispatch", { customer: "Example Customer", ref: "SPARES-01", location: store,
    lines: [{ item: casting, stage: "Raw", qty: 20 }, { item: casting, stage: "Painted", qty: 5 }, { item: fits[0].item, qty: 10 }] });
}

const assets = new Map([
  ["/", ["index.html", "text/html"]], ["/app.js", ["app.js", "text/javascript"]], ["/style.css", ["style.css", "text/css"]],
  ["/materials", ["materials.html", "text/html"]], ["/materials.js", ["materials.js", "text/javascript"]],
]);

async function parseBody(req) {
  if (req.headers["content-type"]?.split(";")[0] !== "application/json") throw new InputError("Send a JSON request.");
  const chunks = [];
  let length = 0;
  for await (const chunk of req) {
    length += chunk.length;
    if (length > 3_000_000) throw new InputError("The file exceeds the 3 MB limit.");
    chunks.push(chunk);
  }
  let body;
  try { body = JSON.parse(Buffer.concat(chunks).toString("utf8")); }
  catch { throw new InputError("Check that this is a valid JSON file."); }
  if (!body || typeof body !== "object" || Array.isArray(body)) throw new InputError("Enter posting details.");
  return body;
}

async function start() {
  const port = Number(process.env.PILOT_PORT || 4137);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error("Set PILOT_PORT to a valid TCP port.");
  const origin = originFor(port);
  const file = pilotDatabasePath();
  await mkdir(dirname(file), { recursive: true });
  const pilot = openPilot(file);
  const materials = openMaterialRegister(pilot.db);
  seedDemo(pilot);
  if (!pilot.view("trial").version) {
    pilot.post("trial", { type: "location", date: dateInIndia(), requestId: "main-store", data: { name: "Main store", type: "Store" } });
  }

  createServer(async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Content-Security-Policy", "default-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'");
    const send = (status, data) => {
      res.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
      res.end(JSON.stringify(data));
    };
    if (req.headers.host !== "127.0.0.1:" + port && req.headers.host !== "localhost:" + port) {
      return send(403, { error: "Open the pilot through its local address." });
    }
    try {
      const url = new URL(req.url, origin);
      const asset = assets.get(url.pathname);
      if (req.method === "GET" && asset) {
        const [name, media] = asset;
        const contents = await readFile(join(here, "web", name));
        res.writeHead(200, { "Content-Type": media + "; charset=utf-8" });
        return res.end(contents);
      }
      if (req.method === "GET" && url.pathname === "/api/materials") return send(200, materials.view());
      if (req.method === "GET" && url.pathname === "/api/materials/archive") return send(200, materials.getArchive());
      if (req.method === "POST" && url.pathname === "/api/materials") {
        if (req.headers.origin !== origin && req.headers.origin !== "http://localhost:" + port) {
          return send(403, { error: "Post entries from the local material register." });
        }
        const id = materials.post(await parseBody(req));
        return send(200, { id, register: materials.view() });
      }
      const workspace = url.searchParams.get("workspace") || "trial";
      if (workspace !== "trial" && workspace !== "demo") return send(404, { error: "Workspace not found." });
      if (req.method === "GET" && url.pathname === "/api/workspace") return send(200, pilot.view(workspace));
      if (req.method === "POST" && url.pathname === "/api/workspace") {
        if (req.headers.origin !== origin && req.headers.origin !== "http://localhost:" + port) {
          return send(403, { error: "Post entries from the local pilot page." });
        }
        const request = await parseBody(req);
        if (!Number.isInteger(request.version) || request.version < 0) throw new InputError("Refresh the workspace before posting.");
        return send(200, { id: pilot.post(workspace, request), workspace: pilot.view(workspace) });
      }
      if (req.method === "GET" && url.pathname === "/api/backup") {
        const directory = await mkdtemp(join(tmpdir(), "inventory-pilot-"));
        try {
          const copy = join(directory, "inventory.sqlite");
          await backup(pilot.db, copy);
          const contents = await readFile(copy);
          res.writeHead(200, { "Content-Type": "application/octet-stream",
            "Content-Disposition": 'attachment; filename="inventory-pilot-' + dateInIndia() + '.sqlite"' });
          return res.end(contents);
        } finally {
          await rm(join(directory, "inventory.sqlite"), { force: true });
          await rmdir(directory);
        }
      }
      send(404, { error: "Page not found." });
    } catch (error) {
      if (res.headersSent) return;
      if (error instanceof InputError) return send(400, { error: error.message });
      console.error(error);
      send(500, { error: "The pilot could not complete this request. Check the server log." });
    }
  }).listen(port, "127.0.0.1", () => {
    console.log("Inventory pilot is ready at " + origin);
    console.log("Pilot data is saved in " + file);
  });
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await start();
