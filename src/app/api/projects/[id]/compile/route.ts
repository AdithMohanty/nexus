import { z } from "zod";
import { getShell } from "@/lib/app/runtime";
import { getProject } from "@/lib/app/projects";
import { buildLoadLibrary } from "@/lib/zsim/system";
import { fail, json, type Ctx } from "@/lib/app/http";

export const runtime = "nodejs";
export const maxDuration = 120;

const Body = z.object({ program: z.string().max(8), source: z.string().max(400_000) });

/** POST: compile one program (with the project's copybooks) and return the compiler listing. */
export async function POST(req: Request, { params }: Ctx<{ id: string }>) {
  const b = Body.safeParse(await req.json().catch(() => null));
  if (!b.success) return fail("program and source required");
  try {
    const { files } = await getProject((await params).id);
    const lib = await buildLoadLibrary(await getShell(), { sources: { [b.data.program]: b.data.source }, copybooks: files.copybooks });
    const r = lib.programs[b.data.program];
    return json({ ok: r?.ok ?? false, listing: r?.listing ?? "" });
  } catch (e) { return fail(e, 500); }
}
