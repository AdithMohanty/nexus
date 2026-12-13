import { ToolLoopAgent, isStepCount, tool } from "ai";
import { z } from "zod";
import { getProject, layoutForDsn, programDetail } from "../app/projects";
import { changeSets, ensureDefaultSuites, runs, runSuite, suites, type SuiteRun } from "../app/regress";
import { getShell, loadLibrary, region } from "../app/runtime";
import { buildLoadLibrary } from "../zsim/system";
import { numericValue, sliceField } from "../layout/record";
import { newId } from "../app/docs";

/**
 * The workbench agent. It works through the same services a developer uses in the UI:
 * analysis (programs, rules, lineage, jobs, data sets), regression suites and change sets.
 * It never runs jobs against PROD and never decides a verdict: verdicts come from
 * executing jobs in isolated TEST regions and diffing their data.
 */

export const AGENT_MODEL = process.env.AGENT_MODEL ?? "anthropic/claude-sonnet-5.5";

export type AgentContext = { path?: string; changeSetId?: string; program?: string; suiteId?: string };

const compactRun = (r: SuiteRun) => ({
  runId: r.id, suiteId: r.suiteId, suite: r.suiteName, status: r.status, counts: r.counts,
  change: r.changeSetName ?? "production (no change)", changedPrograms: r.changedPrograms,
  prodUntouched: r.prod.unchanged,
  compileErrors: r.compile.filter((c) => !c.ok).map((c) => ({ program: c.program, listing: c.listing.slice(0, 1500) })),
  cases: r.cases.map((c) => ({
    job: c.job, status: c.status, retcode: `${c.baseline.retcode} → ${c.change.retcode}`, message: c.message,
    datasets: c.datasets.map((d) => ({
      dsn: d.dsn, layout: d.layout, changed: d.changed, added: d.added, removed: d.removed, of: d.baseline, classes: d.classes,
      examples: d.samples.slice(0, 4).map((s) => ({ key: s.key, fields: s.fields.slice(0, 4).map((f) => `${f.field}: ${f.expected} → ${f.actual} (${f.diffClass}${f.detail ? `: ${f.detail}` : ""})`) })),
    })),
    sysoutDiffers: !c.sysout.same,
  })),
});

