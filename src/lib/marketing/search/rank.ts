import type { SearchDocument } from "./documents";

const ignoredWords = new Set([
  "a", "an", "and", "are", "can", "do", "does", "for", "from", "how", "i",
  "in", "is", "me", "of", "or", "show", "the", "to", "what", "which", "with",
]);

function normalize(text: string) {
  return text.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase();
}

function words(text: string) {
  return normalize(text).match(/[\p{L}\p{N}]+/gu) ?? [];
}

function singular(word: string) {
  if (word.length <= 4) return word;
  if (word.endsWith("ies")) return word.slice(0, -3) + "y";
  if (/(ches|shes|xes|sses|zes)$/.test(word)) return word.slice(0, -2);
  return /[^sui]s$/.test(word) ? word.slice(0, -1) : word;
}

function matchCount(terms: string[], text: string) {
  const tokens = new Set(words(text).map(singular));
  return terms.filter((term) => tokens.has(term)).length;
}

export function findKeywordMatches(query: string, documents: SearchDocument[]) {
  const queryWords = words(query);
  if (!queryWords.length) return [];
  const key = queryWords.join("");
  const phrase = queryWords.join(" ");
  const meaningful = queryWords.filter((word) => !ignoredWords.has(word));
  const terms = [...new Set((meaningful.length ? meaningful : queryWords).map(singular))];
  const minimum = terms.length <= 2 ? terms.length : Math.ceil(terms.length * 0.6);

  return documents.flatMap((document) => {
    const identifier = key.length >= 3 ? document.identifiers?.find((value) => words(value).join("") === key) : undefined;
    const title = words(document.title).join(" ");
    const exactTitle = title === phrase;
    const wholePhrase = ` ${title} `.includes(` ${phrase} `);
    const titleHits = matchCount(terms, document.title);
    const descriptionHits = matchCount(terms, document.description);
    const bodyHits = matchCount(terms, [document.title, document.description, ...(document.sections ?? [])].join(" "));
    if (!identifier && bodyHits < minimum) return [];
    const priority = identifier ? 2 : exactTitle ? 1 : 0;
    const score = bodyHits + titleHits * 5 + descriptionHits * 2 + (wholePhrase ? 8 : 0);
    return [{ href: document.href, identifier, priority, score }];
  }).sort((a, b) => b.priority - a.priority || b.score - a.score || a.href.localeCompare(b.href));
}

export function rankWebsiteSearchResults(
  documents: SearchDocument[],
  keywordMatches: ReturnType<typeof findKeywordMatches>,
  semanticMatches: string[],
) {
  const rankings = new Map<string, { score: number; priority: number; identifier?: string }>();
  keywordMatches.forEach((match, index) => {
    rankings.set(match.href, { score: 1.1 / (20 + index), priority: match.priority, identifier: match.identifier });
  });
  semanticMatches.forEach((href, index) => {
    const rank = rankings.get(href) ?? { score: 0, priority: 0 };
    rank.score += 1 / (20 + index);
    rankings.set(href, rank);
  });

  const byHref = new Map(documents.map((document) => [document.href, document]));
  return [...rankings.entries()]
    .sort(([, a], [, b]) => b.priority - a.priority || b.score - a.score)
    .flatMap(([href, { identifier }]) => {
      const document = byHref.get(href);
      if (!document) return [];
      const { title, type, description } = document;
      return [{ href, title, type, description, identifier }];
    });
}
