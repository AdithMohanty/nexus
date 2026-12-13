import type { SuiteRun } from "./regress";

/** Compact, model-friendly summary of a suite run (used by the in-app agent and the droid CLI). */
export const compactRun = (r: SuiteRun) => ({
  runId: r.id, suiteId: r.suiteId, suite: r.suiteName, status: r.status, counts: r.counts,
  change: r.changeSetName ?? "production (no change)", changeSetId: r.changeSetId, changedPrograms: r.changedPrograms,
  prodUntouched: r.prod.unchanged,
  compileErrors: r.compile.filter((c) => !c.ok).map((c) => ({ program: c.program, listing: c.listing.slice(0, 1500) })),
  cases: r.cases.map((c) => ({
    job: c.job, status: c.status, retcode: `${c.baseline.retcode} → ${c.change.retcode}`, message: c.message,
    datasets: c.datasets.map((d) => ({
      dsn: d.dsn, layout: d.layout, changed: d.changed, added: d.added, removed: d.removed, of: d.baseline, classes: d.classes,
      examples: d.samples.slice(0, 4).map((s) => ({ key: s.key, fields: s.fields.slice(0, 4).map((f) => `${f.field}: ${f.expected} → ${f.actual} (${f.diffClass}${f.detail ? `: ${f.detail}` : ""})`) })),
    })),
    sysoutDiffers: !c.sysout.same,
  })),
});
