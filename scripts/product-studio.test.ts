import assert from "node:assert/strict";
import test from "node:test";
import sharp from "sharp";
import { STUDIO_VERSION, studioImageUrl } from "../src/lib/marketing/productImage";
import { renderStudioImage, STUDIO_HEIGHT, STUDIO_WIDTH } from "../src/lib/marketing/productStudio";

/** A flat product of one colour, placed anywhere on a transparent upload. */
const upload = (canvas: number, width: number, height: number, left: number, top: number, background = "#a4a4a4") =>
  sharp({ create: { width: canvas, height: canvas, channels: 4, background: "#00000000" } })
    .composite([{ input: { create: { width, height, channels: 4, background } }, left, top }]).png().toBuffer();

async function inspect(source: Buffer) {
  const { data, info } = await sharp(await renderStudioImage(source)).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  let left = info.width, right = 0, top = info.height, bottom = 0;
  for (let y = 0; y < info.height; y++) for (let x = 0; x < info.width; x++) if (data[(y * info.width + x) * 4 + 3] > 128) {
    left = Math.min(left, x); right = Math.max(right, x); top = Math.min(top, y); bottom = Math.max(bottom, y);
  }
  const middle = (Math.round((top + bottom) / 2) * info.width + Math.round((left + right) / 2)) * 4;
  return { canvas: [info.width, info.height], left, top, width: right - left + 1, height: bottom - top + 1, colour: [...data.subarray(middle, middle + 3)] };
}

test("the same product looks the same however it was framed", async () => {
  const [large, small] = await Promise.all([inspect(await upload(800, 700, 700, 50, 50)), inspect(await upload(1000, 500, 500, 20, 460))]);
  assert.deepEqual(large.canvas, [STUDIO_WIDTH, STUDIO_HEIGHT]);
  assert.ok(Math.abs(large.width - small.width) <= 3 && Math.abs(large.left - small.left) <= 3 && Math.abs(large.top - small.top) <= 3);
});

test("a narrow product and a square one get closer in visual size, inside the frame", async () => {
  const [square, tall, wide] = await Promise.all([inspect(await upload(1000, 900, 900, 50, 50)), inspect(await upload(1000, 400, 950, 300, 25)), inspect(await upload(1000, 950, 150, 25, 400))]);
  const area = (box: { width: number; height: number }) => box.width * box.height;
  assert.ok(area(square) / area(tall) < 1.5, "before framing the square is 2.1 times larger");
  for (const box of [square, tall, wide]) assert.ok(box.width < STUDIO_WIDTH && box.height < STUDIO_HEIGHT);
});

test("dull paint is brightened, black and coloured products keep their colour", async () => {
  const [dull, black, green] = await Promise.all([inspect(await upload(600, 400, 400, 100, 100)), inspect(await upload(600, 400, 400, 100, 100, "#282828")), inspect(await upload(600, 400, 400, 100, 100, "#4f8a68"))]);
  assert.ok(dull.colour[0] > 175 && dull.colour[0] < 225);
  assert.ok(Math.abs(black.colour[0] - 0x28) <= 3);
  assert.ok(Math.abs(green.colour[1] - 0x8a) <= 4 && Math.abs(green.colour[0] - 0x4f) <= 4);
});

test("only our own uploads are restyled", () => {
  assert.equal(studioImageUrl("https://z4zi8ouylj.ufs.sh/f/Phz6F2oRbezwhvNR"), `/product-image/Phz6F2oRbezwhvNR?v=${STUDIO_VERSION}`);
  for (const other of ["/marketing/wellglass.png", "https://example.com/f/Phz6F2oRbezwhvNR", "https://z4zi8ouylj.ufs.sh/f/a/../../x", ""]) assert.equal(studioImageUrl(other), other);
});

test("an empty upload is reported instead of drawn", async () => {
  await assert.rejects(renderStudioImage(await sharp({ create: { width: 50, height: 50, channels: 4, background: "#00000000" } }).png().toBuffer()));
});
