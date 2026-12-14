import { createHash } from "node:crypto";
import { classify } from "../diff/diff";
import { numericValue, sliceField } from "../layout/record";
import type { DiffClass, FieldDiff, Layout } from "../types";
import type { JobResult, LoadLibrary, Region } from "../zsim/system";
import { getDoc, listDocs, newId, putDoc } from "./docs";
import { getProject, layoutForDsn } from "./projects";
import { ensureProd, loadLibrary, region } from "./runtime";

/**
 * Regression testing for batch systems. A suite is an ordered list of jobs (a batch cycle).
 * A run executes the suite twice from identical clones of PROD — once with production
 * sources (baseline) and once with a change set — and compares everything the jobs changed.
 */

export type SuiteCase = { id: string; name: string; description: string; job: string; datasets?: string[] };
export type Suite = { id: string; projectId: string; name: string; description: string; cases: SuiteCase[]; createdAt: string; updatedAt: string; origin?: { runId: string; note: string } };
export type ChangeSet = { id: string; projectId: string; name: string; description: string; files: Record<string, string>; createdAt: string; updatedAt: string };

export type RecordDiff = { index: number; key?: string; baseline: string; change: string; fields: FieldDiff[] };
export type DatasetDiff = { dsn: string; layout?: string; baseline: number; change: number; changed: number; added: number; removed: number; classes: Partial<Record<DiffClass, number>>; samples: RecordDiff[] };
export type CaseOutcome = {
  caseId: string; name: string; job: string;
  status: "pass" | "fail" | "error";
  baseline: { jobid: string; retcode: string; ms: number; steps: { name: string; program: string; completion: string }[] };
  change: { jobid: string; retcode: string; ms: number; steps: { name: string; program: string; completion: string }[] };
  datasets: DatasetDiff[];
  sysout: { same: boolean; baseline?: string; change?: string; skipped?: number };
  message?: string;
};
export type SuiteRun = {
  id: string; projectId: string; suiteId: string; suiteName: string;
  changeSetId?: string; changeSetName?: string; changedPrograms: string[]; changeHash: string;
  startedAt: string; ms: number; status: "pass" | "fail";
  counts: { pass: number; fail: number; error: number };
  cases: CaseOutcome[];
  prod: { unchanged: boolean; datasets: number };
  compile: { program: string; ok: boolean; listing: string }[];
  clock: string;
};

// ---- persistence -----------------------------------------------------------

export const suites = {
  list: (projectId: string) => listDocs<Suite>(`suites/${projectId}`).then((s) => s.sort((a, b) => a.createdAt.localeCompare(b.createdAt))),
  get: (projectId: string, id: string) => getDoc<Suite>(`suites/${projectId}/${id}`),
  save: (s: Suite) => putDoc(`suites/${s.projectId}/${s.id}`, { ...s, updatedAt: new Date().toISOString() }),
  create: async (projectId: string, init: Omit<Partial<Suite>, "cases"> & { name: string; cases: Omit<SuiteCase, "id">[] }) => {
    const now = new Date().toISOString();
    const s: Suite = { id: newId("s"), projectId, description: "", createdAt: now, updatedAt: now, ...init, cases: init.cases.map((c) => ({ ...c, id: newId("c") })) };
    await suites.save(s);
    return s;
  },
};

export const changeSets = {
  list: (projectId: string) => listDocs<ChangeSet>(`changes/${projectId}`).then((s) => s.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))),
  get: (projectId: string, id: string) => getDoc<ChangeSet>(`changes/${projectId}/${id}`),
  save: (c: ChangeSet) => putDoc(`changes/${c.projectId}/${c.id}`, { ...c, updatedAt: new Date().toISOString() }),
};

export const runs = {
  list: (projectId: string, suiteId: string) => listDocs<SuiteRun>(`runs/${projectId}/${suiteId}`).then((r) => r.sort((a, b) => a.startedAt.localeCompare(b.startedAt))),
  get: (projectId: string, suiteId: string, id: string) => getDoc<SuiteRun>(`runs/${projectId}/${suiteId}/${id}`),
};

// ---- default suites ----------------------------------------------------------

