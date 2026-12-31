import PDFKitDocument from "pdfkit";
import { PDFDocument, type PDFPage } from "pdf-lib";
import sharp, { type Sharp } from "sharp";
import { readFile } from "node:fs/promises";
import path from "node:path";
import type { CatalogProductDetail } from "./catalog";
import { catalogDiagram, diagramPaths } from "./catalogPdfDiagrams";
import { catalogDescription } from "./catalogPdfDescriptions";
import { COMPANY_EMAIL, SITE_NAME, SITE_URL } from "@/lib/seo/site";

// Colours and frame measured from the original ExEC catalog.
const FRAME_COLOR = "#072536";
const PANEL = "#023450";
const WHITE = "#ffffff";
const SOFT = "#bccfdb";
const MUTED = "#5f8299";
const WIDTH = 595.28;
const HEIGHT = 841.89;
const FRAME = 48;
const PANEL_TOP = 59.5;
const PANEL_BOTTOM = 782;
const COLUMNS_X = 78;
const COLUMN = 141;
const COLUMN_GAP = 17.3;
const ROW = 330;
const LIST_X = 60;
const LIST_WIDTH = 457;
const PIXELS = 300 / 72; // Pixels per point: 300 dpi for print.
const BLEED = 8.504; // 3 mm of extra colour that a print shop trims off.
const publicRoot = path.resolve(process.cwd(), "public");

type Photo = { bytes: Buffer; transparent: boolean };
type Item = { product: CatalogProductDetail; photo: Photo | null; diagram: string | null; missing: boolean };
type Section = { title: string; items: Item[] };
type Style = { size: number; bold?: boolean; color?: string; gap?: number };

async function loadPhoto(source: string): Promise<Photo | null> {
  try {
    let bytes: Buffer;
    if (source.startsWith("/") && !source.startsWith("//")) {
      const filename = path.resolve(publicRoot, `.${source}`);
      if (!filename.startsWith(publicRoot + path.sep)) return null;
      bytes = await readFile(filename);
    } else {
      const url = new URL(source);
      if (url.protocol !== "https:" || url.hostname !== "z4zi8ouylj.ufs.sh" || url.port || url.username || url.password) return null;
      const response = await fetch(url, { signal: AbortSignal.timeout(12_000), redirect: "error" });
      if (!response.ok || !response.body) return null;
      const reader = response.body.getReader();
      const chunks: Uint8Array[] = [];
      let size = 0;
      try {
        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          size += value.length;
          if (size > 12 * 1024 * 1024) { await reader.cancel(); return null; }
          chunks.push(value);
        }
      } finally { reader.releaseLock(); }
      bytes = Buffer.concat(chunks);
    }
    const original = sharp(bytes, { limitInputPixels: 40_000_000 }).rotate();
    const finish = (image: Sharp) => image.resize({ width: 1200, height: 1200, fit: "inside", withoutEnlargement: true })
      .toColourspace("srgb").png({ compressionLevel: 1 }).toBuffer();
    const transparent = (await original.metadata()).hasAlpha
      && !(await sharp(await original.clone().resize(96, 96, { fit: "inside" }).png().toBuffer()).stats()).isOpaque;
    if (!transparent) return { bytes: await finish(original), transparent };
    // Cut-outs lose their empty margin so every product is drawn at a similar size.
    const trimmed = await finish(original.clone().trim({ background: "#00000000", threshold: 12 })).catch(() => finish(original));
    return { bytes: trimmed, transparent };
  } catch { return null; }
}

/** First photo that loads: photos shared by the product, then photos on its variants. */
async function firstPhoto(sources: string[]) {
  // A second round covers a brief network problem.
  for (const source of [...sources, ...sources]) {
    const photo = await loadPhoto(source);
    if (photo) return photo;
  }
  return null;
}

async function loadItems(products: CatalogProductDetail[]): Promise<Item[]> {
  const items: Item[] = products.map((product) => ({ product, photo: null, diagram: catalogDiagram(product.name), missing: false }));
  let next = 0;
  await Promise.all(Array.from({ length: 6 }, async () => {
    while (next < items.length) {
      const item = items[next++];
      const { photos, variants } = item.product;
      const sources = [...new Set([...photos, ...variants.flatMap((variant) => variant.images.map((image) => image.url))])].filter((source) => source.trim());
      item.photo = await firstPhoto(sources);
      item.missing = sources.length > 0 && !item.photo;
    }
  }));
  return items;
}

