import type { ProductCardProduct } from "@/components/marketing/ProductCard";
import { prisma } from "@/lib/prisma/db";
import { cache } from "react";
import { catalogProductName, catalogVariantName } from "@/lib/products/catalogNames";
import { gasGroupLabel, isNonHazardousProduct, publishedZones, safeTechnicalDescription, technicalDataIssues } from "@/lib/products/technical-data";
import { getCategoryLanding, matchesLanding } from "@/lib/seo/categories";
import { productDescription } from "./product-description";
import { rangeOptions } from "./category-range";

export type CatalogFilterOption = {
  label: string;
  value: string;
};

export type CatalogProductCard = ProductCardProduct & {
  filter: string;
  description: string;
  variantCount: number;
  searchText: string;
};

export type CatalogProductDetail = CatalogProductCard & {
  categoryId: string;
  categorySlug: string;
  description: string;
  longDescription?: string | null;
  flpType?: string | null;
  protection?: string | null;
  gasGroup?: string | null;
  certificationMarking?: string | null;
  material?: string | null;
  finish?: string | null;
  hardware?: string | null;
  hsnCode?: string | null;
  zones: string[];
  technicalNotes: string[];
  /** Photos shared by every variant. Filled in for the PDF catalog only. */
  photos: string[];
  /** The short description typed on the product, or empty. Unlike `description`, never automatic text. */
  writtenDescription: string;
  variants: CatalogVariant[];
};

export type CatalogVariant = {
  id: string;
  variant: string;
  typeNumber: string | null;
  sku: string | null;
  images: { url: string; title: string | null }[];
  drawings: { url: string; title: string | null }[];
  specs: [string, string][];
};

const variantFields = {
  rating: "Rating", terminals: "Terminals", gasket: "Gasket", mounting: "Mounting",
  cableEntry: "Cable entry", earthing: "Earthing", cutoutSize: "Cutout size",
  plateSize: "Plate size", size: "Size", glass: "Glass", wireGuard: "Wire guard",
  rpm: "RPM", kW: "kW", horsePower: "Horsepower",
} as const;

export type CatalogProductRow = {
  name: string;
  displayName?: string | null;
  slug: string;
  flpType: string | null;
  protection: string | null;
  gasGroup: string | null;
  certificationMarking?: string | null;
  certificationReference?: string | null;
  certificationVerifiedAt?: Date | null;
  material?: string | null;
  finish?: string | null;
  hardware?: string | null;
  hsnCode?: string | null;
  zones?: string[];
  shortDesc?: string | null;
  longDesc?: string | null;
  sharedPhotos?: string[];
  categoryId: string;
  category: {
    id: string;
    name: string;
    slug: string;
  };
  variants: (Omit<CatalogVariant, "specs"> & { displayName?: string | null } & Partial<Record<keyof typeof variantFields, string | null>>)[];
};

export function getPublishedCatalogCategories() {
  return prisma.category.findMany({
    where: { status: "ACTIVE", deletedAt: null },
    orderBy: { name: "asc" },
    select: { name: true, slug: true },
  });
}

export const getCatalogData = cache(async () => {
  const [categories, products] = await Promise.all([
    getPublishedCatalogCategories(),
    prisma.product.findMany({
      where: activeCatalogProductWhere(),
      orderBy: {
        createdAt: "asc",
      },
      select: catalogProductSelect(),
    }),
  ]);

  return {
    filters: [
      { label: "All", value: "all" },
      ...categories.map((category) => ({
        label: category.name,
        value: category.slug,
      })),
    ],
    products: products.map(toCatalogProductCard),
  };
});

export const getCatalogProductDetail = cache(async (slug: string) => {
  const product = await prisma.product.findFirst({
    where: {
      ...activeCatalogProductWhere(),
      slug,
    },
    select: catalogProductSelect(),
  });

  if (!product) return null;

  const related = await prisma.product.findMany({
    where: {
      ...activeCatalogProductWhere(),
      categoryId: product.categoryId,
      slug: {
        not: product.slug,
      },
    },
    orderBy: {
      createdAt: "asc",
    },
    take: 3,
    select: catalogProductSelect(),
  });

  return {
    product: toCatalogProductDetail(product),
    related: related.map(toCatalogProductCard),
  };
});

