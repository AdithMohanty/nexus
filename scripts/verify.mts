// Local end-to-end verification with GnuCOBOL.
// Usage: npx tsx scripts/verify.ts <original.cbl> <modified.cbl> [--sample input.dat] [--no-boundary] [--json]
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { localExecutor } from "../src/lib/exec/local";
import { sandboxExecutor } from "../src/lib/exec/sandbox";
import { verifyChange } from "../src/lib/verify";

const args = process.argv.slice(2);
const flag = (n: string) => args.includes(n);
const opt = (n: string) => (args.includes(n) ? args[args.indexOf(n) + 1] : undefined);
const [origPath, modPath] = args.filter((a, i) => !a.startsWith("--") && args[i - 1] !== "--sample");
if (!origPath || !modPath) {
  console.error("usage: tsx scripts/verify.ts <original.cbl> <modified.cbl> [--sample file] [--no-boundary] [--json]");
  process.exit(2);
}

const samplePath = opt("--sample");
const started = Date.now();
const executor = flag("--sandbox") ? sandboxExecutor() : localExecutor();
const run = await verifyChange({
  original: await readFile(origPath, "utf8"),
  modified: await readFile(modPath, "utf8"),
  sampleInput: samplePath ? await readFile(samplePath, "utf8") : undefined,
  includeBoundary: !flag("--no-boundary"),
  executor,
  onEvent: flag("--json") ? undefined : (e) => console.error(`  · ${JSON.stringify(e)}`),
}).finally(() => executor.dispose?.());

if (flag("--sandbox")) console.error(`  sandbox run: ${((Date.now() - started) / 1000).toFixed(1)}s`);
await mkdir(".runs", { recursive: true });
await writeFile(`.runs/${run.id}.json`, JSON.stringify(run, null, 2));

if (flag("--json")) {
  console.log(JSON.stringify(run, null, 2));
} else {
  const i = run.impact;
  console.log(`\n${run.program}  ${run.verdict}  ${run.summary.failed} of ${run.summary.total} cases differ  ${JSON.stringify(run.summary.byClass)}`);
  console.log(`layout: ${run.inputLayout.fields.map((f) => `${f.name}@${f.start}+${f.length}`).join(" ")}  (${run.cases.length} valid, ${run.dropped.length} dropped)`);
  for (const r of run.results.filter((r) => r.outcome !== "match").slice(0, 8)) {
    const c = run.cases.find((c) => c.id === r.caseId);
    console.log(`  case ${r.caseId} [${c?.source}: ${c?.reason}]  ${r.outcome}  ${r.diffs.map((d) => `${d.field} ${d.expected} → ${d.actual} (${d.diffClass})`).join("; ")}`);
  }
  console.log(`time saved ${i.timeSavedMinutes} min (${i.percentFaster}% faster) · money saved $${i.moneySavedUsd} · $${i.annualSavedUsd.toLocaleString()}/yr`);
  if (i.atRisk?.kind === "corruption") console.log(`values corrupted: up to $${i.atRisk.perRecordUsd.toLocaleString()} on a single record`);
  if (i.atRisk?.perYearUsd) console.log(`at risk: $${i.atRisk.perYearUsd.toLocaleString()}/yr = ${i.atRisk.formula}`);
  if (run.warnings.length) console.log(`warnings: ${run.warnings.join("; ")}`);
  console.log(`report: .runs/${run.id}.json  compiler: ${run.env.compiler}`);
}
