import { z } from "zod";
import { getDroidRun, saveRecording, stopDroid } from "@/lib/droid/runner";
import { fail, json, type Ctx } from "@/lib/app/http";

export const runtime = "nodejs";

export async function GET(_: Request, { params }: Ctx<{ id: string; rid: string }>) {
  const { id, rid } = await params;
  const run = await getDroidRun(id, rid);
  return run ? json(run) : fail("not found", 404);
}

/** DELETE: stop a running droid. */
export async function DELETE(_: Request, { params }: Ctx<{ id: string; rid: string }>) {
  const { id, rid } = await params;
  return (await stopDroid(id, rid)) ? json({ stopped: true }) : fail("not running", 404);
}

const Body = z.object({ action: z.literal("record") });

/** POST {action:"record"}: save a finished run into the repo so deployments can replay it. */
export async function POST(req: Request, { params }: Ctx<{ id: string; rid: string }>) {
  const { id, rid } = await params;
  if (!Body.safeParse(await req.json().catch(() => null)).success) return fail("unknown action");
  try { return json(await saveRecording(id, rid)); } catch (e) { return fail(e, 409); }
}
