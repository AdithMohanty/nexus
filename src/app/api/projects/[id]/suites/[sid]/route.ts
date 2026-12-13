import { z } from "zod";
import { runs, suites } from "@/lib/app/regress";
import { fail, json, type Ctx } from "@/lib/app/http";
import { newId } from "@/lib/app/docs";

export const runtime = "nodejs";

export async function GET(_: Request, { params }: Ctx<{ id: string; sid: string }>) {
  const { id, sid } = await params;
  const s = await suites.get(id, sid);
  if (!s) return fail("not found", 404);
  return json({ suite: s, runs: await runs.list(id, sid) });
}

const Case = z.object({ id: z.string().optional(), name: z.string().max(120), job: z.string().max(8), description: z.string().max(2000).default(""), datasets: z.array(z.string()).optional() });
const Body = z.object({ name: z.string().trim().min(1).max(120).optional(), description: z.string().max(2000).optional(), cases: z.array(Case).max(100).optional() });

export async function PUT(req: Request, { params }: Ctx<{ id: string; sid: string }>) {
  const { id, sid } = await params;
  const s = await suites.get(id, sid);
  if (!s) return fail("not found", 404);
  const b = Body.safeParse(await req.json().catch(() => null));
  if (!b.success) return fail("invalid body");
  const next = { ...s, ...b.data, cases: b.data.cases ? b.data.cases.map((c) => ({ ...c, id: c.id ?? newId("c") })) : s.cases };
  await suites.save(next);
  return json(next);
}
