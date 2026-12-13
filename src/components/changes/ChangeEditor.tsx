"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { CobolEditor } from "@/components/code/CobolEditor";
import { CodeDiff } from "@/components/report/CodeDiff";
import { lineDiff } from "@/lib/diff/text";
import type { ChangeSet } from "@/lib/app/regress";
import { Badge, btn } from "@/components/ui";

type Prog = { name: string; kind: string };

export function ChangeEditor({ project, change, production: prod0, programs, suites, initialProgram }: {
  project: string; change: ChangeSet; production: Record<string, string>; programs: Prog[]; suites: { id: string; name: string }[]; initialProgram?: string;
}) {
  const router = useRouter();
  const [files, setFiles] = useState<Record<string, string>>(change.files);
  const [production, setProduction] = useState(prod0);
  const [saved, setSaved] = useState<Record<string, string>>(change.files);
  const [cur, setCur] = useState<string | undefined>(initialProgram && change.files[initialProgram] !== undefined ? initialProgram : Object.keys(change.files)[0]);
  const [view, setView] = useState<"edit" | "diff">("edit");
  const [compile, setCompile] = useState<{ ok: boolean; listing: string; program: string } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [adding, setAdding] = useState("");
  const [suite, setSuite] = useState(suites[0]?.id ?? "");

  // receive edits proposed by the agent panel
  useEffect(() => {
    const h = (e: Event) => {
      const d = (e as CustomEvent<{ program: string; source: string }>).detail;
      if (!d?.program) return;
      setFiles((f) => ({ ...f, [d.program]: d.source }));
      setCur(d.program); setView("diff");
    };
    window.addEventListener("agent:apply-edit", h);
    return () => window.removeEventListener("agent:apply-edit", h);
  }, []);
  // let the agent know what's open
  useEffect(() => {
    window.dispatchEvent(new CustomEvent("workbench:context", { detail: { changeSetId: change.id, program: cur } }));
  }, [change.id, cur]);

  const dirty = JSON.stringify(files) !== JSON.stringify(saved);
  const edited = (p: string) => files[p] !== production[p];
  const rows = useMemo(() => (cur ? lineDiff(production[cur] ?? "", files[cur] ?? "") : []), [cur, files, production]);
  const changedLines = rows.filter((r) => r.type === "change").length;

  const save = async () => {
    setBusy("save");
    const r = await fetch(`/api/projects/${project}/changes/${change.id}`, { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ files }) });
    if (r.ok) setSaved(files);
    setBusy(null);
  };
  const doCompile = async () => {
    if (!cur) return;
    setBusy("compile");
    const r = await fetch(`/api/projects/${project}/compile`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ program: cur, source: files[cur] }) });
    const j = await r.json();
    setCompile({ ...j, program: cur });
    setBusy(null);
  };
  const addProgram = async (name: string) => {
    const r = await fetch(`/api/projects/${project}/programs/${name}`);
    if (!r.ok) return;
    const { source } = await r.json();
    setProduction((p) => ({ ...p, [name]: source }));
    setFiles((f) => ({ ...f, [name]: source }));
    setCur(name); setAdding("");
  };
  const runSuite = async () => {
    if (dirty) await save();
    router.push(`/app/${project}/suites/${suite}?change=${change.id}`);
  };

  return (
    <div className="grid min-h-[calc(100vh-10rem)] lg:grid-cols-[240px_1fr]">
      <aside className="border-r border-line">
        <div className="px-4 pt-4 text-[11px] uppercase tracking-wider text-faint">Programs in this change</div>
        <ul className="p-2">
          {Object.keys(files).map((p) => (
            <li key={p}>
              <button onClick={() => { setCur(p); setCompile(null); }} className={`flex w-full items-center justify-between rounded-md px-2 py-1.5 font-mono text-sm ${p === cur ? "bg-panel-2" : "hover:bg-panel-2/60"}`}>
                <span>{p}</span>{edited(p) ? <Badge tone="money">edited</Badge> : <Badge>unchanged</Badge>}
              </button>
            </li>
          ))}
        </ul>
        <div className="flex gap-2 px-3">
          <select value={adding} onChange={(e) => setAdding(e.target.value)} className="min-w-0 flex-1 rounded-lg border border-line-strong bg-panel-2 px-2 py-1 font-mono text-xs">
            <option value="">Add program…</option>
            {programs.filter((p) => files[p.name] === undefined).map((p) => <option key={p.name} value={p.name}>{p.name} ({p.kind})</option>)}
          </select>
          <button disabled={!adding} onClick={() => addProgram(adding)} className={btn.secondary + " !px-2 !py-1 text-xs"}>Add</button>
        </div>
        <div className="mt-6 space-y-2 border-t border-line p-3">
          <div className="text-[11px] uppercase tracking-wider text-faint">Verify</div>
          <select value={suite} onChange={(e) => setSuite(e.target.value)} className="w-full rounded-lg border border-line-strong bg-panel-2 px-2 py-1.5 text-xs">
            {suites.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
          <button onClick={runSuite} disabled={!suite} className={btn.primary + " w-full justify-center"}>Run suite against this change</button>
          <p className="text-[11px] leading-relaxed text-faint">Runs production and this change side by side in isolated TEST regions. PROD is never touched.</p>
        </div>
      </aside>

      <div className="flex min-w-0 flex-col">
        <div className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-2">
          <span className="font-mono text-sm">{cur ?? "—"}</span>
          {cur && <span className="text-xs text-faint">{changedLines} changed line{changedLines === 1 ? "" : "s"} vs production</span>}
          <div className="ml-2 flex rounded-lg border border-line-strong p-0.5 text-xs">
            {(["edit", "diff"] as const).map((v) => <button key={v} onClick={() => setView(v)} className={`rounded-md px-2.5 py-1 ${view === v ? "bg-panel-2" : "text-muted"}`}>{v === "edit" ? "Edit" : "Diff vs production"}</button>)}
          </div>
          <div className="ml-auto flex gap-2">
            {cur && edited(cur) && <button onClick={() => setFiles((f) => ({ ...f, [cur]: production[cur] }))} className={btn.ghost}>Revert</button>}
            <button onClick={doCompile} disabled={!cur || busy !== null} className={btn.secondary}>{busy === "compile" ? "Compiling…" : "Compile"}</button>
            <button onClick={save} disabled={!dirty || busy !== null} className={btn.primary}>{busy === "save" ? "Saving…" : dirty ? "Save" : "Saved"}</button>
          </div>
        </div>
        {compile && compile.program === cur && (
          <div className={`border-b border-line px-4 py-2 text-xs ${compile.ok ? "text-pass" : "text-fail"}`}>
            {compile.ok ? `✓ ${cur} compiles (GnuCOBOL -std=ibm)` : `✗ ${cur} has compile errors`}
            {compile.listing && <pre className="mt-1 max-h-40 overflow-auto whitespace-pre-wrap font-mono text-[11px] text-muted">{compile.listing}</pre>}
          </div>
        )}
        <div className="h-[calc(100vh-13rem)] min-h-[420px] overflow-auto">
          {!cur ? <p className="p-6 text-sm text-muted">Add a program to start editing.</p>
            : view === "edit" ? <CobolEditor value={files[cur]} onChange={(v) => setFiles((f) => ({ ...f, [cur]: v }))} />
            : <div className="p-4"><CodeDiff rows={rows} marks={[]} caption={`${changedLines} changed lines`} /></div>}
        </div>
      </div>
    </div>
  );
}
