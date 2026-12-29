import type { Metadata } from "next";
import Form from "next/form";
import Link from "next/link";
import { ArrowUpRight, Search } from "lucide-react";
import { Suspense } from "react";
import { IndustrialShell } from "@/components/marketing/design-preview/IndustrialChrome";
import { SiteRoot } from "@/components/site/SiteRoot";
import { searchWebsite } from "@/lib/marketing/search/search";
import styles from "./search.module.css";

export const metadata: Metadata = {
  title: "Search",
  description: "Find products, model numbers, articles and technical guides across the ExEC website.",
  robots: { index: false, follow: true },
  referrer: "strict-origin",
};

const maxQueryLength = 160;
const maxResults = 20;
const examples = ["Junction boxes", "Zone 1 lighting", "How to choose a cable gland"];

async function SearchResults({ query }: { query: string }) {
  const results = await searchWebsite(query).catch((error: unknown) => {
    console.error("Website search failed", error instanceof Error ? error.name : "UnknownError");
    return null;
  });
  if (!results) {
    return <p className={styles.status} role="status">Search is temporarily unavailable. Try again in a moment.</p>;
  }
  if (!results.length) {
    return <p className={styles.status} role="status">No matches for “{query}”. Try a product name, model number or a shorter phrase.</p>;
  }
  return (
    <>
      <p className={styles.status} role="status">
        {results.length > maxResults ? `Top ${maxResults} matches` : `${results.length} ${results.length === 1 ? "result" : "results"}`}
        {" for “"}{query}{"”"}
      </p>
      <ul className={styles.results}>
        {results.slice(0, maxResults).map((result) => (
          <li key={result.href}>
            <Link href={result.href} className={styles.result}>
              <span className={styles.type}>{result.type}</span>
              <div className={styles.resultText}>
                <h2>{result.title}</h2>
                {result.identifier && <span className={styles.identifier}>{result.identifier}</span>}
                <p>{result.description}</p>
              </div>
              <ArrowUpRight size={20} aria-hidden="true" />
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}

export default async function SearchPage({ searchParams }: { searchParams: Promise<{ q?: string | string[] }> }) {
  const { q } = await searchParams;
  const query = (Array.isArray(q) ? q[0] : q)?.trim().slice(0, maxQueryLength).trimEnd() ?? "";
  const canSearch = /[\p{L}\p{N}]/u.test(query);

  return (
    <SiteRoot>
      <IndustrialShell>
        <section className={styles.search}>
          <h1>Search the website</h1>
          <Form action="/search" role="search" className={styles.form}>
            <label htmlFor="website-search" className="sr-only">Search products, guides and pages</label>
            <input key={query} id="website-search" name="q" type="search" enterKeyHint="search" autoComplete="off"
              defaultValue={query} maxLength={maxQueryLength} placeholder="Product, model number or question" required />
            <button type="submit"><Search size={18} aria-hidden="true" /> Search</button>
          </Form>
          {canSearch ? (
            <Suspense key={query} fallback={<p className={styles.status} role="status">Searching…</p>}>
              <SearchResults query={query} />
            </Suspense>
          ) : (
            <>
              <p className={styles.status}>{query ? "Enter a word or model number to search." : "Try a search"}</p>
              <ul className={styles.examples}>
                {examples.map((term) => <li key={term}><Link href={`/search?q=${encodeURIComponent(term)}`} prefetch={false}>{term}</Link></li>)}
              </ul>
            </>
          )}
        </section>
      </IndustrialShell>
    </SiteRoot>
  );
}
