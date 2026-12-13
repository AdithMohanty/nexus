import type { Field, Layout } from "../types";

/** Encode a scaled integer (e.g. 1000000 for 10000.00 at scale 2) into an unsigned DISPLAY field. */
export function encodeNumeric(scaled: number, field: Field): string {
  const s = String(Math.abs(Math.trunc(scaled)));
  if (s.length > field.length) throw new Error(`${scaled} does not fit ${field.name}`);
  return s.padStart(field.length, "0");
}

export function encodeAlnum(value: string, field: Field): string {
  return value.slice(0, field.length).padEnd(field.length, " ");
}

export function buildRecord(layout: Layout, values: Record<string, string>): string {
  return layout.fields.map((f) => values[f.name] ?? " ".repeat(f.length)).join("");
}

export function sliceField(record: string, f: Field): string {
  return record.slice(f.start - 1, f.start - 1 + f.length).padEnd(f.length, " ");
}

/** Numeric value of a DISPLAY or edited field, or null when it can't be read as a number. */
export function numericValue(raw: string, f: Field): number | null {
  if (f.kind === "alnum") return null;
  if (f.kind === "numeric") {
    if (/^\d+$/.test(raw)) return Number(raw) / 10 ** f.scale;
    // signed DISPLAY with mainframe overpunch in the last byte: { A-I = +0..9, } J-R = -0..9
    const last = raw.at(-1) ?? "";
    const pos = "{ABCDEFGHI".indexOf(last), neg = "}JKLMNOPQR".indexOf(last);
    if (f.signed && /^\d*$/.test(raw.slice(0, -1)) && (pos >= 0 || neg >= 0)) {
      const n = Number(raw.slice(0, -1) + String(pos >= 0 ? pos : neg)) / 10 ** f.scale;
      return neg >= 0 ? -n : n;
    }
    return null;
  }
  const t = raw.trim();
  if (!t) return 0;
  const negative = /-|CR|DB/.test(t);
  const digits = t.replace(/CR|DB/g, "").replace(/[^0-9.]/g, "");
  if (!digits || digits === ".") return null;
  const n = Number(digits);
  return Number.isNaN(n) ? null : negative ? -n : n;
}

/** Human-readable decoded record: { FIELD: "10000.00" } */
export function decodeRecord(record: string, layout: Layout): Record<string, string> {
  const out: Record<string, string> = {};
  for (const f of layout.fields) {
    const raw = sliceField(record, f);
    if (f.kind === "alnum") { out[f.name] = raw.trimEnd(); continue; }
    const n = numericValue(raw, f);
    out[f.name] = n === null ? raw : n.toFixed(f.scale);
  }
  return out;
}
