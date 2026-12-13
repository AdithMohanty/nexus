import { readdir, readFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { analyzeProgram, layoutOf } from "../layout/parse";
import { extractRules, type RuleModel } from "../rules/rules";
import { expandCopybooks } from "../zsim/copybook";
import { parseJcl, type Job } from "../zsim/jcl";
import { loadProject, type ProjectFiles, type ProjectManifest } from "../zsim/project";
import type { Layout } from "../types";

/**
 * Project catalog and static analysis: programs (batch / online / subprogram), copybooks,
 * JCL jobs and the data set ↔ program ↔ record-layout map that ties them together.
 */

export const PROJECTS_DIR = resolve(process.cwd(), "projects");

export type ProgramKind = "batch" | "online" | "subprogram";
export type ProgramFile = { select: string; ddname: string; organization: string; access?: string; record: string; layout?: Layout };
export type ProgramSummary = {
  name: string;
  kind: ProgramKind;
  lines: number;
  copybooks: string[];
  calls: string[];
  paragraphs: number;
  rules: number;
  files: ProgramFile[];
  jobs: string[];
  description?: string;
};
export type JobSummary = { name: string; description: string; steps: { name: string; program: string; dds: { ddname: string; dsn?: string; disp?: string; sysout?: boolean; instream?: boolean }[] }[]; programs: string[]; datasets: string[] };
export type DatasetRef = { dsn: string; layout?: Layout; copybookRecord?: string; usedBy: { job: string; step: string; program: string; ddname: string; disp: string }[] };

export type ProjectAnalysis = {
  manifest: ProjectManifest;
  programs: ProgramSummary[];
  jobs: JobSummary[];
  datasets: DatasetRef[];
  copybooks: { name: string; lines: number; usedBy: string[] }[];
  totals: { programs: number; batch: number; online: number; copybooks: number; jobs: number; lines: number; rules: number };
};

const cache = new Map<string, { files: ProjectFiles; analysis: ProjectAnalysis }>();

export async function listProjects(): Promise<ProjectManifest[]> {
  const out: ProjectManifest[] = [];
  for (const d of await readdir(PROJECTS_DIR).catch(() => [])) {
    try { out.push(JSON.parse(await readFile(join(PROJECTS_DIR, d, "project.json"), "utf8"))); } catch { /* not a project */ }
  }
  return out;
}

export async function getProject(id: string): Promise<{ files: ProjectFiles; analysis: ProjectAnalysis }> {
  if (!/^[a-z0-9-]+$/.test(id)) throw new Error("bad project id");
  const hit = cache.get(id);
  if (hit) return hit;
  const files = await loadProject(join(PROJECTS_DIR, id));
  const analysis = analyze(files);
  const v = { files, analysis };
  cache.set(id, v);
  return v;
}

/** Program source with copybooks expanded, plus its rule model (for the program view). */
export function programDetail(files: ProjectFiles, name: string, source?: string) {
  const src = source ?? files.programs[name];
  if (src === undefined) return null;
  const { text, used, lineMap } = expandCopybooks(src, files.copybooks);
  let rules: RuleModel | null = null;
  try { rules = extractRules(text); } catch { rules = null; }
  // map rule and paragraph lines back to the source as written (copybook lines → their COPY statement)
  const back = (n: number) => lineMap[n - 1] ?? n;
  if (rules) {
    rules.rules = rules.rules.map((r) => ({ ...r, line: back(r.line), endLine: back(r.endLine) }));
    rules.paragraphs = rules.paragraphs.map((p) => ({ ...p, line: back(p.line) }));
  }
  return { name, source: src, expanded: text, copybooks: used, rules };
}

function describeJob(jcl: string): string {
  const first = jcl.split("\n")[0] ?? "";
  return first.match(/JOB\s+'([^']*)'/)?.[1]?.trim() ?? "";
}

