import { getProject, layoutForDsn } from "@/lib/app/projects";
import { loadLibrary, region } from "@/lib/app/runtime";
import { numericValue, sliceField } from "@/lib/layout/record";
import { Badge, Empty, PageHeader } from "@/components/ui";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export default async function DatasetPage({ params, searchParams }: { params: Promise<{ project: string; dsn: string }>; searchParams: Promise<{ raw?: string }> }) {
  const { project, dsn: enc } = await params;
  const dsn = decodeURIComponent(enc);
  const raw = (await searchParams).raw === "1";
  const { analysis } = await getProject(project);
  const r = await region(project);
  const cat = await r.catalog().catch(() => null);
  // GDG base → latest generation
  const entry = cat?.datasets[dsn];
  const target = entry?.dsorg === "GDG" ? entry.gdg?.generations.at(-1) : dsn;
  const data = target ? await r.readDataset(target, await loadLibrary(project)).catch(() => null) : null;
  const layout = target ? layoutForDsn(analysis, target, data?.ds.lrecl) : undefined;
  const refs = analysis.datasets.find((d) => d.dsn === dsn || d.dsn === dsn.replace(/\.G\d{4}V00$/, ""));
  const fields = layout?.fields.filter((f) => f.name !== "FILLER" && !/^FILLER/.test(f.name)) ?? [];
  const show = (rec: string, f: (typeof fields)[number]) => { const v = sliceField(rec, f); const n = f.kind === "alnum" ? null : numericValue(v, f); return n === null ? v.trimEnd() : n.toFixed(f.scale); };
  return (
    <div>
      <PageHeader crumbs={[{ href: `/app/${project}`, label: analysis.manifest.name }, { href: `/app/${project}/datasets`, label: "Data sets" }]}
        title={<span className="font-mono text-lg">{dsn}</span>}
        subtitle={<span className="flex flex-wrap items-center gap-2">{data && <><Badge tone="accent">{data.ds.dsorg}</Badge><span>{data.records.length} records · LRECL {data.ds.lrecl}</span></>}{target !== dsn && target && <span className="font-mono text-xs">latest generation {target}</span>}{layout && <span>layout <span className="font-mono">{layout.recordName}</span></span>}</span>}
        actions={layout && <a href={raw ? "?" : "?raw=1"} className="text-xs text-muted hover:text-fg">{raw ? "Decoded view" : "Raw records"}</a>} />
      <div className="space-y-4 p-6">
        {!data ? <Empty>Not cataloged in PROD yet. Run the job that creates it.</Empty> : (
          <div className="overflow-auto rounded-xl border border-line">
            {layout && !raw ? (
              <table className="w-full font-mono text-[11px]">
                <thead className="sticky top-0 bg-panel-2 text-left text-faint"><tr><th className="px-3 py-2 font-normal">#</th>{fields.map((f) => <th key={f.name + f.start} className={`whitespace-nowrap px-3 py-2 font-normal ${f.kind === "alnum" ? "" : "text-right"}`}>{f.name}</th>)}</tr></thead>
                <tbody>
                  {data.records.slice(0, 300).map((rec, i) => (
                    <tr key={i} className="border-t border-line hover:bg-panel-2/50">
                      <td className="px-3 py-1 text-faint">{i + 1}</td>
                      {fields.map((f) => <td key={f.name + f.start} className={`whitespace-nowrap px-3 py-1 ${f.kind === "alnum" ? "" : "text-right"}`}>{show(rec, f)}</td>)}
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <pre className="p-4 font-mono text-[11px] leading-relaxed">{data.records.slice(0, 300).map((x, i) => `${String(i + 1).padStart(5)} ${x}`).join("\n")}</pre>
            )}
          </div>
        )}
        {refs && (
          <div className="rounded-xl border border-line bg-panel p-4 text-xs">
            <div className="mb-2 font-medium">Used by</div>
            <ul className="space-y-1 font-mono text-muted">{refs.usedBy.map((u, i) => <li key={i}>{u.job} · {u.step} · {u.program} · DD {u.ddname} · DISP={u.disp}</li>)}</ul>
          </div>
        )}
      </div>
    </div>
  );
}
