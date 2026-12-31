import { cadDrawings, type CadKind } from "./cad-drawings";

export type DiagramKind = CadKind | "floodlight" | "streetlight" | "pushbutton" | "gland" | "tubelight" | "enclosure"
  | "indicator" | "hooter" | "handlamp" | "vessellamp" | "starter" | "limitswitch" | "exitlight" | "fan" | "plug" | "telephone" | "ledmodule" | "leddriver" | "part";

export const diagramTitles: Record<DiagramKind, string> = {
  wellglass: "Flameproof LED well glass fitting, 45 W",
  wellglass12: "Flameproof LED well glass fitting, 12 W",
  sunflower: "Flameproof LED high bay, sunflower type",
  bulkhead: "Flameproof bottom-openable LED bulkhead",
  floodlight: "Flameproof flood light fitting",
  streetlight: "Flameproof LED street light fitting",
  pushbutton: "Flameproof start / stop push button station",
  rotaryswitch: "Flameproof ON / OFF rotary switch",
  switchsocket: "Flameproof switch socket unit",
  gland: "Flameproof cable gland",
  junctionbox: "Flameproof junction box",
  panel: "Flameproof panel box",
  tubelight: "Flameproof twin tube light fitting",
  enclosure: "Flameproof enclosure",
  indicator: "Flameproof digital indicator",
  hooter: "Flameproof hooter",
  handlamp: "Flameproof hand lamp",
  vessellamp: "Flameproof reactor vessel lamp",
  starter: "Flameproof motor starter",
  limitswitch: "Flameproof limit switch",
  exitlight: "Flameproof emergency exit light",
  fan: "Flameproof fan",
  plug: "Flameproof stopping plug",
  telephone: "Flameproof telephone",
  ledmodule: "LED module",
  leddriver: "LED driver",
  part: "Spare part",
};

/** What a product is, read from its name. The first match wins, so specific words come first. */
const nameRules: [RegExp, DiagramKind][] = [
  [/cable gland|\bgland/, "gland"],
  [/stopping plug|thread reducer/, "plug"],
  [/\bfan\b(?!.*regulator)|exhaust/, "fan"],
  [/plug top/, "switchsocket"],
  [/\bled driver/, "leddriver"],
  [/\bled (module|kit|5050)/, "ledmodule"],
  // A spare is not the product it fits, so it never borrows that product's drawing.
  [/^(flp\/wp |non-flp )?(replacement|spare)\b|crocodile clamp/, "part"],
  [/telephone/, "telephone"],
  [/hooter/, "hooter"],
  [/limit switch/, "limitswitch"],
  [/starter/, "starter"],
  [/temperature (indicator|controller)|\brpm\b|indicator/, "indicator"],
  [/exit light/, "exitlight"],
  [/vessel lamp/, "vessellamp"],
  [/hand ?lamp|torch/, "handlamp"],
  [/push\s*-?\s*button|start\s*\/?-?\s*stop|stop-forward/, "pushbutton"],
  [/rotary|\bon\s*\/?\s*off\b|isolator|3 chamber/, "rotaryswitch"],
  [/street/, "streetlight"],
  [/socket/, "switchsocket"],
  [/sunflower|high\s*-?\s*bay/, "sunflower"],
  [/bulk\s*-?\s*head|false\s*ceiling|recessed/, "bulkhead"],
  [/well\s*-?\s*glass.*\b12\s*w\b|\b12\s*w\b.*well\s*-?\s*glass/, "wellglass12"],
  [/well\s*-?\s*glass/, "wellglass"],
  [/\btube|fluorescent|linear/, "tubelight"],
  [/flood/, "floodlight"],
  [/junction|\bjb\b/, "junctionbox"],
  [/panel|distribution|feeder|\bdb\b|\bmcb\b/, "panel"],
  [/\blight\b|\blamp\b/, "wellglass"],
];

/** Used only when the name alone does not say what the product is. */
const categoryRules: [RegExp, DiagramKind][] = [
  [/spare/, "part"],
  [/clean\s*-?\s*room.*light/, "bulkhead"],
  [/light/, "wellglass"],
  [/junction/, "junctionbox"],
  [/panel/, "panel"],
  [/gland/, "gland"],
];
const boxShaped = /speaker|enclosure|discharge|detector|sensor|relay|call point/;

/** False for the few products, such as petcoke, that no drawing would describe. */
export const hasDiagram = (name: string) => !/petcoke|petroleum coke/i.test(name);

/** Picks the drawing that best represents a product. */
export function diagramFor(name: string, category = ""): DiagramKind {
  const text = name.toLowerCase().trim(), group = category.toLowerCase();
  // A control station listed with the panels is a panel box; elsewhere it is a push button station.
  if (/control station/.test(text) && !/stop/.test(text)) return /panel/.test(group) ? "panel" : "pushbutton";
  for (const [rule, kind] of nameRules) if (rule.test(text)) return kind;
  if (boxShaped.test(text)) return "enclosure";
  for (const [rule, kind] of categoryRules) if (rule.test(group)) return kind;
  return "enclosure";
}

type Box = [x: number, y: number, width: number, height: number];

/** Outline of the part itself (no centre lines, sizes or callouts) in the 400 × 400 box. */
const outlines: Record<Exclude<DiagramKind, CadKind>, Box> = {
  floodlight: [67, 32, 289, 330], streetlight: [95.5, 27, 206.5, 345], pushbutton: [112, 46, 192, 314],
  gland: [28, 140, 328, 120], tubelight: [30, 158, 356, 84], enclosure: [96, 48, 208, 290],
  indicator: [100, 46, 200, 314], hooter: [96, 30, 208, 327], handlamp: [136, 20, 132, 337],
  vessellamp: [92, 44, 216, 280], starter: [107, 34, 186, 318], limitswitch: [104, 42, 192, 306],
  exitlight: [95, 58, 210, 288], fan: [66, 66, 268, 268], plug: [100, 130, 214, 140],
  telephone: [110, 56, 180, 294], ledmodule: [100, 100, 200, 240], leddriver: [40, 140, 320, 120], part: [60, 104, 280, 192],
};
export const outlineOf = (kind: DiagramKind): Box => kind in cadDrawings ? cadDrawings[kind as CadKind].box : outlines[kind as keyof typeof outlines];

/** Drawn upright to leave room for labels, but laid lengthwise on cards, as the fitting is mounted. */
export const isTurned = (kind: DiagramKind) => kind === "tubelight";

/** Side of the square a drawing with an average, square outline is framed in. */
const BASE_SIDE = 257;
/**
 * Frames a drawing so every product carries the same visual weight on a card, whatever its
 * shape: long thin parts reach nearly to the edge, compact ones keep more room around them.
 * `stroke` keeps the line weight the same on the page however much a drawing is enlarged.
 */
export function frameFor(kind: DiagramKind) {
  const [x, y, w, h] = outlineOf(kind);
  const longest = Math.max(w, h);
  const side = Math.max(longest / 0.98, (longest + Math.sqrt(w * h)) / 2 / 0.84);
  const round = (n: number) => Math.round(n * 10) / 10;
  return {
    viewBox: [x + w / 2 - side / 2, y + h / 2 - side / 2, side, side].map(round).join(" "),
    stroke: Math.round(side / BASE_SIDE * 100) / 100,
  };
}
