import Link from "next/link";
import { notFound } from "next/navigation";
import { getProject } from "@/lib/app/projects";
import { SystemMap } from "@/components/app/SystemMap";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const metadata = { title: "Data flow" };

/** One project's batch data flow: job → program → the data sets it reads and writes, worked out from its JCL and COBOL. */
export default async function DataFlowPage({ params }: { params: Promise<{ project: string }> }) {
  const { project } = await params;
  let data;
  try { data = await getProject(project); } catch { notFound(); }
  const a = data.analysis;
  const jobs = a.jobs.filter((j) => a.manifest.batchJobs.includes(j.name));
  return (
    <div className="mx-auto max-w-[1200px] px-6 pb-20">
      <div className="flex gap-3 pt-5 text-xs">
        <Link href="/app" className="text-muted hover:text-fg">← Projects</Link><span className="text-faint">{a.manifest.name}</span>
        <Link href={`/app/${project}/workbench`} className="text-accent hover:underline">Open IDE →</Link>
      </div>
      <header className="mt-4">
        <h1 className="text-3xl font-semibold tracking-tight">{a.manifest.name} data flow</h1>
        <p className="mt-2 max-w-2xl text-base text-muted">Which batch job runs which program, and which data sets each program reads and writes. Worked out by reading the JCL and COBOL.</p>
      </header>
      <div className="mt-6 overflow-hidden rounded-xl border border-line bg-panel p-3"><SystemMap analysis={a} project={project} /></div>
      <h2 className="mt-8 text-sm font-semibold">The batch jobs, in order</h2>
      <ol className="mt-3 grid gap-2 sm:grid-cols-2">
        {jobs.map((j) => (
          <li key={j.name} className="rounded-lg border border-line bg-panel px-3 py-2 text-xs">
            <Link href={`/app/${project}/workbench?open=${j.name}`} className="font-mono text-sm text-fg hover:underline">{j.name}</Link>
            <span className="ml-2 text-muted">{j.description}</span>
            <div className="mt-1 font-mono text-[10px] text-faint">programs: {j.programs.join(", ") || "utilities only"} · {j.datasets.length} data sets</div>
          </li>
        ))}
      </ol>
    </div>
  );
}
