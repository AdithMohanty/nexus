import { getProject, programDetail } from "@/lib/app/projects";
import { fail, json, type Ctx } from "@/lib/app/http";

export const runtime = "nodejs";

/** GET: program source, copybooks and extracted rules. */
export async function GET(_: Request, { params }: Ctx<{ id: string; name: string }>) {
  const { id, name } = await params;
  const { files, analysis } = await getProject(id);
  const d = programDetail(files, name.toUpperCase());
  if (!d) return fail("not found", 404);
  return json({ name: d.name, source: d.source, copybooks: d.copybooks, rules: d.rules?.rules ?? [], summary: analysis.programs.find((p) => p.name === d.name) });
}
