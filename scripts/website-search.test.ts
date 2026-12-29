import assert from "node:assert/strict";
import test from "node:test";
import type { SearchDocument } from "../src/lib/marketing/search/documents";
import { findKeywordMatches, rankWebsiteSearchResults } from "../src/lib/marketing/search/rank";

const documents: SearchDocument[] = [
  { href: "/catalog/junction-box", title: "Flameproof junction box", type: "Product", description: "A rectangular enclosure.", identifiers: ["EX-104-A"], sections: ["IP66", "Cable entry M20"] },
  { href: "/knowledge-hub/cable-glands", title: "Selecting a cable gland", type: "Guide", description: "Check cable entry and the enclosure certificate." },
  { href: "/engineering", title: "Engineering", type: "Page", description: "Design, manufacturing and testing in Vapi." },
];

test("an exact identifier survives punctuation changes and takes priority over vector matches", () => {
  const keywords = findKeywordMatches("ex 104a", documents);
  const results = rankWebsiteSearchResults(documents, keywords, ["/engineering", "/knowledge-hub/cable-glands"]);
  assert.equal(results[0]?.href, "/catalog/junction-box");
  assert.equal(results[0]?.identifier, "EX-104-A");
  assert.deepEqual(findKeywordMatches("EX-1040-A", documents), []);
});

test("keyword fallback finds plural product names and technical specs", () => {
  for (const query of ["junction boxes", "IP66 M20"]) {
    const results = rankWebsiteSearchResults(documents, findKeywordMatches(query, documents), []);
    assert.equal(results[0]?.href, "/catalog/junction-box");
  }
});

test("hybrid ranking deduplicates results and excludes URLs outside the current corpus", () => {
  const keywords = findKeywordMatches("cable glands", documents);
  const results = rankWebsiteSearchResults(documents, keywords, ["/archived", "/engineering", "/knowledge-hub/cable-glands"]);
  assert.deepEqual(results.map((result) => result.href), ["/knowledge-hub/cable-glands", "/engineering"]);
});
