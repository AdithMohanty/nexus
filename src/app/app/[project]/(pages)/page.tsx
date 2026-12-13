import Link from "next/link";
import { getProject } from "@/lib/app/projects";
import { bootState, jobHistory } from "@/lib/app/runtime";
import { ensureDefaultSuites, runs } from "@/lib/app/regress";
import { Badge, Card, PageHeader, Retcode, Stat } from "@/components/ui";
import { BootButton } from "@/components/app/BootButton";
import { SystemMap } from "@/components/app/SystemMap";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export default async function Overview({ params }: { params: Promise<{ project: string }> }) {
  const { project } = await params;
  const { analysis: a } = await getProject(project);
  const [boot, jobs, suiteList] = await Promise.all([bootState(project).catch(() => null), jobHistory(project, "PROD", 8).catch(() => []), ensureDefaultSuites(project)]);
  const lastRuns = await Promise.all(suiteList.map(async (s) => ({ s, r: (await runs.list(project, s.id)).at(-1) })));
  const t = a.totals;
  const base = `/app/${project}`;
  return (
    <div>
      <PageHeader title={a.manifest.name} subtitle={a.manifest.description} actions={<div className="flex gap-2"><BootButton project={project} booted={Boolean(boot)} /><Link href={`${base}/workbench`} className="inline-flex items-center rounded-lg bg-fg px-3 py-1.5 text-sm font-medium text-bg hover:bg-fg/90">Open workbench</Link></div>} />
      <div className="space-y-6 p-6">
        <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
          <Stat label="Programs" value={t.programs} hint={`${t.batch} batch · ${t.online} online (CICS)`} />
          <Stat label="Copybooks" value={t.copybooks} />
          <Stat label="JCL jobs" value={t.jobs} />
          <Stat label="Data sets" value={a.datasets.length} hint="referenced by JCL" />
          <Stat label="Lines of COBOL" value={t.lines.toLocaleString()} />
          <Stat label="Business rules" value={t.rules.toLocaleString()} hint="extracted statements" tone="accent" />
        </div>

        <div className="grid gap-6 xl:grid-cols-[1.4fr_1fr]">
          <Card title="Batch system map" actions={<span className="text-xs text-faint">jobs → programs → data sets</span>} pad={false}>
            <SystemMap analysis={a} project={project} />
          </Card>
          <div className="space-y-6">
            <Card title="Test suites" actions={<Link href={`${base}/suites`} className="text-xs text-muted hover:text-fg">All suites →</Link>}>
              <ul className="space-y-2">
                {lastRuns.map(({ s, r }) => (
                  <li key={s.id}>
                    <Link href={`${base}/suites/${s.id}`} className="flex items-center justify-between gap-3 rounded-lg border border-line bg-panel-2/50 px-3 py-2 hover:border-line-strong">
                      <div className="min-w-0">
                        <div className="truncate text-sm">{s.name}</div>
                        <div className="text-xs text-faint">{s.cases.length} jobs · {s.cases.map((c) => c.job).join(" → ")}</div>
                      </div>
                      {r ? <Badge tone={r.status === "pass" ? "pass" : "fail"}>{r.status.toUpperCase()} {r.counts.pass}/{r.cases.length}</Badge> : <Badge>not run</Badge>}
                    </Link>
                  </li>
                ))}
              </ul>
            </Card>
            <Card title="PROD region · recent jobs" actions={<Link href={`${base}/output`} className="text-xs text-muted hover:text-fg">Job output →</Link>} pad={false}>
              {!boot ? (
                <p className="p-4 text-sm text-muted">The PROD region isn&apos;t started. Starting it seeds the data sets and runs the setup jobs ({a.manifest.setupJobs.join(", ")}) to define and load VSAM files and GDG bases.</p>
              ) : (
                <table className="w-full font-mono text-xs">
                  <tbody>
                    {jobs.map((j) => (
                      <tr key={j.jobid} className="border-t border-line first:border-t-0">
                        <td className="px-4 py-2"><Link href={`${base}/output/${j.jobid}`} className="text-accent hover:underline">{j.jobid}</Link></td>
                        <td className="px-2 py-2">{j.jobname}</td>
                        <td className="px-2 py-2 text-faint">{j.owner}</td>
                        <td className="px-4 py-2 text-right"><Retcode value={j.retcode} /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </Card>
          </div>
        </div>
        <p className="text-xs text-faint">Source: {a.manifest.source}</p>
      </div>
    </div>
  );
}
