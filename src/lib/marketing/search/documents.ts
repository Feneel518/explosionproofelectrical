import { createHash } from "node:crypto";
import sanitizeHtml from "sanitize-html";
import { categoryLandings } from "@/lib/seo/categories";
import { industryPages } from "@/lib/seo/industries";
import { COMPANY_ADDRESS, COMPANY_EMAIL, SITE_DESCRIPTION, SITE_NAME } from "@/lib/seo/site";
import { getPublishedBlogPosts } from "../blog";
import { getPublishedCatalogCategories, getPublishedCatalogProducts } from "../catalog";
import { knowledgeArticles } from "../knowledge";

export type SearchDocument = {
  href: string;
  title: string;
  type: "Product" | "Category" | "Guide" | "Article" | "Industry" | "Page";
  description: string;
  sections?: string[];
  identifiers?: string[];
};

export const embeddingModel = "openai/text-embedding-3-small";

const pages: SearchDocument[] = [
  { href: "/", title: SITE_NAME, type: "Page", description: SITE_DESCRIPTION },
  { href: "/catalog", title: "Product catalog", type: "Page", description: "Browse ExEC flameproof and explosion-proof electrical equipment or download the product catalog as a PDF." },
  { href: "/gallery", title: "Product gallery", type: "Page", description: "View photographs of flameproof products and hazardous-area electrical equipment." },
  { href: "/story", title: "Our story", type: "Page", description: "The history of ExEC, designing and manufacturing flameproof electrical equipment in Vapi, Gujarat since 1996." },
  { href: "/engineering", title: "Engineering", type: "Page", description: "How ExEC designs, manufactures and tests flameproof enclosures and custom electrical equipment for hazardous areas." },
  { href: "/contact", title: "Contact ExEC", type: "Page", description: "Request a quote, product information or technical support from our sales and engineering team in Vapi.", sections: [COMPANY_EMAIL, Object.values(COMPANY_ADDRESS).join(" ")] },
  { href: "/industries", title: "Industries", type: "Page", description: "Explore flameproof electrical equipment for oil and gas, chemicals, pharmaceutical manufacturing and refineries." },
  { href: "/certifications", title: "Certification and approval documents", type: "Page", description: "Request certificates for a specific product and configuration. Review IECEx and PESO references, Ex markings, and the scope of approvals." },
  { href: "/blog", title: "Journal", type: "Page", description: "Articles about flameproof equipment, selection, manufacturing and installation." },
  { href: "/knowledge-hub", title: "Knowledge centre", type: "Page", description: "Technical guides on hazardous-area classifications, protection concepts, equipment selection and compliance." },
];

const escapedText: Record<string, string> = { "&amp;": "&", "&lt;": "<", "&gt;": ">" };

function plainText(value: string) {
  return sanitizeHtml(value.replace(/<\/(?:p|li|td|h[1-6])>|<br\s*\/?>/gi, " "), { allowedTags: [], allowedAttributes: {} })
    .replace(/&(?:amp|lt|gt);/g, (entity) => escapedText[entity])
    .replace(/!?\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/\s+/g, " ")
    .trim();
}

export async function getWebsiteSearchDocuments() {
  const [products, categories, posts] = await Promise.all([
    getPublishedCatalogProducts(),
    getPublishedCatalogCategories(),
    getPublishedBlogPosts(),
  ]);

  const documents: SearchDocument[] = [
    ...pages,
    ...products.map((product): SearchDocument => ({
      href: `/catalog/${product.slug}`,
      title: product.name,
      type: "Product",
      description: product.description,
      identifiers: [product.flpType, ...product.variants.flatMap((variant) => [variant.typeNumber, variant.sku])]
        .filter((code): code is string => Boolean(code?.trim())),
      sections: [
        product.cat, product.longDescription, product.protection, product.certificationMarking,
        product.gasGroup, product.material, product.finish, product.hardware, product.hsnCode,
        product.zones.join(" "),
        ...product.variants.map((variant) => [
          variant.variant, variant.typeNumber, variant.sku,
          ...variant.specs.map(([name, value]) => `${name} ${value}`),
        ].filter(Boolean).join(" · ")),
      ].filter((section): section is string => Boolean(section)),
    })),
    ...categories.map((category): SearchDocument => ({
      href: `/catalog/category/${category.slug}`,
      title: category.name,
      type: "Category",
      description: `Browse ${category.name} in the ExEC product catalog.`,
    })),
    ...categoryLandings.map((category): SearchDocument => ({
      href: `/catalog/category/${category.slug}`,
      title: category.name,
      type: "Category",
      description: category.description,
      sections: [...category.paragraphs, ...category.checklist, ...category.faq.map(({ question, answer }) => `${question} ${answer}`)],
    })),
    ...knowledgeArticles.map((article): SearchDocument => ({
      href: `/knowledge-hub/${article.slug}`,
      title: article.title,
      type: "Guide",
      description: article.description,
      sections: [
        article.category, article.answer, ...article.takeaways,
        ...article.sections.map((section) => [section.heading, ...section.paragraphs, ...(section.bullets ?? [])].join(" ")),
        ...article.faq.map(({ question, answer }) => `${question} ${answer}`),
      ],
    })),
    ...posts.map((post): SearchDocument => ({
      href: `/blog/${post.slug}`,
      title: post.title,
      type: "Article",
      description: post.excerpt,
      sections: [post.cat, ...post.keywords, ...post.content.split(/\n\s*\n|(?<=<\/p>)/i)],
    })),
    ...industryPages.map((industry): SearchDocument => ({
      href: `/industries/${industry.slug}`,
      title: industry.title,
      type: "Industry",
      description: industry.description,
      sections: [...industry.paragraphs, ...industry.checklist],
    })),
  ];

  return [...new Map(documents.map((document) => [document.href, document])).values()].map((document) => ({
    ...document,
    description: plainText(document.description),
    sections: document.sections?.map(plainText).filter(Boolean),
  }));
}

export function getSearchPassages(document: SearchDocument) {
  const header = `${document.title}\n${document.description}`;
  const passages = [];
  let body = "";

  for (const section of document.sections ?? []) {
    for (const part of section.match(/.{1,2400}(?:\s|$)|.{1,2400}/gu) ?? []) {
      if (body && body.length + part.length + 1 > 2400) {
        passages.push(`${header}\n${body}`);
        body = "";
      }
      body = body ? `${body}\n${part.trim()}` : part.trim();
    }
  }
  if (body || passages.length === 0) passages.push(body ? `${header}\n${body}` : header);

  return passages.map((text) => ({
    text,
    fingerprint: createHash("sha256").update(embeddingModel).update("\0").update(text).digest("hex"),
  }));
}
