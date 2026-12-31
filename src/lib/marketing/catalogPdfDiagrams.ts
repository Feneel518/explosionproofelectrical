// Plain line diagrams for products that have no photo yet. Each is drawn on a 120 x 120 grid
// as [outline, detail]; the renderer strokes details thinner. They show the product type only.
const circle = (x: number, y: number, r: number) => `M${x - r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0Z`;
const box = (x: number, y: number, w: number, h: number, r = 0) => r
  ? `M${x + r} ${y}H${x + w - r}Q${x + w} ${y} ${x + w} ${y + r}V${y + h - r}Q${x + w} ${y + h} ${x + w - r} ${y + h}H${x + r}Q${x} ${y + h} ${x} ${y + h - r}V${y + r}Q${x} ${y} ${x + r} ${y}Z`
  : `M${x} ${y}H${x + w}V${y + h}H${x}Z`;
const line = (...points: number[]) => points.reduce((path, value, index) => path + (index % 2 ? ` ${value}` : `${index ? "L" : "M"}${value}`), "");
const polar = (x: number, y: number, r: number, degrees: number) => {
  const angle = degrees * Math.PI / 180;
  return [x + r * Math.cos(angle), y + r * Math.sin(angle)].map((value) => Number(value.toFixed(2)));
};
const hexagon = (x: number, y: number, r: number) => `${line(...[0, 60, 120, 180, 240, 300].flatMap((degrees) => polar(x, y, r, degrees)))}Z`;
const each = (values: number[], draw: (value: number) => string) => values.map(draw).join("");
const corners = (x: number, y: number, w: number, h: number, r = 2.4) =>
  circle(x, y, r) + circle(x + w, y, r) + circle(x, y + h, r) + circle(x + w, y + h, r);
const thread = (x: number, y: number, w: number, h: number, step = 5) => {
  let path = "";
  for (let top = y + step; top < y + h; top += step) path += line(x, top, x + w, top - 2);
  return path;
};

// The two-chamber switch body used across the range, seen from the front.
const body = circle(60, 33, 25) + circle(60, 87, 25) + circle(30, 33, 5) + circle(90, 33, 5) + circle(30, 87, 5) + circle(90, 87, 5)
  + line(45, 53, 45, 67) + line(75, 53, 75, 67);
const bodyDetail = circle(60, 87, 20) + box(48, 81, 24, 12, 1) + circle(30, 33, 2) + circle(90, 33, 2) + circle(30, 87, 2) + circle(90, 87, 2);
const blade = (degrees: number) => {
  const at = (r: number, offset: number) => polar(60, 52, r, degrees + offset).join(" ");
  return `M${at(8, 0)}Q${at(24, -20)} ${at(35, -6)}A35 35 0 0 1 ${at(35, 28)}Q${at(20, 26)} ${at(8, 42)}`;
};
const lampGuard = "M30 50V80Q30 109 60 109Q90 109 90 80V50";

