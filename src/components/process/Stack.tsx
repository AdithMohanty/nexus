"use client";

import { useEffect, useState } from "react";
import type { PlatformStatus } from "@/lib/app/platform";

/**
 * Shared pieces that show which Factory and Vercel component is doing the work right now.
 * Every long-running action in the UI (test run, agent answer, droid run) renders these so a
 * viewer can see what runs where while it is running.
 */

let cache: Promise<PlatformStatus | null> | null = null;
export function usePlatform() {
  const [p, setP] = useState<PlatformStatus | null>(null);
  useEffect(() => {
    cache ??= fetch("/api/platform").then((r) => (r.ok ? r.json() : null)).catch(() => null);
    let live = true;
    cache.then((v) => live && setP(v));
    return () => { live = false; };
  }, []);
  return p;
}

export type StackPart = "sandbox" | "blob" | "gateway" | "aisdk" | "droid" | "skill" | "gnucobol" | "engine";

const VENDOR: Record<StackPart, "vercel" | "factory" | "ours"> = {
  sandbox: "vercel", blob: "vercel", gateway: "vercel", aisdk: "vercel", droid: "factory", skill: "factory", gnucobol: "ours", engine: "ours",
};

/** Label + one-line explanation for each component, adjusted to what this server is actually using. */
export function describe(part: StackPart, p: PlatformStatus | null): { label: string; why: string } {
  const sandbox = p?.compute.mode === "vercel-sandbox";
  const blob = p?.storage.mode === "vercel-blob";
  switch (part) {
    case "sandbox": return sandbox
      ? { label: "Vercel Sandbox", why: `The simulated mainframe (zsim + GnuCOBOL) runs in the persistent microVM "${p?.compute.sandboxName}". PROD and every TEST region live there.` }
      : { label: "Vercel Sandbox · local", why: "Running on this machine. On Vercel the same code runs inside a Vercel Sandbox microVM (ZSIM_SHELL=sandbox)." };
    case "blob": return blob
      ? { label: "Vercel Blob", why: "Change sets, suites and run results are stored privately in Vercel Blob." }
      : { label: "Vercel Blob · local", why: "Stored on the local filesystem. On Vercel the same store is private Vercel Blob." };
    case "gateway": return { label: "Vercel AI Gateway", why: `Model calls go through Vercel AI Gateway to ${p?.gateway.model ?? "anthropic/claude-haiku-5.5"} with per-answer token and cost tracking.` };
    case "aisdk": return { label: "AI SDK agent", why: "AI SDK ToolLoopAgent: the model calls the same services as the UI (read code, edit a change set, run a suite), capped at 8 steps." };
    case "droid": return { label: "Factory Droid", why: "Factory's droid CLI runs headless (droid exec), works only through the workbench CLI and cannot edit production files." };
    case "skill": return { label: "change-and-verify skill", why: "The Factory skill in .factory/skills tells the droid the loop: read → edit in a change set → run suite → read field diffs → fix → rerun." };
    case "gnucobol": return { label: "GnuCOBOL", why: "Production and changed programs are compiled into separate load libraries." };
    case "engine": return { label: "Diff engine", why: "Deterministic field-by-field comparison using the COBOL record layouts. No model decides the verdict." };
  }
}

export function StackChip({ part, platform, active }: { part: StackPart; platform: PlatformStatus | null; active?: boolean }) {
  const d = describe(part, platform);
  const v = VENDOR[part];
  const tone = v === "vercel" ? "border-fg/25 text-fg" : v === "factory" ? "border-money/40 text-money" : "border-line-strong text-muted";
  return (
    <span title={d.why} className={`inline-flex max-w-full items-center gap-1 truncate whitespace-nowrap rounded border px-1.5 py-px font-mono text-[10px] ${tone} ${active ? "bg-panel-2" : ""}`}>
      {v === "vercel" ? <span aria-hidden>▲</span> : v === "factory" ? <span aria-hidden>◆</span> : null}
      {d.label}
    </span>
  );
}

// ---- regression run pipeline ---------------------------------------------------------

export type RunEvent =
  | { type: "stage"; text: string }
  | { type: "case"; caseId: string; side: "baseline" | "change"; retcode: string }
  | { type: "case.done"; caseId: string; status: string; diffs: number };

type Step = { title: string; detail: string; parts: StackPart[] };
const STEPS: Step[] = [
  { title: "Save change set", detail: "Your edit is stored as a change set. Production source is never written.", parts: ["blob"] },
  { title: "Check PROD region", detail: "The simulated z/OS region with VSAM files, GDGs and the catalog.", parts: ["sandbox"] },
  { title: "Compile", detail: "Production and changed programs into two load libraries.", parts: ["gnucobol", "sandbox"] },
  { title: "Clone TEST regions", detail: "PROD is copied into two isolated regions: baseline and change.", parts: ["sandbox"] },
  { title: "Run jobs side by side", detail: "Each JCL job runs in both regions on identical data.", parts: ["sandbox"] },
  { title: "Diff every data set", detail: "Records are decoded with COBOL layouts and compared field by field.", parts: ["engine"] },
  { title: "Verdict", detail: "PASS only if every job matches production. No model involved.", parts: ["engine"] },
];

