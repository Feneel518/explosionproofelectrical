import assert from "node:assert/strict";
import test from "node:test";
import { chosenItemDrawings, chosenItemImages, lineMedia, newItemMedia } from "../src/lib/sales/itemImages";

const file = (id: string, title: string | null = null) => ({ id, url: `https://x.test/${id}`, title });
const own = (...ids: string[]) => lineMedia(ids.map((id) => file(id, `Name ${id}`)), []);
const shared = (...ids: string[]) => lineMedia([], ids.map((id) => file(id, `Name ${id}`)));
const ids = (media: { id: string }[]) => media.map((item) => item.id);

test("a new line offers every photo and chooses only the variant's main one", () => {
  const line = newItemMedia(own("a", "b", "c"), []);
  assert.deepEqual(line.selectedVariantImageIds, ["a"]);
  assert.deepEqual(ids(line.variantImagesSnapshot), ["a", "b", "c"]);
  assert.equal(line.variantImagesSnapshot[1].title, "Name b");
  assert.equal(line.showVariantImages, true);
  assert.equal(line.showVariantDrawings, false);
});

test("shared panel files are offered but never chosen for the user when there are several", () => {
  const line = newItemMedia(shared("p1", "p2"), shared("d1", "d2"));
  assert.deepEqual([line.selectedVariantImageIds, line.selectedVariantDrawingIds], [[], []]);
  assert.deepEqual([line.showVariantImages, line.showVariantDrawings], [false, false]);
  assert.deepEqual([ids(line.variantImagesSnapshot), ids(line.variantDrawingsSnapshot)], [["p1", "p2"], ["d1", "d2"]]);
  assert.deepEqual([chosenItemImages(line), chosenItemDrawings(line)], [[], []]);
  const single = newItemMedia(shared("p1"), shared("d1"));
  assert.deepEqual([single.selectedVariantImageIds, single.selectedVariantDrawingIds], [["p1"], ["d1"]]);
});

test("a variant's own files come first and the same file is not offered twice", () => {
  const merged = lineMedia([file("a")], [{ ...file("x"), url: "https://x.test/a" }, file("p")]);
  assert.deepEqual(merged.map((item) => [item.id, item.shared]), [["a", false], ["p", true]]);
  assert.deepEqual(newItemMedia(merged, merged).selectedVariantDrawingIds, ["a"]);
});

test("the customer sees only what was chosen", () => {
  const line = { ...newItemMedia(own("a", "b", "c"), shared("d1", "d2", "d3")), selectedVariantImageIds: ["b"], selectedVariantDrawingIds: ["d3", "d1"] };
  assert.deepEqual(ids(chosenItemImages(line, "https://x.test/a")), ["b"]);
  assert.deepEqual(ids(chosenItemDrawings(line)), ["d1", "d3"]);
});

test("single files and older lines keep working", () => {
  assert.equal(chosenItemImages(newItemMedia(own("a"), []), "https://x.test/new")[0].url, "https://x.test/new");
  assert.equal(chosenItemImages({ variantImagesSnapshot: null }, "https://x.test/main")[0].url, "https://x.test/main");
  assert.deepEqual(ids(chosenItemDrawings({ variantDrawingsSnapshot: [file("d")], selectedVariantDrawingIds: [] })), ["d"]);
  assert.deepEqual(chosenItemImages({ variantImagesSnapshot: [{ id: "bad" }, null, "x"] }), []);
});
