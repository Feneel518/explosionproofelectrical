import type { NextConfig } from "next";
import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";

/** Changes whenever the catalog's code, fonts or company pages change, so a new PDF is made after such a deployment. */
function catalogDesign() {
  const hash = createHash("sha256");
  const code = readdirSync("src/lib/marketing").filter((name) => /^catalogPdf.*\.ts$/.test(name)).map((name) => `src/lib/marketing/${name}`);
  const fonts = readdirSync("public/catalog/fonts").map((name) => `public/catalog/fonts/${name}`);
  for (const file of [...code, ...fonts, "public/catalog/reference-company.pdf"].sort()) hash.update(file).update(readFileSync(file));
  return hash.digest("hex").slice(0, 16);
}

// sharp 0.35 moved its files, so Next.js no longer finds the Linux image library it needs by itself.
// Use the real folder: a path through pnpm's links makes Vercel reject the deployment.
const sharpFiles = ["./node_modules/.pnpm/@img+sharp-libvips-linux-x64@*/node_modules/@img/sharp-libvips-linux-x64/lib/*"];
const catalogFiles = ["./public/catalog/**/*", "./public/asset/**/*", "./public/marketing/**/*", ...sharpFiles];

const nextConfig: NextConfig = {
  env: { CATALOG_DESIGN: catalogDesign() },
  async redirects() {
    return [
      { source: "/about-us", destination: "/story", statusCode: 301 },
      { source: "/contact-us", destination: "/contact", statusCode: 301 },
      // Merged: the IIC box is the same product, with IIC in its gas group.
      { source: "/catalog/flpwp-junction-box-250dia-iic", destination: "/catalog/flpwp-junction-box-250-dia", statusCode: 301 },
    ];
  },
  async headers() {
    // Images and models in public/ are otherwise re-checked on every visit.
    const assets = ["marketing", "asset", "models"].map((folder) => ({ source: `/${folder}/:path*`, headers: [{ key: "Cache-Control", value: "public, max-age=604800, stale-while-revalidate=2592000" }] }));
    return [...assets, { source: "/design-preview/:path*", headers: [{ key: "X-Robots-Tag", value: "noindex, follow" }] }];
  },
  serverExternalPackages: ["@node-rs/argon2", "pdfkit", "pdf-parse", "playwright-core", "@sparticuz/chromium"],
  outputFileTracingIncludes: {
    "/dashboard/inbox": ["./node_modules/pdf-parse/dist/**/*", "./node_modules/.pnpm/pdfjs-dist@*/node_modules/pdfjs-dist/legacy/build/pdf.worker.mjs"],
    "/api/quotations/*/pdf": ["./node_modules/@sparticuz/chromium/**/*", "./node_modules/playwright-core/**/*"],
    "/dashboard/sales/quotations/*": ["./node_modules/@sparticuz/chromium/**/*", "./node_modules/playwright-core/**/*"],
    "/quotations/*/view": ["./node_modules/@sparticuz/chromium/**/*", "./node_modules/playwright-core/**/*"],
    "/api/catalog/pdf": catalogFiles,
    "/api/cron/catalog": catalogFiles,
    "/product-image/*": sharpFiles,
  },
  images: {
    // Smallest modern format the browser accepts; optimised copies are cached for 31 days
    // (uploaded files get new URLs when they change).
    formats: ["image/avif", "image/webp"],
    minimumCacheTTL: 2678400,
    // Product photos in the shared catalog look carry a version; other site images have no query.
    localPatterns: [{ pathname: "/product-image/**" }, { pathname: "/**", search: "" }],
    remotePatterns: [
      {
        protocol: "https",
        hostname: "z4zi8ouylj.ufs.sh",
        pathname: "/**",
      },
      {
        protocol: "https",
        hostname: "**.ufs.sh",
        pathname: "/**",
      },
      {
        protocol: "https",
        hostname: "utfs.io",
        pathname: "/**",
      },
    ],
  },
};

export default nextConfig;
