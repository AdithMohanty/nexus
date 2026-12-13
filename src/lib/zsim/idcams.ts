/**
 * IDCAMS command parsing (Access Method Services). Commands are free-form with
 * '-' continuation and /* comments *\/. Supported: DELETE, DEFINE CLUSTER |
 * ALTERNATEINDEX | PATH | GENERATIONDATAGROUP, BLDINDEX, REPRO, PRINT, LISTCAT,
 * and IF LASTCC/MAXCC ... THEN SET MAXCC = n.
 */

export type IdcamsCommand = { verb: string; text: string; params: Record<string, string>; flags: string[] };

export function parseIdcams(sysin: string, nested = false): IdcamsCommand[] {
  // join continuations, strip comments
  const joined = sysin
    .replace(/\/\*[\s\S]*?\*\//g, " ")
    .split("\n")
    .map((l) => (nested ? l : l.slice(0, 72)).replace(/\s+$/, ""))
    .reduce<string[]>((acc, l) => {
      if (acc.length && /[-+]$/.test(acc[acc.length - 1])) acc[acc.length - 1] = acc[acc.length - 1].replace(/[-+]$/, " ") + " " + l.trim();
      else acc.push(l.trim());
      return acc;
    }, [])
    .filter(Boolean);

  const out: IdcamsCommand[] = [];
  for (const text of joined) {
    const verb = text.split(/\s+/)[0].toUpperCase();
    const body = text.slice(verb.length).trim();
    const params: Record<string, string> = {};
    const flags: string[] = [];
    // KEYWORD(value) pairs with nested parens, including the DEFINE CLUSTER (...) DATA (...) shape
    let i = 0;
    const s = body;
    while (i < s.length) {
      while (i < s.length && /[\s,]/.test(s[i])) i++;
      const m = s.slice(i).match(/^([A-Z][A-Z0-9-]*)\s*/i);
      if (!m) { i++; continue; }
      const kw = m[1].toUpperCase();
      i += m[0].length;
      if (s[i] === "(") {
        let depth = 0, j = i;
        for (; j < s.length; j++) { if (s[j] === "(") depth++; else if (s[j] === ")") { depth--; if (depth === 0) break; } }
        const inner = s.slice(i + 1, j);
        if (["CLUSTER", "ALTERNATEINDEX", "AIX", "PATH", "GENERATIONDATAGROUP", "GDG", "DATA", "INDEX"].includes(kw)) {
          // nested parameter group: parse its KEYWORD(value) pairs into params, prefixed for DATA/INDEX
          const group = parseIdcams(`X ${inner}`, true)[0];
          const prefix = kw === "DATA" || kw === "INDEX" ? `${kw}.` : "";
          for (const [k, v] of Object.entries(group?.params ?? {})) params[prefix + k] = v;
          for (const f of group?.flags ?? []) flags.push(prefix + f);
          if (!prefix) params.TYPE = kw === "AIX" ? "ALTERNATEINDEX" : kw === "GDG" ? "GENERATIONDATAGROUP" : kw;
        } else {
          params[kw] = inner.trim();
        }
        i = j + 1;
      } else {
        flags.push(kw);
      }
    }
    out.push({ verb, text, params, flags });
  }
  return out;
}

export const nums = (v: string | undefined) => (v ?? "").split(/[\s,]+/).filter(Boolean).map(Number);
