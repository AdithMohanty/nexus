import { createHash } from "node:crypto";
import { z } from "zod";
import { getRun, saveRun } from "@/lib/store";

export const runtime = "nodejs";

const Body = z.object({
  status: z.enum(["approved", "rejected", "changes_requested"]),
  by: z.string().trim().min(1).max(80),
  comment: z.string().trim().max(2000).optional(),
});

/**
 * POST /api/runs/:id/signoff: record a reviewer decision. One decision per run;
 * the report hash at sign-off is stored so later tampering is detectable.
 */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const run = await getRun((await params).id);
  if (!run) return Response.json({ error: "not found" }, { status: 404 });
  if (run.signoff) return Response.json({ error: "already signed off", signoff: run.signoff }, { status: 409 });

  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "invalid request", detail: parsed.error.issues }, { status: 400 });

  const reportSha256 = createHash("sha256").update(JSON.stringify(run)).digest("hex");
  run.signoff = { ...parsed.data, at: new Date().toISOString(), reportSha256 };
  await saveRun(run);
  return Response.json(run.signoff);
}