function categoryTitle(name: string) {
  return name.replace(/^(Flameproof|FLP\/WP)\s+/i, "").replace(/^Non[\s-]?FLP/i, "Non-FLP").replace(/Clean-Room/i, "Cleanroom").trim();
}

function categoryRank(name: string) {
  if (/accessor|spare/i.test(name)) return 3;
  if (/petcoke/i.test(name)) return 2;
  return /^non/i.test(name) ? 1 : 0;
}

/** Real photos lead each chapter, then similar line diagrams sit together. */
function arrange(items: Item[]) {
  const order = [...new Set(items.map((item) => item.diagram))];
  return [...items].sort((a, b) => Number(Boolean(b.photo)) - Number(Boolean(a.photo)) || (a.photo ? 0 : order.indexOf(a.diagram) - order.indexOf(b.diagram)));
}

function buildSections(items: Item[]): Section[] {
  const groups = new Map<string, Item[]>();
  for (const item of items) groups.set(item.product.cat, [...(groups.get(item.product.cat) || []), item]);
  const sorted = [...groups].sort(([a], [b]) => categoryRank(a) - categoryRank(b) || categoryTitle(a).localeCompare(categoryTitle(b)));
  const flameproof = sorted.filter(([name]) => categoryRank(name) === 0);
  // Small categories share a chapter instead of getting a nearly empty page each.
  const small = flameproof.filter(([, group]) => group.length <= 2);
  const other = sorted.filter(([name]) => [1, 2].includes(categoryRank(name)));
  const merge = (title: string, entries: [string, Item[]][]) => entries.length > 1
    ? [{ title, items: arrange(entries.flatMap(([, group]) => group)) }]
    : entries.map(([name, group]) => ({ title: categoryTitle(name), items: arrange(group) }));
  return [
    ...flameproof.filter((entry) => !small.includes(entry)).map(([name, group]) => ({ title: categoryTitle(name), items: arrange(group) })),
    ...merge("More Equipment", small),
    ...merge("Non-FLP & Others", other),
    ...sorted.filter(([name]) => categoryRank(name) === 3).map(([name, group]) => ({ title: categoryTitle(name), items: arrange(group) })),
  ];
}

const variantNames = (product: CatalogProductDetail) =>
  product.variants.map((variant) => variant.variant.trim().replace(/\s+Copy$/i, "").replace(/\s+/g, " ")).filter(Boolean);

/** Unfinished type numbers such as "EJB-63___" are left out. */
function productTypes(product: CatalogProductDetail) {
  const types = product.variants.map((variant) => variant.typeNumber?.trim() || "").filter((type) => /^[A-Z]+[-\s]?\d{2,}[A-Z0-9-]*$/i.test(type));
  return [...new Set(types)].join(", ");
}

const buildFields = [
  ["material", "Body"], ["finish", "Finish"], ["hardware", "Hardware"], ["protection", "Protection"],
] as const;
type BuildField = (typeof buildFields)[number][0];
const buildValue = (product: CatalogProductDetail, field: BuildField) => {
  const value = product[field]?.trim() || "";
  return /[a-z0-9]/i.test(value) ? value : "";
};

/** The most common published value of each build detail, so pages state it once. */
function standardBuild(items: Item[]) {
  return buildFields.map(([field, label]) => {
    const counts = new Map<string, number>();
    for (const { product } of items) {
      const value = buildValue(product, field);
      if (value) counts.set(value, (counts.get(value) || 0) + 1);
    }
    const [value, count] = [...counts].sort((a, b) => b[1] - a[1])[0] || ["", 0];
    return { field, label, value, count };
  }).filter(({ value }) => value);
}

/** Runs a few picture jobs at once: quick, without filling the server's memory. */
function createQueue(limit: number) {
  let running = 0;
  const waiting: (() => void)[] = [];
  return async <T>(job: () => Promise<T>) => {
    if (running >= limit) await new Promise<void>((resolve) => waiting.push(resolve));
    else running++;
    try { return await job(); } finally {
      const next = waiting.shift();
      if (next) next(); else running--;
    }
  };
}