export const getCatalogCategory = cache(async (slug: string) => {
  const landing = getCategoryLanding(slug);
  if (landing) {
    const { products } = await getCatalogData();
    return { category: { name: landing.name, slug: landing.slug }, products: products.filter(product => matchesLanding(product, landing)) };
  }
  const category = await prisma.category.findFirst({
    where: { slug, status: "ACTIVE", deletedAt: null },
    select: { name: true, slug: true },
  });
  if (!category) return null;
  const products = await prisma.product.findMany({
    where: { ...activeCatalogProductWhere(), category: { slug, status: "ACTIVE", deletedAt: null } },
    orderBy: { createdAt: "asc" },
    select: catalogProductSelect(),
  });
  return { category, products: products.map(toCatalogProductCard) };
});

/** One row per product for a category page's comparison table. */
export const getCategoryRange = cache(async (slug: string) => {
  const landing = getCategoryLanding(slug);
  if (!landing) return [];
  const products = await getPublishedCatalogProducts();
  return products.filter((product) => matchesLanding(product, landing)).map((product) => ({
    slug: product.slug,
    name: product.name,
    options: rangeOptions(product.variants.map((variant) => variant.variant)),
    ip: product.ip,
    hsnCode: product.hsnCode?.trim() || "",
  })).sort((a, b) => a.name.localeCompare(b.name, "en", { numeric: true }));
});

export const getCatalogIndexEntries = cache(async () => {
  const [categories, products] = await Promise.all([
    prisma.category.findMany({ where: { status: "ACTIVE", deletedAt: null }, select: { slug: true, updatedAt: true } }),
    prisma.product.findMany({ where: activeCatalogProductWhere(), select: { slug: true, updatedAt: true } }),
  ]);
  return { categories, products };
});

/** The PDF uses exactly the same publication rules and fields as the website. */
export async function getCatalogPdfProducts(): Promise<CatalogProductDetail[]> {
  if (process.env.CATALOG_PDF_TRANSPORT === "neon-http") {
    const { readCatalogOverNeonHttp } = await import("./catalogNeonHttp");
    return readCatalogOverNeonHttp();
  }
  const [products, shared] = await Promise.all([getPublishedCatalogProducts(), getSharedPhotos()]);
  return products.map((product) => ({
    ...product,
    photos: shared.filter((photo) => photo.slug === product.slug).map((photo) => photo.url),
  }));
}

/** Photos saved on a product itself rather than on one of its variants. */
function getSharedPhotos() {
  // to_jsonb keeps this valid on databases where the shared-photo column is not migrated yet.
  return prisma.$queryRaw<{ slug: string; url: string }[]>`
    SELECT p.slug, m.url FROM "ProductMedia" m JOIN "Product" p ON p.id = to_jsonb(m)->>'imageProductId'
    ORDER BY m."sortOrder", m."createdAt"`;
}

/** Which published products still need a photo for the PDF catalog. */
export async function getCatalogPhotoStatus() {
  const [products, shared] = await Promise.all([
    prisma.product.findMany({
      where: activeCatalogProductWhere(),
      orderBy: [{ category: { name: "asc" } }, { createdAt: "asc" }],
      select: {
        id: true, slug: true, name: true, displayName: true,
        category: { select: { name: true } },
        variants: {
          where: { status: "ACTIVE" }, orderBy: { createdAt: "asc" },
          select: { images: { orderBy: { sortOrder: "asc" }, select: { url: true } } },
        },
      },
    }),
    getSharedPhotos(),
  ]);
  return products.map((product) => ({
    id: product.id,
    name: catalogProductName(product),
    category: product.category.name,
    photo: [...shared.filter((photo) => photo.slug === product.slug), ...product.variants.flatMap((variant) => variant.images)]
      .find((photo) => photo.url.trim())?.url ?? null,
  }));
}

export async function getPublishedCatalogProducts(): Promise<CatalogProductDetail[]> {
  const products = await prisma.product.findMany({
    where: activeCatalogProductWhere(),
    orderBy: [{ category: { name: "asc" } }, { createdAt: "asc" }],
    select: catalogProductSelect(),
  });
  return products.map(toCatalogProductDetail);
}

function activeCatalogProductWhere() {
  return {
    status: "ACTIVE" as const,
    deletedAt: null,
    category: {
      status: "ACTIVE" as const,
      deletedAt: null,
    },
  };
}

