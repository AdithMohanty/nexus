import { join, resolve } from "node:path";
import { readdir, readFile } from "node:fs/promises";
import { LocalShell, type Shell } from "../zsim/shell";
import { Region, buildLoadLibrary, type JobResult, type LoadLibrary } from "../zsim/system";
import { readSeed } from "../zsim/project";
import { getProject, PROJECTS_DIR } from "./projects";

/**
 * Runtime for a project's simulated mainframe: one PROD region per project (booted from the
 * project's seed data and setup jobs), load libraries compiled from sources (+ change-set
 * overrides), and job submission. LocalShell in development; the same code runs on a
 * Vercel Sandbox shell when ZSIM_SHELL=sandbox.
 */

let shellPromise: Promise<Shell> | null = null;
export function getShell(): Promise<Shell> {
  if (!shellPromise) {
    shellPromise = (async () => {
      if (process.env.ZSIM_SHELL === "sandbox") {
        const { sandboxShell } = await import("../zsim/sandbox-shell");
        return sandboxShell();
      }
      return new LocalShell(resolve(process.env.ZSIM_ROOT ?? join(process.cwd(), ".zsim")));
    })();
    shellPromise.catch(() => { shellPromise = null; });
  }
  return shellPromise;
}

export const regionDir = (projectId: string, region: string) => `p/${projectId}/regions/${region}`;

export async function region(projectId: string, name = "PROD"): Promise<Region> {
  return new Region(await getShell(), name, regionDir(projectId, name));
}

const batchSources = (programs: Record<string, string>) =>
  Object.fromEntries(Object.entries(programs).filter(([, src]) => !/EXEC\s+CICS/i.test(src)));

/** Load library for the project's production sources, optionally with change-set overrides. */
export async function loadLibrary(projectId: string, overrides: Record<string, string> = {}): Promise<LoadLibrary> {
  const { files } = await getProject(projectId);
  return buildLoadLibrary(await getShell(), { sources: { ...batchSources(files.programs), ...batchSources(overrides) }, copybooks: files.copybooks });
}

type BootState = { booted: string; jobs: Pick<JobResult, "jobid" | "jobname" | "retcode">[] };
const booting = new Map<string, Promise<BootState>>();

export async function bootState(projectId: string): Promise<BootState | null> {
  const r = await region(projectId);
  const b = await r.shell.read(`${r.dir}/boot.json`);
  return b ? JSON.parse(b.toString("utf8")) : null;
}

/** Build PROD: seed data sets and libraries, then run the project's setup jobs (IDCAMS defines, loads, GDG bases). */
export async function ensureProd(projectId: string, opts: { force?: boolean } = {}): Promise<BootState> {
  if (!opts.force) {
    const s = await bootState(projectId);
    if (s) return s;
  }
  const inflight = booting.get(projectId);
  if (inflight) return inflight;
  const p = (async () => {
    const { files } = await getProject(projectId);
    const dir = join(PROJECTS_DIR, projectId);
    const prod = await region(projectId);
    await prod.shell.remove(prod.dir);
    for (const s of files.manifest.seeds) await prod.seedPS(s.dsn, await readSeed(dir, s), s.lrecl);
    for (const l of files.manifest.libraries ?? []) {
      const members: Record<string, string> = {};
      for (const f of await readdir(join(dir, l.dir))) members[f.replace(/\.[^.]+$/, "").toUpperCase()] = await readFile(join(dir, l.dir, f), "latin1");
      await prod.seedLibrary(l.dsn, members);
    }
    const lib = await loadLibrary(projectId);
    const jobs: BootState["jobs"] = [];
    for (const name of files.manifest.setupJobs) {
      const jcl = files.jcl[name];
      if (!jcl) continue;
      const r = await prod.submit(jcl, lib, { owner: "SETUP" });
      jobs.push({ jobid: r.jobid, jobname: r.jobname, retcode: r.retcode });
    }
    const state: BootState = { booted: new Date().toISOString(), jobs };
    await prod.shell.write(`${prod.dir}/boot.json`, JSON.stringify(state));
    return state;
  })();
  booting.set(projectId, p);
  try { return await p; } finally { booting.delete(projectId); }
}

export async function submitJob(projectId: string, opts: { job?: string; jcl?: string; region?: string; overrides?: Record<string, string>; owner?: string }): Promise<JobResult> {
  await ensureProd(projectId);
  const { files } = await getProject(projectId);
  const jcl = opts.jcl ?? (opts.job ? files.jcl[opts.job] : undefined);
  if (!jcl) throw new Error(`job ${opts.job ?? "(inline)"} not found`);
  const r = await region(projectId, opts.region ?? "PROD");
  return r.submit(jcl, await loadLibrary(projectId, opts.overrides), { owner: opts.owner ?? "DEVELOPER" });
}

/** Recent jobs in a region, newest first (from spool). */
export async function jobHistory(projectId: string, regionName = "PROD", limit = 50): Promise<JobResult[]> {
  const r = await region(projectId, regionName);
  const ids = (await r.shell.list(`${r.dir}/spool`)).filter((x) => /^JOB\d+$/.test(x)).sort().reverse().slice(0, limit);
  const out: JobResult[] = [];
  for (const id of ids) {
    const b = await r.shell.read(`${r.dir}/spool/${id}/job.json`);
    if (b) out.push(JSON.parse(b.toString("utf8")));
  }
  return out;
}

export async function getJob(projectId: string, jobid: string, regionName = "PROD"): Promise<JobResult | null> {
  if (!/^JOB\d+$/.test(jobid)) return null;
  const r = await region(projectId, regionName);
  const b = await r.shell.read(`${r.dir}/spool/${jobid}/job.json`);
  return b ? JSON.parse(b.toString("utf8")) : null;
}
