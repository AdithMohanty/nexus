import { notFound } from "next/navigation";
import { getProject, programDetail } from "@/lib/app/projects";
import { PageHeader, Badge } from "@/components/ui";
import { ProgramWorkspace } from "@/components/program/ProgramWorkspace";

export const runtime = "nodejs";

export default async function ProgramPage({ params }: { params: Promise<{ project: string; name: string }> }) {
  const { project, name } = await params;
  const { files, analysis } = await getProject(project);
  const d = programDetail(files, name.toUpperCase());
  const summary = analysis.programs.find((p) => p.name === name.toUpperCase());
  if (!d || !summary) notFound();
  return (
    <div>
      <PageHeader
        crumbs={[{ href: `/app/${project}`, label: analysis.manifest.name }, { href: `/app/${project}/programs`, label: "Programs" }]}
        title={<span className="font-mono">{d.name}</span>}
        subtitle={<span className="flex flex-wrap items-center gap-2"><Badge tone={summary.kind === "batch" ? "accent" : summary.kind === "online" ? "money" : "neutral"}>{summary.kind}</Badge>{summary.lines} lines · {summary.paragraphs} paragraphs · {summary.rules} rules · {d.copybooks.length} copybooks{summary.description ? ` · ${summary.description}` : ""}</span>}
      />
      <ProgramWorkspace project={project} name={d.name} source={d.source} rules={d.rules?.rules ?? []} paragraphs={d.rules?.paragraphs ?? []} files={summary.files} jobs={summary.jobs} copybooks={d.copybooks} calls={summary.calls} kind={summary.kind} />
    </div>
  );
}
