-- Selective (per-material) inventory tracking.
-- Additive only: existing behaviour is unchanged until trackingMode is set to SELECTED.
CREATE TYPE "InventoryTrackingMode" AS ENUM ('ALL', 'SELECTED');

ALTER TABLE "inventory_settings"
    ADD COLUMN "trackingMode" "InventoryTrackingMode" NOT NULL DEFAULT 'ALL',
    ADD COLUMN "stockResetAt" TIMESTAMP(3);

ALTER TABLE "RawMaterial"
    ADD COLUMN "trackStock" BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN "stockTrackingStartedAt" TIMESTAMP(3);

ALTER TABLE "casting_masters"
    ADD COLUMN "trackStock" BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN "stockTrackingStartedAt" TIMESTAMP(3);

-- BOM quantities can be fractional for raw materials (kg, metres). Existing whole numbers convert exactly.
ALTER TABLE "variant_bom_items"
    ALTER COLUMN "qtyPerUnit" TYPE DECIMAL(14,3) USING "qtyPerUnit"::DECIMAL(14,3),
    ALTER COLUMN "qtyPerUnit" SET DEFAULT 1;
