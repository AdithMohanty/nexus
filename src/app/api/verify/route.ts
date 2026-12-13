import { z } from "zod";
import { verifyChange } from "@/lib/verify";
import { selectExecutor } from "@/lib/exec/select";
import { saveRun } from "@/lib/store";
import type { ProgressEvent } from "@/lib/exec/types";

export const runtime = "nodejs";
export const maxDuration = 300;

const MAX_SOURCE = 200_000;

const Body = z.object({
  original: z.string().min(1).max(MAX_SOURCE),
  modified: z.string().min(1).max(MAX_SOURCE),
  sampleInput: z.string().max(MAX_SOURCE).optional(),
  extraCases: z
    .array(z.object({
      record: z.string().max(4096),
      source: z.enum(["boundary", "adversarial", "sample"]).default("adversarial"),
      reason: z.string().max(500).default(""),
    }))
    .max(500)
    .optional(),
  includeBoundary: z.boolean().optional(),
  format: z.enum(["fixed", "free"]).optional(),
  parentRunId: z.string().max(64).optional(),
  assumptions: z
    .object({
      manualSteps: z.record(z.string(), z.number().min(0).max(10_000)).optional(),
      engineerRatePerHour: z.number().min(0).max(10_000).optional(),
      changesPerMonth: z.number().min(0).max(100_000).optional(),
      accounts: z.number().min(0).max(1e10).optional(),
      runsPerYear: z.number().min(0).max(100_000).optional(),
    })
    .optional(),
});

/**
 * POST /api/verify
 * Default: JSON response with the full Run.
 * With `Accept: text/event-stream`: streams progress events, then `result`.
 * Used by the web UI, the Factory droid skill and CI. See docs/SPEC.md §6.1.
 */
export async function POST(req: Request) {
  let body: z.infer<typeof Body>;
  try {
    body = Body.parse(await req.json());
  } catch (e) {
    return Response.json({ error: "invalid request", detail: e instanceof z.ZodError ? e.issues : String(e) }, { status: 400 });
  }

  const stream = req.headers.get("accept")?.includes("text/event-stream");
  const execute = async (onEvent?: (e: ProgressEvent) => void) => {
    const executor = selectExecutor();
    try {
      const run = await verifyChange({ ...body, executor, onEvent });
      await saveRun(run);
      return run;
    } finally {
      await executor.dispose?.();
    }
  };

  if (!stream) {
    try {
      const run = await execute();
      return Response.json({ ...run, reportUrl: new URL(`/report/${run.id}`, req.url).toString() });
    } catch (e) {
      return Response.json({ error: (e as Error).message }, { status: 422 });
    }
  }

  const enc = new TextEncoder();
  const sse = new ReadableStream({
    async start(controller) {
      const send = (event: string, data: unknown) =>
        controller.enqueue(enc.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
      send("progress", { type: "started" });
      try {
        const run = await execute((e) => send("progress", e));
        send("result", { ...run, reportUrl: new URL(`/report/${run.id}`, req.url).toString() });
      } catch (e) {
        send("error", { error: (e as Error).message });
      } finally {
        controller.close();
      }
    },
  });
  return new Response(sse, {
    headers: { "content-type": "text/event-stream", "cache-control": "no-cache, no-transform", connection: "keep-alive" },
  });
}
