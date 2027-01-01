import type { Section } from "@/lib/shopfloor/rules";

/** [Hindi, English] */
export type Words = [string, string];
export const SECTION_WORDS: Record<Section, Words> = {
  MACHINING: ["मशीनिंग", "Machining"], DRILLING: ["ड्रिलिंग", "Drilling"], PAINTING: ["पेंटिंग", "Painting"], ASSEMBLY: ["असेंबली", "Assembly"],
};
export const SECTIONS = Object.keys(SECTION_WORDS) as Section[];
