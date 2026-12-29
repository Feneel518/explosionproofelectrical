CREATE EXTENSION IF NOT EXISTS vector WITH SCHEMA public;

CREATE TABLE "website_search_embeddings" (
    "fingerprint" TEXT NOT NULL,
    "embedding" public.vector(1536) NOT NULL,
    CONSTRAINT "website_search_embeddings_pkey" PRIMARY KEY ("fingerprint")
);
