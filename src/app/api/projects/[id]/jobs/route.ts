import { z } from "zod";
import { jobHistory, submitJob } from "@/lib/app/runtime";
import { changeSets } from "@/lib/app/regress";
import { fail, json, type Ctx } from "@/lib/app/http";

export const runtime = "nodejs";
export const maxDuration = 300;

export async function GET(_: Request, { params }: Ctx<{ id: string }>) {
  try { return json(await jobHistory((await params).id)); } catch (e) { return fail(e, 500); }
}

const Body = z.object({ job: z.string().max(8).optional(), jcl: z.string().max(100_000).optional(), changeSetId: z.string().max(64).optional() });

/** POST: submit a job (by member name or inline JCL) to the PROD region. With changeSetId, runs the changed programs. */
export async function POST(req: Request, { params }: Ctx<{ id: string }>) {
  const id = (await params).id;
  const b = Body.safeParse(await req.json().catch(() => null));
  if (!b.success || (!b.data.job && !b.data.jcl)) return fail("job or jcl required");
  try {
    const cs = b.data.changeSetId ? await changeSets.get(id, b.data.changeSetId) : null;
    return json(await submitJob(id, { job: b.data.job, jcl: b.data.jcl, overrides: cs?.files }));
  } catch (e) { return fail(e, 500); }
}