/** Seed suites mirroring how the application's batch cycle is actually run. */
export async function ensureDefaultSuites(projectId: string): Promise<Suite[]> {
  const existing = await suites.list(projectId);
  if (existing.length) return existing;
  const { files } = await getProject(projectId);
  const has = (j: string) => Boolean(files.jcl[j]);
  const mk = (job: string, description: string) => ({ name: job, job, description });
  const daily = [
    mk("POSTTRAN", "Post the daily transaction file: validate, update account balances and category balances, write rejects"),
    mk("INTCALC", "Calculate monthly interest per account and category; write interest transactions"),
    mk("TRANBKP", "Back up the transaction master to a new GDG generation and redefine it"),
    mk("COMBTRAN", "Merge backed-up and system transactions, sort by card and reload the master"),
  ].filter((c) => has(c.job));
  const reports = [
    mk("TRANREPT", "Transaction detail report for the date range in DATEPARM"),
    mk("PRTCATBL", "Print transaction category balances"),
  ].filter((c) => has(c.job));
  const out: Suite[] = [];
  if (daily.length) out.push(await suites.create(projectId, { name: "Nightly batch cycle", description: "The daily posting → interest → backup → combine cycle, in production order.", cases: daily }));
  if (reports.length) out.push(await suites.create(projectId, { name: "Reports", description: "Reporting jobs that downstream teams depend on.", cases: reports }));
  return out;
}

// ---- comparison ----------------------------------------------------------------

/**
 * Keep up to 4000 characters of each SYSOUT, starting a few lines before the first difference,
 * so a difference near the end of a long listing is still stored. `skipped` lines are left out.
 */
function sysoutWindow(b: string, c: string) {
  const lb = b.split("\n"), lc = c.split("\n");
  let i = 0;
  while (i < lb.length && i < lc.length && lb[i] === lc[i]) i++;
  const from = Math.max(0, i - 3);
  const cut = (l: string[]) => l.slice(from).join("\n").slice(0, 4000);
  return { baseline: cut(lb), change: cut(lc), ...(from ? { skipped: from } : {}) };
}


/**
 * Masking for volatile values, as regression tools do: timestamps are compared to the second
 * (the simulator freezes the clock per run, but sub-second digits still tick).
 */
export const mask = (r: string) =>
  r.replace(/(\d{4}-\d{2}-\d{2}[-\s]\d{2}[.:]\d{2}[.:]\d{2})[.:]\d{1,6}/g, (_, s: string) => `${s}.${"0".repeat(_.length - s.length - 1)}`);

async function snapshot(r: Region): Promise<Record<string, string>> { return r.fingerprint(); }

function changedSince(before: Record<string, string>, after: Record<string, string>): string[] {
  const keys = new Set([...Object.keys(before), ...Object.keys(after)]);
  return [...keys].filter((k) => before[k] !== after[k]);
}

function recordFields(layout: Layout | undefined, a: string, b: string): FieldDiff[] {
  if (!layout || layout.recordLength !== a.length) {
    // no layout: report the first differing column range
    let i = 0; while (i < Math.max(a.length, b.length) && a[i] === b[i]) i++;
    let j = Math.max(a.length, b.length); while (j > i && a[j - 1] === b[j - 1]) j--;
    return [{ field: `cols ${i + 1}-${j}`, expected: a.slice(i, j), actual: b.slice(i, j), diffClass: "other" }];
  }
  const out: FieldDiff[] = [];
  for (const f of layout.fields) {
    const x = sliceField(a, f), y = sliceField(b, f);
    if (x === y || mask(x) === mask(y)) continue;
    const c = f.kind === "alnum" ? { diffClass: "other" as DiffClass } : classify(f, x, y);
    // show decoded values (signed overpunch, implied decimals) rather than raw bytes
    const show = (v: string) => { const n = f.kind === "alnum" ? null : numericValue(v, f); return n === null ? v.trim() : n.toFixed(f.scale); };
    out.push({ field: f.name, expected: show(x), actual: show(y), ...c });
  }
  return out;
}

