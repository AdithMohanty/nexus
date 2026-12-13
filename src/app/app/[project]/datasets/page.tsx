import Link from "next/link";
import { getProject, layoutForDsn } from "@/lib/app/projects";
import { bootState, region } from "@/lib/app/runtime";
import { Badge, Empty, PageHeader } from "@/components/ui";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export default async function Datasets({ params }: { params: Promise<{ project: string }> }) {
  const { project } = await params;
  const { analysis } = await getProject(project);
  const booted = await bootState(project).catch(() => null);
  const cat = booted ? await (await region(project)).catalog() : null;
  const list = cat ? Object.values(cat.datasets).sort((a, b) => a.dsn.localeCompare(b.dsn)) : [];
  const tone = { KSDS: "accent", PS: "neutral", GDG: "money", PO: "pass", AIX: "neutral", PATH: "neutral", ESDS: "neutral", RRDS: "neutral" } as const;
  return (
    <div>
      <PageHeader title="Data sets" subtitle="The PROD region's catalog. Record layouts come from the copybooks of the programs that read and write each data set." />
      <div className="p-6">
        {!cat ? <Empty>Start the PROD region to build the catalog.</Empty> : (
          <div className="overflow-hidden rounded-xl border border-line">
            <table className="w-full font-mono text-xs">
              <thead className="bg-panel-2 text-left text-faint"><tr><th className="px-4 py-2 font-normal">DSNAME</th><th className="px-3 py-2 font-normal">DSORG</th><th className="px-3 py-2 text-right font-normal">LRECL</th><th className="px-3 py-2 font-normal">KEYS</th><th className="px-3 py-2 font-normal">LAYOUT</th><th className="px-4 py-2 font-normal">DETAIL</th></tr></thead>
              <tbody>
                {list.map((d) => {
                  const lay = layoutForDsn(analysis, d.dsn, d.lrecl);
                  return (
                    <tr key={d.dsn} className="border-t border-line hover:bg-panel-2/50">
                      <td className="px-4 py-1.5">{d.file && d.dsorg !== "PO" ? <Link href={`/app/${project}/datasets/${encodeURIComponent(d.dsn)}`} className="text-accent hover:underline">{d.dsn}</Link> : <span className="text-muted">{d.dsn}</span>}</td>
                      <td className="px-3 py-1.5"><Badge tone={tone[d.dsorg]}>{d.dsorg}</Badge></td>
                      <td className="px-3 py-1.5 text-right text-faint">{d.lrecl ?? ""}</td>
                      <td className="px-3 py-1.5 text-faint">{d.keys ? `(${d.keys.len},${d.keys.off})` : ""}{d.aix?.length ? ` +${d.aix.length} AIX` : ""}</td>
                      <td className="px-3 py-1.5 text-muted">{lay?.recordName ?? ""}</td>
                      <td className="px-4 py-1.5 text-faint">{d.gdg ? `limit ${d.gdg.limit} · ${d.gdg.generations.length} gen` : d.relate ? `→ ${d.relate}` : ""}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
