import Link from "next/link";
import { getProject, listProjects } from "@/lib/app/projects";
import { bootState } from "@/lib/app/runtime";
import { changeSets, ensureDefaultSuites, runs } from "@/lib/app/regress";
import { BootButton } from "@/components/app/BootButton";
import { StackPanel } from "@/components/app/StackPanel";
import { Badge, btn } from "@/components/ui";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const metadata = { title: "Projects" };

export default async function ProjectsPage() {
  const projects = await listProjects();
  const rows = await Promise.all(projects.map(async (m) => {
    const [{ analysis: a }, boot, suiteList, cs] = await Promise.all([getProject(m.id), bootState(m.id).catch(() => null), ensureDefaultSuites(m.id), changeSets.list(m.id)]);
    const last = (await Promise.all(suiteList.map((s) => runs.list(m.id, s.id)))).flat().sort((x, y) => x.startedAt.localeCompare(y.startedAt)).at(-1);
    return { m, a, boot, suites: suiteList.length, changes: cs.length, last };
  }));
  return (
    <div className="mx-auto max-w-6xl space-y-8 px-6 py-8">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Projects</h1>
        <p className="mt-1 text-sm text-muted">Each COBOL system runs in its own simulated z/OS batch environment. Open the workbench to change code, then verify the change against production.</p>
      </div>

      {rows.map(({ m, a, boot, suites, changes, last }) => (
        <section key={m.id} className="rounded-xl border border-line bg-panel p-5">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="min-w-0 max-w-2xl">
              <div className="flex items-center gap-3">
                <h2 className="text-lg font-semibold tracking-tight">{m.name}</h2>
                <span className="font-mono text-xs text-faint">{m.system}</span>
                <span className="flex items-center gap-1.5 text-xs text-muted"><span className={`h-2 w-2 rounded-full ${boot ? "bg-pass" : "bg-line-strong"}`} />{boot ? "PROD online" : "PROD not started"}</span>
              </div>
              <p className="mt-2 line-clamp-2 text-sm leading-relaxed text-muted">{m.description}</p>
            </div>
            <div className="flex flex-wrap gap-2">
              {!boot && <BootButton project={m.id} booted={false} />}
              <Link href={`/app/${m.id}/workbench`} className={boot ? btn.primary : btn.secondary}>Open IDE</Link>
              <Link href={`/app/${m.id}/verify`} className={btn.secondary}>Review changes</Link>
              <Link href={`/app/${m.id}/dataflow`} className={btn.secondary}>Data flow</Link>
            </div>
          </div>
          <div className="mt-4 grid grid-cols-3 gap-2 font-mono text-xs sm:grid-cols-6">
            {[["programs", a.totals.programs], ["JCL jobs", a.totals.jobs], ["lines", a.totals.lines.toLocaleString()], ["data sets", a.datasets.length], ["tests", suites], ["changes", changes]].map(([k, v]) => (
              <div key={k as string} className="rounded-lg border border-line bg-bg/40 px-2 py-1.5"><div className="text-fg">{v}</div><div className="text-[10px] text-faint">{k}</div></div>
            ))}
          </div>
          {last && (
            <Link href={`/app/${m.id}/verify?suite=${last.suiteId}&run=${last.id}${last.changeSetId ? `&change=${last.changeSetId}` : ""}`} className="mt-3 flex items-center gap-2 text-xs text-muted hover:text-fg">
              Last run <Badge tone={last.status === "pass" ? "pass" : "fail"}>{last.status.toUpperCase()} {last.counts.pass}/{last.cases.length}</Badge>
              {last.suiteName} · {last.changeSetName ?? "production"} · {new Date(last.startedAt).toLocaleString()} →
            </Link>
          )}
        </section>
      ))}

      <StackPanel />

      <p className="text-xs text-faint">
        To add a system, drop a folder into <code className="font-mono">projects/</code> with <code className="font-mono">cbl/</code>, <code className="font-mono">cpy/</code>, <code className="font-mono">jcl/</code>, seed data and a <code className="font-mono">project.json</code>.
      </p>
    </div>
  );
}