function analyze(files: ProjectFiles): ProjectAnalysis {
  const programs: ProgramSummary[] = [];
  const layoutsByProgramDD = new Map<string, { layout?: Layout; record: string }>();

  for (const [name, src] of Object.entries(files.programs)) {
    const { text, used } = expandCopybooks(src, files.copybooks);
    const info = analyzeProgram(text);
    let rules: RuleModel | null = null;
    try { rules = extractRules(text); } catch { /* keep going */ }
    const isCics = /EXEC\s+CICS/i.test(src);
    const hasUsing = /PROCEDURE\s+DIVISION\s+USING/i.test(text);
    const kind: ProgramKind = isCics ? "online" : hasUsing && !/^CB/.test(name) ? "subprogram" : "batch";
    const fileDefs: ProgramFile[] = info.files.map((f) => {
      const sel = text.match(new RegExp(`SELECT\\s+${f.name}\\b[\\s\\S]*?\\.`, "i"))?.[0] ?? "";
      const fdRec = f.records[0];
      const rec = info.readInto[f.name] ?? (fdRec && info.writeFrom[fdRec]) ?? fdRec;
      let layout: Layout | undefined;
      try { if (rec) layout = layoutOf(info, rec); } catch { /* no layout */ }
      const entry = { select: f.name, ddname: f.assign.toUpperCase(), organization: sel.match(/ORGANIZATION\s+IS\s+(\w+)/i)?.[1]?.toUpperCase() ?? "SEQUENTIAL", access: sel.match(/ACCESS\s+MODE\s+IS\s+(\w+)/i)?.[1]?.toUpperCase(), record: rec ?? "", layout };
      layoutsByProgramDD.set(`${name}|${entry.ddname}`, { layout, record: rec ?? "" });
      return entry;
    });
    const calls = [...new Set([...text.matchAll(/CALL\s+'([A-Z0-9]+)'/gi)].map((m) => m[1].toUpperCase()))];
    const remarks = src.match(/\*\s*Function\s*:\s*(.+)/i)?.[1]?.trim() ?? src.match(/\*\s*(?:Program|Description)\s*:\s*(.+)/i)?.[1]?.trim();
    programs.push({
      name, kind, lines: src.split("\n").length, copybooks: used, calls,
      paragraphs: rules?.paragraphs.length ?? 0, rules: rules?.rules.length ?? 0, files: fileDefs, jobs: [], description: remarks,
    });
  }

  const jobs: JobSummary[] = [];
  const datasets = new Map<string, DatasetRef>();
  for (const [name, jcl] of Object.entries(files.jcl)) {
    let job: Job;
    try { job = parseJcl(jcl); } catch { continue; }
    const steps = job.steps.map((s) => ({
      name: s.name,
      program: (s.pgm ?? s.proc ?? "").toUpperCase(),
      dds: s.dds.map((d) => ({ ddname: d.ddname, dsn: d.dsn ? d.dsn + (d.gdg !== undefined ? `(${d.gdg >= 0 ? "+" : ""}${d.gdg})` : "") : undefined, disp: `${d.disp.status}`, sysout: d.sysout !== undefined, instream: d.instream !== undefined })),
    }));
    const progs = [...new Set(steps.map((s) => s.program).filter((p) => files.programs[p]))];
    for (const s of job.steps) {
      const pgm = (s.pgm ?? "").toUpperCase();
      for (const d of s.dds) {
        if (!d.dsn || d.temp) continue;
        const ref = datasets.get(d.dsn) ?? { dsn: d.dsn, usedBy: [] };
        ref.usedBy.push({ job: name, step: s.name, program: pgm, ddname: d.ddname, disp: d.disp.status });
        const lay = layoutsByProgramDD.get(`${pgm}|${d.ddname}`);
        if (lay?.layout && (!ref.layout || lay.layout.fields.length > ref.layout.fields.length)) { ref.layout = lay.layout; ref.copybookRecord = lay.record; }
        datasets.set(d.dsn, ref);
      }
    }
    for (const p of progs) programs.find((x) => x.name === p)?.jobs.push(name);
    jobs.push({ name, description: describeJob(jcl), steps, programs: progs, datasets: [...new Set(job.steps.flatMap((s) => s.dds.map((d) => d.dsn).filter((x): x is string => !!x && !x.startsWith("&&"))))] });
  }

  const copybooks = Object.entries(files.copybooks).map(([n, t]) => ({ name: n, lines: t.split("\n").length, usedBy: programs.filter((p) => p.copybooks.includes(n)).map((p) => p.name) }));
  programs.sort((a, b) => a.name.localeCompare(b.name));
  jobs.sort((a, b) => a.name.localeCompare(b.name));
  return {
    manifest: files.manifest,
    programs,
    jobs,
    datasets: [...datasets.values()].sort((a, b) => a.dsn.localeCompare(b.dsn)),
    copybooks: copybooks.sort((a, b) => a.name.localeCompare(b.name)),
    totals: {
      programs: programs.length,
      batch: programs.filter((p) => p.kind === "batch").length,
      online: programs.filter((p) => p.kind === "online").length,
      copybooks: copybooks.length,
      jobs: jobs.length,
      lines: programs.reduce((n, p) => n + p.lines, 0),
      rules: programs.reduce((n, p) => n + p.rules, 0),
    },
  };
}

/** Layout for a cataloged data set name (GDG generations map to their base). */
export function layoutForDsn(a: ProjectAnalysis, dsn: string, lrecl?: number): Layout | undefined {
  const base = dsn.replace(/\.G\d{4}V00$/, "");
  const direct = a.datasets.find((d) => d.dsn === dsn || d.dsn === base)?.layout;
  if (direct) return direct;
  // data sets written by utilities (SORT, IDCAMS REPRO) inherit their family's record layout:
  // AWS.M2.CARDDEMO.TRANSACT.COMBINED → a layout used for AWS.M2.CARDDEMO.TRANSACT.*
  const parts = base.split(".");
  for (let n = parts.length - 1; n >= 2; n--) {
    const prefix = parts.slice(0, n).join(".") + ".";
    const fam = a.datasets.filter((d) => d.layout && d.dsn.startsWith(prefix) && (!lrecl || d.layout.recordLength === lrecl));
    if (fam.length) return fam.sort((x, y) => y.layout!.fields.length - x.layout!.fields.length)[0].layout;
  }
  return undefined;
}
