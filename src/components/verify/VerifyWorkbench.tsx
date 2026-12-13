"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { CodeEditor } from "./CodeEditor";

type SampleProps = { id: string; label: string; description: string; original: string; modified: string; sampleInput: string };

type StepKey = "boot" | "compile.original" | "compile.modified" | "run.original" | "run.modified" | "diff";
type StepState = "idle" | "active" | "ok" | "fail";
const STEPS: { key: StepKey; label: string }[] = [
  { key: "boot", label: "Start sandbox" },
  { key: "compile.original", label: "Compile original" },
  { key: "compile.modified", label: "Compile modified" },
  { key: "run.original", label: "Run original" },
  { key: "run.modified", label: "Run modified" },
  { key: "diff", label: "Diff outputs" },
];

type LogLine = { t: number; text: string; tone?: "ok" | "fail" | "muted" | "money" };

type ResultLite = { id: string; verdict: "PASS" | "FAIL"; summary: { failed: number; total: number }; impact: { atRisk?: { kind: "systematic" | "corruption"; perRecordUsd: number; perYearUsd?: number } } };

export function VerifyWorkbench({ samples, initialSampleId, autoRun }: { samples: SampleProps[]; initialSampleId: string; autoRun: boolean }) {
  const router = useRouter();
  const initial = samples.find((s) => s.id === initialSampleId) ?? samples[0];
  const [sampleId, setSampleId] = useState(initial.id);
  const [original, setOriginal] = useState(initial.original);
  const [modified, setModified] = useState(initial.modified);
  const [sampleInput, setSampleInput] = useState(initial.sampleInput);
  const [includeBoundary, setIncludeBoundary] = useState(true);
  const [running, setRunning] = useState(false);
  const [steps, setSteps] = useState<Record<StepKey, StepState>>(() => Object.fromEntries(STEPS.map((s) => [s.key, "idle"])) as Record<StepKey, StepState>);
  const [log, setLog] = useState<LogLine[]>([]);
  const [result, setResult] = useState<ResultLite | null>(null);
  const [error, setError] = useState<string | null>(null);
  const t0 = useRef(0);
  const logEnd = useRef<HTMLDivElement>(null);
  const autoStarted = useRef(false);

  const loadSample = (id: string) => {
    const s = samples.find((x) => x.id === id);
    if (!s) return;
    setSampleId(id); setOriginal(s.original); setModified(s.modified); setSampleInput(s.sampleInput);
    setResult(null); setError(null);
  };

  useEffect(() => { logEnd.current?.scrollIntoView({ block: "nearest" }); }, [log]);

  const run = useCallback(async () => {
    setRunning(true); setResult(null); setError(null); setLog([]);
    setSteps(Object.fromEntries(STEPS.map((s) => [s.key, "idle"])) as Record<StepKey, StepState>);
    t0.current = performance.now();
    const add = (text: string, tone?: LogLine["tone"]) => setLog((l) => [...l, { t: performance.now() - t0.current, text, tone }]);
    const step = (k: StepKey, s: StepState) => setSteps((p) => ({ ...p, [k]: s }));

    add("POST /api/verify", "muted");
    step("boot", "active");
    try {
      const res = await fetch("/api/verify", {
        method: "POST",
        headers: { "content-type": "application/json", accept: "text/event-stream" },
        body: JSON.stringify({ original, modified, sampleInput: sampleInput.trim() ? sampleInput : undefined, includeBoundary }),
      });
      if (!res.ok || !res.body) {
        const j = await res.json().catch(() => ({}));
        throw new Error(j.error ?? `HTTP ${res.status}`);
      }
      const reader = res.body.getReader();
      const dec = new TextDecoder();
      let buf = "";
      let final: ResultLite | null = null;
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        let idx;
        while ((idx = buf.indexOf("\n\n")) >= 0) {
          const chunk = buf.slice(0, idx); buf = buf.slice(idx + 2);
          const ev = chunk.match(/^event: (.*)$/m)?.[1];
          const data = JSON.parse(chunk.match(/^data: (.*)$/m)?.[1] ?? "{}");
          if (ev === "progress") {
            switch (data.type) {
              case "started": add("verification started", "muted"); break;
              case "sandbox.ready":
                step("boot", "ok");
                add(`${data.executor === "vercel-sandbox" ? "Vercel Sandbox microVM ready · GnuCOBOL from snapshot" : "local GnuCOBOL ready"}`, "ok");
                step("compile.original", "active"); step("compile.modified", "active");
                break;
              case "compile":
                step(`compile.${data.label}` as StepKey, data.ok ? "ok" : "fail");
                add(`cobc ${data.label}.cbl ${data.ok ? "✓" : "✗ compile error"} (${data.ms} ms)`, data.ok ? "ok" : "fail");
                if (data.ok) step(`run.${data.label}` as StepKey, "active");
                break;
              case "run":
                step(`run.${data.label}` as StepKey, data.exitCode === 0 ? "ok" : "fail");
                add(`./${data.label} → ${data.lines} records, exit ${data.exitCode} (${data.ms} ms)`, data.exitCode === 0 ? "ok" : "fail");
                break;
              case "diff.done":
                step("diff", data.failed ? "fail" : "ok");
                add(`field-by-field diff: ${data.failed} of ${data.total} cases differ`, data.failed ? "fail" : "ok");
                break;
            }
          } else if (ev === "result") {
            final = data as ResultLite;
          } else if (ev === "error") {
            throw new Error(data.error);
          }
        }
      }
      if (!final) throw new Error("stream ended without a result");
      setSteps((p) => ({ ...p, diff: final!.verdict === "PASS" ? "ok" : "fail" }));
      add(`VERDICT ${final.verdict}`, final.verdict === "PASS" ? "ok" : "fail");
      const risk = final.impact.atRisk;
      if (risk?.kind === "corruption") add(`values corrupted: up to $${risk.perRecordUsd.toLocaleString()} on a single record`, "fail");
      else if (risk?.perYearUsd) add(`money at risk: $${risk.perYearUsd.toLocaleString()}/yr`, "money");
      add("opening report…", "muted");
      setResult(final);
      setTimeout(() => router.push(`/report/${final!.id}`), 1400);
    } catch (e) {
      setError((e as Error).message);
      add(`error: ${(e as Error).message}`, "fail");
      setSteps((p) => Object.fromEntries(Object.entries(p).map(([k, v]) => [k, v === "active" ? "fail" : v])) as Record<StepKey, StepState>);
    } finally {
      setRunning(false);
    }
  }, [original, modified, sampleInput, includeBoundary, router]);

  useEffect(() => {
    if (autoRun && !autoStarted.current) {
      autoStarted.current = true;
      // drop auto=1 so Back or reload never starts a second run
      const u = new URL(window.location.href); u.searchParams.delete("auto");
      window.history.replaceState(window.history.state, "", u.pathname + u.search);
      void run();
    }
  }, [autoRun, run]);

  const current = samples.find((s) => s.id === sampleId);
  const handwrittenCount = sampleInput.split("\n").filter((l) => l.length).length;

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Verify a change</h1>
          <p className="mt-1 text-sm text-muted">Paste the original program and the modified one. Both run in an isolated sandbox on the same input.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <label className="text-xs text-faint" htmlFor="sample">Sample</label>
          <select
            id="sample"
            value={sampleId}
            onChange={(e) => loadSample(e.target.value)}
            disabled={running}
            className="rounded-lg border border-line-strong bg-panel px-3 py-2 text-sm outline-none focus:border-accent"
          >
            {samples.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
          </select>
        </div>
      </div>
      {current && <p className="mt-3 text-sm text-faint">{current.description}</p>}

      <div className="mt-6 grid gap-4 lg:grid-cols-2">
        <CodeEditor label="Original" hint="production version" value={original} onChange={setOriginal} />
        <CodeEditor label="Modified" hint="AI-generated change" tone="accent" value={modified} onChange={setModified} />
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-[1fr_1.2fr]">
        <div className="flex flex-col gap-4">
          <CodeEditor label="Hand-written tests (optional)" hint={`${handwrittenCount} records`} value={sampleInput} onChange={setSampleInput} rows={7} />
          <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-line bg-panel p-4">
            <input type="checkbox" checked={includeBoundary} onChange={(e) => setIncludeBoundary(e.target.checked)} className="mt-1 accent-[var(--accent)]" />
            <span>
              <span className="text-sm font-medium">Generate boundary tests from the record layout</span>
              <span className="mt-0.5 block text-xs text-muted">Zero, smallest, maximum, rounding-boundary and irregular values for every numeric field, derived from the PIC clauses. No model involved.</span>
            </span>
          </label>
          <button
            onClick={() => void run()}
            disabled={running || !original.trim() || !modified.trim()}
            className="rounded-xl bg-fg px-5 py-3.5 font-medium text-bg transition hover:bg-fg/90 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {running ? "Verifying…" : "Verify change"}
          </button>
        </div>

        <div className="flex min-w-0 flex-col overflow-hidden rounded-xl border border-line bg-panel">
          <div className="flex items-center justify-between border-b border-line px-4 py-2.5">
            <span className="text-sm font-medium">Run</span>
            {result ? (
              <span className={`rounded-md px-2 py-0.5 font-mono text-xs font-semibold ${result.verdict === "PASS" ? "bg-pass-bg text-pass" : "bg-fail-bg text-fail"}`}>
                {result.verdict} · {result.summary.failed}/{result.summary.total}
              </span>
            ) : running ? (
              <span className="flex items-center gap-2 font-mono text-xs text-accent"><span className="pulse-dot h-1.5 w-1.5 rounded-full bg-accent" />running</span>
            ) : (
              <span className="font-mono text-xs text-faint">idle</span>
            )}
          </div>
          <ol className="grid grid-cols-3 gap-px border-b border-line bg-line sm:grid-cols-6">
            {STEPS.map((s) => {
              const st = steps[s.key];
              return (
                <li key={s.key} className="flex items-center gap-2 bg-panel px-3 py-2.5 text-xs">
                  <span className={`h-2 w-2 shrink-0 rounded-full ${st === "ok" ? "bg-pass" : st === "fail" ? "bg-fail" : st === "active" ? "pulse-dot bg-accent" : "bg-line-strong"}`} />
                  <span className={st === "idle" ? "text-faint" : "text-fg"}>{s.label}</span>
                </li>
              );
            })}
          </ol>
          <div className="h-64 overflow-y-auto bg-bg/60 px-4 py-3 font-mono text-xs leading-6" aria-live="polite">
            {log.length === 0 && <div className="text-faint">$ waiting for a change to verify</div>}
            {log.map((l, i) => (
              <div key={i} className="row-in flex gap-3">
                <span className="w-14 shrink-0 text-right text-faint">{(l.t / 1000).toFixed(2)}s</span>
                <span className={l.tone === "ok" ? "text-pass" : l.tone === "fail" ? "text-fail" : l.tone === "money" ? "text-money" : l.tone === "muted" ? "text-muted" : "text-fg"}>{l.text}</span>
              </div>
            ))}
            <div ref={logEnd} />
          </div>
          {error && <div className="border-t border-line bg-fail-bg px-4 py-2 text-xs text-fail">{error}</div>}
        </div>
      </div>
    </div>
  );
}
