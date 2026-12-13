import { createHash } from "node:crypto";
import { getDoc, putDoc } from "./docs";

/**
 * Daily caps on AI assistant messages so a shared link cannot spend the AI Gateway budget.
 * Counts live in the same store as everything else (Vercel Blob on Vercel, files locally).
 * Defaults: 100 messages per day in total, 15 per visitor. Override with AGENT_DAILY_LIMIT and
 * AGENT_DAILY_LIMIT_PER_VISITOR; set either to 0 to turn the assistant off.
 */
const total = Number(process.env.AGENT_DAILY_LIMIT ?? 100);
const perVisitor = Number(process.env.AGENT_DAILY_LIMIT_PER_VISITOR ?? 15);

export async function takeAgentQuota(req: Request): Promise<{ ok: true } | { ok: false; error: string }> {
  const day = new Date().toISOString().slice(0, 10);
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || req.headers.get("x-real-ip") || "local";
  const visitor = createHash("sha256").update(ip).digest("hex").slice(0, 16); // no raw IPs stored
  const path = `quota/agent/${day}`;
  const q = (await getDoc<{ total: number; by: Record<string, number> }>(path)) ?? { total: 0, by: {} };
  if (q.total >= total) return { ok: false, error: `The AI assistant has reached today's limit of ${total} messages for this deployment. Everything else (editing, running tests, verifying) still works.` };
  if ((q.by[visitor] ?? 0) >= perVisitor) return { ok: false, error: `You have used today's ${perVisitor} AI assistant messages. Editing, running tests and verifying still work.` };
  q.total++; q.by[visitor] = (q.by[visitor] ?? 0) + 1;
  await putDoc(path, q);
  return { ok: true };
}
