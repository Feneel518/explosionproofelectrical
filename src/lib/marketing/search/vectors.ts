import { embed, embedMany } from "ai";
import { Prisma } from "@prisma/client";
import { databaseSchema, prisma } from "@/lib/prisma/db";
import { embeddingModel, getSearchPassages, getWebsiteSearchDocuments, type SearchDocument } from "./documents";

const embeddingTable = Prisma.raw(`"${databaseSchema}"."website_search_embeddings"`);
const batchSize = 64;

export async function refreshWebsiteSearchIndex() {
  const documents = await getWebsiteSearchDocuments();
  const passages = new Map(documents.flatMap((document) =>
    getSearchPassages(document).map(({ fingerprint, text }) => [fingerprint, text] as const),
  ));
  const fingerprints = [...passages.keys()];
  const existing = await prisma.websiteSearchEmbedding.findMany({
    where: { fingerprint: { in: fingerprints } },
    select: { fingerprint: true },
  });
  for (const { fingerprint } of existing) passages.delete(fingerprint);

  const pending = [...passages];
  for (let offset = 0; offset < pending.length; offset += batchSize) {
    const batch = pending.slice(offset, offset + batchSize);
    const { embeddings } = await embedMany({
      model: embeddingModel,
      values: batch.map(([, text]) => text),
      maxRetries: 1,
      abortSignal: AbortSignal.timeout(25_000),
    });
    const rows = batch.map(([fingerprint], index) => ({
      fingerprint,
      embedding: JSON.stringify(embeddings[index]),
    }));
    await prisma.$executeRaw`
      INSERT INTO ${embeddingTable} (fingerprint, embedding)
      SELECT row.fingerprint, row.embedding::public.vector
      FROM jsonb_to_recordset(${JSON.stringify(rows)}::jsonb) AS row(fingerprint text, embedding text)
      ON CONFLICT (fingerprint) DO NOTHING
    `;
  }

  return { documents: documents.length, indexed: pending.length, reused: existing.length };
}

export async function findSemanticMatches(query: string, documents: SearchDocument[], authorize: () => Promise<void>) {
  const fingerprint = await prisma.websiteSearchEmbedding.findFirst({ select: { fingerprint: true } });
  if (!fingerprint) return [];

  await authorize();
  const { embedding } = await embed({
    model: embeddingModel,
    value: query,
    maxRetries: 0,
    abortSignal: AbortSignal.timeout(2500),
  });
  const passages = documents.flatMap((document) => getSearchPassages(document)
    .map(({ fingerprint }) => ({ href: document.href, fingerprint })));

  // Match against current public passages so unpublished or edited content cannot
  // appear through an older embedding. Return one distance per page.
  const vector = Prisma.sql`${JSON.stringify(embedding)}::public.vector`;
  const matches = await prisma.$queryRaw<{ href: string }[]>`
    WITH distances AS (
      SELECT passage.href, MIN(indexed.embedding OPERATOR(public.<=>) ${vector}) AS distance
      FROM jsonb_to_recordset(${JSON.stringify(passages)}::jsonb) AS passage(href text, fingerprint text)
      JOIN ${embeddingTable} AS indexed USING (fingerprint)
      GROUP BY passage.href
    )
    SELECT href FROM distances
    WHERE distance <= 0.60
    ORDER BY distance, href
    LIMIT 40
  `;
  return matches.map(({ href }) => href);
}
