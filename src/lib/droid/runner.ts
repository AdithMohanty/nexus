import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { getDoc, listDocs, newId, putDoc } from "../app/docs";
import { PROJECTS_DIR } from "../app/projects";

/**
 * Runs Factory's Droid CLI (`droid exec`) against the workbench, headless, and records every
 * step. The droid works only through the workbench CLI (scripts/wb.mts): it edits programs in
 * change sets, runs regression suites in TEST regions and reads the field-level diffs. It cannot
 * edit repository files (Edit/ApplyPatch/Create are removed), so production sources stay as-is.
 *
 * Model: Claude Haiku 5.5 through Vercel AI Gateway, using the gateway key the developer already
 * configured for Droid in ~/.factory/settings.json (copied into a private temp settings file).
 */

export type DroidEvent = { t: number; kind: "init" | "user" | "assistant" | "tool" | "result" | "done" | "error" | "stderr"; text: string; tool?: string; detail?: string; ok?: boolean };
export type DroidUsage = { input: number; output: number; cached: number; calls: number; costUSD: number; durationMs: number };
export type DroidRun = {
  id: string; projectId: string; task: string; model: string; auto: "low" | "medium";
  status: "running" | "done" | "error" | "stopped"; startedAt: string; endedAt?: string;
  events: DroidEvent[]; usage?: DroidUsage; finalText?: string; sessionId?: string; recording?: boolean;
  /** Droid Factory: the production line this run belongs to and its station on that line. */
  batchId?: string; role?: string;
};

/** Most droids that may run at once on this machine (the Droid Factory runs a line in parallel). */
export const MAX_PARALLEL_DROIDS = 4;

const GATEWAY_MODEL = "anthropic/claude-haiku-5.5";
const GATEWAY_ID = `custom:${GATEWAY_MODEL}-0`;
const FACTORY_FALLBACK = "claude-haiku-5-5";
export const DROID_MODEL_LABEL = `${GATEWAY_MODEL} · Vercel AI Gateway`;
const PRICE = { input: 0.1, output: 0.5 }; // USD per M tokens, AI Gateway list price

const running = new Map<string, ChildProcess>();
const docPath = (projectId: string, id: string) => `droid/${projectId}/${id}`;
const fixturesDir = (projectId: string) => join(PROJECTS_DIR, projectId, "droid-runs");

let availability: { ok: boolean; reason?: string } | null = null;
export async function droidAvailable() {
  if (process.env.VERCEL) return { ok: false, reason: "Droid runs on the developer machine. This deployment shows recorded runs." };
  if (process.env.DROID_ENABLED === "0") return { ok: false, reason: "Disabled with DROID_ENABLED=0." };
  if (!availability) {
    const r = spawnSync("droid", ["--version"], { encoding: "utf8", timeout: 10_000 });
    availability = r.status === 0 ? { ok: true } : { ok: false, reason: "The droid CLI is not installed (curl -fsSL https://app.factory.ai/cli | sh)." };
  }
  return availability;
}

/** Private, per-process settings file that adds Haiku 5.5 on AI Gateway using the developer's existing gateway key. */
/**
 * Gateway keys in Droid settings are often `${VAR}` references. The dev server may not have VAR
 * even though the developer's login shell does, so read it from there for the droid process only.
 */
function resolveEnvRef(apiKey: unknown): { env: Record<string, string>; missing?: string } {
  const name = String(apiKey ?? "").match(/^\$\{?([A-Z0-9_]+)\}?$/)?.[1];
  if (!name || process.env[name]) return { env: {} };
  const r = spawnSync(process.env.SHELL || "/bin/zsh", ["-lic", `printenv ${name}`], { encoding: "utf8", timeout: 10_000 });
  const value = r.status === 0 ? (r.stdout.trim().split("\n").pop() ?? "") : "";
  return value ? { env: { [name]: value } } : { env: {}, missing: name };
}

class GatewayKeyMissing extends Error {}

async function runtimeSettings(): Promise<{ file: string | null; model: string; env: Record<string, string> }> {
  try {
    const s = JSON.parse(await readFile(join(homedir(), ".factory", "settings.json"), "utf8")) as { customModels?: Record<string, unknown>[] };
    const gw = s.customModels?.find((m) => String(m.baseUrl ?? "").includes("ai-gateway.vercel.sh") && m.apiKey);
    if (!gw) return { file: null, model: FACTORY_FALLBACK, env: {} };
    const ref = resolveEnvRef(gw.apiKey);
    if (ref.missing) throw new GatewayKeyMissing(`Droid's AI Gateway key comes from $${ref.missing}, which is not set. Add it to .env.local or your shell profile.`);
    const file = join(tmpdir(), `workbench-droid-${process.pid}.json`);
    const entry = { ...gw, model: GATEWAY_MODEL, displayName: GATEWAY_MODEL, maxOutputTokens: 16_000 };
    await writeFile(file, JSON.stringify({ customModels: [entry] }), { mode: 0o600 });
    return { file, model: GATEWAY_ID, env: ref.env };
  } catch (e) {
    if (e instanceof GatewayKeyMissing) throw e;
    return { file: null, model: FACTORY_FALLBACK, env: {} };
  }
}

