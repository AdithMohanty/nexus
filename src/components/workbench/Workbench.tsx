"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { CobolEditor } from "@/components/code/CobolEditor";
import { JobOutput } from "@/components/jobs/JobOutput";
import { AgentDock } from "@/components/agent/AgentDock";
import { BootButton } from "@/components/app/BootButton";
import { RunPipeline, StackChip, streamRun, usePlatform, type PipelineState } from "@/components/process/Stack";
import { Retcode, btn } from "@/components/ui";
import type { SuiteRun } from "@/lib/app/regress";
import type { JobResult } from "@/lib/zsim/system";

type Kind = "program" | "copybook" | "jcl" | "job" | "dataset";
type Tab = { kind: Kind; name: string };
type Job = { jobid: string; jobname: string; owner: string; retcode: string; ended: string };
type CS = { id: string; name: string; files: Record<string, string> };
type Panel = "jobs" | "tests" | "log";

const key = (t: Tab) => `${t.kind}:${t.name}`;
const EXT: Record<Kind, string> = { program: ".cbl", copybook: ".cpy", jcl: ".jcl", job: " output", dataset: "" };
const tip = "Tip: type a command such as SUBMIT INTCALC, BROWSE <dsn>, RUN SUITE <name> or OPEN <member>.";

export function Workbench(props: {
  project: string; name: string; system: string; online: boolean;
  programs: { name: string; kind: string }[]; copybooks: Record<string, string>; jcl: Record<string, string>;
  jobDescriptions: Record<string, string>;
  datasets: { dsn: string; dsorg: string; browsable: boolean }[];
  jobs: Job[]; suites: { id: string; name: string; cases: number; jobs: Record<string, string> }[]; changeSets: CS[];
  initial?: { open?: string; job?: string; ds?: string; change?: string };
}) {
  const { project } = props;
  const platform = usePlatform();

  // ---- editor state --------------------------------------------------------
  const [tabs, setTabs] = useState<Tab[]>([]);
  const [active, setActive] = useState<string | null>(null);
  const [prodSrc, setProdSrc] = useState<Record<string, string>>({});
  const [changes, setChanges] = useState<CS[]>(props.changeSets);
  const [csId, setCsId] = useState(props.initial?.change ?? props.changeSets[0]?.id ?? "");
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const cs = changes.find((c) => c.id === csId);
  const tab = tabs.find((t) => key(t) === active);

  // ---- bottom panel, assistant, status --------------------------------------
  const [panel, setPanel] = useState<Panel>("jobs");
  const [jobs, setJobs] = useState(props.jobs);
  const [log, setLog] = useState<string[]>([tip]);
  const [busy, setBusy] = useState<string | null>(null);
  const [suiteId, setSuiteId] = useState(props.suites[0]?.id ?? "");
  const [pipe, setPipe] = useState<PipelineState | null>(null);
  const [run, setRun] = useState<SuiteRun | null>(null);
  const [cmd, setCmd] = useState("");
  const [dsFilter, setDsFilter] = useState("");
  const [aiOpen, setAiOpen] = useState(false);
  const [ask, setAsk] = useState<{ text: string; n: number } | null>(null);
  const say = (s: string) => setLog((l) => [...l.slice(-200), s]);
  const askAI = (text: string) => { setAiOpen(true); setAsk({ text, n: Date.now() }); };

  useEffect(() => {
    window.dispatchEvent(new CustomEvent("workbench:context", { detail: { changeSetId: csId || undefined, program: tab?.kind === "program" ? tab.name : undefined } }));
  }, [csId, tab, aiOpen]);

  const open = useCallback(async (kind: Kind, name: string) => {
    const t = { kind, name };
    setTabs((ts) => (ts.some((x) => key(x) === key(t)) ? ts : [...ts, t]));
    setActive(key(t));
    if (kind === "program" && prodSrc[name] === undefined) {
      try {
        const r = await fetch(`/api/projects/${project}/programs/${name}`);
        const d = await r.json().catch(() => ({ error: `HTTP ${r.status}` }));
        setProdSrc((s) => ({ ...s, [name]: r.ok && typeof d.source === "string" ? d.source : `      * could not load ${name}: ${d.error ?? "unknown error"}` }));
      } catch (e) {
        setProdSrc((s) => ({ ...s, [name]: `      * could not load ${name}: ${(e as Error).message}` }));
      }
    }
  }, [project, prodSrc]);

  // Keep the session (open tabs, unsaved edits, selections, last run) when leaving and coming back.
  const store = `workbench:${project}`;
  const [restored, setRestored] = useState(false);
  useEffect(() => {
    try {
      const s = JSON.parse(localStorage.getItem(store) ?? "null");
      if (s) {
        if (Array.isArray(s.tabs)) setTabs(s.tabs);
        if (s.active) setActive(s.active);
        if (s.drafts) setDrafts(Object.fromEntries(Object.entries(s.drafts as Record<string, string>).filter(([, v]) => typeof v === "string" && v.trim())));
        if (!props.initial?.change && typeof s.csId === "string" && (s.csId === "" || props.changeSets.some((c) => c.id === s.csId))) setCsId(s.csId);
        if (props.suites.some((x) => x.id === s.suiteId)) setSuiteId(s.suiteId);
        if (s.panel) setPanel(s.panel);
        if (s.aiOpen) setAiOpen(true);
        if (typeof s.dsFilter === "string") setDsFilter(s.dsFilter);
        if (s.run) { setRun(s.run); setPipe({ events: [], total: s.run.cases?.length ?? 0, done: { status: s.run.status, prodUntouched: s.run.prod?.unchanged } }); }
        for (const t of (s.tabs ?? []) as Tab[]) if (t.kind === "program") open("program", t.name);
      }
    } catch { /* storage unavailable or corrupt: start fresh */ }
    setRestored(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (!restored) return;
    try { localStorage.setItem(store, JSON.stringify({ tabs, active, drafts, csId, suiteId, panel, aiOpen, dsFilter, run })); } catch { /* full or unavailable */ }
  }, [restored, store, tabs, active, drafts, csId, suiteId, panel, aiOpen, dsFilter, run]);

  // deep links: ?open=CBACT04C · ?job=JOB00012 · ?ds=AWS.M2.CARDDEMO.ACCTDATA.VSAM.KSDS
  useEffect(() => {
    const i = props.initial;
    if (!restored || !i) return;
    const m = i.open?.toUpperCase();
    if (m) {
      if (props.programs.some((p) => p.name === m)) open("program", m);
      else if (props.jcl[m]) open("jcl", m);
      else if (props.copybooks[m]) open("copybook", m);
    }
    if (i.job) open("job", i.job.toUpperCase());
    if (i.ds) open("dataset", decodeURIComponent(i.ds).toUpperCase());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [restored]);

  const close = (k: string) => {
    const rest = tabs.filter((t) => key(t) !== k);
    setTabs(rest);
    if (active === k) setActive(rest.at(-1) ? key(rest.at(-1)!) : null);
  };

  const textFor = (t: Tab) => {
    if (t.kind === "copybook") return props.copybooks[t.name] ?? "";
    if (t.kind === "jcl") return props.jcl[t.name] ?? "";
    // an empty draft is never a real edit (e.g. typed before the source loaded); fall through to the saved source
    return drafts[`${csId}:${t.name}`] || cs?.files[t.name] || prodSrc[t.name] || "";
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
      const r = await fetch(`/api/projects/${project}/changes`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name: `Change ${tab.name}`, files: { [tab.name]: text } }) });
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
    setBusy("Running tests…"); setPanel("tests"); setRun(null);
    setPipe({ saving: true, events: [], total: suite.cases });
    try {
      const changeSetId = await saveChange();
      setPipe({ events: [], total: suite.cases });
      say(`RUN SUITE ${suite.name}${changeSetId ? ` against change set ${changeSetId}` : " (production code only)"}`);
      const res = await fetch(`/api/projects/${project}/suites/${sid}/run`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ changeSetId: changeSetId || undefined }) });
      await streamRun(res, {
        event: (e) => setPipe((p) => (p ? { ...p, events: [...p.events, e] } : p)),
        result: (r) => {
          const data = r as SuiteRun;
          setRun(data);
          setPipe((p) => (p ? { ...p, done: { status: data.status, prodUntouched: data.prod.unchanged } } : p));
          say(`Suite ${data.status.toUpperCase()}: ${data.counts.pass}/${data.cases.length} passed. PROD ${data.prod.unchanged ? "untouched" : "CHANGED"}.`);
        },
        error: (m) => { setPipe((p) => (p ? { ...p, error: m } : p)); say(`ERROR ${m}`); },
      });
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
      case "BROWSE": case "B": return open("dataset", arg);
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
      if (e.key === "F9") { e.preventDefault(); setAiOpen((o) => !o); }
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  });

  const dsList = useMemo(() => {
    const f = dsFilter.trim().toUpperCase().replace(/\*/g, "");
    return props.datasets.filter((d) => !f || d.dsn.includes(f));
  }, [dsFilter, props.datasets]);
  const lastJob = jobs[0];
  const verifyHref = `/app/${project}/verify${csId ? `?change=${csId}` : ""}`;

  // ---- render --------------------------------------------------------------
  return (
    <div className="flex min-w-0 flex-1">
      <div className="wb flex min-w-0 flex-1 flex-col font-sans">
        {/* top bar */}
        <div className="flex items-center gap-4 border-b border-line bg-panel px-3 py-1.5 text-xs">
          <Link href="/app" className="text-muted hover:text-fg" title="All projects">← Projects</Link>
          <span className="font-semibold uppercase tracking-wider">{props.name}</span>
          <span className="flex items-center gap-1.5 font-mono"><span className={`h-2 w-2 rounded-full ${props.online ? "bg-phosphor" : "bg-line-strong"}`} />PROD {props.online ? "ONLINE" : "NOT STARTED"}</span>
          <label className="ml-auto flex items-center gap-2 text-muted" title="Edits are saved to this change set. Production code is never changed.">
            Change set
            <select value={csId} onChange={(e) => setCsId(e.target.value)} className="max-w-64 rounded border border-line-strong bg-panel-2 px-2 py-1 text-fg">
              <option value="">(new change set on save)</option>
              {changes.map((c) => <option key={c.id} value={c.id}>{c.name} · {Object.keys(c.files).join(", ") || "empty"}</option>)}
            </select>
          </label>
          <Link href={verifyHref} className={btn.secondary + " !py-1 text-xs"} title="See the full field-by-field verification for this change set, and let a Factory droid fix it">Verify this change →</Link>
          <button onClick={() => setAiOpen((o) => !o)} className={`rounded-md border px-2.5 py-1 ${aiOpen ? "border-accent bg-accent-bg text-fg" : "border-line-strong text-muted hover:text-fg"}`} title="Open the AI assistant (F9)">
            ✦ Ask AI
          </button>
        </div>

        <div className="flex min-h-0 flex-1">
          {/* explorer */}
          <aside className="flex w-60 shrink-0 flex-col overflow-y-auto border-r border-line bg-panel/40 text-xs">
            <Section title="Programs">{props.programs.map((p) => <Item key={p.name} label={p.name} hint={p.kind} mark={Boolean(cs?.files[p.name])} onClick={() => open("program", p.name)} />)}</Section>
            <Section title="JCL" closed>{Object.keys(props.jcl).sort().map((n) => <Item key={n} label={n} hint={props.jobDescriptions[n]} onClick={() => open("jcl", n)} />)}</Section>
            <Section title="Copybooks" closed>{Object.keys(props.copybooks).sort().map((n) => <Item key={n} label={n} onClick={() => open("copybook", n)} />)}</Section>
            <Section title="Data sets">
              <input value={dsFilter} onChange={(e) => setDsFilter(e.target.value)} placeholder="Filter, e.g. ACCT" className="mx-2 mb-1 w-[calc(100%-1rem)] rounded border border-line-strong bg-panel-2 px-2 py-1 font-mono outline-none focus:border-phosphor" />
              {!props.online && <p className="px-3 py-1 text-faint">Start the PROD region to build the catalog.</p>}
              {dsList.map((d) => d.browsable
                ? <button key={d.dsn} onClick={() => open("dataset", d.dsn)} title="Open data set" className="flex w-full justify-between gap-2 px-3 py-0.5 text-left font-mono hover:bg-panel-2"><span className="truncate">{d.dsn.replace(/^AWS\.M2\.CARDDEMO\./, "")}</span><span className="text-faint">{d.dsorg}</span></button>
                : <div key={d.dsn} className="flex justify-between gap-2 px-3 py-0.5 font-mono text-faint"><span className="truncate">{d.dsn.replace(/^AWS\.M2\.CARDDEMO\./, "")}</span><span>{d.dsorg}</span></div>)}
            </Section>
          </aside>

          {/* workspace */}
          <main className="flex min-w-0 flex-1 flex-col">
            <div className="flex items-center overflow-x-auto border-b border-line bg-panel/60 text-xs">
              {tabs.map((t) => (
                <div key={key(t)} className={`flex shrink-0 items-center gap-2 border-r border-line px-3 py-1.5 font-mono ${key(t) === active ? "bg-bg text-fg" : "text-muted"}`}>
                  <button onClick={() => setActive(key(t))} title={t.name}>{t.kind === "dataset" ? t.name.replace(/^AWS\.M2\.CARDDEMO\./, "") : t.name}{EXT[t.kind]}{t.kind === "program" && drafts[`${csId}:${t.name}`] !== undefined ? <span className="text-money" title="Unsaved edit (kept in this browser)"> ●</span> : null}</button>
                  <button onClick={() => close(key(t))} title="Close (F3)" className="text-faint hover:text-fg">×</button>
                </div>
              ))}
              {tab && (
                <div className="ml-auto flex shrink-0 items-center gap-2 px-2 py-1">
                  {tab.kind === "program" && <>
                    <span className="text-faint">{dirty ? "unsaved edit" : changed ? "changed in change set" : "production copy"}</span>
                    <button className={btn.ghost + " !px-2 !py-1 text-xs"} onClick={() => askAI(`Explain what ${tab.name} does and which data sets it reads and writes.`)} title="Ask the AI assistant about this program">Explain</button>
                    <button className={btn.secondary + " !py-1 text-xs"} disabled={!dirty || Boolean(busy)} onClick={saveChange} title="Save this program to the selected change set">Save</button>
                    <select value={suiteId} onChange={(e) => setSuiteId(e.target.value)} className="rounded border border-line-strong bg-panel-2 px-2 py-1" title="Which jobs to run">
                      {props.suites.map((s) => <option key={s.id} value={s.id}>{s.name} ({s.cases} jobs)</option>)}
                    </select>
                    <button className={btn.primary + " !py-1 text-xs"} disabled={Boolean(busy)} onClick={() => runSuite()} title="Save, then run production and your change side by side in TEST regions (F5)">▶ Run tests</button>
                  </>}
                  {tab.kind === "jcl" && <button className={btn.primary + " !py-1 text-xs"} disabled={Boolean(busy) || !props.online} onClick={() => submit(tab.name)} title={props.online ? "Submit to the PROD region (F5)" : "Start the PROD region first"}>▶ Submit job</button>}
                </div>
              )}
            </div>
            <div className="min-h-0 flex-1 overflow-hidden">
              {!tab ? (
                <Welcome online={props.online} project={project} />
              ) : tab.kind === "job" ? (
                <div className="h-full overflow-auto p-4"><JobTab project={project} jobid={tab.name} /></div>
              ) : tab.kind === "dataset" ? (
                <DatasetTab project={project} dsn={tab.name} />
              ) : (
                <CobolEditor key={`${key(tab)}:${csId}`} value={textFor(tab)} language={tab.kind === "jcl" ? "jcl" : "cobol"} readOnly={tab.kind !== "program"}
                  onChange={tab.kind === "program" ? (v) => setDrafts((d) => ({ ...d, [`${csId}:${tab.name}`]: v })) : undefined} className="h-full" />
              )}
            </div>

            {/* bottom panel */}
            <div className="flex h-64 shrink-0 flex-col border-t border-line bg-panel/40">
              <div className="flex items-center gap-1 border-b border-line px-2 text-xs">
                {(["jobs", "tests", "log"] as Panel[]).map((p) => (
                  <button key={p} onClick={() => setPanel(p)} className={`px-3 py-1.5 uppercase tracking-wider ${panel === p ? "border-b-2 border-phosphor text-fg" : "text-muted"}`}>{p === "jobs" ? "Jobs" : p === "tests" ? "Test run" : "Messages"}</button>
                ))}
                {busy && <span className="ml-auto flex items-center gap-2 text-faint"><span className="pulse-dot h-1.5 w-1.5 rounded-full bg-phosphor" />{busy}</span>}
              </div>
              <div className="min-h-0 flex-1 overflow-y-auto font-mono text-xs">
                {panel === "jobs" && (jobs.length ? (
                  <table className="w-full">
                    <thead className="text-left text-faint"><tr><th className="px-3 py-1">JOBID</th><th>JOBNAME</th><th>OWNER</th><th>ENDED</th><th className="px-3 text-right">RC</th></tr></thead>
                    <tbody>{jobs.map((j) => (
                      <tr key={j.jobid} className="border-t border-line hover:bg-panel-2">
                        <td className="px-3 py-1"><button onClick={() => open("job", j.jobid)} className="text-accent hover:underline" title="Open job output">{j.jobid}</button></td>
                        <td>{j.jobname}</td><td className="text-faint">{j.owner}</td><td className="text-faint">{j.ended?.slice(11, 19)}</td>
                        <td className="px-3 text-right"><Retcode value={j.retcode} /></td>
                      </tr>))}</tbody>
                  </table>
                ) : <p className="p-3 font-sans text-muted">No jobs yet. Open a JCL member and press Submit job, or type SUBMIT INTCALC below.</p>)}
                {panel === "tests" && (
                  <div className="grid h-full grid-cols-[minmax(240px,0.8fr)_1.2fr] font-sans">
                    <div className="term overflow-y-auto p-3">
                      {pipe ? <RunPipeline state={pipe} platform={platform} compact /> : <p className="text-muted">Press <b>▶ Run tests</b> on a program. Each step lights up here with the component doing the work.</p>}
                    </div>
                    <div className="overflow-y-auto border-l border-line p-3 font-mono">
                      {run ? (
                        <div className="space-y-2">
                          <div className="flex flex-wrap items-center gap-3">
                            <span className={`rounded px-2 py-0.5 font-semibold ${run.status === "pass" ? "bg-pass-bg text-phosphor" : "bg-fail-bg text-fail"}`}>{run.status.toUpperCase()}</span>
                            <span>{run.counts.pass}/{run.cases.length} jobs match production</span>
                            <span className={run.prod.unchanged ? "text-phosphor" : "text-fail"}>PROD {run.prod.unchanged ? "untouched" : "changed"}</span>
                            <span className="ml-auto flex gap-2 font-sans">
                              {run.status !== "pass" && <button className={btn.ghost + " !px-2 !py-0.5 text-xs"} onClick={() => askAI(`The ${run.suiteName} suite failed for change set ${run.changeSetId ?? "production"} (run ${run.id}). Read the latest results and explain which statement causes the differences.`)}>✦ Ask AI why</button>}
                              <Link href={`/app/${project}/verify?suite=${run.suiteId}&run=${run.id}${run.changeSetId ? `&change=${run.changeSetId}` : ""}`} className="text-accent hover:underline">Full diff in Verify →</Link>
                            </span>
                          </div>
                          {run.compile.filter((c) => !c.ok).map((c) => <div key={c.program} className="text-fail">Compile failed: {c.program}</div>)}
                          {run.cases.map((c) => (
                            <div key={c.caseId} className="flex items-center gap-2 border-t border-line pt-1">
                              <span className={c.status === "pass" ? "text-phosphor" : "text-fail"}>{c.status.toUpperCase().padEnd(5)}</span>
                              <span>{c.job}</span>
                              <span className="truncate text-faint">{c.datasets.filter((d) => d.changed || d.added || d.removed).map((d) => `${d.dsn.replace(/^AWS\.M2\.CARDDEMO\./, "")}: ${d.changed} records differ`).join(" · ") || c.message || "identical to production"}</span>
                            </div>
                          ))}
                        </div>
                      ) : <p className="font-sans text-muted">Results appear here: pass/fail per job, which data sets differ, and proof production was not touched.</p>}
                    </div>
                  </div>
                )}
                {panel === "log" && <pre className="term whitespace-pre-wrap p-3 text-muted">{log.join("\n")}</pre>}
              </div>
              <form onSubmit={(e) => { e.preventDefault(); command(cmd); setCmd(""); setPanel((p) => (p === "jobs" || p === "tests" ? p : "log")); }} className="flex items-center gap-2 border-t border-line px-3 py-1 font-mono text-xs">
                <label htmlFor="wb-cmd" className="text-phosphor">COMMAND ===&gt;</label>
                <input id="wb-cmd" value={cmd} onChange={(e) => setCmd(e.target.value)} placeholder="SUBMIT INTCALC · BROWSE <dsn> · RUN SUITE NIGHTLY · OPEN CBACT04C" className="min-w-0 flex-1 bg-transparent uppercase outline-none placeholder:normal-case placeholder:text-faint" />
              </form>
            </div>
          </main>
        </div>

        {/* status bar: what is running where */}
        <div className="flex items-center gap-3 border-t border-line bg-panel px-3 py-1 font-mono text-[11px] text-faint">
          <span>{props.system}</span>
          <StackChip part="sandbox" platform={platform} />
          <StackChip part="blob" platform={platform} />
          <StackChip part="gateway" platform={platform} />
          {lastJob && <span>last job {lastJob.jobid} {lastJob.retcode}</span>}
          <span className="ml-auto">F3=Close  F5=Run tests / Submit  F9=AI</span>
        </div>
      </div>
      {aiOpen && <AgentDock project={project} onClose={() => setAiOpen(false)} ask={ask} />}
    </div>
  );
}

