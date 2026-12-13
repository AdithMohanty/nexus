import type { Case, Field, Layout } from "../types";
import { encodeAlnum, encodeNumeric } from "../layout/record";

/**
 * Deterministic boundary test generator. From each field's PICTURE it derives
 * value classes (zero, smallest non-zero, maximum, powers of ten and halves,
 * an irregular value) and combines numeric fields so that products/divisions
 * land on rounding boundaries. No model involved. See docs/SPEC.md §3 ③.
 */

type Candidate = { scaled: number; label: string };

const MAX_GRID = 150;

function fmt(scaled: number, f: Field): string {
  return (scaled / 10 ** f.scale).toFixed(f.scale);
}

export function numericCandidates(f: Field): Candidate[] {
  const max = 10 ** f.length - 1;
  const out: Candidate[] = [
    { scaled: 0, label: "zero" },
    { scaled: 1, label: "smallest non-zero" },
    { scaled: max, label: "maximum" },
  ];
  // powers of ten and half-steps (1, 5, 10, 50, ...) spread across the magnitude range
  const ladder: number[] = [];
  for (let k = 0; k < f.length; k++) {
    ladder.push(10 ** k);
    if (5 * 10 ** k <= max) ladder.push(5 * 10 ** k);
  }
  const picks = 6;
  for (let i = 0; i < picks && ladder.length; i++) {
    const v = ladder[Math.round((i * (ladder.length - 1)) / (picks - 1))];
    out.push({ scaled: v, label: "round value" });
  }
  // an irregular value: 123456789... truncated to the field
  const irregular = Number("123456789123456789".slice(0, Math.min(f.length, 15)));
  out.push({ scaled: irregular % (max + 1), label: "irregular value" });
  const seen = new Set<number>();
  return out.filter((c) => (seen.has(c.scaled) ? false : (seen.add(c.scaled), true)));
}

function typical(cands: Candidate[]): Candidate {
  const round = cands.filter((c) => c.label === "round value");
  return round[Math.floor(round.length / 2)] ?? cands[0];
}

/** Extra values per input field derived from business rules, e.g. IF IN-DAYS > 30 → 29, 30, 31. */
export type RuleHints = Record<string, { value: number; why: string }[]>;

function withRuleHints(f: Field, base: Candidate[], hints: RuleHints | undefined): Candidate[] {
  const max = 10 ** f.length - 1;
  const extra: Candidate[] = [];
  for (const h of hints?.[f.name] ?? []) {
    const scaled = Math.round(h.value * 10 ** f.scale);
    for (const v of [scaled - 1, scaled, scaled + 1])
      if (v >= 0 && v <= max) extra.push({ scaled: v, label: `rule boundary · ${h.why}` });
  }
  const seen = new Set<number>();
  // rule boundaries first so their labels win on duplicates
  return [...extra, ...base].filter((c) => (seen.has(c.scaled) ? false : (seen.add(c.scaled), true)));
}

export function boundaryCases(layout: Layout, hints?: RuleHints): Omit<Case, "id">[] {
  const numeric = layout.fields.filter((f) => f.kind === "numeric");
  const alnum = layout.fields.filter((f) => f.kind === "alnum");
  const keyField = alnum[0];
  const cands = new Map(numeric.map((f) => [f.name, withRuleHints(f, numericCandidates(f), hints)] as const));

  // Build combinations: full grid if small, else vary one field at a time.
  let combos: Map<string, Candidate>[] = [];
  const gridSize = numeric.reduce((n, f) => n * cands.get(f.name)!.length, 1);
  if (numeric.length > 0 && gridSize <= MAX_GRID) {
    combos = [new Map()];
    for (const f of numeric) {
      const next: Map<string, Candidate>[] = [];
      for (const base of combos) for (const c of cands.get(f.name)!) next.push(new Map(base).set(f.name, c));
      combos = next;
    }
  } else {
    const base = new Map(numeric.map((f) => [f.name, typical(cands.get(f.name)!)] as const));
    combos.push(base);
    for (const f of numeric) for (const c of cands.get(f.name)!) combos.push(new Map(base).set(f.name, c));
  }

  const out: Omit<Case, "id">[] = [];
  combos.forEach((combo, i) => {
    const values: Record<string, string> = {};
    for (const f of alnum) {
      values[f.name] = f === keyField
        ? encodeAlnum(`B${String(i + 1).padStart(f.length - 1, "0")}`, f)
        : encodeAlnum("SAMPLE", f);
    }
    const why: string[] = [];
    for (const f of numeric) {
      const c = combo.get(f.name)!;
      values[f.name] = encodeNumeric(c.scaled, f);
      if (c.label !== "round value" || numeric.length === 1) why.push(`${f.name} ${c.label} (${fmt(c.scaled, f)})`);
    }
    const record = layout.fields.map((f) => values[f.name]).join("");
    out.push({
      record,
      source: "boundary",
      reason: why.length ? why.join(", ") : numeric.map((f) => `${f.name}=${fmt(combo.get(f.name)!.scaled, f)}`).join(", "),
    });
  });

  // Alphanumeric edge cases on the key field (spaces, full width).
  if (keyField && numeric.length) {
    const base = new Map(numeric.map((f) => [f.name, typical(cands.get(f.name)!)] as const));
    for (const [val, label] of [[" ".repeat(keyField.length), "blank key"], ["Z".repeat(keyField.length), "high key"]] as const) {
      const rec = layout.fields.map((f) =>
        f === keyField ? val : f.kind === "numeric" ? encodeNumeric(base.get(f.name)!.scaled, f) : encodeAlnum("SAMPLE", f),
      ).join("");
      out.push({ record: rec, source: "boundary", reason: `${keyField.name} ${label}` });
    }
  }
  return out;
}
