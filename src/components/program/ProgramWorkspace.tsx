"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CobolEditor, type EditorMark } from "@/components/code/CobolEditor";
import { Badge, btn } from "@/components/ui";
import type { Rule, RuleKind } from "@/lib/rules/rules";
import type { ProgramFile, ProgramKind } from "@/lib/app/projects";

type Tab = "rules" | "structure" | "lineage" | "files" | "jobs";
const KIND_TONE: Record<RuleKind, "accent" | "money" | "pass" | "neutral" | "fail"> = {
  compute: "money", arith: "money", move: "neutral", condition: "accent", perform: "pass", write: "fail", read: "pass", io: "neutral",
};

export function ProgramWorkspace(props: {
  project: string; name: string; source: string; rules: Rule[]; paragraphs: { name: string; line: number }[];
  files: ProgramFile[]; jobs: string[]; copybooks: string[]; calls: string[]; kind: ProgramKind;
}) {
  const router = useRouter();
  const [tab, setTab] = useState<Tab>("rules");
  const [marks, setMarks] = useState<EditorMark>({ lines: [], tone: "rule" });
  const [scrollTo, setScrollTo] = useState<number>();
  const [q, setQ] = useState("");
  const [kinds, setKinds] = useState<Set<RuleKind>>(new Set(["compute", "arith", "condition", "move", "write", "perform", "read"]));
  const [lineFilter, setLineFilter] = useState<number | null>(null);
  const [field, setField] = useState("");
  const [busy, setBusy] = useState(false);

  const focus = (lines: number[], tone: EditorMark["tone"] = "rule") => { setMarks({ lines, tone }); setScrollTo(lines[0]); };
  const ruleLines = (r: Rule) => Array.from({ length: r.endLine - r.line + 1 }, (_, i) => r.line + i);

  const shown = props.rules.filter((r) =>
    kinds.has(r.kind) &&
    (!lineFilter || (lineFilter >= r.line && lineFilter <= r.endLine)) &&
    (!q || `${r.summary} ${r.paragraph} ${r.text}`.toLowerCase().includes(q.toLowerCase())));

  // PERFORM graph
  const calls = useMemo(() => {
    const m = new Map<string, string[]>();
    for (const r of props.rules) if (r.kind === "perform") m.set(r.paragraph, [...new Set([...(m.get(r.paragraph) ?? []), r.flags[0]])]);
    return m;
  }, [props.rules]);
  const ruleCount = useMemo(() => {
    const m = new Map<string, number>();
    for (const r of props.rules) m.set(r.paragraph, (m.get(r.paragraph) ?? 0) + 1);
    return m;
  }, [props.rules]);
  const paraLine = (n: string) => props.paragraphs.find((p) => p.name === n)?.line;

  // field lineage
  const dataNames = useMemo(() => [...new Set(props.rules.flatMap((r) => [...r.inputs, ...r.outputs]))].sort(), [props.rules]);
  const lineage = useMemo(() => {
    const f = field.trim().toUpperCase();
    if (!f) return null;
    const writers = props.rules.filter((r) => r.outputs.includes(f));
    const readers = props.rules.filter((r) => r.inputs.includes(f));
    const upstream: { depth: number; rule: Rule }[] = [];
    const seen = new Set<string>();
    const walk = (names: string[], depth: number) => {
      if (depth > 3) return;
      for (const n of names) for (const r of props.rules.filter((x) => x.outputs.includes(n) && x.kind !== "condition")) {
        if (seen.has(r.id)) continue;
        seen.add(r.id); upstream.push({ depth, rule: r }); walk(r.inputs, depth + 1);
      }
    };
    walk([f], 0);
    return { f, writers, readers, upstream };
  }, [field, props.rules]);

  const editInChange = async () => {
    setBusy(true);
    const r = await fetch(`/api/projects/${props.project}/changes`, {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ name: `Change ${props.name}`, description: "", files: { [props.name]: props.source } }),
    });
    const cs = await r.json();
    router.push(`/app/${props.project}/changes/${cs.id}?program=${props.name}`);
  };

  const RuleRow = ({ r }: { r: Rule }) => (
    <button onClick={() => focus(ruleLines(r))} className="flex w-full items-start gap-2 border-t border-line px-3 py-2 text-left hover:bg-panel-2">
      <span className="w-10 shrink-0 pt-0.5 text-right font-mono text-[10px] text-faint">L{r.line}</span>
      <Badge tone={KIND_TONE[r.kind]} className="mt-0.5 w-16 justify-center">{r.kind}</Badge>
      <span className="min-w-0 flex-1">
        <span className="block truncate font-mono text-xs">{r.summary}</span>
        <span className="block truncate text-[10px] text-faint">{r.paragraph}{r.flags.includes("ROUNDED") ? " · rounded" : ""}{r.guards.length ? ` · guarded by ${r.guards.join(",")}` : ""}</span>
      </span>
    </button>
  );

  const Tree = ({ name, depth, path }: { name: string; depth: number; path: string[] }) => {
    const kids = calls.get(name) ?? [];
    const cyc = path.includes(name);
    return (
      <div>
        <button onClick={() => { const l = paraLine(name); if (l) focus([l], "focus"); }} className="flex w-full items-center gap-2 rounded px-2 py-1 text-left font-mono text-xs hover:bg-panel-2" style={{ paddingLeft: 8 + depth * 16 }}>
          <span className="text-faint">{kids.length ? "▾" : "·"}</span>
          <span className={paraLine(name) ? "text-fg" : "text-faint"}>{name}</span>
          <span className="ml-auto text-[10px] text-faint">{ruleCount.get(name) ?? 0} rules</span>
        </button>
        {!cyc && depth < 8 && kids.map((k) => <Tree key={k} name={k} depth={depth + 1} path={[...path, name]} />)}
      </div>
    );
  };
  const roots = props.paragraphs.length ? [props.paragraphs[0].name] : ["(main)"];
  if (!props.paragraphs.length || (calls.has("(main)") && !roots.includes("(main)"))) roots.unshift("(main)");

  return (
    <div className="grid min-h-[calc(100vh-10rem)] lg:grid-cols-[minmax(380px,0.9fr)_1.3fr]">
      <div className="flex min-h-0 flex-col border-r border-line">
        <div className="flex items-center gap-1 border-b border-line px-3 py-2 text-xs">
          {(["rules", "structure", "lineage", "files", "jobs"] as Tab[]).map((t) => (
            <button key={t} onClick={() => setTab(t)} className={`rounded-md px-2.5 py-1 capitalize ${tab === t ? "bg-panel-2 text-fg" : "text-muted hover:text-fg"}`}>
              {t === "lineage" ? "Field lineage" : t}
            </button>
          ))}
          <div className="ml-auto">
            {props.kind !== "online" && <button onClick={editInChange} disabled={busy} className={btn.secondary + " !py-1 text-xs"}>{busy ? "Opening…" : "Edit in a change set"}</button>}
          </div>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto">
          {tab === "rules" && (
            <div>
              <div className="sticky top-0 z-10 space-y-2 border-b border-line bg-panel p-3">
                <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Filter rules (field, paragraph, text)…" className="w-full rounded-lg border border-line-strong bg-panel-2 px-3 py-1.5 text-sm outline-none focus:border-accent" />
                <div className="flex flex-wrap gap-1">
                  {(["compute", "arith", "condition", "move", "write", "read", "perform", "io"] as RuleKind[]).map((k) => (
                    <button key={k} onClick={() => setKinds((s) => { const n = new Set(s); if (n.has(k)) n.delete(k); else n.add(k); return n; })}
                      className={`rounded border px-1.5 py-0.5 font-mono text-[10px] ${kinds.has(k) ? "border-line-strong text-fg" : "border-line text-faint line-through"}`}>{k}</button>
                  ))}
                  {lineFilter && <button onClick={() => setLineFilter(null)} className="rounded border border-money/40 px-1.5 py-0.5 font-mono text-[10px] text-money">line {lineFilter} ✕</button>}
                </div>
                <div className="text-[11px] text-faint">{shown.length} of {props.rules.length} rules · click a rule to see its code, or click a line of code to see its rules</div>
              </div>
              {shown.slice(0, 400).map((r) => <RuleRow key={r.id} r={r} />)}
            </div>
          )}

          {tab === "structure" && (
            <div className="p-2">
              <p className="px-2 pb-2 text-xs text-faint">Paragraph call tree (PERFORM). Click a paragraph to jump to it.</p>
              {roots.map((r) => <Tree key={r} name={r} depth={0} path={[]} />)}
              {props.calls.length > 0 && <p className="px-2 pt-3 text-xs text-muted">Calls: {props.calls.map((c) => <Badge key={c} className="mr-1">{c}</Badge>)}</p>}
            </div>
          )}

          {tab === "lineage" && (
            <div className="p-3">
              <input list="dn" value={field} onChange={(e) => setField(e.target.value)} placeholder="Data item, e.g. ACCT-CURR-BAL" className="w-full rounded-lg border border-line-strong bg-panel-2 px-3 py-1.5 font-mono text-sm outline-none focus:border-accent" />
              <datalist id="dn">{dataNames.map((d) => <option key={d} value={d} />)}</datalist>
              {!lineage && <p className="mt-3 text-xs text-muted">Pick a field to see every rule that sets it, what it&apos;s computed from (up to 3 levels), and everything that reads it. Use it for impact analysis before changing a calculation.</p>}
              {lineage && (
                <div className="mt-3 space-y-4">
                  {[["Computed from (upstream)", lineage.upstream.map((u) => u.rule), "money"], ["Set by", lineage.writers, "accent"], ["Read by (downstream)", lineage.readers, "pass"]].map(([title, list]) => (
                    <div key={title as string}>
                      <div className="mb-1 flex items-center justify-between text-xs"><span className="font-medium">{title as string}</span><button onClick={() => focus((list as Rule[]).flatMap(ruleLines), "focus")} className="text-faint hover:text-fg">highlight all</button></div>
                      {(list as Rule[]).length ? (list as Rule[]).map((r) => <RuleRow key={r.id} r={r} />) : <p className="text-xs text-faint">none</p>}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {tab === "files" && (
            <div className="space-y-4 p-3">
              {props.files.length === 0 && <p className="text-xs text-muted">No files (online program: data comes through CICS).</p>}
              {props.files.map((f) => (
                <div key={f.select} className="overflow-hidden rounded-lg border border-line">
                  <div className="flex flex-wrap items-center gap-2 bg-panel-2 px-3 py-2 text-xs">
                    <span className="font-mono">{f.select}</span><Badge>DD {f.ddname}</Badge><Badge tone="accent">{f.organization}{f.access ? ` · ${f.access}` : ""}</Badge>
                    {f.layout && <span className="ml-auto font-mono text-faint">{f.layout.recordName} · {f.layout.recordLength} bytes</span>}
                  </div>
                  {f.layout && (
                    <table className="w-full font-mono text-[11px]">
                      <tbody>
                        {f.layout.fields.map((x) => (
                          <tr key={x.name + x.start} className="border-t border-line">
                            <td className="px-3 py-1">{x.name}</td><td className="px-2 py-1 text-faint">{x.pic}</td><td className="px-3 py-1 text-right text-faint">{x.start}–{x.start + x.length - 1}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </div>
              ))}
              {props.copybooks.length > 0 && <p className="text-xs text-muted">Copybooks: {props.copybooks.map((c) => <Badge key={c} className="mr-1">{c}</Badge>)}</p>}
            </div>
          )}

          {tab === "jobs" && (
            <div className="p-3 text-sm">
              {props.jobs.length ? props.jobs.map((j) => (
                <Link key={j} href={`/app/${props.project}/jobs/${j}`} className="mb-2 block rounded-lg border border-line px-3 py-2 font-mono hover:border-line-strong">{j} →</Link>
              )) : <p className="text-xs text-muted">No JCL in this project runs this program directly.</p>}
            </div>
          )}
        </div>
      </div>

      <div className="min-h-[60vh] lg:sticky lg:top-14 lg:h-[calc(100vh-3.5rem)]">
        <CobolEditor value={props.source} readOnly marks={marks} scrollTo={scrollTo}
          onLineClick={(l) => { setLineFilter(l); setTab("rules"); setMarks({ lines: [l], tone: "focus" }); }} />
      </div>
    </div>
  );
}
