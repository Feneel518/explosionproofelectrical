"use client";

import { useRef } from "react";
import { motion, useInView, useReducedMotion } from "motion/react";
import { catalogDiagram, diagramPaths } from "@/lib/marketing/catalogPdfDiagrams";

const EASE = [0.65, 0, 0.35, 1] as const;

/** False for the few products, such as petcoke, that no drawing would describe. */
export const hasCatalogDiagram = (name: string) => catalogDiagram(name) !== null;

type CatalogDiagramProps = {
  /** Product name. The drawing is chosen from it by the same rules as the PDF catalog. */
  name: string;
  /** Force play state. When omitted the drawing plays once it scrolls into view. */
  play?: boolean;
  /** Multiplier for timings (lower is faster). */
  speed?: number;
  /** Thinner lines, for drawings shown much larger than a catalog card. */
  large?: boolean;
};

/**
 * The PDF catalog's line drawing of a product, drawing itself in. The website and the catalog
 * share one set of drawings and one set of rules, so a product always looks the same in both.
 */
export function CatalogDiagram({ name, play, speed = 1, large = false }: CatalogDiagramProps) {
  const ref = useRef<SVGSVGElement>(null);
  const inView = useInView(ref, { once: true, amount: 0.3 });
  const reduce = Boolean(useReducedMotion());
  const type = catalogDiagram(name);
  if (!type) return null;
  const shown = reduce || (play ?? inView);
  const [outline, detail] = diagramPaths(type);
  const stroke = (className: string, d: string, width: number, duration: number, delay: number) => <motion.path className={className} d={d} style={{ strokeWidth: width }}
    initial={reduce ? false : { pathLength: 0, opacity: 0 }}
    animate={shown ? { pathLength: 1, opacity: 1 } : { pathLength: 0, opacity: 0 }}
    transition={{ pathLength: { duration: duration * speed, delay: delay * speed, ease: EASE }, opacity: { duration: 0.2, delay: delay * speed } }} />;
  return <svg ref={ref} viewBox="0 0 120 120" className="exec-diagram" role="img" aria-label={`Line drawing: ${name}`} data-diagram={type}>
    {stroke("d-cad", outline, large ? 0.6 : 0.85, 1.6, 0)}
    {stroke("d-cad", detail, large ? 0.35 : 0.5, 1.4, 0.5)}
  </svg>;
}
