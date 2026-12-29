/**
 * Finds the catalogue product behind a customer's own wording. Runs on our server only.
 * A product is chosen automatically only when it is clearly ahead; otherwise the row keeps
 * the customer's words and the closest products are offered instead.
 */
export type MatchProduct = {
  variantId: string; productId: string; productName: string; productAliases?: string[];
  variantName: string | null; variantAliases?: string[];
  sku: string | null; typeNumber: string | null; rating: string | null; size?: string | null;
  horsePower?: string | null; cableEntry?: string | null;
  /** How often it was sold, whether this customer bought it, and the prices charged. */
  sold?: number; soldToCustomer?: number; prices?: number[]; customerPrices?: number[];
};
export type MatchRequest = { title: string; description?: string | null; sku?: string | null; typeNumber?: string | null; unitPrice?: number | null };
export type ProductMatch = { product: MatchProduct; score: number;
  /** Differs from the request in a way only the customer or you can decide, such as material or Ex protection. */
  unasked: boolean };

const phrases: [RegExp, string][] = [
  [/\bnon[- ]?flp\b|\bnon[- ]?flame ?proof\b/g, " nonflp "],
  [/\bj\.?b\.?s?\b|\bjunction ?box(?:es)?\b/g, " junctionbox "],
  [/\bpush ?but+(?:on|tion)s?\b|\bp\.?b\.? station\b/g, " pushbutton "],
  [/\b(?:start ?[/&-]? ?stop|on ?[/&-]? ?off) (?=pushbutton)/g, " start stop "],
  [/\bwell ?glass\b/g, " wellglass "],
  [/\bbulk ?head\b/g, " bulkhead "],
  [/\b(?:vessel|reactor) (?:vessel )?(?:lamp|light)s?\b/g, " reactor vessel lamp "],
  [/\bspare cover\b[^;\n]*\bsocket\b/g, " spare cap socket "], [/\b(?:spare )?(?:flange|brass part) (?:for )?switch ?socket\b/g, " spare brass part socket "],
  [/\b(?:power ?point|plug ?(?:&|and|with)? ?socket|socket ?(?:&|and|with)? ?plug|switch(?:ed)? socket|(?:industrial )?socket outlet|combined with plug top)\b/g, " switchsocket "],
  [/\bplug ?tops?\b|\bpin ?tops?\b/g, " plugtop "],
  [/\bsounders?\b|\bsirens?\b|\bhooters?\b|\bbuzzers?\b/g, " hooter "],
  [/\bmanual call points?\b|\bmcp\b|\bfire call points?\b/g, " manualcallpoint "],
  [/\b(?:stop+(?:ing|er)|blind(?:ing)?|blank(?:ing)?|dummy) ?plugs?\b/g, " stoppingplug "],
  [/\bm ?(\d{2})(?: ?x ?[\d.]+ ?p?)?\b/g, " metric $1mm "], [/\bmetrics\b/g, " metric "],
  [/\b(?:3|three)[- ]?(?:ph(?:a|ase)?)\b/g, " 415v "], [/\b(?:1|single)[- ]?ph(?:ase)?\b/g, " 230v "],
  [/\bstat+[ea]?rs?\b/g, " starter "],
  [/\b(?:reducer|reducing|adapt[eo]r)\b/g, " reducer "],
  [/\bstreet ?lights?\b|\bhigh ?way lights?\b/g, " streetlight "],
  [/\bflood ?lights?\b/g, " floodlight "],
  [/\btube ?lights?\b|\btubelight\b/g, " tubelight "],
  [/\bclean ?room\b/g, " cleanroom "],
  [/\brot[ao]ry\b/g, " rotary "], [/\bselector\b/g, " rotary "], [/\bswitch(?:es)?\b(?=[^;\n]{0,40}\brotary\b)/g, " rotary switch "], [/\brotary(?: switch)?(?:es)?\b/g, " rotaryswitch "],
  [/\bcanop(?:y|ies)\b/g, " canopy "],
  [/\bexhaust\b|\baxial flow\b/g, " exhaust "],
  [/\binsect (?:catcher|killer|trap)s?\b/g, " insectkiller "],
  [/\b(?:spare|replacement)s?\b/g, " spare "],
  [/\bdrivers?\b/g, " driver "], [/\bfans?\b|\bblowers?\b/g, " fan "], [/\bglands?\b/g, " gland "],
  [/\bbattery(?: pack)?\b|\bbatteries\b/g, " battery "], [/\bled (?:pcb|module|plate|chip)s?\b|\bpcb\b/g, " ledmodule "],
  [/\bspare led\b/g, " spare ledmodule "], [/\bcaps?\b/g, " cap "],
  [/\blights?\b|\blamps?\b|\bfittings?\b|\bfixtures?\b|\bluminaires?\b/g, " light "],
];
const ignored = new Set("the and for with from make type size rating flp wp ex exd flame proof flameproof explosion weatherproof weather proof electrical electric nos no nr ea qty pcs led multi approved peso atex certified as per is iec ip make bracoo unit item material required suitable of in to on x etc body supply".split(" "));