async function diffDataset(dsn: string, base: Region, chg: Region, libB: LoadLibrary, libC: LoadLibrary, layout?: Layout): Promise<DatasetDiff> {
  const [a, b] = await Promise.all([base.readDataset(dsn, libB), chg.readDataset(dsn, libC)]);
  const ra = a?.records ?? [], rb = b?.records ?? [];
  const keys = a?.ds.keys ?? b?.ds.keys;
  const keyOf = (r: string) => (keys ? r.slice(keys.off, keys.off + keys.len) : undefined);
  const d: DatasetDiff = { dsn, layout: layout?.recordName, baseline: ra.length, change: rb.length, changed: 0, added: 0, removed: 0, classes: {}, samples: [] };
  if (keys) {
    const mb = new Map(rb.map((r) => [keyOf(r)!, r]));
    const seen = new Set<string>();
    ra.forEach((r, i) => {
      const k = keyOf(r)!; seen.add(k);
      const other = mb.get(k);
      if (other === undefined) { d.removed++; if (d.samples.length < 25) d.samples.push({ index: i, key: k, baseline: r, change: "", fields: [] }); }
      else if (mask(other) !== mask(r)) {
        d.changed++;
        const fields = recordFields(layout, r, other);
        for (const f of fields) d.classes[f.diffClass] = (d.classes[f.diffClass] ?? 0) + 1;
        if (d.samples.length < 25) d.samples.push({ index: i, key: k, baseline: r, change: other, fields });
      }
    });
    rb.forEach((r, i) => { const k = keyOf(r)!; if (!seen.has(k)) { d.added++; if (d.samples.length < 25) d.samples.push({ index: i, key: k, baseline: "", change: r, fields: [] }); } });
  } else {
    const n = Math.max(ra.length, rb.length);
    for (let i = 0; i < n; i++) {
      const x = ra[i], y = rb[i];
      if (x === y || (x !== undefined && y !== undefined && mask(x) === mask(y))) continue;
      if (x === undefined) d.added++;
      else if (y === undefined) d.removed++;
      else {
        d.changed++;
        const fields = recordFields(layout, x, y);
        for (const f of fields) d.classes[f.diffClass] = (d.classes[f.diffClass] ?? 0) + 1;
        if (d.samples.length < 25) d.samples.push({ index: i, baseline: x, change: y, fields });
        continue;
      }
      if (d.samples.length < 25) d.samples.push({ index: i, baseline: x ?? "", change: y ?? "", fields: [] });
    }
  }
  return d;
}

const programOutput = (j: JobResult) =>
  j.spool.filter((f) => !f.ddname.startsWith("JES") && (f.ddname === "SYSOUT" || f.ddname === "SYSERR" || f.ddname === "SYSPRINT")).map((f) => `${f.stepname}.${f.ddname}\n${f.text}`).join("\n");

const stepView = (j: JobResult) => j.steps.map((s) => ({ name: s.name, program: s.program, completion: s.completion }));

// ---- run -------------------------------------------------------------------------

export type RunEvent =
  | { type: "stage"; text: string }
  | { type: "case"; caseId: string; side: "baseline" | "change"; retcode: string; ms: number }
  | { type: "case.done"; caseId: string; status: CaseOutcome["status"]; diffs: number };

