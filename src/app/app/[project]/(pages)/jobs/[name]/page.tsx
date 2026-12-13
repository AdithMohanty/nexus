import { notFound } from "next/navigation";
import { getProject } from "@/lib/app/projects";
import { changeSets } from "@/lib/app/regress";
import { Card, PageHeader } from "@/components/ui";
import { CobolEditor } from "@/components/code/CobolEditor";
import { SubmitJob } from "@/components/jobs/SubmitJob";

export const runtime = "nodejs";

export default async function JobPage({ params }: { params: Promise<{ project: string; name: string }> }) {
  const { project, name } = await params;
  const { files, analysis } = await getProject(project);
  const jcl = files.jcl[name.toUpperCase()];
  const job = analysis.jobs.find((j) => j.name === name.toUpperCase());
  if (!jcl || !job) notFound();
  const cs = (await changeSets.list(project)).map((c) => ({ id: c.id, name: c.name }));
  return (
    <div>
      <PageHeader crumbs={[{ href: `/app/${project}`, label: analysis.manifest.name }, { href: `/app/${project}/jobs`, label: "Jobs" }]} title={<span className="font-mono">{job.name}</span>} subtitle={job.description} />
      <div className="grid gap-6 p-6 xl:grid-cols-[1fr_1fr]">
        <Card title="JCL" pad={false}><div className="h-[480px]"><CobolEditor value={jcl} readOnly language="jcl" /></div></Card>
        <Card title="Steps">
          <ol className="space-y-3">
            {job.steps.map((s) => (
              <li key={s.name} className="rounded-lg border border-line p-3">
                <div className="flex items-center gap-2 font-mono text-xs"><span className="text-fg">{s.name}</span><span className="text-faint">EXEC</span><span className="text-accent">{s.program}</span></div>
                <ul className="mt-2 space-y-0.5 font-mono text-[11px] text-muted">
                  {s.dds.map((d) => <li key={d.ddname}><span className="inline-block w-24 text-faint">{d.ddname}</span>{d.dsn ?? (d.sysout ? "SYSOUT=*" : d.instream ? "* (in-stream)" : "DUMMY")} {d.dsn && <span className="text-faint">{d.disp}</span>}</li>)}
                </ul>
              </li>
            ))}
          </ol>
        </Card>
        <div className="xl:col-span-2"><SubmitJob project={project} job={job.name} changeSets={cs} /></div>
      </div>
    </div>
  );
}
