/**
 * wb: the workbench CLI. It is the only way a droid (or a developer in a terminal) changes and
 * verifies COBOL here: edits go into change sets (never into projects/), suites run production and
 * the change side by side in isolated TEST regions, and the verdict is printed from the executed run.
 *
 *   npm run -s wb -- help
 */
import { readFile, readdir } from "node:fs/promises";
import { join } from "node:path";
import { compactRun } from "../src/lib/app/summary.ts";
import type { SuiteRun } from "../src/lib/app/regress.ts";

const argv = process.argv.slice(2);
const flags: Record<string, string | true> = {};
const pos: string[] = [];
for (let i = 0; i < argv.length; i++) {
  const a = argv[i];
  if (a.startsWith("--")) {
    const k = a.slice(2);
    const next = argv[i + 1];
    if (next !== undefined && !next.startsWith("--")) { flags[k] = next; i++; } else flags[k] = true;
  } else pos.push(a);
}
const str = (k: string) => (typeof flags[k] === "string" ? (flags[k] as string) : undefined);
const asJson = flags.json === true;
const BASE = (process.env.WORKBENCH_URL ?? process.env.VERIFIER_URL ?? "http://localhost:3000").replace(/\/$/, "");
const PROJECT = process.env.WB_PROJECT ?? str("project") ?? "carddemo";
const api = (p: string) => `${BASE}/api/projects/${PROJECT}${p}`;
const unesc = (s: string) => s.replace(/\\n/g, "\n").replace(/\\t/g, "\t");

type Suite = { id: string; name: string; description: string; cases: { id: string; name: string; job: string }[] };
type ChangeSet = { id: string; name: string; description: string; files: Record<string, string> };

function die(msg: string): never { console.error(`ERROR ${msg}`); process.exit(1); }

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  let r: Response;
  try {
    r = await fetch(api(path), { ...init, headers: { "content-type": "application/json", ...(init?.headers ?? {}) } });
  } catch (e) { die(`cannot reach the workbench at ${BASE} (${(e as Error).message}). Is \`npm run dev\` running?`); }
  const body = await r.json().catch(() => ({}));
  if (!r.ok) die(`${init?.method ?? "GET"} ${path}: ${(body as { error?: string }).error ?? r.status}`);
  return body as T;
}
const out = (data: unknown, text: () => void) => (asJson ? console.log(JSON.stringify(data, null, 2)) : text());

async function findSuite(q: string): Promise<Suite> {
  const list = await call<Suite[]>("/suites");
  const u = q.toUpperCase();
  return list.find((s) => s.id === q) ?? list.find((s) => s.name.toUpperCase().includes(u)) ?? die(`no suite matching "${q}". Try: wb suites`);
}

async function prodSource(prog: string) {
  return (await call<{ source: string }>(`/programs/${prog}`)).source;
}

// ---- commands ----------------------------------------------------------------

async function status() {
  const list = await call<Suite[]>("/suites");
  out({ project: PROJECT, base: BASE, suites: list }, () => {
    console.log(`Workbench ${BASE} · project ${PROJECT}`);
    console.log(`Workbench UI: ${BASE}/app/${PROJECT}/workbench\n`);
    console.log("Suites:");
    for (const s of list) console.log(`  ${s.id}  ${s.name}  [${s.cases.map((c) => c.job).join(" → ")}]`);
    console.log("\nNext: wb read <PROGRAM>, wb change new \"<name>\", wb edit, wb run <suite> --change <id>");
  });
}

async function suitesCmd() {
  const list = await call<Suite[]>("/suites");
  out(list, () => {
    for (const s of list) {
      console.log(`${s.id}  ${s.name}`);
      if (s.description) console.log(`    ${s.description}`);
      for (const c of s.cases) console.log(`    - ${c.job.padEnd(8)} ${c.name} (case ${c.id})`);
    }
  });
}

async function programs() {
  const dir = join(process.cwd(), "projects", PROJECT, "cbl");
  const names = (await readdir(dir).catch(() => [])).filter((f) => /\.cbl$/i.test(f)).map((f) => f.replace(/\.[^.]+$/, "").toUpperCase()).sort();
  if (!names.length) die(`no programs found in ${dir}`);
  out(names, () => {
    console.log(`${names.length} programs (CO* are online CICS: analyze only; CB* are batch):`);
    console.log(names.join("  "));
  });
}

