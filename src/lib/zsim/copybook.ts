/**
 * COPY statement expansion for analysis (the compiler does its own expansion at build time).
 * Supports `COPY NAME.` and `COPY NAME REPLACING ==A== BY ==B==.` (pseudo-text and words),
 * nested copybooks, fixed-format sources. Returns the expanded text, the copybooks used, and
 * `lineMap[i]` = the original source line (1-based) that expanded line i+1 came from.
 */
export function expandCopybooks(src: string, copybooks: Record<string, string>, depth = 0): { text: string; used: string[]; lineMap: number[] } {
  const used: string[] = [];
  const lines = src.replace(/\r/g, "").split("\n");
  if (depth > 8) return { text: src, used, lineMap: lines.map((_, i) => i + 1) };
  const out: string[] = [];
  const map: number[] = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const area = line.slice(7, 72);
    const isComment = line.length > 6 && (line[6] === "*" || line[6] === "/");
    const m = !isComment && area.match(/^\s*COPY\s+([A-Z0-9#@$-]+)(.*)$/i);
    if (!m) { out.push(line); map.push(i + 1); continue; }
    const at = i + 1;
    // the COPY statement may span lines until its period
    let stmt = area.trim();
    while (!/\.\s*$/.test(stmt) && i + 1 < lines.length) stmt += " " + lines[++i].slice(7, 72).trim();
    const name = m[1].toUpperCase().replace(/['"]/g, "");
    const book = copybooks[name] ?? copybooks[name.replace(/\.[^.]+$/, "")];
    if (book === undefined) { out.push(line.slice(0, 6) + "*" + line.slice(7) + "   *> copybook not found"); map.push(at); continue; }
    used.push(name);
    let text = book;
    for (const r of stmt.matchAll(/==([^=]*)==\s+BY\s+==([^=]*)==/gi)) text = text.split(r[1]).join(r[2]);
    for (const r of stmt.matchAll(/REPLACING\s+([A-Z0-9-]+)\s+BY\s+([A-Z0-9-]+)/gi)) text = text.replace(new RegExp(`\\b${r[1]}\\b`, "g"), r[2]);
    const inner = expandCopybooks(text, copybooks, depth + 1);
    used.push(...inner.used);
    const innerLines = inner.text.replace(/\n$/, "").split("\n");
    out.push(...innerLines);
    for (let k = 0; k < innerLines.length; k++) map.push(at);
  }
  return { text: out.join("\n"), used: [...new Set(used)], lineMap: map };
}
