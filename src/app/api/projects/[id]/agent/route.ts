import { createAgentUIStreamResponse } from "ai";
import { createWorkbenchAgent, type AgentContext } from "@/lib/agent/agent";
import type { Ctx } from "@/lib/app/http";

export const runtime = "nodejs";
export const maxDuration = 300;

/** POST: chat with the workbench agent (AI SDK UI message stream). */
export async function POST(req: Request, { params }: Ctx<{ id: string }>) {
  const { messages, context } = (await req.json()) as { messages: unknown[]; context?: AgentContext };
  const agent = createWorkbenchAgent((await params).id, context ?? {});
  return createAgentUIStreamResponse({
    agent,
    uiMessages: messages,
    // show the real cause (e.g. AI Gateway credit not set up) instead of a generic error
    onError: (e) => (e instanceof Error ? e.message : String(e)),
    redactToolErrors: false,
  });
}
