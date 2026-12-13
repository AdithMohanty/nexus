"use client";

import { useCallback, useState } from "react";
import Link from "next/link";
import { SuiteWorkbench } from "@/components/suites/SuiteWorkbench";
import { DroidPanel } from "@/components/verify/DroidPanel";
import type { Suite, SuiteRun } from "@/lib/app/regress";

export type Hunk = { kind: "same" | "del" | "add" | "gap"; no?: number; text: string };
type CS = { id: string; name: string; programs: string[] };

/**
 * The Verify screen: one change set against one suite. Left: what changed, the run pipeline,
 * progression and field-by-field diffs. Right: a Factory droid that can fix the change set
 * until the suite passes.
 */
export function VerifyScreen({ project, projectName, suites, suite, history, changeSets, diffs, jobs, initialChange, initialRun }: {
  project: string; projectName: string; suites: { id: string; name: string; jobs: string[] }[]; suite: Suite; history: SuiteRun[];
  changeSets: CS[]; diffs: Record<string, { program: string; hunks: Hunk[] }[]>; jobs: { name: string; description: string }[];
  initialChange?: string; initialRun?: string;
}) {
  const [changeId, setChangeId] = useState(initialChange ?? history.at(-1)?.changeSetId ?? changeSets[0]?.id ?? "");
  const onChangeId = useCallback((id: string) => setChangeId(id), []);
  const cs = changeSets.find((c) => c.id === changeId);
  const last = [...history].reverse().find((r) => (r.changeSetId ?? "") === changeId);
  const task = cs
    ? `Change set ${cs.id} edits ${cs.programs.join(", ")}${last?.status === "fail" ? ` and the "${suite.name}" suite fails` : ""}. Find any difference from production in the change set copy, fix it in that same change set so the output matches production exactly, and rerun the "${suite.name}" suite until it passes.`
    : `Run the "${suite.name}" suite against production and report the verdict.`;

  return (
    <div className="mx-auto max-w-[1600px]">
      <div className="flex flex-wrap items-end gap-4 border-b border-line px-6 pb-3 pt-5">
        <div>
          <div className="flex gap-3 text-xs"><Link href="/app" className="text-muted hover:text-fg">← Projects</Link><span className="text-faint">{projectName}</span><Link href={`/app/${project}/workbench`} className="text-accent hover:underline">Open IDE →</Link></div>
          <h1 className="text-xl font-semibold tracking-tight">Verify changes</h1>
          <p className="mt-0.5 text-sm text-muted">Every change set is reviewed here before it goes to production: read the code diff, run it against production in isolated TEST regions, and fix anything that differs.</p>
        </div>
        <nav className="ml-auto flex flex-wrap gap-1 text-xs" aria-label="Suites">
          {suites.map((s) => (
            <Link key={s.id} href={`/app/${project}/verify?suite=${s.id}${changeId ? `&change=${changeId}` : ""}`} title={s.jobs.join(" → ")}
              className={`rounded-md border px-2.5 py-1.5 ${s.id === suite.id ? "border-fg/40 bg-panel-2 text-fg" : "border-line text-muted hover:text-fg"}`}>
              {s.name} <span className="font-mono text-faint">{s.jobs.length}</span>
            </Link>
          ))}
        </nav>
      </div>

      <div className="grid gap-0 lg:grid-cols-[240px_1fr] xl:grid-cols-[240px_1fr_380px]">
        <ChangeList project={project} changeSets={changeSets} history={history} diffs={diffs} selected={changeId} suiteName={suite.name} onSelect={setChangeId} />
        <div className="min-w-0">
          {cs ? <ChangeCard project={project} cs={cs} diff={diffs[cs.id] ?? []} />
            : <p className="mx-6 mt-6 rounded-xl border border-line bg-panel px-4 py-3 text-sm text-muted">Running production sources only (no change set). Use this to confirm the suite passes before reviewing changes.</p>}
          <SuiteWorkbench key={`${suite.id}:${history.length}:${changeId}`} project={project} suite={suite} history={history}
            changeSets={changeSets} jobs={jobs} initialChange={changeId} initialRun={initialRun} onChangeId={onChangeId} />
        </div>
        <aside className="border-line p-6 xl:sticky xl:top-0 xl:h-screen xl:border-l xl:pl-0 xl:pr-6">
          <div className="flex h-full min-h-[420px] flex-col xl:pl-6">
            <DroidPanel project={project} defaultTask={task} />
          </div>
        </aside>
      </div>
    </div>
  );
}

