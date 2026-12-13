import { getRun } from "@/lib/store";

export const runtime = "nodejs";

/** GET /api/runs/:id: the full Run JSON, for agents and the report page. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const run = await getRun((await params).id);
  return run ? Response.json(run) : Response.json({ error: "not found" }, { status: 404 });
}
