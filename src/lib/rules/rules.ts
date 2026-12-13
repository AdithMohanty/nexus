import { analyzeProgram, inputLayout, outputLayout } from "../layout/parse";

/**
 * Deterministic business-rule extraction from the PROCEDURE DIVISION.
 * Every COMPUTE / MOVE / IF / arithmetic / PERFORM / WRITE becomes a Rule with
 * its source line, paragraph, the data it reads and the data it writes.
 * From those we build a data-flow graph and rule-derived test boundaries.
 */

export type RuleKind = "compute" | "move" | "condition" | "arith" | "perform" | "write" | "read" | "io";

export type Rule = {
  id: string;
  kind: RuleKind;
  paragraph: string;
  /** 1-based line numbers in the original source */
  line: number;
  endLine: number;
  text: string;
  summary: string;
  inputs: string[];
  outputs: string[];
  flags: string[];
  /** IF nesting: ids of enclosing condition rules */
  guards: string[];
};

export type Comparison = { field: string; op: string; value: number; ruleId: string };

export type RuleModel = {
  rules: Rule[];
  paragraphs: { name: string; line: number }[];
  dataNames: string[];
  inputFields: string[];
  outputFields: string[];
  comparisons: Comparison[];
};

const VERBS = new Set([
  "COMPUTE", "MOVE", "IF", "ELSE", "END-IF", "PERFORM", "END-PERFORM", "ADD", "SUBTRACT", "MULTIPLY", "DIVIDE",
  "WRITE", "READ", "END-READ", "OPEN", "CLOSE", "STOP", "EVALUATE", "WHEN", "END-EVALUATE", "DISPLAY", "INITIALIZE",
  "SET", "GO", "CONTINUE", "EXIT", "GOBACK", "CALL", "STRING", "UNSTRING", "INSPECT",
]);

type SrcLine = { no: number; text: string; areaA: boolean };

function procedureLines(src: string, format: "fixed" | "free"): SrcLine[] {
  const out: SrcLine[] = [];
  let inProc = false;
  src.replace(/\r/g, "").split("\n").forEach((raw, i) => {
    let line = raw;
    let areaA = false;
    if (format === "fixed") {
      if (line.length >= 7 && (line[6] === "*" || line[6] === "/")) return;
      areaA = line.length > 7 && line[7] !== " ";
      line = line.slice(7, 72);
    } else {
      areaA = !/^\s/.test(line);
    }
    const c = line.indexOf("*>");
    if (c >= 0) line = line.slice(0, c);
    if (/PROCEDURE\s+DIVISION/i.test(line)) { inProc = true; return; }
    if (inProc && line.trim()) out.push({ no: i + 1, text: line.trim(), areaA });
  });
  return out;
}

const pretty = (expr: string) =>
  expr.replace(/\s*\*\s*/g, " × ").replace(/\s*\/\s*/g, " ÷ ").replace(/\s+/g, " ").trim();

