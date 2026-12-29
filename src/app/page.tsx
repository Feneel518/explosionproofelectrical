import { IndustrialHome } from "@/components/marketing/design-preview/IndustrialHome";
import { SiteRoot } from "@/components/site/SiteRoot";
import { getCatalogData } from "@/lib/marketing/catalog";
import { getPublishedBlogPosts } from "@/lib/marketing/blog";
import { knowledgeArticles } from "@/lib/marketing/knowledge";
import { homeData } from "@/lib/marketing/home";
import { categoryLandings } from "@/lib/seo/categories";
import type { Metadata } from "next";
import { absoluteUrl, SITE_DESCRIPTION, SITE_TITLE_DEFAULT, OG_IMAGES } from "@/lib/seo/site";

export const metadata: Metadata = {
  title: { absolute: SITE_TITLE_DEFAULT }, description: SITE_DESCRIPTION,
  alternates: { canonical: "/" },
  openGraph: { title: SITE_TITLE_DEFAULT, description: SITE_DESCRIPTION, url: absoluteUrl("/"), type: "website", images: OG_IMAGES },
};

// Served from cache and refreshed at most every 60 s, so dashboard changes appear within a minute.
export const revalidate = 60;

export default async function Home() {
  const [{ products }, posts] = await Promise.all([getCatalogData(), getPublishedBlogPosts(5)]);
  const guides = knowledgeArticles.slice(0, 8).map(({ slug, shortTitle, category, description, readMinutes }) => ({ slug, shortTitle, category, description, readMinutes }));
  return <SiteRoot><IndustrialHome {...homeData(products, posts)} families={categoryLandings.map(({ name, slug }) => ({ name, slug }))} guides={guides} /></SiteRoot>;
}
