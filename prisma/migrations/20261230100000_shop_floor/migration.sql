-- Additive only: no existing row is changed or removed.
ALTER TYPE "StockReferenceType" ADD VALUE IF NOT EXISTS 'SHOP_ENTRY';

ALTER TABLE "RawMaterial" ADD COLUMN "jalanPercent" DECIMAL(5,2), ADD COLUMN "weightTolerancePercent" DECIMAL(5,2);
ALTER TABLE "casting_masters" ADD COLUMN "needsMachining" BOOLEAN NOT NULL DEFAULT true, ADD COLUMN "needsDrilling" BOOLEAN NOT NULL DEFAULT true, ADD COLUMN "needsPainting" BOOLEAN NOT NULL DEFAULT true, ADD COLUMN "photoUrl" TEXT;
ALTER TABLE "goods_receipt_note_items" ADD COLUMN "billQty" DECIMAL(14,3);

CREATE TYPE "CastingMakerKind" AS ENUM ('FOUNDRY', 'DIE_HOLDER', 'VENDOR');

CREATE TYPE "CastingRateBasis" AS ENUM ('KG', 'PIECE');

CREATE TYPE "ShopEntryKind" AS ENUM ('METAL_GIVEN', 'METAL_RETURNED', 'BALANCE_SET', 'CASTINGS_IN', 'WORK', 'REJECT', 'ASSEMBLY', 'COUNT');

CREATE TYPE "ShopPlace" AS ENUM ('NEW', 'MACHINED', 'DRILLED', 'PAINT', 'STOCK');

CREATE TABLE "casting_makers" (
    "id" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "name" TEXT NOT NULL,
    "kind" "CastingMakerKind" NOT NULL,
    "phone" TEXT,
    "rateBasis" "CastingRateBasis" NOT NULL DEFAULT 'KG',
    "defaultRate" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdById" TEXT,
    "updatedById" TEXT,

    CONSTRAINT "casting_makers_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "shop_entries" (
    "id" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "entryNo" INTEGER NOT NULL,
    "entryFy" TEXT NOT NULL,
    "kind" "ShopEntryKind" NOT NULL,
    "date" TIMESTAMP(3) NOT NULL,
    "makerId" TEXT,
    "variantId" TEXT,
    "qty" INTEGER,
    "billNo" TEXT,
    "workerName" TEXT,
    "notes" TEXT,
    "createdById" TEXT,
    "undoneAt" TIMESTAMP(3),
    "undoneById" TEXT,

    CONSTRAINT "shop_entries_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "shop_moves" (
    "id" TEXT NOT NULL,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "entryId" TEXT NOT NULL,
    "rawMaterialId" TEXT,
    "castingMasterId" TEXT,
    "fromPlace" "ShopPlace",
    "toPlace" "ShopPlace",
    "qty" DECIMAL(14,3) NOT NULL DEFAULT 0,
    "weightKg" DECIMAL(14,3),
    "jalanPercent" DECIMAL(5,2),
    "accountKg" DECIMAL(14,3) NOT NULL DEFAULT 0,
    "rejectedQty" INTEGER NOT NULL DEFAULT 0,
    "rejectedWeightKg" DECIMAL(14,3),
    "ownMaterial" BOOLEAN NOT NULL DEFAULT false,
    "rateBasis" "CastingRateBasis",
    "rate" DECIMAL(10,2),
    "materialRatePerKg" DECIMAL(10,2),
    "amount" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "reason" TEXT,

    CONSTRAINT "shop_moves_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "shop_entries_kind_date_idx" ON "shop_entries"("kind", "date");

CREATE INDEX "shop_entries_makerId_date_idx" ON "shop_entries"("makerId", "date");

CREATE INDEX "shop_entries_variantId_idx" ON "shop_entries"("variantId");

CREATE UNIQUE INDEX "shop_entries_entryFy_entryNo_key" ON "shop_entries"("entryFy", "entryNo");

CREATE INDEX "shop_moves_entryId_sortOrder_idx" ON "shop_moves"("entryId", "sortOrder");

CREATE INDEX "shop_moves_castingMasterId_idx" ON "shop_moves"("castingMasterId");

CREATE INDEX "shop_moves_rawMaterialId_idx" ON "shop_moves"("rawMaterialId");

ALTER TABLE "shop_entries" ADD CONSTRAINT "shop_entries_makerId_fkey" FOREIGN KEY ("makerId") REFERENCES "casting_makers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "shop_entries" ADD CONSTRAINT "shop_entries_variantId_fkey" FOREIGN KEY ("variantId") REFERENCES "ProductVariant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "shop_moves" ADD CONSTRAINT "shop_moves_entryId_fkey" FOREIGN KEY ("entryId") REFERENCES "shop_entries"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "shop_moves" ADD CONSTRAINT "shop_moves_rawMaterialId_fkey" FOREIGN KEY ("rawMaterialId") REFERENCES "RawMaterial"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "shop_moves" ADD CONSTRAINT "shop_moves_castingMasterId_fkey" FOREIGN KEY ("castingMasterId") REFERENCES "casting_masters"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "shop_moves" ADD CONSTRAINT "shop_moves_amounts_check" CHECK ("qty" >= 0 AND "rejectedQty" >= 0 AND ("weightKg" IS NULL OR "weightKg" >= 0));
ALTER TABLE "shop_moves" ADD CONSTRAINT "shop_moves_one_item_check" CHECK ("rawMaterialId" IS NULL OR "castingMasterId" IS NULL);
