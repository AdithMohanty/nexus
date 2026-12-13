import Link from "next/link";
import { getProject } from "@/lib/app/projects";
import { ensureDefaultSuites, runs } from "@/lib/app/regress";
import { Badge, PageHeader } from "@/components/ui";
import { NewSuiteButton } from "@/components/suites/NewSuiteButton";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export default async function Suites({ params }: { params: Promise<{ project: string }> }) {
  const { project } = await params;
  const { analysis } = await getProject(project);
  const list = await ensureDefaultSuites(project);
  const rows = await Promise.all(list.map(async (s) => ({ s, history: await runs.list(project, s.id) })));
  return (
    <div>
      <PageHeader title="Test suites" subtitle="Regression suites run your change and production side by side in isolated TEST regions, then compare every data set the jobs touched."
        actions={<NewSuiteButton project={project} jobs={analysis.jobs.map((j) => ({ name: j.name, description: j.description }))} />} />
      <div className="grid gap-4 p-6 lg:grid-cols-2">
        {rows.map(({ s, history }) => {
          const last = history.at(-1);
          return (
            <Link key={s.id} href={`/app/${project}/suites/${s.id}`} className="rounded-xl border border-line bg-panel p-5 hover:border-line-strong">
              <div className="flex items-start justify-between gap-3">
                <div><div className="font-semibold">{s.name}</div><div className="mt-1 text-sm text-muted">{s.description}</div></div>
                {last ? <Badge tone={last.status === "pass" ? "pass" : "fail"}>{last.status.toUpperCase()}</Badge> : <Badge>not run</Badge>}
              </div>
              <div className="mt-3 font-mono text-xs text-faint">{s.cases.map((c) => c.job).join(" → ")}</div>
              <div className="mt-4 flex items-end gap-1" aria-label="Run history">
                {history.slice(-24).map((r) => {
                  const total = r.cases.length || 1;
                  return (
                    <div key={r.id} title={`${new Date(r.startedAt).toLocaleString()} · ${r.counts.pass}/${total} passed${r.changeSetName ? ` · ${r.changeSetName}` : ""}`} className="flex h-8 w-2.5 flex-col-reverse overflow-hidden rounded-sm bg-panel-2">
                      <div className="bg-pass/80" style={{ height: `${(r.counts.pass / total) * 100}%` }} />
                      <div className="bg-fail" style={{ height: `${((r.counts.fail + r.counts.error) / total) * 100}%` }} />
                    </div>
                  );
                })}
                {!history.length && <span className="text-xs text-faint">No runs yet</span>}
                {history.length > 0 && <span className="ml-2 text-xs text-faint">{history.length} run{history.length === 1 ? "" : "s"}</span>}
              </div>
              {s.origin && <div className="mt-3 text-[11px] text-money">Created from {s.origin.note}</div>}
            </Link>
          );
        })}
      </div>
    </div>
  );
}
