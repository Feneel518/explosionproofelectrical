-- Additive only: new choices for the shop book. No existing row is changed.
ALTER TYPE "ShopPlace" ADD VALUE IF NOT EXISTS 'ASSEMBLY';
ALTER TYPE "ShopEntryKind" ADD VALUE IF NOT EXISTS 'ASSEMBLY_START';
ALTER TYPE "ShopEntryKind" ADD VALUE IF NOT EXISTS 'ASSEMBLY_DONE';
ALTER TYPE "ShopEntryKind" ADD VALUE IF NOT EXISTS 'ASSEMBLY_BACK';
