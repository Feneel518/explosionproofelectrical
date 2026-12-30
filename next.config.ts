import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  async redirects() {
    return [
      { source: "/about-us", destination: "/story", statusCode: 301 },
      { source: "/contact-us", destination: "/contact", statusCode: 301 },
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
    "/api/catalog/pdf": ["./public/catalog/**/*", "./public/asset/**/*", "./public/marketing/**/*"],
  },
  images: {
    // Smallest modern format the browser accepts; optimised copies are cached for 31 days
    // (uploaded files get new URLs when they change).
    formats: ["image/avif", "image/webp"],
    minimumCacheTTL: 2678400,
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
