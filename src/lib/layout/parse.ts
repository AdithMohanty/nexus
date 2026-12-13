import type { Field, Layout } from "../types";
import { parsePic } from "./pic";

/**
 * Deterministic COBOL source analysis: record layouts, file assignments and
 * which record is read / written. No AI. See docs/SPEC.md §3 ②.
 */

type DataEntry = { level: number; name: string; pic?: string; redefines?: string; occurs?: number; fd?: string; section: string };

export type FileInfo = {
  /** SELECT name, e.g. IN-FILE */
  name: string;
  /** ASSIGN TO target, e.g. input.dat */
  assign: string;
  mode?: "INPUT" | "OUTPUT" | "I-O" | "EXTEND";
  /** 01-level records under this FD */
  records: string[];
};

export type ProgramInfo = {
  programId: string;
  files: FileInfo[];
  entries: DataEntry[];
  /** WRITE rec FROM ws */
  writeFrom: Record<string, string>;
  /** READ file INTO ws */
  readInto: Record<string, string>;
  warnings: string[];
};

/** Strip sequence area / indicator for fixed format, drop comments, upper-case outside literals. */
export function normalizeSource(src: string, format: "fixed" | "free" = "fixed"): string {
  const out: string[] = [];
  for (const raw of src.replace(/\r/g, "").split("\n")) {
    let line = raw;
    if (format === "fixed") {
      if (line.length >= 7 && (line[6] === "*" || line[6] === "/")) continue;
      line = line.slice(7, 72);
    }
    const c = line.indexOf("*>");
    if (c >= 0) line = line.slice(0, c);
    if (line.trim()) out.push(line);
  }
  return out.join("\n");
}

/** Split into sentences on a period followed by whitespace or end (so Z(6)9.99 survives). */
function sentences(text: string): string[] {
  return text
    .split(/\.(?=\s|$)/)
    .map((s) => s.replace(/\s+/g, " ").trim())
    .filter(Boolean);
}

