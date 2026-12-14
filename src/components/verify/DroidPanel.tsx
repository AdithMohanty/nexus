"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { DroidEvent, DroidRun } from "@/lib/droid/runner";
import { StackChip, usePlatform } from "@/components/process/Stack";
import { btn } from "@/components/ui";

/**
 * Factory Droid on the Verify screen. Starts a headless `droid exec` run (cobol-engineer droid,
 * change-and-verify skill, Claude Haiku 5.5 through Vercel AI Gateway), or replays a recorded run
 * where droid cannot run (e.g. on a Vercel deployment). Each step says what it is doing.
 */

type Listing = { available: boolean; reason?: string; model: string; runs: (Omit<DroidRun, "events"> & { steps: number })[] };

const HOW = [
  ["Reads AGENTS.md and the change-and-verify skill", "skill"],
  ["Reads the changed paragraph with wb read", "droid"],
  ["Runs the test with wb run (on copies of production)", "sandbox"],
  ["Reads the field-level diffs and edits the change with wb edit", "droid"],
  ["Reruns until VERDICT: PASS (max 3 attempts)", "sandbox"],
] as const;

/** What a droid command does, in plain words, plus where it runs. */
export function explain(e: DroidEvent): { label: string; part?: "sandbox" | "blob" | "skill" | "droid" } {
  const s = `${e.text}\n${e.detail ?? ""}`;
  // workbench CLI verbs used in this step: `wb -- run …` or `base + 'run …'`
  const verbs = new Set([...s.matchAll(/(?:wb -- |wb |base \+ ['"`])(status|read|edit|run|change)\b/g)].map((m) => m[1]));
  if (/SKILL\.md|AGENTS\.md/.test(s) && !verbs.has("run")) return { label: "Loading the change-and-verify skill", part: "skill" };
  if (verbs.has("edit") && verbs.has("run")) return { label: "Editing the change, then rerunning the test", part: "sandbox" };
  if (verbs.has("edit")) return { label: "Editing COBOL in the change + compile", part: "blob" };
  if (verbs.has("run")) return { label: "Running the test on copies of production", part: "sandbox" };
  if (verbs.has("read")) return { label: "Reading COBOL source (production and the change)", part: "droid" };
  if (verbs.has("status") || verbs.has("change")) return { label: "Checking tests and changes", part: "droid" };
  return { label: e.text.split("\n")[0].slice(0, 80) };
}

const VERDICT = /VERDICT: (?:PASS|FAIL)[^\n]*/g;

export function DroidPanel({ project, defaultTask }: { project: string; defaultTask: string }) {
  const router = useRouter();
  const platform = usePlatform();
  const [list, setList] = useState<Listing | null>(null);
  const [task, setTask] = useState(defaultTask);
  const [run, setRun] = useState<DroidRun | null>(null);
  const [shown, setShown] = useState(0); // events revealed (replays reveal over time)
  const [err, setErr] = useState<string | null>(null);
  const [open, setOpen] = useState<number | null>(null);
  const end = useRef<HTMLDivElement>(null);
  const live = run?.status === "running" && !run.recording;

  const load = useCallback(() => fetch(`/api/projects/${project}/droid`).then((r) => r.json()).then(setList).catch(() => {}), [project]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => { setTask(defaultTask); }, [defaultTask]);

  // poll a live run
  useEffect(() => {
    if (!run || run.recording || run.status !== "running") return;
    const t = setInterval(async () => {
      const r = await fetch(`/api/projects/${project}/droid/${run.id}`);
      if (!r.ok) return;
      const next: DroidRun = await r.json();
      setRun(next); setShown(next.events.length);
      if (next.status !== "running") { load(); router.refresh(); }
    }, 1000);
    return () => clearInterval(t);
  }, [run, project, load, router]);

  // replay: reveal recorded events at ~6x speed, at most 1.2s between steps
  useEffect(() => {
    if (!run?.recording || shown >= run.events.length) return;
    const gap = Math.min(1200, Math.max(150, ((run.events[shown]?.t ?? 0) - (run.events[shown - 1]?.t ?? 0)) / 6));
    const t = setTimeout(() => setShown((n) => n + 1), gap);
    return () => clearTimeout(t);
  }, [run, shown]);

  useEffect(() => { end.current?.scrollIntoView({ block: "nearest" }); }, [shown]);

  const start = async () => {
    setErr(null);
    const r = await fetch(`/api/projects/${project}/droid`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ task, auto: "medium" }) });
    const d = await r.json();
    if (!r.ok) { setErr(d.error); return; }
    setRun(d); setShown(d.events.length);
  };
  const stop = async () => { if (run) await fetch(`/api/projects/${project}/droid/${run.id}`, { method: "DELETE" }); };
  const replay = async (id: string) => {
    setErr(null);
    const r = await fetch(`/api/projects/${project}/droid/${id}`);
    if (!r.ok) { setErr("recording not found"); return; }
    const d: DroidRun = await r.json();
    const recorded = list?.runs.find((x) => x.id === id)?.recording;
    setRun({ ...d, recording: recorded ?? d.recording }); setShown(recorded ? 1 : d.events.length);
  };
  const record = async () => {
    if (!run) return;
    const r = await fetch(`/api/projects/${project}/droid/${run.id}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "record" }) });
    const d = await r.json();
    setErr(r.ok ? null : d.error);
    if (r.ok) load();
  };

  const events = run ? run.events.slice(0, shown) : [];
  const replaying = Boolean(run?.recording && shown < (run?.events.length ?? 0));
  const finished = run && !live && !replaying;
  const recordings = list?.runs.filter((r) => r.recording) ?? [];
  const verdicts = events.filter((e) => e.kind === "result").flatMap((e) => e.text.match(VERDICT) ?? []);

  return (
    <section className="flex min-h-0 flex-col rounded-xl border border-money/30 bg-panel">
      <div className="border-b border-line px-4 py-3">
        <div className="flex items-center gap-2">
          <span className="text-money">◆</span>
          <span className="text-sm font-medium">Fix it with a Factory droid</span>
          {(live || replaying) && <span className="ml-auto flex items-center gap-1.5 text-xs text-faint"><span className="pulse-dot h-1.5 w-1.5 rounded-full bg-money" />{live ? "running" : "replaying"}</span>}
        </div>
        <div className="mt-2 flex flex-wrap gap-1">
          <StackChip part="droid" platform={platform} active={live || replaying} />
          <StackChip part="skill" platform={platform} />
          <StackChip part="gateway" platform={platform} active={live || replaying} />
        </div>
        <p className="mt-2 font-mono text-[10px] text-faint">droid exec · cobol-engineer · {list?.model ?? "anthropic/claude-haiku-5.5 · Vercel AI Gateway"}</p>
      </div>

      {!run && (
        <div className="space-y-3 p-4 text-xs">
          <ol className="space-y-1.5">
            {HOW.map(([t, p], i) => <li key={t} className="flex items-start gap-2 text-muted"><span className="w-3 font-mono text-faint">{i + 1}</span><span className="flex-1">{t}</span><StackChip part={p} platform={platform} /></li>)}
          </ol>
          <p className="text-faint">The droid cannot edit files in the repository (Edit/Create tools are removed). It works only through the workbench CLI, and the verdict it reports is the one the test printed.</p>
          <textarea value={task} onChange={(e) => setTask(e.target.value)} rows={4} className="w-full rounded-lg border border-line-strong bg-panel-2 p-2 text-xs outline-none focus:border-money" />
          <div className="flex flex-wrap gap-2">
            <button onClick={start} disabled={!list?.available || !task.trim()} className={btn.primary + " text-xs"} title={list?.available ? "Start droid exec on this machine" : list?.reason}>◆ Run droid</button>
            {recordings.map((r) => <button key={r.id} onClick={() => replay(r.id)} className={btn.secondary + " text-xs"} title={r.task}>▶ Replay recorded run ({r.steps} steps)</button>)}
          </div>
          {list && !list.available && <p className="text-faint">{list.reason}</p>}
        </div>
      )}

      {run && (
        <div className="min-h-0 flex-1 overflow-y-auto p-3">
          <ol className="space-y-1.5 text-xs">
            {events.map((e, i) => {
              if (e.kind === "user") return <li key={i} className="rounded-lg bg-panel-2 px-3 py-2 text-muted">{e.text}</li>;
              if (e.kind === "init") return <li key={i} className="font-mono text-[10px] text-faint">droid {e.text}</li>;
              if (e.kind === "assistant") return <li key={i} className="row-in px-1 text-muted">{e.text}</li>;
              if (e.kind === "tool") {
                const x = explain(e);
                return (
                  <li key={i} className="row-in rounded-lg border border-line bg-panel-2/60 px-3 py-1.5">
                    <button onClick={() => setOpen(open === i ? null : i)} className="flex w-full items-center gap-2 text-left">
                      <span className="h-1.5 w-1.5 rounded-full bg-money" />
                      <span className="text-fg">{x.label}</span>
                      {x.part && <span className="ml-auto"><StackChip part={x.part} platform={platform} /></span>}
                    </button>
                    {open === i && e.detail && <pre className="mt-1.5 max-h-40 overflow-auto whitespace-pre-wrap font-mono text-[10px] text-faint">{e.detail}</pre>}
                  </li>
                );
              }
              if (e.kind === "result") {
                const vs = e.text.match(VERDICT) ?? [];
                return vs.length ? <li key={i} className="row-in space-y-1">{vs.map((v, j) => (
                  <div key={j} className={`rounded px-3 py-1 font-mono text-[11px] ${/PASS/.test(v) ? "bg-pass-bg text-phosphor" : "bg-fail-bg text-fail"}`} title="Printed by wb run after executing the test, copied as-is">{v}</div>
                ))}</li> : null;
              }
              if (e.kind === "done") return <li key={i} className="font-mono text-[10px] text-faint">{e.text}</li>;
              if (e.kind === "error") return <li key={i} className="text-fail">{e.text}</li>;
              return null;
            })}
          </ol>
          {finished && run.finalText && <div className="mt-3 whitespace-pre-wrap rounded-lg border border-line p-3 text-xs leading-relaxed text-muted">{run.finalText.replace(/\*\*/g, "").replace(/`/g, "")}</div>}
          <div ref={end} />
        </div>
      )}

      {run && (
        <div className="flex flex-wrap items-center gap-2 border-t border-line px-3 py-2 text-[11px]">
          {verdicts.length > 0 && <span className="font-mono text-faint">{verdicts.length} suite run{verdicts.length === 1 ? "" : "s"}</span>}
          {run.usage && finished && <span className="font-mono text-faint">{run.usage.calls} model calls · {((run.usage.input + run.usage.output) / 1000).toFixed(0)}k tok · ${run.usage.costUSD.toFixed(3)}</span>}
          <span className="ml-auto flex gap-2">
            {live && <button onClick={stop} className={btn.secondary + " !py-0.5 text-xs"}>Stop</button>}
            {finished && !run.recording && run.status === "done" && <button onClick={record} className={btn.ghost + " text-xs"} title="Save into projects/<id>/droid-runs so deployments can replay it">Save as recording</button>}
            {!live && <button onClick={() => { setRun(null); router.refresh(); }} className={btn.ghost + " text-xs"}>New task</button>}
          </span>
        </div>
      )}
      {err && <p className="border-t border-line px-4 py-2 text-xs text-fail">{err}</p>}
    </section>
  );
}
