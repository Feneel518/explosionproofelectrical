-- Additive only: painting in any order, work in progress, and parts added to a running assembly. No existing row is changed.
ALTER TYPE "ShopPlace" ADD VALUE IF NOT EXISTS 'PAINTED';
ALTER TYPE "ShopPlace" ADD VALUE IF NOT EXISTS 'MACHINED_PAINTED';
ALTER TYPE "ShopPlace" ADD VALUE IF NOT EXISTS 'DRILLED_PAINTED';
ALTER TYPE "ShopEntryKind" ADD VALUE IF NOT EXISTS 'WORK_START';
ALTER TYPE "ShopEntryKind" ADD VALUE IF NOT EXISTS 'ASSEMBLY_ADD';
CREATE TYPE "ShopStep" AS ENUM ('MACHINING', 'DRILLING', 'PAINTING');
ALTER TABLE "shop_moves" ADD COLUMN "fromWork" "ShopStep", ADD COLUMN "toWork" "ShopStep";