export function analyzeProgram(src: string, format: "fixed" | "free" = "fixed"): ProgramInfo {
  const text = normalizeSource(src, format);
  const upper = text.toUpperCase();
  const warnings: string[] = [];

  const programId = upper.match(/PROGRAM-ID\.?\s+([A-Z0-9-]+)/)?.[1] ?? "UNKNOWN";

  // FILE-CONTROL: SELECT x ASSIGN TO "file"
  const files: FileInfo[] = [];
  for (const m of text.matchAll(/SELECT\s+(?:OPTIONAL\s+)?([A-Z0-9-]+)\s+ASSIGN\s+(?:TO\s+)?("[^"]*"|'[^']*'|[A-Z0-9-]+)/gi)) {
    files.push({ name: m[1].toUpperCase(), assign: m[2].replace(/^["']|["']$/g, ""), records: [] });
  }

  // DATA DIVISION entries
  const dStart = upper.indexOf("DATA DIVISION");
  const pStart = upper.indexOf("PROCEDURE DIVISION");
  const dataText = dStart >= 0 ? text.slice(dStart, pStart >= 0 ? pStart : undefined) : "";
  const entries: DataEntry[] = [];
  let section = "";
  let currentFd: string | undefined;
  for (const s of sentences(dataText)) {
    const u = s.toUpperCase();
    const sec = u.match(/^([A-Z-]+) SECTION$/);
    if (sec) { section = sec[1]; currentFd = undefined; continue; }
    const fd = u.match(/^(?:FD|SD)\s+([A-Z0-9-]+)/);
    if (fd) { currentFd = fd[1]; continue; }
    const e = s.match(/^(\d{1,2})\s+([A-Z0-9-]+)(.*)$/i);
    if (!e) continue;
    const level = Number(e[1]);
    if (level === 88 || level === 66) continue;
    const rest = e[3];
    const pic = rest.match(/\bPIC(?:TURE)?\s+(?:IS\s+)?(\S+)/i)?.[1];
    const redefines = rest.match(/\bREDEFINES\s+([A-Z0-9-]+)/i)?.[1]?.toUpperCase();
    const occ = rest.match(/\bOCCURS\s+(\d+)/i)?.[1];
    if (/\bCOMP|BINARY|PACKED-DECIMAL/i.test(rest)) warnings.push(`${e[2]}: non-DISPLAY usage not supported in v1`);
    if (/SIGN\s+(IS\s+)?(LEADING|TRAILING)?\s*SEPARATE/i.test(rest)) warnings.push(`${e[2]}: SIGN SEPARATE not supported in v1`);
    const entry: DataEntry = { level, name: e[2].toUpperCase(), pic, redefines, occurs: occ ? Number(occ) : undefined, section, fd: section === "FILE" ? currentFd : undefined };
    entries.push(entry);
    if (level === 1 && entry.fd) files.find((f) => f.name === entry.fd)?.records.push(entry.name);
  }

  // PROCEDURE DIVISION: OPEN modes and WRITE ... FROM
  const procText = pStart >= 0 ? upper.slice(pStart) : "";
  const tokens = procText.split(/[\s.]+/).filter(Boolean);
  const fileNames = new Set(files.map((f) => f.name));
  for (let i = 0; i < tokens.length; i++) {
    if (tokens[i] !== "OPEN") continue;
    let mode: FileInfo["mode"];
    for (let j = i + 1; j < tokens.length; j++) {
      const t = tokens[j];
      if (t === "INPUT" || t === "OUTPUT" || t === "I-O" || t === "EXTEND") mode = t;
      else if (fileNames.has(t)) { const f = files.find((x) => x.name === t)!; f.mode = mode; }
      else break;
    }
  }
  const writeFrom: Record<string, string> = {};
  for (const m of procText.matchAll(/WRITE\s+([A-Z0-9-]+)\s+FROM\s+([A-Z0-9-]+)/g)) writeFrom[m[1]] = m[2];
  const readInto: Record<string, string> = {};
  for (const m of procText.matchAll(/READ\s+([A-Z0-9-]+)(?:\s+(?:NEXT|PREVIOUS))?(?:\s+RECORD)?\s+INTO\s+([A-Z0-9-]+)/g)) readInto[m[1]] = m[2];

  return { programId, files, entries, writeFrom, readInto, warnings };
}

/** Flatten a 01-level item (group or elementary) into fields with byte offsets. */
export function layoutOf(info: ProgramInfo, recordName: string): Layout {
  const idx = info.entries.findIndex((e) => e.name === recordName && e.level === 1);
  if (idx < 0) throw new Error(`Record ${recordName} not found`);
  const fields: Field[] = [];
  let pos = 1;
  const root = info.entries[idx];
  const group = [root];
  for (let i = idx + 1; i < info.entries.length; i++) {
    const e = info.entries[i];
    if (e.level === 1 || e.level === 77 || e.fd !== root.fd || e.section !== root.section) break;
    group.push(e);
  }
  for (const e of group) {
    if (!e.pic) continue;
    if (e.redefines) { info.warnings.push(`${e.name}: REDEFINES skipped in layout`); continue; }
    const p = parsePic(e.pic);
    const times = e.occurs ?? 1;
    if (e.occurs) info.warnings.push(`${e.name}: OCCURS ${e.occurs} flattened`);
    for (let k = 0; k < times; k++) {
      fields.push({
        name: times > 1 ? `${e.name}(${k + 1})` : e.name,
        start: pos, length: p.length, pic: e.pic, kind: p.kind, scale: p.scale, signed: p.signed,
      });
      pos += p.length;
    }
  }
  return { recordName, recordLength: pos - 1, fields, inferredBy: "parser" };
}

/** The record layout of the (first) file opened for INPUT. */
export function inputLayout(info: ProgramInfo): { layout: Layout; file: FileInfo } {
  const file = info.files.find((f) => f.mode === "INPUT");
  if (!file || !file.records[0]) throw new Error("No input file/record found");
  return { layout: layoutOf(info, file.records[0]), file };
}

/** The output layout: the WRITE ... FROM working-storage group if present, else the FD record. */
export function outputLayout(info: ProgramInfo): { layout: Layout; file: FileInfo } {
  const file = info.files.find((f) => f.mode === "OUTPUT" || f.mode === "EXTEND");
  if (!file || !file.records[0]) throw new Error("No output file/record found");
  const rec = file.records[0];
  const from = info.writeFrom[rec];
  return { layout: layoutOf(info, from ?? rec), file };
}
