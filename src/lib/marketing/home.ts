import type { CatalogProductCard } from "./catalog";
import type { PublicBlogPost } from "./blog";
import { getCategoryLanding, matchesLanding } from "@/lib/seo/categories";

/** Families shown first on the homepage, one product from each. */
const FEATURED_FAMILIES = ["flameproof-lighting-fittings", "flameproof-junction-boxes", "flameproof-panels", "flameproof-switch-gears", "flameproof-cable-glands", "flameproof-instrumentation"];

export type HomeBlogPost = Pick<PublicBlogPost, "slug" | "cat" | "date" | "read" | "image" | "imageAlt" | "title" | "excerpt">;

/** One product per main family, skipping any already shown, topped up in catalog order. */
export function pickFeatured(products: CatalogProductCard[], shown: CatalogProductCard[] = [], count = 6) {
  // Current equipment only: spares, legacy and non-flameproof items stay in the catalog.
  const pool = products.filter((product) => !shown.includes(product) && product.variantCount > 0 && !/legacy|replacement|spare|non[\s-]*flp/i.test(`${product.name} ${product.cat}`));
  const picked: CatalogProductCard[] = [];
  for (const slug of FEATURED_FAMILIES) {
    const landing = getCategoryLanding(slug);
    const matches = landing ? pool.filter((product) => !picked.includes(product) && matchesLanding(product, landing)) : [];
    const match = matches.find((product) => product.image) ?? matches[0];
    if (match) picked.push(match);
  }
  for (const product of pool) if (picked.length < count && !picked.includes(product)) picked.push(product);
  return picked.slice(0, count);
}

/**
 * Only what the homepage shows. Everything returned here is sent to the browser, so the
 * full product list, search text and article bodies must stay on the server.
 */
export function homeData(products: CatalogProductCard[], posts: PublicBlogPost[]) {
  const slim = (product: CatalogProductCard) => ({ ...product, searchText: "" });
  const range = products.slice(0, 6);
  return {
    range: range.map(slim),
    featured: pickFeatured(products, range).map(slim),
    productCount: products.length,
    familyCount: new Set(products.map((product) => product.filter)).size,
    productNames: products.map((product) => product.name),
    blogPosts: posts.map(({ slug, cat, date, read, image, imageAlt, title, excerpt }): HomeBlogPost => ({ slug, cat, date, read, image, imageAlt, title, excerpt })),
  };
}