function Welcome({ online, project }: { online: boolean; project: string }) {
  const steps = [
    ["Open a program", "Pick one in the explorer on the left. Open tabs and unsaved edits are kept when you leave this page."],
    ["Edit, then ▶ Run tests", "Your edit is saved to a change set. Production and the change run side by side in isolated TEST regions."],
    ["Verify this change", "See every data set difference field by field, and let a Factory droid fix it until the suite passes."],
  ];
  return (
    <div className="grid h-full place-items-center overflow-y-auto p-8">
      <div className="max-w-lg space-y-5 text-sm">
        {!online && (
          <div className="rounded-lg border border-money/40 bg-money-bg p-4">
            <p className="text-fg">The PROD region is not started.</p>
            <p className="mt-1 text-muted">Starting it loads the seed data and runs the setup jobs that define the VSAM files and GDG bases.</p>
            <div className="mt-3"><BootButton project={project} booted={false} /></div>
          </div>
        )}
        <ol className="space-y-3">
          {steps.map(([t, d], i) => (
            <li key={t} className="flex gap-3">
              <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full border border-line-strong font-mono text-xs text-muted">{i + 1}</span>
              <div><div className="text-fg">{t}</div><div className="text-muted">{d}</div></div>
            </li>
          ))}
        </ol>
      </div>
    </div>
  );
}

