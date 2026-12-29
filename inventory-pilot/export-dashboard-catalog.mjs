import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";

const directory = dirname(fileURLToPath(import.meta.url));
for (const name of [".env.local", ".env"]) {
  try { process.loadEnvFile(join(directory, "..", name)); }
  catch (error) { if (error.code !== "ENOENT") throw error; }
}
const connectionString = process.env.DATABASE_URL;
if (!connectionString) throw new Error("The dashboard's DATABASE_URL is required for this one-time export.");
const schema = new URL(connectionString).searchParams.get("schema") || "public";
if (!/^[a-z_][a-z_0-9]*$/i.test(schema)) throw new Error("Invalid dashboard schema name.");
const db = new pg.Client({ connectionString, connectionTimeoutMillis: 9000, statement_timeout: 12000 });
const read = async sql => (await db.query(sql)).rows;
const units = value => {
  const unit = value?.trim() || "pcs";
  if (/^(nos?\.?|number|pcs?\.?|pieces?|each|units?)$/i.test(unit)) return "pcs";
  if (/^(kgs?\.?|kilograms?)$/i.test(unit)) return "kg";
  return unit;
};
try {
  await db.connect();
  await db.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
  await db.query('SET LOCAL search_path TO "' + schema + '"');
  const materials = await read('SELECT id, "companyItemName" AS name, "itemCode" AS code, unit FROM "RawMaterial" WHERE status = \'ACTIVE\' AND "deletedAt" IS NULL ORDER BY id');
  const castings = await read('SELECT id, "castingItemName" AS name, "castingCode" AS code FROM casting_masters WHERE status = \'ACTIVE\' AND "deletedAt" IS NULL ORDER BY id');
  const fittings = await read(`SELECT v.id, v.sku AS code,
    coalesce(nullif(p."displayName", ''), p.name) AS family,
    coalesce(nullif(v."displayName", ''), v.variant) AS name
    FROM "ProductVariant" v JOIN "Product" p ON p.id = v."productId"
    WHERE v.status = 'ACTIVE' AND p.status = 'ACTIVE' AND p."deletedAt" IS NULL ORDER BY v.id`);
  const recipes = await read(`SELECT b."variantId" AS fitting, i."rawMaterialId" AS material, i."castingMasterId" AS casting, i."qtyPerUnit" AS qty
    FROM variant_boms b JOIN variant_bom_items i ON i."bomId" = b.id
    WHERE b."isActive" ORDER BY b.id, i."sortOrder", i.id`);
  await db.query("COMMIT");

  const codes = new Set();
  function item(row, prefix, type, unit) {
    const source = prefix + "-" + row.id;
    const base = row.code?.trim() || source;
    let code = base;
    if (codes.has(code.toLowerCase())) code = prefix + "-" + base;
    if (codes.has(code.toLowerCase())) code = source;
    codes.add(code.toLowerCase());
    return { source, code, name: row.name.trim().slice(0, 180), type, unit };
  }
  const items = [
    ...materials.map(row => item(row, "RM", units(row.unit) === "kg" && /\bingots?\b/i.test(row.name) ? "Ingot" : "Component", units(row.unit))),
    ...castings.map(row => item(row, "CAST", "Casting", "pcs")),
    ...fittings.map(row => item({ ...row, name: row.name && row.name !== row.family ? row.family + " / " + row.name : row.family }, "FIT", "Fitting", "pcs")),
  ];
  const ids = new Set(items.map(row => row.source));
  const byFitting = new Map();
  const invalidBoms = new Set();
  for (const row of recipes) {
    const fitting = "FIT-" + row.fitting;
    if (!ids.has(fitting)) continue;
    const input = row.casting ? "CAST-" + row.casting : "RM-" + row.material;
    if (!ids.has(input) || row.qty <= 0) { invalidBoms.add(fitting); continue; }
    const lines = byFitting.get(fitting) ?? [];
    lines.push({ item: "CAT:" + input, qty: row.qty, stage: row.casting ? "Painted" : "" });
    byFitting.set(fitting, lines);
  }
  const boms = [...byFitting].filter(([fitting]) => !invalidBoms.has(fitting))
    .map(([fitting, lines]) => ({ item: "CAT:" + fitting, lines }));
  const target = resolve(process.argv[2] || join(directory, ".data", "dashboard-catalog.json"));
  await mkdir(dirname(target), { recursive: true });
  await writeFile(target, JSON.stringify({ items, boms }, null, 2) + "\n", { flag: "wx" });
  console.log("Exported " + items.length + " items and " + boms.length + " BOMs for review to " + target);
  if (invalidBoms.size) console.log("Skipped " + invalidBoms.size + " BOMs with inactive or incomplete components.");
} catch (error) {
  process.exitCode = 1;
  console.error("Catalog export failed (" + (error.code || error.name) + "). Check dashboard access and the output path.");
} finally {
  await db.end().catch(() => {});
}
