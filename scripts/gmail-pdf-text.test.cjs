const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const { PDFDocument, StandardFonts } = require('pdf-lib');
const { load } = require('./test-loader.cjs');

test('PDF text is read without the native canvas package, as on the live server', async () => {
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  for (const line of ['FLP push button 10 Nos', 'Cable gland 40 Nos']) pdf.addPage().drawText(line, { x: 50, y: 700, size: 12, font });
  const { readPdfText } = load('src/lib/gmail/pdfText');
  const { text, total } = await readPdfText(await pdf.save());
  assert.equal(total, 2);
  assert.match(text, /FLP push button 10 Nos[\s\S]*Cable gland 40 Nos/);
});

test('the worker file named in next.config.ts exists in the installed pdf.js', () => {
  const pattern = fs.readFileSync('next.config.ts', 'utf8').match(/"\.\/(node_modules\/\.pnpm\/)pdfjs-dist@\*([^"]+pdf\.worker\.mjs)"/);
  assert.ok(pattern);
  const root = path.dirname(fs.realpathSync('node_modules/pdf-parse/package.json'));
  assert.ok(fs.existsSync(path.join(fs.realpathSync(path.join(root, '..', 'pdfjs-dist')), 'legacy/build/pdf.worker.mjs')));
  assert.ok(fs.readdirSync(pattern[1]).some(name => name.startsWith('pdfjs-dist@') && fs.existsSync(path.join(pattern[1], name + pattern[2]))));
});