export function createWorkbenchAgent(projectId: string, ctx: AgentContext) {
  const tools = {
    project_overview: tool({
      description: "Summary of the COBOL system: program counts, batch jobs in production order, setup jobs, test suites and their last results.",
      inputSchema: z.object({}),
      execute: async () => {
        const { analysis: a } = await getProject(projectId);
        const list = await ensureDefaultSuites(projectId);
        return {
          name: a.manifest.name, system: a.manifest.system, description: a.manifest.description, totals: a.totals,
          batchCycle: a.manifest.batchJobs, setupJobs: a.manifest.setupJobs,
          batchPrograms: a.programs.filter((p) => p.kind === "batch").map((p) => ({ name: p.name, description: p.description, jobs: p.jobs, files: p.files.map((f) => f.ddname) })),
          suites: await Promise.all(list.map(async (s) => { const last = (await runs.list(projectId, s.id)).at(-1); return { id: s.id, name: s.name, jobs: s.cases.map((c) => c.job), lastRun: last ? { status: last.status, counts: last.counts, change: last.changeSetName } : null }; })),
        };
      },
    }),

    search_code: tool({
      description: "Search all programs for a data item, paragraph, literal or business term. Returns matching rules with program, paragraph and line.",
      inputSchema: z.object({ query: z.string().describe("e.g. ACCT-CURR-BAL, INTEREST, OVERLIMIT, 1300-COMPUTE-INTEREST") }),
      execute: async ({ query }) => {
        const { files, analysis } = await getProject(projectId);
        const q = query.toUpperCase();
        const hits: { program: string; kind: string; line: number; paragraph: string; rule: string }[] = [];
        for (const p of analysis.programs) {
          const d = programDetail(files, p.name);
          for (const r of d?.rules?.rules ?? []) if (`${r.text} ${r.paragraph}`.toUpperCase().includes(q)) hits.push({ program: p.name, kind: r.kind, line: r.line, paragraph: r.paragraph, rule: r.summary });
          if (hits.length > 80) break;
        }
        return { query, matches: hits.length, hits: hits.slice(0, 60) };
      },
    }),

    read_program: tool({
      description: "Read a program: kind, files with record layouts, jobs that run it, paragraphs, and either the rules of one paragraph or a source excerpt. Use before explaining or changing a program.",
      inputSchema: z.object({
        name: z.string(),
        paragraph: z.string().optional().describe("limit rules and source to this paragraph"),
        startLine: z.number().int().optional(), endLine: z.number().int().optional(),
      }),
      execute: async ({ name, paragraph, startLine, endLine }) => {
        const { files, analysis } = await getProject(projectId);
        const cs = ctx.changeSetId ? await changeSets.get(projectId, ctx.changeSetId) : null;
        const src = cs?.files[name.toUpperCase()];
        const d = programDetail(files, name.toUpperCase(), src);
        const s = analysis.programs.find((p) => p.name === name.toUpperCase());
        if (!d || !s) return { error: `program ${name} not found` };
        const lines = d.source.split("\n");
        const paras = d.rules?.paragraphs ?? [];
        let from = startLine ?? 1, to = endLine ?? Math.min(lines.length, from + 120);
        if (paragraph) {
          const i = paras.findIndex((p) => p.name === paragraph.toUpperCase());
          if (i >= 0) { from = paras[i].line; to = (paras[i + 1]?.line ?? lines.length + 1) - 1; }
        }
        to = Math.min(to, from + 200);
        return {
          name: d.name, kind: s.kind, lines: s.lines, inChangeSet: Boolean(src), copybooks: d.copybooks, jobs: s.jobs, calls: s.calls,
          files: s.files.map((f) => ({ dd: f.ddname, org: f.organization, access: f.access, record: f.record, fields: f.layout?.fields.map((x) => `${x.name} ${x.pic} @${x.start}`) })),
          paragraphs: paras.map((p) => `${p.name}@${p.line}`),
          rules: (d.rules?.rules ?? []).filter((r) => (!paragraph || r.paragraph === paragraph.toUpperCase()) && r.line >= from && r.line <= to && r.kind !== "io").slice(0, 80).map((r) => `L${r.line} [${r.kind}] ${r.summary}`),
          source: lines.slice(from - 1, to).map((l, i) => `${String(from + i).padStart(5)} ${l.slice(0, 72).trimEnd()}`).join("\n"),
        };
      },
    }),

    field_lineage: tool({
      description: "Impact analysis for a data item inside a program: rules that set it, what it's computed from, and what reads it.",
      inputSchema: z.object({ program: z.string(), field: z.string() }),
      execute: async ({ program, field }) => {
        const { files } = await getProject(projectId);
        const d = programDetail(files, program.toUpperCase());
        if (!d?.rules) return { error: "program not found" };
        const f = field.toUpperCase();
        const fmt = (r: (typeof d.rules.rules)[number]) => `L${r.line} ${r.paragraph}: ${r.summary}`;
        return {
          setBy: d.rules.rules.filter((r) => r.outputs.includes(f)).map(fmt),
          readBy: d.rules.rules.filter((r) => r.inputs.includes(f)).map(fmt).slice(0, 40),
          conditionsOn: d.rules.rules.filter((r) => r.kind === "condition" && r.inputs.includes(f)).map(fmt),
        };
      },
    }),

    read_job: tool({
      description: "Read a JCL job: steps, programs and DD statements (data sets and dispositions).",
      inputSchema: z.object({ name: z.string() }),
      execute: async ({ name }) => {
        const { analysis, files } = await getProject(projectId);
        const j = analysis.jobs.find((x) => x.name === name.toUpperCase());
        return j ? { ...j, jcl: files.jcl[j.name].split("\n").filter((l) => !l.startsWith("//*")).slice(0, 80).join("\n") } : { error: "job not found" };
      },
    }),

    sample_dataset: tool({
      description: "Read up to 15 records of a PROD data set, decoded with its copybook layout.",
      inputSchema: z.object({ dsn: z.string(), limit: z.number().int().min(1).max(15).default(8) }),
      execute: async ({ dsn, limit }) => {
        const { analysis } = await getProject(projectId);
        const r = await region(projectId);
        const cat = await r.catalog();
        const e = cat.datasets[dsn];
        const target = e?.dsorg === "GDG" ? e.gdg?.generations.at(-1) : dsn;
        if (!target) return { error: "not cataloged" };
        const data = await r.readDataset(target, await loadLibrary(projectId));
        if (!data) return { error: "not cataloged" };
        const lay = layoutForDsn(analysis, target, data.ds.lrecl);
        return {
          dsn: target, dsorg: data.ds.dsorg, records: data.records.length, layout: lay?.recordName,
          sample: data.records.slice(0, limit).map((rec) => lay ? Object.fromEntries(lay.fields.filter((f) => !f.name.startsWith("FILLER")).map((f) => { const v = sliceField(rec, f); const n = f.kind === "alnum" ? null : numericValue(v, f); return [f.name, n === null ? v.trim() : n]; })) : rec),
        };
      },
    }),

    create_suite: tool({
      description: "Create a regression suite: an ordered list of JCL jobs (a batch cycle) that exercises a feature. Include upstream jobs that produce the data the feature needs, in production order. Describe each case in plain English.",
      inputSchema: z.object({
        name: z.string(), description: z.string(),
        cases: z.array(z.object({ job: z.string(), description: z.string() })).min(1).max(20),
      }),
      execute: async ({ name, description, cases }) => {
        const { files } = await getProject(projectId);
        const missing = cases.filter((c) => !files.jcl[c.job.toUpperCase()]).map((c) => c.job);
        if (missing.length) return { error: `no JCL member: ${missing.join(", ")}` };
        const s = await suites.create(projectId, { name, description, cases: cases.map((c) => ({ name: c.job.toUpperCase(), job: c.job.toUpperCase(), description: c.description })) });
        return { suiteId: s.id, name: s.name, cases: s.cases.map((c) => c.job), url: `/app/${projectId}/suites/${s.id}` };
      },
    }),

    run_suite: tool({
      description: "Run a suite in isolated TEST regions: production sources vs a change set (or production vs production to establish a baseline). Returns per-job results and field-level data differences. PROD is never modified.",
      inputSchema: z.object({ suiteId: z.string(), changeSetId: z.string().optional().describe("omit to run production as-is"), onlyFailedFromRunId: z.string().optional() }),
      execute: async ({ suiteId, changeSetId, onlyFailedFromRunId }) => {
        let caseIds: string[] | undefined;
        if (onlyFailedFromRunId) caseIds = (await runs.get(projectId, suiteId, onlyFailedFromRunId))?.cases.filter((c) => c.status !== "pass").map((c) => c.caseId);
        const r = await runSuite(projectId, suiteId, { changeSetId, caseIds });
        return { ...compactRun(r), url: `/app/${projectId}/suites/${suiteId}?run=${r.id}${changeSetId ? `&change=${changeSetId}` : ""}` };
      },
    }),

    latest_results: tool({
      description: "Get the most recent run of a suite (or a specific run) with field-level differences, to explain failures.",
      inputSchema: z.object({ suiteId: z.string(), runId: z.string().optional() }),
      execute: async ({ suiteId, runId }) => {
        const list = await runs.list(projectId, suiteId);
        const r = runId ? list.find((x) => x.id === runId) : list.at(-1);
        return r ? { ...compactRun(r), history: list.slice(-8).map((x) => ({ runId: x.id, status: x.status, counts: x.counts, change: x.changeSetName ?? "production" })) } : { error: "no runs yet" };
      },
    }),

    propose_edit: tool({
      description: "Change a program's COBOL in a change set (never in production) by replacing an exact snippet, then compile it. Keep fixed-format columns (code in 8-72). Returns the compile result and a link for the developer to review the diff.",
      inputSchema: z.object({
        program: z.string(),
        find: z.string().describe("exact text currently in the program (must appear exactly once)"),
        replace: z.string(),
        rationale: z.string(),
        changeSetId: z.string().optional().describe("existing change set; omit to create one"),
        changeSetName: z.string().optional(),
      }),
      execute: async ({ program, find, replace, rationale, changeSetId, changeSetName }) => {
        const name = program.toUpperCase();
        const { files } = await getProject(projectId);
        const csId = changeSetId ?? ctx.changeSetId;
        let cs = csId ? await changeSets.get(projectId, csId) : null;
        if (!cs) {
          const now = new Date().toISOString();
          cs = { id: newId("cs"), projectId, name: changeSetName ?? `Agent: ${name}`, description: rationale, files: {}, createdAt: now, updatedAt: now };
        }
        const current = cs.files[name] ?? files.programs[name];
        if (current === undefined) return { error: `program ${name} not found` };
        const count = current.split(find).length - 1;
        if (count !== 1) return { error: `the snippet appears ${count} times; give a longer, unique snippet copied exactly from read_program` };
        const next = current.replace(find, replace);
        cs.files = { ...cs.files, [name]: next };
        await changeSets.save(cs);
        const lib = await buildLoadLibrary(await getShell(), { sources: { [name]: next }, copybooks: files.copybooks });
        const c = lib.programs[name];
        return { changeSetId: cs.id, changeSet: cs.name, program: name, compiles: c?.ok ?? false, listing: (c?.listing ?? "").slice(0, 1200), url: `/app/${projectId}/changes/${cs.id}?program=${name}` };
      },
    }),
  };

  const instructions = `You are the agent inside a COBOL modernization workbench for the "${projectId}" mainframe system.
The system runs in a simulated z/OS batch environment (GnuCOBOL, JCL, VSAM KSDS, GDGs) with a PROD region and isolated TEST regions.

How you work:
- Ground every answer in tool results. Read programs and jobs before explaining or changing them; cite program names, paragraphs and line numbers.
- "Test this feature" means: find the programs and jobs that implement it (search_code, read_program, project_overview), create a suite with the jobs in production order including upstream jobs that create its input data, run it against production to establish a baseline, then against the change set if there is one, and report results.
- Verdicts come only from run_suite results (executed jobs + data comparison). Never claim a change is safe without a run. Report data differences with field names, example values and the difference class (rounding, truncation, sign_lost, overflow…).
- Changes go into change sets via propose_edit, never into production. After an edit, offer to run the relevant suite.
- Online CICS programs (CO*) can be analyzed but not executed here.
- Be concise. Use short paragraphs and bullet lists. Include the links returned by tools as markdown links.

Current screen: ${ctx.path ?? "unknown"}${ctx.program ? `; program open: ${ctx.program}` : ""}${ctx.changeSetId ? `; change set open: ${ctx.changeSetId}` : ""}${ctx.suiteId ? `; suite open: ${ctx.suiteId}` : ""}.`;

  return new ToolLoopAgent({ model: AGENT_MODEL, instructions, tools, stopWhen: isStepCount(16) });
}
