import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parsePic } from "../layout/pic";
import { analyzeProgram, inputLayout, outputLayout } from "../layout/parse";
import { boundaryCases } from "../cases/boundary";
import { recordProblem, validateCases } from "../cases/validate";
import { classify } from "../diff/diff";
import { computeImpact } from "../impact/impact";
import { localExecutor } from "../exec/local";
import { verifyChange } from "../verify";
import type { Field } from "../types";

const S = "cobol/samples/intcalc";
const read = (f: string) => readFileSync(`${S}/${f}`, "utf8");
const original = read("original.cbl");

const hasCobc = (() => { try { execFileSync("cobc", ["--version"]); return true; } catch { return false; } })();

describe("PIC parser", () => {
  it.each([
    ["X(8)", { kind: "alnum", length: 8, scale: 0, signed: false }],
    ["9(7)V99", { kind: "numeric", length: 9, scale: 2, signed: false }],
    ["9V9999", { kind: "numeric", length: 5, scale: 4, signed: false }],
    ["S9(5)V99", { kind: "numeric", length: 7, scale: 2, signed: true }],
    ["Z(6)9.99", { kind: "edited", length: 10, scale: 2, signed: false }],
    ["-Z,ZZ9.99", { kind: "edited", length: 9, scale: 2, signed: true }],
  ])("%s", (pic, want) => expect(parsePic(pic)).toMatchObject(want));
});

describe("layout extraction", () => {
  const info = analyzeProgram(original);
  it("finds the program and files", () => {
    expect(info.programId).toBe("INTCALC");
    expect(info.files.map((f) => [f.name, f.assign, f.mode])).toEqual([
      ["IN-FILE", "input.dat", "INPUT"],
      ["OUT-FILE", "output.dat", "OUTPUT"],
    ]);
  });
  it("parses the input record", () => {
    const { layout } = inputLayout(info);
    expect(layout.recordLength).toBe(22);
    expect(layout.fields.map((f) => [f.name, f.start, f.length, f.scale])).toEqual([
      ["IN-ACCT", 1, 8, 0], ["IN-BAL", 9, 9, 2], ["IN-RATE", 18, 5, 4],
    ]);
  });
  it("uses the WRITE ... FROM group for the output record", () => {
    const { layout } = outputLayout(info);
    expect(layout.recordName).toBe("WS-OUT");
    expect(layout.recordLength).toBe(19);
    expect(layout.fields.map((f) => [f.name, f.start, f.length, f.kind])).toEqual([
      ["WS-OUT-ACCT", 1, 8, "alnum"], ["FILLER", 9, 1, "alnum"], ["WS-OUT-INT", 10, 10, "edited"],
    ]);
  });
  it("handles the refactored program the same way", () => {
    const m = analyzeProgram(read("modified.cbl"));
    expect(inputLayout(m).layout.recordLength).toBe(22);
    expect(outputLayout(m).layout.recordLength).toBe(19);
  });
});

describe("test cases", () => {
  const { layout } = inputLayout(analyzeProgram(original));
  it("boundary records are all valid", () => {
    const cands = boundaryCases(layout);
    expect(cands.length).toBeGreaterThan(20);
    for (const c of cands) expect(recordProblem(c.record, layout)).toBeNull();
  });
  it("drops invalid records with a reason", () => {
    const { cases, dropped } = validateCases([
      { record: "ACCT000100100000000500", source: "adversarial", reason: "ok" },
      { record: "ACCT0001001000000 00500", source: "adversarial", reason: "too long" },
      { record: "ACCT00010010000X000500", source: "adversarial", reason: "letter in balance" },
      { record: "ACCT000100100000000500", source: "adversarial", reason: "duplicate" },
    ], layout);
    expect(cases).toHaveLength(1);
    expect(dropped.map((d) => d.why)).toEqual([
      "length 23, expected 22",
      'IN-BAL must be 9 digits, got "0010000X0"',
    ]);
  });
});