export type PipelineState = { idle?: boolean; saving?: boolean; events: RunEvent[]; total: number; done?: { status: string; prodUntouched: boolean } | null; error?: string | null };

function progress(s: PipelineState) {
  if (s.idle) return { at: -1, ran: 0, diffed: 0 };
  if (s.done) return { at: STEPS.length, ran: s.total, diffed: s.total };
  let at = s.saving ? 0 : 1;
  let ran = 0, diffed = 0;
  for (const e of s.events) {
    if (e.type === "stage") {
      if (e.text.startsWith("Checking")) at = Math.max(at, 1);
      else if (e.text.startsWith("Compiling")) at = Math.max(at, 2);
      else if (e.text.startsWith("Cloning")) at = Math.max(at, 3);
      else if (e.text.startsWith("Removing")) at = Math.max(at, 6);
    } else if (e.type === "case") { at = Math.max(at, 4); if (e.side === "change") ran++; }
    else if (e.type === "case.done") { at = Math.max(at, 5); diffed++; }
  }
  if (at === 5 && diffed < s.total) at = 4; // still alternating run → diff
  return { at, ran, diffed };
}

/** The steps of a regression run, lit up as progress events stream in. */
export function RunPipeline({ state, platform, compact }: { state: PipelineState; platform: PlatformStatus | null; compact?: boolean }) {
  const { at, ran, diffed } = progress(state);
  return (
    <ol className={compact ? "space-y-1" : "grid gap-2 sm:grid-cols-2 lg:grid-cols-4 2xl:grid-cols-7"}>
      {STEPS.map((st, i) => {
        const status = state.error && i === at ? "error" : i < at ? "done" : i === at && !state.done ? "active" : "todo";
        const count = i === 4 && state.total ? ` ${ran}/${state.total}` : i === 5 && state.total ? ` ${diffed}/${state.total}` : "";
        const verdict = i === 6 && state.done ? state.done.status.toUpperCase() : "";
        return (
          <li key={st.title} className={`${compact ? "flex items-start gap-2" : "rounded-lg border p-2.5"} ${!compact && status === "active" ? "border-phosphor/50 bg-panel-2" : !compact ? "border-line" : ""}`}>
            <span className={`mt-1 h-2 w-2 shrink-0 rounded-full ${status === "done" ? "bg-phosphor" : status === "active" ? "pulse-dot bg-accent" : status === "error" ? "bg-fail" : "bg-line-strong"}`} />
            <div className={compact ? "min-w-0 flex-1" : "mt-1.5"}>
              <div className={`flex flex-wrap items-center gap-1.5 text-xs ${status === "todo" ? "text-faint" : "text-fg"}`}>
                <span>{st.title}{count}</span>
                {verdict && <span className={verdict === "PASS" ? "text-phosphor" : "text-fail"}>{verdict}</span>}
                {compact && <span className={`ml-auto flex gap-1 ${status === "todo" ? "opacity-50" : ""}`}>{st.parts.map((p) => <StackChip key={p} part={p} platform={platform} active={status === "active"} />)}</span>}
              </div>
              {!compact && <p className="mt-1 text-[11px] leading-snug text-faint">{st.detail}</p>}
              {!compact && <div className="mt-1.5 flex flex-wrap gap-1">{st.parts.map((p) => <StackChip key={p} part={p} platform={platform} active={status === "active"} />)}</div>}
            </div>
          </li>
        );
      })}
    </ol>
  );
}

/** Reads the SSE stream from POST /suites/:sid/run. */
export async function streamRun(res: Response, on: { event: (e: RunEvent) => void; result: (r: unknown) => void; error: (msg: string) => void }) {
  if (!res.body) { on.error("no response"); return; }
  const reader = res.body.getReader();
  const dec = new TextDecoder();
  let buf = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    let i;
    while ((i = buf.indexOf("\n\n")) >= 0) {
      const chunk = buf.slice(0, i); buf = buf.slice(i + 2);
      const ev = chunk.match(/^event: (.*)$/m)?.[1];
      const data = JSON.parse(chunk.match(/^data: (.*)$/m)?.[1] ?? "{}");
      if (ev === "progress") on.event(data);
      else if (ev === "result") on.result(data);
      else if (ev === "error") on.error(data.error);
    }
  }
}
