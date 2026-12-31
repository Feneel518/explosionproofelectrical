import sharp from "sharp";

export const STUDIO_WIDTH = 1200;
export const STUDIO_HEIGHT = 900;

const MAX_WIDTH = 1176;
const MAX_HEIGHT = 876;
/** Side of the square that covers as much of the frame as a typical product should. */
const TARGET_SIDE = 600;
/** 0 fits every product to the frame by its longest side, 1 gives every product exactly the same area. */
const AREA_WEIGHT = 0.7;
/** Small uploads are enlarged to match the others. Only tiny ones, which would be a blur, stay smaller. */
const MAX_ENLARGEMENT = 2.5;

/** Upper-midtone brightness that painted housings are moved towards. */
const TARGET_TONE = 218;
const TONE_STRENGTH = 0.6;
/** Every fourth pixel is plenty to judge exposure. */
const SAMPLE = 16;

/** Photos to turn before framing, by upload key, in degrees clockwise. */
const TURN: Record<string, number> = {
  // Twin tube light, photographed upright. Shown lengthwise like the single tube light.
  Phz6F2oRbezwBRn1XWunIlm9EytvWXNsxZcd0rghupzDwLRi: 270,
};

type Pixels = { data: Buffer; width: number; height: number };

/** Edges of the product and the area of its outline, counting gaps such as a fan guard as part of the product. */
function measure({ data, width, height }: Pixels) {
  const rowStart = new Int32Array(height).fill(width), rowEnd = new Int32Array(height).fill(-1);
  const columnStart = new Int32Array(width).fill(height), columnEnd = new Int32Array(width).fill(-1);
  let left = width, right = -1, top = height, bottom = -1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (data[(y * width + x) * 4 + 3] < 24) continue;
      if (x < rowStart[y]) rowStart[y] = x;
      if (x > rowEnd[y]) rowEnd[y] = x;
      if (y < columnStart[x]) columnStart[x] = y;
      if (y > columnEnd[x]) columnEnd[x] = y;
      if (x < left) left = x;
      if (x > right) right = x;
      if (y < top) top = y;
      if (y > bottom) bottom = y;
    }
  }
  if (right < 0) return null;
  let area = 0;
  for (let y = top; y <= bottom; y++) {
    for (let x = rowStart[y]; x <= rowEnd[y]; x++) if (y >= columnStart[x] && y <= columnEnd[x]) area++;
  }
  return { left, top, width: right - left + 1, height: bottom - top + 1, area };
}

export function studioScale(box: { width: number; height: number; area: number }) {
  const fit = Math.min(MAX_WIDTH / box.width, MAX_HEIGHT / box.height);
  const equalArea = TARGET_SIDE / Math.sqrt(box.area);
  return Math.min(fit, fit ** (1 - AREA_WEIGHT) * equalArea ** AREA_WEIGHT, MAX_ENLARGEMENT);
}

const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));

/**
 * Lookup tables that bring exposure and white balance in line, or null when the photo should keep its own colours.
 * Only unsaturated pixels are read, so red knobs and green housings neither sway the result nor lose their colour.
 */
function toneTables({ data }: Pixels) {
  const histogram = new Uint32Array(256);
  let solid = 0, neutral = 0;
  const isNeutral = (i: number) => Math.max(data[i], data[i + 1], data[i + 2]) - Math.min(data[i], data[i + 1], data[i + 2]) < 28;
  const light = (i: number) => Math.round(0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2]);
  for (let i = 0; i < data.length; i += SAMPLE) {
    if (data[i + 3] < 240) continue;
    solid++;
    if (!isNeutral(i)) continue;
    neutral++;
    histogram[light(i)]++;
  }
  if (!solid || neutral / solid < 0.4) return null;
  const percentile = (share: number) => {
    let seen = 0;
    for (let value = 0; value < 256; value++) if ((seen += histogram[value]) >= neutral * share) return value;
    return 255;
  };
  const middle = percentile(0.5), upper = percentile(0.7);
  // Black and dark grey products are meant to be dark.
  if (middle < 110) return null;

  const sums = [0, 0, 0];
  for (let i = 0; i < data.length; i += SAMPLE) {
    if (data[i + 3] < 240 || !isNeutral(i) || light(i) < middle) continue;
    for (let channel = 0; channel < 3; channel++) sums[channel] += data[i + channel];
  }
  const mean = (sums[0] + sums[1] + sums[2]) / 3;
  // A curve rather than a multiplier: black stays black, white stays white and highlights cannot burn out.
  const wanted = Math.log(TARGET_TONE / 255) / Math.log(Math.min(upper, 250) / 255);
  const gamma = clamp(1 + (wanted - 1) * TONE_STRENGTH, 0.72, 1.4);
  return sums.map((sum) => {
    const balance = clamp(mean / sum, 0.95, 1.05);
    return Uint8Array.from({ length: 256 }, (_, value) => Math.round(255 * (Math.min(255, value * balance) / 255) ** gamma));
  });
}

/**
 * Gives a product photo the shared catalog look: trimmed, drawn at the same visual size as the others,
 * centred on one canvas and evenly exposed. The product itself is not redrawn or retouched.
 */
export async function renderStudioImage(source: Buffer, key = ""): Promise<Buffer> {
  // Two passes: orientation from the camera first, then our own turn.
  const upright = await sharp(source, { limitInputPixels: 40_000_000 }).rotate()
    .resize({ width: 1200, height: 1200, fit: "inside", withoutEnlargement: true })
    .toColourspace("srgb").ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const turn = TURN[key];
  const { data, info } = turn
    ? await sharp(upright.data, { raw: { width: upright.info.width, height: upright.info.height, channels: 4 } }).rotate(turn).raw().toBuffer({ resolveWithObject: true })
    : upright;
  const pixels: Pixels = { data, width: info.width, height: info.height };
  const box = measure(pixels);
  if (!box) throw new Error("The image is empty.");

  const cutOut = box.area < info.width * info.height * 0.995;
  const tables = cutOut ? toneTables(pixels) : null;
  if (tables) {
    for (let i = 0; i < data.length; i += 4) for (let channel = 0; channel < 3; channel++) data[i + channel] = tables[channel][data[i + channel]];
  }

  const scale = studioScale(box);
  const width = Math.max(1, Math.round(box.width * scale)), height = Math.max(1, Math.round(box.height * scale));
  const product = await sharp(data, { raw: { width: info.width, height: info.height, channels: 4 } })
    .extract({ left: box.left, top: box.top, width: box.width, height: box.height })
    .resize(width, height, { fit: "fill" }).sharpen({ sigma: 0.6 }).raw().toBuffer();
  return sharp({ create: { width: STUDIO_WIDTH, height: STUDIO_HEIGHT, channels: 4, background: "#00000000" } })
    .composite([{ input: product, raw: { width, height, channels: 4 }, left: Math.round((STUDIO_WIDTH - width) / 2), top: Math.round((STUDIO_HEIGHT - height) / 2) }])
    .webp({ quality: 86, alphaQuality: 95, effort: 2 }).toBuffer();
}
