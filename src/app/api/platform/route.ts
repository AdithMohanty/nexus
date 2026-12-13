import { z } from "zod";
import { platformStatus, probeSandbox } from "@/lib/app/platform";
import { fail, json } from "@/lib/app/http";

export const runtime = "nodejs";
export const maxDuration = 120;

/** GET: which Vercel services the workbench is using (no secrets, only presence). */
export async function GET() {
  return json(await platformStatus());
}

const Body = z.object({ action: z.literal("probe-sandbox") });

/** POST {action:"probe-sandbox"}: connect to the persistent Vercel Sandbox and check GnuCOBOL. */
export async function POST(req: Request) {
  const b = Body.safeParse(await req.json().catch(() => null));
  if (!b.success) return fail("unknown action");
  return json(await probeSandbox());
}