/** Review queue: each change set with its latest result on the selected suite. */
function ChangeList({ project, changeSets, history, diffs, selected, suiteName, onSelect }: {
  project: string; changeSets: CS[]; history: SuiteRun[]; diffs: Record<string, { program: string; hunks: Hunk[] }[]>; selected: string; suiteName: string; onSelect: (id: string) => void;
}) {
  const status = (id: string) => {
    const r = [...history].reverse().find((x) => (x.changeSetId ?? "") === id);
    const same = id && !(diffs[id] ?? []).some((d) => d.hunks.some((h) => h.kind !== "same" && h.kind !== "gap"));
    if (same) return { label: "No changes", tone: "text-faint" };
    if (!r) return { label: "Not tested", tone: "text-money" };
    return r.status === "pass" ? { label: `Passing ${r.counts.pass}/${r.cases.length}`, tone: "text-phosphor" } : { label: `Failing ${r.counts.pass}/${r.cases.length}`, tone: "text-fail" };
  };
  const row = (id: string, name: string, sub: string) => {
    const s = status(id);
    return (
      <li key={id || "prod"}>
        <button onClick={() => onSelect(id)} className={`w-full border-l-2 px-4 py-2.5 text-left ${selected === id ? "border-phosphor bg-panel-2" : "border-transparent hover:bg-panel-2/50"}`}>
          <div className="truncate text-sm">{name}</div>
          <div className="mt-0.5 flex justify-between gap-2 font-mono text-[10px]"><span className="truncate text-faint">{sub}</span><span className={s.tone}>{s.label}</span></div>
        </button>
      </li>
    );
  };
  return (
    <aside className="border-line lg:border-r">
      <div className="px-4 pb-2 pt-5 text-xs font-semibold uppercase tracking-wider text-muted">Change sets</div>
      <div className="px-4 pb-2 text-[11px] text-faint">Status on {suiteName}</div>
      <ul>
        {changeSets.map((c) => row(c.id, c.name, c.programs.join(", ") || "empty"))}
        {row("", "Production (no change)", "baseline")}
      </ul>
      {!changeSets.length && <p className="px-4 py-3 text-xs text-muted">No change sets yet. Edit a program in the <Link href={`/app/${project}/workbench`} className="text-accent hover:underline">Workbench</Link> and press Save or Run tests.</p>}
    </aside>
  );
}

function ChangeCard({ project, cs, diff }: { project: string; cs: CS; diff: { program: string; hunks: Hunk[] }[] }) {
  const lines = diff.reduce((n, d) => n + d.hunks.filter((h) => h.kind === "add" || h.kind === "del").length, 0);
  return (
    <section className="mx-6 mt-6 overflow-hidden rounded-xl border border-line bg-panel">
      <div className="flex flex-wrap items-center gap-3 border-b border-line px-4 py-2.5 text-sm">
        <span className="font-medium">What changed</span>
        <span className="text-accent">{cs.name}</span>
        <span className="font-mono text-xs text-faint">{cs.id} · {lines ? `${lines} changed line${lines === 1 ? "" : "s"}` : "same as production"}</span>
        <span className="ml-auto flex gap-3 text-xs">
          {cs.programs.map((p) => <Link key={p} href={`/app/${project}/workbench?open=${p}&change=${cs.id}`} className="text-accent hover:underline">Edit {p} in workbench →</Link>)}
        </span>
      </div>
      {diff.some((d) => d.hunks.length) ? (
        <div className="max-h-56 overflow-auto font-mono text-[11px] leading-5">
          {diff.filter((d) => d.hunks.length).map((d) => (
            <div key={d.program}>
              <div className="sticky top-0 bg-panel-2 px-4 py-1 text-faint">{d.program}.cbl</div>
              {d.hunks.map((h, i) => (
                <div key={i} className={`flex whitespace-pre ${h.kind === "add" ? "bg-pass-bg text-pass" : h.kind === "del" ? "bg-fail-bg text-fail" : "text-muted"}`}>
                  <span className="w-12 shrink-0 select-none pr-2 text-right text-faint">{h.no ?? ""}</span>
                  <span className="w-4 shrink-0 select-none">{h.kind === "add" ? "+" : h.kind === "del" ? "−" : ""}</span>
                  <span>{h.text}</span>
                </div>
              ))}
            </div>
          ))}
        </div>
      ) : <p className="px-4 py-3 text-sm text-muted">This change set has no differences from production yet. Edit a program in the workbench.</p>}
    </section>
  );
}
