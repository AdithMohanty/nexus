/** Helpers for route handlers. */
export const json = (data: unknown, status = 200) => Response.json(data, { status });
export const fail = (e: unknown, status = 400) => Response.json({ error: e instanceof Error ? e.message : String(e) }, { status });
export type Ctx<P> = { params: Promise<P> };

/** Server-sent events stream around an async job. */
export function sse(run: (send: (event: string, data: unknown) => void) => Promise<unknown>) {
  const enc = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const send = (event: string, data: unknown) => controller.enqueue(enc.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
      try { send("result", await run(send)); }
      catch (e) { send("error", { error: e instanceof Error ? e.message : String(e) }); }
      finally { controller.close(); }
    },
  });
  return new Response(stream, { headers: { "content-type": "text/event-stream", "cache-control": "no-cache, no-transform" } });
}
