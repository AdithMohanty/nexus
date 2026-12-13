import type { Keys } from "./catalog";

/**
 * Record utilities and generated helper programs.
 * PS data sets are stored as fixed-length records with no line terminators (RECFM=FB),
 * exactly as the COBOL programs expect for ORGANIZATION SEQUENTIAL.
 * KSDS data sets are GnuCOBOL indexed files; loading/unloading them goes through a
 * generated COBOL utility so the key and alternate-key definitions match the programs.
 */

export function toFixed(text: string, lrecl: number): Buffer {
  const lines = text.replace(/\r/g, "").split("\n");
  if (lines.at(-1) === "") lines.pop();
  return Buffer.from(lines.map((l) => l.slice(0, lrecl).padEnd(lrecl, " ")).join(""), "latin1");
}

export function splitRecords(buf: Buffer, lrecl: number): string[] {
  const s = buf.toString("latin1");
  if (!lrecl || lrecl <= 0) return s.split("\n").filter((x) => x.length);
  const out: string[] = [];
  for (let i = 0; i < s.length; i += lrecl) out.push(s.slice(i, i + lrecl));
  return out;
}

export const joinRecords = (recs: string[], lrecl: number) =>
  Buffer.from(recs.map((r) => r.slice(0, lrecl).padEnd(lrecl, " ")).join(""), "latin1");

/** Signature for a cached KSDS utility build. */
export const vsamUtilName = (lrecl: number, keys: Keys, aix: { keys: Keys; unique: boolean }[]) =>
  `ZV${lrecl}K${keys.off}L${keys.len}${aix.map((a) => `A${a.keys.off}L${a.keys.len}${a.unique ? "U" : "D"}`).join("")}`;

/**
 * Generated utility: ZMODE=LOAD copies fixed records from DD ZIN into the indexed file DD ZOUT;
 * ZMODE=UNLOAD copies the indexed file DD ZIN out to fixed records on DD ZOUT, in key order.
 * Prints counts the way IDCAMS REPRO reports them.
 */
export function vsamUtilSource(lrecl: number, keys: Keys, aix: { keys: Keys; unique: boolean }[]): string {
  const name = vsamUtilName(lrecl, keys, aix).slice(0, 30);
  const L = (s: string) => `       ${s}`;
  const keyRec = (lvl: string, off: number, len: number, field: string) => [
    L(`01  ${lvl}.`),
    ...(off > 0 ? [L(`    05 FILLER PIC X(${off}).`)] : []),
    L(`    05 ${field} PIC X(${len}).`),
    ...(lrecl - off - len > 0 ? [L(`    05 FILLER PIC X(${lrecl - off - len}).`)] : []),
  ];
  const altSel = aix.map((a, i) => L(`        ALTERNATE RECORD KEY IS K-ALT${i + 1}${a.unique ? "" : " WITH DUPLICATES"}`));
  return [
    L("IDENTIFICATION DIVISION."),
    L(`PROGRAM-ID. ${name}.`),
    L("ENVIRONMENT DIVISION."),
    L("INPUT-OUTPUT SECTION."),
    L("FILE-CONTROL."),
    L("    SELECT SEQ-F ASSIGN TO ZSEQ ORGANIZATION SEQUENTIAL"),
    L("        FILE STATUS IS ST-SEQ."),
    L("    SELECT IDX-F ASSIGN TO ZIDX ORGANIZATION INDEXED"),
    L("        ACCESS MODE IS DYNAMIC"),
    L("        RECORD KEY IS K-PRI"),
    ...altSel,
    L("        FILE STATUS IS ST-IDX."),
    L("DATA DIVISION."),
    L("FILE SECTION."),
    L("FD  SEQ-F."),
    L(`01  SEQ-REC PIC X(${lrecl}).`),
    L("FD  IDX-F."),
    L(`01  IDX-REC PIC X(${lrecl}).`),
    ...keyRec("IDX-R0", keys.off, keys.len, "K-PRI"),
    ...aix.flatMap((a, i) => keyRec(`IDX-R${i + 1}`, a.keys.off, a.keys.len, `K-ALT${i + 1}`)),
    L("WORKING-STORAGE SECTION."),
    L("01  ST-SEQ PIC XX."),
    L("01  ST-IDX PIC XX."),
    L("01  WS-MODE PIC X(8)."),
    L("01  WS-IN  PIC 9(9) VALUE 0."),
    L("01  WS-OUT PIC 9(9) VALUE 0."),
    L("01  WS-DUP PIC 9(9) VALUE 0."),
    L("01  WS-EOF PIC X VALUE 'N'."),
    L("PROCEDURE DIVISION."),
    L("    ACCEPT WS-MODE FROM ENVIRONMENT 'ZMODE'"),
    L("    IF WS-MODE = 'LOAD'"),
    L("       OPEN INPUT SEQ-F"),
    L("       OPEN I-O IDX-F"),
    L("       IF ST-IDX NOT = '00'"),
    L("          OPEN OUTPUT IDX-F"),
    L("       END-IF"),
    L("       PERFORM UNTIL WS-EOF = 'Y'"),
    L("          READ SEQ-F"),
    L("             AT END MOVE 'Y' TO WS-EOF"),
    L("             NOT AT END"),
    L("                ADD 1 TO WS-IN"),
    L("                MOVE SEQ-REC TO IDX-REC"),
    L("                WRITE IDX-REC"),
    L("                   INVALID KEY ADD 1 TO WS-DUP"),
    L("                   NOT INVALID KEY ADD 1 TO WS-OUT"),
    L("                END-WRITE"),
    L("          END-READ"),
    L("       END-PERFORM"),
    L("    ELSE"),
    L("       OPEN INPUT IDX-F"),
    L("       OPEN OUTPUT SEQ-F"),
    L("       PERFORM UNTIL WS-EOF = 'Y'"),
    L("          READ IDX-F NEXT RECORD"),
    L("             AT END MOVE 'Y' TO WS-EOF"),
    L("             NOT AT END"),
    L("                ADD 1 TO WS-IN"),
    L("                MOVE IDX-REC TO SEQ-REC"),
    L("                WRITE SEQ-REC"),
    L("                ADD 1 TO WS-OUT"),
    L("          END-READ"),
    L("       END-PERFORM"),
    L("    END-IF"),
    L("    CLOSE SEQ-F IDX-F"),
    L("    DISPLAY 'ZSIM-COUNTS ' WS-IN ' ' WS-OUT ' ' WS-DUP"),
    L("    STOP RUN."),
    "",
  ].join("\n");
}

