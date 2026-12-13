import Link from "next/link";
import { getProject, listProjects } from "@/lib/app/projects";
import { bootState } from "@/lib/app/runtime";
import { PageHeader } from "@/components/ui";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const metadata = { title: "Projects" };

export default async function ProjectsPage() {
  const projects = await listProjects();
  const rows = await Promise.all(projects.map(async (m) => ({ m, a: (await getProject(m.id)).analysis, boot: await bootState(m.id).catch(() => null) })));
  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader title="Projects" subtitle="COBOL systems loaded into the workbench. Each runs in its own simulated z/OS batch environment." />
      <div className="grid gap-4 p-6 md:grid-cols-2">
        {rows.map(({ m, a, boot }) => (
          <Link key={m.id} href={`/app/${m.id}`} className="group rounded-xl border border-line bg-panel p-5 transition hover:border-line-strong hover:bg-panel-2">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="text-lg font-semibold tracking-tight">{m.name}</div>
                <div className="font-mono text-xs text-faint">{m.system}</div>
              </div>
              <span className="flex items-center gap-1.5 text-xs text-muted"><span className={`h-2 w-2 rounded-full ${boot ? "bg-pass" : "bg-line-strong"}`} />{boot ? "PROD online" : "not started"}</span>
            </div>
            <p className="mt-3 line-clamp-3 text-sm leading-relaxed text-muted">{m.description}</p>
            <div className="mt-4 grid grid-cols-4 gap-2 font-mono text-xs">
              {[["programs", a.totals.programs], ["copybooks", a.totals.copybooks], ["jobs", a.totals.jobs], ["lines", a.totals.lines.toLocaleString()]].map(([k, v]) => (
                <div key={k as string} className="rounded-lg border border-line bg-bg/40 px-2 py-1.5"><div className="text-fg">{v}</div><div className="text-[10px] text-faint">{k}</div></div>
              ))}
            </div>
          </Link>
        ))}
        <div className="rounded-xl border border-dashed border-line-strong p-5 text-sm text-muted">
          <div className="font-medium text-fg">Add a system</div>
          <p className="mt-2 leading-relaxed">Drop a folder into <code className="font-mono text-xs">projects/</code> with <code className="font-mono text-xs">cbl/</code>, <code className="font-mono text-xs">cpy/</code>, <code className="font-mono text-xs">jcl/</code>, seed data and a <code className="font-mono text-xs">project.json</code> listing seed data sets and setup jobs. It appears here, analyzed, with its own environment.</p>
        </div>
      </div>
    </div>
  );
}
