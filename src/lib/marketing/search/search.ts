import "server-only";

import { headers } from "next/headers";
import { consumeSubmissionLimit, SubmissionLimitError } from "@/lib/security/submissionLimit";
import { getWebsiteSearchDocuments } from "./documents";
import { findKeywordMatches, rankWebsiteSearchResults } from "./rank";
import { findSemanticMatches } from "./vectors";

async function limitSemanticSearch() {
  const requestHeaders = await headers();
  const ip = requestHeaders.get("x-vercel-forwarded-for")
    || requestHeaders.get("x-real-ip")
    || requestHeaders.get("x-forwarded-for")?.split(",")[0]
    || "unknown";
  await consumeSubmissionLimit("website-semantic-search", ip, 30, 60);
}

export async function searchWebsite(query: string) {
  const documents = await getWebsiteSearchDocuments();
  const keywordMatches = findKeywordMatches(query, documents);
  const exactCode = keywordMatches[0]?.identifier;
  const gatewayConfigured = process.env.AI_GATEWAY_API_KEY || process.env.VERCEL_OIDC_TOKEN || process.env.VERCEL === "1";
  const semanticMatches = !exactCode && gatewayConfigured
    ? await findSemanticMatches(query, documents, limitSemanticSearch).catch((error: unknown) => {
      const code = typeof error === "object" && error && "code" in error ? error.code : undefined;
      if (!(error instanceof SubmissionLimitError) && code !== "P2021") {
        console.warn("Website semantic search unavailable", error instanceof Error ? error.name : "UnknownError");
      }
      return [];
    })
    : [];
  return rankWebsiteSearchResults(documents, keywordMatches, semanticMatches);
}