const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n)}…` : s);
const unescape = (s: string) => s.replace(/\\n/g, "\n").replace(/\\"/g, '"').replace(/\\\\/g, "\\");

/** Turn one stream-json line from `droid exec` into a compact event for the UI. */
function toEvent(line: string, t0: number, run: DroidRun): DroidEvent | null {
  let m: Record<string, unknown>;
  try { m = JSON.parse(line); } catch { return line.trim() ? { t: Date.now() - t0, kind: "stderr", text: clip(line.trim(), 400) } : null; }
  const t = Date.now() - t0;
  switch (m.type) {
    case "system":
      run.sessionId = String(m.session_id ?? "");
      return { t, kind: "init", text: `session ${String(m.session_id ?? "").slice(0, 8)} · ${(m.tools as unknown[] | undefined)?.length ?? 0} tools` };
    case "message":
      return m.role === "user" ? null : { t, kind: "assistant", text: String(m.text ?? "") };
    case "tool_call": {
      const p = (m.parameters ?? {}) as Record<string, unknown>;
      const script = typeof p.script === "string" ? p.script : "";
      const summary = script.match(/summary:\s*"((?:[^"\\]|\\.)*)"/)?.[1];
      const command = script.match(/command:\s*"((?:[^"\\]|\\.)*)"/)?.[1];
      const inner = script.match(/tools\.(\w+)\(/)?.[1];
      const tool = inner ?? String(m.toolName ?? m.toolId ?? "tool");
      const detail = command ? unescape(command) : script ? script : JSON.stringify(p);
      const fallback = (p.file_path ?? p.path ?? p.pattern ?? "") as string;
      return { t, kind: "tool", tool, text: summary ? unescape(summary) : fallback ? `${tool} ${fallback}` : tool, detail: clip(detail, 1200) };
    }
    case "tool_result":
      return { t, kind: "result", ok: !m.isError, text: clip(String(m.value ?? "").replace(/\n?\[Script completed[^\]]*\]\s*$/, "").trim(), 2400) };
    case "completion": {
      const u = (m.usage ?? {}) as Record<string, unknown> & Record<"input_tokens" | "output_tokens" | "cache_read_input_tokens" | "cache_creation_input_tokens", number>;
      const calls = Object.values((u.by_model ?? {}) as Record<string, { model_calls?: number }>).reduce((a, b) => a + (b.model_calls ?? 0), 0);
      const input = (u.input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0);
      run.usage = { input, output: u.output_tokens ?? 0, cached: u.cache_read_input_tokens ?? 0, calls, durationMs: Number(m.durationMs ?? 0),
        costUSD: run.model === GATEWAY_ID ? (input * PRICE.input + (u.cache_read_input_tokens ?? 0) * PRICE.input * 0.1 + (u.output_tokens ?? 0) * PRICE.output) / 1e6 : 0 };
      run.finalText = String(m.finalText ?? "");
      return { t, kind: "done", text: `completed in ${((Number(m.durationMs) || 0) / 1000).toFixed(1)}s · ${m.numTurns ?? "?"} turns` };
    }
    case "error":
      return { t, kind: "error", text: clip(String(m.message ?? m.error ?? JSON.stringify(m)), 800) };
    default:
      return typeof m.type === "string" && /error|fail/i.test(m.type) ? { t, kind: "error", text: clip(JSON.stringify(m), 800) } : null;
  }
}

export async function startDroid(opts: { projectId: string; task: string; auto: "low" | "medium"; workbenchUrl: string; batchId?: string; role?: string }): Promise<DroidRun> {
  const avail = await droidAvailable();
  if (!avail.ok) throw new Error(avail.reason);
  if (running.size >= MAX_PARALLEL_DROIDS) throw new Error(`${running.size} droids are already running (the limit is ${MAX_PARALLEL_DROIDS}). Stop one or wait for it to finish.`);
  const { file, model, env: extraEnv } = await runtimeSettings();
  const run: DroidRun = { id: newId("dr"), projectId: opts.projectId, task: opts.task, model, auto: opts.auto, status: "running", startedAt: new Date().toISOString(), events: [],
    ...(opts.batchId ? { batchId: opts.batchId, role: opts.role } : {}) };
  const prompt = [
    ...(opts.role ? [`You are the ${opts.role} droid on a Droid Factory line; other droids work in parallel in their own change sets, so touch only change sets you create or are given.`] : []),
    `Use the change-and-verify skill for project "${opts.projectId}".`,
    `Task: ${opts.task}`,
    `Work only through the workbench CLI (npm run -s wb -- ...). Never edit files under projects/. Report the final suite verdict exactly as the CLI prints it.`,
  ].join("\n");
  const args = ["exec", ...(file ? ["--settings", file] : []), "-o", "stream-json", "-m", model, "--auto", opts.auto, "--no-cloud-sync",
    "--remove-tools", "Edit,ApplyPatch,Create", "--cwd", process.cwd(), prompt];
  const child = spawn("droid", args, { cwd: process.cwd(), env: { ...process.env, ...extraEnv, WORKBENCH_URL: opts.workbenchUrl, WB_PROJECT: opts.projectId }, stdio: ["ignore", "pipe", "pipe"] });
  running.set(run.id, child);
  const t0 = Date.now();
  let dirty = true;
  const flush = async () => { if (dirty) { dirty = false; await putDoc(docPath(run.projectId, run.id), run).catch(() => { dirty = true; }); } };
  const timer = setInterval(flush, 800);
  run.events.push({ t: 0, kind: "user", text: opts.task });
  const onData = (kind: "out" | "err") => {
    let buf = "";
    return (chunk: Buffer) => {
      buf += chunk.toString("utf8");
      let i;
      while ((i = buf.indexOf("\n")) >= 0) {
        const line = buf.slice(0, i); buf = buf.slice(i + 1);
        const ev = kind === "out" ? toEvent(line, t0, run) : line.trim() ? { t: Date.now() - t0, kind: "stderr" as const, text: clip(line.trim(), 400) } : null;
        if (ev) { run.events.push(ev); dirty = true; }
      }
    };
  };
  child.stdout!.on("data", onData("out"));
  child.stderr!.on("data", onData("err"));
  child.on("close", async (code, signal) => {
    running.delete(run.id);
    clearInterval(timer);
    if (run.status === "running") run.status = code === 0 ? "done" : "error";
    if (run.status === "error") run.events.push({ t: Date.now() - t0, kind: "error", text: `droid exited with ${signal ?? `code ${code}`}` });
    run.endedAt = new Date().toISOString();
    dirty = true;
    await flush();
  });
  child.on("error", (e) => { run.status = "error"; run.events.push({ t: Date.now() - t0, kind: "error", text: e.message }); dirty = true; });
  await flush();
  return run;
}

export async function stopDroid(projectId: string, id: string) {
  const p = running.get(id);
  if (!p) return false;
  const run = await getDoc<DroidRun>(docPath(projectId, id));
  if (run) { run.status = "stopped"; await putDoc(docPath(projectId, id), run); }
  p.kill("SIGTERM");
  return true;
}

async function fixtures(projectId: string): Promise<DroidRun[]> {
  const dir = fixturesDir(projectId);
  const out: DroidRun[] = [];
  for (const f of await readdir(dir).catch(() => [])) if (f.endsWith(".json")) { try { out.push({ ...JSON.parse(await readFile(join(dir, f), "utf8")), recording: true }); } catch { /* skip */ } }
  return out;
}

export async function getDroidRun(projectId: string, id: string): Promise<DroidRun | null> {
  return (await getDoc<DroidRun>(docPath(projectId, id))) ?? (await fixtures(projectId)).find((r) => r.id === id) ?? null;
}

export async function listDroidRuns(projectId: string) {
  const live = await listDocs<DroidRun>(`droid/${projectId}`);
  const rec = await fixtures(projectId);
  const all = [...live.filter((r) => !rec.some((x) => x.id === r.id)), ...rec];
  return all.sort((a, b) => b.startedAt.localeCompare(a.startedAt)).map(({ events, ...r }) => ({ ...r, steps: events.filter((e) => e.kind === "tool").length }));
}

/** Save a finished run into the repository so deployments (where droid cannot run) can replay it. */
export async function saveRecording(projectId: string, id: string) {
  if (process.env.VERCEL) throw new Error("Recordings are saved from the developer machine.");
  const run = await getDoc<DroidRun>(docPath(projectId, id));
  if (!run || run.status === "running") throw new Error("Only finished runs can be recorded.");
  await mkdir(fixturesDir(projectId), { recursive: true });
  await writeFile(join(fixturesDir(projectId), `${run.id}.json`), JSON.stringify({ ...run, recording: undefined }, null, 1));
  return { path: `projects/${projectId}/droid-runs/${run.id}.json` };
}
