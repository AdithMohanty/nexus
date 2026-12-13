import { z } from "zod";
import { changeSets } from "@/lib/app/regress";
import { fail, json, type Ctx } from "@/lib/app/http";

export const runtime = "nodejs";

export async function GET(_: Request, { params }: Ctx<{ id: string; cid: string }>) {
  const { id, cid } = await params;
  const cs = await changeSets.get(id, cid);
  return cs ? json(cs) : fail("not found", 404);
}

const Body = z.object({ name: z.string().trim().min(1).max(120).optional(), description: z.string().max(2000).optional(), files: z.record(z.string(), z.string().max(400_000)).optional() });

/** PUT: update a change set (name, description, or the full map of changed program sources). */
export async function PUT(req: Request, { params }: Ctx<{ id: string; cid: string }>) {
  const { id, cid } = await params;
  const cs = await changeSets.get(id, cid);
  if (!cs) return fail("not found", 404);
  const b = Body.safeParse(await req.json().catch(() => null));
  if (!b.success) return fail("invalid body");
  const next = { ...cs, ...b.data };
  await changeSets.save(next);
  return json(next);
}
