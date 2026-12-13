import type { StreamParser } from "@codemirror/language";

/** Minimal JCL highlighting: //name, operation (JOB/EXEC/DD/PROC), keywords, quoted strings, comments. */
type S = { col: number; field: number };

export const jclMode: StreamParser<S> = {
  name: "jcl",
  startState: () => ({ col: 0, field: 0 }),
  token(stream, state) {
    if (stream.sol()) {
      state.field = 0;
      if (stream.match("//*")) { stream.skipToEnd(); return "comment"; }
      if (stream.match("/*")) { stream.skipToEnd(); return "meta"; }
      if (stream.match("//")) {
        if (stream.match(/^[A-Z#@$][A-Z0-9#@$.]*/i)) { state.field = 1; return "definition"; }
        state.field = 1;
        return "meta";
      }
      stream.skipToEnd();
      return "string"; // in-stream data
    }
    if (stream.eatSpace()) { if (state.field >= 1) state.field++; return null; }
    if (stream.column() > 71) { stream.skipToEnd(); return "comment"; }
    if (state.field === 2 && stream.match(/^(JOB|EXEC|DD|PROC|PEND|JCLLIB|INCLUDE|SET|IF|THEN|ELSE|ENDIF|OUTPUT)\b/)) return "keyword";
    if (stream.match(/^'([^']|'')*'/)) return "string";
    if (stream.match(/^(PGM|PROC|DSN|DSNAME|DISP|DCB|SPACE|UNIT|SYSOUT|PARM|COND|LRECL|RECFM|BLKSIZE|CLASS|MSGCLASS|NOTIFY|REGION|TIME|VOL|DUMMY)(?==|\b)/)) return "atom";
    if (stream.match(/^(NEW|OLD|SHR|MOD|CATLG|DELETE|KEEP|PASS|UNCATLG)\b/)) return "builtin";
    if (stream.match(/^[+-]?\d+/)) return "number";
    if (stream.match(/^&&?[A-Z0-9#@$]+/i)) return "variableName";
    if (state.field >= 3) { stream.skipToEnd(); return "comment"; }
    stream.next();
    return null;
  },
};