type Picture = { jpeg: Buffer; mask: Buffer | null; pixelWidth: number; pixelHeight: number };

/**
 * Prepares a real product photo at print sharpness. Nothing is added to the picture.
 * Cut-outs keep a separate transparency mask, so a print shop's colour conversion cannot leave a visible box around them.
 */
async function composePhoto(width: number, height: number, photo: Photo): Promise<Picture> {
  const sized = sharp(photo.bytes).resize({ width: Math.round(width * PIXELS), height: Math.round(height * PIXELS), fit: "inside", withoutEnlargement: true });
  const { data, info } = await sized.clone().flatten({ background: photo.transparent ? PANEL : "#ffffff" })
    .jpeg({ quality: 86, chromaSubsampling: "4:4:4", optimiseCoding: true }).toBuffer({ resolveWithObject: true });
  const mask = photo.transparent
    // Edges are already blended with the page colour, so the mask only needs to cover them.
    ? await sharp(await sized.clone().extractChannel("alpha").png().toBuffer()).linear(4, 0).toColourspace("b-w").jpeg({ quality: 80, progressive: false }).toBuffer()
    : null;
  return { jpeg: data, mask, pixelWidth: info.width, pixelHeight: info.height };
}

/** Marks the finished A4 page and the bleed around it. Screens and office printers show only the A4 page. */
function setPrintBoxes(page: PDFPage) {
  const { x, y } = page.getMediaBox();
  // Supplied company pages already include the bleed; generated pages start at the A4 corner.
  const included = page.getWidth() > WIDTH + BLEED;
  const [left, bottom] = included ? [x + BLEED, y + BLEED] : [x, y];
  page.setMediaBox(left - BLEED, bottom - BLEED, WIDTH + 2 * BLEED, HEIGHT + 2 * BLEED);
  page.setBleedBox(left - BLEED, bottom - BLEED, WIDTH + 2 * BLEED, HEIGHT + 2 * BLEED);
  page.setCropBox(left, bottom, WIDTH, HEIGHT);
  page.setTrimBox(left, bottom, WIDTH, HEIGHT);
}

