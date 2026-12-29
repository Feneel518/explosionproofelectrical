/**
 * Factual fallback copy for products with no written description. It only restates catalog
 * data; zones, gas groups and certificates are left to the verified specification fields.
 */
type DescribedProduct = {
  category: { name: string };
  variants: { rating?: string | null; size?: string | null; plateSize?: string | null }[];
};

/** "Well Glass Light Fitting" → "well glass light fitting", keeping LED, MCB, RTD and codes. */
function sentenceCase(name: string) {
  return name.split(" ").map((word) => /^\(?[A-Z][a-z]+(?:-[A-Z]?[a-z]+)*\)?$/.test(word) ? word.toLowerCase() : word).join(" ");
}

function options(product: DescribedProduct) {
  for (const [key, label] of [["rating", "ratings"], ["size", "sizes"], ["plateSize", "plate sizes"]] as const) {
    const values = [...new Set(product.variants.map((variant) => variant[key]?.trim().replace(/\s*,\s*/g, " ").replace(/(\d)v\b/g, "$1V")).filter((value): value is string => Boolean(value) && value!.length <= 24))];
    if (values.length > 1) return ` Available ${label} include ${values.slice(0, 4).join("; ")}.`;
  }
  return "";
}

export function productDescription(name: string, product: DescribedProduct, detailed = false) {
  const flameproof = /^FLP\s*\/\s*WP\s+/i.test(name);
  const subject = sentenceCase(name.replace(/^FLP\s*\/\s*WP\s+/i, ""));
  const lead = flameproof ? `Flameproof and weatherproof ${subject}` : subject.charAt(0).toUpperCase() + subject.slice(1);
  const category = product.category.name.replace(/^flameproof/i, "flameproof");
  const intro = `${lead} from the ExEC ${sentenceCase(category)} range, Vapi, India.`;
  return detailed ? `${intro}${options(product)} Share your application and specification with our team for a quotation.` : intro;
}
