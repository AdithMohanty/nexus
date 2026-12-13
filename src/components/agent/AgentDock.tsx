"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport, type UIMessage } from "ai";
import { StackChip, usePlatform, type StackPart } from "@/components/process/Stack";

/**
 * The assistant panel docked on the right of the workbench. It is opened from the workbench
 * (the "Ask AI" button, F9, or an "Ask AI" action next to a file or a failing run), never from a
 * floating button. The agent works through the same services as the UI and links to what it creates.
 * Each tool step shows which Vercel component is doing the work.
 */

const SUGGESTIONS = [
  "What does the nightly batch cycle do, job by job?",
  "Where is ACCT-CURR-BAL updated, and by which jobs?",
  "Change monthly interest to round instead of truncate, then test it",
];

const TOOL_LABEL: Record<string, string> = {
  project_overview: "Reading the system overview",
  search_code: "Searching the code",
  read_program: "Reading program",
  field_lineage: "Tracing field lineage",
  read_job: "Reading JCL",
  sample_dataset: "Sampling data set",
  create_suite: "Creating test suite",
  run_suite: "Running suite in TEST regions",
  latest_results: "Reading results",
  propose_edit: "Editing COBOL in a change set",
};

/** Which platform component does the work for each agent tool (shown while it runs). */
const TOOL_STACK: Record<string, StackPart[]> = {
  run_suite: ["sandbox", "engine"],
  propose_edit: ["blob", "gnucobol"],
  create_suite: ["blob"],
  sample_dataset: ["sandbox"],
};

function Markdownish({ text }: { text: string }) {
  // minimal rendering: links, **bold**, `code`, bullet lines; everything else as text
  const lines = text.split("\n");
  const inline = (s: string, k: number) => {
    const parts = s.split(/(\[[^\]]+\]\([^)]+\)|\*\*[^*]+\*\*|`[^`]+`)/g);
    return parts.map((p, i) => {
      const link = p.match(/^\[([^\]]+)\]\(([^)]+)\)$/);
      if (link) return link[2].startsWith("/") ? <Link key={`${k}-${i}`} href={link[2]} className="text-accent underline-offset-2 hover:underline">{link[1]}</Link> : <a key={`${k}-${i}`} href={link[2]} className="text-accent" target="_blank" rel="noreferrer">{link[1]}</a>;
      if (/^\*\*[^*]+\*\*$/.test(p)) return <strong key={`${k}-${i}`} className="font-semibold text-fg">{p.slice(2, -2)}</strong>;
      if (/^`[^`]+`$/.test(p)) return <code key={`${k}-${i}`} className="rounded bg-panel-2 px-1 font-mono text-[11px]">{p.slice(1, -1)}</code>;
      return <span key={`${k}-${i}`}>{p}</span>;
    });
  };
  return (
    <div className="space-y-1.5 text-[13px] leading-relaxed text-muted">
      {lines.map((l, i) => {
        if (!l.trim()) return <div key={i} className="h-1" />;
        const h = l.match(/^#{1,4}\s+(.*)$/);
        if (h) return <div key={i} className="pt-1 font-semibold text-fg">{inline(h[1], i)}</div>;
        const b = l.match(/^\s*[-*]\s+(.*)$/);
        if (b) return <div key={i} className="flex gap-2 pl-1"><span className="text-faint">•</span><span>{inline(b[1], i)}</span></div>;
        const n = l.match(/^\s*(\d+)\.\s+(.*)$/);
        if (n) return <div key={i} className="flex gap-2 pl-1"><span className="font-mono text-faint">{n[1]}.</span><span>{inline(n[2], i)}</span></div>;
        return <p key={i}>{inline(l, i)}</p>;
      })}
    </div>
  );
}

type ToolPart = { type: string; state: string; input?: Record<string, unknown>; output?: Record<string, unknown>; errorText?: string; toolCallId: string };

