-- Every existing invoice stays in the Explosion Proof series; Exproof starts its own numbering.
CREATE TYPE "InvoiceFirm" AS ENUM ('EXPLOSION_PROOF', 'EXPROOF');
ALTER TABLE "invoices" ADD COLUMN "firm" "InvoiceFirm" NOT NULL DEFAULT 'EXPLOSION_PROOF';
CREATE UNIQUE INDEX "invoices_firm_invoiceFy_invoiceNo_key" ON "invoices"("firm", "invoiceFy", "invoiceNo");
DROP INDEX "invoices_invoiceFy_invoiceNo_key";
