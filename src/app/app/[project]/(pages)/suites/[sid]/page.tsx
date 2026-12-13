import { notFound } from "next/navigation";
import { getProject } from "@/lib/app/projects";
import { changeSets, runs, suites } from "@/lib/app/regress";
import { PageHeader } from "@/components/ui";
import { SuiteWorkbench } from "@/components/suites/SuiteWorkbench";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export default async function SuitePage({ params, searchParams }: { params: Promise<{ project: string; sid: string }>; searchParams: Promise<{ change?: string; run?: string }> }) {
  const { project, sid } = await params;
  const sp = await searchParams;
  const { analysis } = await getProject(project);
  const s = await suites.get(project, sid);
  if (!s) notFound();
  const [history, cs] = await Promise.all([runs.list(project, sid), changeSets.list(project)]);
  return (
    <div>
      <PageHeader crumbs={[{ href: `/app/${project}`, label: analysis.manifest.name }, { href: `/app/${project}/suites`, label: "Test suites" }]} title={s.name} subtitle={s.description} />
      <SuiteWorkbench project={project} suite={s} history={history} changeSets={cs.map((c) => ({ id: c.id, name: c.name, programs: Object.keys(c.files) }))}
        jobs={analysis.jobs.map((j) => ({ name: j.name, description: j.description }))} initialChange={sp.change} initialRun={sp.run} />
    </div>
  );
}