function ToolCard({ part, platform }: { part: ToolPart; platform: ReturnType<typeof usePlatform> }) {
  const name = part.type.replace(/^tool-/, "");
  const done = part.state === "output-available";
  const failed = part.state === "output-error" || Boolean(part.output?.error);
  const o = (part.output ?? {}) as Record<string, unknown>;
  const arg = (part.input?.name ?? part.input?.program ?? part.input?.query ?? part.input?.dsn ?? "") as string;
  return (
    <div className={`rounded-lg border px-3 py-2 text-xs ${failed ? "border-fail/30 bg-fail-bg" : "border-line bg-panel-2/60"}`}>
      <div className="flex items-center gap-2">
        {!done && !failed ? <span className="pulse-dot h-1.5 w-1.5 rounded-full bg-accent" /> : <span className={`h-1.5 w-1.5 rounded-full ${failed ? "bg-fail" : "bg-pass"}`} />}
        <span className="text-fg">{TOOL_LABEL[name] ?? name}</span>
        {arg && <span className="truncate font-mono text-faint">{String(arg)}</span>}
        <span className="ml-auto flex gap-1">{(TOOL_STACK[name] ?? []).map((p) => <StackChip key={p} part={p} platform={platform} active={!done} />)}</span>
      </div>
      {failed && <div className="mt-1 text-fail">{String(o.error ?? part.errorText ?? "failed")}</div>}
      {done && name === "run_suite" && !o.error && (
        <div className="mt-1.5 flex flex-wrap items-center gap-2">
          <span className={`rounded px-1.5 py-0.5 font-mono text-[10px] ${o.status === "pass" ? "bg-pass-bg text-pass" : "bg-fail-bg text-fail"}`}>{String(o.status).toUpperCase()}</span>
          <span className="text-muted">{(o.counts as { pass: number })?.pass}/{(o.cases as unknown[])?.length} jobs passed · {String(o.change)}</span>
          {o.prodUntouched ? <span className="text-pass">PROD untouched</span> : null}
          {typeof o.url === "string" && <Link href={o.url} className="ml-auto text-accent hover:underline">Open in Verify →</Link>}
        </div>
      )}
      {done && (name === "create_suite" || name === "propose_edit") && typeof o.url === "string" && (
        <div className="mt-1.5 flex items-center gap-2">
          {name === "propose_edit" && <span className={o.compiles ? "text-pass" : "text-fail"}>{o.compiles ? "✓ compiles" : "✗ compile errors"}</span>}
          <span className="text-muted">{String(o.changeSet ?? o.name ?? "")}</span>
          <Link href={o.url} className="ml-auto text-accent hover:underline">{name === "propose_edit" ? "Verify it →" : "Open in Verify →"}</Link>
        </div>
      )}
    </div>
  );
}

type Meta = { model?: string; inputTokens?: number; outputTokens?: number; costUSD?: number };

