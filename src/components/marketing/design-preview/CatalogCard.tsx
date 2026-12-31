"use client";

import { useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import type { CatalogProductCard } from "@/lib/marketing/catalog";
import { studioImageUrl } from "@/lib/marketing/productImage";
import { ProductDiagram, diagramFor, hasDiagram } from "@/components/site/ProductDiagram";
import styles from "./catalog.module.css";

/** Product photo in the shared catalog look, resized and served as AVIF/WebP by the image optimiser. Falls back to the plain upload, then to the drawing. */
export function ProductImage({ src, name, priority = false, productName = name, sizes = "(max-width: 700px) 92vw, (max-width: 1100px) 46vw, 30vw" }: { src: string; name: string; priority?: boolean; /** Chooses the drawing shown when the photo is missing. Photo titles are often just file names. */ productName?: string; sizes?: string }) {
  const [failed, setFailed] = useState<string[]>([]);
  const photo = [studioImageUrl(src), src].find((url) => url && !failed.includes(url));
  if (photo) return <Image key={photo} src={photo} alt={name} width={800} height={600} priority={priority} sizes={sizes} onError={() => setFailed((urls) => [...urls, photo])} />;
  return <div className={styles.imagePlaceholder}><ProductDiagram kind={diagramFor(productName)} labels={false} title={productName} /></div>;
}

export function CatalogCard({ product, index = 0 }: { product: CatalogProductCard; index?: number }) {
  const [hovered, setHovered] = useState(false);
  const hasImage = Boolean(product.image);
  const hasDrawing = hasDiagram(product.name);
  return <article className={styles.card} onMouseEnter={() => setHovered(true)} onMouseLeave={() => setHovered(false)}>
    <Link href={`/catalog/${product.slug}`} className={styles.cardImage} aria-label={`View ${product.name}`} data-has-image={hasImage && hasDrawing}>
      <span className={styles.figure}><span>FIG. {String(index + 1).padStart(2, "0")}</span><span>{product.type}</span></span>
      {hasImage && <span className={styles.cardPhoto}><ProductImage src={product.image} name={product.name} /></span>}
      {hasDrawing && <span className={styles.cardDrawing} aria-hidden={hasImage}>
        <ProductDiagram kind={diagramFor(product.name, product.cat)} labels={false} play={hasImage ? hovered : undefined} speed={0.55} title={product.name} />
      </span>}
      {!hasImage && !hasDrawing && <span className={styles.noPicture}>Photo coming soon</span>}
      {hasImage && hasDrawing && <span className={styles.viewHint}>{hovered ? "Drawing" : "Photo"}</span>}
    </Link>
    <div className={styles.cardBody}>
      <span className={styles.eyebrow}>{product.cat}</span>
      <h3><Link href={`/catalog/${product.slug}`}>{product.name}</Link></h3>
      {product.description && <p>{product.description}</p>}
      <div className={styles.cardFoot}>
        <div className={styles.cardSpecs}>{product.ip && <span>{product.ip}</span>}{product.group && <span>{product.group}</span>}<span>{product.variantCount} {product.variantCount === 1 ? "variant" : "variants"}</span></div>
        <Link className={styles.cardLink} href={`/catalog/${product.slug}`} aria-label={`Explore ${product.name}`}><ArrowUpRight size={18} /></Link>
      </div>
    </div>
  </article>;
}