describe("difference classifier", () => {
  const money: Field = { name: "AMT", start: 1, length: 10, pic: "Z(6)9.99", kind: "edited", scale: 2, signed: true };
  it.each([
    ["     41.67", "     41.66", "rounding"],
    ["     41.67", "     41.00", "truncation"],
    ["     41.67", "    -41.67", "sign_lost"],
    ["     41.67", "    416.70", "scale_shift"],
    ["1234567.89", "  34567.89", "overflow"],
    ["     41.67", "  41.67   ", "format_only"],
    ["     41.67", "     12.00", "other"],
  ])("%s → %s is %s", (e, a, cls) => expect(classify(money, e, a).diffClass).toBe(cls));
});

describe("impact model", () => {
  it("computes time, money and risk from explicit assumptions", () => {
    const outLayout = outputLayout(analyzeProgram(original)).layout;
    const i = computeImpact({
      runMs: 130_000, runCostUsd: 0.04, outLayout,
      results: [{ caseId: 1, input: "", expected: "", actual: "", outcome: "value_diff",
        diffs: [{ field: "WS-OUT-INT", expected: "41.67", actual: "41.66", diffClass: "rounding", delta: -0.01 }] }],
    });
    expect(i.manualMinutes).toBe(195);
    expect(i.manualCostUsd).toBe(308.75);
    expect(i.moneySavedUsd).toBe(308.71);
    expect(i.annualSavedUsd).toBe(148_181);
    expect(i.atRisk?.perYearUsd).toBe(288_000);
    expect(i.atRisk?.kind).toBe("systematic");
  });
  it("does not annualize corruption (overflow) across every account", () => {
    const outLayout = outputLayout(analyzeProgram(original)).layout;
    const i = computeImpact({
      runMs: 8_000, runCostUsd: 0, outLayout,
      results: [{ caseId: 1, input: "", expected: "", actual: "", outcome: "value_diff",
        diffs: [{ field: "WS-OUT-INT", expected: "8333249.99", actual: "33249.99", diffClass: "overflow", delta: -8_300_000 }] }],
    });
    expect(i.atRisk).toEqual({ kind: "corruption", perRecordUsd: 8_300_000 });
  });
});

describe.skipIf(!hasCobc)("end to end with GnuCOBOL", () => {
  const ex = localExecutor();
  it("boundary tests alone catch the dropped ROUNDED", async () => {
    const run = await verifyChange({ original, modified: read("modified.cbl"), executor: ex });
    expect(run.verdict).toBe("FAIL");
    expect(run.summary.byClass.rounding).toBe(run.summary.failed);
    const hit = run.results.find((r) => r.diffs.some((d) => d.expected === "41.67" && d.actual === "41.66"));
    expect(hit).toBeDefined();
    expect(run.impact.atRisk?.perYearUsd).toBe(288_000);
  }, 60_000);
  it("typical hand-written tests miss it", async () => {
    const run = await verifyChange({ original, modified: read("modified.cbl"), sampleInput: read("handwritten.dat"), includeBoundary: false, executor: ex });
    expect(run.verdict).toBe("PASS");
  }, 60_000);
  it("a correct refactor passes", async () => {
    const run = await verifyChange({ original, modified: read("correct.cbl"), sampleInput: read("input.dat"), executor: ex });
    expect(run.verdict).toBe("PASS");
    expect(run.summary.failed).toBe(0);
    expect(run.original.sha256).not.toBe(run.modified.sha256);
  }, 60_000);
  it("a change that doesn't compile fails with the compiler log", async () => {
    const run = await verifyChange({ original, modified: read("broken.cbl"), executor: ex });
    expect(run.verdict).toBe("FAIL");
    expect(run.modified.compiled).toBe(false);
    expect(run.modified.compileLog).toMatch(/WS-INTX/);
    expect(run.results.every((r) => r.outcome === "compile_error")).toBe(true);
  }, 60_000);
});
