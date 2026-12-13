import { getProject, layoutForDsn } from "@/lib/app/projects";
import { loadLibrary, region } from "@/lib/app/runtime";
import { numericValue, sliceField } from "@/lib/layout/record";
import { fail, json, type Ctx } from "@/lib/app/http";

export const runtime = "nodejs";

/**
 * GET ?dsn=…: browse a PROD data set (first 300 records), decoded with its COBOL record layout
 * when one is known. A GDG base shows its latest generation.
 */
export async function GET(req: Request, { params }: Ctx<{ id: string }>) {
  const project = (await params).id;
  const dsn = new URL(req.url).searchParams.get("dsn")?.toUpperCase();
  if (!dsn) return fail("dsn required");
  try {
    const { analysis } = await getProject(project);
    const r = await region(project);
    const cat = await r.catalog().catch(() => null);
    const entry = cat?.datasets[dsn];
    const target = entry?.dsorg === "GDG" ? entry.gdg?.generations.at(-1) : dsn;
    const data = target ? await r.readDataset(target, await loadLibrary(project)).catch(() => null) : null;
    if (!data) return fail(`${dsn} is not cataloged in PROD yet. Run the job that creates it.`, 404);
    const layout = layoutForDsn(analysis, target!, data.ds.lrecl);
    const fields = layout?.fields.filter((f) => !/^FILLER/.test(f.name)) ?? [];
    const records = data.records.slice(0, 300);
    const rows = fields.length
      ? records.map((rec) => fields.map((f) => { const v = sliceField(rec, f); const n = f.kind === "alnum" ? null : numericValue(v, f); return n === null ? v.trimEnd() : n.toFixed(f.scale); }))
      : records.map((rec) => [rec]);
    const refs = analysis.datasets.find((d) => d.dsn === dsn || d.dsn === dsn.replace(/\.G\d{4}V00$/, ""));
    return json({
      dsn, target, dsorg: data.ds.dsorg, lrecl: data.ds.lrecl, total: data.records.length, layout: layout?.recordName ?? null,
      columns: fields.length ? fields.map((f) => ({ name: f.name, numeric: f.kind !== "alnum" })) : [{ name: "record", numeric: false }],
      rows, usedBy: refs?.usedBy.map((u) => `${u.job} · ${u.step} · ${u.program} · DD ${u.ddname} · DISP=${u.disp}`) ?? [],
    });
  } catch (e) { return fail(e, 500); }
}
