"use client";

import { useState } from "react";
import Link from "next/link";
import type { JobResult } from "@/lib/zsim/system";
import { Badge, Retcode } from "@/components/ui";

/** SDSF-style view of a finished job: steps, data set dispositions, and every spool file. */
export function JobOutput({ job, project }: { job: JobResult; project: string }) {
  const [sel, setSel] = useState(0);
  const f = job.spool[sel];
  return (
    <div className="overflow-hidden rounded-xl border border-line bg-panel">
      <div className="flex flex-wrap items-center gap-3 border-b border-line px-4 py-3">
        <span className="font-mono text-sm text-accent">{job.jobid}</span>
        <span className="font-mono text-sm font-semibold">{job.jobname}</span>
        <Retcode value={job.retcode} />
        <span className="text-xs text-faint">region {job.region} · owner {job.owner} · {new Date(job.submitted).toLocaleTimeString()} · {(job.ms / 1000).toFixed(2)}s</span>
      </div>
      <div className="grid lg:grid-cols-[320px_1fr]">
        <div className="border-b border-line lg:border-b-0 lg:border-r">
          <div className="px-4 pt-3 text-[11px] uppercase tracking-wider text-faint">Steps</div>
          <table className="w-full font-mono text-xs">
            <tbody>
              {job.steps.map((s) => (
                <tr key={s.name} className="border-t border-line first:border-t-0" title={s.reason}>
                  <td className="px-4 py-1.5">{s.name}</td>
                  <td className="px-2 py-1.5 text-muted">{s.program}</td>
                  <td className="px-4 py-1.5 text-right">{s.executed ? <Retcode value={s.completion} /> : <Badge>{s.completion}</Badge>}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {job.steps.some((s) => s.reason) && <div className="px-4 pb-2 text-[11px] text-money">{job.steps.filter((s) => s.reason).map((s) => `${s.name}: ${s.reason}`).join(" · ")}</div>}
          <div className="px-4 pt-3 text-[11px] uppercase tracking-wider text-faint">Data sets</div>
          <ul className="max-h-48 overflow-y-auto px-4 pb-3 font-mono text-[11px]">
            {job.datasets.map((d, i) => (
              <li key={i} className="flex items-center justify-between gap-2 py-0.5">
                <Link href={`/app/${project}/datasets/${encodeURIComponent(d.dsn)}`} className="truncate text-muted hover:text-fg">{d.dsn}</Link>
                <Badge tone={d.action === "READ" ? "neutral" : d.action === "DELETED" || d.action === "ROLLED OFF" ? "fail" : "money"}>{d.action}</Badge>
              </li>
            ))}
          </ul>
          <div className="px-4 pt-1 text-[11px] uppercase tracking-wider text-faint">Spool</div>
          <ul className="px-2 pb-3">
            {job.spool.map((s, i) => (
              <li key={i}>
                <button onClick={() => setSel(i)} className={`flex w-full items-center justify-between rounded px-2 py-1 font-mono text-xs ${i === sel ? "bg-panel-2 text-fg" : "text-muted hover:text-fg"}`}>
                  <span>{s.ddname}</span><span className="text-[10px] text-faint">{s.stepname} · {s.records}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
        <pre className="max-h-[560px] min-h-64 overflow-auto bg-bg/60 p-4 font-mono text-[11px] leading-relaxed text-fg">{f?.text ?? ""}</pre>
      </div>
    </div>
  );
}
