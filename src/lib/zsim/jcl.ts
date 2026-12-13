/**
 * JCL parser (subset of z/OS MVS JCL used by batch COBOL applications).
 * Handles: JOB, EXEC PGM=/PARM=/COND=, DD with DSN/DISP/SYSOUT/DUMMY/DCB/SPACE/UNIT,
 * in-stream data (DD * / DD DATA ... /*), continuation lines, comments (//*),
 * unnamed concatenated DDs, and the null statement (//).
 */

export type Disp = { status: "NEW" | "OLD" | "SHR" | "MOD"; normal: "CATLG" | "KEEP" | "DELETE" | "PASS" | "UNCATLG"; abnormal: "CATLG" | "KEEP" | "DELETE" | "UNCATLG" };

export type DDStatement = {
  ddname: string;
  dsn?: string;
  /** GDG relative generation, e.g. +1, 0, -1 */
  gdg?: number;
  /** temporary dataset (&&NAME) */
  temp?: boolean;
  disp: Disp;
  sysout?: string;
  dummy?: boolean;
  instream?: string;
  recfm?: string;
  lrecl?: number;
  /** concatenated datasets following this DD */
  concat: DDStatement[];
  raw: string;
};

export type Step = {
  name: string;
  pgm?: string;
  proc?: string;
  parm?: string;
  cond?: { code: number; op: string; step?: string }[] | "EVEN" | "ONLY";
  /** symbolic parameters passed on EXEC PROC= */
  symbols?: Record<string, string>;
  dds: DDStatement[];
  line: number;
};

export type Job = { name: string; accounting?: string; params: Record<string, string>; steps: Step[]; errors: string[] };

/**
 * Expand cataloged / in-stream procedures: EXEC PROC=NAME (or EXEC NAME) with symbolic
 * parameters (&SYM, &SYM.), PROC statement defaults, and step overrides (//PROCSTEP.DD DD ...).
 * Expanded steps are named JOBSTEP.PROCSTEP, as JES shows them.
 */
