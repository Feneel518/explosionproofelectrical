/**
 * Most castings are machined first. Some are drilled and painted first and machined at the end. The office says which;
 * it is kept as its own line in the casting's description, like the Hindi name.
 */
const LINE = /^[ \t]*Work order:[ \t]*machining last[ \t]*$/i;
const lines = (description: string | null | undefined) => (description ?? "").split(/\r?\n/);

export const isMachiningLast = (description: string | null | undefined) => lines(description).some((line) => LINE.test(line));

/** The description with or without that line. */
export function withMachiningLast(description: string | null | undefined, last: boolean): string | null {
  const rest = lines(description).filter((line) => !LINE.test(line)).join("\n").trim();
  return [rest, last && "Work order: machining last"].filter(Boolean).join("\n") || null;
}

/** A casting from the database, with its order of work where the rules look for it. */
export const withOrder = <T extends { description: string | null }>(casting: T) => ({ ...casting, machiningLast: isMachiningLast(casting.description) });
