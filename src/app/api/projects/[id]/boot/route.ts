import { ensureProd } from "@/lib/app/runtime";
import { fail, json, type Ctx } from "@/lib/app/http";

export const runtime = "nodejs";
export const maxDuration = 300;

/** POST: start (or rebuild with ?force=1) the project's PROD region. */
export async function POST(req: Request, { params }: Ctx<{ id: string }>) {
  try {
    const force = new URL(req.url).searchParams.get("force") === "1";
    return json(await ensureProd((await params).id, { force }));
  } catch (e) { return fail(e, 500); }
}