export function expandProcs(job: Job, lookup: (name: string) => string | undefined, system: Record<string, string> = {}): Job {
  const steps: Step[] = [];
  for (const step of job.steps) {
    if (!step.proc) { steps.push(step); continue; }
    const text = lookup(step.proc);
    if (!text) { steps.push(step); continue; }
    const procLine = text.split("\n").find((l) => /^\/\/\S+\s+PROC\b/.test(l)) ?? "";
    const defaults = Object.fromEntries(
      splitOperands(firstField(procLine.replace(/^\/\/\S+\s+PROC\s*/, ""))).map((o) => o.split("=") as [string, string]).filter((x) => x[1] !== undefined),
    );
    const symbols: Record<string, string> = { ...system, ...defaults, ...(step.symbols ?? {}) };
    const body = text
      .split("\n")
      .filter((l) => !/^\/\/\S*\s+(PROC|PEND)\b/.test(l))
      .map((l) => l.replace(/(?<!&)&([A-Z#@$][A-Z0-9#@$]{0,7})\.?/g, (m, n: string) => (n in symbols ? unquote(symbols[n]) : m)))
      .join("\n");
    const inner = parseJcl(`//ZSIMPROC JOB\n${body}`);
    for (const ps of inner.steps) {
      const overrides = step.dds.filter((d) => d.ddname.startsWith(`${ps.name}.`)).map((d) => ({ ...d, ddname: d.ddname.slice(ps.name.length + 1) }));
      for (const o of overrides) {
        const i = ps.dds.findIndex((d) => d.ddname === o.ddname);
        if (i >= 0) ps.dds[i] = o; else ps.dds.push(o);
      }
      steps.push({ ...ps, name: `${step.name}.${ps.name}`, cond: ps.cond ?? step.cond });
    }
  }
  return { ...job, steps };
}

/** Split operands on top-level commas (respecting parentheses and quotes). */
export function splitOperands(s: string): string[] {
  const out: string[] = [];
  let depth = 0, quote = false, cur = "";
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === "'") { quote = !quote; cur += c; continue; }
    if (!quote && c === "(") depth++;
    if (!quote && c === ")") depth--;
    if (!quote && depth === 0 && c === ",") { out.push(cur); cur = ""; continue; }
    cur += c;
  }
  if (cur) out.push(cur);
  return out.map((x) => x.trim()).filter(Boolean);
}

function keyValues(ops: string[]): { positional: string[]; kv: Record<string, string> } {
  const positional: string[] = [];
  const kv: Record<string, string> = {};
  for (const o of ops) {
    const m = o.match(/^([A-Z][A-Z0-9.]*)=(.*)$/s);
    if (m) kv[m[1]] = m[2]; else positional.push(o);
  }
  return { positional, kv };
}

const unparen = (s: string) => s.replace(/^\((.*)\)$/s, "$1");
const unquote = (s: string) => s.replace(/^'(.*)'$/s, "$1").replace(/''/g, "'");

function parseDisp(v: string | undefined): Disp {
  const parts = v ? unparen(v).split(",").map((x) => x.trim()) : [];
  const status = (parts[0] || "NEW") as Disp["status"];
  const normal = (parts[1] || (status === "NEW" ? "DELETE" : "KEEP")) as Disp["normal"];
  const abnormal = (parts[2] || normal) as string;
  return { status, normal, abnormal: abnormal === "PASS" ? "DELETE" : abnormal } as Disp;
}

/** Join statements: strip //, handle continuation (operand ends with comma, next line starts with // + spaces). */
export function parseJcl(text: string): Job {
  const lines = text.replace(/\r/g, "").split("\n").map((l) => l.slice(0, 72).replace(/\s+$/, ""));
  const job: Job = { name: "", params: {}, steps: [], errors: [] };
  type Stmt = { name: string; op: string; operands: string; line: number };
  const stmts: { stmt?: Stmt; instreamFor?: number; data?: string[] }[] = [];

  let i = 0;
  let pendingInstream: Stmt | null = null;
  while (i < lines.length) {
    const l = lines[i];
    if (pendingInstream) {
      // in-stream data until /* or next // statement
      const data: string[] = [];
      while (i < lines.length && !lines[i].startsWith("/*") && !(lines[i].startsWith("//") && !/DLM=/.test(pendingInstream.operands))) {
        data.push(lines[i]); i++;
      }
      if (i < lines.length && lines[i].startsWith("/*")) i++;
      stmts.push({ data, instreamFor: stmts.length - 1 });
      pendingInstream = null;
      continue;
    }
    if (l.startsWith("//*") || !l.startsWith("//")) { i++; continue; }
    if (l.trim() === "//") break; // null statement ends the job
    const m = l.match(/^\/\/(\S*)\s+(\S+)\s*(.*)$/);
    if (!m) { i++; continue; }
    // operands end at the first unquoted blank; continuation when they end with a comma
    const st: Stmt = { name: m[1], op: m[2], operands: firstField(m[3]), line: i + 1 };
    i++;
    while (st.operands.endsWith(",") && i < lines.length && /^\/\/\s+/.test(lines[i]) && !lines[i].startsWith("//*")) {
      st.operands += firstField(lines[i].replace(/^\/\/\s+/, ""));
      i++;
    }
    stmts.push({ stmt: st });
    if (st.op === "DD" && /^(\*|DATA)(,|$)/.test(st.operands)) pendingInstream = st;
  }

  let step: Step | null = null;
  let lastDD: DDStatement | null = null;
  for (let k = 0; k < stmts.length; k++) {
    const s = stmts[k];
    if (s.data && lastDD) { lastDD.instream = s.data.join("\n") + (s.data.length ? "\n" : ""); continue; }
    const st = s.stmt!;
    const ops = splitOperands(st.operands);
    const { positional, kv } = keyValues(ops);
    if (st.op === "JOB") {
      job.name = st.name; job.accounting = positional[0]; job.params = kv;
    } else if (st.op === "EXEC") {
      step = { name: st.name || `STEP${job.steps.length + 1}`, dds: [], line: st.line };
      if (kv.PGM) step.pgm = kv.PGM;
      else {
        step.proc = kv.PROC ?? positional[0];
        step.symbols = Object.fromEntries(Object.entries(kv).filter(([k]) => !["PROC", "PARM", "COND", "REGION", "TIME"].includes(k)));
      }
      if (kv.PARM) step.parm = unquote(unparen(kv.PARM));
      if (kv.COND) step.cond = parseCond(kv.COND);
      job.steps.push(step);
    } else if (st.op === "DD") {
      if (!step) { job.errors.push(`line ${st.line}: DD outside a step`); continue; }
      const dd: DDStatement = { ddname: st.name, disp: parseDisp(kv.DISP), concat: [], raw: `//${st.name} DD ${st.operands}` };
      const dsn = kv.DSN ?? kv.DSNAME;
      if (dsn) {
        const g = dsn.match(/^(.*)\(([+-]?\d+)\)$/);
        if (g) { dd.dsn = g[1]; dd.gdg = Number(g[2]); } else dd.dsn = dsn;
        if (dd.dsn.startsWith("&&")) dd.temp = true;
        if (dd.dsn.includes("(") && !g) dd.dsn = dsn; // PDS member, keep as is
      }
      if (kv.SYSOUT !== undefined) dd.sysout = kv.SYSOUT || "*";
      if (positional.includes("DUMMY")) dd.dummy = true;
      const dcb = kv.DCB ? Object.fromEntries(splitOperands(unparen(kv.DCB)).map((x) => x.split("=") as [string, string])) : {};
      const recfm = kv.RECFM ?? dcb.RECFM, lrecl = kv.LRECL ?? dcb.LRECL;
      if (recfm) dd.recfm = recfm;
      if (lrecl) dd.lrecl = Number(lrecl);
      if (!st.name && lastDD) { lastDD.concat.push(dd); continue; } // concatenation
      step.dds.push(dd);
      lastDD = dd;
    }
  }
  if (!job.name) job.errors.push("no JOB statement");
  return job;
}

function firstField(s: string): string {
  // operands run to the first blank not inside quotes
  let quote = false;
  for (let i = 0; i < s.length; i++) {
    if (s[i] === "'") quote = !quote;
    if (!quote && s[i] === " ") return s.slice(0, i);
  }
  return s;
}

function parseCond(v: string): Step["cond"] {
  const u = unparen(v);
  if (u === "EVEN" || u === "ONLY") return u;
  const tests = u.startsWith("(") ? splitOperands(u).map(unparen) : [u];
  return tests
    .map((t) => t.split(",").map((x) => x.trim()))
    .filter((p) => /^\d+$/.test(p[0]))
    .map((p) => ({ code: Number(p[0]), op: p[1], step: p[2] }));
}
