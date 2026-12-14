"use client";

import { useState } from "react";
import Link from "next/link";
import type { ProjectAnalysis } from "@/lib/app/projects";

/**
 * Batch flow: jobs (left) → programs/utilities (middle) → data sets (right).
 * Edges into a data set are writes (NEW/MOD/OLD), dashed edges are reads (SHR).
 */
export function SystemMap({ analysis: a, project }: { analysis: ProjectAnalysis; project: string }) {
  const [hover, setHover] = useState<string | null>(null);
  const jobs = a.jobs.filter((j) => a.manifest.batchJobs.includes(j.name));
  const order = (n: string) => a.manifest.batchJobs.indexOf(n);
  jobs.sort((x, y) => order(x.name) - order(y.name));

  type Edge = { from: string; to: string; write?: boolean };
  const programs: string[] = [];
  const datasets: string[] = [];
  const edges: Edge[] = [];
  const short = (d: string) => d.replace(/^AWS\.M2\.CARDDEMO\./, "").replace(/\.VSAM\.KSDS$/, " (KSDS)");
  for (const j of jobs) for (const s of j.steps) {
    const p = s.program || "?";
    if (["IEFBR14", "SDSF"].includes(p)) continue;
    if (!programs.includes(p)) programs.push(p);
    if (!edges.some((e) => e.from === `j:${j.name}` && e.to === `p:${p}`)) edges.push({ from: `j:${j.name}`, to: `p:${p}` });
    for (const d of s.dds) {
      if (!d.dsn || d.dsn.startsWith("&&") || d.sysout || /LOADLIB|\.PROC$|\.CNTL\(/.test(d.dsn)) continue;
      const ds = d.dsn.replace(/\([+-]?\d+\)$/, "");
      if (!datasets.includes(ds)) datasets.push(ds);
      const write = d.disp !== "SHR";
      if (!edges.some((e) => e.from === `p:${p}` && e.to === `d:${ds}` && e.write === write)) edges.push({ from: `p:${p}`, to: `d:${ds}`, write });
    }
  }
  const rowH = 26, top = 30;
  const colX = { j: 16, p: 230, d: 450 };
  const w = { j: 150, p: 150, d: 290 };
  const ys = (list: string[], total: number) => {
    const h = Math.max(total, list.length) * rowH;
    const gap = list.length > 1 ? (h - list.length * rowH) / (list.length - 1) : 0;
    return Object.fromEntries(list.map((n, i) => [n, top + i * (rowH + gap)]));
  };
  const rows = Math.max(jobs.length, programs.length, datasets.length);
  const yj = ys(jobs.map((j) => j.name), rows), yp = ys(programs, rows), yd = ys(datasets, rows);
  const pos = (id: string) => {
    const [k, n] = [id[0], id.slice(2)];
    if (k === "j") return { x: colX.j + w.j, y: yj[n] + 9, x0: colX.j };
    if (k === "p") return { x: colX.p + w.p, y: yp[n] + 9, x0: colX.p };
    return { x: colX.d + w.d, y: yd[n] + 9, x0: colX.d };
  };
  const height = top + rows * rowH + 10;
  const cobol = new Set(a.programs.map((p) => p.name));
  // hovering lights up the whole chain through that box: job → program → data set
  const lit = new Set<string>();
  if (hover) {
    lit.add(hover);
    const walk = (id: string, dir: "down" | "up") => {
      for (const e of edges) {
        const next = dir === "down" ? (e.from === id ? e.to : null) : (e.to === id ? e.from : null);
        if (next && !lit.has(next)) { lit.add(next); if (!next.startsWith("d:")) walk(next, dir); }
      }
    };
    if (hover.startsWith("d:")) { for (const e of edges) if (e.to === hover) { lit.add(e.from); walk(e.from, "up"); } }
    else { walk(hover, "down"); walk(hover, "up"); }
  }
  const dim = (id: string) => (hover && !lit.has(id) ? 0.2 : 1);
  const onEdge = (e: Edge) => !hover || (lit.has(e.from) && lit.has(e.to));
  const hv = (id: string) => ({ onMouseEnter: () => setHover(id), onMouseLeave: () => setHover(null), opacity: dim(id) });

  return (
    <div className="overflow-x-auto">
      <svg viewBox={`0 0 760 ${height}`} className="min-w-[680px]" role="img" aria-label="Batch jobs, programs and data sets">
        <text x={colX.j} y={16} className="fill-[var(--faint)] text-[10px] uppercase tracking-wider">Jobs</text>
        <text x={colX.p} y={16} className="fill-[var(--faint)] text-[10px] uppercase tracking-wider">Programs &amp; utilities</text>
        <text x={colX.d} y={16} className="fill-[var(--faint)] text-[10px] uppercase tracking-wider">Data sets</text>
        {edges.map((e, i) => {
          const a1 = pos(e.from), b1 = pos(e.to);
          const x1 = a1.x, y1 = a1.y, x2 = b1.x0, y2 = b1.y, mx = (x1 + x2) / 2;
          const stroke = e.write === undefined ? "var(--line-strong)" : e.write ? "rgba(251,191,36,0.55)" : "rgba(96,165,250,0.35)";
          return <path key={i} d={`M${x1},${y1} C${mx},${y1} ${mx},${y2} ${x2},${y2}`} fill="none" stroke={stroke} strokeWidth={hover && onEdge(e) ? 2.2 : 1.2} opacity={onEdge(e) ? 1 : 0.08} strokeDasharray={e.write === false ? "3 3" : undefined} />;
        })}
        {jobs.map((j) => (
          <Link key={j.name} href={`/app/${project}/jobs/${j.name}`} {...hv(`j:${j.name}`)}>
            <rect x={colX.j} y={yj[j.name]} width={w.j} height={18} rx={4} className="fill-[var(--panel-2)] stroke-[var(--line-strong)] hover:stroke-[var(--accent)]" />
            <text x={colX.j + 8} y={yj[j.name] + 13} className="fill-[var(--fg)] font-mono text-[10px]">{j.name}</text>
          </Link>
        ))}
        {programs.map((p) => (
          <Link key={p} href={cobol.has(p) ? `/app/${project}/programs/${p}` : `/app/${project}/jobs`} {...hv(`p:${p}`)}>
            <rect x={colX.p} y={yp[p]} width={w.p} height={18} rx={4} className={cobol.has(p) ? "fill-[var(--accent-bg)] stroke-[var(--accent)]/50" : "fill-[var(--panel-2)] stroke-[var(--line)]"} />
            <text x={colX.p + 8} y={yp[p] + 13} className={`font-mono text-[10px] ${cobol.has(p) ? "fill-[var(--accent)]" : "fill-[var(--muted)]"}`}>{p}{cobol.has(p) ? "" : " (utility)"}</text>
          </Link>
        ))}
        {datasets.map((d) => (
          <Link key={d} href={`/app/${project}/datasets/${encodeURIComponent(d)}`} {...hv(`d:${d}`)}>
            <rect x={colX.d} y={yd[d]} width={w.d} height={18} rx={4} className="fill-[var(--panel-2)] stroke-[var(--line)] hover:stroke-[var(--money)]" />
            <text x={colX.d + 8} y={yd[d] + 13} className="fill-[var(--fg)] font-mono text-[10px]">{short(d)}</text>
          </Link>
        ))}
      </svg>
      <div className="flex gap-4 border-t border-line px-4 py-2 text-[11px] text-faint">
        <span><span className="mr-1 inline-block h-0.5 w-4 bg-money/60 align-middle" />writes</span>
        <span><span className="mr-1 inline-block h-0.5 w-4 border-t border-dashed border-accent/60 align-middle" />reads</span>
        <span className="ml-auto">Hover any box to trace it · click to open it in the IDE</span>
      </div>
    </div>
  );
}
