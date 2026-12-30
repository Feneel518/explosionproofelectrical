-- Photos and drawings can belong to a product as well as to one variant. Additive only: no existing row changes.
ALTER TABLE "ProductMedia" ADD COLUMN "imageProductId" TEXT, ADD COLUMN "drawingProductId" TEXT;

CREATE INDEX "ProductMedia_imageProductId_sortOrder_idx" ON "ProductMedia"("imageProductId", "sortOrder");

CREATE INDEX "ProductMedia_drawingProductId_sortOrder_idx" ON "ProductMedia"("drawingProductId", "sortOrder");

ALTER TABLE "ProductMedia" ADD CONSTRAINT "ProductMedia_imageProductId_fkey" FOREIGN KEY ("imageProductId") REFERENCES "Product"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "ProductMedia" ADD CONSTRAINT "ProductMedia_drawingProductId_fkey" FOREIGN KEY ("drawingProductId") REFERENCES "Product"("id") ON DELETE CASCADE ON UPDATE CASCADE;
