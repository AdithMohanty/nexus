"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";

/**
 * How Nexus fits together: every component as a box, every connection as an arrow.
 * Hover a box to light up its connections, click it to open its page, or press Play to
 * follow one story (a droid fix, a manual test, the Droid Factory) step by step.
 */

type Tone = "person" | "app" | "factory" | "vercel" | "ours" | "verdict";
type N = { id: string; label: string; sub: string; x: number; y: number; w?: number; h?: number; tone: Tone; href?: string };
/** Edges run left → right. `lane` routes a return edge along the bottom (and up a free channel at `via`). */
type E = { id: string; from: string; to: string; label: string; back?: boolean; lane?: number; via?: number; fy?: number; ty?: number };

const W = 190, H = 64;

function nodes(project: string): N[] {
  return [
    { id: "you", label: "You", sub: "write, review, approve", x: 20, y: 150, tone: "person" },
    { id: "code", label: "Production system", sub: "COBOL · JCL jobs · data files", x: 20, y: 420, tone: "ours", href: `/app/${project}/dataflow` },

    { id: "workbench", label: "Workbench (IDE)", sub: "read and edit COBOL", x: 270, y: 40, tone: "app", href: `/app/${project}/workbench` },
    { id: "review", label: "Review a change", sub: "run a test, see diffs", x: 270, y: 140, tone: "app", href: `/app/${project}/verify` },
    { id: "factory", label: "Droid Factory", sub: "4 droids in parallel", x: 270, y: 240, tone: "app", href: `/app/${project}/factory` },
    { id: "ask", label: "Ask AI", sub: "chat assistant in the IDE", x: 270, y: 340, tone: "app", href: `/app/${project}/workbench` },

    { id: "skill", label: "change-and-verify skill", sub: "recipe + AGENTS.md rules", x: 520, y: 60, tone: "factory" },
    { id: "droid", label: "Factory Droid", sub: "droid exec · cobol-engineer", x: 520, y: 190, tone: "factory", href: `/app/${project}/factory` },

    { id: "api", label: "Workbench API", sub: "wb CLI + HTTP: read · edit · run", x: 770, y: 190, h: 90, tone: "ours" },
    { id: "store", label: "Changes & results", sub: "Vercel Blob (private)", x: 770, y: 420, tone: "vercel" },

    { id: "mainframe", label: "Simulated mainframe", sub: "Vercel Sandbox · GnuCOBOL", x: 1020, y: 40, h: 250, tone: "vercel", href: `/app/${project}/workbench` },
    { id: "checker", label: "Field-by-field checker", sub: "copy A vs copy B", x: 1020, y: 330, tone: "ours", href: `/app/${project}/verify` },
    { id: "verdict", label: "VERDICT: PASS / FAIL", sub: "+ production untouched", x: 1020, y: 430, tone: "verdict" },
    { id: "app", label: "", sub: "", x: 258, y: 30, w: 214, h: 384, tone: "app" }, // the app frame (not drawn as a box)
  ];
}

const EDGES: E[] = [
  { id: "you-wb", from: "you", to: "workbench", label: "edit" },
  { id: "you-rv", from: "you", to: "review", label: "review" },
  { id: "you-fa", from: "you", to: "factory", label: "start line" },
  { id: "you-ask", from: "you", to: "ask", label: "ask" },
  { id: "rv-droid", from: "review", to: "droid", label: "Run droid" },
  { id: "fa-droid", from: "factory", to: "droid", label: "×4" },
  { id: "skill-droid", from: "skill", to: "droid", label: "loads" },
  { id: "droid-api", from: "droid", to: "api", label: "wb read · edit · run" },
  { id: "app-api", from: "app", to: "api", label: "save · run test · AI tools", fy: 380, ty: 262 },
  { id: "api-store", from: "api", to: "store", label: "save change" },
  { id: "api-mf", from: "api", to: "mainframe", label: "run test" },
  { id: "code-mf", from: "code", to: "mainframe", label: "loaded into PROD", lane: 516, via: 995 },
  { id: "mf-chk", from: "mainframe", to: "checker", label: "output files" },
  { id: "chk-v", from: "checker", to: "verdict", label: "" },
  { id: "v-droid", from: "verdict", to: "droid", label: "FAIL → fix & retry", back: true, lane: 500 },
  { id: "v-rv", from: "verdict", to: "review", label: "result shown to you", back: true, lane: 506, via: 495 },
  { id: "v-store", from: "verdict", to: "store", label: "run saved", back: true },
];

