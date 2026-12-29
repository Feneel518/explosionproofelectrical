const $ = (selector, root = document) => root.querySelector(selector);
const el = (selector) => $(selector);
const main = el("#main");
const dialog = el("#dialog");
const stageNames = ["Raw", "Machined", "Drilled", "Ground", "Painted"];
const locationTypes = ["Store", "Own foundry", "Job-work foundry", "Die holder", "Processing department", "Processing vendor"];
const itemTypes = ["Ingot", "Casting", "Component", "Fitting", "Scrap"];
const nav = [
  ["overview", "◫", "Overview"], ["stock", "▥", "Stock"], ["purchase", "⇣", "Purchasing"],
  ["jobs", "▱", "Casting & processing"], ["production", "⇄", "Assembly & dispatch"],
  ["catalog", "⚙", "Masters & BOMs"], ["journal", "≡", "Journal"],
];
const postingNames = {
  item: "Item", rate: "Jalan rate", route: "Casting route", location: "Location", catalog: "Master data", bom: "BOM", opening: "Opening stock",
  po: "Purchase order", grn: "GRN", closePo: "Close PO", castIssue: "Casting issue", castReceive: "Casting receipt",
  processIssue: "Processing issue", processReceive: "Processing receipt", transfer: "Stock transfer", adjust: "Stock adjustment",
  assemble: "Assembly", dispatch: "Dispatch", reverse: "Reversal",
};
let workspace = localStorage.getItem("foundry-pilot-workspace") === "demo" ? "demo" : "trial";
let page = "overview";
let data;
let form;
let saving = false;
let noticeTimeout;
let query = "";
let stockType = "";
let stockLocation = "";
let journalType = "";
const h = value => String(value ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const today = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format();
const n = value => (value / 1000).toLocaleString("en-IN", { maximumFractionDigits: 3 });
const qty = (value, unit) => n(value) + (unit ? " " + unit : "");
const item = id => data.items.find(entry => entry.id === id);
const place = id => data.locations.find(entry => entry.id === id)?.name ?? id;
const title = id => item(id)?.name ?? id;
const unit = id => item(id)?.unit ?? "";
const locs = type => data.locations.filter(row => type.includes(row.type));
const stores = () => locs(["Store"]);
const openOrders = () => data.orders.filter(row => !row.closed && row.lines.some(line => line.received < line.qty));
const openJobs = () => data.jobs.filter(row => row.remaining);
const openProcesses = () => data.processes.filter(row => row.remaining);
const status = (text, warning = false) => '<span class="badge' + (warning ? " warn" : "") + '">' + h(text) + '</span>';
const action = (name, type, primary = false, key = "") => '<button type="button" class="action' + (primary ? " primary" : "") + '" data-action="' + h(type) + '" data-key="' + h(key) + '">' + h(name) + '</button>';
const sectionButton = (name, key) => '<button type="button" class="text-button" data-page="' + h(key) + '">' + h(name) + '</button>';
const recordLink = (id, label = id) => '<button type="button" class="text-button" data-record="' + h(id) + '">' + h(label) + '</button>';
const sub = (top, bottom) => h(top) + (bottom ? '<span class="sub">' + h(bottom) + '</span>' : "");
const idText = value => '<span class="id">' + h(value) + '</span>';
const empty = message => '<p class="empty">' + h(message) + '</p>';
const table = (heads, rows, message) => rows.length
  ? '<div class="table-wrap"><table><thead><tr>' + heads.map(heading => '<th scope="col">' + h(heading) + '</th>').join("") +
    '</tr></thead><tbody>' + rows.map(row => '<tr>' + row.map(cell => '<td>' + cell + '</td>').join("") + '</tr>').join("") + '</tbody></table></div>'
  : empty(message);
const panel = (name, contents, actions = "") => '<section class="panel"><header class="panel-head"><h2>' + h(name) + '</h2><div class="actions">' + actions + '</div></header>' + contents + '</section>';
const heading = (name, hint, actions = "") => '<header class="page-head"><div><h1>' + h(name) + '</h1><p>' + h(hint) + '</p></div><div class="head-actions">' + actions + '</div></header>';
const sum = rows => rows.reduce((total, row) => total + row.qty, 0);

function setNotice(message) {
  el("#notice").textContent = message;
  clearTimeout(noticeTimeout);
  noticeTimeout = setTimeout(() => { el("#notice").textContent = ""; }, 3600);
}

async function load(name = workspace) {
  const response = await fetch("/api/workspace?workspace=" + name);
  if (!response.ok) throw new Error("The workspace could not load.");
  return response.json();
}

function overview() {
  const inventory = data.stock;
  const pool = (kind, predicate) => inventory.filter(row => item(row.item)?.type === kind && predicate(row));
  const castingStock = pool("Casting", row => !row.custody && row.stage !== "Quarantine");
  const ready = castingStock.filter(row => item(row.item).route.at(-1) === row.stage && row.stage !== "Raw");
  const ingot = pool("Ingot", row => !row.custody);
  const held = pool("Ingot", row => row.custody);
  const fittings = pool("Fitting", row => !row.custody);
  const counts = [
    ["Ingot in stores", qty(sum(ingot), "kg"), "stock", "Ingot", "Available for issue"],
    ["Metal at foundries", qty(sum(held), "kg"), "jobs", "", openJobs().length + " open casting jobs"],
    ["Raw castings", qty(sum(castingStock.filter(row => row.stage === "Raw")), "pcs"), "stock", "Casting", "Available at raw stage"],
    ["Processed castings", qty(sum(ready), "pcs"), "stock", "Casting", "At their final stage"],
    ["Finished fittings", qty(sum(fittings), "pcs"), "stock", "Fitting", "In stores"],
  ];
  const setup = [
    ["1. Set up items and work locations", "catalog", "Open masters"],
    ["2. Enter your physical opening balances", "opening", "Post opening stock"],
    ["3. Create a purchase order or post a receipt", "purchase", "Open purchasing"],
  ];
  const banner = workspace === "demo" ? '<div class="workspace-banner">Demo workspace. The push-button example is already posted here.</div>' : "";
  return heading("Inventory overview", "Track metal, castings and finished fittings from receipt through dispatch.",
    action("Post GRN", "grn") + action("Issue ingot", "castIssue", true)) + banner +
    '<section class="board"><h2>Stock through production</h2><div class="flow">' + counts.map(([name, value, dest, filter, note]) =>
      '<button type="button" data-page="' + dest + '" data-filter="' + filter + '"><span>' + h(name) + '</span><strong>' + h(value) + '</strong><small>' + h(note) + '</small></button>'
    ).join("") + '</div></section><div class="split">' +
    panel("Recent activity", journalTable(data.history.slice(0, 7)), sectionButton("Open journal", "journal")) +
    (workspace === "trial" && !inventory.length
      ? panel("Start your trial", '<div class="setup-list">' + setup.map(([label, key, text]) => '<div><span>' + h(label) + '</span>' +
        (key === "opening" ? action(text, key) : sectionButton(text, key)) + '</div>').join("") + '</div>')
      : panel("Open work", table(["Work awaiting receipt", "Count"], [
        [sectionButton("Purchase orders", "purchase"), h(openOrders().length)],
        [sectionButton("Casting jobs", "jobs"), h(openJobs().length)],
        [sectionButton("Processing jobs", "jobs"), h(openProcesses().length)],
      ]))) + '</div>';
}

function stockTable() {
  const needle = query.trim().toLowerCase();
  const rows = data.stock.slice().sort((a, b) => title(a.item).localeCompare(title(b.item)) || a.stage.localeCompare(b.stage) || place(a.location).localeCompare(place(b.location)))
    .filter(row => (!stockType || item(row.item)?.type === stockType) && (!stockLocation || row.location === stockLocation) &&
      (!needle || [title(row.item), item(row.item)?.code, row.stage, row.lot, row.custody, place(row.location)].some(value => value?.toLowerCase().includes(needle))));
  return table(["Item", "Stage", "Location", "Lot", "On hand"], rows.map(row => [
    sub(title(row.item), item(row.item)?.code), h(row.stage || "—"),
    sub(place(row.location), row.custody ? "Held for " + row.custody : ""),
    recordLink(row.lot.split("/")[0], row.lot), '<strong class="num">' + h(qty(row.qty, unit(row.item))) + '</strong>',
  ]), "No stock matches these filters.");
}

function stockPage() {
  return heading("Stock on hand", "See usable, quarantined and job-held stock by item, location and lot.",
    action("Transfer stock", "transfer") + action("Adjust stock", "adjust") + action("Opening stock", "opening", true)) +
    panel("Inventory by lot", '<div class="filter"><input type="search" aria-label="Search stock" id="stock-search" placeholder="Search by item, lot or location" value="' + h(query) + '">' +
      filterSelect("stock-type", "Item type", stockType, [["", "All item types"], ...itemTypes.map(value => [value, value])]) +
      filterSelect("stock-location", "Location", stockLocation, [["", "All locations"], ...data.locations.map(value => [value.id, value.name])]) +
      '</div><div id="stock-rows">' + stockTable() + '</div>');
}

function purchasePage() {
  const rows = data.orders.map(order => {
    const fulfilled = order.lines.every(line => line.received >= line.qty);
    const over = order.lines.some(line => line.received > line.qty);
    const state = order.closed ? "Closed" : fulfilled ? (over ? "Over received" : "Received") : order.lines.some(line => line.received) ? "Partially received" : "Open";
    const planned = order.lines.map(line => title(line.item) + " · " + qty(line.qty, unit(line.item))).join(", ");
    const summary = order.lines.map(line => qty(line.received, unit(line.item)) + " / " + qty(line.qty, unit(line.item))).join(", ");
    return [sub(order.id, order.ref), h(order.date), sub(order.supplier, planned), h(summary),
      status(state, !fulfilled && !order.closed || over),
      '<div class="actions">' + recordLink(order.id, "View") + (!order.closed && !fulfilled ? action("Receive", "grn", false, order.id) + action("Close", "closePo", false, order.id) : "") + '</div>'];
  });
  return heading("Purchasing", "Record ordered quantities and post actual receipt quantities against each purchase order.",
    action("Post GRN", "grn") + action("New purchase order", "po", true)) +
    panel("Purchase orders", table(["PO", "Date", "Supplier & items", "Received / ordered", "Status", ""], rows, "Create a purchase order to start receiving materials.")) +
    panel("Goods receipt notes", journalTable(data.history.filter(row => row.type === "grn").slice(0, 25)));
}

function jobsPage() {
  const jobs = data.jobs.map(job => {
    const charged = job.qty - job.remaining - job.returned;
    const expected = Math.round(charged * job.jalan / 100000);
    const variance = job.actualLoss - expected;
    return [sub(job.id, job.ref), sub(place(job.location), title(job.item)), h(qty(job.qty, "kg")), h(qty(job.remaining, "kg")),
      sub(qty(job.actualLoss, "kg") + " actual", qty(expected, "kg") + " expected at " + n(job.jalan) + "%"),
      status(job.remaining ? "Open" : variance ? "Closed · variance" : "Reconciled", Boolean(job.remaining || variance)),
      '<div class="actions">' + recordLink(job.id, "View") + (job.remaining ? action("Receive", "castReceive", false, job.id) : "") + '</div>'];
  });
  const processes = data.processes.map(job => [sub(job.id, job.ref), sub(job.operation, place(job.location)),
    sub(title(job.item), job.lot), h(qty(job.qty, "pcs")), h(qty(job.remaining, "pcs")), status(job.remaining ? "Open" : "Received", Boolean(job.remaining)),
    '<div class="actions">' + recordLink(job.id, "View") + (job.remaining ? action("Receive", "processReceive", false, job.id) : "") + '</div>']);
  return heading("Casting & processing", "See what each party holds and account for metal and pieces as they return.",
    action("Issue for casting", "castIssue", true) + action("Send for processing", "processIssue")) +
    panel("Casting jobs", table(["Job", "Foundry & grade", "Issued", "Metal outstanding", "Jalan", "Status", ""], jobs, "Issue an ingot lot to a foundry or die holder to open a casting job.")) +
    panel("Processing jobs", table(["Job", "Operation & location", "Casting & lot", "Sent", "Pieces outstanding", "Status", ""], processes, "Send a casting lot for its next operation."));
}

function productionPage() {
  const rows = data.boms.filter(bom => !bom.needsReview).map(bom => {
    const capacities = stores().map(loc => {
      const max = Math.min(...bom.lines.map(line => Math.floor(sum(data.stock.filter(row =>
        row.item === line.item && row.stage === line.stage && row.location === loc.id && !row.custody)) / line.qty)));
      return loc.name + " · " + max.toLocaleString("en-IN") + " pcs";
    });
    return [sub(title(bom.item), item(bom.item)?.code), h(bom.revision), h(capacities.join(", ")),
      action("Assemble", "assemble", false, bom.item)];
  });
  return heading("Assembly & dispatch", "Consume BOM components at assembly and deduct spares or completed fittings at dispatch.",
    action("Post assembly", "assemble") + action("Post dispatch", "dispatch", true)) +
    panel("Buildable from current stock", table(["Fitting", "BOM revision", "Available by store", ""], rows, "Save a BOM in Masters & BOMs to calculate how many fittings you can assemble."),
      sectionButton("Manage BOMs", "catalog")) +
    panel("Recent assembly & dispatch", journalTable(data.history.filter(row => row.type === "assemble" || row.type === "dispatch").slice(0, 25)));
}

function catalogPage() {
  const catalogRows = data.items.slice().sort((a, b) => a.name.localeCompare(b.name)).map(row => [
    sub(row.name, row.code), h(row.type), h(row.unit), h(row.type === "Casting" ? row.route.join(" → ") : row.type === "Ingot" ? n(row.jalan) + "% expected jalan" : "—"),
    row.type === "Ingot" ? action("Set jalan", "rate", false, row.id) : row.type === "Casting" ? action("Set route", "route", false, row.id) : "",
  ]);
  return heading("Masters & BOMs", "Set up materials, castings, fittings and locations used in the trial.",
    action("Import catalog", "catalog") + action("Add item", "item", true)) +
    panel("Locations", table(["Name", "Type"], data.locations.map(row => [h(row.name), h(row.type)]), "Add a store or work location."), action("Add location", "location")) +
    panel("Bills of materials", table(["Fitting", "Revision", "Required per fitting", ""], data.boms.map(bom => [
      h(title(bom.item)), bom.needsReview ? status("Needs review", true) : h(bom.revision),
      h(bom.lines.map(line => qty(line.qty, unit(line.item)) + " " + title(line.item) + (line.stage ? " (" + line.stage + ")" : "")).join(", ")),
      action(bom.needsReview ? "Review BOM" : "Edit BOM", "bom", false, bom.item),
    ]), "Add your fittings and components, then save a BOM for each fitting."), action("New BOM", "bom")) +
    panel("Item catalog", '<div class="filter"><input type="search" id="catalog-search" aria-label="Search catalog" placeholder="Search by item name, code or type"></div>' +
      '<div id="catalog-rows">' + table(["Item", "Type", "Unit", "Route or rate", ""], catalogRows, "Add your first item or import a catalog snapshot.") + '</div>');
}

function journalTable(records) {
  return table(["Posting", "Date", "Description"], records.map(row => [
    recordLink(row.id),
    h(row.date),
    sub(row.description, (postingNames[row.type] ?? row.type) + (row.reversed ? " · Reversed" : "")),
  ]), "No postings yet.");
}

function journalPage() {
  return heading("Stock journal", "Open a posting to inspect quantities, references and the stock movements it recorded.",
    '<button type="button" class="action primary" data-export>Export journal CSV</button>') +
    panel("Postings", '<div class="filter">' + filterSelect("journal-type", "Posting type", journalType,
      [["", "All posting types"], ...Object.entries(postingNames)]) + '</div>' +
      journalTable(data.history.filter(row => !journalType || row.type === journalType)));
}

function render() {
  for (const button of document.querySelectorAll("[data-workspace]")) {
    button.setAttribute("aria-pressed", String(button.dataset.workspace === workspace));
  }
  el("#nav").innerHTML = nav.map(([id, icon, name]) => '<button type="button" data-page="' + id + '"' +
    (page === id ? ' aria-current="page"' : "") + '><span aria-hidden="true">' + icon + '</span>' + h(name) + '</button>').join("");
  const pages = { overview, stock: stockPage, purchase: purchasePage, jobs: jobsPage, production: productionPage, catalog: catalogPage, journal: journalPage };
  main.innerHTML = pages[page]();
}

function opts(rows) { return rows.map(row => [row.id, row.name]); }
function itemOpts(kinds) {
  return data.items.filter(row => kinds.includes(row.type)).sort((a, b) => a.name.localeCompare(b.name))
    .map(row => [row.id, row.name + " · " + row.code]);
}
function options(items, value) {
  return items.map(([id, name]) => '<option value="' + h(id) + '"' + (id === value ? " selected" : "") + '>' + h(name) + '</option>').join("");
}
function filterSelect(id, name, value, items) {
  return '<select id="' + h(id) + '" aria-label="' + h(name) + '">' + options(items, value) + '</select>';
}
function values(index) { return index === undefined ? form.values : form.values.lines[index]; }
function attributes(key, index) {
  return ' data-field="' + h(key) + '"' + (index === undefined ? "" : ' data-line="' + index + '"');
}
function input(label, key, { index, type = "text", required = true, wide = false, placeholder = "", step, min, max, help } = {}) {
  const value = values(index)[key];
  return '<label class="field' + (wide ? " wide" : "") + '"><span>' + h(label) + '</span><input type="' + type + '" aria-label="' + h(label) + '"' +
    attributes(key, index) + ' value="' + h(value) + '"' + (required ? " required" : "") + (placeholder ? ' placeholder="' + h(placeholder) + '"' : "") +
    (step ? ' step="' + step + '"' : "") + (min !== undefined ? ' min="' + min + '"' : "") + (max !== undefined ? ' max="' + max + '"' : "") +
    (type === "text" ? ' maxlength="180"' : "") + '>' + (help ? '<small>' + h(help) + '</small>' : "") + '</label>';
}
function select(label, key, choices, index, optional = false, prompt = "Select…") {
  return '<label class="field"><span>' + h(label) + '</span><select aria-label="' + h(label) + '"' + attributes(key, index) +
    (optional ? "" : " required") + ">" + options([["", prompt], ...choices], values(index)[key] ?? "") + "</select></label>";
}
function choose(label, key, choices, index) { return select(label, key, choices.map(value => [value, value]), index); }
function checkField(label, key, index) {
  return '<label class="field check"><input type="checkbox"' + attributes(key, index) +
    (values(index)[key] ? " checked" : "") + ">" + h(label) + "</label>";
}
function amount(label, key, unit, index, optional = false, zero = false) {
  const step = unit === "pcs" ? 1 : .001;
  return input(label + (unit ? " (" + unit + ")" : ""), key, { index, type: "number", step, min: zero ? 0 : step, max: 999999999, required: !optional });
}
const fieldStage = (key, product, index, route = product?.route) =>
  product?.type === "Casting" ? choose("Casting stage", key, route, index) : "";
const hint = text => '<p class="form-hint wide">' + h(text) + "</p>";
const grid = content => '<div class="form-grid">' + content + "</div>";
function forStore(key = "location", label = "Store") { return select(label, key, opts(stores())); }

function lotChoices(draft, location = draft.location, stage = draft.stage || "") {
  return data.stock.filter(row => row.item === draft.item && row.location === location && row.stage === stage && !row.custody)
    .map(row => [row.lot, row.lot + " · " + qty(row.qty, unit(row.item))]);
}
function presentStock(kinds, location, readyOnly = false) {
  const ids = new Set(data.stock.filter(row => row.location === location && !row.custody && row.stage !== "Quarantine" &&
    (!readyOnly || item(row.item).route.at(-1) !== row.stage)).map(row => row.item));
  return itemOpts(kinds).filter(([id]) => ids.has(id));
}
function linesBlock(name, createLine, addLabel, required = true) {
  return '<fieldset><legend>' + h(name) + '</legend>' + form.values.lines.map((row, i) =>
    '<div class="line">' + grid(createLine(row, i)) +
    '<div class="line-actions"><button type="button" class="text-button" data-remove="' + i + '"' +
    (required && form.values.lines.length === 1 ? " hidden" : "") + '>Remove line ' + (i + 1) + "</button></div></div>"
  ).join("") + '<button type="button" class="action small" data-add>' + h(addLabel) + "</button></fieldset>";
}

const reference = () => input("External document reference", "ref", { required: false });
const routeFields = draft => '<fieldset class="wide"><legend>Operations after raw casting</legend><div class="actions">' +
  stageNames.slice(1).map((value, i) => '<label class="field check"><input type="checkbox" data-route="' + value + '"' +
    (draft.route.includes(value) ? " checked" : "") + ">" + ["Machining", "Drilling", "Grinding", "Painting"][i] + "</label>").join("") + "</div></fieldset>";
function renderFields() {
  const draft = form.values;
  const selected = item(draft.item);
  let fields = "";
  let lines = "";
  switch (form.type) {
    case "item":
      fields = input("Item name", "name") + input("Item code", "code") + choose("Item type", "type", itemTypes);
      if (draft.type === "Component") fields += input("Unit", "unit", { placeholder: "pcs, kg, m, etc." });
      if (draft.type === "Ingot") fields += input("Expected jalan (%)", "jalan", { type: "number", step: .001, min: 0, max: 100 });
      if (draft.type === "Casting") fields += routeFields(draft);
      break;
    case "route":
      fields = hint(title(draft.item)) + routeFields(draft);
      break;
    case "rate":
      fields = select("Ingot grade", "item", itemOpts(["Ingot"])) +
        input("Expected jalan (%)", "jalan", { type: "number", step: .001, min: 0, max: 100, help: "Applies to new casting jobs." });
      break;
    case "location":
      fields = input("Location name", "name") + choose("Location type", "type", locationTypes);
      break;
    case "catalog":
      fields = hint("Choose a catalog snapshot exported from the dashboard. It creates item definitions and BOMs without bringing over quantities or transactions.") +
        '<label class="field wide"><span>Catalog JSON</span><input type="file" accept="application/json,.json" id="catalog-file" required></label>';
      break;
    case "po":
    case "opening":
      fields = form.type === "po" ? input("Supplier", "supplier") + reference() : forStore();
      lines = linesBlock(form.type === "po" ? "Order lines" : "Physical opening balances", (row, i) =>
        select("Item", "item", itemOpts(itemTypes), i) + fieldStage("stage", item(row.item), i) +
        amount(form.type === "po" ? "Ordered quantity" : "Counted quantity", "qty", unit(row.item), i), "Add item");
      break;
    case "closePo":
    case "grn": {
      const order = data.orders.find(row => row.id === draft.order);
      fields = select("Purchase order", "order", openOrders().map(row => [row.id, row.id + " · " + row.supplier]));
      if (form.type === "closePo") {
        fields += input("Closing reason", "reason", { wide: true });
        if (order) fields += hint(order.lines.map(line => title(line.item) + " · " + qty(Math.max(0, line.qty - line.received), unit(line.item)) + " outstanding").join(", "));
      } else {
        fields += forStore() + reference() + input("Reason for excess receipt", "reason", { required: false });
        if (order) {
          lines = linesBlock("Actual receipt lines", (row, i) => {
            const orderLine = order.lines.find(line => line.id === row.line);
            return select("PO line", "line", order.lines.map(line => [line.id, line.id + " · " + title(line.item) + " (" +
              qty(Math.max(0, line.qty - line.received), unit(line.item)) + " open)"]), i) +
              amount("Actual received", "qty", unit(orderLine?.item), i) +
              (item(orderLine?.item)?.type === "Casting" ? amount("Actual casting weight", "weight", "kg", i, true) : "");
          }, "Add receipt line");
        }
      }
      break;
    }
    case "castIssue":
      fields = forStore("location", "Issue from store") + select("Foundry or die holder", "destination", opts(locs(["Own foundry", "Job-work foundry", "Die holder"]))) +
        select("Ingot grade", "item", presentStock(["Ingot"], draft.location)) +
        select("Ingot lot", "lot", lotChoices(draft)) + amount("Weight issued", "qty", "kg") + reference();
      if (selected) fields += hint("Expected jalan for this job is " + n(selected.jalan) + "% of the metal charged.");
      break;
    case "castReceive": {
      const job = data.jobs.find(row => row.id === draft.job);
      fields = select("Casting job", "job", openJobs().map(row => [row.id, row.id + " · " + place(row.location) + " · " + qty(row.remaining, "kg") + " outstanding"])) +
        forStore("location", "Receiving store") + reference();
      if (job) {
        fields += amount("Unused ingot returned", "returned", "kg", undefined, true, true) +
          amount("Jalan recorded", "loss", "kg", undefined, true, true) +
          amount("Recoverable scrap", "scrap", "kg", undefined, true, true) +
          select("Scrap item", "scrapItem", itemOpts(["Scrap"]), undefined, true) +
          checkField("Scrap stays with the foundry", "keepScrap") + checkField("Close job with this receipt", "close");
        lines = linesBlock("Accepted raw castings", (row, i) =>
          select("Casting", "item", itemOpts(["Casting"]), i) + amount("Accepted", "qty", "pcs", i) + amount("Actual casting weight", "weight", "kg", i), "Add casting output", false);
      }
      break;
    }
    case "processIssue":
      fields = forStore("location", "Issue from store") + select("Processing location", "destination", opts(locs(["Processing department", "Processing vendor"]))) +
        select("Casting", "item", presentStock(["Casting"], draft.location, true)) +
        fieldStage("stage", selected, undefined, selected?.route.slice(0, -1)) +
        select("Casting lot", "lot", lotChoices(draft)) + amount("Pieces sent", "qty", "pcs") + reference();
      if (selected && draft.stage) fields += hint("Accepted pieces will move to " + selected.route[selected.route.indexOf(draft.stage) + 1] + ".");
      break;
    case "processReceive": {
      const job = data.processes.find(row => row.id === draft.job);
      fields = select("Processing job", "job", openProcesses().map(row => [row.id, row.id + " · " + row.operation + " · " + qty(row.remaining, "pcs") + " outstanding"])) +
        forStore("location", "Receiving store") + reference();
      if (job) {
        fields += amount("Accepted into " + job.next, "accepted", "pcs", undefined, true, true) +
          amount("Rejected to quarantine", "rejected", "pcs", undefined, true, true) +
          amount("Returned at " + job.stage + " for rework", "rework", "pcs", undefined, true, true);
      }
      break;
    }
    case "transfer":
    case "adjust": {
      const transfer = form.type === "transfer";
      fields = transfer ? select("From location", "location", opts(data.locations)) + forStore("destination", "To store") :
        forStore() + choose("Adjustment", "direction", ["Add", "Deduct"]);
      fields += select("Item", "item", itemOpts(itemTypes)) + fieldStage("stage", selected, undefined, selected ? [...selected.route, "Quarantine"] : []);
      if (transfer || draft.direction === "Deduct") fields += select("Lot", "lot", lotChoices(draft), undefined, !transfer, transfer ? "Select…" : "Use oldest available lots");
      fields += amount("Quantity", "qty", selected?.unit) + (transfer ? reference() : input("Adjustment reason", "reason", { wide: true }));
      break;
    }
    case "bom":
      fields = select("Fitting", "item", itemOpts(["Fitting"]));
      if (data.boms.some(bom => bom.item === draft.item && bom.needsReview)) fields += hint("Check the casting stage and every component quantity against your assembly process before saving.");
      if (draft.item) lines = linesBlock("Components per fitting", (row, i) =>
        select("Component or casting", "item", itemOpts(["Casting", "Component", "Ingot"]), i) +
        fieldStage("stage", item(row.item), i) + amount("Required per fitting", "qty", unit(row.item), i), "Add component");
      break;
    case "assemble": {
      const bom = data.boms.find(bom => bom.item === draft.item);
      fields = forStore() + select("Fitting", "item", itemOpts(["Fitting"]).filter(([id]) => data.boms.some(bom => bom.item === id && !bom.needsReview))) +
        amount("Quantity assembled", "qty", "pcs") + reference();
      if (bom) fields += hint("Per fitting · " + bom.lines.map(line => qty(line.qty, unit(line.item)) + " " + title(line.item) + (line.stage ? " (" + line.stage + ")" : "")).join(", "));
      break;
    }
    case "dispatch":
      fields = forStore() + input("Customer or order reference", "customer") + reference();
      lines = linesBlock("Dispatch lines", (row, i) => {
        const product = item(row.item);
        return select("Item", "item", itemOpts(itemTypes), i) + fieldStage("stage", product, i) +
          amount("Quantity", "qty", product?.unit, i) +
          (product?.type === "Fitting" ? checkField("Assemble against BOM and dispatch", "make", i) : "") +
          (product && !row.make ? select("Lot", "lot", lotChoices(row, draft.location), i, true, "Use oldest available lots") : "");
      }, "Add dispatch line");
      break;
    case "reverse":
      fields = hint("The entry will stay in the journal. Its stock effects will be reversed.") +
        input("Reason for reversing " + draft.target, "reason", { wide: true });
      break;
  }
  return grid(fields + (form.type === "catalog" ? "" : input("Posting date", "date", { type: "date", max: today() }))) + lines;
}

const entryTitles = {
  item: "Add item", rate: "Set expected jalan", route: "Set casting route", location: "Add location", catalog: "Import catalog",
  bom: "Save bill of materials", opening: "Post opening stock", po: "Create purchase order", grn: "Post GRN",
  closePo: "Close purchase order", castIssue: "Issue ingot for casting", castReceive: "Post casting receipt",
  processIssue: "Send castings for processing", processReceive: "Post processing receipt", transfer: "Transfer stock",
  adjust: "Adjust stock", assemble: "Post assembly", dispatch: "Post dispatch", reverse: "Reverse posting",
};

function bomLines(id) {
  const bom = data.boms.find(record => record.item === id);
  return bom?.lines.map(line => ({ ...line, qty: String(line.qty / 1000) })) || [{}];
}
function showNoticeDialog(message, nextPage) {
  dialog.innerHTML = '<div class="dialog-head"><h2 id="dialog-title">Before you post</h2><button class="action small" type="button" data-close>Close</button></div>' +
    '<div class="dialog-body"><p>' + h(message) + '</p></div><div class="dialog-foot">' +
    action("Open " + nav.find(([id]) => id === nextPage)[2].toLowerCase(), "go", true, nextPage) + '</div>';
  if (!dialog.open) dialog.showModal();
}
function openForm(type, key) {
  const prerequisites = {
    opening: [data.items.length, "Add items to the catalog before posting opening stock.", "catalog"],
    po: [data.items.length, "Add items to the catalog before creating a purchase order.", "catalog"],
    grn: [openOrders().length, "Create an open purchase order before posting a GRN.", "purchase"],
    castIssue: [locs(["Own foundry", "Job-work foundry", "Die holder"]).length, "Add a foundry or die-holder location before issuing ingot.", "catalog"],
    processIssue: [locs(["Processing department", "Processing vendor"]).length, "Add a location for the department or vendor that will process the castings.", "catalog"],
    assemble: [data.boms.some(bom => !bom.needsReview), "Save a reviewed fitting BOM before posting assembly.", "catalog"],
    dispatch: [data.items.length, "Add the items you will dispatch in Masters & BOMs.", "catalog"],
  };
  if (type === "go") { dialog.close(); page = key; render(); return; }
  const prerequisite = prerequisites[type];
  if (prerequisite && !prerequisite[0]) {
    showNoticeDialog(prerequisite[1], prerequisite[2]);
    return;
  }
  const values = { date: today(), location: stores().length === 1 ? stores()[0].id : "" };
  if (type === "item") Object.assign(values, { type: "Component", unit: "pcs", jalan: "0", route: stageNames.slice() });
  if (type === "route") Object.assign(values, { item: key, route: item(key).route.slice() });
  if (type === "bom") Object.assign(values, { item: key, lines: bomLines(key) });
  if (["po", "opening", "dispatch"].includes(type)) values.lines = [{}];
  if (type === "castReceive") values.lines = [];
  if (["grn", "closePo"].includes(type)) Object.assign(values, { order: key || (openOrders().length === 1 ? openOrders()[0].id : ""), lines: [{}] });
  if (type === "castReceive" || type === "processReceive") values.job = key;
  if (type === "assemble" || type === "rate") values.item = key;
  if (type === "rate") values.jalan = String((item(key)?.jalan ?? 0) / 1000);
  if (type === "adjust") values.direction = "Add";
  if (type === "reverse") values.target = key;
  form = { type, values, version: data.version, requestId: crypto.randomUUID() };
  dialog.innerHTML = '<form id="posting-form"><div class="dialog-head"><div><h2 id="dialog-title">' + h(entryTitles[type]) +
    '</h2><p>' + h(workspace === "demo" ? "Demo workspace" : "Trial workspace") + '</p></div><button class="action small" type="button" data-close>Close</button></div>' +
    '<div class="dialog-body"><div id="posting-fields"></div><p id="posting-error" class="form-error" role="alert"></p></div>' +
    '<div class="dialog-foot"><button class="action" type="button" data-close>Cancel</button><button class="action primary" type="submit">' +
    h(entryTitles[type]) + '</button></div></form>';
  $("#posting-fields", dialog).innerHTML = renderFields();
  if (!dialog.open) dialog.showModal();
  dialog.scrollTop = 0;
}

function refreshFields(focus) {
  $("#posting-fields", dialog).innerHTML = renderFields();
  if (focus) $(focus, dialog)?.focus({ preventScroll: true });
}
function changeField(event) {
  const target = event.target;
  if (!form || !target.matches("[data-field],[data-route]")) return;
  if (target.dataset.route) {
    const stage = target.dataset.route;
    form.values.route = target.checked ? [...form.values.route, stage] : form.values.route.filter(value => value !== stage);
    return;
  }
  const key = target.dataset.field;
  const index = target.hasAttribute("data-line") ? Number(target.dataset.line) : undefined;
  const row = values(index);
  row[key] = target.type === "checkbox" ? target.checked : target.value;
  if (event.type !== "change" || (target.tagName !== "SELECT" && key !== "make")) return;
  if (key === "item") {
    const product = item(row.item);
    row.stage = "";
    delete row.lot;
    delete row.make;
    if (product?.type === "Casting") {
      if (["po", "opening", "processIssue"].includes(form.type)) row.stage = product.route[0];
      if (form.type === "bom") row.stage = product.route.at(-1);
    }
    if (form.type === "bom" && index === undefined) form.values.lines = bomLines(row.item);
  }
  if (key === "location" || key === "stage") {
    delete row.lot;
    for (const line of row.lines ?? []) delete line.lot;
  }
  if (key === "order") form.values.lines = [{}];
  if (key === "make") delete row.lot;
  refreshFields("[data-field=" + key + "]" + (index === undefined ? ":not([data-line])" : '[data-line="' + index + '"]'));
}

async function post(event) {
  if (event.target.id !== "posting-form") return;
  event.preventDefault();
  if (saving) return;
  const current = form;
  const submitButton = $('button[type="submit"]', dialog);
  const errorLog = $("#posting-error", dialog);
  submitButton.disabled = true;
  errorLog.textContent = "";
  saving = true;
  try {
    const { date, ...posting } = current.values;
    let payload = posting;
    if (current.type === "catalog") {
      const file = $("#catalog-file", dialog).files[0];
      if (!file || file.size > 3_000_000) throw new Error("Choose a catalog JSON file under 3 MB.");
      try { payload = JSON.parse(await file.text()); }
      catch { throw new Error("This file is not valid JSON."); }
    }
    const response = await fetch("/api/workspace?workspace=" + workspace, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ type: current.type, date, data: payload, requestId: current.requestId, version: current.version }),
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error);
    data = result.workspace;
    dialog.close();
    render();
    setNotice((current.type === "reverse" ? "Reversal posted · " : "Saved · ") + result.id);
  } catch (error) {
    errorLog.textContent = error.message;
  } finally {
    saving = false;
    submitButton.disabled = false;
  }
}

