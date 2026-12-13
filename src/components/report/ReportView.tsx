"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import type { CaseSource, Run } from "@/lib/types";
import type { DiffRow } from "@/lib/diff/text";
import { decodeRecord } from "@/lib/layout/record";
import { ImpactStrip } from "./ImpactStrip";
import { CodeDiff } from "./CodeDiff";
import { SignOff } from "./SignOff";

type Mark = { side: "left" | "right"; no: number };

const SOURCE_LABEL: Record<CaseSource, string> = { sample: "hand-written", boundary: "boundary", adversarial: "adversarial" };
const SOURCE_TONE: Record<CaseSource, string> = {
  sample: "border-line-strong text-muted",
  boundary: "border-accent/40 text-accent",
  adversarial: "border-money/40 text-money",
};
const CLASS_TONE = "rounded border border-fail/30 bg-fail-bg px-1.5 py-0.5 text-fail";

function Chip({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return <span className={`inline-block whitespace-nowrap rounded border px-1.5 py-0.5 font-mono text-[10px] ${className}`}>{children}</span>;
}

export function ReportView({ run, rows, highlights }: { run: Run; rows: DiffRow[]; highlights: Record<string, Mark[]> }) {
  const failing = useMemo(() => run.results.filter((r) => r.outcome !== "match"), [run]);
  const caseById = useMemo(() => new Map(run.cases.map((c) => [c.id, c])), [run]);
  const [filter, setFilter] = useState<"fail" | "all">(failing.length ? "fail" : "all");
  const [selected, setSelected] = useState<number | null>(failing[0]?.caseId ?? null);
  const [limit, setLimit] = useState(100);
  const [copied, setCopied] = useState(false);

  const pass = run.verdict === "PASS";
  const compileFailed = !run.modified.compiled || !run.original.compiled;
  const crashed = run.modified.exitCode !== 0 && run.original.exitCode === 0 && run.modified.compiled;
  const shown = (filter === "fail" ? failing : run.results).slice(0, limit);
  const total = filter === "fail" ? failing.length : run.results.length;

  const selectedResult = run.results.find((r) => r.caseId === selected);
  const marks: Mark[] = useMemo(
    () => (selectedResult?.diffs ?? []).flatMap((d) => highlights[d.field] ?? []),
    [selectedResult, highlights],
  );

  // Per-source breakdown: the "hand-written tests would have passed this" story.
  const bySource = (["sample", "boundary", "adversarial"] as CaseSource[])
    .map((src) => {
      const ids = new Set(run.cases.filter((c) => c.source === src).map((c) => c.id));
      return { src, total: ids.size, failed: failing.filter((r) => ids.has(r.caseId)).length };
    })
    .filter((s) => s.total > 0);
  const sample = bySource.find((s) => s.src === "sample");
  const handwrittenMissed = !pass && sample && sample.failed === 0;

  // Deterministic findings: failures grouped by field + class.
  const findings = useMemo(() => {
    const m = new Map<string, { field: string; cls: string; detail?: string; count: number; maxDelta: number }>();
    for (const r of failing) for (const d of r.diffs) {
      const k = `${d.field}|${d.diffClass}`;
      const f = m.get(k) ?? { field: d.field, cls: d.diffClass, detail: d.detail, count: 0, maxDelta: 0 };
      f.count++; f.maxDelta = Math.max(f.maxDelta, Math.abs(d.delta ?? 0));
      m.set(k, f);
    }
    return [...m.values()].sort((a, b) => b.count - a.count);
  }, [failing]);

  const copyLink = async () => {
    await navigator.clipboard.writeText(window.location.href).catch(() => {});
    setCopied(true); setTimeout(() => setCopied(false), 1500);
  };

  const inputFields = run.inputLayout.fields.filter((f) => f.name !== "FILLER");

  return (
    <div className="mx-auto max-w-7xl space-y-6 px-4 py-8 sm:px-6">
      {/* Verdict */}
      <section className={`relative overflow-hidden rounded-xl border ${pass ? "border-pass/30" : "border-fail/30"} bg-panel`}>
        <div className={`absolute inset-y-0 left-0 w-1 ${pass ? "bg-pass" : "bg-fail"}`} />
        <div className="flex flex-wrap items-start justify-between gap-6 p-6 pl-7">
          <div>
            <div className="flex items-center gap-3">
              <span className={`rounded-lg px-3 py-1 font-mono text-2xl font-bold tracking-tight ${pass ? "bg-pass-bg text-pass" : "bg-fail-bg text-fail"}`}>{run.verdict}</span>
              <h1 className="text-xl font-semibold tracking-tight">
                {compileFailed ? "Modified program does not compile"
                  : crashed ? "Modified program crashed"
                  : pass ? `All ${run.summary.total} cases produce identical output`
                  : `${run.summary.failed} of ${run.summary.total} cases produce different output`}
              </h1>
            </div>
            <p className="mt-2 text-sm text-muted">
              <span className="font-mono text-fg">{run.program}</span> · original vs modified · {new Date(run.createdAt).toLocaleString()} · run <span className="font-mono">{run.id}</span>
            </p>
            {!pass && findings[0] && (
              <p className="mt-3 text-sm">
                <span className={CLASS_TONE + " font-mono text-xs"}>{findings[0].cls}</span>{" "}
                <span className="text-muted">in</span> <span className="font-mono">{findings[0].field}</span>
                <span className="text-muted"> · {findings[0].detail ?? "values differ"}</span>
              </p>
            )}
          </div>
          <div className="flex flex-wrap gap-2 text-sm">
            <button onClick={copyLink} className="rounded-lg border border-line-strong px-3 py-1.5 hover:bg-panel-2">{copied ? "Copied" : "Copy link"}</button>
            <a href={`/api/runs/${run.id}/export`} className="rounded-lg border border-line-strong px-3 py-1.5 hover:bg-panel-2">Export .md</a>
            <a href={`/api/runs/${run.id}/export?format=json`} className="rounded-lg border border-line-strong px-3 py-1.5 hover:bg-panel-2">JSON</a>
            <Link href="/verify" className="rounded-lg bg-fg px-3 py-1.5 font-medium text-bg hover:bg-fg/90">New verification</Link>
          </div>
        </div>
      </section>

      <ImpactStrip run={run} />

      {compileFailed && (
        <section className="overflow-hidden rounded-xl border border-fail/30 bg-panel">
          <div className="border-b border-line px-4 py-2.5 text-sm font-medium text-fail">Compiler output ({!run.modified.compiled ? "modified" : "original"})</div>
          <pre className="max-h-72 overflow-auto p-4 font-mono text-xs text-muted">{(!run.modified.compiled ? run.modified : run.original).compileLog || "(no output)"}</pre>
        </section>
      )}

      {/* Test suite + findings */}
      <div className="grid gap-6 lg:grid-cols-[1.1fr_1fr]">
        <section className="rounded-xl border border-line bg-panel p-5">
          <div className="flex items-center justify-between">
            <h2 className="font-medium">Test suite</h2>
            <span className="font-mono text-xs text-faint">{run.cases.length} valid · {run.dropped.length} dropped</span>
          </div>
          <div className="mt-4 space-y-3">
            {bySource.map((s) => (
              <div key={s.src} className="flex items-center gap-4">
                <Chip className={`${SOURCE_TONE[s.src]} w-24 text-center`}>{SOURCE_LABEL[s.src]}</Chip>
                <div className="h-2 flex-1 overflow-hidden rounded-full bg-panel-2">
                  <div className="flex h-full">
                    <div className="bg-pass/70" style={{ width: `${((s.total - s.failed) / s.total) * 100}%` }} />
                    <div className="bg-fail" style={{ width: `${(s.failed / s.total) * 100}%` }} />
                  </div>
                </div>
                <span className="w-36 text-right font-mono text-xs">
                  {s.total} run · <span className={s.failed ? "text-fail" : "text-pass"}>{s.failed} differ</span>
                </span>
              </div>
            ))}
          </div>
          {handwrittenMissed && (
            <p className="mt-4 rounded-lg border border-money/30 bg-money-bg px-3 py-2 text-sm">
              <span className="font-medium text-money">Hand-written tests would have approved this change.</span>{" "}
              <span className="text-muted">All {sample!.total} passed. The generated tests found {failing.length} differences.</span>
            </p>
          )}
          {run.dropped.length > 0 && (
            <details className="mt-4 text-xs">
              <summary className="cursor-pointer text-muted">{run.dropped.length} generated record(s) rejected by layout validation</summary>
              <ul className="mt-2 space-y-1 font-mono text-faint">
                {run.dropped.slice(0, 20).map((d, k) => <li key={k}>{JSON.stringify(d.record)} — {d.why}</li>)}
              </ul>
            </details>
          )}
        </section>

        <section className="rounded-xl border border-line bg-panel p-5">
          <h2 className="font-medium">Findings</h2>
          <p className="mt-1 text-xs text-faint">Grouped and classified by code from the field-by-field diff. No model involved.</p>
          {findings.length === 0 ? (
            <p className="mt-4 text-sm text-muted">{compileFailed ? "No output to compare: the program did not compile." : "No differences. The modified program is behaviorally equivalent on every case."}</p>
          ) : (
            <ul className="mt-4 space-y-3">
              {findings.map((f) => (
                <li key={f.field + f.cls} className="rounded-lg border border-line bg-panel-2 p-3">
                  <div className="flex flex-wrap items-center gap-2 text-sm">
                    <span className={CLASS_TONE + " font-mono text-xs"}>{f.cls}</span>
                    <span className="font-mono">{f.field}</span>
                    <span className="ml-auto font-mono text-xs text-muted">{f.count} case{f.count === 1 ? "" : "s"}</span>
                  </div>
                  {f.detail && <p className="mt-1.5 text-xs text-muted">{f.detail}</p>}
                  {f.maxDelta > 0 && <p className="mt-1 font-mono text-xs text-faint">largest difference per record: {f.maxDelta.toFixed(2)}</p>}
                </li>
              ))}
            </ul>
          )}
          {run.explanation && (
            <div className="mt-4 rounded-lg border border-accent/30 bg-accent-bg p-3">
              <div className="text-xs font-medium text-accent">AI explanation · does not affect the verdict</div>
              <p className="mt-1 whitespace-pre-wrap text-sm text-muted">{run.explanation}</p>
            </div>
          )}
        </section>
      </div>

      {/* Cases + code */}
      <div className="grid gap-6 xl:grid-cols-[1.15fr_1fr]">
        <section className="flex min-w-0 flex-col overflow-hidden rounded-xl border border-line bg-panel">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-2.5">
            <span className="text-sm font-medium">Cases</span>
            <div className="flex rounded-lg border border-line-strong p-0.5 text-xs">
              {(["fail", "all"] as const).map((k) => (
                <button key={k} onClick={() => { setFilter(k); setLimit(100); }}
                  className={`rounded-md px-2.5 py-1 ${filter === k ? "bg-panel-2 text-fg" : "text-muted"}`}>
                  {k === "fail" ? `Differences (${failing.length})` : `All (${run.results.length})`}
                </button>
              ))}
            </div>
          </div>
          <div className="max-h-[520px] overflow-auto">
            <table className="w-full font-mono text-xs">
              <thead className="sticky top-0 z-10 bg-panel-2 text-left text-faint">
                <tr>
                  <th className="px-3 py-2 font-normal">#</th>
                  <th className="px-2 py-2 font-normal">source</th>
                  {inputFields.map((f) => <th key={f.name} className={`px-2 py-2 font-normal ${f.kind === "alnum" ? "" : "text-right"}`}>{f.name.toLowerCase()}</th>)}
                  <th className="px-2 py-2 text-right font-normal">expected</th>
                  <th className="px-2 py-2 text-right font-normal">actual</th>
                  <th className="px-3 py-2 font-normal">result</th>
                </tr>
              </thead>
              <tbody>
                {shown.map((r, k) => {
                  const c = caseById.get(r.caseId);
                  const dec = c ? decodeRecord(c.record, run.inputLayout) : {};
                  const d = r.diffs[0];
                  const ok = r.outcome === "match";
                  const sel = r.caseId === selected;
                  return (
                    <tr key={`${r.caseId}-${k}`} onClick={() => setSelected(r.caseId)}
                      title={c?.reason}
                      className={`row-in cursor-pointer border-t border-line ${sel ? "bg-accent-bg" : "hover:bg-panel-2"}`}
                      style={{ animationDelay: `${Math.min(k, 40) * 12}ms` }}>
                      <td className="px-3 py-1.5 text-faint">{r.caseId}</td>
                      <td className="px-2 py-1.5">{c && <Chip className={SOURCE_TONE[c.source]}>{SOURCE_LABEL[c.source]}</Chip>}</td>
                      {inputFields.map((f) => <td key={f.name} className={`px-2 py-1.5 ${f.kind === "alnum" ? "text-muted" : "text-right"}`}>{dec[f.name] || "␣"}</td>)}
                      <td className="px-2 py-1.5 text-right">{d ? d.expected : r.expected.trim().split(/\s+/).at(-1)}</td>
                      <td className={`px-2 py-1.5 text-right ${ok ? "" : "text-fail"}`}>{d ? d.actual : r.actual.trim().split(/\s+/).at(-1) || "—"}</td>
                      <td className="px-3 py-1.5">
                        {ok ? <span className="text-pass">match</span> : <span className={CLASS_TONE}>{d?.diffClass ?? r.outcome.replace("_", " ")}</span>}
                      </td>
                    </tr>
                  );
                })}
                {shown.length === 0 && (
                  <tr><td colSpan={inputFields.length + 5} className="px-4 py-8 text-center text-muted">No differences.</td></tr>
                )}
              </tbody>
            </table>
          </div>
          {total > limit && (
            <button onClick={() => setLimit((l) => l + 200)} className="border-t border-line py-2 text-xs text-muted hover:text-fg">Show more ({total - limit} hidden)</button>
          )}
          {selectedResult && caseById.get(selectedResult.caseId) && (
            <div className="border-t border-line bg-panel-2 px-4 py-3 text-xs">
              <div className="text-faint">case {selectedResult.caseId} · {caseById.get(selectedResult.caseId)!.reason}</div>
              <div className="mt-1 font-mono text-muted">input  <span className="text-fg">{JSON.stringify(selectedResult.input)}</span></div>
              <div className="font-mono text-muted">orig   <span className="text-pass">{JSON.stringify(selectedResult.expected)}</span></div>
              <div className="font-mono text-muted">mod    <span className={selectedResult.outcome === "match" ? "text-pass" : "text-fail"}>{JSON.stringify(selectedResult.actual)}</span></div>
            </div>
          )}
        </section>

        <CodeDiff rows={rows} marks={marks}
          caption={marks.length && selectedResult?.diffs[0] ? `highlighted: changed lines feeding ${selectedResult.diffs[0].field}` : undefined} />
      </div>

      <SignOff run={run} />

      {/* Evidence */}
      <section className="rounded-xl border border-line bg-panel p-5">
        <h2 className="font-medium">Evidence</h2>
        <dl className="mt-4 grid gap-x-8 gap-y-2 font-mono text-xs sm:grid-cols-[160px_1fr]">
          <dt className="text-faint">executor</dt><dd>{run.env.executor ?? "—"}</dd>
          <dt className="text-faint">compiler</dt><dd>{run.env.compiler} <span className="text-muted">{run.env.flags.join(" ")}</span></dd>
          <dt className="text-faint">original sha256</dt><dd className="break-all">{run.original.sha256}</dd>
          <dt className="text-faint">modified sha256</dt><dd className="break-all">{run.modified.sha256}</dd>
          <dt className="text-faint">test input sha256</dt><dd className="break-all">{run.env.inputSha256}</dd>
          <dt className="text-faint">input layout</dt><dd>{run.inputLayout.recordName} · {run.inputLayout.recordLength} bytes · {run.inputLayout.fields.map((f) => `${f.name} ${f.pic}`).join(", ")}</dd>
          <dt className="text-faint">output layout</dt><dd>{run.outputLayout.recordName} · {run.outputLayout.recordLength} bytes · {run.outputLayout.fields.map((f) => `${f.name} ${f.pic}`).join(", ")}</dd>
          <dt className="text-faint">exit codes</dt><dd>original {String(run.original.exitCode)} · modified {String(run.modified.exitCode)}</dd>
          <dt className="text-faint">timing</dt><dd>original {run.original.ms} ms · modified {run.modified.ms} ms · total {(run.impact.runMs / 1000).toFixed(1)} s</dd>
          {run.warnings.length > 0 && (<><dt className="text-faint">warnings</dt><dd className="text-money">{run.warnings.join(" · ")}</dd></>)}
        </dl>
        <p className="mt-5 border-t border-line pt-4 text-xs text-muted">
          The verdict comes from executing both programs and diffing their output, not from a model. A person decides whether to approve this change.
        </p>
      </section>
    </div>
  );
}
