import { getRun } from "@/lib/store";
import { runToMarkdown } from "@/lib/report/markdown";

export const runtime = "nodejs";

/** GET /api/runs/:id/export: Markdown evidence bundle (?format=json for raw JSON). */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const run = await getRun((await params).id);
  if (!run) return Response.json({ error: "not found" }, { status: 404 });
  const url = new URL(req.url);
  if (url.searchParams.get("format") === "json") {
    return new Response(JSON.stringify(run, null, 2), {
      headers: { "content-type": "application/json", "content-disposition": `attachment; filename="verification-${run.id}.json"` },
    });
  }
  const md = runToMarkdown(run, new URL(`/report/${run.id}`, req.url).toString());
  return new Response(md, {
    headers: { "content-type": "text/markdown; charset=utf-8", "content-disposition": `attachment; filename="verification-${run.id}.md"` },
  });
}
