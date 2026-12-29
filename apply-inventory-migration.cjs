// One-off: applies migration 20261214100000_selective_inventory_tracking and records it
// in _prisma_migrations (same as `prisma migrate resolve --applied`). Safe to re-run.
require("dotenv/config");
const { Client } = require("pg");
const crypto = require("crypto");

const NAME = "20261214100000_selective_inventory_tracking";
const FILE_SQL = "-- Selective (per-material) inventory tracking.\n-- Additive only: existing behaviour is unchanged until trackingMode is set to SELECTED.\nCREATE TYPE \"InventoryTrackingMode\" AS ENUM ('ALL', 'SELECTED');\n\nALTER TABLE \"inventory_settings\"\n    ADD COLUMN \"trackingMode\" \"InventoryTrackingMode\" NOT NULL DEFAULT 'ALL',\n    ADD COLUMN \"stockResetAt\" TIMESTAMP(3);\n\nALTER TABLE \"RawMaterial\"\n    ADD COLUMN \"trackStock\" BOOLEAN NOT NULL DEFAULT false,\n    ADD COLUMN \"stockTrackingStartedAt\" TIMESTAMP(3);\n\nALTER TABLE \"casting_masters\"\n    ADD COLUMN \"trackStock\" BOOLEAN NOT NULL DEFAULT false,\n    ADD COLUMN \"stockTrackingStartedAt\" TIMESTAMP(3);\n\n-- BOM quantities can be fractional for raw materials (kg, metres). Existing whole numbers convert exactly.\nALTER TABLE \"variant_bom_items\"\n    ALTER COLUMN \"qtyPerUnit\" TYPE DECIMAL(14,3) USING \"qtyPerUnit\"::DECIMAL(14,3),\n    ALTER COLUMN \"qtyPerUnit\" SET DEFAULT 1;\n";
const CHECKSUM = "4719087ffbfc9069038ed70d884f926301a56c4f55aab4ca2328bf8a16ab7b31";

// Idempotent version of the same statements.
const STEPS = [
  `DO $$ BEGIN CREATE TYPE "InventoryTrackingMode" AS ENUM ('ALL', 'SELECTED'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;`,
  `ALTER TABLE "inventory_settings" ADD COLUMN IF NOT EXISTS "trackingMode" "InventoryTrackingMode" NOT NULL DEFAULT 'ALL', ADD COLUMN IF NOT EXISTS "stockResetAt" TIMESTAMP(3);`,
  `ALTER TABLE "RawMaterial" ADD COLUMN IF NOT EXISTS "trackStock" BOOLEAN NOT NULL DEFAULT false, ADD COLUMN IF NOT EXISTS "stockTrackingStartedAt" TIMESTAMP(3);`,
  `ALTER TABLE "casting_masters" ADD COLUMN IF NOT EXISTS "trackStock" BOOLEAN NOT NULL DEFAULT false, ADD COLUMN IF NOT EXISTS "stockTrackingStartedAt" TIMESTAMP(3);`,
  `ALTER TABLE "variant_bom_items" ALTER COLUMN "qtyPerUnit" TYPE DECIMAL(14,3) USING "qtyPerUnit"::DECIMAL(14,3), ALTER COLUMN "qtyPerUnit" SET DEFAULT 1;`,
];

(async () => {
  if (crypto.createHash("sha256").update(FILE_SQL).digest("hex") !== CHECKSUM) throw new Error("checksum mismatch");
  const client = new Client({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false } });
  await client.connect();
  const db = await client.query("select current_database() db, inet_server_addr() addr");
  console.log("Connected to database:", db.rows[0].db);

  const existing = await client.query(`select migration_name, finished_at from "_prisma_migrations" where migration_name = $1`, [NAME]);
  await client.query("BEGIN");
  try {
    for (const step of STEPS) await client.query(step);
    if (!existing.rows.length) {
      await client.query(
        `insert into "_prisma_migrations" (id, checksum, finished_at, migration_name, logs, rolled_back_at, started_at, applied_steps_count)
         values ($1, $2, now(), $3, null, null, now(), 1)`,
        [crypto.randomUUID(), CHECKSUM, NAME],
      );
    }
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  }

  const cols = await client.query(`
    select table_name, column_name, data_type from information_schema.columns
    where (table_name, column_name) in (('inventory_settings','trackingMode'),('inventory_settings','stockResetAt'),
      ('RawMaterial','trackStock'),('RawMaterial','stockTrackingStartedAt'),('casting_masters','trackStock'),
      ('casting_masters','stockTrackingStartedAt'),('variant_bom_items','qtyPerUnit'))
    order by table_name, column_name`);
  for (const row of cols.rows) console.log(`  ok  ${row.table_name}.${row.column_name} (${row.data_type})`);
  const mig = await client.query(`select migration_name, finished_at from "_prisma_migrations" where migration_name = $1`, [NAME]);
  console.log(cols.rows.length === 7 && mig.rows.length ? "MIGRATION APPLIED SUCCESSFULLY" : "SOMETHING IS MISSING - send this output to Claude");
  await client.end();
})().catch((error) => { console.error("FAILED:", error.message); process.exit(1); });
