import "server-only";

/**
 * Text of a PDF's first 30 pages. pdf.js creates a DOMMatrix while loading but only uses it to draw pages.
 * Its native canvas package is not deployed, so an empty class stands in; text reading never touches it.
 * next.config.ts ships the pdf.js worker file that this needs.
 */
export async function readPdfText(bytes: Uint8Array) {
  globalThis.DOMMatrix ??= class DOMMatrix {} as unknown as typeof globalThis.DOMMatrix;
  const { PDFParse } = await import("pdf-parse");
  const parser = new PDFParse({ data: new Uint8Array(bytes) });
  try {
    const { text, total } = await parser.getText({ first: 30, pageJoiner: "" });
    return { text, total };
  } finally {
    await parser.destroy();
  }
}
