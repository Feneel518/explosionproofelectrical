const main = document.querySelector("#material-main");
const dialog = document.querySelector("#material-dialog");
const notice = document.querySelector("#notice");
const escape = value => String(value ?? "").replace(/[&<>"']/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);
const amount = value => (value / 10000).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 4 });
const formatDate = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeZone: "UTC" });
const formatMonth = new Intl.DateTimeFormat("en-IN", { month: "long", year: "numeric", timeZone: "UTC" });
const displayDate = date => formatDate.format(new Date(date));
const types = {
  inward: "Inward", scrap: "Outward scrap", ladi: "Outward ladi",
  reject: "Reject deduction", adjustment: "Adjustment", invoice: "Invoice reference",
};
const button = (label, action, primary = false) =>
  `<button type="button" class="action${primary ? " primary" : ""}" data-material="${action}">${label}</button>`;
const rowId = id => "MR-" + String(id).padStart(4, "0");
const signed = value => (value > 0 ? "+" : value < 0 ? "−" : "") + amount(Math.abs(value));
const side = value => value > 0 ? "Foundry owes us" : value < 0 ? "We owe the foundry" : "Settled";

let data;
let archive;
let view = "register";
let month = "";
let requestId;
let saving = false;
let timer;
let viewVersion = 0;

async function api(path, options) {
  const response = await fetch("/api/materials" + path, options);
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || "The register could not load.");
  return result;
}

function table(headers, rows, empty) {
  if (!rows.length) return `<p class="empty">${empty}</p>`;
  return `<div class="table-wrap" role="region" aria-label="Register table" tabindex="0"><table>
    <thead><tr>${headers.map(label => `<th scope="col">${label}</th>`).join("")}</tr></thead>
    <tbody>${rows.map(cells => `<tr>${cells.map(cell => `<td>${cell}</td>`).join("")}</tr>`).join("")}</tbody>
  </table></div>`;
}

function period() {
  const rows = data.entries.filter(row => !month || row.date.startsWith(month));
  const opening = month ? (data.entries.findLast(row => row.date.slice(0, 7) < month)?.balance ?? data.opening.delta) : data.opening.delta;
  return { rows, opening, closing: rows.at(-1)?.balance ?? opening };
}

function registerPage() {
  const source = data.archive;
  const opening = data.opening;
  const name = opening?.account ?? source?.account ?? "Foundry account";
  const header = `<header class="page-head"><div><h1>Material register</h1><p>${escape(name)}</p></div>
    <div class="head-actions">${opening ? button("Add entry", "entry", true) : button("Confirm opening balance", "opening", true)}</div></header>`;
  if (!opening) {
    const reported = source?.reported;
    return header + `<section class="material-opening">
      <div><h2>${reported ? "Last balance recorded in Excel" : "Opening balance"}</h2>
        ${reported ? `<strong>${amount(Math.round(Math.abs(reported.weight) * 10000))} <small>kg</small></strong><p>${side(reported.weight)}</p>` : ""}
      </div>
      <div><p>${reported ? "Confirm the actual balance and the date you want to start using this register."
        : "Enter the balance agreed with the foundry and its effective date."}</p>
        ${reported ? `<button type="button" class="text-button" data-view="archive">Review the workbook history</button>` : ""}
      </div>
    </section>`;
  }

  const { rows, opening: openingWeight, closing } = period();
  const months = [...new Set([data.today.slice(0, 7), opening.date.slice(0, 7), ...data.entries.map(row => row.date.slice(0, 7))])].sort().reverse();
  const total = test => rows.reduce((sum, row) => sum + test(row), 0);
  const inward = total(row => row.type === "inward" ? row.gross : 0);
  const outward = total(row => row.credit);
  const loss = total(row => row.loss);
  const adjustments = total(row => ["adjustment", "reject"].includes(row.type) ? row.delta : 0);
  const summary = `<section class="material-statement" aria-label="Balance statement">
    <div class="material-balance"><h2>${month ? "Closing balance" : "Current balance"}</h2>
      <strong>${amount(Math.abs(closing))} <small>kg</small></strong><p>${side(closing)}</p></div>
    <dl class="material-breakdown">
      <div><dt>Opening balance</dt><dd>${signed(openingWeight)}</dd></div>
      <div><dt>Outward after jalan</dt><dd>${signed(outward)}</dd></div>
      <div><dt>Inward</dt><dd>${signed(-inward)}</dd></div>
      <div><dt>Rejects &amp; adjustments</dt><dd>${signed(adjustments)}</dd></div>
    </dl>
    <p class="material-loss">Jalan deducted from outward weight <b>${amount(loss)} kg</b></p>
  </section>`;
  const controls = `<label class="material-period">Period <select id="material-month"><option value="">Since opening</option>
    ${months.map(value => `<option value="${value}"${month === value ? " selected" : ""}>${formatMonth.format(new Date(value + "-01"))}</option>`).join("")}</select></label>
    ${rows.length ? button("Export CSV", "export") : ""}`;
  const journal = table(["Date", "Entry", "Weight (kg)", "Jalan (kg)", "Balance change (kg)", "Balance (kg)", "Reference / note"],
    rows.slice().reverse().map(row => [
      displayDate(row.date), `${types[row.type]} <span class="sub">${rowId(row.id)}</span>`,
      `<div class="num">${row.gross == null ? "—" : amount(row.gross)}</div>`,
      `<div class="num">${row.rate == null ? "—" : amount(row.loss) + `<span class="sub">${row.rate / 100}%</span>`}</div>`,
      `<div class="num">${row.type === "invoice" ? "—" : signed(row.delta)}</div>`,
      `<div class="num">${signed(row.balance)}</div>`,
      `<div class="material-reference">${escape(row.ref || row.note || "—")}${row.ref && row.note ? `<span class="sub">${escape(row.note)}</span>` : ""}</div>`,
    ]), "No entries in this period.");
  return header + summary + `<section class="panel"><header class="panel-head"><div><h2>Entries</h2>
    <p>Register opened ${displayDate(opening.date)}${opening.ref ? " · " + escape(opening.ref) : ""}</p></div><div class="actions">${controls}</div></header>${journal}</section>`;
}

