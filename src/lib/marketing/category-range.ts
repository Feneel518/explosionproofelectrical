/**
 * Short, readable option list for one product's range row: wattages first in order,
 * then any other configuration. "45 W / Multi LED 5050" and "45 W / Dimmer Type" both read "45 W".
 */
export function rangeOptions(names: string[]) {
  const labels = names.map((name) => {
    const text = name.trim();
    const watts = text.match(/^(\d+(?:\s*×\s*\d+)?)\s*W\b/i)?.[1];
    if (watts) return `${watts} W`;
    const depth = text.match(/^x\s*(\d+)$/i)?.[1];
    return depth ? `× ${depth} mm` : text.replace(/(\d)\s*x\s*(?=\d)/gi, "$1 × ");
  });
  const total = (label: string) => /^[\d× ]+ W$/.test(label)
    ? label.replace(" W", "").split("×").reduce((product, part) => product * Number(part), 1)
    : Infinity;
  return [...new Set(labels.filter(Boolean))].sort((a, b) => {
    const [first, second] = [total(a), total(b)];
    return first === second ? a.localeCompare(b, "en", { numeric: true }) : first - second;
  });
}