export function AgentDock({ project, onClose, ask }: { project: string; onClose: () => void; ask?: { text: string; n: number } | null }) {
  const path = usePathname();
  const router = useRouter();
  const platform = usePlatform();
  const [input, setInput] = useState("");
  const ctx = useRef<{ changeSetId?: string; program?: string }>({});
  const end = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const h = (e: Event) => { ctx.current = { ...ctx.current, ...(e as CustomEvent).detail }; };
    window.addEventListener("workbench:context", h);
    return () => window.removeEventListener("workbench:context", h);
  }, []);

  const transport = useMemo(() => new DefaultChatTransport({
    api: `/api/projects/${project}/agent`,
    body: () => ({ context: { path, changeSetId: ctx.current.changeSetId, program: ctx.current.program } }),
  }), [project, path]);

  // the conversation survives closing the panel and leaving the page (this browser only)
  const chatKey = `assistant:${project}`;
  const [saved] = useState<UIMessage[]>(() => { try { return JSON.parse(localStorage.getItem(chatKey) ?? "[]"); } catch { return []; } });
  const { messages, sendMessage, setMessages, status, stop, error } = useChat({ id: chatKey, transport, messages: saved });
  const busy = status === "submitted" || status === "streaming";
  useEffect(() => {
    if (busy) return;
    try { localStorage.setItem(chatKey, JSON.stringify(messages.slice(-40))); } catch { /* full or unavailable */ }
  }, [messages, busy, chatKey]);
  const clear = () => { setMessages([]); try { localStorage.removeItem(chatKey); } catch { /* ignore */ } };

  useEffect(() => { end.current?.scrollIntoView({ block: "end" }); }, [messages]);
  // refresh server-rendered data after the agent creates or runs something
  const lastDone = messages.at(-1)?.parts.filter((p) => p.type.startsWith("tool-") && (p as unknown as ToolPart).state === "output-available").length ?? 0;
  useEffect(() => { if (lastDone && !busy) router.refresh(); }, [lastDone, busy, router]);

  const send = (text: string) => { if (!text.trim() || busy) return; sendMessage({ text }); setInput(""); };

  // "Ask AI" actions elsewhere in the workbench ("Explain", "Ask AI why") send a prompt here
  const sent = useRef(0);
  useEffect(() => {
    if (!ask || ask.n === sent.current || busy) return;
    sent.current = ask.n;
    sendMessage({ text: ask.text });
  }, [ask, busy, sendMessage]);

  const usage = messages.reduce((a, m) => {
    const md = (m.metadata ?? {}) as Meta;
    return { tokens: a.tokens + (md.inputTokens ?? 0) + (md.outputTokens ?? 0), cost: a.cost + (md.costUSD ?? 0) };
  }, { tokens: 0, cost: 0 });

  return (
    <aside className="flex w-[380px] shrink-0 flex-col border-l border-line bg-panel/60">
      <div className="border-b border-line px-4 py-2.5">
        <div className="flex items-center justify-between">
          <div className="text-sm font-medium">AI assistant</div>
          <span className="flex gap-3">
            {messages.length > 0 && !busy && <button onClick={clear} className="text-xs text-muted hover:text-fg">New chat</button>}
            <button onClick={onClose} title="Close (F9)" className="text-xs text-muted hover:text-fg">Close ✕</button>
          </span>
        </div>
        <div className="mt-1.5 flex flex-wrap items-center gap-1">
          <StackChip part="gateway" platform={platform} active={busy} />
          <StackChip part="aisdk" platform={platform} active={busy} />
          <span className="ml-auto font-mono text-[10px] text-faint" title="Tokens and estimated AI Gateway cost for this conversation">
            {(platform?.gateway.model ?? "anthropic/claude-haiku-5.5").replace("anthropic/", "")}{usage.tokens ? ` · ${(usage.tokens / 1000).toFixed(1)}k tok · $${usage.cost.toFixed(4)}` : ""}
          </span>
        </div>
      </div>
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4">
        {!messages.length && (
          <div className="space-y-3">
            <p className="text-sm text-muted">Ask about the system, or tell the assistant what to change. Edits go into a change set; the verdict always comes from running jobs in TEST regions, never from the model.</p>
            {SUGGESTIONS.map((s) => <button key={s} onClick={() => send(s)} className="block w-full rounded-lg border border-line px-3 py-2 text-left text-sm text-muted hover:border-line-strong hover:text-fg">{s}</button>)}
          </div>
        )}
        {messages.map((m: UIMessage) => (
          <div key={m.id} className={m.role === "user" ? "ml-8 rounded-xl bg-panel-2 px-3 py-2 text-sm" : "space-y-2"}>
            {m.parts.map((p, i) => {
              if (p.type === "text") return m.role === "user" ? <p key={i}>{p.text}</p> : <Markdownish key={i} text={p.text} />;
              if (p.type.startsWith("tool-")) return <ToolCard key={i} part={p as unknown as ToolPart} platform={platform} />;
              return null;
            })}
          </div>
        ))}
        {status === "submitted" && <div className="flex items-center gap-2 text-xs text-faint"><span className="pulse-dot h-1.5 w-1.5 rounded-full bg-accent" />Sending to {platform?.gateway.model ?? "the model"} through Vercel AI Gateway…</div>}
        {error && <div className="rounded-lg border border-fail/30 bg-fail-bg px-3 py-2 text-xs text-fail">{(() => { try { return JSON.parse(error.message).error ?? error.message; } catch { return error.message; } })()}</div>}
        <div ref={end} />
      </div>
      <form onSubmit={(e) => { e.preventDefault(); send(input); }} className="border-t border-line p-3">
        <div className="flex gap-2">
          <input value={input} onChange={(e) => setInput(e.target.value)} placeholder="e.g. why does INTCALC differ?" className="min-w-0 flex-1 rounded-lg border border-line-strong bg-panel-2 px-3 py-2 text-sm outline-none focus:border-accent" />
          {busy ? <button type="button" onClick={() => stop()} className="rounded-lg border border-line-strong px-3 text-sm">Stop</button>
            : <button type="submit" disabled={!input.trim()} className="rounded-lg bg-fg px-3 text-sm font-medium text-bg disabled:opacity-40">Send</button>}
        </div>
      </form>
    </aside>
  );
}
