import { createHash } from "node:crypto";
import { mkdirSync, readFileSync } from "node:fs";
import { basename, dirname, extname } from "node:path";
import xlsx from "xlsx";
import { openMaterialRegister } from "./material-register.mjs";
import { openPilot, pilotDatabasePath } from "./server.mjs";

const sourcePath = process.argv[2];
if (!sourcePath) throw new Error('Usage: node inventory-pilot/import-material-register.mjs "path to Rajesh Pandey.xlsx"');
const input = readFileSync(sourcePath);
const workbook = xlsx.read(input, { cellFormula: true, cellNF: true, cellText: true });
const [sheet] = workbook.SheetNames;
const data = workbook.Sheets[sheet];
if (workbook.SheetNames.length !== 1 || !["Date", "In", "Out Scrap", "Out Ladi"].every((header, i) =>
  data[xlsx.utils.encode_cell({ r: 1, c: i })]?.v === header)) {
  throw new Error("This import expects one sheet with Date, In, Out Scrap and Out Ladi in A2:D2.");
}

const byRow = new Map();
for (const [address, cell] of Object.entries(data)) {
  if (address.startsWith("!") || (cell.v == null && !cell.f)) continue;
  const row = xlsx.utils.decode_cell(address).r + 1;
  if (!byRow.has(row)) byRow.set(row, {});
  byRow.get(row)[address.replace(/\d+$/, "")] = {
    value: cell.v ?? null, display: cell.w ?? String(cell.v ?? ""), type: cell.t,
    ...(cell.z && cell.z !== "General" ? { format: cell.z } : {}),
    ...(cell.f ? { formula: "=" + cell.f } : {}),
  };
}
const rows = [...byRow].sort(([a], [b]) => a - b).map(([row, cells]) => ({ row, cells }));
const finalBalance = rows.findLast(({ cells }) => /^total stoc+k$/i.test(cells.A?.value ?? "") && cells.B?.type === "n");
const closingNote = finalBalance && byRow.get(finalBalance.row + 1)?.A?.value;
if (!finalBalance || typeof closingNote !== "string") throw new Error("The workbook's last reported balance or its closing note is missing.");
const review = [];
if (data.A119?.w === "9-6-25" && data.A118?.v === "1--6-25" && data.A122?.v === "30-6-25") {
  review.push({ row: 119, message: "The June section mixes date formats. Excel stores this row as 6 September 2025. Confirm the intended date against the original slip." });
}
if (data.A165?.v != null && data.A165.v === data.A169?.v && data.B165?.v === data.B169?.v && data.C165?.v === data.C169?.v) {
  review.push({ row: 164, message: "Rows 164–169 repeat weights and dates across the start of the August section. Compare with the original slips." });
}
if (data.A195?.v === "20-9-5") {
  review.push({ row: 195, message: "The source date reads 20-9-5. Confirm the year against the original slip." });
}
if (/C265:/i.test(data.C287?.f ?? "") && /\+C265/i.test(data.C289?.f ?? "")) {
  review.push({ row: 287, message: "The scrap subtotal includes the opening weight in C265. C289 adds C265 again." });
}
if (data.B352?.v > 0 && data.C358?.v < 0 && /^we need to give/i.test(data.A353?.v ?? "")) {
  review.push({ row: 352, message: "B352 shows a positive balance. The note below it and the next opening in C358 treat it as an amount owed to the foundry." });
}

const source = {
  summary: {
    file: basename(sourcePath), sheet, rowCount: rows.length, account: basename(sourcePath, extname(sourcePath)),
    reported: { row: finalBalance.row, weight: finalBalance.cells.B.value, note: closingNote },
  },
  review,
  rows,
};
const file = pilotDatabasePath();
mkdirSync(dirname(file), { recursive: true });
const { db } = openPilot(file);
try {
  const imported = openMaterialRegister(db).importArchive(createHash("sha256").update(input).digest("hex"), source);
  console.log(imported ? `Archived ${rows.length} source rows. The reported balance is ready for review.` : "This workbook is already archived.");
} finally {
  db.close();
}