function JobTab({ project, jobid }: { project: string; jobid: string }) {
  const [job, setJob] = useState<JobResult | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    fetch(`/api/projects/${project}/jobs/${jobid}`).then(async (r) => (r.ok ? setJob(await r.json()) : setErr((await r.json()).error)));
  }, [project, jobid]);
  if (err) return <p className="text-sm text-fail">{err}</p>;
  if (!job) return <p className="text-sm text-faint">Loading {jobid}…</p>;
  return <JobOutput job={job} project={project} />;
}

type DS = { dsn: string; target: string; dsorg: string; lrecl: number; total: number; layout: string | null; columns: { name: string; numeric: boolean }[]; rows: string[][]; usedBy: string[] };
function DatasetTab({ project, dsn }: { project: string; dsn: string }) {
  const [d, setD] = useState<DS | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    fetch(`/api/projects/${project}/datasets?dsn=${encodeURIComponent(dsn)}`).then(async (r) => (r.ok ? setD(await r.json()) : setErr((await r.json()).error)));
  }, [project, dsn]);
  if (err) return <p className="p-4 text-sm text-fail">{err}</p>;
  if (!d) return <p className="p-4 text-sm text-faint">Reading {dsn}…</p>;
  return (
    <div className="flex h-full flex-col">
      <div className="flex flex-wrap items-center gap-3 border-b border-line px-4 py-2 font-mono text-[11px] text-muted">
        <span className="text-fg">{d.dsn}</span><span>{d.dsorg}</span><span>{d.total} records · LRECL {d.lrecl}</span>
        {d.target !== d.dsn && <span>latest generation {d.target}</span>}
        {d.layout && <span>layout {d.layout}</span>}
        {d.usedBy.length > 0 && <span className="truncate text-faint" title={d.usedBy.join("\n")}>used by {[...new Set(d.usedBy.map((u) => u.split(" · ")[0]))].join(", ")}</span>}
      </div>
      <div className="min-h-0 flex-1 overflow-auto">
        <table className="w-full font-mono text-[11px]">
          <thead className="sticky top-0 bg-panel-2 text-left text-faint"><tr><th className="px-3 py-1.5 font-normal">#</th>{d.columns.map((c, i) => <th key={i} className={`whitespace-nowrap px-3 py-1.5 font-normal ${c.numeric ? "text-right" : ""}`}>{c.name}</th>)}</tr></thead>
          <tbody>{d.rows.map((r, i) => (
            <tr key={i} className="border-t border-line hover:bg-panel-2/50">
              <td className="px-3 py-0.5 text-faint">{i + 1}</td>
              {r.map((v, j) => <td key={j} className={`whitespace-pre px-3 py-0.5 ${d.columns[j]?.numeric ? "text-right" : ""}`}>{v}</td>)}
            </tr>))}</tbody>
        </table>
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
