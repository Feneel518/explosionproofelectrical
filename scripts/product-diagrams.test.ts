import assert from "node:assert/strict";
import test from "node:test";
import { diagramFor, diagramTitles, frameFor, hasDiagram, isTurned, outlineOf, type DiagramKind } from "../src/components/site/diagram-kinds";

const kinds = Object.keys(diagramTitles) as DiagramKind[];

test("products get a drawing of what they are", () => {
  const cases: [string, string, DiagramKind][] = [
    ["FLP/WP Stopping Plug", "Flameproof Accessories", "plug"],
    ["Plug Top", "Flameproof Spare Accessories", "switchsocket"],
    ["FLP/WP Exhaust Fan", "Flameproof Fans", "fan"],
    ["FLP/WP Tube Axial Fan", "Flameproof Fans", "fan"],
    ["Replacement Wall Fan Regulator", "Flameproof Spare Accessories", "part"],
    ["Replacement Well Glass Guard", "Flameproof Spare Accessories", "part"],
    ["Crocodile Clamp Assembly", "Flameproof Accessories", "part"],
    ["Metric Cable Gland", "Flameproof Spare Accessories", "gland"],
    ["FLP/WP Temperature Indicator", "Flameproof Switch Gears", "indicator"],
    ["FLP/WP Telephone Fitting", "FLP/WP Telephone Fitting", "telephone"],
    ["Replacement LED Driver", "Flameproof Spare Accessories", "leddriver"],
    ["LED 5050", "Flameproof Spare Accessories", "ledmodule"],
    ["LED Rechargeable Torch", "FLP/WP Torch", "handlamp"],
    ["FLP/WP Cleanroom Human Body Static Discharge Unit", "Flameproof Fire Alarm", "enclosure"],
    ["FLP/WP Reactor Vessel Lamp", "Flameproof Lighting Fittings", "vessellamp"],
    ["FLP/WP Hand Lamp", "Flameproof Lighting Fittings", "handlamp"],
    ["FLP/WP DOL Starter", "Flameproof Switch Gears", "starter"],
    ["FLP/WP Control Station", "Flameproof Panels", "panel"],
    ["FLP/WP Stop-Forward-Reverse Control Station", "Flameproof Switch Gears", "pushbutton"],
    ["FLP/WP Start-Stop Push Button Station", "Flameproof Switch Gears", "pushbutton"],
    ["FLP/WP Panel Enclosure (680 × 525 mm)", "Flameproof Junction Boxes", "panel"],
    ["FLP/WP Junction Box (100 × 100 mm)", "Flameproof Junction Boxes", "junctionbox"],
    ["FLP/WP Rotary Switch", "Flameproof Switch Gears", "rotaryswitch"],
    ["FLP/WP Floodlight Enclosure", "Flameproof Lighting Fittings", "floodlight"],
    ["FLP/WP Well Glass Light Fitting 12 W", "Flameproof Lighting Fittings", "wellglass12"],
    ["FLP/WP Bulk Head Fitting (T/O)", "Flameproof Clean-Room Lighting Fittings", "bulkhead"],
  ];
  for (const [name, category, kind] of cases) assert.equal(diagramFor(name, category), kind, name);
});

test("products that are not equipment get no drawing", () => {
  assert.equal(hasDiagram("Petroleum Coke"), false);
  assert.equal(hasDiagram("FLP/WP Hooter"), true);
});

test("every drawing is centred and carries a similar visual weight", () => {
  for (const kind of kinds) {
    const [x, y, w, h] = outlineOf(kind), [vx, vy, side] = frameFor(kind).viewBox.split(" ").map(Number);
    assert.ok(Math.abs(x + w / 2 - vx - side / 2) < 0.2 && Math.abs(y + h / 2 - vy - side / 2) < 0.2, `${kind} is off centre`);
    const fill = Math.max(w, h) / side;
    assert.ok(fill >= 0.83 && fill <= 0.99, `${kind} fills ${fill}`);
  }
});

test("enlarged drawings keep the line weight of the others", () => {
  for (const kind of kinds) {
    const { viewBox, stroke } = frameFor(kind);
    assert.ok(Math.abs(stroke / Number(viewBox.split(" ")[2]) * 257 - 1) < 0.01, kind);
  }
  assert.deepEqual(kinds.filter(isTurned), ["tubelight"]);
});
