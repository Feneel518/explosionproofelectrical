import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { catalogDiagram, diagramPaths } from "../src/lib/marketing/catalogPdfDiagrams";

test("products get the drawing of their own type", () => {
  const expected: Record<string, string | null> = {
    "FLP/WP Stopping Plug": "plug", "NPT Stopping Plug": "plug", "FLP/WP Thread Reducer": "plug",
    "FLP/WP Plug Top": "socket", "FLP/WP Switch Socket Unit": "socket",
    "FLP/WP Rotary Switch": "rotary", "FLP/WP Cleanroom Rotary Switch": "rotary", "Replacement Rotary Switch Knob": "rotary",
    "FLP/WP Streetlight Fitting": "streetlight", "Non-FLP Streetlight Fitting": "streetlight",
    "FLP/WP Tube Axial Fan": "fan", "FLP/WP Tube Light Fitting": "tubelight",
    "FLP/WP Telephone Fitting": "telephone", "FLP/WP Crocodile Clamp Assembly": "clamp",
    "FLP/WP Hand Lamp": "handLamp", "FLP/WP Panel Enclosure (780 × 550 mm)": "panel",
    "Petroleum Coke": null,
  };
  for (const [name, type] of Object.entries(expected)) {
    assert.equal(catalogDiagram(name), type, name);
    if (type) assert.equal(diagramPaths(type)?.length, 2, type);
  }
});

test("the website and the PDF catalog choose drawings the same way", () => {
  const read = (file: string) => readFileSync(new URL(`../src/${file}`, import.meta.url), "utf8");
  assert.match(read("components/site/CatalogDiagram.tsx"), /catalogPdfDiagrams/);
  assert.match(read("lib/marketing/catalogPdf.ts"), /catalogPdfDiagrams/);
  for (const page of ["CatalogCard", "IndustrialProduct"]) assert.doesNotMatch(read(`components/marketing/design-preview/${page}.tsx`), /ProductDiagram/);
});
