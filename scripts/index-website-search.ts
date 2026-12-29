import { config } from "dotenv";

config({ path: [".env.local", ".env"], quiet: true });

async function main() {
  const { refreshWebsiteSearchIndex } = await import("../src/lib/marketing/search/vectors");
  const { prisma } = await import("../src/lib/prisma/db");
  try {
    console.log(await refreshWebsiteSearchIndex());
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : "Search indexing failed");
  process.exitCode = 1;
});