async function read() {
  const prog = pos[1]?.toUpperCase() ?? die("usage: wb read <PROGRAM> [--change <csId>] [--from N --to M]");
  const csId = str("change");
  let src: string;
  let origin = "production";
  if (csId) {
    const cs = await call<ChangeSet>(`/changes/${csId}`);
    if (cs.files[prog] !== undefined) { src = cs.files[prog]; origin = `change set ${cs.id}`; } else src = await prodSource(prog);
  } else src = await prodSource(prog);
  const lines = src.split(/\r?\n/);
  const from = Math.max(1, Number(str("from") ?? 1));
  const to = Math.min(lines.length, Number(str("to") ?? lines.length));
  out({ program: prog, origin, from, to, lines: lines.slice(from - 1, to) }, () => {
    console.log(`${prog} (${origin}) lines ${from}-${to} of ${lines.length}`);
    for (let i = from; i <= to; i++) console.log(`${String(i).padStart(5)}| ${lines[i - 1]}`);
  });
}

async function createChange(name: string, description = ""): Promise<ChangeSet> {
  return call<ChangeSet>("/changes", { method: "POST", body: JSON.stringify({ name, description }) });
}

async function change() {
  const sub = pos[1];
  if (sub === "new") {
    const name = pos.slice(2).join(" ") || die('usage: wb change new "<name>"');
    const cs = await createChange(name, str("description") ?? "");
    out(cs, () => console.log(`Created change set ${cs.id} "${cs.name}"`));
  } else if (sub === "show") {
    const cs = await call<ChangeSet>(`/changes/${pos[2] ?? die("usage: wb change show <csId>")}`);
    out({ ...cs, files: Object.keys(cs.files) }, () => console.log(`${cs.id} "${cs.name}"\n  programs: ${Object.keys(cs.files).join(", ") || "(none)"}\n  ${cs.description}`));
  } else if (sub === "list") {
    const list = await call<ChangeSet[]>("/changes");
    out(list.map((c) => ({ id: c.id, name: c.name, programs: Object.keys(c.files) })), () => {
      for (const c of list) console.log(`${c.id}  ${c.name}  [${Object.keys(c.files).join(", ")}]`);
    });
  } else die("usage: wb change new \"<name>\" | wb change show <csId> | wb change list");
}

async function edit() {
  const prog = pos[1]?.toUpperCase() ?? die("usage: wb edit <PROGRAM> --change <csId|new> --find <text> --replace <text>");
  let find = str("find");
  let replace = str("replace");
  const jsonSrc = str("json");
  if (jsonSrc) {
    const raw = jsonSrc === "-" ? await new Promise<string>((res) => { let s = ""; process.stdin.on("data", (d) => (s += d)); process.stdin.on("end", () => res(s)); }) : await readFile(jsonSrc, "utf8");
    const j = JSON.parse(raw) as { find?: string; replace?: string };
    find = j.find; replace = j.replace;
  } else { find = find && unesc(find); replace = replace !== undefined ? unesc(replace) : undefined; }
  if (!find || replace === undefined) die("--find and --replace (or --json) are required");
  const csArg = str("change") ?? die("--change <csId|new> is required (edits only ever go into change sets)");
  const cs = csArg === "new" ? await createChange(`Droid: ${prog}`, str("why") ?? "") : await call<ChangeSet>(`/changes/${csArg}`);
  const current = cs.files[prog] ?? (await prodSource(prog));
  const count = current.split(find).length - 1;
  if (count !== 1) die(`the --find snippet appears ${count} times in ${prog}; copy a longer, exact snippet from wb read`);
  const next = current.replace(find, replace);
  for (const [i, l] of next.split(/\r?\n/).entries()) if (l.length > 80) console.error(`WARN line ${i + 1} is ${l.length} columns; fixed-format COBOL code must stay in columns 8-72`);
  await call<ChangeSet>(`/changes/${cs.id}`, { method: "PUT", body: JSON.stringify({ files: { ...cs.files, [prog]: next } }) });
  const comp = await call<{ ok: boolean; listing: string }>("/compile", { method: "POST", body: JSON.stringify({ program: prog, source: next }) });
  out({ changeSetId: cs.id, program: prog, compiles: comp.ok, listing: comp.ok ? undefined : comp.listing.slice(-1500) }, () => {
    console.log(`Saved ${prog} to change set ${cs.id} "${cs.name}" (production unchanged)`);
    console.log(comp.ok ? "COMPILE OK" : `COMPILE FAILED\n${comp.listing.split("\n").filter((l) => /error|warning/i.test(l)).slice(-20).join("\n") || comp.listing.slice(-1500)}`);
    console.log(`Next: wb run <suite> --change ${cs.id}`);
  });
}

