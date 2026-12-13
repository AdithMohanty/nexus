import { getJob } from "@/lib/app/runtime";
import { fail, json, type Ctx } from "@/lib/app/http";

export const runtime = "nodejs";

/** GET: one finished PROD job with steps and spool (opened as a tab in the workbench). */
export async function GET(_: Request, { params }: Ctx<{ id: string; jobid: string }>) {
  const { id, jobid } = await params;
  const job = await getJob(id, jobid).catch(() => null);
  return job ? json(job) : fail("job not found", 404);
}
