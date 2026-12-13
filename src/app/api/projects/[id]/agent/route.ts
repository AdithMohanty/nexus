import { createAgentUIStreamResponse } from "ai";
import { AGENT_MODEL, createWorkbenchAgent, type AgentContext } from "@/lib/agent/agent";
import { priceFor } from "@/lib/app/platform";
import { fail, type Ctx } from "@/lib/app/http";
import { takeAgentQuota } from "@/lib/app/quota";

export const runtime = "nodejs";
export const maxDuration = 300;

/** POST: chat with the workbench agent (AI SDK UI message stream through Vercel AI Gateway). */
export async function POST(req: Request, { params }: Ctx<{ id: string }>) {
  const quota = await takeAgentQuota(req);
  if (!quota.ok) return fail(quota.error, 429);
  const { messages, context } = (await req.json()) as { messages: unknown[]; context?: AgentContext };
  const agent = createWorkbenchAgent((await params).id, context ?? {});
  const price = priceFor(AGENT_MODEL);
  return createAgentUIStreamResponse({
    agent,
    uiMessages: messages,
    // token use and estimated Gateway cost per answer, shown in the agent console
    messageMetadata: ({ part }) => {
      if (part.type === "start") return { model: AGENT_MODEL };
      if (part.type === "finish") {
        const inputTokens = part.totalUsage.inputTokens ?? 0;
        const outputTokens = part.totalUsage.outputTokens ?? 0;
        return { model: AGENT_MODEL, inputTokens, outputTokens, costUSD: (inputTokens * price.inputPerM + outputTokens * price.outputPerM) / 1e6 };
      }
    },
    // show the real cause (e.g. AI Gateway credit not set up) instead of a generic error
    onError: (e) => (e instanceof Error ? e.message : String(e)),
    redactToolErrors: false,
  });
}
