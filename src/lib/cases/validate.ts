import type { Case, DroppedCase, Layout } from "../types";
import { sliceField } from "../layout/record";

/** Why a record is invalid for this layout, or null if valid. Code, not AI. */
export function recordProblem(record: unknown, layout: Layout): string | null {
  if (typeof record !== "string") return "record is not a string";
  if (record.length !== layout.recordLength)
    return `length ${record.length}, expected ${layout.recordLength}`;
  if (/[\r\n\t]/.test(record)) return "contains control characters";
  for (const f of layout.fields) {
    const raw = sliceField(record, f);
    if (f.kind === "numeric" && !/^\d+$/.test(raw)) return `${f.name} must be ${f.length} digits, got "${raw}"`;
  }
  return null;
}

/** Split candidate cases into valid (renumbered, deduplicated) and dropped-with-reason. */
export function validateCases(
  candidates: Omit<Case, "id">[],
  layout: Layout,
): { cases: Case[]; dropped: DroppedCase[] } {
  const cases: Case[] = [];
  const dropped: DroppedCase[] = [];
  const seen = new Set<string>();
  for (const c of candidates) {
    const why = recordProblem(c.record, layout);
    if (why) { dropped.push({ record: String(c.record), source: c.source, why }); continue; }
    if (seen.has(c.record)) continue;
    seen.add(c.record);
    cases.push({ ...c, id: cases.length + 1 });
  }
  return { cases, dropped };
}

/** Parse a newline-separated sample file into candidate cases. */
export function sampleCases(text: string): Omit<Case, "id">[] {
  return text
    .replace(/\r/g, "")
    .split("\n")
    .filter((l) => l.length > 0)
    .map((record, i) => ({ record, source: "sample" as const, reason: `sample line ${i + 1}` }));
}
