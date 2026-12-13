import { z } from "zod";
import { ensureDefaultSuites, runs, suites } from "@/lib/app/regress";
import { fail, json, type Ctx } from "@/lib/app/http";

export const runtime = "nodejs";

export async function GET(_: Request, { params }: Ctx<{ id: string }>) {
  return json(await ensureDefaultSuites((await params).id));
}

const Case = z.object({ name: z.string().max(120), job: z.string().max(8), description: z.string().max(2000).default(""), datasets: z.array(z.string().max(60)).optional() });
const Body = z.object({
  name: z.string().trim().min(1).max(120),
  description: z.string().max(2000).default(""),
  cases: z.array(Case).max(100).optional(),
  /** create from the failures of a previous run */
  fromRun: z.object({ suiteId: z.string(), runId: z.string(), include: z.enum(["fail", "fail+error"]).default("fail+error") }).optional(),
});

export async function POST(req: Request, { params }: Ctx<{ id: string }>) {
  const id = (await params).id;
  const b = Body.safeParse(await req.json().catch(() => null));
  if (!b.success) return fail("invalid body");
  let cases = b.data.cases ?? [];
  let origin: { runId: string; note: string } | undefined;
  if (b.data.fromRun) {
    const run = await runs.get(id, b.data.fromRun.suiteId, b.data.fromRun.runId);
    const src = await suites.get(id, b.data.fromRun.suiteId);
    if (!run || !src) return fail("run not found", 404);
    const bad = run.cases.filter((c) => c.status === "fail" || (b.data.fromRun!.include === "fail+error" && c.status === "error"));
    // keep the cycle order and the jobs that feed them: include every case up to the last failure
    const lastIdx = Math.max(...bad.map((c) => src.cases.findIndex((x) => x.id === c.caseId)));
    cases = src.cases.slice(0, lastIdx + 1).map((c) => ({ ...c, datasets: bad.find((x) => x.caseId === c.id)?.datasets.map((d) => d.dsn.replace(/\.G\d{4}V00$/, "")) }));
    origin = { runId: run.id, note: `${bad.length} failing case(s) from "${src.name}" run ${run.id}` };
  }
  if (!cases.length) return fail("a suite needs at least one case");
  const s = await suites.create(id, { name: b.data.name, description: b.data.description, cases, origin });
  return json(s, 201);
}