const cell = (row, column) => escape(row.cells[column]?.display ?? "");

function archivePage() {
  const header = `<header class="page-head"><div><h1>Workbook history</h1><p>${escape(archive?.summary.file ?? "")}</p></div></header>`;
  if (!archive) return header + '<section class="panel"><p class="empty">No workbook has been archived.</p></section>';
  const review = archive.review.map(({ row, message }) =>
    `<li><button type="button" class="text-button" data-source-row="${row}">Row ${row}</button><span>${escape(message)}</span></li>`).join("");
  const reported = archive.summary.reported;
  return header + `<section class="panel"><header class="panel-head"><h2>Reconciliation notes</h2></header><ul class="material-review">
    <li><button type="button" class="text-button" data-source-row="${reported.row}">Row ${reported.row}</button><span>Last reported balance
      <b>${amount(Math.round(Math.abs(reported.weight) * 10000))} kg</b>. ${escape(reported.note)}</span></li>
    ${review}</ul></section>
    <section class="panel"><header class="panel-head"><div><h2>Source rows</h2><p>${escape(archive.summary.sheet)} · ${archive.summary.rowCount} rows</p></div>
      <label class="material-period">Find a row <input id="material-search" type="search" placeholder="Date, amount or invoice"></label></header>
      <div id="archive-rows">${archiveRows("")}</div></section>`;
}

function archiveRows(search) {
  const needle = search.trim().toLowerCase();
  const rows = archive.rows.filter(row => !needle || String(row.row) === needle ||
    Object.values(row.cells).some(value => value.display.toLowerCase().includes(needle)));
  return table(["Excel row", "Date / label", "Inward", "Out scrap", "Out ladi"], rows.map(row => [
    `<button type="button" class="text-button" data-source-row="${row.row}">${row.row}</button>`,
    cell(row, "A"), cell(row, "B"), cell(row, "C"), cell(row, "D"),
  ]), "No workbook rows match your search.");
}

async function render() {
  const version = ++viewVersion;
  for (const button of document.querySelectorAll("[data-view]")) {
    if (button.closest("nav")) {
      if (button.dataset.view === view) button.setAttribute("aria-current", "page");
      else button.removeAttribute("aria-current");
    }
  }
  try {
    if (view === "archive") {
      if (archive === undefined) archive = await api("/archive");
      if (version === viewVersion) main.innerHTML = archivePage();
    } else {
      main.innerHTML = registerPage();
    }
  } catch (error) {
    if (version === viewVersion) main.textContent = error.message;
  }
}