const STORIES: { id: string; title: string; steps: { e: string[]; say: string }[] }[] = [
  {
    id: "droid", title: "A droid fixes a bug",
    steps: [
      { e: ["you-rv"], say: "You open a change that fails its test on the Review page." },
      { e: ["rv-droid"], say: "Run droid starts a headless Factory Droid (droid exec) on this machine." },
      { e: ["skill-droid"], say: "The droid loads the change-and-verify skill: the recipe and the rules it cannot break." },
      { e: ["droid-api"], say: "It reads the COBOL and saves a fix with wb edit. It has no way to touch production files." },
      { e: ["api-store"], say: "The fix is saved into the change, never into production." },
      { e: ["api-mf", "code-mf"], say: "wb run: the simulated mainframe makes two copies of production and runs the jobs with old and new code." },
      { e: ["mf-chk"], say: "Every file both copies wrote goes to the checker." },
      { e: ["chk-v"], say: "The checker compares them field by field and prints the VERDICT. No AI decides this." },
      { e: ["v-droid"], say: "If it is FAIL, the droid reads the differences, fixes again and reruns (up to 3 times)." },
      { e: ["v-rv"], say: "PASS shows up on your screen with the exact verdict line. A person approves." },
    ],
  },
  {
    id: "manual", title: "You test a change yourself",
    steps: [
      { e: ["you-wb"], say: "You edit a COBOL program in the Workbench." },
      { e: ["app-api", "api-store"], say: "Saving creates a change: an edited copy kept apart from production." },
      { e: ["you-rv"], say: "On Review a change you pick the change and a test (a list of batch jobs)." },
      { e: ["app-api", "api-mf", "code-mf"], say: "Run test: copies of production run the jobs twice, with production code and with your change." },
      { e: ["mf-chk", "chk-v"], say: "The checker compares every output field and prints PASS or FAIL." },
      { e: ["v-rv", "v-store"], say: "The result and every difference appear on screen and are saved to the run history." },
    ],
  },
  {
    id: "factory", title: "The Droid Factory",
    steps: [
      { e: ["you-fa"], say: "You press Start the line." },
      { e: ["fa-droid", "skill-droid"], say: "Three droids start at once (Auditor, Refactorer, Red team), all using the same skill." },
      { e: ["droid-api", "api-store"], say: "Each works in its own change." },
      { e: ["api-mf", "mf-chk", "chk-v"], say: "Each runs its own test on its own copies of production. They never collide." },
      { e: ["v-droid"], say: "The Red team's change FAILS (caught), so the Fixer droid takes it over and repairs it." },
      { e: ["v-rv"], say: "All verdicts land in the approval queue. AI writes, AI attacks, code decides, a person approves." },
    ],
  },
];

const FILL: Record<Tone, string> = {
  person: "fill-panel-2 stroke-accent", app: "fill-panel stroke-line-strong", factory: "fill-money-bg stroke-money",
  vercel: "fill-panel-2 stroke-fg/40", ours: "fill-panel stroke-phosphor/60", verdict: "fill-pass-bg stroke-pass",
};
const TAG: Record<Tone, string> = { person: "", app: "Nexus app", factory: "◆ Factory", vercel: "▲ Vercel", ours: "Nexus", verdict: "" };

