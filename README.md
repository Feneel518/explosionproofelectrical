This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

SEO implementation and Search Console setup are documented in [the SEO release notes](docs/seo-release.md). See [validation results](docs/seo-validation.md) and [the engineering content plan](docs/seo-content-plan.md).

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Website search

The public search page at `/search` matches product names, model numbers, SKUs, specifications, and site content. It combines keyword matches with semantic matches from embeddings stored in Postgres.

To enable semantic matches, apply the Prisma migration with `pnpm exec prisma migrate deploy` on the target database. The database must support pgvector. Vercel deployments can use AI Gateway OIDC. For local indexing, supply `AI_GATEWAY_API_KEY` and run `pnpm search:index`.

Deployments refresh embeddings daily through `/api/cron/search` using the existing `CRON_SECRET`. Run `pnpm search:index` for an immediate refresh. Keyword search works while embeddings are being built or AI Gateway is unavailable.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.
