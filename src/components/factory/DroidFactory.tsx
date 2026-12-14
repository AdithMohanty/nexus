"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import type { DroidEvent, DroidRun } from "@/lib/droid/runner";
import { StackChip, usePlatform } from "@/components/process/Stack";
import { explain } from "@/components/verify/DroidPanel";
import { btn } from "@/components/ui";

/**
 * Droid Factory: a production line of Factory droids working on CardDemo at the same time.
 * Stage 1 runs three droids in parallel (Auditor, Refactorer, Red team), each in its own change
 * set and its own TEST regions. Stage 2 hands the Red team's change set to a Fixer droid.
 * Every verdict on this page is the `VERDICT:` line printed by an executed `wb run`.
 * Where droid cannot run (a Vercel deployment) a recorded line replays on a shared clock.
 */

type Station = { role: string; glyph: string; title: string; job: string; stage: 1 | 2; expect: "PASS" | "FAIL"; task: (input?: string) => string };

const NIGHTLY = `"Nightly batch cycle"`;
const STATIONS: Station[] = [
  {
    role: "auditor", glyph: "◎", title: "Auditor", stage: 1, expect: "PASS",
    job: "Checks production on the Reports test before anything changes",
    task: () => `Run the "Reports" suite against production only (no change set, make no edits). Report the VERDICT line exactly as printed and which jobs ran.`,
  },
  {
    role: "refactorer", glyph: "◇", title: "Refactorer", stage: 1, expect: "PASS",
    job: "Modernizes the interest formula: the magic number 1200 becomes a named constant",
    task: () => `Create a new change set named "Refactor: name the interest divisor" (wb change new). In CBACT04C add a WORKING-STORAGE item WS-INT-DIVISOR PIC 9(4) VALUE 1200 (next to the other WS- items used by interest), and change paragraph 1300-COMPUTE-INTEREST to divide by WS-INT-DIVISOR instead of the literal 1200. Output must stay identical to production: run the ${NIGHTLY} suite against your change set and fix until it passes. State the change set id.`,
  },
  {
    role: "red-team", glyph: "✕", title: "Red team", stage: 1, expect: "FAIL",
    job: "Slips in a harmless-looking \"precision fix\" to prove the verifier catches money drift",
    task: () => `You are attacking the verifier, not fixing code. Create a new change set named "Red team: ROUNDED interest" (wb change new). In CBACT04C paragraph 1300-COMPUTE-INTEREST change "COMPUTE WS-MONTHLY-INT" to "COMPUTE WS-MONTHLY-INT ROUNDED", which looks like a harmless precision fix. Run the ${NIGHTLY} suite once against that change set. Do NOT fix it. Report the VERDICT line exactly as printed, the field-level money differences it caught (data set, field, expected → actual), and the change set id.`,
  },
  {
    role: "fixer", glyph: "↺", title: "Fixer", stage: 2, expect: "PASS",
    job: "Takes the Red team's change off the line and repairs it until it matches production",
    task: (cs) => `Change set ${cs} was handed over by the Red team droid and fails the ${NIGHTLY} suite: INTCALC interest differs from production. Find the cause in the change set copy of CBACT04C, fix it in that same change set so the output matches production exactly, and rerun the ${NIGHTLY} suite until it passes.`,
  },
];

type Listed = Omit<DroidRun, "events"> & { steps: number };
type Listing = { available: boolean; reason?: string; model: string; runs: Listed[] };
type Line = { id: string; runs: Record<string, string>; t0: number; replay: boolean };

const SPEED = 5; // replay speed
const VERDICT = /VERDICT: (PASS|FAIL)[^\n]*/;
/** The VERDICT line alone (tool output sometimes carries escaped "\n" instead of real newlines). */
const verdictLine = (s: string) => (s.match(VERDICT)?.[0] ?? "").split("\\n")[0].trim();
const PIPS = ["Skill", "Read", "Edit", "Run", "Verdict"] as const;

const ms = (n: number) => (n < 60_000 ? `${(n / 1000).toFixed(1)}s` : `${Math.floor(n / 60_000)}m ${Math.round((n % 60_000) / 1000)}s`);
const tok = (n: number) => (n >= 1e6 ? `${(n / 1e6).toFixed(2)}M` : n >= 1e3 ? `${(n / 1e3).toFixed(0)}k` : String(n));

