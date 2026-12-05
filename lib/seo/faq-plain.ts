import type { LinkedLine } from "@/lib/landing-content/types";

/** Plain text for FAQ JSON-LD from landing linked-line copy. */
export function linkedLineToPlain(line: LinkedLine): string {
  if (line.plain?.trim()) {
    return line.plain.trim();
  }

  return [line.before, line.link?.label, line.mid, line.link2?.label, line.after]
    .filter((part): part is string => Boolean(part))
    .join("");
}