export function ArchitectureMap({ project }: { project: string }) {
  const router = useRouter();
  const ns = useMemo(() => nodes(project), [project]);
  const byId = useMemo(() => Object.fromEntries(ns.map((n) => [n.id, n])), [ns]);
  const [hover, setHover] = useState<string | null>(null);
  const [story, setStory] = useState<string | null>(null);
  const [step, setStep] = useState(0);
  const [auto, setAuto] = useState(false);

  const s = STORIES.find((x) => x.id === story);
  useEffect(() => {
    if (!s || !auto) return;
    if (step >= s.steps.length - 1) { setAuto(false); return; }
    const t = setTimeout(() => setStep((n) => n + 1), 2600);
    return () => clearTimeout(t);
  }, [s, auto, step]);

  const play = (id: string) => { setStory(id); setStep(0); setAuto(true); };
  const current = new Set(s ? s.steps[step].e : []);
  const done = new Set(s ? s.steps.slice(0, step).flatMap((x) => x.e) : []);
  const APP = ["workbench", "review", "factory", "ask"];
  const touches = (e: E, id: string) => e.from === id || e.to === id || (e.from === "app" && APP.includes(id));
  const hot = (e: E) => current.has(e.id) || (!s && hover !== null && touches(e, hover));
  const nodeOn = (id: string) => (s ? EDGES.some((e) => (current.has(e.id) || done.has(e.id)) && touches(e, id)) : !hover || hover === id || EDGES.some((e) => touches(e, hover) && touches(e, id)));

  const size = (n: N) => ({ w: n.w ?? W, h: n.h ?? H });
  const path = (e: E) => {
    const a = byId[e.from], b = byId[e.to];
    const A = size(a), B = size(b);
    if (e.id === "code-mf") {
      const y = a.y + A.h / 2, ty = b.y + B.h - 30;
      return { d: `M ${a.x + A.w} ${y} H 240 V ${e.lane} H ${e.via} V ${ty} H ${b.x - 4}`, lx: 620, ly: e.lane! - 5 };
    }
    if (e.back && e.lane) {
      // return path: down from the source, left along a bottom lane, up into the target
      const sx = a.x + A.w / 2, sy = a.y + A.h;
      if (e.via) {
        const ty = b.y + B.h / 2;
        return { d: `M ${sx} ${sy} V ${e.lane} H ${e.via} V ${ty} H ${b.x + B.w + 4}`, lx: 760, ly: e.lane - 5 };
      }
      const tx = b.x + B.w / 2;
      return { d: `M ${sx - 30} ${sy} V ${e.lane} H ${tx} V ${b.y + B.h + 4}`, lx: tx + 70, ly: e.lane - 5 };
    }
    if (e.back) {
      const y = a.y + A.h / 2;
      return { d: `M ${a.x} ${y} H ${b.x + B.w + 4}`, lx: (a.x + b.x + B.w) / 2, ly: y - 6 };
    }
    if (b.y >= a.y + A.h && Math.abs(a.x - b.x) < 40) {
      const x = a.x + A.w / 2, y1 = a.y + A.h, y2 = b.y;
      return { d: `M ${x} ${y1} L ${x} ${y2 - 4}`, lx: x + 6, ly: (y1 + y2) / 2 };
    }
    const x1 = a.x + A.w, y1 = e.fy ?? a.y + A.h / 2, x2 = b.x, y2 = e.ty ?? b.y + B.h / 2;
    const dx = Math.max(40, (x2 - x1) / 2);
    return { d: `M ${x1} ${y1} C ${x1 + dx} ${y1}, ${x2 - dx} ${y2}, ${x2 - 4} ${y2}`, lx: (x1 + x2) / 2, ly: (y1 + y2) / 2 - 6 };
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs text-faint">Play a story:</span>
        {STORIES.map((x) => (
          <button key={x.id} onClick={() => play(x.id)} className={`rounded-lg border px-3 py-1.5 text-xs ${story === x.id ? "border-money/60 bg-money-bg text-fg" : "border-line text-muted hover:text-fg"}`}>▶ {x.title}</button>
        ))}
        {s && <button onClick={() => { setStory(null); setAuto(false); }} className="text-xs text-muted hover:text-fg">Clear</button>}
        <span className="ml-auto text-[11px] text-faint">Hover a box to see its connections · click it to open it</span>
      </div>

      <div className="overflow-x-auto rounded-xl border border-line bg-panel">
        <svg viewBox="0 0 1230 530" className="min-w-[900px]" role="img" aria-label="How Nexus components connect">
          <defs>
            <marker id="arr" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0 L10 5 L0 10 z" className="fill-line-strong" /></marker>
            <marker id="arr-hot" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0 L10 5 L0 10 z" className="fill-money" /></marker>
            <marker id="arr-done" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0 L10 5 L0 10 z" className="fill-phosphor" /></marker>
          </defs>

          {/* column captions */}
          {[["WHO", 20], ["NEXUS APP (Vercel)", 270], ["FACTORY", 520], ["ONE DOOR IN", 770], ["WHERE CODE RUNS & IS JUDGED", 1020]].map(([t, x]) => (
            <text key={t as string} x={x as number} y={22} className="fill-faint font-mono text-[10px] tracking-wider">{t}</text>
          ))}
          {/* app frame */}
          <rect x={258} y={30} width={214} height={384} rx={14} className="fill-none stroke-line" strokeDasharray="4 4" />

          {EDGES.map((e) => {
            const p = path(e); const h = hot(e); const d = done.has(e.id);
            return (
              <g key={e.id}>
                <path d={p.d} fill="none" strokeWidth={h ? 2.5 : 1.3} strokeDasharray={e.back ? "5 4" : undefined}
                  className={h ? "stroke-money" : d ? "stroke-phosphor" : s || hover ? "stroke-line" : "stroke-line-strong"}
                  markerEnd={`url(#${h ? "arr-hot" : d ? "arr-done" : "arr"})`}>
                  {h && <animate attributeName="stroke-dashoffset" from="18" to="0" dur="0.6s" repeatCount="indefinite" />}
                </path>
                {h && <path d={p.d} fill="none" strokeWidth={2.5} strokeDasharray="2 16" className="stroke-fg"><animate attributeName="stroke-dashoffset" from="36" to="0" dur="0.9s" repeatCount="indefinite" /></path>}
                {e.label && h && (
                  <text x={p.lx} y={p.ly} textAnchor="middle" className={`font-mono text-[10px] ${h ? "fill-money" : "fill-faint"}`} style={{ paintOrder: "stroke" }} stroke="var(--panel)" strokeWidth={4}>{e.label}</text>
                )}
              </g>
            );
          })}

          {ns.filter((n) => n.id !== "app").map((n) => {
            const { w, h } = size(n); const on = nodeOn(n.id);
            return (
              <g key={n.id} onMouseEnter={() => setHover(n.id)} onMouseLeave={() => setHover(null)} onClick={() => n.href && router.push(n.href)}
                className={`${n.href ? "cursor-pointer" : ""} transition-opacity`} opacity={on ? 1 : 0.28}>
                <rect x={n.x} y={n.y} width={w} height={h} rx={10} strokeWidth={hover === n.id ? 2 : 1.2} className={FILL[n.tone]} />
                {TAG[n.tone] && <text x={n.x + 10} y={n.y + 15} className="fill-faint font-mono text-[9px]">{TAG[n.tone]}</text>}
                <text x={n.x + 10} y={n.y + (TAG[n.tone] ? 33 : 27)} className={`text-[13px] font-semibold ${n.tone === "verdict" ? "fill-pass" : "fill-fg"}`}>{n.label}</text>
                <text x={n.x + 10} y={n.y + (TAG[n.tone] ? 50 : 45)} className="fill-muted text-[10.5px]">{n.sub}</text>
                {n.id === "mainframe" && (
                  <g>
                    {[["PROD", "never changed", 70], ["Copy A", "production code", 128], ["Copy B", "your change", 186]].map(([t, sub, dy]) => (
                      <g key={t as string}>
                        <rect x={n.x + 10} y={n.y + (dy as number)} width={w - 20} height={46} rx={7} className={t === "PROD" ? "fill-accent-bg stroke-accent/50" : "fill-panel stroke-line-strong"} />
                        <text x={n.x + 20} y={n.y + (dy as number) + 19} className="fill-fg font-mono text-[11px] font-semibold">{t}</text>
                        <text x={n.x + 20} y={n.y + (dy as number) + 35} className="fill-muted text-[10px]">{sub}</text>
                      </g>
                    ))}
                  </g>
                )}
                {n.href && <text x={n.x + w - 10} y={n.y + 15} textAnchor="end" className="fill-accent text-[10px]">open →</text>}
              </g>
            );
          })}
        </svg>
      </div>

      <div className="min-h-[64px] rounded-xl border border-line bg-panel px-4 py-3">
        {s ? (
          <div className="flex items-start gap-3">
            <span className="mt-0.5 rounded-md bg-money-bg px-2 py-0.5 font-mono text-xs text-money">{step + 1}/{s.steps.length}</span>
            <p className="flex-1 text-sm text-fg">{s.steps[step].say}</p>
            <div className="flex shrink-0 gap-1">
              <button onClick={() => { setAuto(false); setStep((n) => Math.max(0, n - 1)); }} disabled={step === 0} className="rounded border border-line px-2 py-0.5 text-xs text-muted hover:text-fg disabled:opacity-40">←</button>
              <button onClick={() => { setAuto(false); setStep((n) => Math.min(s.steps.length - 1, n + 1)); }} disabled={step === s.steps.length - 1} className="rounded border border-line px-2 py-0.5 text-xs text-muted hover:text-fg disabled:opacity-40">→</button>
              <button onClick={() => setAuto((a) => !a)} className="rounded border border-line px-2 py-0.5 text-xs text-muted hover:text-fg">{auto ? "Pause" : "Play"}</button>
            </div>
          </div>
        ) : (
          <p className="text-sm text-muted">
            Everything goes through <span className="text-fg">one door</span>: the Workbench API. People, the AI assistant and Factory droids all use the same read · edit · run commands,
            so nobody can change production and every answer comes from a real run judged by the checker.
          </p>
        )}
      </div>
    </div>
  );
}
