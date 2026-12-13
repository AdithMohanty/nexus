// Boot a simulated mainframe region with a project and run jobs.
// Usage: npx tsx scripts/zsim-boot.mts [projectDir] [job ...]
import { join, resolve } from "node:path";
import { LocalShell } from "../src/lib/zsim/shell";
import { Region, buildLoadLibrary } from "../src/lib/zsim/system";
import { loadProject, readSeed } from "../src/lib/zsim/project";

const dir = resolve(process.argv[2] ?? "projects/carddemo");
const extra = process.argv.slice(3);
const shell = new LocalShell(resolve(".zsim"));
const p = await loadProject(dir);
const batch = Object.fromEntries(Object.entries(p.programs).filter(([n]) => /^CB|^CSUTL/.test(n)));
let t = Date.now();
const lib = await buildLoadLibrary(shell, { sources: batch, copybooks: p.copybooks });
console.log(`loadlib ${lib.dir}: ${Object.entries(lib.programs).map(([n, x]) => `${n}${x.ok ? "" : "✗"}`).join(" ")} (${Date.now() - t} ms)`);
for (const [n, x] of Object.entries(lib.programs)) if (!x.ok) console.log(`  ${n}: ${x.listing.split("\n").slice(0, 2).join(" | ")}`);

const prod = new Region(shell, "PROD");
await shell.remove(prod.dir);
for (const s of p.manifest.seeds) await prod.seedPS(s.dsn, await readSeed(dir, s), s.lrecl);
for (const l of p.manifest.libraries ?? []) {
  const { readdir, readFile } = await import("node:fs/promises");
  const members: Record<string, string> = {};
  for (const f of await readdir(join(dir, l.dir))) members[f.replace(/\.[^.]+$/, "").toUpperCase()] = await readFile(join(dir, l.dir, f), "latin1");
  await prod.seedLibrary(l.dsn, members);
}
for (const name of [...p.manifest.setupJobs, ...extra]) {
  const jcl = p.jcl[name];
  if (!jcl) { console.log(`${name}: no such JCL`); continue; }
  t = Date.now();
  const r = await prod.submit(jcl, lib);
  console.log(`${r.jobid} ${r.jobname.padEnd(8)} ${r.retcode.padEnd(11)} ${r.steps.map((s) => `${s.name}:${s.program}=${s.completion}${s.reason ? `(${s.reason})` : ""}`).join("  ")}  ${Date.now() - t}ms`);
  if (r.retcode !== "CC 0000" && (process.env.VERBOSE || extra.includes(name))) {
    for (const f of r.spool.filter((f) => f.ddname !== "JESJCL")) console.log(`  --- ${f.stepname}.${f.ddname}\n${f.text.split("\n").slice(0, 25).map((l) => "  " + l).join("\n")}`);
  }
}
const c = await prod.catalog();
console.log(`catalog: ${Object.values(c.datasets).map((d) => `${d.dsn.replace("AWS.M2.CARDDEMO.", "")}[${d.dsorg}]`).join(" ")}`);