export async function runSuite(projectId: string, suiteId: string, opts: { changeSetId?: string; caseIds?: string[]; onEvent?: (e: RunEvent) => void } = {}): Promise<SuiteRun> {
  const t0 = Date.now();
  const emit = opts.onEvent ?? (() => {});
  const suite = await suites.get(projectId, suiteId);
  if (!suite) throw new Error("suite not found");
  const change = opts.changeSetId ? await changeSets.get(projectId, opts.changeSetId) : null;
  const { files, analysis } = await getProject(projectId);
  const overrides = change?.files ?? {};
  const changedPrograms = Object.keys(overrides).filter((p) => overrides[p] !== files.programs[p]);

  emit({ type: "stage", text: "Checking PROD region" });
  await ensureProd(projectId);
  const prod = await region(projectId);
  const prodBefore = await snapshot(prod);

  emit({ type: "stage", text: `Compiling load libraries (${changedPrograms.length ? changedPrograms.join(", ") : "no changes"})` });
  const [libB, libC] = await Promise.all([loadLibrary(projectId), loadLibrary(projectId, overrides)]);
  const compile = changedPrograms.map((p) => ({ program: p, ok: libC.programs[p]?.ok ?? false, listing: libC.programs[p]?.listing ?? "" }));

  const id = newId("r");
  const clock = new Date().toISOString().slice(0, 19).replace("T", " ").replace(/-/g, "/");
  emit({ type: "stage", text: "Cloning PROD into isolated TEST regions (baseline + change)" });
  const base = await prod.clone(`T${id}B`);
  const chg = await prod.clone(`T${id}C`);
  base.clock = clock; chg.clock = clock;

  const cases = suite.cases.filter((c) => !opts.caseIds || opts.caseIds.includes(c.id));
  const outcomes: CaseOutcome[] = [];
  try {
    for (const c of cases) {
      const jcl = files.jcl[c.job];
      if (!jcl) {
        outcomes.push({ caseId: c.id, name: c.name, job: c.job, status: "error", message: `JCL member ${c.job} not found`, baseline: { jobid: "", retcode: "", ms: 0, steps: [] }, change: { jobid: "", retcode: "", ms: 0, steps: [] }, datasets: [], sysout: { same: true } });
        continue;
      }
      const [fb, fc] = await Promise.all([snapshot(base), snapshot(chg)]);
      const jb = await base.submit(jcl, libB, { owner: "BASELINE" });
      emit({ type: "case", caseId: c.id, side: "baseline", retcode: jb.retcode, ms: jb.ms });
      const jc = await chg.submit(jcl, libC, { owner: "CHANGE" });
      emit({ type: "case", caseId: c.id, side: "change", retcode: jc.retcode, ms: jc.ms });
      const [ab, ac] = await Promise.all([snapshot(base), snapshot(chg)]);
      let touched = [...new Set([...changedSince(fb, ab), ...changedSince(fc, ac)])];
      if (c.datasets?.length) touched = touched.filter((d) => c.datasets!.some((x) => d === x || d.startsWith(`${x}.G`)));
      const diffs: DatasetDiff[] = [];
      for (const dsn of touched.sort()) {
        const cat = await base.catalog();
        const d = await diffDataset(dsn, base, chg, libB, libC, layoutForDsn(analysis, dsn, cat.datasets[dsn]?.lrecl));
        if (d.changed || d.added || d.removed) diffs.push(d);
      }
      const so = { b: programOutput(jb), c: programOutput(jc) };
      const sysout = so.b === so.c ? { same: true } : { same: false, ...sysoutWindow(so.b, so.c) };
      const status: CaseOutcome["status"] = jb.retcode === "JCL ERROR" ? "error" : jb.retcode !== jc.retcode || diffs.length || !sysout.same ? "fail" : "pass";
      outcomes.push({
        caseId: c.id, name: c.name, job: c.job, status,
        baseline: { jobid: jb.jobid, retcode: jb.retcode, ms: jb.ms, steps: stepView(jb) },
        change: { jobid: jc.jobid, retcode: jc.retcode, ms: jc.ms, steps: stepView(jc) },
        datasets: diffs, sysout,
        message: jb.retcode !== jc.retcode ? `return code ${jb.retcode} → ${jc.retcode}` : undefined,
      });
      emit({ type: "case.done", caseId: c.id, status, diffs: diffs.reduce((n, d) => n + d.changed + d.added + d.removed, 0) });
    }
  } finally {
    emit({ type: "stage", text: "Removing TEST regions" });
    await base.shell.remove(base.dir);
    await chg.shell.remove(chg.dir);
  }

  const prodAfter = await snapshot(prod);
  const counts = { pass: outcomes.filter((o) => o.status === "pass").length, fail: outcomes.filter((o) => o.status === "fail").length, error: outcomes.filter((o) => o.status === "error").length };
  const run: SuiteRun = {
    id, projectId, suiteId, suiteName: suite.name,
    changeSetId: change?.id, changeSetName: change?.name, changedPrograms,
    changeHash: createHash("sha256").update(JSON.stringify(changedPrograms.map((p) => [p, overrides[p]]))).digest("hex").slice(0, 12),
    startedAt: new Date(t0).toISOString(), ms: Date.now() - t0,
    status: counts.fail || counts.error ? "fail" : "pass", counts, cases: outcomes,
    prod: { unchanged: JSON.stringify(prodBefore) === JSON.stringify(prodAfter), datasets: Object.keys(prodBefore).length },
    compile, clock,
  };
  await putDoc(`runs/${projectId}/${suiteId}/${id}`, run);
  return run;
}
