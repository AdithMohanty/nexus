import { notFound } from "next/navigation";
import { getProject } from "@/lib/app/projects";
import { changeSets, ensureDefaultSuites } from "@/lib/app/regress";
import { PageHeader } from "@/components/ui";
import { ChangeEditor } from "@/components/changes/ChangeEditor";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export default async function ChangePage({ params, searchParams }: { params: Promise<{ project: string; cid: string }>; searchParams: Promise<{ program?: string }> }) {
  const { project, cid } = await params;
  const sp = await searchParams;
  const { analysis, files } = await getProject(project);
  const cs = await changeSets.get(project, cid);
  if (!cs) notFound();
  const suiteList = await ensureDefaultSuites(project);
  const programs = analysis.programs.map((p) => ({ name: p.name, kind: p.kind }));
  // production sources for every program in the change (for diff / revert)
  const production = Object.fromEntries(Object.keys(cs.files).map((p) => [p, files.programs[p] ?? ""]));
  return (
    <div>
      <PageHeader crumbs={[{ href: `/app/${project}`, label: analysis.manifest.name }, { href: `/app/${project}/changes`, label: "Changes" }]} title={cs.name} subtitle={cs.description || "Edit programs, compile, then run a suite against this change."} />
      <ChangeEditor project={project} change={cs} production={production} programs={programs} suites={suiteList.map((s) => ({ id: s.id, name: s.name }))} initialProgram={sp.program} />
    </div>
  );
}