async function renderPages(items: Item[], company: PDFDocument) {
  const sections = buildSections(items);
  const doc = new PDFKitDocument({
    autoFirstPage: false, bufferPages: true, margin: 0, size: "A4", compress: true,
    info: { Title: "ExEC Product Catalog", Author: SITE_NAME, Subject: "Company product catalog with variants" },
  });
  const output: Buffer[] = [];
  const finished = new Promise<Buffer>((resolve, reject) => {
    doc.on("data", (chunk: Buffer) => output.push(chunk));
    doc.on("end", () => resolve(Buffer.concat(output)));
    doc.on("error", reject);
  });
  doc.registerFont("Regular", path.join(publicRoot, "catalog/fonts/montserrat-regular.woff"));
  doc.registerFont("Semibold", path.join(publicRoot, "catalog/fonts/montserrat-semibold.woff"));

  // Page numbers count the supplied company pages: cover 1, welcome 2, overview 4, process 5.
  let page = 2;
  let y = 0;
  const setFont = ({ size, bold }: Style) => doc.font(bold ? "Semibold" : "Regular").fontSize(size);
  const options = (style: Style, width: number) => ({ width, lineGap: style.gap ?? style.size * .22 });
  const measure = (value: string, width: number, style: Style) => setFont(style).heightOfString(value, options(style, width));
  const text = (value: string, x: number, top: number, width: number, style: Style, extra: PDFKit.Mixins.TextOptions = {}) => {
    setFont(style).fillColor(style.color ?? WHITE).text(value, x, top, { ...options(style, width), ...extra });
    return measure(value, width, style);
  };
  const rule = (x: number, top: number, width: number, height = 1.2, color = WHITE) => { doc.rect(x, top, width, height).fill(color); };

  /** The original page frame. Product pages open to the right edge, text pages to the left. */
  const newPage = (side: "right" | "left") => {
    doc.addPage();
    page++;
    if (page === 4) page = 6;
    doc.rect(-BLEED, -BLEED, WIDTH + 2 * BLEED, HEIGHT + 2 * BLEED).fill(FRAME_COLOR);
    doc.rect(side === "right" ? FRAME : -BLEED, PANEL_TOP, WIDTH - FRAME + BLEED, PANEL_BOTTOM - PANEL_TOP).fill(PANEL);
    const left = side === "right" ? FRAME : LIST_X;
    text("ExEC", left, 25, 40, { size: 9 });
    doc.rect(left + 36, 24, .8, 13).fill(MUTED);
    text("Product Catalog", left + 49, 25, 120, { size: 9 });
    text(COMPANY_EMAIL, left, 807, 260, { size: 9 });
    text(String(page).padStart(2, "0"), (side === "right" ? 535.5 : LIST_X + LIST_WIDTH) - 40, 807, 40, { size: 9 }, { align: "right" });
  };
  const productUrl = (product: CatalogProductDetail) => `${SITE_URL}/catalog/${encodeURIComponent(product.slug)}`;

  /** Puts whole names on each line, so a line never ends in a loose divider. */
  const flow = (names: string[], width: number, style: Style, divider = ",  ") => {
    setFont(style);
    const lines: string[] = [];
    for (const name of names) {
      const joined = lines.length ? lines[lines.length - 1] + divider + name : "";
      if (joined && doc.widthOfString(joined) <= width - 8) lines[lines.length - 1] = joined;
      else lines.push(name);
    }
    return lines.join("\n");
  };
  /** As many variant names as fit, then "+4 more". The index at the back lists every one. */
  const variantSummary = (product: CatalogProductDetail, width: number, lines: number, style: Style) => {
    const names = variantNames(product);
    const limit = lines * (setFont(style).currentLineHeight(true) + style.size * .22) + 1;
    for (let count = names.length; count > 0; count--) {
      const rest = names.length - count;
      const value = flow(names.slice(0, count), width, style) + (rest ? `\n+${rest} more` : "");
      if (measure(value, width, style) <= limit) return value;
    }
    return names.length ? `${names.length} variants` : "Made to order";
  };

  const diagram = (type: string, x: number, top: number, size: number) => {
    const scale = size / 120;
    const [outline, detail] = diagramPaths(type);
    const weight = size > 160 ? 1.5 : 1.1;
    doc.save().translate(x, top).scale(scale).lineJoin("round").lineCap("round").strokeColor(WHITE);
    doc.path(outline).lineWidth(weight / scale).stroke();
    doc.path(detail).lineWidth(weight * .55 / scale).stroke();
    doc.restore();
  };
  const queue = createQueue(4);
  /** Adds a photo to the file once, however often it is drawn. */
  const embed = (photo: Picture) => {
    const image = (data: Buffer, width: number, height: number, colorSpace: string, extra = {}) => {
      const ref = doc.ref({ Type: "XObject", Subtype: "Image", Width: width, Height: height, BitsPerComponent: 8, ColorSpace: colorSpace, Filter: "DCTDecode", ...extra });
      ref.end(data);
      return ref;
    };
    const { jpeg, mask, pixelWidth, pixelHeight } = photo;
    const SMask = mask && image(mask, pixelWidth, pixelHeight, "DeviceGray");
    // openImage is part of PDFKit but missing from its published types.
    const opened = (doc as unknown as { openImage(data: Buffer): Buffer & { width: number; height: number } }).openImage(jpeg);
    return Object.assign(opened, { obj: image(jpeg, pixelWidth, pixelHeight, "DeviceRGB", SMask ? { SMask } : {}) });
  };
  const embedded = new Map<Item, ReturnType<typeof embed>>();
  const picture = async (item: Item, x: number, top: number, width: number, height: number) => {
    // The large chapter picture is prepared first and reused for the same product below it.
    const photo = item.photo && !embedded.has(item) ? await queue(() => composePhoto(width, height, item.photo!)) : null;
    return () => {
      if (photo) embedded.set(item, embed(photo));
      const image = embedded.get(item);
      if (image) {
        const scale = Math.min(width / image.width, height / image.height);
        doc.image(image, x + (width - image.width * scale) / 2, top + (height - image.height * scale) / 2, { width: image.width * scale, height: image.height * scale });
      } else if (item.diagram) {
        const size = Math.min(width, height) * .86;
        diagram(item.diagram, x + (width - size) / 2, top + (height - size) / 2, size);
      }
    };
  };

  const nameStyle: Style = { size: 10.5, bold: true };
  const descriptionStyle: Style = { size: 8.5, gap: 3 };
  const variantStyle: Style = { size: 8, color: SOFT, gap: 2.6 };
  const card = async (item: Item, column: number, top: number) => {
    const x = COLUMNS_X + column * (COLUMN + COLUMN_GAP);
    const draw = await picture(item, x, top + 16, COLUMN, 126);
    return () => {
      rule(x, top, COLUMN);
      draw();
      const used = text(item.product.name, x, top + 158, COLUMN, nameStyle);
      const description = catalogDescription(item.product);
      const descriptionTop = top + 163 + used;
      const lines = Math.min(measure(description, COLUMN, descriptionStyle), 6 * (doc.currentLineHeight(true) + 3));
      if (description) text(description, x, descriptionTop, COLUMN, descriptionStyle, { height: lines, ellipsis: true });
      text(variantSummary(item.product, COLUMN, 3, variantStyle), x, descriptionTop + (description ? lines + 5 : 0), COLUMN, variantStyle);
      doc.link(x, top, COLUMN, ROW, productUrl(item.product));
    };
  };

  // Contents, filled in once page numbers are known.
  newPage("left");

  // Standard specification
  const standard = standardBuild(items);
  newPage("left");
  doc.addNamedDestination("specification", "Fit");
  const specificationPage = page;
  text("Standard\nSpecification", LIST_X, 88, LIST_WIDTH, { size: 33, bold: true, gap: 2 });
  text("Most of our products share this specification. The index at the back notes every product that differs.", LIST_X, 188, 380, { size: 10.5, gap: 5 });
  standard.forEach(({ label, value }, index) => {
    const top = 250 + index * 82;
    rule(LIST_X, top, LIST_WIDTH);
    text(label, LIST_X, top + 31, 130, { size: 10.5, color: SOFT });
    text(value, LIST_X + 150, top + 26, LIST_WIDTH - 150, { size: 16, bold: true });
  });
  const noteTop = 250 + standard.length * 82;
  rule(LIST_X, noteTop, LIST_WIDTH);
  text("Gas group and zone depend on the certificate. Please ask us for the certificate of the exact product you need.", LIST_X, noteTop + 24, 380, { size: 9.5, color: SOFT, gap: 4 });

  // Products
  const starts: number[] = [];
  for (const [chapter, section] of sections.entries()) {
    newPage("right");
    starts.push(page);
    doc.addNamedDestination(`section-${chapter}`, "Fit");
    rule(157, 90, 300, 3.4);
    const hero = section.items[0];
    (await picture(hero, 205, 112, 260, 258))();
    // The category title reads upwards beside the first product, as in the original catalog.
    const title: Style = { size: 31, bold: true, gap: 0 };
    const height = measure(section.title, 262, title);
    doc.save().rotate(-90, { origin: [0, 0] });
    text(section.title, -372, 190 - height, 262, title);
    doc.restore();
    const slots = section.items.map((item, index) => {
      if (index < 3) return { item, column: index, top: 394, fresh: false };
      const place = (index - 3) % 6;
      return { item, column: place % 3, top: 90 + Math.floor(place / 3) * 346, fresh: place === 0 };
    });
    const draws = await Promise.all(slots.map(({ item, column, top }) => card(item, column, top)));
    draws.forEach((draw, index) => { if (slots[index].fresh) newPage("right"); draw(); });
  }

  // Index: the complete record, so product pages can stay clean.
  newPage("left");
  doc.addNamedDestination("index", "Fit");
  const indexPage = page;
  text("Index", LIST_X, 88, LIST_WIDTH, { size: 33, bold: true });
  text("Every product, variant and type number.", LIST_X, 134, LIST_WIDTH, { size: 10.5, color: SOFT });
  y = 162;
  const rowName: Style = { size: 8.5, bold: true, gap: 2 };
  const rowStyle: Style = { size: 8.5, gap: 2.6 };
  const noteStyle: Style = { size: 8, color: SOFT, gap: 2.4 };
  const nameWidth = 150;
  const detailX = LIST_X + nameWidth + 18;
  const detailWidth = LIST_WIDTH - nameWidth - 18;
  for (const section of sections) {
    section.items.forEach(({ product }, index) => {
      const variants = flow(variantNames(product), detailWidth, rowStyle) || "Made to order";
      const types = productTypes(product);
      const values = standard.map((entry) => ({ ...entry, own: buildValue(product, entry.field) }));
      const complete = values.every(({ own }) => own);
      // A complete record lists only what differs; an incomplete one lists exactly what is known.
      const details = values.filter(({ own, value }) => own && (!complete || own !== value)).map(({ label, own }) => `${label}: ${own}`);
      const notes = flow([
        ...(types ? [`Type ${types}`] : []),
        ...(product.gasGroup?.trim() ? [`Gas group ${product.gasGroup.trim()}`] : []),
        ...details, ...(complete && !details.length ? ["Standard specification"] : []),
      ], detailWidth, noteStyle, "  |  ");
      const nameHeight = measure(product.name, nameWidth, rowName);
      const detailHeight = measure(variants, detailWidth, rowStyle) + (notes ? measure(notes, detailWidth, noteStyle) + 2 : 0);
      const height = Math.max(nameHeight, detailHeight) + 16;
      const headingHeight = index ? 0 : 42;
      if (y + headingHeight + height > PANEL_BOTTOM - 14) { newPage("left"); y = 80; }
      if (!index) {
        text(section.title, LIST_X, y + 16, LIST_WIDTH, { size: 13, bold: true });
        y += headingHeight;
      }
      rule(LIST_X, y, LIST_WIDTH, index ? .5 : 1.2, index ? MUTED : WHITE);
      text(product.name, LIST_X, y + 8, nameWidth, rowName);
      const used = text(variants, detailX, y + 8, detailWidth, rowStyle);
      if (notes) text(notes, detailX, y + 10 + used, detailWidth, noteStyle);
      doc.link(LIST_X, y, LIST_WIDTH, height, productUrl(product));
      y += height;
    });
  }

  // Contents entries. Company pages are added after this file is written, so those rows have no link.
  const contents: [string, number, string?][] = [
    ["Welcome", 2], ["Company Overview", 4], ["Our Process", 5],
    ["Standard Specification", specificationPage, "specification"],
    ...sections.map((section, index): [string, number, string] => [section.title, starts[index], `section-${index}`]),
    ["Index", indexPage, "index"],
  ];
  doc.switchToPage(0);
  text("Table of Contents", LIST_X, 88, LIST_WIDTH, { size: 33, bold: true });
  const rowHeight = Math.min(37.5, 610 / contents.length);
  contents.forEach(([title, number, destination], row) => {
    const top = 156 + row * rowHeight;
    rule(LIST_X, top, LIST_WIDTH);
    text(title, LIST_X + 24, top + rowHeight / 2 - 6, 340, { size: 10 });
    text(String(number).padStart(2, "0"), LIST_X + LIST_WIDTH - 64, top + rowHeight / 2 - 6, 40, { size: 10 }, { align: "right" });
    if (destination) doc.goTo(LIST_X, top, LIST_WIDTH, rowHeight, destination);
  });
  rule(LIST_X, 156 + contents.length * rowHeight, LIST_WIDTH);
  doc.end();

  // The supplied cover, welcome, overview and process pages are used exactly as they are.
  const catalog = await PDFDocument.load(await finished);
  const [cover, welcome, overview, process] = await catalog.copyPages(company, [0, 1, 2, 3]);
  catalog.insertPage(0, cover);
  catalog.insertPage(1, welcome);
  catalog.insertPage(3, overview);
  catalog.insertPage(4, process);
  catalog.getPages().forEach(setPrintBoxes);
  return Buffer.from(await catalog.save());
}

/** A4 catalog built from the supplied company pages and the published website products. */
export async function renderCatalogPdf(products: CatalogProductDetail[]) {
  const [items, company] = await Promise.all([
    loadItems(products),
    readFile(path.join(publicRoot, "catalog/reference-company.pdf")).then((bytes) => PDFDocument.load(bytes)),
  ]);
  // False when a product has a photo that could not be loaded, so an unfinished file is never kept.
  return { pdf: await renderPages(items, company), complete: items.every((item) => !item.missing) };
}
