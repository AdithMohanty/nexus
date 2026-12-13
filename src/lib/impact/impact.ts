import type { CaseResult, Impact, ImpactAssumptions, Layout } from "../types";

/**
 * Time / money / risk model. Every assumption is explicit and overridable;
 * run time and run cost are measured. See docs/SPEC.md §4.
 */
export const DEFAULT_ASSUMPTIONS: ImpactAssumptions = {
  manualSteps: {
    "Work out record layout from FD/copybook": 30,
    "Hand-build test input incl. edge cases": 60,
    "Compile and run both versions": 30,
    "Compare outputs line by line": 45,
    "Write up results for sign-off": 30,
  },
  engineerRatePerHour: 95,
  changesPerMonth: 40,
  accounts: 2_400_000,
  runsPerYear: 12,
};

const round2 = (n: number) => Math.round(n * 100) / 100;

export function computeImpact(opts: {
  runMs: number;
  runCostUsd: number;
  results: CaseResult[];
  outLayout: Layout;
  assumptions?: Partial<ImpactAssumptions>;
}): Impact {
  const a: ImpactAssumptions = { ...DEFAULT_ASSUMPTIONS, ...opts.assumptions };
  const manualMinutes = Object.values(a.manualSteps).reduce((s, m) => s + m, 0);
  const runMinutes = opts.runMs / 60_000;
  const timeSavedMinutes = Math.max(0, manualMinutes - runMinutes);
  const manualCostUsd = round2((manualMinutes / 60) * a.engineerRatePerHour);
  const moneySavedUsd = round2(Math.max(0, manualCostUsd - opts.runCostUsd));

  // Money at risk: largest per-record difference in a money-like field (scale 2 numeric).
  const moneyFields = new Set(
    opts.outLayout.fields.filter((f) => f.kind !== "alnum" && f.scale === 2).map((f) => f.name),
  );
  let perRecord = 0;
  for (const r of opts.results)
    for (const d of r.diffs)
      if (d.delta !== undefined && (moneyFields.size === 0 || moneyFields.has(d.field)))
        perRecord = Math.max(perRecord, Math.abs(d.delta));

  const impact: Impact = {
    manualMinutes,
    runMs: opts.runMs,
    timeSavedMinutes: round2(timeSavedMinutes),
    percentFaster: manualMinutes ? round2((timeSavedMinutes / manualMinutes) * 100) : 0,
    manualCostUsd,
    runCostUsd: round2(opts.runCostUsd),
    moneySavedUsd,
    annualSavedUsd: Math.round(moneySavedUsd * a.changesPerMonth * 12),
    assumptions: a,
  };
  if (perRecord > 0) {
    const perYear = Math.round(perRecord * a.accounts * a.runsPerYear);
    impact.atRisk = {
      perRecordUsd: round2(perRecord),
      perYearUsd: perYear,
      formula: `$${perRecord.toFixed(2)} × ${a.accounts.toLocaleString("en-US")} accounts × ${a.runsPerYear} runs/yr`,
    };
  }
  return impact;
}
