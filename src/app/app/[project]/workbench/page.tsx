import { notFound } from "next/navigation";
import { getProject } from "@/lib/app/projects";
import { bootState, jobHistory, region } from "@/lib/app/runtime";
import { changeSets, ensureDefaultSuites } from "@/lib/app/regress";
import { AgentDock } from "@/components/agent/AgentDock";
import { Workbench } from "@/components/workbench/Workbench";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const metadata = { title: "Workbench" };

export default async function WorkbenchPage({ params }: { params: Promise<{ project: string }> }) {
  const { project } = await params;
  let data;
  try { data = await getProject(project); } catch { notFound(); }
  const { files, analysis: a } = data;
  const boot = await bootState(project).catch(() => null);
  const [jobs, suiteList, cs, cat] = await Promise.all([
    boot ? jobHistory(project, "PROD", 30).catch(() => []) : [],
    ensureDefaultSuites(project),
    changeSets.list(project),
    boot ? region(project).then((r) => r.catalog()).catch(() => null) : null,
  ]);
  return (
    <div className="flex h-[calc(100vh-3.5rem)] overflow-hidden">
      <Workbench
        project={project}
        name={a.manifest.name}
        system={a.manifest.system}
        online={Boolean(boot)}
        programs={a.programs.map((p) => ({ name: p.name, kind: p.kind }))}
        copybooks={files.copybooks}
        jcl={files.jcl}
        jobDescriptions={Object.fromEntries(a.jobs.map((j) => [j.name, j.description]))}
        datasets={cat ? Object.values(cat.datasets).map((d) => ({ dsn: d.dsn, dsorg: String(d.dsorg), browsable: Boolean(d.file) && d.dsorg !== "PO" })).sort((x, y) => x.dsn.localeCompare(y.dsn)) : []}
        jobs={jobs.map((j) => ({ jobid: j.jobid, jobname: j.jobname, owner: j.owner, retcode: j.retcode, ended: j.ended }))}
        suites={suiteList.map((s) => ({ id: s.id, name: s.name, cases: s.cases.length, jobs: Object.fromEntries(s.cases.map((c) => [c.id, c.job])) }))}
        changeSets={cs.map((c) => ({ id: c.id, name: c.name, files: c.files }))}
      />
      <AgentDock project={project} />
    </div>
  );
}
