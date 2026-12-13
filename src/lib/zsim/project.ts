import { readFile, readdir } from "node:fs/promises";
import { join } from "node:path";

/**
 * A mainframe application project on disk: COBOL sources, copybooks, JCL, and
 * the seed data sets that exist before any job runs (normally the output of
 * an upstream system or a production extract).
 */
export type SeedDataset = { dsn: string; file: string; lrecl: number };
export type ProjectManifest = {
  id: string;
  name: string;
  system: string;
  description: string;
  source: string;
  seeds: SeedDataset[];
  /** partitioned data sets seeded from project folders (PROCLIB, control cards) */
  libraries?: { dsn: string; dir: string }[];
  /** jobs that build the environment (define and load VSAM, GDG bases), in order */
  setupJobs: string[];
  /** batch jobs a developer runs and tests */
  batchJobs: string[];
};

export type ProjectFiles = {
  manifest: ProjectManifest;
  programs: Record<string, string>;
  copybooks: Record<string, string>;
  jcl: Record<string, string>;
};

const base = (f: string) => f.replace(/\.[^.]+$/, "").toUpperCase();

export async function loadProject(dir: string): Promise<ProjectFiles> {
  const manifest = JSON.parse(await readFile(join(dir, "project.json"), "utf8")) as ProjectManifest;
  const readAll = async (sub: string, filter = (_: string) => true) => {
    const out: Record<string, string> = {};
    for (const f of (await readdir(join(dir, sub)).catch(() => [])).filter(filter)) out[base(f)] = await readFile(join(dir, sub, f), "latin1");
    return out;
  };
  return {
    manifest,
    programs: await readAll("cbl", (f) => /\.(cbl|cob)$/i.test(f)),
    copybooks: Object.fromEntries(Object.entries(await readAll("cpy")).map(([k, v]) => [k, v])),
    jcl: await readAll("jcl", (f) => /\.jcl$/i.test(f)),
  };
}

export async function readSeed(dir: string, seed: SeedDataset) {
  return readFile(join(dir, seed.file), "latin1");
}