function showRecord(id) {
  const row = data.history.find(record => record.id === id);
  if (!row) return;
  const details = row.data ?? {};
  const order = data.orders.find(record => record.id === id);
  const job = data.jobs.find(record => record.id === id);
  const processing = data.processes.find(record => record.id === id);
  let body = details.ref ? '<p>External reference <strong>' + h(details.ref) + '</strong></p>' : "";
  if (details.reason) body += '<p>Reason <strong>' + h(details.reason) + '</strong></p>';
  if (details.order || details.job) body += '<p>Related document ' + recordLink(details.order || details.job) + '</p>';
  if (row.type === "castReceive" || row.type === "grn" && details.lines?.some(line => line.weight)) {
    body += '<p>Recorded casting weights ' + h(details.lines?.filter(line => line.weight).map(line => line.weight + " kg" + (line.item ? " " + title(line.item) : " on PO line " + line.line)).join(", ") || "—") + '</p>';
    if (row.type === "castReceive") body += '<p>Scrap ' + h(details.scrap || 0) + ' kg · Jalan ' + h(details.loss || 0) + ' kg · Unused ingot returned ' + h(details.returned || 0) + ' kg</p>';
  }
  if (order) {
    body += table(["Item", "Ordered", "Received", "Difference"], order.lines.map(line => [
      sub(title(line.item), line.stage), h(qty(line.qty, unit(line.item))), h(qty(line.received, unit(line.item))),
      h(qty(line.received - line.qty, unit(line.item))),
    ]));
  }
  if (job) {
    const charged = job.qty - job.remaining - job.returned;
    const expected = Math.round(charged * job.jalan / 100000);
    body += '<p>Outstanding ' + h(qty(job.remaining, "kg")) + ' · Accepted weight ' + h(qty(job.acceptedWeight, "kg")) +
      ' · Scrap ' + h(qty(job.scrapWeight, "kg")) + ' · Unused ingot returned ' + h(qty(job.returned, "kg")) + '</p>' +
      '<p>Expected jalan ' + h(qty(expected, "kg")) + ' · Recorded ' + h(qty(job.actualLoss, "kg")) + ' · Variance ' + h(qty(job.actualLoss - expected, "kg")) + '</p>';
  }
  if (processing) body += '<p>Outstanding ' + h(n(processing.remaining)) + ' · Accepted ' + h(n(processing.accepted)) +
    ' · Rejected ' + h(n(processing.rejected)) + ' · Rework ' + h(n(processing.rework)) + '</p>';
  if (order || job || processing) {
    const receipts = data.history.filter(entry => entry.data?.order === id || entry.data?.job === id);
    if (receipts.length) body += '<p>Related postings ' + receipts.map(entry => recordLink(entry.id)).join(", ") + "</p>";
  }
  if (row.movements.length) body += table(["Item", "Place & stage", "Lot", "Change"], row.movements.map(move => [
    h(move.name), sub(move.place, move.stage), idText(move.lot), h((move.delta > 0 ? "+" : "") + qty(move.delta, move.unit)),
  ]));
  if (row.reversed) body += '<p>This posting was reversed.</p>';
  dialog.innerHTML = '<div class="dialog-head"><div><h2 id="dialog-title">' + h(row.id) + '</h2><p>' + h(row.date + " · " + row.description) +
    '</p></div><button class="action small" type="button" data-close>Close</button></div><div class="dialog-body">' +
    (body || empty("This entry did not move stock.")) + '</div><div class="dialog-foot">' +
    (data.nextReversal === id && data.version > 1 ? action("Reverse posting", "reverse", false, id) : "") + '</div>';
  if (!dialog.open) dialog.showModal();
  dialog.scrollTop = 0;
}

