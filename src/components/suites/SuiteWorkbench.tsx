"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { CaseOutcome, DatasetDiff, Suite, SuiteRun } from "@/lib/app/regress";
import { Badge, btn, Retcode } from "@/components/ui";
import { RunPipeline, usePlatform, type PipelineState, type RunEvent } from "@/components/process/Stack";

type CS = { id: string; name: string; programs: string[] };
type Live = { stage: string[]; cases: Record<string, { baseline?: string; change?: string; status?: CaseOutcome["status"]; diffs?: number }> };

const tone = (s?: string) => (s === "pass" ? "pass" : s === "fail" || s === "error" ? "fail" : "neutral") as "pass" | "fail" | "neutral";

export function SuiteWorkbench({ project, suite: initialSuite, history, changeSets, jobs, initialChange, initialRun, onChangeId }: {
  project: string; suite: Suite; history: SuiteRun[]; changeSets: CS[]; jobs: { name: string; description: string }[]; initialChange?: string; initialRun?: string; onChangeId?: (id: string) => void;
}) {
  const router = useRouter();
  const [suite, setSuite] = useState(initialSuite);
  const [runsList, setRuns] = useState(history);
  const [runId, setRunId] = useState(initialRun ?? history.at(-1)?.id);
  const [changeId, setChangeId] = useState(initialChange ?? history.at(-1)?.changeSetId ?? "");
  const [live, setLive] = useState<Live | null>(null);
  const [pipe, setPipe] = useState<PipelineState>({ idle: true, events: [], total: initialSuite.cases.length });
  const platform = usePlatform();
  useEffect(() => { onChangeId?.(changeId); }, [changeId, onChangeId]);
  const [err, setErr] = useState<string | null>(null);
  const [caseId, setCaseId] = useState<string | undefined>();
  const [openDs, setOpenDs] = useState<string | null>(null);
  const [adding, setAdding] = useState("");

  const run = runsList.find((r) => r.id === runId);
  const prevSame = useMemo(() => {
    if (!run) return undefined;
    const i = runsList.findIndex((r) => r.id === run.id);
    return runsList.slice(0, i).reverse().find((r) => (r.changeSetId ?? "") === (run.changeSetId ?? ""));
  }, [run, runsList]);
  const outcome = (cid: string) => run?.cases.find((c) => c.caseId === cid);
  const selCase = caseId ?? run?.cases.find((c) => c.status !== "pass")?.caseId ?? suite.cases[0]?.id;
  const sel = selCase ? outcome(selCase) : undefined;
  const failedIds = run?.cases.filter((c) => c.status !== "pass").map((c) => c.caseId) ?? [];

  const flips = useMemo(() => {
    if (!run || !prevSame) return null;
    const before = new Map(prevSame.cases.map((c) => [c.caseId, c.status]));
    let fixed = 0, broke = 0;
    for (const c of run.cases) { const b = before.get(c.caseId); if (b && b !== "pass" && c.status === "pass") fixed++; if (b === "pass" && c.status !== "pass") broke++; }
    return { fixed, broke };
  }, [run, prevSame]);

  const start = async (caseIds?: string[]) => {
    setErr(null);
    setLive({ stage: [], cases: {} });
    setPipe({ events: [], total: caseIds?.length ?? suite.cases.length });
    const res = await fetch(`/api/projects/${project}/suites/${suite.id}/run`, {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ changeSetId: changeId || undefined, caseIds }),
    });
    if (!res.body) { setErr("no response"); setLive(null); return; }
    const reader = res.body.getReader();
    const dec = new TextDecoder();
    let buf = "";
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      let i;
      while ((i = buf.indexOf("\n\n")) >= 0) {
        const chunk = buf.slice(0, i); buf = buf.slice(i + 2);
        const ev = chunk.match(/^event: (.*)$/m)?.[1];
        const data = JSON.parse(chunk.match(/^data: (.*)$/m)?.[1] ?? "{}");
        if (ev === "progress") {
          setPipe((p) => ({ ...p, events: [...p.events, data as RunEvent] }));
          setLive((l) => {
            const n: Live = { stage: [...(l?.stage ?? [])], cases: { ...(l?.cases ?? {}) } };
            if (data.type === "stage") n.stage.push(data.text);
            if (data.type === "case") n.cases[data.caseId] = { ...n.cases[data.caseId], [data.side]: data.retcode };
            if (data.type === "case.done") n.cases[data.caseId] = { ...n.cases[data.caseId], status: data.status, diffs: data.diffs };
            return n;
          });
        } else if (ev === "result") {
          setRuns((r) => [...r, data]); setRunId(data.id); setCaseId(undefined); setOpenDs(null);
          setPipe((p) => ({ ...p, done: { status: data.status, prodUntouched: data.prod.unchanged } }));
        } else if (ev === "error") { setErr(data.error); setPipe((p) => ({ ...p, error: data.error })); }
      }
    }
    setLive(null);
    router.refresh();
  };

  const fromFailures = async () => {
    if (!run) return;
    const r = await fetch(`/api/projects/${project}/suites`, { method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ name: `${suite.name} · failures`, description: `Cases that failed in run ${run.id}${run.changeSetName ? ` with "${run.changeSetName}"` : ""}, plus the jobs that feed them.`, fromRun: { suiteId: suite.id, runId: run.id } }) });
    if (r.ok) { const s = await r.json(); router.push(`/app/${project}/verify?suite=${s.id}${changeId ? `&change=${changeId}` : ""}`); }
  };

  const saveCases = async (cases: Suite["cases"]) => {
    const r = await fetch(`/api/projects/${project}/suites/${suite.id}`, { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ cases }) });
    if (r.ok) setSuite(await r.json());
  };

  const running = Boolean(live);
  const recent = runsList.slice(-14);

  return (
    <div className="space-y-6 p-6">
      {/* toolbar */}
      <div className="flex flex-wrap items-center gap-2 rounded-xl border border-line bg-panel p-3">
        <label className="text-xs text-faint" htmlFor="cs">Run against</label>
        <select id="cs" value={changeId} onChange={(e) => setChangeId(e.target.value)} disabled={running} className="rounded-lg border border-line-strong bg-panel-2 px-2 py-1.5 text-sm">
          <option value="">Production sources (no change)</option>
          {changeSets.map((c) => <option key={c.id} value={c.id}>{c.name} ({c.programs.join(", ") || "no programs"})</option>)}
        </select>
        <div className="ml-auto flex flex-wrap gap-2">
          <button onClick={() => start()} disabled={running} className={btn.primary}>{running ? "Running…" : "Run suite"}</button>
          <button onClick={() => start(failedIds)} disabled={running || !failedIds.length} className={btn.secondary}>Rerun failed ({failedIds.length})</button>
          <button onClick={fromFailures} disabled={running || !failedIds.length} className={btn.secondary}>New suite from failures</button>
        </div>
      </div>
      {err && <p className="rounded-lg border border-fail/30 bg-fail-bg px-3 py-2 text-sm text-fail">{err}</p>}

      {/* what happens when the suite runs, lit up live */}
      <details open={running || Boolean(pipe.done)} key={running ? "run" : pipe.done ? "done" : "idle"} className="rounded-xl border border-line bg-panel p-3">
        <summary className="flex cursor-pointer items-center justify-between text-xs"><span className="font-medium text-fg">{running ? "Running now" : pipe.done ? "Last run" : "How a run works"}</span><span className="text-faint">hover a tag to see which Vercel component does the step</span></summary><div className="mt-2" />
        <RunPipeline state={pipe} platform={platform} />
      </details>

      {/* progression */}
      <section className="rounded-xl border border-line bg-panel">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-2.5">
          <span className="text-sm font-medium">Progression</span>
          <span className="text-xs text-faint">each column is a run · click one to inspect it</span>
        </div>
        {!recent.length && !running ? <p className="p-4 text-sm text-muted">No runs yet. Run the suite against production first to establish a passing baseline, then against your change.</p> : (
          <div className="overflow-x-auto p-4">
            <table className="border-separate border-spacing-1 font-mono text-[11px]">
              <thead>
                <tr>
                  <th />
                  {recent.map((r, i) => (
                    <th key={r.id} className="px-0.5 align-bottom">
                      <button onClick={() => { setRunId(r.id); setCaseId(undefined); }} className={`flex w-14 flex-col items-center gap-1 rounded-md p-1 ${r.id === runId ? "bg-panel-2 ring-1 ring-accent/50" : "hover:bg-panel-2"}`}>
                        <div className="flex h-10 w-4 flex-col-reverse overflow-hidden rounded-sm bg-panel-2">
                          <div className="bg-pass/80" style={{ height: `${(r.counts.pass / Math.max(1, r.cases.length)) * 100}%` }} />
                          <div className="bg-fail" style={{ height: `${((r.counts.fail + r.counts.error) / Math.max(1, r.cases.length)) * 100}%` }} />
                        </div>
                        <span className="text-faint">#{runsList.length - recent.length + i + 1}</span>
                        <span className={`max-w-14 truncate text-[9px] ${r.changeSetName ? "text-accent" : "text-faint"}`}>{r.changeSetName ?? "prod"}</span>
                      </button>
                    </th>
                  ))}
                  {running && <th className="px-0.5 align-bottom"><div className="flex w-14 flex-col items-center gap-1 p-1"><div className="pulse-dot h-10 w-4 rounded-sm bg-accent/40" /><span className="text-accent">now</span></div></th>}
                </tr>
              </thead>
              <tbody>
                {suite.cases.map((c) => (
                  <tr key={c.id}>
                    <td className="pr-3 text-right text-muted">{c.job}</td>
                    {recent.map((r) => {
                      const o = r.cases.find((x) => x.caseId === c.id);
                      return <td key={r.id}><button onClick={() => { setRunId(r.id); setCaseId(c.id); }} title={o ? `${o.status} · ${o.baseline.retcode} → ${o.change.retcode}` : "not run"}
                        className={`block h-5 w-14 rounded-sm ${!o ? "bg-panel-2/40" : o.status === "pass" ? "bg-pass/70" : "bg-fail/80"} ${r.id === runId && c.id === selCase ? "ring-2 ring-fg/60" : ""}`} /></td>;
                    })}
                    {running && <td><div className={`h-5 w-14 rounded-sm ${live?.cases[c.id]?.status ? (live.cases[c.id].status === "pass" ? "bg-pass/70" : "bg-fail/80") : live?.cases[c.id] ? "pulse-dot bg-accent/50" : "bg-panel-2/40"}`} /></td>}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {running && (
          <div className="border-t border-line bg-bg/50 px-4 py-2 font-mono text-[11px] text-muted">
            {live!.stage.map((s, i) => <div key={i} className="row-in">› {s}</div>)}
            {Object.entries(live!.cases).map(([id, v]) => (
              <div key={id} className="row-in">› {suite.cases.find((c) => c.id === id)?.job}: baseline {v.baseline ?? "…"} · change {v.change ?? "…"} {v.status && <span className={v.status === "pass" ? "text-pass" : "text-fail"}>{v.status.toUpperCase()}{v.diffs ? ` (${v.diffs} records differ)` : ""}</span>}</div>
            ))}
          </div>
        )}
      </section>

      {/* run summary */}
      {run && (
        <div className="flex flex-wrap items-center gap-3 rounded-xl border border-line bg-panel px-4 py-3 text-sm">
          <Badge tone={tone(run.status)} className="!text-xs">{run.status.toUpperCase()}</Badge>
          <span>{run.counts.pass}/{run.cases.length} passed</span>
          <span className="text-faint">·</span>
          <span className="text-muted">{run.changeSetName ? <>change <span className="text-accent">{run.changeSetName}</span> ({run.changedPrograms.join(", ")})</> : "production sources"}</span>
          <span className="text-faint">·</span>
          <span className="text-muted">{new Date(run.startedAt).toLocaleString()} · {(run.ms / 1000).toFixed(1)}s</span>
          {flips && (flips.fixed > 0 || flips.broke > 0) && <span className="text-xs"><span className="text-pass">{flips.fixed} fixed</span> · <span className="text-fail">{flips.broke} newly failing</span> vs previous run</span>}
          <span className="ml-auto inline-flex items-center gap-1.5 text-xs text-pass" title={`${run.prod.datasets} PROD data sets fingerprinted before and after`}>
            {run.prod.unchanged ? "✓ PROD untouched" : "⚠ PROD changed during run"} · isolated TEST regions · clock {run.clock}
          </span>
        </div>
      )}
      {run?.compile.some((c) => !c.ok) && (
        <div className="rounded-xl border border-fail/30 bg-panel">
          {run.compile.filter((c) => !c.ok).map((c) => <div key={c.program}><div className="border-b border-line px-4 py-2 text-sm text-fail">{c.program} does not compile, so its steps abend S806 in the change region</div><pre className="max-h-48 overflow-auto p-4 font-mono text-[11px] text-muted">{c.listing}</pre></div>)}
        </div>
      )}

      <div className="grid gap-6 xl:grid-cols-[340px_1fr]">
        {/* cases */}
        <section className="rounded-xl border border-line bg-panel">
          <div className="border-b border-line px-4 py-2.5 text-sm font-medium">Cases · run in order</div>
          <ol>
            {suite.cases.map((c, i) => {
              const o = outcome(c.id);
              return (
                <li key={c.id} className={`group border-t border-line first:border-t-0 ${c.id === selCase ? "bg-panel-2" : ""}`}>
                  <button onClick={() => { setCaseId(c.id); setOpenDs(null); }} className="w-full px-4 py-2.5 text-left">
                    <div className="flex items-center gap-2">
                      <span className="w-4 font-mono text-[10px] text-faint">{i + 1}</span>
                      <span className="font-mono text-sm">{c.job}</span>
                      <span className="ml-auto">{o ? <Badge tone={tone(o.status)}>{o.status}</Badge> : <Badge>—</Badge>}</span>
                    </div>
                    <div className="mt-1 pl-6 text-xs text-muted">{c.description}</div>
                    {c.datasets?.length ? <div className="mt-1 pl-6 font-mono text-[10px] text-faint">compares: {c.datasets.map((d) => d.replace(/^AWS\.M2\.CARDDEMO\./, "")).join(", ")}</div> : null}
                  </button>
                  <div className="hidden justify-end gap-2 px-4 pb-2 group-hover:flex">
                    <button onClick={() => saveCases(suite.cases.filter((x) => x.id !== c.id))} className="text-[11px] text-faint hover:text-fail">remove</button>
                  </div>
                </li>
              );
            })}
          </ol>
          <div className="flex gap-2 border-t border-line p-3">
            <select value={adding} onChange={(e) => setAdding(e.target.value)} className="min-w-0 flex-1 rounded-lg border border-line-strong bg-panel-2 px-2 py-1 text-xs">
              <option value="">Add a job…</option>
              {jobs.map((j) => <option key={j.name} value={j.name}>{j.name} · {j.description}</option>)}
            </select>
            <button disabled={!adding} onClick={() => { const j = jobs.find((x) => x.name === adding)!; saveCases([...suite.cases, { id: "", name: j.name, job: j.name, description: j.description }]); setAdding(""); }} className={btn.secondary + " !py-1 text-xs"}>Add</button>
          </div>
        </section>

        {/* case detail */}
        <section className="min-w-0 space-y-4">
          {!sel ? <div className="rounded-xl border border-dashed border-line-strong p-8 text-center text-sm text-muted">Run the suite to see results for each job.</div> : (
            <>
              <div className="grid gap-3 md:grid-cols-2">
                {(["baseline", "change"] as const).map((side) => (
                  <div key={side} className="rounded-xl border border-line bg-panel p-4">
                    <div className="flex items-center justify-between">
                      <span className="text-xs uppercase tracking-wider text-faint">{side === "baseline" ? "Baseline · production" : `Change · ${run?.changeSetName ?? "production"}`}</span>
                      <Retcode value={sel[side].retcode} />
                    </div>
                    <div className="mt-2 font-mono text-[11px] text-muted">{sel[side].jobid} · {(sel[side].ms / 1000).toFixed(2)}s</div>
                    <ul className="mt-2 space-y-0.5 font-mono text-[11px]">{sel[side].steps.map((s) => <li key={s.name} className="flex justify-between"><span>{s.name} <span className="text-faint">{s.program}</span></span><span className={/CC 0000/.test(s.completion) ? "text-pass" : /CC 000[1-7]/.test(s.completion) ? "text-money" : "text-fail"}>{s.completion}</span></li>)}</ul>
                  </div>
                ))}
              </div>
              {sel.message && <p className="rounded-lg border border-fail/30 bg-fail-bg px-3 py-2 text-sm text-fail">{sel.message}</p>}
              <div className="rounded-xl border border-line bg-panel">
                <div className="flex items-center justify-between border-b border-line px-4 py-2.5">
                  <span className="text-sm font-medium">Data set differences</span>
                  <span className="text-xs text-faint">every data set either job changed, compared record by record</span>
                </div>
                {!sel.datasets.length ? <p className="p-4 text-sm text-pass">No differences: every data set written by {sel.job} is identical to production.</p> : (
                  <ul>{sel.datasets.map((d) => <DatasetRow key={d.dsn} d={d} open={openDs === d.dsn} onToggle={() => setOpenDs(openDs === d.dsn ? null : d.dsn)} project={project} />)}</ul>
                )}
              </div>
              {!sel.sysout.same && (
                <div className="rounded-xl border border-line bg-panel">
                  <div className="border-b border-line px-4 py-2.5 text-sm font-medium">Program output (SYSOUT) differs</div>
                  <div className="grid md:grid-cols-2">
                    <pre className="max-h-72 overflow-auto border-r border-line p-3 font-mono text-[10px] text-muted">{sel.sysout.baseline}</pre>
                    <pre className="max-h-72 overflow-auto p-3 font-mono text-[10px] text-muted">{sel.sysout.change}</pre>
                  </div>
                </div>
              )}
            </>
          )}
        </section>
      </div>
    </div>
  );
}

function DatasetRow({ d, open, onToggle, project }: { d: DatasetDiff; open: boolean; onToggle: () => void; project: string }) {
  return (
    <li className="border-t border-line first:border-t-0">
      <button onClick={onToggle} className="flex w-full flex-wrap items-center gap-3 px-4 py-2.5 text-left hover:bg-panel-2/50">
        <span className="font-mono text-xs">{d.dsn}</span>
        {d.layout && <Badge>{d.layout}</Badge>}
        <span className="ml-auto flex items-center gap-2 font-mono text-[11px]">
          {d.changed > 0 && <span className="text-fail">{d.changed} changed</span>}
          {d.added > 0 && <span className="text-money">{d.added} added</span>}
          {d.removed > 0 && <span className="text-money">{d.removed} removed</span>}
          <span className="text-faint">of {d.baseline}</span>
          {Object.entries(d.classes).map(([k, v]) => <Badge key={k} tone="fail">{k} ×{v}</Badge>)}
        </span>
      </button>
      {open && (
        <div className="overflow-x-auto border-t border-line bg-bg/40">
          <table className="w-full font-mono text-[11px]">
            <thead className="text-left text-faint"><tr><th className="px-4 py-1.5 font-normal">record</th><th className="px-2 py-1.5 font-normal">field</th><th className="px-2 py-1.5 text-right font-normal">production</th><th className="px-2 py-1.5 text-right font-normal">change</th><th className="px-4 py-1.5 font-normal">class</th></tr></thead>
            <tbody>
              {d.samples.flatMap((s, i) => (s.fields.length ? s.fields : [{ field: s.baseline ? (s.change ? "(record)" : "(removed)") : "(added)", expected: s.baseline.trim().slice(0, 40), actual: s.change.trim().slice(0, 40), diffClass: "other" as const }]).map((f, j) => (
                <tr key={`${i}-${j}`} className="border-t border-line/60">
                  <td className="px-4 py-1 text-faint">{j === 0 ? (s.key ?? `#${s.index + 1}`) : ""}</td>
                  <td className="px-2 py-1">{f.field}</td>
                  <td className="px-2 py-1 text-right text-pass">{f.expected}</td>
                  <td className="px-2 py-1 text-right text-fail">{f.actual}</td>
                  <td className="px-4 py-1"><Badge tone="fail">{f.diffClass}</Badge>{"detail" in f && f.detail ? <span className="ml-2 text-faint">{f.detail}</span> : null}</td>
                </tr>
              )))}
            </tbody>
          </table>
          <div className="px-4 py-2 text-[11px] text-faint">Showing up to 25 records. <Link href={`/app/${project}/workbench?ds=${encodeURIComponent(d.dsn.replace(/\.G\d{4}V00$/, ""))}`} className="hover:text-fg">Browse the PROD copy in the workbench →</Link></div>
        </div>
      )}
    </li>
  );
}