function sourceRow(number) {
  const row = archive.rows.find(row => row.row === number);
  if (!row) return;
  showDialog("Excel row " + row.row, table(["Cell", "Displayed value", "Formula or format"],
    Object.entries(row.cells).map(([column, value]) => [
      column + row.row, escape(value.display), escape(value.formula ?? value.format ?? ""),
    ]), "This source row is empty."));
}

function showDialog(title, contents, submit) {
  dialog.innerHTML = `<form id="material-form"><div class="dialog-head"><h2 id="material-dialog-title">${title}</h2>
    <button type="button" class="action small" data-material="close">Close</button></div>
    <div class="dialog-body">${contents}<p id="material-error" class="form-error" role="alert"></p></div>
    ${submit ? `<div class="dialog-foot"><button class="action primary" type="submit">${submit}</button></div>` : ""}</form>`;
  dialog.showModal();
}

function input(label, name, attributes = "") {
  return `<label class="field">${label}<input name="${name}" ${attributes}></label>`;
}

function sideField(value = "", opening = false) {
  return `<label class="field">Balance direction<select name="side" required>
    <option value="">Select a direction</option>
    <option value="foundry-owes"${value === "foundry-owes" ? " selected" : ""}>${opening ? "Foundry owes us" : "Add to our credit"}</option>
    <option value="we-owe"${value === "we-owe" ? " selected" : ""}>${opening ? "We owe the foundry" : "Subtract from our credit"}</option>
  </select></label>`;
}

const weightAttrs = 'type="number" max="9999999.9999" step="0.0001"';

function entryForm(opening) {
  requestId = crypto.randomUUID();
  const source = data.archive;
  const reported = source?.reported?.weight;
  const dateAttrs = `type="date" required max="${data.today}"`;
  if (opening) {
    showDialog("Confirm opening balance", `<div class="form-grid">
      ${input("Foundry account", "account", `required maxlength="180" value="${escape(source?.account)}"`)}
      ${input("Opening date", "date", dateAttrs)}
      ${input("Confirmed balance (kg)", "weight", `${weightAttrs} min="0" required value="${reported == null ? "" : Math.abs(reported)}"`)}
      ${sideField(reported > 0 ? "foundry-owes" : reported < 0 ? "we-owe" : "", true)}
      ${input("Reference", "ref", `maxlength="180" value="${source ? escape("Excel row " + source.reported.row) : ""}"`)}
      ${input("Note", "note", 'maxlength="180"')}
      <p class="form-hint wide">Enter an agreed balance as of the opening date. Enter zero for a settled account.</p>
    </div>`, "Save opening balance");
    toggleOpeningSide();
  } else {
    showDialog("Add material entry", `<div class="form-grid">
      ${input("Date", "date", `${dateAttrs} min="${data.opening.date}" value="${data.today}"`)}
      <label class="field">Entry type<select name="type">${Object.entries(types).map(([value, label]) =>
        `<option value="${value}">${label}</option>`).join("")}</select></label>
      <div id="material-extra" class="form-grid wide"></div>
    </div>`, "Save entry");
    entryFields("inward");
  }
  dialog.querySelector("form").dataset.opening = String(opening);
}

function entryFields(type) {
  const extra = dialog.querySelector("#material-extra");
  const previous = Object.fromEntries(new FormData(dialog.querySelector("form")));
  const outward = type === "scrap" || type === "ladi";
  const invoice = type === "invoice";
  const reason = type === "reject" || type === "adjustment";
  const weightLabel = invoice ? "Billed weight (kg, optional)" : outward ? "Gross weight (kg)" : "Weight (kg)";
  extra.innerHTML = input(weightLabel, "weight", `${weightAttrs} min="0.0001" ${invoice ? "" : "required"} value="${escape(previous.weight)}"`) +
    (outward ? input("Jalan (%)", "rate", `type="number" min="0" max="100" step="0.01" required value="${type === "scrap" ? 6 : 3}"`) : "") +
    (type === "adjustment" ? sideField() : "") +
    input(invoice ? "Invoice reference" : "Challan or document reference", "ref", `maxlength="180" ${invoice ? "required" : ""} value="${escape(previous.ref)}"`) +
    input(reason ? "Reason" : "Note", "note", `maxlength="180" ${reason ? "required" : ""} value="${escape(previous.note)}"`) +
    (outward ? '<output id="material-credit" class="form-hint wide"></output>' : invoice ?
      '<p class="form-hint wide">The invoice reference is saved with the statement. It carries zero balance change.</p>' : "");
  previewCredit();
}

