"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CobolEditor } from "@/components/code/CobolEditor";
import { Retcode, btn } from "@/components/ui";
import type { SuiteRun } from "@/lib/app/regress";

type Kind = "program" | "copybook" | "jcl";
type Tab = { kind: Kind; name: string };
type Job = { jobid: string; jobname: string; owner: string; retcode: string; ended: string };
type CS = { id: string; name: string; files: Record<string, string> };
type Panel = "jobs" | "tests" | "log";

const key = (t: Tab) => `${t.kind}:${t.name}`;
const tip = "Tip: type a command such as SUBMIT INTCALC, BROWSE <dsn>, RUN SUITE <name> or OPEN <member>.";

export function Workbench(props: {
  project: string; name: string; system: string; online: boolean;
  programs: { name: string; kind: string }[]; copybooks: Record<string, string>; jcl: Record<string, string>;
  jobDescriptions: Record<string, string>;
  datasets: { dsn: string; dsorg: string; browsable: boolean }[];
  jobs: Job[]; suites: { id: string; name: string; cases: number; jobs: Record<string, string> }[]; changeSets: CS[];
}) {
  const { project } = props;
  const router = useRouter();
  const base = `/app/${project}`;

  // ---- editor state --------------------------------------------------------
  const [tabs, setTabs] = useState<Tab[]>([]);
  const [active, setActive] = useState<string | null>(null);
  const [prodSrc, setProdSrc] = useState<Record<string, string>>({});
  const [changes, setChanges] = useState<CS[]>(props.changeSets);
  const [csId, setCsId] = useState(props.changeSets[0]?.id ?? "");
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const cs = changes.find((c) => c.id === csId);
  const tab = tabs.find((t) => key(t) === active);

  // ---- bottom panel + status ------------------------------------------------
  const [panel, setPanel] = useState<Panel>("jobs");
  const [jobs, setJobs] = useState(props.jobs);
  const [log, setLog] = useState<string[]>([tip]);
  const [busy, setBusy] = useState<string | null>(null);
  const [suiteId, setSuiteId] = useState(props.suites[0]?.id ?? "");
  const [stages, setStages] = useState<string[]>([]);
  const [run, setRun] = useState<SuiteRun | null>(null);
  const [cmd, setCmd] = useState("");
  const [dsFilter, setDsFilter] = useState("");
  const say = (s: string) => setLog((l) => [...l.slice(-200), s]);

  useEffect(() => {
    window.dispatchEvent(new CustomEvent("workbench:context", { detail: { changeSetId: csId || undefined, program: tab?.kind === "program" ? tab.name : undefined } }));
  }, [csId, tab]);

  const open = useCallback(async (kind: Kind, name: string) => {
    const t = { kind, name };
    setTabs((ts) => (ts.some((x) => key(x) === key(t)) ? ts : [...ts, t]));
    setActive(key(t));
    if (kind === "program" && prodSrc[name] === undefined) {
      const r = await fetch(`/api/projects/${project}/programs/${name}`);
      const d = await r.json();
      setProdSrc((s) => ({ ...s, [name]: r.ok ? d.source : `* could not load ${name}: ${d.error}` }));
    }
  }, [project, prodSrc]);

  const close = (k: string) => {
    setTabs((ts) => ts.filter((t) => key(t) !== k));
    if (active === k) setActive(tabs.filter((t) => key(t) !== k).at(-1) ? key(tabs.filter((t) => key(t) !== k).at(-1)!) : null);
  };

  const textFor = (t: Tab) => {
    if (t.kind === "copybook") return props.copybooks[t.name] ?? "";
    if (t.kind === "jcl") return props.jcl[t.name] ?? "";
    return drafts[`${csId}:${t.name}`] ?? cs?.files[t.name] ?? prodSrc[t.name] ?? "";
  };
  const dirty = tab?.kind === "program" && drafts[`${csId}:${tab.name}`] !== undefined && drafts[`${csId}:${tab.name}`] !== (cs?.files[tab.name] ?? prodSrc[tab.name]);
  const changed = tab?.kind === "program" && Boolean(cs?.files[tab.name]);

  // ---- actions -------------------------------------------------------------
  const saveChange = async (): Promise<string | null> => {
    if (tab?.kind !== "program") return csId || null;
    const text = drafts[`${csId}:${tab.name}`];
    if (text === undefined) return csId || null;
    let target = cs;
    if (!target) {
      const r = await fetch(`/api/projects/${project}/changes`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name: `Edit ${tab.name}`, files: { [tab.name]: text } }) });
      if (!r.ok) { say(`ERROR saving change set: ${(await r.json()).error}`); return null; }
      target = await r.json();
    } else {
      const files = { ...target.files, [tab.name]: text };
      const r = await fetch(`/api/projects/${project}/changes/${target.id}`, { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ files }) });
      if (!r.ok) { say(`ERROR saving change set: ${(await r.json()).error}`); return null; }
      target = await r.json();
    }
    const saved = target!;
    setChanges((c) => [saved, ...c.filter((x) => x.id !== saved.id)]);
    setDrafts((d) => { const n = { ...d }; delete n[`${csId}:${tab.name}`]; return n; });
    setCsId(saved.id);
    say(`Saved ${tab.name} to change set "${saved.name}" (production is not touched).`);
    return saved.id;
  };

  const runSuite = async (sid = suiteId) => {
    if (busy) return;
    const suite = props.suites.find((s) => s.id === sid);
    if (!suite) { say("ERROR no such suite"); return; }
    setBusy("Running tests…"); setPanel("tests"); setStages([]); setRun(null);
    try {
      const changeSetId = await saveChange();
      say(`RUN SUITE ${suite.name}${changeSetId ? ` against change set ${changeSetId}` : " (production code only)"}`);
      const res = await fetch(`/api/projects/${project}/suites/${sid}/run`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ changeSetId: changeSetId || undefined }) });
      if (!res.body) throw new Error("no response");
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
          if (ev === "progress") {
            const line = data.type === "stage" ? data.text : data.type === "case" ? `  ${suite.jobs[data.caseId] ?? data.caseId} ${data.side.toUpperCase()} ${data.retcode}` : data.type === "case.done" ? `  ${suite.jobs[data.caseId] ?? data.caseId} → ${String(data.status).toUpperCase()}${data.diffs ? ` (${data.diffs} data set diffs)` : ""}` : "";
            if (line) setStages((s) => [...s, line]);
          } else if (ev === "result") { setRun(data); say(`Suite ${data.status.toUpperCase()}: ${data.counts.pass}/${data.cases.length} passed. PROD ${data.prod.unchanged ? "untouched" : "CHANGED"}.`); }
          else if (ev === "error") say(`ERROR ${data.error}`);
        }
      }
    } catch (e) { say(`ERROR ${(e as Error).message}`); }
    finally { setBusy(null); }
  };

  const submit = async (job: string) => {
    if (busy) return;
    setBusy(`Submitting ${job}…`); setPanel("jobs");
    try {
      const r = await fetch(`/api/projects/${project}/jobs`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ job, changeSetId: csId || undefined }) });
      const d = await r.json();
      if (!r.ok) { say(`ERROR ${d.error}`); return; }
      setJobs((j) => [{ jobid: d.jobid, jobname: d.jobname, owner: d.owner, retcode: d.retcode, ended: d.ended }, ...j]);
      say(`${d.jobid} ${d.jobname} ended ${d.retcode}`);
    } finally { setBusy(null); }
  };

  const command = (raw: string) => {
    const c = raw.trim(); if (!c) return;
    say(`===> ${c}`);
    const [verb, ...rest] = c.split(/\s+/);
    const arg = rest.join(" ").toUpperCase();
    switch (verb.toUpperCase()) {
      case "SUBMIT": case "SUB": return props.jcl[arg] ? submit(arg) : say(`ERROR no JCL member ${arg}`);
      case "BROWSE": case "B": return router.push(`${base}/datasets/${encodeURIComponent(arg)}`);
      case "RUN": {
        const name = arg.replace(/^SUITE\s+/, "");
        const s = props.suites.find((x) => x.id.toUpperCase() === name || x.name.toUpperCase().includes(name));
        return s ? runSuite(s.id) : say(`ERROR no suite matching ${name}`);
      }
      case "OPEN": case "EDIT": {
        if (props.programs.some((p) => p.name === arg)) return open("program", arg);
        if (props.jcl[arg]) return open("jcl", arg);
        if (props.copybooks[arg]) return open("copybook", arg);
        return say(`ERROR no member ${arg}`);
      }
      default: return say(`ERROR unknown command ${verb}. ${tip}`);
    }
  };

  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if (e.key === "F5") { e.preventDefault(); if (tab?.kind === "jcl") submit(tab.name); else runSuite(); }
      if (e.key === "F3" && active) { e.preventDefault(); close(active); }
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  });

  const dsList = useMemo(() => {
    const f = dsFilter.trim().toUpperCase().replace(/\*/g, "");
    return props.datasets.filter((d) => !f || d.dsn.includes(f));
  }, [dsFilter, props.datasets]);
  const lastJob = jobs[0];

  // ---- render --------------------------------------------------------------
  return (
    <div className="wb flex min-w-0 flex-1 flex-col font-sans">
      {/* top bar */}
      <div className="flex items-center gap-4 border-b border-line bg-panel px-3 py-1.5 text-xs">
        <span className="font-semibold uppercase tracking-wider">{props.name}</span>
        <span className="font-mono text-faint">{props.system}</span>
        <span className="flex items-center gap-1.5 font-mono"><span className={`h-2 w-2 rounded-full ${props.online ? "bg-phosphor" : "bg-line-strong"}`} />PROD {props.online ? "ONLINE" : "NOT STARTED"}</span>
        <label className="ml-auto flex items-center gap-2 text-muted" title="Edits are saved to this change set. Production code is never changed.">
          Change set
          <select value={csId} onChange={(e) => setCsId(e.target.value)} className="rounded border border-line-strong bg-panel-2 px-2 py-1 text-fg">
            <option value="">(new change set on save)</option>
            {changes.map((c) => <option key={c.id} value={c.id}>{c.name} · {Object.keys(c.files).join(", ") || "empty"}</option>)}
          </select>
        </label>
        <Link href={base} className="text-muted hover:text-fg" title="Project overview and classic pages">Classic view</Link>
      </div>

      <div className="flex min-h-0 flex-1">
        {/* explorer */}
        <aside className="flex w-60 shrink-0 flex-col overflow-y-auto border-r border-line bg-panel/40 text-xs">
          <Section title="Programs">{props.programs.map((p) => <Item key={p.name} label={p.name} hint={p.kind} mark={Boolean(cs?.files[p.name])} onClick={() => open("program", p.name)} />)}</Section>
          <Section title="JCL" closed>{Object.keys(props.jcl).sort().map((n) => <Item key={n} label={n} hint={props.jobDescriptions[n]} onClick={() => open("jcl", n)} />)}</Section>
          <Section title="Copybooks" closed>{Object.keys(props.copybooks).sort().map((n) => <Item key={n} label={n} onClick={() => open("copybook", n)} />)}</Section>
          <Section title="Data sets">
            <input value={dsFilter} onChange={(e) => setDsFilter(e.target.value)} placeholder="Filter, e.g. AWS.M2.*" className="mx-2 mb-1 w-[calc(100%-1rem)] rounded border border-line-strong bg-panel-2 px-2 py-1 font-mono outline-none focus:border-phosphor" />
            {!props.online && <p className="px-3 py-1 text-faint">Start the PROD region from the <Link href={base} className="text-accent underline">overview</Link> to build the catalog.</p>}
            {dsList.map((d) => d.browsable
              ? <Link key={d.dsn} href={`${base}/datasets/${encodeURIComponent(d.dsn)}`} title="Open data set" className="flex justify-between gap-2 px-3 py-0.5 font-mono hover:bg-panel-2"><span className="truncate">{d.dsn}</span><span className="text-faint">{d.dsorg}</span></Link>
              : <div key={d.dsn} className="flex justify-between gap-2 px-3 py-0.5 font-mono text-faint"><span className="truncate">{d.dsn}</span><span>{d.dsorg}</span></div>)}
          </Section>
        </aside>

        {/* workspace */}
        <main className="flex min-w-0 flex-1 flex-col">
          <div className="flex items-center overflow-x-auto border-b border-line bg-panel/60 text-xs">
            {tabs.map((t) => (
              <div key={key(t)} className={`flex items-center gap-2 border-r border-line px-3 py-1.5 font-mono ${key(t) === active ? "bg-bg text-fg" : "text-muted"}`}>
                <button onClick={() => setActive(key(t))}>{t.name}{t.kind === "jcl" ? ".jcl" : t.kind === "copybook" ? ".cpy" : ".cbl"}</button>
                <button onClick={() => close(key(t))} title="Close (F3)" className="text-faint hover:text-fg">×</button>
              </div>
            ))}
            {tab && (
              <div className="ml-auto flex items-center gap-2 px-2 py-1">
                {tab.kind === "program" && <>
                  <span className="text-faint">{dirty ? "unsaved edit" : changed ? "changed in change set" : "production copy"}</span>
                  <button className={btn.secondary} disabled={!dirty || Boolean(busy)} onClick={saveChange} title="Save this program to the selected change set">Save to change set</button>
                  <select value={suiteId} onChange={(e) => setSuiteId(e.target.value)} className="rounded border border-line-strong bg-panel-2 px-2 py-1" title="Suite to run">
                    {props.suites.map((s) => <option key={s.id} value={s.id}>{s.name} ({s.cases} jobs)</option>)}
                  </select>
                  <button className={btn.primary} disabled={Boolean(busy)} onClick={() => runSuite()} title="Save, then run production and your change side by side in TEST regions (F5)">Run tests on this change</button>
                </>}
                {tab.kind === "jcl" && <button className={btn.primary} disabled={Boolean(busy) || !props.online} onClick={() => submit(tab.name)} title={props.online ? "Submit to the PROD region (F5)" : "Start the PROD region first"}>Submit job</button>}
              </div>
            )}
          </div>
          <div className="min-h-0 flex-1 overflow-hidden">
            {tab ? (
              <CobolEditor key={`${key(tab)}:${csId}`} value={textFor(tab)} language={tab.kind === "jcl" ? "jcl" : "cobol"} readOnly={tab.kind !== "program"}
                onChange={tab.kind === "program" ? (v) => setDrafts((d) => ({ ...d, [`${csId}:${tab.name}`]: v })) : undefined} className="h-full" />
            ) : (
              <div className="grid h-full place-items-center p-8 text-center text-sm text-muted">
                <div className="max-w-md space-y-2">
                  <p className="text-fg">Open a program from the explorer to start.</p>
                  <p>Edit it, then press <b>Run tests on this change</b>. Production and your change run side by side in isolated TEST regions, and the data they write is compared field by field.</p>
                  <p className="text-faint">Open a JCL member and press <b>Submit job</b> to run it on the PROD region.</p>
                </div>
              </div>
            )}
          </div>

          {/* bottom panel */}
          <div className="flex h-64 shrink-0 flex-col border-t border-line bg-panel/40">
            <div className="flex items-center gap-1 border-b border-line px-2 text-xs">
              {(["jobs", "tests", "log"] as Panel[]).map((p) => (
                <button key={p} onClick={() => setPanel(p)} className={`px-3 py-1.5 uppercase tracking-wider ${panel === p ? "border-b-2 border-phosphor text-fg" : "text-muted"}`}>{p === "jobs" ? "Jobs" : p === "tests" ? "Test runs" : "Messages"}</button>
              ))}
              {busy && <span className="ml-auto flex items-center gap-2 text-faint"><span className="pulse-dot h-1.5 w-1.5 rounded-full bg-phosphor" />{busy}</span>}
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto font-mono text-xs">
              {panel === "jobs" && (jobs.length ? (
                <table className="w-full">
                  <thead className="text-left text-faint"><tr><th className="px-3 py-1">JOBID</th><th>JOBNAME</th><th>OWNER</th><th>ENDED</th><th className="px-3 text-right">RC</th></tr></thead>
                  <tbody>{jobs.map((j) => (
                    <tr key={j.jobid} className="border-t border-line hover:bg-panel-2">
                      <td className="px-3 py-1"><Link href={`${base}/output/${j.jobid}`} className="text-accent hover:underline" title="Open job output">{j.jobid}</Link></td>
                      <td>{j.jobname}</td><td className="text-faint">{j.owner}</td><td className="text-faint">{j.ended?.slice(11, 19)}</td>
                      <td className="px-3 text-right"><Retcode value={j.retcode} /></td>
                    </tr>))}</tbody>
                </table>
              ) : <p className="p-3 text-muted">No jobs yet. Open a JCL member and press Submit job, or type SUBMIT INTCALC below.</p>)}
              {panel === "tests" && (
                <div className="grid h-full grid-cols-[1fr_1.2fr]">
                  <pre className="term overflow-y-auto whitespace-pre-wrap p-3 text-muted">{stages.length ? stages.join("\n") : "Press Run tests on this change to run a suite."}</pre>
                  <div className="overflow-y-auto border-l border-line p-3">
                    {run ? (
                      <div className="space-y-2">
                        <div className="flex items-center gap-3">
                          <span className={`rounded px-2 py-0.5 font-semibold ${run.status === "pass" ? "bg-pass-bg text-phosphor" : "bg-fail-bg text-fail"}`}>{run.status.toUpperCase()}</span>
                          <span>{run.counts.pass}/{run.cases.length} passed</span>
                          <span className={run.prod.unchanged ? "text-phosphor" : "text-fail"}>PROD {run.prod.unchanged ? "untouched" : "changed"}</span>
                          <Link href={`${base}/suites/${run.suiteId}?run=${run.id}`} className="ml-auto text-accent hover:underline">Open full diff →</Link>
                        </div>
                        {run.compile.filter((c) => !c.ok).map((c) => <div key={c.program} className="text-fail">Compile failed: {c.program}</div>)}
                        {run.cases.map((c) => (
                          <div key={c.caseId} className="flex items-center gap-2 border-t border-line pt-1">
                            <span className={c.status === "pass" ? "text-phosphor" : "text-fail"}>{c.status.toUpperCase().padEnd(5)}</span>
                            <span>{c.job}</span>
                            <span className="truncate text-faint">{c.datasets.filter((d) => d.changed || d.added || d.removed).map((d) => `${d.dsn}: ${d.changed} changed`).join(" · ") || c.message || "no data differences"}</span>
                          </div>
                        ))}
                      </div>
                    ) : <p className="text-muted">Results appear here: pass/fail per job, data set differences, and proof production was not touched.</p>}
                  </div>
                </div>
              )}
              {panel === "log" && <pre className="term whitespace-pre-wrap p-3 text-muted">{log.join("\n")}</pre>}
            </div>
            <form onSubmit={(e) => { e.preventDefault(); command(cmd); setCmd(""); setPanel((p) => (p === "jobs" || p === "tests" ? p : "log")); }} className="flex items-center gap-2 border-t border-line px-3 py-1 font-mono text-xs">
              <label htmlFor="wb-cmd" className="text-phosphor">COMMAND ===&gt;</label>
              <input id="wb-cmd" value={cmd} onChange={(e) => setCmd(e.target.value)} placeholder="SUBMIT INTCALC · BROWSE <dsn> · RUN SUITE <name> · OPEN CBACT04C" className="min-w-0 flex-1 bg-transparent uppercase outline-none placeholder:normal-case placeholder:text-faint" />
            </form>
          </div>
        </main>
      </div>

      {/* status bar + F-keys */}
      <div className="flex items-center gap-4 border-t border-line bg-panel px-3 py-1 font-mono text-[11px] text-faint">
        <span>zsim · GnuCOBOL 3.2</span><span>region PROD</span>
        {lastJob && <span>last job {lastJob.jobid} {lastJob.retcode}</span>}
        <span className="ml-auto">F3=Close  F5=Run tests / Submit</span>
      </div>
    </div>
  );
}

function Section({ title, children, closed }: { title: string; children: React.ReactNode; closed?: boolean }) {
  return (
    <details open={!closed} className="border-b border-line">
      <summary className="cursor-pointer select-none px-3 py-2 font-semibold uppercase tracking-wider text-muted hover:text-fg">{title}</summary>
      <div className="pb-2">{children}</div>
    </details>
  );
}

function Item({ label, hint, mark, onClick }: { label: string; hint?: string; mark?: boolean; onClick: () => void }) {
  return (
    <button onClick={onClick} title={hint ? `${label}: ${hint}` : `Open ${label}`} className="flex w-full items-center justify-between gap-2 px-3 py-0.5 text-left font-mono hover:bg-panel-2">
      <span className={mark ? "text-money" : ""}>{label}{mark ? " ●" : ""}</span>
      {hint && <span className="truncate text-faint">{hint.length > 18 ? "" : hint}</span>}
    </button>
  );
}