/** Driver: CALLs the step program the way z/OS passes EXEC PARM= (halfword length + text). */
export const DRIVER_SOURCE = [
  "       IDENTIFICATION DIVISION.",
  "       PROGRAM-ID. ZSIMDRV.",
  "       DATA DIVISION.",
  "       WORKING-STORAGE SECTION.",
  "       01  WS-PGM        PIC X(8).",
  "       01  WS-LEN        PIC 9(3).",
  "       01  PARM-AREA.",
  "           05 PARM-LEN   PIC S9(4) COMP.",
  "           05 PARM-DATA  PIC X(100).",
  "       PROCEDURE DIVISION.",
  "           ACCEPT WS-PGM FROM ENVIRONMENT 'ZSIM_PGM'",
  "           ACCEPT PARM-DATA FROM ENVIRONMENT 'ZSIM_PARM'",
  "           ACCEPT WS-LEN FROM ENVIRONMENT 'ZSIM_PARMLEN'",
  "           MOVE WS-LEN TO PARM-LEN",
  "           CALL WS-PGM USING PARM-AREA",
  "              ON EXCEPTION",
  "                 DISPLAY 'ZSIM-NOTFOUND ' WS-PGM UPON SYSERR",
  "                 MOVE 806 TO RETURN-CODE",
  "           END-CALL",
  "           STOP RUN.",
  "",
].join("\n");

/** Language Environment abend service stub: CALL 'CEE3ABD' USING abend-code, timing. */
export const CEE3ABD_SOURCE = [
  "       IDENTIFICATION DIVISION.",
  "       PROGRAM-ID. CEE3ABD.",
  "       DATA DIVISION.",
  "       WORKING-STORAGE SECTION.",
  "       01  WS-CODE       PIC 9(4).",
  "       LINKAGE SECTION.",
  "       01  ABCODE        PIC S9(9) BINARY.",
  "       01  TIMING        PIC S9(9) BINARY.",
  "       PROCEDURE DIVISION USING ABCODE TIMING.",
  "           MOVE ABCODE TO WS-CODE",
  "           DISPLAY 'ZSIM-ABEND U' WS-CODE UPON SYSERR",
  "           MOVE 16 TO RETURN-CODE",
  "           STOP RUN.",
  "",
].join("\n");