function catalogProductSelect() {
  return {
    name: true,
    displayName: true,
    slug: true,
    flpType: true,
    protection: true,
    gasGroup: true,
    certificationMarking: true,
    certificationReference: true,
    certificationVerifiedAt: true,
    material: true,
    finish: true,
    hardware: true,
    hsnCode: true,
    zones: true,
    shortDesc: true,
    longDesc: true,
    categoryId: true,
    category: {
      select: {
        id: true,
        name: true,
        slug: true,
      },
    },
    variants: {
      where: {
        status: "ACTIVE" as const,
      },
      orderBy: {
        createdAt: "asc" as const,
      },
      select: {
        id: true, variant: true, displayName: true, sku: true,
        rating: true, terminals: true, gasket: true, mounting: true,
        cableEntry: true, earthing: true, cutoutSize: true, plateSize: true,
        size: true, glass: true, wireGuard: true, rpm: true, kW: true, horsePower: true,
        drawings: { orderBy: { sortOrder: "asc" as const }, select: { url: true, title: true } },
        typeNumber: true,
        images: {
          orderBy: {
            sortOrder: "asc" as const,
          },
          select: {
            url: true,
            title: true,
          },
        },
      },
    },
  } as const;
}

function toCatalogProductCard(
  product: CatalogProductRow,
): CatalogProductCard {
  const variant = product.variants[0];
  const image = product.variants.flatMap((item) => item.images).find((item) => item.url.trim())?.url || "";

  return {
    slug: product.slug,
    name: catalogProductName(product),
    cat: product.category.name,
    image,
    ip: formatProtectionLabel(product.protection) || "",
    group: product.certificationVerifiedAt && product.certificationReference ? product.certificationMarking || "" : "",
    type: variant?.typeNumber?.trim() || product.flpType?.trim() || "EXEC",
    filter: product.category.slug,
    description: safeTechnicalDescription(product.shortDesc, product) || productDescription(catalogProductName(product), product),
    variantCount: product.variants.length,
    searchText: product.variants.map((item) => [item.variant, catalogVariantName(item), item.typeNumber, item.sku, item.rating].filter(Boolean).join(" ")).join(" "),
  };
}

export function toCatalogProductDetail(
  product: CatalogProductRow,
): CatalogProductDetail {
  return {
    ...toCatalogProductCard(product),
    categoryId: product.categoryId,
    categorySlug: product.category.slug,
    description:
      safeTechnicalDescription(product.shortDesc, product) ||
      productDescription(catalogProductName(product), product, true),
    writtenDescription: safeTechnicalDescription(product.shortDesc, product) || "",
    longDescription: safeTechnicalDescription(product.longDesc, product),
    flpType: product.flpType,
    protection: formatProtectionLabel(product.protection),
    gasGroup: product.certificationVerifiedAt && product.certificationReference && !isNonHazardousProduct(product) ? gasGroupLabel(product.gasGroup) || null : null,
    certificationMarking: product.certificationVerifiedAt && product.certificationReference ? product.certificationMarking : null,
    material: product.material,
    finish: product.finish,
    hardware: product.hardware,
    hsnCode: product.hsnCode,
    zones: product.certificationVerifiedAt && product.certificationReference && product.certificationMarking ? publishedZones(product) : [],
    technicalNotes: !isNonHazardousProduct(product) && technicalDataIssues(product).length ? ["Confirm the complete Ex marking, permitted zone / EPL, temperature class and certificate conditions with our engineering team before selection."] : [],
    photos: product.sharedPhotos ?? [],
    variants: product.variants.map((variant) => ({
      id: variant.id, variant: catalogVariantName(variant), typeNumber: variant.typeNumber,
      sku: variant.sku, images: variant.images, drawings: variant.drawings,
      specs: Object.entries(variantFields).flatMap(([key, label]): [string, string][] => {
        const value = variant[key as keyof typeof variantFields]?.trim();
        return value ? [[label, value]] : [];
      }),
    })),
  };
}

export function formatProtectionLabel(protection?: string | null) {
  return protection?.match(/IP[-\s]?\d+/i)?.[0]?.replace(/\s+/, "-").toUpperCase();
}

export function formatGasGroupLabel(gasGroup?: string | null) {
  return gasGroupLabel(gasGroup) || undefined;
}