export function matchText(value: string) {
  let text = ` ${value.normalize("NFKC").toLowerCase()} `.replace(/[“”″]/g, '"').replace(/''/g, '"').replace(/\s+/g, " ");
  for (const [pattern, replacement] of phrases) text = text.replace(pattern, replacement);
  return text;
}
const words = (value: string) => new Set(matchText(value).replace(/[^a-z0-9]+/g, " ").split(" ").filter(word => word.length > 1 && !/^\d/.test(word) && !ignored.has(word)));

type Specs = { watt: number[]; amp: number[]; volt: number[]; hp: number[]; pin: number[]; entry: number[]; mm: number[]; box: string[] };
const inchMm = (inch: number) => inch === 0.5 ? 12 : inch === 0.75 ? 19 : inch === 1 ? 25 : inch === 1.25 ? 32 : inch === 1.5 ? 38 : inch === 2 ? 50 : Math.round(inch * 25.4);
export function specsOf(value: string): Specs {
  const text = matchText(value);
  const all = (pattern: RegExp, read: (match: RegExpMatchArray) => number) => [...new Set([...text.matchAll(pattern)].map(read).filter(number => Number.isFinite(number) && number > 0))];
  const inches = [...text.matchAll(/(?:(\d+)\s*[-. ]\s*)?(\d+)\s*\/\s*(\d+)\s*(?:"|inch|in\b|npt|et\b)/g)].map(match => (Number(match[1]) || 0) + Number(match[2]) / Number(match[3])).filter(size => size < 5);
  const wholeInches = [...text.matchAll(/(?<![\d/.])(\d+(?:\.\d+)?)\s*(?:"|inch(?:es)?\b|in\b)/g)].map(match => Number(match[1])).filter(size => size <= 60);
  return {
    watt: all(/(?:(\d)\s*[x×]\s*)?(\d+(?:\.\d+)?)\s*(?:w|watts?)\b/g, match => (Number(match[1]) || 1) * Number(match[2])),
    amp: all(/(\d+)\s*(?:a|amps?|ampere)\b/g, match => Number(match[1])),
    volt: all(/(\d{2,3})\s*(?:v|volts?|vac|vdc)\b/g, match => { const v = Number(match[1]); return v >= 380 ? 415 : v >= 200 ? 230 : v; }),
    hp: all(/(\d+(?:\.\d+)?)\s*h\.?p\b/g, match => Number(match[1])),
    pin: all(/(\d)\s*-?\s*pins?\b/g, match => Number(match[1])),
    entry: all(/(\d)\s*-?\s*(?:way\b|(?:cable |cab\.? ?)?entr(?:y|ies))/g, match => Number(match[1])),
    box: [...new Set([...text.matchAll(/(\d{3})\s*(?:mm)?\s*[x×]\s*(\d{3})(?!\d)/g)].map(match => [match[1], match[2]].sort().join("x")))],
    mm: [...new Set([...all(/(\d+(?:\.\d+)?)\s*(?:mm|dia)\b/g, match => Number(match[1])), ...[...inches, ...wholeInches].map(inchMm)])],
  };
}
const near = (a: number, b: number, share: number) => Math.abs(a - b) <= Math.max(a, b) * share;
type Measure = Exclude<keyof Specs, "box">;
const agreement: Record<Measure, { same: number; differs: number; close?: number }> = {
  watt: { same: 16, differs: -16, close: 0.12 }, amp: { same: 12, differs: -14 }, volt: { same: 5, differs: -8 }, hp: { same: 25, differs: -30 },
  pin: { same: 10, differs: -14 }, entry: { same: 5, differs: -4 }, mm: { same: 12, differs: -9, close: 0.06 },
};

export type ProductIndex = { products: MatchProduct[]; weights: Map<string, number>; prepared: { names: Set<string>[]; variant: Set<string>; specs: Specs }[] };
export function buildProductIndex(products: MatchProduct[]): ProductIndex {
  const prepared = products.map(product => ({
    names: [product.productName, ...(product.productAliases || [])].map(words),
    variant: words([product.variantName, ...(product.variantAliases || [])].filter(Boolean).join(" ")),
    specs: specsOf([product.productName, product.variantName, product.rating, product.size, product.horsePower && `${product.horsePower} hp`].filter(Boolean).join(" ")),
  }));
  // Words shared by many products ("light") say less than words that name one family ("hooter").
  const families = new Map<string, Set<string>>();
  products.forEach((product, index) => prepared[index].names.forEach(name => name.forEach(word => families.set(word, (families.get(word) || new Set()).add(product.productId)))));
  const total = new Set(products.map(product => product.productId)).size || 1;
  return { products, prepared, weights: new Map([...families].map(([word, ids]) => [word, Math.log(1 + total / ids.size)])) };
}

const special = ["only", "copy", "canopy", "timer", "dimmer", "stainless", "nickel", "camera", "monochromatic", "uv", "dual", "rcbo", "aviation", "indicator"];
const nonFlameproof = /\bnon[- ]?(?:flp|flame\s?proof|ex)\b/i;
/** Names a material the customer did not mention, or an ordinary version of a product for hazardous areas. */
function isUnasked(product: MatchProduct, request: MatchRequest) {
  const offered = `${product.productName} ${product.variantName || ""}`, asked = `${request.title} ${request.description || ""}`;
  if (nonFlameproof.test(offered) !== nonFlameproof.test(asked)) return true;
  return /\bstainless\b|\bss[- ]?(?:304|316)\b/i.test(offered) && !/\bstainless\b|\bs\.?s\b\.?|\bss[- ]?\d{3}/i.test(asked);
}
const codeOf = (value?: string | null) => value?.trim().toLowerCase().replace(/[^a-z0-9]/g, "") || "";
/** Type numbers are often printed inside the description ("Type-EP-63102"). */
const codesIn = (value: string) => new Set([...value.toLowerCase().matchAll(/\b([a-z]{2,5})[- ]?(\d{3,6})\b/g)].map(match => `${match[1]}${match[2]}`));

export function matchProducts(request: MatchRequest, index: ProductIndex, limit = 4): ProductMatch[] {
  const title = words(request.title), detail = words(request.description || "");
  const titleSpecs = specsOf(request.title), detailSpecs = specsOf(request.description || "");
  const codes = codesIn(`${request.title} ${request.description || ""} ${request.typeNumber || ""}`);
  const known = [...title].filter(word => index.weights.has(word));
  const usefulTitle = known.length ? known : [...detail].filter(word => index.weights.has(word)).slice(0, 6);
  const weightOf = (word: string) => index.weights.get(word) || 0;
  const titleWeight = usefulTitle.reduce((sum, word) => sum + weightOf(word), 0) || 1;
  const sku = codeOf(request.sku);
  const matches: ProductMatch[] = [];
  index.products.forEach((product, position) => {
    const { names, variant, specs } = index.prepared[position];
    let family = 0;
    for (const name of names) {
      const nameWeight = [...name].reduce((sum, word) => sum + weightOf(word), 0) || 1;
      const covered = [...name].reduce((sum, word) => sum + (title.has(word) ? 1 : detail.has(word) ? (known.length ? 0.5 : 0.9) : 0) * weightOf(word), 0) / nameWeight;
      const explained = usefulTitle.reduce((sum, word) => sum + (name.has(word) || variant.has(word) ? weightOf(word) : 0), 0) / titleWeight;
      family = Math.max(family, covered * 0.5 + explained * 0.5);
    }
    let score = family * 70;
    const exactSku = !!sku && sku === codeOf(product.sku);
    if (exactSku) score += 100;
    else if (score < 24) return;
    const type = codeOf(product.typeNumber);
    if (type && codes.has(type)) score += 10;
    for (const word of variant) if (title.has(word) || detail.has(word)) score += 4;
    // An unusual version is offered, never assumed, unless the customer mentions it.
    if (special.some(word => variant.has(word) && !title.has(word) && !detail.has(word))) score -= 9;
    // Metric and ET (BS conduit) threads share sizes but do not fit each other.
    if ((title.has("metric") || detail.has("metric")) && !names.some(name => name.has("metric")) && names.some(name => name.has("gland"))) score -= 8;
    const boxes = titleSpecs.box.length ? titleSpecs.box : detailSpecs.box;
    if (boxes.length && specs.box.length) score += boxes.some(box => specs.box.includes(box)) ? 22 : -14;
    for (const key of Object.keys(agreement) as Measure[]) {
      const wanted = titleSpecs[key].length ? titleSpecs[key] : detailSpecs[key], offered = specs[key];
      if (!wanted.length || !offered.length) continue;
      const share = titleSpecs[key].length ? 1 : 0.6;
      const rule = agreement[key];
      if (wanted.some(value => offered.includes(value))) score += rule.same * share;
      else if (rule.close && wanted.some(value => offered.some(other => near(value, other, rule.close!)))) score += rule.same * share * 0.4;
      else score += rule.differs * share;
    }
    if (request.unitPrice) {
      const price = request.unitPrice;
      if (product.customerPrices?.some(value => near(value, price, 0.055))) score += 14;
      else if (product.prices?.length) score += product.prices.some(value => near(value, price, 0.055)) ? 9 : product.prices.some(value => near(value, price, 0.3)) ? 2 : -12;
    }
    score += Math.min(7, Math.log2(1 + (product.sold || 0))) + (product.soldToCustomer ? Math.min(9, 5 + product.soldToCustomer) : 0);
    matches.push({ product, score, unasked: !exactSku && isUnasked(product, request) });
  });
  return matches.sort((a, b) => b.score - a.score || a.product.productName.localeCompare(b.product.productName)).slice(0, limit);
}

/** A match good enough to fill in. Everything filled in is still shown for checking. */
export function chosenMatch(matches: ProductMatch[]): ProductMatch | null {
  const [first, second] = matches;
  if (!first || first.score < 58 || first.unasked) return null;
  return !second || first.score - second.score >= 5 ? first : null;
}