function exportJournal() {
  const header = ["Posting", "Type", "Date", "Description", "External reference", "Item", "Location", "Stage", "Lot", "Quantity change", "Unit"];
  const lines = data.history.slice().reverse().flatMap(row => {
    const record = [row.id, postingNames[row.type], row.date, row.description, row.data?.ref];
    return row.movements.length ? row.movements.map(move => [...record, move.name, move.place, move.stage, move.lot, move.delta / 1000, move.unit]) : [[...record, "", "", "", "", "", ""]];
  });
  const escape = value => {
    let string = String(value ?? "");
    if (typeof value !== "number" && /^[\s=+\-@]/.test(string)) string = "'" + string;
    return '"' + string.replace(/"/g, '""') + '"';
  };
  const csv = [header, ...lines].map(row => row.map(escape).join(",")).join("\r\n");
  const file = URL.createObjectURL(new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = file;
  link.download = "inventory-" + workspace + "-" + today() + ".csv";
  link.click();
  setTimeout(() => URL.revokeObjectURL(file), 1000);
}

document.addEventListener("click", async event => {
  const button = event.target.closest("button");
  if (!button || saving) return;
  const d = button.dataset;
  if (d.workspace && d.workspace !== workspace) {
    try {
      const next = await load(d.workspace);
      workspace = d.workspace;
      data = next;
      localStorage.setItem("foundry-pilot-workspace", workspace);
      page = "overview";
      query = stockType = stockLocation = journalType = "";
      render();
    } catch (error) { setNotice(error.message); }
  } else if (d.page) {
    page = d.page;
    if (d.filter) stockType = d.filter;
    render();
    main.focus();
    window.scrollTo(0, 0);
  } else if (Object.hasOwn(d, "close")) dialog.close();
  else if (d.action) openForm(d.action, d.key);
  else if (d.record) showRecord(d.record);
  else if (Object.hasOwn(d, "export")) exportJournal();
  else if (Object.hasOwn(d, "add")) {
    form.values.lines.push({});
    refreshFields('[data-line="' + (form.values.lines.length - 1) + '"]');
  } else if (Object.hasOwn(d, "remove")) {
    form.values.lines.splice(Number(d.remove), 1);
    refreshFields("[data-add]");
  }
});

document.addEventListener("input", event => {
  const target = event.target;
  if (target.id === "stock-search") {
    query = target.value;
    el("#stock-rows").innerHTML = stockTable();
  } else if (target.id === "catalog-search") {
    const needle = target.value.trim().toLowerCase();
    for (const tr of document.querySelectorAll("#catalog-rows tbody tr")) tr.hidden = !tr.textContent.toLowerCase().includes(needle);
  } else if (target.tagName === "INPUT" && target.type !== "checkbox") changeField(event);
});
document.addEventListener("change", event => {
  const target = event.target;
  if (target.id === "journal-type") { journalType = target.value; render(); el("#journal-type").focus(); }
  else if (target.id === "stock-type") { stockType = target.value; el("#stock-rows").innerHTML = stockTable(); }
  else if (target.id === "stock-location") { stockLocation = target.value; el("#stock-rows").innerHTML = stockTable(); }
  else changeField(event);
});
dialog.addEventListener("cancel", event => { if (saving) event.preventDefault(); });
dialog.addEventListener("close", () => { form = null; });
document.addEventListener("submit", post);

try {
  data = await load();
  render();
} catch (error) {
  main.innerHTML = heading("Inventory workspace", error.message);
}