const diagrams: Record<string, [string, string]> = {
  gland: [line(52, 4, 52, 24) + line(68, 4, 68, 24) + "M42 42V34Q42 24 52 24H68Q78 24 78 34V42" + box(38, 42, 44, 18) + box(42, 60, 36, 8) + box(34, 68, 52, 16) + box(44, 84, 32, 28),
    line(50, 42, 50, 60) + line(70, 42, 70, 60) + line(48, 68, 48, 84) + line(72, 68, 72, 84) + thread(44, 84, 32, 28)],
  plug: [box(28, 18, 64, 24, 2) + box(36, 42, 48, 7) + "M42 49V94L47 100H73L78 94V49", line(45, 18, 45, 42) + line(75, 18, 75, 42) + thread(42, 50, 36, 46)],
  junctionBox: [circle(60, 58, 36) + "M25 48H8V68H25M95 48H112V68H95M50 93V112H70V93" + circle(31.5, 29.5, 5) + circle(88.5, 29.5, 5) + circle(31.5, 86.5, 5) + circle(88.5, 86.5, 5),
    circle(60, 58, 29) + box(46, 51, 28, 14, 1) + line(13, 48, 13, 68) + line(18, 48, 18, 68) + line(107, 48, 107, 68) + line(102, 48, 102, 68) + line(50, 102, 70, 102) + line(50, 107, 70, 107)],
  panel: [box(16, 10, 88, 88, 4) + box(27, 21, 66, 66, 2) + "M34 98V110H46V98M74 98V110H86V98",
    corners(21.5, 15.5, 77, 77) + each([47, 73], (x) => circle(x, 15.5, 2.4) + circle(x, 92.5, 2.4)) + each([41, 67], (y) => circle(21.5, y, 2.4) + circle(98.5, y, 2.4))
    + box(35, 29, 28, 16, 1) + circle(77, 37, 6) + circle(43, 66, 7) + line(43, 60, 43, 72) + circle(77, 66, 7) + circle(77, 66, 3)],
  wellGlass: [box(52, 6, 16, 12) + "M36 40Q36 18 52 18H68Q84 18 84 40" + box(28, 40, 64, 10, 3) + "M38 50V78Q38 102 60 102Q82 102 82 78V50",
    lampGuard + line(60, 50, 60, 109) + line(30, 68, 90, 68) + line(33, 90, 87, 90) + circle(60, 76, 8) + line(46, 22, 44, 40) + line(74, 22, 76, 40)],
  floodlight: [box(24, 18, 72, 56, 5) + box(33, 27, 54, 38, 2) + "M24 44H14V96H106V44H96" + line(34, 104, 86, 104) + line(50, 96, 50, 104) + line(70, 96, 70, 104),
    each([40, 50, 60, 70, 80], (x) => circle(x, 36, 2.2) + circle(x, 46, 2.2) + circle(x, 56, 2.2)) + each([34, 47, 60, 73, 86], (x) => line(x, 18, x, 11)) + line(30, 11, 90, 11) + circle(19, 46, 2) + circle(101, 46, 2)],
  streetlight: ["M14 112V60Q14 45 30 42L100 29Q111 28 111 38V43Q111 49 103 50L26 64V112" + line(6, 112, 34, 112), line(42, 53, 102, 42) + line(56, 68, 53, 82) + line(76, 64, 76, 78) + line(96, 60, 99, 74) + line(14, 78, 26, 78)],
  bulkhead: [box(8, 32, 104, 56, 6) + box(23, 44, 74, 32, 3), corners(15.5, 38.5, 89, 43) + box(35, 55, 50, 10, 5) + line(29, 55, 29, 65) + line(91, 55, 91, 65) + circle(60, 38, 2.4) + circle(60, 82, 2.4)],
  tubelight: [box(5, 42, 15, 36, 3) + box(100, 42, 15, 36, 3) + box(20, 48, 80, 9) + box(20, 63, 80, 9), each([36, 52, 68, 84], (x) => line(x, 44, x, 76)) + line(20, 44, 100, 44) + line(20, 76, 100, 76) + circle(12.5, 60, 3) + circle(107.5, 60, 3)],
  alarm: ["M52 46L98 20V96L52 70Z" + box(98, 17, 7, 82, 3) + box(24, 44, 28, 28, 4) + "M32 72V100M44 72V100M22 100H54", line(68, 37, 68, 79) + line(84, 28, 84, 88) + circle(38, 58, 6) + line(24, 51, 18, 51, 18, 65, 24, 65)],
  gauge: [circle(60, 48, 36) + box(52, 84, 16, 8) + box(45, 92, 30, 9) + box(52, 101, 16, 12), circle(60, 48, 29) + each([150, 180, 210, 240, 270, 300, 330, 360, 390], (degrees) => line(...polar(60, 48, 23, degrees), ...polar(60, 48, 27, degrees))) + line(60, 48, 75, 34) + circle(60, 48, 3) + line(52, 105, 68, 105) + line(52, 109, 68, 109)],
  probe: ["M38 22Q38 8 60 8Q82 8 82 22" + box(35, 22, 50, 18, 3) + "M85 26H100V36H85" + box(52, 40, 16, 8) + box(47, 48, 26, 9) + "M57 57V108Q57 113 60 113Q63 113 63 108V57", line(35, 28, 85, 28) + line(90, 26, 90, 36) + line(95, 26, 95, 36) + line(55, 48, 55, 57) + line(65, 48, 65, 57)],
  pushButton: [body, bodyDetail + circle(48, 32, 9) + circle(48, 32, 5) + circle(72, 32, 6) + circle(72, 32, 3)],
  rotary: [body, bodyDetail + circle(60, 33, 15) + "M55 45V24Q55 18 60 18Q65 18 65 24V45Q65 49 60 49Q55 49 55 45Z" + circle(60, 33, 2)],
  socket: [box(22, 8, 76, 76, 6) + circle(60, 46, 31) + "M50 84V94H70V84" + box(53, 94, 14, 16), corners(29, 15, 62, 62) + circle(60, 46, 24) + circle(60, 33, 4.5) + circle(48, 54, 4.5) + circle(72, 54, 4.5) + line(53, 100, 67, 100) + line(53, 105, 67, 105)],
  fan: [circle(60, 52, 43) + circle(60, 52, 8) + "M42 92L34 113H86L78 92", circle(60, 52, 38) + each([0, 72, 144, 216, 288], blade) + circle(60, 52, 3)],
  clock: [box(6, 32, 108, 52, 6) + box(18, 42, 84, 32, 2), corners(12, 37, 96, 42, 1.8) + line(30, 49, 30, 67) + line(38, 49, 48, 49, 48, 58, 38, 58, 38, 67, 48, 67) + circle(57, 54, 1.4) + circle(57, 62, 1.4)
    + line(67, 49, 77, 49, 77, 67, 67, 67) + line(67, 58, 77, 58) + line(84, 49, 94, 49, 94, 67, 84, 67, 84, 49)],
  torch: [box(6, 32, 7, 56, 2) + "M13 36L38 46V74L13 84Z" + box(38, 46, 58, 28, 2) + box(96, 49, 14, 22, 4), box(52, 41, 16, 5, 2) + each([74, 79, 84, 89], (x) => line(x, 46, x, 74)) + line(24, 41, 24, 79) + line(45, 46, 45, 74)],
  battery: [box(20, 30, 80, 72, 4) + box(32, 20, 16, 10, 1) + box(72, 20, 16, 10, 1), line(20, 46, 100, 46) + line(35, 58, 45, 58) + line(40, 53, 40, 63) + line(75, 58, 85, 58) + box(36, 72, 48, 18, 2)],
  telephone: [box(24, 8, 72, 104, 6) + box(33, 20, 18, 72, 8), line(33, 40, 51, 40) + line(33, 72, 51, 72) + box(61, 20, 27, 15, 2) + each([64, 74.5, 85], (x) => each([48, 58, 68, 78], (y) => circle(x, y, 2.8))) + "M42 92Q42 104 56 102Q68 100 68 92"],
  smokeDetector: [box(16, 30, 88, 11, 3) + "M24 41H96L86 68H34Z" + "M42 68V78Q42 86 60 86Q78 86 78 78V68", each([44, 52, 68, 76], (x) => line(x, 49, 60 + (x - 60) * .85, 62)) + circle(60, 55, 3) + line(42, 76, 78, 76) + circle(24, 35.5, 1.8) + circle(96, 35.5, 1.8)],
  ledModule: [box(18, 18, 84, 84, 4), corners(25, 25, 70, 70) + each([35, 48.5, 62, 75.5], (x) => each([35, 48.5, 62, 75.5], (y) => box(x, y, 9.5, 9.5, 1))) + "M52 102V112M68 102V112"],
  parts: [hexagon(38, 40, 26) + circle(38, 40, 14) + circle(88, 40, 21) + circle(88, 40, 11) + box(16, 80, 13, 28, 2) + box(29, 86, 72, 16, 1), circle(38, 40, 11) + line(16, 89, 29, 89) + line(16, 99, 29, 99) + each([55, 61, 67, 73, 79, 85, 91], (x) => line(x, 86, x + 3, 102))],
  hood: ["M12 76Q12 26 60 26Q108 26 108 76V84H12Z" + line(12, 84, 24, 96, 96, 96, 108, 84), "M22 84Q22 38 60 38Q98 38 98 84" + circle(60, 32, 2) + circle(34, 41, 2) + circle(86, 41, 2)],
  handLamp: ["M50 22V14Q50 5 60 5Q70 5 70 14V22" + box(51, 22, 18, 26, 4) + box(40, 48, 40, 11, 3) + "M46 59V86Q46 100 60 100Q74 100 74 86V59", "M38 59V88Q38 111 60 111Q82 111 82 88V59" + line(60, 59, 60, 111) + line(38, 74, 82, 74) + line(39, 92, 81, 92) + each([29, 35, 41], (y) => line(51, y, 69, y)) + circle(60, 82, 7)],
  mcb: [box(18, 10, 84, 100, 4) + box(31, 24, 58, 34, 2), corners(24, 16, 72, 88) + each([37, 53, 69], (x) => box(x, 30, 14, 22, 1) + box(x + 4, 35, 6, 10, 1)) + circle(60, 82, 13) + "M56 92V74Q56 71 60 71Q64 71 64 74V92Q64 95 60 95Q56 95 56 92Z"],
  clamp: ["M6 50L50 42L112 20Q116 24 112 29L60 56M6 66L50 74L112 96Q116 92 112 87L60 60M6 50L10 56M6 66L10 60" + circle(56, 58, 7), line(10, 56, 15, 53, 20, 56, 25, 53, 30, 56, 35, 53, 40, 56) + line(10, 60, 15, 63, 20, 60, 25, 63, 30, 60, 35, 63, 40, 60) + circle(56, 58, 2.5) + "M80 48Q90 58 80 68M86 45Q97 58 86 71"],
  airCurtain: [box(5, 30, 110, 40, 6), box(14, 58, 92, 6, 2) + line(5, 50, 115, 50) + each([24, 36, 48, 60, 72, 84, 96], (x) => line(x, 58, x, 64)) + each([30, 50, 70, 90], (x) => line(x, 78, x, 98) + line(x - 4, 94, x, 98, x + 4, 94)) + circle(13, 40, 2) + circle(107, 40, 2)],
  callPoint: [box(18, 10, 76, 84, 5) + box(32, 24, 48, 50, 2) + "M48 94V108H64V94", corners(24.5, 16.5, 63, 71) + circle(56, 49, 16) + circle(56, 49, 9) + line(40, 82, 72, 82) + "M94 34Q110 42 104 62" + box(98, 62, 14, 7, 1) + line(105, 69, 105, 88) + line(48, 101, 64, 101)],
};

