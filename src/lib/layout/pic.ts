import type { FieldKind } from "../types";

export type PicInfo = { kind: FieldKind; length: number; scale: number; signed: boolean; digits: number };

/** Expand repeat counts: 9(7)V99 -> 9999999V99 */
export function expandPic(pic: string): string {
  return pic.toUpperCase().replace(/(.)\((\d+)\)/g, (_, c: string, n: string) => c.repeat(Number(n)));
}

/**
 * Parse a PICTURE clause (DISPLAY usage). Supports X/A, 9 with S and implied V,
 * and numeric-edited pictures (Z, ., comma, sign, $, *, CR/DB, B, 0, /).
 */
export function parsePic(pic: string): PicInfo {
  const p = expandPic(pic);
  if (/^[XA]+$/.test(p)) return { kind: "alnum", length: p.length, scale: 0, signed: false, digits: 0 };

  if (/^S?9*V?9*$/.test(p) && /9/.test(p)) {
    const signed = p.startsWith("S");
    const body = p.replace(/^S/, "");
    const [int, frac = ""] = body.split("V");
    // DISPLAY signed (not SIGN SEPARATE) carries the sign in the last digit: no extra byte.
    return { kind: "numeric", length: int.length + frac.length, scale: frac.length, signed, digits: int.length + frac.length };
  }

  // Numeric-edited
  const body = p.replace(/V/g, "");
  const dot = body.indexOf(".");
  const scale = dot >= 0 ? (body.slice(dot + 1).match(/[9Z*]/g) ?? []).length : 0;
  const signed = /[-+]|CR|DB/.test(body);
  const digits = (body.match(/[9Z*]/g) ?? []).length;
  return { kind: "edited", length: body.length, scale, signed, digits };
}
