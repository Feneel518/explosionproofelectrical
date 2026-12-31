import CatalogPdfButton from "@/components/dashboard/product/CatalogPdfButton";
import { Button } from "@/components/ui/button";
import { requirePagePermission as requirePermission } from "@/lib/check/permissions";
import { getCatalogPhotoStatus } from "@/lib/marketing/catalog";
import { ImageOff } from "lucide-react";
import Link from "next/link";

export default async function CatalogPage() {
  await requirePermission("master.read");
  const products = await getCatalogPhotoStatus();
  const missing = products.filter((product) => !product.photo);
  const groups = [...new Set(products.map((product) => product.category))].map((name) => {
    const items = products.filter((product) => product.category === name);
    return { name, items: [...items].sort((a, b) => Number(!!a.photo) - Number(!!b.photo)), missing: items.filter((item) => !item.photo).length };
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold tracking-tight">Product catalog</h1>
          <p className="max-w-2xl text-sm text-muted-foreground">
            The PDF always matches your active products and is ready to print. Open a product and add
            photos to a variant. Once the change is approved, the catalog updates by itself within about 10 minutes.
            Until then, the product is shown with a line diagram.
          </p>
        </div>
        <CatalogPdfButton />
      </div>

      <p className="text-sm">
        <span className="font-semibold">{products.length - missing.length} of {products.length}</span> products have a photo.
        {missing.length ? ` ${missing.length} still need one.` : ""}
      </p>

      {groups.map((group) => (
        <section key={group.name} className="rounded-xl border">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-3">
            <h2 className="font-medium">{group.name}</h2>
            <span className="text-sm text-muted-foreground">
              {group.missing ? `${group.missing} of ${group.items.length} without a photo` : "All have photos"}
            </span>
          </div>
          <ul className="divide-y">
            {group.items.map((product) => (
              <li key={product.id} className="flex items-center gap-3 px-4 py-2">
                {product.photo ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={product.photo} alt="" loading="lazy" className="size-12 shrink-0 rounded-md bg-muted object-contain" />
                ) : (
                  <span className="grid size-12 shrink-0 place-items-center rounded-md border border-dashed text-muted-foreground">
                    <ImageOff className="size-4" aria-hidden="true" />
                  </span>
                )}
                <span className="min-w-0 flex-1 text-sm">{product.name}</span>
                <Button asChild size="sm" variant={product.photo ? "ghost" : "outline"}>
                  <Link href={`/dashboard/products/${product.id}`} aria-label={`${product.photo ? "View" : "Add photo to"} ${product.name}`}>
                    {product.photo ? "View" : "Add photo"}
                  </Link>
                </Button>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
