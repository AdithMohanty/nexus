import Link from "next/link";
import { getProject } from "@/lib/app/projects";
import { jobHistory } from "@/lib/app/runtime";
import { Empty, PageHeader, Retcode } from "@/components/ui";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export default async function Output({ params }: { params: Promise<{ project: string }> }) {
  const { project } = await params;
  const { analysis } = await getProject(project);
  const jobs = await jobHistory(project, "PROD", 200).catch(() => []);
  return (
    <div>
      <PageHeader title="Job output" subtitle="Held output for the PROD region (like SDSF ST): job log, JCL, system messages and every SYSOUT." />
      <div className="p-6">
        {!jobs.length ? <Empty>No jobs have run yet. Start the PROD region from the {analysis.manifest.name} overview.</Empty> : (
          <div className="overflow-hidden rounded-xl border border-line">
            <table className="w-full font-mono text-xs">
              <thead className="bg-panel-2 text-left text-faint"><tr><th className="px-4 py-2 font-normal">JOBID</th><th className="px-3 py-2 font-normal">JOBNAME</th><th className="px-3 py-2 font-normal">OWNER</th><th className="px-3 py-2 font-normal">STEPS</th><th className="px-3 py-2 font-normal">SUBMITTED</th><th className="px-3 py-2 text-right font-normal">ELAPSED</th><th className="px-4 py-2 text-right font-normal">RETCODE</th></tr></thead>
              <tbody>
                {jobs.map((j) => (
                  <tr key={j.jobid} className="border-t border-line hover:bg-panel-2/50">
                    <td className="px-4 py-1.5"><Link href={`/app/${project}/output/${j.jobid}`} className="text-accent hover:underline">{j.jobid}</Link></td>
                    <td className="px-3 py-1.5">{j.jobname}</td>
                    <td className="px-3 py-1.5 text-muted">{j.owner}</td>
                    <td className="px-3 py-1.5 text-faint">{j.steps.length}</td>
                    <td className="px-3 py-1.5 text-faint">{new Date(j.submitted).toLocaleString()}</td>
                    <td className="px-3 py-1.5 text-right text-faint">{(j.ms / 1000).toFixed(2)}s</td>
                    <td className="px-4 py-1.5 text-right"><Retcode value={j.retcode} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
