import { z } from "zod";
import { DROID_MODEL_LABEL, droidAvailable, listDroidRuns, startDroid } from "@/lib/droid/runner";
import { fail, json, type Ctx } from "@/lib/app/http";

export const runtime = "nodejs";

/** GET: whether droid can run here, which model it uses, and past/recorded runs. */
export async function GET(_: Request, { params }: Ctx<{ id: string }>) {
  const id = (await params).id;
  const a = await droidAvailable();
  return json({ available: a.ok, reason: a.reason, model: DROID_MODEL_LABEL, runs: await listDroidRuns(id) });
}

const Body = z.object({ task: z.string().trim().min(1).max(2000), auto: z.enum(["low", "medium"]).default("medium"),
  batchId: z.string().regex(/^[a-z0-9]{4,32}$/).optional(), role: z.string().trim().min(1).max(40).optional() });

/** POST: start a headless `droid exec` run on a task; poll GET /droid/:rid for its steps. */
export async function POST(req: Request, { params }: Ctx<{ id: string }>) {
  const b = Body.safeParse(await req.json().catch(() => null));
  if (!b.success) return fail("task required");
  try {
    const run = await startDroid({ projectId: (await params).id, task: b.data.task, auto: b.data.auto, batchId: b.data.batchId, role: b.data.role, workbenchUrl: new URL(req.url).origin });
    return json(run, 201);
  } catch (e) { return fail(e, 409); }
}
