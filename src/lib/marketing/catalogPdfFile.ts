import { createHash } from "node:crypto";
import { UTApi, UTFile } from "uploadthing/server";
import { getCatalogPdfProducts } from "./catalog";
import { renderCatalogPdf } from "./catalogPdf";

export const CATALOG_PDF_NAME = "ExEC-Product-Catalog.pdf";
const STORAGE = "https://z4zi8ouylj.ufs.sh/f/";
const PREFIX = "catalog-pdf-";
const KEEP = 3;

type CatalogPdf = { body: ReadableStream<Uint8Array>; size: number; built: boolean };
type Products = Awaited<ReturnType<typeof getCatalogPdfProducts>>;

/**
 * Names the file after everything printed in it: the published products and the catalog design.
 * Any change gives a new name, so an old catalog can never be served by mistake.
 */
function catalogFileId(products: Products) {
  // CATALOG_DESIGN is calculated from the catalog's own code and pages in next.config.ts.
  return `${PREFIX}${createHash("sha256").update(process.env.CATALOG_DESIGN || "local").update(JSON.stringify(products)).digest("hex").slice(0, 32)}`;
}

async function readSaved(id: string) {
  try {
    const response = await fetch(STORAGE + id, { cache: "no-store", signal: AbortSignal.timeout(20_000) });
    const size = Number(response.headers.get("content-length"));
    if (response.ok && response.body && size && response.headers.get("content-type")?.includes("application/pdf")) return { body: response.body, size };
    await response.body?.cancel();
  } catch { /* Storage is only a shortcut: the catalog is built again instead. */ }
  return null;
}

/** Removes this feature's own older PDFs. Files without the catalog ID, such as product photos, are never touched. */
async function removeOldCatalogs(storage: UTApi) {
  const { files } = await storage.listFiles({ limit: 500 });
  const old = files.filter((file) => file.customId?.startsWith(PREFIX) && file.name === CATALOG_PDF_NAME && file.status === "Uploaded")
    .sort((a, b) => b.uploadedAt - a.uploadedAt).slice(KEEP);
  if (old.length) await storage.deleteFiles(old.map((file) => file.key));
}

async function build(id: string, products: Products) {
  const { pdf, complete } = await renderCatalogPdf(products);
  // A file with a photo that failed to load is still useful to this visitor, but is not kept for others.
  if (complete) {
    const file = new UTFile([new Uint8Array(pdf)], CATALOG_PDF_NAME, { customId: id, type: "application/pdf" });
    const storage = new UTApi();
    const saved = await storage.uploadFiles(file).catch(() => null);
    if (saved?.data) await removeOldCatalogs(storage).catch(() => console.error("Older catalog PDFs could not be removed"));
    else console.error("Catalog PDF could not be saved", saved?.error?.code || "UploadFailed");
  } else console.error("Catalog PDF is missing a product photo and was not saved");
  return pdf;
}

// People who ask while a new catalog is being built share the same work.
const building = new Map<string, Promise<Buffer>>();

/** The catalog for the products published right now: the saved file, or a new one if anything changed. */
export async function getCatalogPdf(): Promise<CatalogPdf> {
  const products = await getCatalogPdfProducts();
  if (!products.length) throw new Error("EMPTY_CATALOG");
  const id = catalogFileId(products);
  if (!building.has(id)) {
    const saved = await readSaved(id);
    if (saved) return { ...saved, built: false };
    if (!building.has(id)) building.set(id, build(id, products).finally(() => building.delete(id)));
  }
  const pdf = await building.get(id)!;
  return { body: new Blob([new Uint8Array(pdf)]).stream(), size: pdf.length, built: true };
}
