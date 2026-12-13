import { z } from "zod";
import { changeSets } from "@/lib/app/regress";
import { newId } from "@/lib/app/docs";
import { fail, json, type Ctx } from "@/lib/app/http";

export const runtime = "nodejs";

export async function GET(_: Request, { params }: Ctx<{ id: string }>) {
  return json(await changeSets.list((await params).id));
}

const Body = z.object({ name: z.string().trim().min(1).max(120), description: z.string().max(2000).default(""), files: z.record(z.string(), z.string().max(400_000)).default({}) });

export async function POST(req: Request, { params }: Ctx<{ id: string }>) {
  const b = Body.safeParse(await req.json().catch(() => null));
  if (!b.success) return fail("name required");
  const now = new Date().toISOString();
  const cs = { id: newId("cs"), projectId: (await params).id, ...b.data, createdAt: now, updatedAt: now };
  await changeSets.save(cs);
  return json(cs, 201);
}
