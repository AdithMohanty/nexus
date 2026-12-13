import Link from "next/link";
import { getProject } from "@/lib/app/projects";
import { Badge, PageHeader } from "@/components/ui";

export const runtime = "nodejs";

export default async function Jobs({ params }: { params: Promise<{ project: string }> }) {
  const { project } = await params;
  const { analysis: a } = await getProject(project);
  const role = (n: string) => a.manifest.setupJobs.includes(n) ? "setup" : a.manifest.batchJobs.includes(n) ? "batch" : "other";
  return (
    <div>
      <PageHeader title="Jobs (JCL)" subtitle="Every JCL member in the project. Setup jobs build the environment; batch jobs are the production cycle." />
      <div className="p-6">
        <div className="overflow-hidden rounded-xl border border-line">
          <table className="w-full text-sm">
            <thead className="bg-panel-2 text-left text-xs text-faint"><tr><th className="px-4 py-2 font-normal">Job</th><th className="px-3 py-2 font-normal">Role</th><th className="px-3 py-2 font-normal">Description</th><th className="px-3 py-2 font-normal">Steps</th><th className="px-4 py-2 font-normal">Programs</th></tr></thead>
            <tbody>
              {a.jobs.map((j) => (
                <tr key={j.name} className="border-t border-line hover:bg-panel-2/50">
                  <td className="px-4 py-2"><Link href={`/app/${project}/jobs/${j.name}`} className="font-mono text-accent hover:underline">{j.name}</Link></td>
                  <td className="px-3 py-2"><Badge tone={role(j.name) === "batch" ? "accent" : role(j.name) === "setup" ? "neutral" : "neutral"}>{role(j.name)}</Badge></td>
                  <td className="px-3 py-2 text-muted">{j.description}</td>
                  <td className="px-3 py-2 font-mono text-[11px] text-faint">{j.steps.map((s) => s.program).join(" → ")}</td>
                  <td className="px-4 py-2 font-mono text-[11px]">{j.programs.join(" ")}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
