import type { SuiteRun } from "./regress";

/** First lines where program output (SYSOUT) differs, so a reader can see what changed, not only that it did. */
export function sysoutDiff(baseline = "", change = "", max = 4, skipped = 0) {
  const a = baseline.split("\n"), b = change.split("\n");
  const out: string[] = [];
  for (let i = 0; i < Math.max(a.length, b.length) && out.length < max; i++) {
    if (a[i] === b[i]) continue;
    out.push(`line ${skipped + i + 1}: ${a[i] === undefined ? "(no line)" : JSON.stringify(a[i].trimEnd())} → ${b[i] === undefined ? "(no line)" : JSON.stringify(b[i].trimEnd())}`);
  }
  if (a.length !== b.length) out.push(`${a.length - b.length > 0 ? "missing" : "extra"} ${Math.abs(a.length - b.length)} line(s) in the change`);
  return out;
}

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
    sysoutExamples: c.sysout.same ? [] : sysoutDiff(c.sysout.baseline, c.sysout.change, 4, c.sysout.skipped),
  })),
});
