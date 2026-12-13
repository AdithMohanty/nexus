import Link from "next/link";
import { notFound } from "next/navigation";
import { getProject } from "@/lib/app/projects";
import { bootState } from "@/lib/app/runtime";
import { ProjectNav } from "@/components/app/ProjectNav";
import { AgentDock } from "@/components/agent/AgentDock";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export default async function ProjectLayout({ children, params }: { children: React.ReactNode; params: Promise<{ project: string }> }) {
  const { project } = await params;
  let data;
  try { data = await getProject(project); } catch { notFound(); }
  const { analysis } = data;
  const boot = await bootState(project).catch(() => null);
  const t = analysis.totals;
  return (
    <div className="flex min-h-[calc(100vh-3.5rem)]">
      <aside className="sticky top-14 hidden h-[calc(100vh-3.5rem)] w-60 shrink-0 flex-col border-r border-line bg-panel/40 md:flex">
        <div className="border-b border-line px-4 py-4">
          <Link href={`/app/${project}`} className="block">
            <div className="text-sm font-semibold">{analysis.manifest.name}</div>
            <div className="mt-0.5 font-mono text-[11px] text-faint">{analysis.manifest.system}</div>
          </Link>
          <div className="mt-3 flex items-center gap-2 text-xs">
            <span className={`h-2 w-2 rounded-full ${boot ? "bg-pass" : "bg-line-strong"}`} />
            <span className="text-muted">PROD region {boot ? "online" : "not started"}</span>
          </div>
        </div>
        <ProjectNav project={project} counts={{ programs: t.programs, jobs: t.jobs, datasets: analysis.datasets.length, copybooks: t.copybooks }} />
        <div className="mt-auto border-t border-line px-4 py-3 text-[11px] leading-relaxed text-faint">
          {t.lines.toLocaleString()} lines · {t.rules.toLocaleString()} rules
          <br />Simulated z/OS batch · GnuCOBOL
        </div>
      </aside>
      <div className="min-w-0 flex-1">{children}</div>
      <AgentDock project={project} />
    </div>
  );
}
