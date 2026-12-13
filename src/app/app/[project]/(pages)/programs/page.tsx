import Link from "next/link";
import { getProject } from "@/lib/app/projects";
import { Badge, PageHeader } from "@/components/ui";

export const runtime = "nodejs";

export default async function Programs({ params }: { params: Promise<{ project: string }> }) {
  const { project } = await params;
  const { analysis: a } = await getProject(project);
  const tone = { batch: "accent", online: "money", subprogram: "neutral" } as const;
  return (
    <div>
      <PageHeader title="Programs" subtitle={`${a.totals.batch} batch programs run in the simulator; ${a.totals.online} online CICS programs are analyzed (rules, data flow) but need a CICS region to execute.`} />
      <div className="p-6">
        <div className="overflow-hidden rounded-xl border border-line">
          <table className="w-full text-sm">
            <thead className="bg-panel-2 text-left text-xs text-faint">
              <tr><th className="px-4 py-2 font-normal">Program</th><th className="px-3 py-2 font-normal">Type</th><th className="px-3 py-2 text-right font-normal">Lines</th><th className="px-3 py-2 text-right font-normal">Rules</th><th className="px-3 py-2 font-normal">Files (DD)</th><th className="px-3 py-2 font-normal">Copybooks</th><th className="px-4 py-2 font-normal">Run by</th></tr>
            </thead>
            <tbody>
              {a.programs.map((p) => (
                <tr key={p.name} className="border-t border-line hover:bg-panel-2/50">
                  <td className="px-4 py-2"><Link href={`/app/${project}/programs/${p.name}`} className="font-mono text-accent hover:underline">{p.name}</Link></td>
                  <td className="px-3 py-2"><Badge tone={tone[p.kind]}>{p.kind}</Badge></td>
                  <td className="px-3 py-2 text-right font-mono text-xs">{p.lines}</td>
                  <td className="px-3 py-2 text-right font-mono text-xs">{p.rules}</td>
                  <td className="px-3 py-2 font-mono text-[11px] text-muted">{p.files.map((f) => f.ddname).join(" ") || "—"}</td>
                  <td className="px-3 py-2 font-mono text-[11px] text-faint">{p.copybooks.slice(0, 4).join(" ")}{p.copybooks.length > 4 ? ` +${p.copybooks.length - 4}` : ""}</td>
                  <td className="px-4 py-2 font-mono text-[11px]">{p.jobs.map((j) => <Link key={j} href={`/app/${project}/jobs/${j}`} className="mr-2 text-muted hover:text-fg">{j}</Link>)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