function previewCredit() {
  const output = dialog.querySelector("#material-credit");
  if (!output) return;
  const form = dialog.querySelector("form");
  const weight = Math.round(Number(form.elements.weight.value) * 10000);
  const rate = Math.round(Number(form.elements.rate.value) * 100);
  const loss = Math.round(weight * rate / 10000);
  output.textContent = form.elements.weight.value && form.elements.rate.value && form.elements.weight.validity.valid && form.elements.rate.validity.valid
    ? "Jalan " + amount(loss) + " kg · Credit " + amount(weight - loss) + " kg"
    : "Enter the gross weight and jalan to see the credit.";
}

function toggleOpeningSide() {
  const form = dialog.querySelector("form");
  form.elements.side.disabled = form.elements.weight.value !== "" && Number(form.elements.weight.value) === 0;
}

function exportCsv() {
  const { rows, opening } = period();
  const columns = ["Date", "Entry", "Type", "Gross kg", "Jalan %", "Jalan kg", "Change kg", "Balance kg", "Reference", "Note"];
  const lines = [
    [month && month + "-01" > data.opening.date ? month + "-01" : data.opening.date,
      "", "Opening balance", "", "", "", "", opening / 10000, month ? "" : data.opening.ref, month ? "" : data.opening.note],
    ...rows.map(row => [row.date, rowId(row.id), types[row.type], row.gross == null ? "" : row.gross / 10000,
      row.rate == null ? "" : row.rate / 100, row.loss / 10000, row.delta / 10000, row.balance / 10000, row.ref, row.note]),
  ];
  const csv = [columns, ...lines].map(row => row.map(value => {
    const text = String(value ?? "");
    const safe = typeof value === "string" && /^[\s=+\-@]/.test(text) ? "'" + text : text;
    return '"' + safe.replace(/"/g, '""') + '"';
  }).join(",")).join("\r\n");
  const url = URL.createObjectURL(new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = "material-register-" + (month || data.today) + ".csv";
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

document.addEventListener("click", async event => {
  const button = event.target.closest("button");
  if (!button || saving) return;
  const target = button.dataset;
  if (target.view && data) {
    view = target.view;
    await render();
    main.focus();
  } else if (target.sourceRow) sourceRow(Number(target.sourceRow));
  else if (target.material === "opening" || target.material === "entry") entryForm(target.material === "opening");
  else if (target.material === "close") dialog.close();
  else if (target.material === "export") exportCsv();
});

document.addEventListener("change", event => {
  if (event.target.id === "material-month") {
    month = event.target.value;
    render();
    document.querySelector("#material-month").focus();
  } else if (dialog.contains(event.target) && event.target.name === "type") {
    entryFields(event.target.value);
  }
});

document.addEventListener("input", event => {
  if (event.target.id === "material-search") {
    document.querySelector("#archive-rows").innerHTML = archiveRows(event.target.value);
  } else if (dialog.contains(event.target)) {
    if (event.target.form?.dataset.opening === "true" && event.target.name === "weight") toggleOpeningSide();
    previewCredit();
  }
});

dialog.addEventListener("cancel", event => { if (saving) event.preventDefault(); });
dialog.addEventListener("submit", async event => {
  event.preventDefault();
  if (saving || !event.submitter) return;
  const form = event.target;
  const details = Object.fromEntries(new FormData(form));
  const errorMessage = dialog.querySelector("#material-error");
  if (form.dataset.opening === "true") details.type = "opening";
  errorMessage.textContent = "";
  saving = event.submitter.disabled = true;
  try {
    const result = await api("", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...details, requestId }),
    });
    data = result.register;
    month = "";
    dialog.close();
    await render();
    main.querySelector('[data-material="entry"]')?.focus();
    notice.textContent = details.type === "opening" ? "Opening balance saved." : "Saved " + rowId(result.id) + ".";
    clearTimeout(timer);
    timer = setTimeout(() => { notice.textContent = ""; }, 3600);
  } catch (error) {
    errorMessage.textContent = error.message;
  } finally {
    saving = event.submitter.disabled = false;
  }
});

try {
  data = await api("");
  await render();
} catch (error) {
  main.textContent = error.message;
}
