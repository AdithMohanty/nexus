import type { Case, CaseResult, DiffClass, Field, FieldDiff, Layout, Outcome, Verdict, VersionResult } from "../types";
import { numericValue, sliceField } from "../layout/record";

/**
 * Deterministic comparison of original vs modified output. The verdict is decided
 * here and only here: never by a model. See docs/SPEC.md §3 ⑤.
 */

/** Classify a difference in one field. Works on scaled integers to avoid float error. */
export function classify(f: Field, expectedRaw: string, actualRaw: string): Omit<FieldDiff, "field" | "expected" | "actual"> {
  const e = numericValue(expectedRaw, f);
  const a = numericValue(actualRaw, f);
  if (e === null || a === null) return { diffClass: "other" };
  const k = 10 ** f.scale;
  const E = Math.round(e * k);
  const A = Math.round(a * k);
  const delta = (A - E) / k;
  if (E === A) return { diffClass: "format_only", delta: 0, detail: "same value, different formatting" };
  if (E !== 0 && A === -E) return { diffClass: "sign_lost", delta, detail: "sign flipped or dropped" };
  if (E !== 0 && Math.sign(A) !== Math.sign(E) && Math.abs(A) === Math.abs(E))
    return { diffClass: "sign_lost", delta, detail: "sign flipped or dropped" };

  if (Math.abs(A - E) === 1) {
    const dir = Math.abs(A) < Math.abs(E)
      ? "result truncated where the original rounded"
      : "result rounded where the original truncated";
    return { diffClass: "rounding", delta, detail: `off by one in the last decimal place: ${dir}` };
  }

  // decimals dropped (41.67 -> 41.00 / 41.60)
  for (let m = 1; m <= f.scale; m++) {
    const p = 10 ** m;
    if (Math.trunc(E / p) * p === A) return { diffClass: "truncation", delta, detail: `last ${m} decimal place(s) lost` };
  }

  // decimal point moved
  if (E !== 0 && A !== 0) {
    const r = Math.abs(A / E);
    const lg = Math.log10(r);
    if (Math.abs(lg - Math.round(lg)) < 1e-9 && Math.round(lg) !== 0)
      return { diffClass: "scale_shift", delta, detail: `value scaled by 10^${Math.round(lg)}` };
  }

  // high-order digits lost (field too small)
  for (let m = 1; m <= 18; m++) {
    const p = 10 ** m;
    if (Math.abs(E) >= p && Math.abs(E) % p === Math.abs(A)) {
      return { diffClass: "overflow", delta, detail: `high-order digits lost (kept the low ${m} digit(s))` };
    }
  }
  return { diffClass: "other", delta };
}

function fieldDiffs(layout: Layout, expected: string, actual: string): FieldDiff[] {
  if (expected.length !== layout.recordLength || actual.length !== layout.recordLength) {
    // can't map to fields reliably; report whole-record difference
    return [{ field: "(record)", expected, actual, diffClass: expected.trim() === actual.trim() ? "format_only" : "other" }];
  }
  const diffs: FieldDiff[] = [];
  for (const f of layout.fields) {
    const e = sliceField(expected, f);
    const a = sliceField(actual, f);
    if (e === a) continue;
    const c = f.kind === "alnum" ? { diffClass: "other" as DiffClass } : classify(f, e, a);
    diffs.push({ field: f.name, expected: e.trim(), actual: a.trim(), ...c });
  }
  return diffs;
}

export function diffOutputs(
  cases: Case[],
  original: VersionResult,
  modified: VersionResult,
  outLayout: Layout,
): CaseResult[] {
  const input = (i: number) => cases[i]?.record ?? "";
  const caseId = (i: number) => cases[i]?.id ?? 0;

  if (!modified.compiled || !original.compiled) {
    return cases.map((c, i) => ({
      caseId: c.id, input: c.record,
      expected: original.output[i] ?? "", actual: modified.output[i] ?? "",
      outcome: "compile_error" as Outcome, diffs: [],
    }));
  }

  const n = Math.max(original.output.length, modified.output.length, cases.length);
  const modifiedCrashed = modified.exitCode !== 0 && original.exitCode === 0;
  const results: CaseResult[] = [];
  for (let i = 0; i < n; i++) {
    const e = original.output[i];
    const a = modified.output[i];
    if (e === undefined && a === undefined) {
      // neither produced a line for this case (program may skip records): equal behavior
      results.push({ caseId: caseId(i), input: input(i), expected: "", actual: "", outcome: "match", diffs: [] });
      continue;
    }
    let outcome: Outcome;
    let diffs: FieldDiff[] = [];
    if (a === undefined) outcome = modifiedCrashed ? "crash" : "missing_line";
    else if (e === undefined) outcome = "extra_line";
    else if (e === a) outcome = "match";
    else { outcome = "value_diff"; diffs = fieldDiffs(outLayout, e, a); }
    results.push({ caseId: caseId(i), input: input(i), expected: e ?? "", actual: a ?? "", outcome, diffs });
  }
  return results;
}

export function summarize(results: CaseResult[], original: VersionResult, modified: VersionResult) {
  const byClass: Partial<Record<DiffClass | Outcome, number>> = {};
  let failed = 0;
  for (const r of results) {
    if (r.outcome === "match") continue;
    failed++;
    const keys = r.diffs.length ? [...new Set(r.diffs.map((d) => d.diffClass))] : [r.outcome];
    for (const k of keys) byClass[k] = (byClass[k] ?? 0) + 1;
  }
  const crashed = modified.exitCode !== 0 && original.exitCode === 0;
  const verdict: Verdict = failed === 0 && modified.compiled && !crashed ? "PASS" : "FAIL";
  return { verdict, summary: { total: results.length, failed, byClass } };
}
