import { randomBytes, createHash } from "node:crypto";
import { analyzeProgram, inputLayout, outputLayout } from "./layout/parse";
import { boundaryCases, type RuleHints } from "./cases/boundary";
import { extractRules, ruleBoundaries } from "./rules/rules";
import { sampleCases, validateCases } from "./cases/validate";
import { diffOutputs, summarize } from "./diff/diff";
import { computeImpact } from "./impact/impact";
import type { Executor, ProgressEvent } from "./exec/types";
import type { Case, ImpactAssumptions, Run } from "./types";

/**
 * The verification pipeline: layout → test suite → execute both → diff → impact.
 * Deterministic end to end; AI-generated cases come in through `extraCases`
 * and are validated like everything else. See docs/SPEC.md §3.
 */
export type VerifyInput = {
  original: string;
  modified: string;
  executor: Executor;
  /** newline-separated sample records */
  sampleInput?: string;
  /** e.g. adversarial cases from the droid / AI Gateway */
  extraCases?: Omit<Case, "id">[];
  includeBoundary?: boolean;
  flags?: string[];
  format?: "fixed" | "free";
  runCostUsd?: number;
  assumptions?: Partial<ImpactAssumptions>;
  parentRunId?: string;
  onEvent?: (e: ProgressEvent) => void;
};

export async function verifyChange(input: VerifyInput): Promise<Run> {
  const started = Date.now();
  const flags = input.flags ?? (input.format === "free" ? ["-x", "-free"] : ["-x"]);
  const warnings: string[] = [];

  const origInfo = analyzeProgram(input.original, input.format);
  const modInfo = analyzeProgram(input.modified, input.format);
  const inL = inputLayout(origInfo);
  const outL = outputLayout(origInfo);
  warnings.push(...origInfo.warnings.map((w) => `original: ${w}`), ...modInfo.warnings.map((w) => `modified: ${w}`));

  // Each version may name its files differently; read them from its own SELECT ... ASSIGN.
  let modIn = inL.file, modOut = outL.file;
  try {
    const mi = inputLayout(modInfo), mo = outputLayout(modInfo);
    modIn = mi.file; modOut = mo.file;
    if (mi.layout.recordLength !== inL.layout.recordLength)
      warnings.push(`input record length changed: ${inL.layout.recordLength} → ${mi.layout.recordLength}`);
    if (mo.layout.recordLength !== outL.layout.recordLength)
      warnings.push(`output record length changed: ${outL.layout.recordLength} → ${mo.layout.recordLength}`);
  } catch (e) {
    warnings.push(`modified: could not analyze files (${(e as Error).message}); using original file names`);
  }

  const candidates: Omit<Case, "id">[] = [
    ...(input.sampleInput ? sampleCases(input.sampleInput) : []),
    ...(input.includeBoundary === false ? [] : boundaryCases(inL.layout, ruleHints(input.original, input.modified, input.format))),
    ...(input.extraCases ?? []),
  ];
  const { cases, dropped } = validateCases(candidates, inL.layout);
  if (!cases.length) throw new Error("No valid test cases");
  const inputText = cases.map((c) => c.record).join("\n") + "\n";

  const compiler = await input.executor.compilerVersion();
  input.onEvent?.({ type: "sandbox.ready", executor: input.executor.name });
  const [original, modified] = await Promise.all([
    input.executor.run({ label: "original", source: input.original, inputFile: inL.file.assign, outputFile: outL.file.assign, input: inputText, flags }, input.onEvent),
    input.executor.run({ label: "modified", source: input.modified, inputFile: modIn.assign, outputFile: modOut.assign, input: inputText, flags }, input.onEvent),
  ]);

  // LINE SEQUENTIAL drops trailing spaces; pad back to the record length for field slicing.
  const pad = (lines: string[]) => lines.map((l) => (l.length < outL.layout.recordLength ? l.padEnd(outL.layout.recordLength) : l));
  original.output = pad(original.output);
  modified.output = pad(modified.output);
  if (!original.compiled) warnings.push("original program failed to compile; results are not meaningful");

  const results = diffOutputs(cases, original, modified, outL.layout);
  const { verdict, summary } = summarize(results, original, modified);
  input.onEvent?.({ type: "diff.done", failed: summary.failed, total: summary.total });

  const impact = computeImpact({
    runMs: Date.now() - started,
    runCostUsd: input.runCostUsd ?? 0,
    results,
    outLayout: outL.layout,
    assumptions: input.assumptions,
  });

  return {
    id: randomBytes(6).toString("base64url"),
    program: origInfo.programId,
    createdAt: new Date().toISOString(),
    parentRunId: input.parentRunId,
    inputLayout: inL.layout,
    outputLayout: outL.layout,
    cases,
    dropped,
    original,
    modified,
    results,
    verdict,
    summary,
    impact,
    env: { compiler, flags, inputSha256: createHash("sha256").update(inputText).digest("hex"), executor: input.executor.name },
    sources: { original: input.original, modified: input.modified },
    warnings,
  };
}

/** Boundaries from IF comparisons in either version (a change may introduce new constants). */
function ruleHints(original: string, modified: string, format?: "fixed" | "free"): RuleHints {
  const out: RuleHints = {};
  for (const src of [original, modified]) {
    try {
      for (const [f, hs] of Object.entries(ruleBoundaries(extractRules(src, format)))) (out[f] ??= []).push(...hs);
    } catch { /* unparseable program: fall back to PIC-only boundaries */ }
  }
  return out;
}