async function run() {
  const suite = await findSuite(pos[1] ?? die("usage: wb run <suiteId|name> [--change <csId>] [--only <caseId,caseId>]"));
  const changeSetId = str("change");
  const caseIds = str("only")?.split(",").filter(Boolean);
  const jobOf = Object.fromEntries(suite.cases.map((c) => [c.id, c.job]));
  if (!asJson) console.log(`RUN SUITE ${suite.name}${changeSetId ? ` against change set ${changeSetId}` : " (production only, baseline)"}`);
  const res = await fetch(api(`/suites/${suite.id}/run`), { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ changeSetId, caseIds }) })
    .catch((e) => die(`cannot reach the workbench at ${BASE} (${(e as Error).message})`));
  if (!res.ok || !res.body) die(`suite run failed to start (${res.status})`);
  const reader = res.body.getReader();
  const dec = new TextDecoder();
  let buf = "";
  let result: SuiteRun | null = null;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    let i;
    while ((i = buf.indexOf("\n\n")) >= 0) {
      const chunk = buf.slice(0, i); buf = buf.slice(i + 2);
      const ev = chunk.match(/^event: (.*)$/m)?.[1];
      const data = JSON.parse(chunk.match(/^data: (.*)$/m)?.[1] ?? "{}");
      if (ev === "progress" && !asJson) {
        if (data.type === "stage") console.log(`  ${data.text}`);
        else if (data.type === "case") console.log(`    ${jobOf[data.caseId] ?? data.caseId} ${data.side} ${data.retcode}`);
        else if (data.type === "case.done") console.log(`    ${jobOf[data.caseId] ?? data.caseId} → ${String(data.status).toUpperCase()}${data.diffs ? ` (${data.diffs} data set diffs)` : ""}`);
      } else if (ev === "result") result = data;
      else if (ev === "error") die(data.error);
    }
  }
  if (!result) die("the run ended without a result");
  const s = compactRun(result);
  out(s, () => {
    console.log("");
    console.log(`VERDICT: ${s.status.toUpperCase()}  ${s.counts.pass}/${s.cases.length} jobs  PROD untouched: ${s.prodUntouched ? "yes" : "no"}`);
    console.log(`run ${s.runId} · suite ${s.suiteId} · ${s.change}${s.changedPrograms.length ? ` (${s.changedPrograms.join(", ")})` : ""}`);
    for (const c of s.compileErrors) console.log(`COMPILE FAILED ${c.program}\n${c.listing}`);
    for (const c of s.cases) {
      console.log(`\n[${c.status.toUpperCase()}] ${c.job}  RC ${c.retcode}${c.message ? `  ${c.message}` : ""}${c.sysoutDiffers ? "  (SYSOUT differs)" : ""}`);
      for (const d of c.datasets) {
        if (!d.changed && !d.added && !d.removed) continue;
        const cls = Object.entries(d.classes ?? {}).map(([k, v]) => `${k}=${v}`).join(" ");
        console.log(`  ${d.dsn}${d.layout ? ` (${d.layout})` : ""}: ${d.changed} changed, ${d.added} added, ${d.removed} removed of ${d.of}${cls ? `  [${cls}]` : ""}`);
        for (const ex of d.examples) console.log(`    key ${ex.key ?? "?"}: ${ex.fields.join("; ")}`);
      }
      if (c.sysoutExamples.length) console.log(`  SYSOUT (expected → actual):\n${c.sysoutExamples.map((l) => `    ${l}`).join("\n")}`);
    }
    console.log(`\nDetails: ${BASE}/app/${PROJECT}/suites/${s.suiteId}?run=${s.runId}`);
  });
  process.exitCode = s.status === "pass" ? 0 : 2;
}

function help() {
  console.log(`wb: workbench CLI (project ${PROJECT}, ${BASE})

  wb status                          suites and where to start
  wb suites                          suites with their jobs and case ids
  wb programs                        program names (CB* batch, CO* online)
  wb read <PROG> [--change <cs>] [--from N --to M]
  wb change new "<name>"             create an empty change set
  wb change show <cs> | wb change list
  wb edit <PROG> --change <cs|new> --find <text> --replace <text>
        (\\n in args = newline; or --json <file|-> with {"find","replace"}); compiles after saving
  wb run <suite> [--change <cs>] [--only <caseId,...>]
        runs production and the change in isolated TEST regions and prints
        VERDICT: PASS|FAIL, per-job field-level data differences, PROD untouched
  --json  raw JSON output · --project <id>   (env: WORKBENCH_URL, WB_PROJECT)

Rules: edits only go into change sets; the verdict comes from wb run, never from a model.`);
}

const cmds: Record<string, () => Promise<void> | void> = { status, suites: suitesCmd, programs, read, change, edit, run, help };
const cmd = pos[0] ?? "help";
await (cmds[cmd] ?? (() => { help(); process.exitCode = 1; }))();
