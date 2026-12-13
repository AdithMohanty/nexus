/**
 * Side-by-side line diff (LCS) for showing original vs modified source,
 * plus a deterministic way to find which changed lines feed a failing output field.
 */

export type DiffRow =
  | { type: "same"; left: { no: number; text: string }; right: { no: number; text: string } }
  | { type: "change"; left?: { no: number; text: string }; right?: { no: number; text: string } };

const MAX_CELLS = 4_000_000;

export function lineDiff(a: string, b: string): DiffRow[] {
  const A = a.replace(/\r/g, "").split("\n");
  const B = b.replace(/\r/g, "").split("\n");
  if (A.at(-1) === "") A.pop();
  if (B.at(-1) === "") B.pop();
  const n = A.length, m = B.length;

  if (n * m > MAX_CELLS) {
    // too large for LCS: positional comparison
    const rows: DiffRow[] = [];
    for (let i = 0; i < Math.max(n, m); i++) {
      const l = i < n ? { no: i + 1, text: A[i] } : undefined;
      const r = i < m ? { no: i + 1, text: B[i] } : undefined;
      rows.push(l && r && l.text === r.text ? { type: "same", left: l, right: r } : { type: "change", left: l, right: r });
    }
    return rows;
  }

  // LCS table on trimmed-right lines
  const eq = (i: number, j: number) => A[i].trimEnd() === B[j].trimEnd();
  const dp: Uint32Array[] = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1));
  for (let i = n - 1; i >= 0; i--)
    for (let j = m - 1; j >= 0; j--)
      dp[i][j] = eq(i, j) ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);

  const rows: DiffRow[] = [];
  let i = 0, j = 0;
  const dels: { no: number; text: string }[] = [];
  const adds: { no: number; text: string }[] = [];
  const flush = () => {
    const k = Math.max(dels.length, adds.length);
    for (let x = 0; x < k; x++) rows.push({ type: "change", left: dels[x], right: adds[x] });
    dels.length = 0; adds.length = 0;
  };
  while (i < n || j < m) {
    if (i < n && j < m && eq(i, j)) {
      flush();
      rows.push({ type: "same", left: { no: i + 1, text: A[i] }, right: { no: j + 1, text: B[j] } });
      i++; j++;
    } else if (j < m && (i >= n || dp[i][j + 1] >= dp[i + 1][j])) {
      adds.push({ no: j + 1, text: B[j] }); j++;
    } else {
      dels.push({ no: i + 1, text: A[i] }); i++;
    }
  }
  flush();
  return rows;
}

const words = (s: string) => new Set(s.toUpperCase().match(/[A-Z0-9][A-Z0-9-]*/g) ?? []);

/**
 * Data names that flow into `field` within one hop: the field itself plus every
 * `MOVE x TO field` / `COMPUTE field = …` source. Deterministic, no AI.
 */
export function feeders(source: string, field: string): Set<string> {
  const up = source.toUpperCase();
  const names = new Set([field.toUpperCase()]);
  for (const m of up.matchAll(/MOVE\s+([A-Z0-9-]+)\s+TO\s+([A-Z0-9-\s]+?)(?=\.|\n|$)/g))
    if (words(m[2]).has(field.toUpperCase())) names.add(m[1]);
  return names;
}

/** Changed lines (in the modified program, else original) that touch the data feeding `field`. */
export function responsibleLines(rows: DiffRow[], modified: string, field: string): { side: "left" | "right"; no: number }[] {
  const names = feeders(modified, field);
  const out: { side: "left" | "right"; no: number }[] = [];
  for (const r of rows) {
    if (r.type !== "change") continue;
    for (const side of ["right", "left"] as const) {
      const l = r[side];
      if (!l) continue;
      const w = words(l.text);
      if ([...names].some((n) => w.has(n))) out.push({ side, no: l.no });
    }
  }
  return out;
}
