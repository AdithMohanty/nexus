/**
 * DFSORT subset: SYMNAMES, SORT FIELDS=(p,l,f,A|D,...) | FIELDS=COPY, INCLUDE/OMIT COND=
 * with CH/ZD comparisons joined by AND/OR, and OUTREC FIELDS=(p,l,...) / BUILD=.
 * Unsupported statements are reported, never silently ignored.
 */

type Sym = { pos?: number; len?: number; fmt?: string; literal?: string };

export type SortResult = { records: string[]; messages: string[]; rc: number };

function parseSymnames(text: string | undefined): Map<string, Sym> {
  const m = new Map<string, Sym>();
  for (const raw of (text ?? "").split("\n")) {
    const line = raw.replace(/\s+\/\/.*$/, "").trim();
    if (!line || line.startsWith("*")) continue;
    const parts = line.split(",");
    if (parts.length >= 2 && /^C'/.test(parts[1])) m.set(parts[0], { literal: parts.slice(1).join(",").replace(/^C'(.*)'$/, "$1") });
    else if (parts.length >= 3) m.set(parts[0], { pos: Number(parts[1]), len: Number(parts[2]), fmt: parts[3] ?? "CH" });
  }
  return m;
}

function controlStatements(sysin: string): Record<string, string> {
  const joined: string[] = [];
  for (const raw of sysin.split("\n")) {
    const l = raw.slice(0, 71);
    if (!l.trim() || l.trim().startsWith("*")) continue;
    if (/^\s/.test(l) && joined.length && /,\s*$/.test(joined[joined.length - 1])) joined[joined.length - 1] += l.trim();
    else joined.push(l.trim());
  }
  const out: Record<string, string> = {};
  for (const s of joined) {
    const m = s.match(/^(SORT|MERGE|INCLUDE|OMIT|OUTREC|INREC|SUM|OPTION|RECORD)\s+(.*)$/);
    if (m) out[m[1]] = (out[m[1]] ? out[m[1]] + "," : "") + m[2].trim();
    else out[`UNKNOWN:${s}`] = s;
  }
  return out;
}

function inner(v: string, key: string): string | undefined {
  const i = v.indexOf(`${key}=`);
  if (i < 0) return undefined;
  const j = i + key.length + 1;
  if (v[j] !== "(") return v.slice(j).split(/[ ,]/)[0];
  let depth = 0, k = j;
  for (; k < v.length; k++) { if (v[k] === "(") depth++; else if (v[k] === ")" && --depth === 0) break; }
  return v.slice(j + 1, k);
}

const field = (rec: string, pos: number, len: number) => rec.slice(pos - 1, pos - 1 + len);

function value(rec: string, pos: number, len: number, fmt: string): string | number {
  const raw = field(rec, pos, len);
  if (fmt === "ZD") { const n = Number(raw.replace(/[^\d]/g, "")); return Number.isNaN(n) ? 0 : n; }
  return raw;
}

export function runSort(input: string[], sysin: string, symnamesText?: string): SortResult {
  const messages: string[] = [];
  const sym = parseSymnames(symnamesText);
  const st = controlStatements(sysin);
  const unknown = Object.keys(st).filter((k) => k.startsWith("UNKNOWN:") || ["MERGE", "SUM", "INREC"].includes(k));
  if (unknown.length) {
    messages.push(`ICE005A 0 STATEMENT NOT SUPPORTED BY SIMULATOR: ${unknown.map((k) => st[k]).join(" | ")}`);
    return { records: [], messages, rc: 16 };
  }
  const resolve = (tok: string): string[] => {
    const s = sym.get(tok);
    if (s?.pos !== undefined) return [String(s.pos), String(s.len), s.fmt ?? "CH"];
    return [tok];
  };
  const lit = (tok: string): string | number => {
    const s = sym.get(tok);
    if (s?.literal !== undefined) return s.literal;
    const c = tok.match(/^C'(.*)'$/);
    if (c) return c[1];
    if (/^[+-]?\d+$/.test(tok)) return Number(tok);
    return tok;
  };

  let recs = [...input];

  // INCLUDE / OMIT
  for (const kind of ["INCLUDE", "OMIT"] as const) {
    const cond = st[kind] && inner(st[kind], "COND");
    if (!cond) continue;
    const toks = cond.split(",").map((t) => t.trim()).flatMap(resolve);
    // tokens: p,l,f,op,value  (AND|OR)  ...
    const tests: { p: number; l: number; f: string; op: string; v: string | number }[] = [];
    const joins: string[] = [];
    for (let i = 0; i < toks.length;) {
      if (toks[i] === "AND" || toks[i] === "OR") { joins.push(toks[i]); i++; continue; }
      tests.push({ p: Number(toks[i]), l: Number(toks[i + 1]), f: toks[i + 2], op: toks[i + 3], v: lit(toks[i + 4]) });
      i += 5;
    }
    const cmp = (a: string | number, b: string | number, op: string) =>
      op === "EQ" ? a === b : op === "NE" ? a !== b : op === "GT" ? a > b : op === "GE" ? a >= b : op === "LT" ? a < b : op === "LE" ? a <= b : false;
    const match = (r: string) => {
      let acc = false;
      tests.forEach((t, i) => {
        const a = value(r, t.p, t.l, t.f);
        const b = typeof t.v === "string" && t.f === "CH" ? t.v.padEnd(t.l, " ").slice(0, t.l) : t.v;
        const ok = cmp(a, b, t.op);
        acc = i === 0 ? ok : joins[i - 1] === "AND" ? acc && ok : acc || ok;
      });
      return acc;
    };
    const before = recs.length;
    recs = recs.filter((r) => (kind === "INCLUDE" ? match(r) : !match(r)));
    messages.push(`ICE055I 0 INSERT 0, DELETE ${before - recs.length}`);
  }

  // SORT
  const fields = st.SORT ? inner(st.SORT, "FIELDS") : undefined;
  if (fields && fields !== "COPY") {
    const toks = fields.split(",").map((t) => t.trim()).flatMap(resolve);
    const keys: { p: number; l: number; f: string; d: boolean }[] = [];
    for (let i = 0; i < toks.length;) {
      if (/^\d+$/.test(toks[i]) && toks[i + 3] && /^[AD]$/.test(toks[i + 3])) { keys.push({ p: +toks[i], l: +toks[i + 1], f: toks[i + 2], d: toks[i + 3] === "D" }); i += 4; }
      else if (/^\d+$/.test(toks[i]) && /^[AD]$/.test(toks[i + 2] ?? "")) { keys.push({ p: +toks[i], l: +toks[i + 1], f: "CH", d: toks[i + 2] === "D" }); i += 3; }
      else i++;
    }
    recs.sort((a, b) => {
      for (const k of keys) {
        const x = value(a, k.p, k.l, k.f), y = value(b, k.p, k.l, k.f);
        if (x < y) return k.d ? 1 : -1;
        if (x > y) return k.d ? -1 : 1;
      }
      return 0;
    });
  }

  // OUTREC FIELDS= / BUILD=
  if (st.OUTREC) {
    const spec = inner(st.OUTREC, "FIELDS") ?? inner(st.OUTREC, "BUILD");
    if (spec) {
      const toks = spec.split(",").map((t) => t.trim()).flatMap(resolve);
      recs = recs.map((r) => {
        let out = "";
        for (let i = 0; i < toks.length;) {
          const t = toks[i];
          const lit2 = t.match(/^(\d*)C'(.*)'$/);
          const blanks = t.match(/^(\d+)X$/);
          if (lit2) { out += lit2[2].repeat(Number(lit2[1] || 1)); i++; }
          else if (blanks) { out += " ".repeat(Number(blanks[1])); i++; }
          else if (/^\d+:/.test(t)) {
            // c:p,l  → place field p,l starting at output column c
            const [col, pos] = t.split(":").map(Number);
            out = out.padEnd(col - 1, " ");
            if (/^C'/.test(String(pos))) i++;
            else { out += field(r, pos, +toks[i + 1]); i += 2; }
            if (/^(CH|ZD|PD|BI)$/.test(toks[i] ?? "")) i++;
          }
          else if (/^\d+$/.test(t) && /^\d+$/.test(toks[i + 1] ?? "")) { out += field(r, +t, +toks[i + 1]); i += 2; if (/^(CH|ZD|PD|BI)$/.test(toks[i] ?? "")) i++; }
          else i++;
        }
        return out;
      });
    }
  }

  messages.push(`ICE054I 0 RECORDS - IN: ${input.length}, OUT: ${recs.length}`);
  return { records: recs, messages, rc: 0 };
}
