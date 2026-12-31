import { CATALOG_PDF_NAME, getCatalogPdf } from "@/lib/marketing/catalogPdfFile";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

export async function GET() {
  try {
    const { body, size } = await getCatalogPdf();
    // Sent as a stream: the print-quality file may be larger than the host's limit for a single reply.
    return new Response(body, {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="${CATALOG_PDF_NAME}"`,
        "Content-Length": String(size),
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
        "X-Robots-Tag": "noindex, follow",
      },
    });
  } catch (error) {
    const empty = error instanceof Error && error.message === "EMPTY_CATALOG";
    console.error("Catalog PDF generation failed", error instanceof Error ? error.name : "Unknown error");
    return Response.json({ error: empty ? "The product collection is being updated. Please try again later." : "We could not generate the catalog. Please try again." }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
