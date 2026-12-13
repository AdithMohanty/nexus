"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport, type UIMessage } from "ai";

/**
 * Agentic mode: a dock on every project page. The agent works through the same
 * services as the UI (analysis, suites, change sets) and links to what it creates.
 */

const SUGGESTIONS = [
  "Test the interest calculation feature",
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

function ToolCard({ part }: { part: ToolPart }) {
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
      </div>
      {failed && <div className="mt-1 text-fail">{String(o.error ?? part.errorText ?? "failed")}</div>}
      {done && name === "run_suite" && !o.error && (
        <div className="mt-1.5 flex flex-wrap items-center gap-2">
          <span className={`rounded px-1.5 py-0.5 font-mono text-[10px] ${o.status === "pass" ? "bg-pass-bg text-pass" : "bg-fail-bg text-fail"}`}>{String(o.status).toUpperCase()}</span>
          <span className="text-muted">{(o.counts as { pass: number })?.pass}/{(o.cases as unknown[])?.length} jobs passed · {String(o.change)}</span>
          {o.prodUntouched ? <span className="text-pass">PROD untouched</span> : null}
          {typeof o.url === "string" && <Link href={o.url} className="ml-auto text-accent hover:underline">Open run →</Link>}
        </div>
      )}
      {done && (name === "create_suite" || name === "propose_edit") && typeof o.url === "string" && (
        <div className="mt-1.5 flex items-center gap-2">
          {name === "propose_edit" && <span className={o.compiles ? "text-pass" : "text-fail"}>{o.compiles ? "✓ compiles" : "✗ compile errors"}</span>}
          <span className="text-muted">{String(o.changeSet ?? o.name ?? "")}</span>
          <Link href={o.url} className="ml-auto text-accent hover:underline">{name === "propose_edit" ? "Review diff →" : "Open suite →"}</Link>
        </div>
      )}
    </div>
  );
}

export function AgentDock({ project }: { project: string }) {
  const path = usePathname();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState("");
  const ctx = useRef<{ changeSetId?: string; program?: string }>({});
  const end = useRef<HTMLDivElement>(null);

  useEffect(() => { try { setOpen(localStorage.getItem("agentic") === "1"); } catch { /* storage unavailable */ } }, []);
  const toggle = () => setOpen((o) => { try { localStorage.setItem("agentic", o ? "0" : "1"); } catch { /* ignore */ } return !o; });

  useEffect(() => {
    const h = (e: Event) => { ctx.current = { ...ctx.current, ...(e as CustomEvent).detail }; };
    window.addEventListener("workbench:context", h);
    return () => window.removeEventListener("workbench:context", h);
  }, []);

  const transport = useMemo(() => new DefaultChatTransport({
    api: `/api/projects/${project}/agent`,
    body: () => {
      const suite = path.match(/\/suites\/([^/?]+)/)?.[1];
      const change = path.match(/\/changes\/([^/?]+)/)?.[1];
      const program = path.match(/\/programs\/([^/?]+)/)?.[1];
      return { context: { path, suiteId: suite, changeSetId: change ?? ctx.current.changeSetId, program: program ?? ctx.current.program } };
    },
  }), [project, path]);

  const { messages, sendMessage, status, stop, error } = useChat({ transport });
  const busy = status === "submitted" || status === "streaming";

  useEffect(() => { end.current?.scrollIntoView({ block: "end" }); }, [messages]);
  // refresh server-rendered pages after the agent creates or runs something
  const lastDone = messages.at(-1)?.parts.filter((p) => p.type.startsWith("tool-") && (p as unknown as ToolPart).state === "output-available").length ?? 0;
  useEffect(() => { if (lastDone && !busy) router.refresh(); }, [lastDone, busy, router]);

  const send = (text: string) => { if (!text.trim() || busy) return; sendMessage({ text }); setInput(""); };

  if (!open) {
    return (
      <button onClick={toggle} className="fixed bottom-5 right-5 z-50 flex items-center gap-2 rounded-full border border-line-strong bg-panel px-4 py-2.5 text-sm shadow-2xl shadow-black/50 hover:bg-panel-2">
        <span className="h-2 w-2 rounded-full bg-accent" /> Agentic mode
      </button>
    );
  }

  return (
    <aside className="sticky top-14 flex h-[calc(100vh-3.5rem)] w-[400px] shrink-0 flex-col border-l border-line bg-panel/60">
      <div className="flex items-center justify-between border-b border-line px-4 py-3">
        <div>
          <div className="text-sm font-medium">Workbench agent</div>
          <div className="text-[11px] text-faint">Reads code · builds and runs suites · edits in change sets</div>
        </div>
        <button onClick={toggle} className="text-xs text-muted hover:text-fg">Classic mode ✕</button>
      </div>
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4">
        {!messages.length && (
          <div className="space-y-3">
            <p className="text-sm text-muted">Ask about the system, or tell the agent what to test or change. Verdicts always come from running jobs in isolated TEST regions, never from the model.</p>
            {SUGGESTIONS.map((s) => <button key={s} onClick={() => send(s)} className="block w-full rounded-lg border border-line px-3 py-2 text-left text-sm text-muted hover:border-line-strong hover:text-fg">{s}</button>)}
          </div>
        )}
        {messages.map((m: UIMessage) => (
          <div key={m.id} className={m.role === "user" ? "ml-8 rounded-xl bg-panel-2 px-3 py-2 text-sm" : "space-y-2"}>
            {m.parts.map((p, i) => {
              if (p.type === "text") return m.role === "user" ? <p key={i}>{p.text}</p> : <Markdownish key={i} text={p.text} />;
              if (p.type.startsWith("tool-")) return <ToolCard key={i} part={p as unknown as ToolPart} />;
              return null;
            })}
          </div>
        ))}
        {status === "submitted" && <div className="flex items-center gap-2 text-xs text-faint"><span className="pulse-dot h-1.5 w-1.5 rounded-full bg-accent" />thinking…</div>}
        {error && <div className="rounded-lg border border-fail/30 bg-fail-bg px-3 py-2 text-xs text-fail">{error.message}</div>}
        <div ref={end} />
      </div>
      <form onSubmit={(e) => { e.preventDefault(); send(input); }} className="border-t border-line p-3">
        <div className="flex gap-2">
          <input value={input} onChange={(e) => setInput(e.target.value)} placeholder="e.g. test the transaction posting feature" className="min-w-0 flex-1 rounded-lg border border-line-strong bg-panel-2 px-3 py-2 text-sm outline-none focus:border-accent" />
          {busy ? <button type="button" onClick={() => stop()} className="rounded-lg border border-line-strong px-3 text-sm">Stop</button>
            : <button type="submit" disabled={!input.trim()} className="rounded-lg bg-fg px-3 text-sm font-medium text-bg disabled:opacity-40">Send</button>}
        </div>
      </form>
    </aside>
  );
}
