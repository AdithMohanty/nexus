import { z } from "zod";
import { runSuite } from "@/lib/app/regress";
import { fail, sse, type Ctx } from "@/lib/app/http";

export const runtime = "nodejs";
export const maxDuration = 300;

const Body = z.object({ changeSetId: z.string().max(64).optional(), caseIds: z.array(z.string()).max(100).optional() });

/** POST: run a suite (all cases, or only caseIds e.g. "rerun failed") against a change set; streams progress. */
export async function POST(req: Request, { params }: Ctx<{ id: string; sid: string }>) {
  const { id, sid } = await params;
  const b = Body.safeParse(await req.json().catch(() => ({})));
  if (!b.success) return fail("invalid body");
  return sse((send) => runSuite(id, sid, { ...b.data, onEvent: (e) => send("progress", e) }));
}
