# Database product catalog PDF

The catalog page has a **Download full catalog PDF** button. It downloads
`GET /api/catalog/pdf`, an A4 PDF of the complete public catalog, regardless of
on-screen filters. The same file is used for sharing and for printing.

## How it stays up to date

`src/lib/marketing/catalogPdfFile.ts` names each PDF after a fingerprint of the
published products and the catalog design, and keeps it in UploadThing.

1. A download reads the products and works out the fingerprint.
2. If a PDF with that name is saved, it is sent straight away.
3. If anything changed, the name is new, so a new PDF is built, saved and sent. An old
   catalog can never be sent by mistake.

`/api/cron/catalog` does the same check every 10 minutes (it needs `CRON_SECRET`), so
the new PDF is normally ready before anyone asks. A PDF with a photo that failed to
load is not saved. The three newest PDFs are kept in storage; older ones that this
feature made (IDs starting with `catalog-pdf-`) are removed. Photos are never touched.

`next.config.ts` calculates `CATALOG_DESIGN` from the catalog code, fonts and company
pages, so a design change also gives a new PDF after deployment.

## Design

The design follows the original ExEC catalog: navy frame, blue panel, white rules, a
sideways category title and three products in a row. The supplied cover, welcome,
company overview and process pages are used unchanged.

- **Products with a photo** come first in each chapter. Photos are placed as they are,
  with nothing added to them.
- **Products without a photo** get a plain line diagram of the product type, drawn in
  code (`src/lib/marketing/catalogPdfDiagrams.ts`). The photo replaces it on the next
  download after one is added. Do not use generated or stock pictures.
- **Product text stays short**: name, a small description, and the variants that fit
  ("+4 more"). A Short Description entered on the product is used first. Without one,
  the catalog says what the product does (`src/lib/marketing/catalogPdfDescriptions.ts`)
  and adds its body material and protection. Never add gas groups or zones there.
- **Standard Specification** states the most common body, finish, hardware and
  protection once, counted from the live records.
- **The index** at the back is the full record: every product, every variant, type
  numbers, and any specification that differs from the standard one.
- Flameproof categories with one or two products share "More Equipment". Non-FLP
  products share one chapter. Accessories and spares come last.
- Transparent cut-out photos look best. Photos with a background get a white tile.
- Unfinished type numbers (for example `EJB-63___`) and a trailing "Copy" in variant
  names are left out.

## Print quality

- Photos are placed at 300 dpi and are never enlarged beyond their own pixels. Upload
  photos where the product itself is at least 1100 pixels tall for a sharp chapter picture.
- Text, rules and line diagrams are vectors.
- Every page is A4 with 3 mm of bleed. Screens and office printers show only A4; a print
  shop trims the bleed (`TrimBox` is A4, `MediaBox` includes the bleed).
- Cut-out photos keep a transparency mask, so colour conversion for print does not leave
  a visible box around them.
- The welcome page photo is 139 dpi, the sharpest version we have.

One photo is used per product: the first shared product photo, otherwise the first
variant photo that loads.

`/dashboard/products/catalog` shows which products still need a photo and has a
download button.

## Export locally

```sh
npm run catalog:pdf
```

Output: `output/pdf/ExEC-Product-Catalog.pdf` (ignored by Git).
The script reads the existing `DATABASE_URL`; it does not modify any records.
For networks that cannot establish PostgreSQL TLS to Neon:

```sh
npm run catalog:pdf -- --neon-http
```

The endpoint uses Prisma by default. Set `CATALOG_PDF_TRANSPORT=neon-http` to
use the same read-only Neon HTTPS transport on the server if needed. Both paths
include only active, non-deleted products in active, non-deleted categories,
and only active variants. The HTTPS query must stay in sync with the publication
rules and selected public fields in `src/lib/marketing/catalog.ts`.

## Assets and deployment

- Montserrat font files and their OFL license are bundled under `public/catalog/fonts`.
- The supplied company pages are in `public/catalog/reference-company.pdf`, with the
  logo and refinery photo replaced by the sharper files in `public/asset/fullLogo.png`
  and `public/marketing/factory.jpg`, and with bleed added.
- Product images are read from the database. Remote fetches are restricted to the
  existing `z4zi8ouylj.ufs.sh` upload host, with redirects disabled, size limits and
  timeouts.
- Pictures are prepared four at a time to keep the download quick.
- The download and the 10-minute check may run for up to 300 seconds. Requests that
  arrive while a PDF is being built in the same server instance share that work.
- `next.config.ts` includes the fonts and company pages in the server function bundle.

## Verification

After changing the layout, export a PDF and confirm that every product and variant
name is in its text, nothing overlaps or leaves the page, and each contents link
opens the page number it shows.
