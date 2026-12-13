import { notFound } from "next/navigation";
import { getProject } from "@/lib/app/projects";
import { getJob } from "@/lib/app/runtime";
import { PageHeader } from "@/components/ui";
import { JobOutput } from "@/components/jobs/JobOutput";

export const runtime = "nodejs";

export default async function JobOutputPage({ params }: { params: Promise<{ project: string; jobid: string }> }) {
  const { project, jobid } = await params;
  const { analysis } = await getProject(project);
  const job = await getJob(project, jobid);
  if (!job) notFound();
  return (
    <div>
      <PageHeader crumbs={[{ href: `/app/${project}`, label: analysis.manifest.name }, { href: `/app/${project}/output`, label: "Job output" }]} title={<span className="font-mono">{job.jobid} {job.jobname}</span>} />
      <div className="p-6"><JobOutput job={job} project={project} /></div>
    </div>
  );
}