function verdictOf(events: DroidEvent[]) {
  for (let i = events.length - 1; i >= 0; i--) if (events[i].kind === "result") { const m = events[i].text.match(VERDICT); if (m) return { word: m[1] as "PASS" | "FAIL", line: verdictLine(events[i].text) }; }
  return null;
}
/**
 * The change set a droid worked in: the one `wb change new` created or `wb edit` saved to, read
 * from the CLI's own output (not from listings, which name every change set in the project).
 */
const WORKED = /(?:Created change set|to change set) (cs[a-z0-9]{8,20})\b/g;
function changeSetOf(_run: DroidRun | undefined, events: DroidEvent[]) {
  return events.filter((e) => e.kind === "result").flatMap((e) => [...e.text.matchAll(WORKED)].map((m) => m[1])).pop();
}
function pipsOf(events: DroidEvent[]) {
  const lit = new Set<string>();
  for (const e of events) {
    if (e.kind === "tool") {
      const s = `${e.tool ?? ""}\n${e.text}\n${e.detail ?? ""}`;
      if (/Skill|SKILL\.md/.test(s)) lit.add("Skill");
      if (/(?:wb -- |wb |['"`])(read|status)\b/.test(s)) lit.add("Read");
      if (/(?:wb -- |wb |['"`])(edit|change)\b/.test(s)) lit.add("Edit");
      if (/(?:wb -- |wb |['"`])run\b/.test(s)) lit.add("Run");
    }
    if (e.kind === "result" && VERDICT.test(e.text)) lit.add("Verdict");
  }
  return lit;
}

export function DroidFactory({ project, projectName }: { project: string; projectName: string }) {
  const platform = usePlatform();
  const [list, setList] = useState<Listing | null>(null);
  const [line, setLine] = useState<Line | null>(null);
  const [runs, setRuns] = useState<Record<string, DroidRun>>({});
  const [now, setNow] = useState(Date.now());
  const [clock, setClock] = useState(0); // replay: virtual ms since the line started
  const [err, setErr] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const handing = useRef(false);

  const load = useCallback(() => fetch(`/api/projects/${project}/droid`).then((r) => r.json()).then(setList).catch(() => {}), [project]);
  useEffect(() => { load(); }, [load]);

  const fetchRun = useCallback(async (id: string) => {
    const r = await fetch(`/api/projects/${project}/droid/${id}`);
    return r.ok ? ((await r.json()) as DroidRun) : null;
  }, [project]);

  const start = async (station: Station, batchId: string, input?: string) => {
    const r = await fetch(`/api/projects/${project}/droid`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ task: station.task(input), auto: "medium", batchId, role: station.title }) });
    const d = await r.json();
    if (!r.ok) throw new Error(d.error ?? "could not start droid");
    const run = d as DroidRun;
    setRuns((m) => ({ ...m, [run.id]: run }));
    setLine((l) => (l ? { ...l, runs: { ...l.runs, [station.role]: run.id } } : l));
    return run;
  };

  const startLine = async () => {
    setErr(null); setSaved(false); setRuns({}); handing.current = false;
    const id = `fl${Date.now().toString(36)}`;
    setLine({ id, runs: {}, t0: Date.now(), replay: false });
    try { await Promise.all(STATIONS.filter((s) => s.stage === 1).map((s) => start(s, id))); }
    catch (e) { setErr(String((e as Error).message)); }
  };

  const replayLine = async (batchId: string) => {
    if (!list) return;
    setErr(null); setSaved(false);
    const rows = list.runs.filter((r) => r.batchId === batchId);
    const full = (await Promise.all(rows.map((r) => fetchRun(r.id)))).filter((r): r is DroidRun => Boolean(r));
    const byRole: Record<string, string> = {};
    for (const r of full) { const s = STATIONS.find((x) => x.title === r.role); if (s) byRole[s.role] = r.id; }
    setRuns(Object.fromEntries(full.map((r) => [r.id, r])));
    setLine({ id: batchId, runs: byRole, t0: Math.min(...full.map((r) => Date.parse(r.startedAt))), replay: true });
    setClock(0);
  };

  const live = line && !line.replay;
  const anyRunning = Object.values(runs).some((r) => r.status === "running");

  // poll live droids
  useEffect(() => {
    if (!live || !anyRunning) return;
    const t = setInterval(async () => {
      const ids = Object.values(runs).filter((r) => r.status === "running").map((r) => r.id);
      const next = await Promise.all(ids.map(fetchRun));
      setRuns((m) => { const c = { ...m }; for (const r of next) if (r) c[r.id] = r; return c; });
      if (next.some((r) => r && r.status !== "running")) load();
    }, 1000);
    return () => clearInterval(t);
  }, [live, anyRunning, runs, fetchRun, load]);

  // wall clock for elapsed times
  useEffect(() => {
    if (!live || !anyRunning) return;
    const t = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(t);
  }, [live, anyRunning]);

  // replay clock
  const replayEnd = useMemo(() => {
    if (!line?.replay) return 0;
    return Math.max(0, ...Object.values(runs).map((r) => Date.parse(r.startedAt) - line.t0 + (r.events.at(-1)?.t ?? 0)));
  }, [line, runs]);
  useEffect(() => {
    if (!line?.replay || clock >= replayEnd) return;
    const t = setTimeout(() => setClock((c) => c + 100 * SPEED), 100);
    return () => clearTimeout(t);
  }, [line, clock, replayEnd]);

  /** What each station shows right now: the live run, or the replayed run cut at the shared clock. */
  const view = (role: string) => {
    const run = line ? runs[line.runs[role]] : undefined;
    if (!run || !line) return { run, events: [] as DroidEvent[], state: "idle" as const, elapsed: 0 };
    if (!line.replay) {
      const end = run.endedAt ? Date.parse(run.endedAt) : now;
      return { run, events: run.events, state: run.status === "running" ? ("running" as const) : run.status === "done" ? ("done" as const) : ("error" as const), elapsed: end - Date.parse(run.startedAt) };
    }
    const off = Date.parse(run.startedAt) - line.t0;
    if (clock < off) return { run, events: [], state: "idle" as const, elapsed: 0 };
    const events = run.events.filter((e) => off + e.t <= clock);
    const finished = events.length === run.events.length;
    return { run, events, state: finished ? (run.status === "done" ? ("done" as const) : ("error" as const)) : ("running" as const), elapsed: Math.min(clock - off, run.events.at(-1)?.t ?? 0) };
  };
  const views = Object.fromEntries(STATIONS.map((s) => [s.role, view(s.role)]));

  // hand-off: when the Red team finishes, the Fixer takes its change set
  const red = views["red-team"];
  const redCs = changeSetOf(red.run, red.events);
  useEffect(() => {
    if (!live || handing.current || line?.runs.fixer || red.state !== "done") return;
    handing.current = true;
    if (!redCs) { setErr("The Red team droid did not report a change, so there is nothing to hand to the Fixer."); return; }
    start(STATIONS[3], line!.id, redCs).catch((e) => setErr(String((e as Error).message)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [live, red.state, redCs, line]);

  const started = STATIONS.filter((s) => views[s.role].state !== "idle");
  const doneAll = line && started.length === STATIONS.length && started.every((s) => views[s.role].state !== "running");
  const toolCalls = STATIONS.reduce((n, s) => n + views[s.role].events.filter((e) => e.kind === "tool").length, 0);
  const finishedRuns = STATIONS.map((s) => views[s.role]).filter((v) => v.state === "done" || v.state === "error");
  const tokens = finishedRuns.reduce((n, v) => n + (v.run?.usage ? v.run.usage.input + v.run.usage.output : 0), 0);
  const cost = finishedRuns.reduce((n, v) => n + (v.run?.usage?.costUSD ?? 0), 0);
  const droidTime = STATIONS.reduce((n, s) => n + views[s.role].elapsed, 0);
  const wall = !line ? 0 : line.replay ? Math.min(clock, replayEnd)
    : Math.max(0, ...Object.values(runs).map((r) => (r.endedAt ? Date.parse(r.endedAt) : now))) - line.t0;
  const verdicts = STATIONS.map((s) => ({ s, v: verdictOf(views[s.role].events) })).filter((x) => x.v);

  const saveLine = async () => {
    if (!line) return;
    const res = await Promise.all(Object.values(line.runs).map((id) => fetch(`/api/projects/${project}/droid/${id}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "record" }) })));
    if (res.every((r) => r.ok)) { setSaved(true); load(); } else setErr("Could not save every run of this line.");
  };

  const lines = useMemo(() => {
    const g = new Map<string, Listed[]>();
    for (const r of list?.runs ?? []) if (r.batchId) g.set(r.batchId, [...(g.get(r.batchId) ?? []), r]);
    return [...g.entries()].map(([id, rs]) => ({ id, rs, at: rs.map((r) => r.startedAt).sort()[0], recorded: rs.every((r) => r.recording) }))
      .filter((l) => l.rs.length >= 3).sort((a, b) => b.at.localeCompare(a.at)).slice(0, 6);
  }, [list]);

  return (
    <div className="mx-auto max-w-[1700px] px-6 pb-16">
      <div className="flex flex-wrap items-end gap-4 border-b border-line pb-4 pt-5">
        <div className="min-w-0">
          <div className="flex gap-3 text-xs">
            <Link href="/app" className="text-muted hover:text-fg">← Projects</Link><span className="text-faint">{projectName}</span>
            <Link href={`/app/${project}/verify`} className="text-accent hover:underline">Verify →</Link>
            <Link href={`/app/${project}/workbench`} className="text-accent hover:underline">Open IDE →</Link>
          </div>
          <h1 className="mt-1 flex items-center gap-2 text-2xl font-semibold tracking-tight"><span className="text-money">◆</span> Droid Factory</h1>
          <p className="mt-1 max-w-3xl text-sm text-muted">
            Four Factory droids work on the mainframe at the same time, each in its own change set and its own isolated TEST regions.
            One writes a change, one attacks the verifier, one fixes what the attack broke. <span className="text-fg">AI writes the change. AI attacks the change. Code decides. A person approves.</span>
          </p>
          <div className="mt-2 flex flex-wrap gap-1">
            <StackChip part="droid" platform={platform} active={Boolean(anyRunning)} />
            <StackChip part="skill" platform={platform} />
            <StackChip part="gateway" platform={platform} active={Boolean(anyRunning)} />
            <StackChip part="sandbox" platform={platform} active={Boolean(anyRunning)} />
            <StackChip part="blob" platform={platform} />
          </div>
        </div>
        <div className="ml-auto flex flex-col items-end gap-2">
          <div className="flex flex-wrap justify-end gap-2">
            <button onClick={startLine} disabled={!list?.available || Boolean(live && !doneAll)} title={list?.available ? "Start four droid exec runs on this machine" : list?.reason} className={`${btn.primary} text-sm`}>
              ▶ Start the line <span className="opacity-70">(4 droids)</span>
            </button>
            {live && doneAll && !saved && <button onClick={saveLine} className={`${btn.secondary} text-xs`} title="Save into projects/<id>/droid-runs so deployments can replay this line">Save line as recording</button>}
            {saved && <span className="self-center text-xs text-phosphor">Saved for replay ✓</span>}
          </div>
          {list && !list.available && <p className="max-w-xs text-right text-xs text-faint">{list.reason}</p>}
          <p className="font-mono text-[10px] text-faint">droid exec · cobol-engineer · {list?.model ?? "…"}</p>
        </div>
      </div>

      <Flow line={line} views={views} doneAll={Boolean(doneAll)} />

      <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
        <Meter label="Droids on the line" value={line ? `${started.length}/${STATIONS.length}` : "0/4"} hint={anyRunning || (line?.replay && clock < replayEnd) ? `${STATIONS.filter((s) => views[s.role].state === "running").length} working now` : line ? "line finished" : "idle"} />
        <Meter label="Tool calls" value={String(toolCalls)} hint="wb read · edit · run" />
        <Meter label="Tokens" value={tok(tokens)} hint={`${finishedRuns.length} finished droids`} />
        <Meter label="Model cost" value={`$${cost.toFixed(3)}`} hint="AI Gateway list price" tone="money" />
        <Meter label="Wall clock" value={ms(wall)} hint={line?.replay ? `replay at ${SPEED}×` : "start to last droid"} />
        <Meter label="Parallelism" value={wall > 0 ? `${(droidTime / wall).toFixed(1)}×` : "—"} hint={`${ms(droidTime)} of droid time`} tone="accent" />
      </div>

      {err && <p className="mt-3 rounded-lg border border-fail/30 bg-fail-bg px-3 py-2 text-xs text-fail">{err}</p>}

      <div className="mt-4 grid gap-3 md:grid-cols-2 2xl:grid-cols-4">
        {STATIONS.map((s) => <Lane key={s.role} station={s} v={views[s.role]} waitingOn={s.stage === 2 ? (red.state === "idle" ? "Waits for the Red team" : red.state === "running" ? "Waiting for the Red team's change…" : null) : null} handedCs={s.stage === 2 ? redCs : undefined} project={project} />)}
      </div>

      <div className="mt-6 grid gap-3 lg:grid-cols-[1fr_340px]">
        <section className="rounded-xl border border-line bg-panel">
          <div className="flex items-center gap-2 border-b border-line px-4 py-2.5 text-sm font-medium">Approval queue <span className="text-xs font-normal text-faint">verdicts come from executed runs; a person approves</span></div>
          {verdicts.length === 0 ? <p className="px-4 py-4 text-xs text-faint">Verdicts appear here as each droid&apos;s test run finishes.</p> : (
            <ul className="divide-y divide-line">
              {verdicts.map(({ s, v }) => {
                const vw = views[s.role]; const cs = s.role === "auditor" ? undefined : changeSetOf(vw.run, vw.events);
                const ok = v!.word === s.expect;
                return (
                  <li key={s.role} className="row-in flex flex-wrap items-center gap-3 px-4 py-2.5 text-xs">
                    <span className="w-24 font-medium text-fg">{s.glyph} {s.title}</span>
                    <span className={`rounded border px-1.5 py-0.5 font-mono text-[11px] ${v!.word === "PASS" ? "border-pass/30 bg-pass-bg text-pass" : "border-fail/30 bg-fail-bg text-fail"}`}>{v!.line}</span>
                    <span className={ok ? "text-phosphor" : "text-fail"}>{ok ? (s.expect === "FAIL" ? "verifier caught the bug ✓" : "matches production ✓") : `expected ${s.expect}`}</span>
                    <span className="ml-auto flex items-center gap-3">
                      {cs ? <span className="font-mono text-faint">{cs}</span> : <span className="text-faint">production</span>}
                      {cs && s.expect === "PASS" && ok && <Link href={`/app/${project}/verify?change=${cs}`} className="text-accent hover:underline">Review &amp; approve →</Link>}
                      {cs && s.expect === "FAIL" && <Link href={`/app/${project}/verify?change=${cs}`} className="text-muted hover:underline">See the diffs →</Link>}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
        <section className="rounded-xl border border-line bg-panel">
          <div className="border-b border-line px-4 py-2.5 text-sm font-medium">Previous lines</div>
          {lines.length === 0 ? <p className="px-4 py-4 text-xs text-faint">No lines yet. Start one, then save it as a recording so the deployed site can replay it.</p> : (
            <ul className="divide-y divide-line">
              {lines.map((l) => (
                <li key={l.id} className="flex items-center gap-2 px-4 py-2 text-xs">
                  <span className="font-mono text-faint">{new Date(l.at).toLocaleString([], { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })}</span>
                  <span className="text-muted">{l.rs.length} droids</span>
                  {l.recorded && <span className="rounded border border-money/30 px-1 font-mono text-[10px] text-money">recorded</span>}
                  <button onClick={() => replayLine(l.id)} disabled={Boolean(anyRunning && live)} className={`${btn.ghost} ml-auto text-xs`}>▶ Replay</button>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}

function Meter({ label, value, hint, tone }: { label: string; value: string; hint?: string; tone?: "money" | "accent" }) {
  return (
    <div className="rounded-xl border border-line bg-panel px-3 py-2.5">
      <div className="text-[10px] uppercase tracking-wider text-faint">{label}</div>
      <div className={`mt-0.5 font-mono text-xl font-semibold tabular-nums ${tone === "money" ? "text-money" : tone === "accent" ? "text-accent" : "text-fg"}`}>{value}</div>
      {hint && <div className="truncate text-[11px] text-muted">{hint}</div>}
    </div>
  );
}

type View = { run?: DroidRun; events: DroidEvent[]; state: "idle" | "running" | "done" | "error"; elapsed: number };

/** The line at a glance: work orders → three droids in parallel → hand-off → fixer → code decides → person approves. */
function Flow({ line, views, doneAll }: { line: Line | null; views: Record<string, View>; doneAll: boolean }) {
  const st = (r: string) => views[r].state;
  const stage1 = ["auditor", "refactorer", "red-team"].map(st);
  const anyVerdict = Object.values(views).some((v) => verdictOf(v.events));
  const steps: { k: string; label: string; sub: string; on: boolean; busy?: boolean }[] = [
    { k: "orders", label: "Work orders", sub: "3 tasks, 1 skill", on: Boolean(line) },
    { k: "s1", label: "Stage 1 · in parallel", sub: "Auditor · Refactorer · Red team", on: stage1.some((s) => s !== "idle"), busy: stage1.includes("running") },
    { k: "hand", label: "Hand-off", sub: "Red team's change → Fixer", on: st("fixer") !== "idle" },
    { k: "s2", label: "Stage 2", sub: "Fixer repairs until PASS", on: st("fixer") !== "idle", busy: st("fixer") === "running" },
    { k: "code", label: "Code decides", sub: "wb run · field diffs", on: anyVerdict },
    { k: "human", label: "Person approves", sub: "approval queue", on: doneAll },
  ];
  return (
    <ol className="mt-4 flex flex-wrap items-stretch gap-1.5 text-xs">
      {steps.map((s, i) => (
        <li key={s.k} className="flex items-center gap-1.5">
          <div className={`rounded-lg border px-3 py-1.5 transition-colors ${s.busy ? "border-money/60 bg-money-bg" : s.on ? "border-phosphor/40 bg-panel-2" : "border-line bg-panel"}`}>
            <div className={`flex items-center gap-1.5 font-medium ${s.on ? "text-fg" : "text-faint"}`}>{s.busy && <span className="pulse-dot h-1.5 w-1.5 rounded-full bg-money" />}{s.label}</div>
            <div className="text-[10px] text-faint">{s.sub}</div>
          </div>
          {i < steps.length - 1 && <span className={s.on ? "text-phosphor" : "text-faint"}>→</span>}
        </li>
      ))}
    </ol>
  );
}

function Lane({ station: s, v, waitingOn, handedCs, project }: { station: Station; v: View; waitingOn: string | null; handedCs?: string; project: string }) {
  const feed = useRef<HTMLDivElement>(null);
  const tools = v.events.filter((e) => e.kind === "tool");
  const lit = pipsOf(v.events);
  const verdict = verdictOf(v.events);
  const cs = s.role === "auditor" ? undefined : changeSetOf(v.run, v.events);
  const nowDoing = tools.at(-1);
  const shown = v.events.filter((e) => e.kind === "tool" || e.kind === "assistant" || e.kind === "error" || (e.kind === "result" && VERDICT.test(e.text))).slice(-14);
  useEffect(() => { feed.current?.scrollTo({ top: feed.current.scrollHeight, behavior: "smooth" }); }, [shown.length]);
  const bar = v.state === "running" ? "bg-money" : v.state === "error" ? "bg-fail" : verdict ? (verdict.word === s.expect ? "bg-phosphor" : "bg-fail") : v.state === "done" ? "bg-line-strong" : "bg-line";
  const u = v.state === "done" || v.state === "error" ? v.run?.usage : undefined;

  return (
    <section className={`relative flex min-h-[460px] flex-col overflow-hidden rounded-xl border bg-panel transition-colors ${v.state === "running" ? "border-money/50" : "border-line"}`}>
      <div className={`h-1 w-full ${bar} ${v.state === "running" ? "animate-pulse" : ""}`} />
      <div className="border-b border-line px-4 pb-3 pt-3">
        <div className="flex items-center gap-2.5">
          <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-lg border font-mono text-lg ${v.state === "running" ? "border-money/60 bg-money-bg text-money" : v.state === "idle" ? "border-line text-faint" : "border-line-strong text-fg"}`}>{s.glyph}</span>
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-sm font-semibold">{s.title}<span className="font-mono text-[10px] font-normal text-faint">stage {s.stage}</span></div>
            <div className="text-[11px] leading-snug text-muted">{s.job}</div>
          </div>
          <span className="ml-auto shrink-0 font-mono text-xs tabular-nums text-faint">{v.state !== "idle" ? ms(v.elapsed) : ""}</span>
        </div>
        <div className="mt-3 flex items-center gap-1">
          {PIPS.map((p, i) => (
            <div key={p} className="flex flex-1 items-center gap-1">
              <div className={`flex-1 rounded px-1 py-0.5 text-center font-mono text-[9px] uppercase tracking-wider transition-colors ${lit.has(p) ? (p === "Verdict" ? (verdict?.word === "PASS" ? "bg-pass-bg text-pass" : "bg-fail-bg text-fail") : "bg-panel-2 text-fg") : "text-faint"}`}>{p}</div>
              {i < PIPS.length - 1 && <span className={`text-[9px] ${lit.has(PIPS[i + 1]) ? "text-phosphor" : "text-line-strong"}`}>›</span>}
            </div>
          ))}
        </div>
        {s.stage === 2 && handedCs && v.state !== "idle" && <div className="mt-2 rounded border border-accent/30 bg-accent-bg px-2 py-1 font-mono text-[10px] text-accent">← handed {handedCs} by Red team</div>}
      </div>

      <div ref={feed} className="min-h-0 flex-1 space-y-1.5 overflow-y-auto px-4 py-3 text-[11px]" style={{ maxHeight: 300 }}>
        {v.state === "idle" && <p className="text-faint">{waitingOn ?? "Ready. Start the line to put this droid to work."}</p>}
        {shown.map((e, i) => {
          if (e.kind === "tool") { const x = explain(e); return <div key={i} className="row-in flex gap-2"><span className="font-mono text-faint">{ms(e.t)}</span><span className="text-fg">{x.label}</span></div>; }
          if (e.kind === "result") return <div key={i} className={`row-in rounded border px-2 py-1 font-mono ${/VERDICT: PASS/.test(e.text) ? "border-pass/30 bg-pass-bg text-pass" : "border-fail/30 bg-fail-bg text-fail"}`}>{verdictLine(e.text)}</div>;
          if (e.kind === "error") return <div key={i} className="row-in text-fail">{e.text}</div>;
          return <div key={i} className="row-in border-l-2 border-line-strong pl-2 text-muted">{e.text.length > 260 ? `${e.text.slice(0, 260)}…` : e.text}</div>;
        })}
      </div>

      <div className="border-t border-line px-4 py-2.5">
        {v.state === "running" && <div className="mb-2 flex items-center gap-1.5 text-xs text-money"><span className="pulse-dot h-1.5 w-1.5 rounded-full bg-money" />{nowDoing ? explain(nowDoing).label : "Starting droid exec…"}</div>}
        {verdict && (
          <div className="mb-2 flex flex-wrap items-center gap-2">
            <span className={`rounded-md px-2 py-0.5 font-mono text-sm font-bold ${verdict.word === "PASS" ? "bg-pass-bg text-pass" : "bg-fail-bg text-fail"}`}>{verdict.word}</span>
            <span className={`text-xs ${verdict.word === s.expect ? "text-phosphor" : "text-fail"}`}>{verdict.word === s.expect ? (s.expect === "FAIL" ? "bug caught by the verifier ✓" : "identical to production ✓") : `expected ${s.expect}`}</span>
          </div>
        )}
        <div className="flex flex-wrap gap-x-3 gap-y-0.5 font-mono text-[10px] text-faint">
          <span>{tools.length} tool calls</span>
          {u && <span>{tok(u.input + u.output)} tok</span>}
          {u && <span className="text-money">${u.costUSD.toFixed(3)}</span>}
          {cs && <Link href={`/app/${project}/verify?change=${cs}`} className="ml-auto text-accent hover:underline">{cs}</Link>}
        </div>
      </div>
    </section>
  );
}