// First match wins, so specific wording comes before general wording.
const rules: [RegExp, string | null][] = [
  [/coke/i, null],
  [/gland/i, "gland"],
  [/stopping plug|reducer/i, "plug"],
  [/clock/i, "clock"],
  [/battery/i, "battery"],
  [/air curtain/i, "airCurtain"],
  [/regulator/i, "rotary"],
  [/\bfan\b/i, "fan"],
  [/torch/i, "torch"],
  [/hand lamp/i, "handLamp"],
  [/telephone/i, "telephone"],
  [/smoke/i, "smokeDetector"],
  [/call point/i, "callPoint"],
  [/hooter|speaker|annunciator/i, "alarm"],
  [/clamp/i, "clamp"],
  [/rtd|sensor/i, "probe"],
  [/junction box|cable box|proximity/i, "junctionBox"],
  [/rotary|knob|limit switch/i, "rotary"],
  [/socket|plug top/i, "socket"],
  [/led (driver|module|kit)|5050|circuit/i, "ledModule"],
  [/hood|canopy/i, "hood"],
  [/mcb/i, "mcb"],
  [/push button|control station|touch switch|starter|replacement switch|indicator lamp/i, "pushButton"],
  [/well glass|reactor vessel|fitting glass/i, "wellGlass"],
  [/tube(?! axial)|insect killer/i, "tubelight"],
  [/street/i, "streetlight"],
  [/flood/i, "floodlight"],
  [/panel|enclosure|steel box|transformer|static discharge/i, "panel"],
  [/light|lamp|bulk ?head/i, "bulkhead"],
  [/temperature|rpm|detector|indicator|relay/i, "gauge"],
];

/** Diagram type for a product name, or null when no diagram would describe it. */
export function catalogDiagram(name: string) {
  const match = rules.find(([pattern]) => pattern.test(name));
  return match ? match[1] : "parts";
}

export const diagramPaths = (type: string) => diagrams[type];
