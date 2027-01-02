import type { RejectReason, Section } from "@/lib/shopfloor/rules";

/** [Hindi, English] */
export type Words = [string, string];
export const SECTION_WORDS: Record<Section, Words> = {
  MACHINING: ["मशीनिंग", "Machining"], DRILLING: ["ड्रिलिंग", "Drilling"], PAINTING: ["पेंटिंग", "Painting"], ASSEMBLY: ["असेंबली", "Assembly"],
};
export const SECTIONS = Object.keys(SECTION_WORDS) as Section[];

export const REASON_WORDS: Record<RejectReason, Words> = {
  "Blow hole": ["ब्लो होल", "Blow hole"], Crack: ["दरार", "Crack"], "Wrong size": ["साइज़ गलत", "Wrong size"], "Broken in work": ["काम में टूटा", "Broken in work"], "Something else": ["कुछ और", "Something else"],
};
export const reasonWords = (reason: string): Words => (Object.hasOwn(REASON_WORDS, reason) ? REASON_WORDS[reason as RejectReason] : [reason, reason]);