export function extractRules(src: string, format: "fixed" | "free" = "fixed"): RuleModel {
  const info = analyzeProgram(src, format);
  const declared = new Set(info.entries.map((e) => e.name));
  const fileNames = new Set(info.files.map((f) => f.name));
  let inputFields: string[] = [];
  let outputFields: string[] = [];
  try { inputFields = inputLayout(info).layout.fields.map((f) => f.name).filter((n) => n !== "FILLER"); } catch {}
  try { outputFields = outputLayout(info).layout.fields.map((f) => f.name).filter((n) => n !== "FILLER"); } catch {}
  const names = (s: string) => [...new Set((s.toUpperCase().match(/[A-Z][A-Z0-9-]*/g) ?? []).filter((w) => declared.has(w)))];

  // Split into statements, tracking paragraphs and line ranges.
  type Stmt = { text: string; line: number; endLine: number; paragraph: string };
  const stmts: Stmt[] = [];
  const paragraphs: { name: string; line: number }[] = [];
  let paragraph = "(main)";
  let cur: Stmt | null = null;
  const flush = () => { if (cur) stmts.push(cur); cur = null; };
  for (const l of procedureLines(src, format)) {
    const para = l.text.match(/^([A-Z0-9][A-Z0-9-]*)\.\s*$/i);
    if (para && l.areaA && !VERBS.has(para[1].toUpperCase())) {
      flush(); paragraph = para[1].toUpperCase(); paragraphs.push({ name: paragraph, line: l.no }); continue;
    }
    // A line can hold "NOT AT END PERFORM X" or "AT END MOVE ..." : strip the phrase.
    const text = l.text.replace(/^(NOT\s+)?(AT\s+END|INVALID\s+KEY|ON\s+SIZE\s+ERROR)\s*/i, "");
    if (!text) continue;
    const first = text.split(/\s+/)[0].toUpperCase().replace(/\.$/, "");
    if (VERBS.has(first) || !cur) { flush(); cur = { text, line: l.no, endLine: l.no, paragraph }; }
    else { cur.text += " " + text; cur.endLine = l.no; }
    // ELSE / END-IF on their own line are separate statements; a trailing period ends the sentence.
    if (/\.\s*$/.test(text)) flush();
  }
  flush();

  const rules: Rule[] = [];
  const comparisons: Comparison[] = [];
  const guardStack: string[] = [];
  let n = 0;
  const add = (s: Stmt, r: Omit<Rule, "id" | "paragraph" | "line" | "endLine" | "text" | "guards">) => {
    const rule: Rule = { id: `R${++n}`, paragraph: s.paragraph, line: s.line, endLine: s.endLine, text: s.text.replace(/\.$/, ""), guards: [...guardStack], ...r };
    rules.push(rule);
    return rule;
  };

  for (const s of stmts) {
    const t = s.text.replace(/\.$/, "").trim();
    const u = t.toUpperCase();
    let m: RegExpMatchArray | null;
    if (/^END-IF\b/.test(u)) { guardStack.pop(); continue; }
    if (/^ELSE\b/.test(u)) { continue; }
    if ((m = u.match(/^COMPUTE\s+([A-Z0-9-]+)(\s+ROUNDED)?\s*=\s*(.+)$/))) {
      add(s, { kind: "compute", summary: `${m[1]} = ${pretty(m[3])}${m[2] ? " (rounded)" : ""}`, inputs: names(m[3]), outputs: [m[1]], flags: m[2] ? ["ROUNDED"] : [] });
    } else if ((m = u.match(/^MOVE\s+(.+?)\s+TO\s+(.+)$/))) {
      const src0 = m[1].trim();
      const targets = names(m[2]);
      const from = declared.has(src0) ? src0 : src0.replace(/^["']|["']$/g, "");
      add(s, { kind: "move", summary: `${targets.join(", ")} ← ${from}`, inputs: declared.has(src0) ? [src0] : [], outputs: targets, flags: [] });
    } else if ((m = u.match(/^IF\s+(.+?)(?:\s+THEN)?$/))) {
      const cond = m[1];
      const r = add(s, { kind: "condition", summary: `If ${pretty(cond)}`, inputs: names(cond), outputs: [], flags: [] });
      for (const c of cond.matchAll(/([A-Z][A-Z0-9-]*)\s*(>=|<=|>|<|=|NOT\s*=|GREATER\s+THAN(?:\s+OR\s+EQUAL(?:\s+TO)?)?|LESS\s+THAN(?:\s+OR\s+EQUAL(?:\s+TO)?)?|EQUAL(?:\s+TO)?)\s*(-?\d+(?:\.\d+)?)/g))
        if (declared.has(c[1])) comparisons.push({ field: c[1], op: c[2].replace(/\s+/g, " "), value: Number(c[3]), ruleId: r.id });
      guardStack.push(r.id);
    } else if ((m = u.match(/^(ADD|SUBTRACT)\s+(.+?)\s+(TO|FROM)\s+([A-Z0-9-]+)(?:\s+GIVING\s+([A-Z0-9-]+))?(\s+ROUNDED)?/))) {
      const target = m[5] ?? m[4];
      add(s, { kind: "arith", summary: `${target} = ${m[4]} ${m[1] === "ADD" ? "+" : "−"} ${m[2]}`, inputs: names(`${m[2]} ${m[4]}`), outputs: [target], flags: m[6] ? ["ROUNDED"] : [] });
    } else if ((m = u.match(/^(MULTIPLY|DIVIDE)\s+(.+?)\s+(BY|INTO)\s+([A-Z0-9-]+)(?:\s+GIVING\s+([A-Z0-9-]+))?(\s+ROUNDED)?/))) {
      const target = m[5] ?? m[4];
      add(s, { kind: "arith", summary: `${target} = ${m[4]} ${m[1] === "MULTIPLY" ? "×" : "÷"} ${m[2]}`, inputs: names(`${m[2]} ${m[4]}`), outputs: [target], flags: m[6] ? ["ROUNDED"] : [] });
    } else if ((m = u.match(/^PERFORM\s+([A-Z0-9-]+)/)) && !/^PERFORM\s+(UNTIL|VARYING|WITH)\b/.test(u)) {
      add(s, { kind: "perform", summary: `Run ${m[1]}`, inputs: [], outputs: [], flags: [m[1]] });
    } else if ((m = u.match(/^WRITE\s+([A-Z0-9-]+)(?:\s+FROM\s+([A-Z0-9-]+))?/))) {
      add(s, { kind: "write", summary: `Write ${m[1]}${m[2] ? ` from ${m[2]}` : ""}`, inputs: m[2] ? [m[2]] : [], outputs: [m[1]], flags: [] });
    } else if ((m = u.match(/^READ\s+([A-Z0-9-]+)/)) && fileNames.has(m[1])) {
      add(s, { kind: "read", summary: `Read next record from ${m[1]}`, inputs: [], outputs: [], flags: [] });
    } else if (/^(OPEN|CLOSE)\b/.test(u)) {
      add(s, { kind: "io", summary: pretty(t), inputs: [], outputs: [], flags: [] });
    }
  }

  return { rules, paragraphs, dataNames: [...declared], inputFields, outputFields, comparisons };
}

/** Group items: data names that are fields of a group (e.g. WS-OUT-INT under WS-OUT). */
function groupChildren(src: string): Map<string, string[]> {
  const info = analyzeProgram(src);
  const map = new Map<string, string[]>();
  const stack: { level: number; name: string }[] = [];
  for (const e of info.entries) {
    while (stack.length && stack[stack.length - 1].level >= e.level) stack.pop();
    for (const g of stack) map.set(g.name, [...(map.get(g.name) ?? []), e.name]);
    if (!e.pic) stack.push({ level: e.level, name: e.name });
  }
  return map;
}

export type FlowNode = { id: string; label: string; type: "input" | "work" | "output" | "rule"; column: number; ruleKind?: RuleKind };
export type FlowEdge = { from: string; to: string };

/**
 * Data-flow graph: input fields → rules → working storage → … → output fields.
 * Only data-moving rules (compute/move/arith) are drawn; conditions attach to what they guard.
 */
export function dataFlow(src: string, model = extractRules(src)): { nodes: FlowNode[]; edges: FlowEdge[] } {
  const children = groupChildren(src);
  const expand = (n: string) => children.get(n)?.filter((c) => c !== "FILLER") ?? [n];
  const flowRules = model.rules.filter((r) => r.kind === "compute" || r.kind === "move" || r.kind === "arith" || r.kind === "condition");
  const edges: FlowEdge[] = [];
  const used = new Set<string>();
  for (const r of flowRules) {
    for (const i of r.inputs) { edges.push({ from: `d:${i}`, to: `r:${r.id}` }); used.add(i); }
    for (const o of r.outputs) for (const x of expand(o)) { edges.push({ from: `r:${r.id}`, to: `d:${x}` }); used.add(x); }
    // a condition gates the rules nested under it
    for (const g of r.guards) edges.push({ from: `r:${g}`, to: `r:${r.id}` });
  }
  // keep only what can reach an output field (drops control flags like WS-EOF)
  const outgoing = new Map<string, string[]>();
  for (const e of edges) outgoing.set(e.from, [...(outgoing.get(e.from) ?? []), e.to]);
  const live = new Set<string>();
  const reaches = (id: string, seen = new Set<string>()): boolean => {
    if (live.has(id)) return true;
    if (seen.has(id)) return false;
    seen.add(id);
    const ok = (id.startsWith("d:") && model.outputFields.includes(id.slice(2))) || (outgoing.get(id) ?? []).some((n) => reaches(n, seen));
    if (ok) live.add(id);
    return ok;
  };
  const all = new Set<string>([...flowRules.map((r) => `r:${r.id}`), ...[...used].map((d) => `d:${d}`)]);
  all.forEach((id) => reaches(id));
  for (let i = edges.length - 1; i >= 0; i--) if (!live.has(edges[i].from) || !live.has(edges[i].to)) edges.splice(i, 1);

  // depth by longest path from sources
  const ids = live;
  const incoming = new Map<string, string[]>();
  for (const e of edges) incoming.set(e.to, [...(incoming.get(e.to) ?? []), e.from]);
  const depth = new Map<string, number>();
  const visit = (id: string, seen: Set<string>): number => {
    if (depth.has(id)) return depth.get(id)!;
    if (seen.has(id)) return 0;
    seen.add(id);
    const d = Math.max(-1, ...(incoming.get(id) ?? []).map((p) => visit(p, seen))) + 1;
    depth.set(id, d);
    return d;
  };
  ids.forEach((id) => visit(id, new Set()));
  const maxDepth = Math.max(0, ...depth.values());
  const inputs = new Set(model.inputFields);
  const outputs = new Set(model.outputFields);
  const nodes: FlowNode[] = [...ids].map((id) => {
    const [kind, name] = [id.slice(0, 1), id.slice(2)];
    if (kind === "r") {
      const r = model.rules.find((x) => x.id === name)!;
      return { id, label: r.summary, type: "rule", column: depth.get(id) ?? 1, ruleKind: r.kind };
    }
    const type = inputs.has(name) ? "input" : outputs.has(name) ? "output" : "work";
    return { id, label: name, type, column: type === "input" ? 0 : type === "output" ? maxDepth : depth.get(id) ?? 1 };
  });
  return { nodes, edges };
}

/**
 * Rule-derived boundaries: for `IF IN-DAYS > 30`, values 29/30/31 on IN-DAYS (also when the
 * compared item is a one-hop MOVE of an input field). Returned in real units per input field.
 */
export function ruleBoundaries(model: RuleModel): Record<string, { value: number; why: string }[]> {
  const movedFrom = new Map<string, string>();
  for (const r of model.rules) if (r.kind === "move" && r.inputs.length === 1) for (const o of r.outputs) movedFrom.set(o, r.inputs[0]);
  const out: Record<string, { value: number; why: string }[]> = {};
  for (const c of model.comparisons) {
    const field = model.inputFields.includes(c.field) ? c.field : movedFrom.get(c.field);
    if (!field || !model.inputFields.includes(field)) continue;
    const why = `rule ${c.ruleId}: ${c.field} ${c.op} ${c.value}`;
    (out[field] ??= []).push({ value: c.value, why });
  }
  return out;
}
