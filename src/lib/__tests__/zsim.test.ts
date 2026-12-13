import { execFileSync } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { parseJcl, expandProcs } from "../zsim/jcl";
import { parseIdcams } from "../zsim/idcams";
import { runSort } from "../zsim/sort";
import { LocalShell } from "../zsim/shell";
import { Region, buildLoadLibrary } from "../zsim/system";
import { loadProject, readSeed } from "../zsim/project";

const hasCobc = (() => { try { execFileSync("cobc", ["--version"]); return true; } catch { return false; } })();

describe("JCL", () => {
  it("parses continuations, DISP, GDG and in-stream data", () => {
    const j = parseJcl(`//MYJOB JOB 'X',CLASS=A
//S1 EXEC PGM=PROG1,PARM='2022071800'
//IN DD DISP=SHR,
//      DSN=A.B.C
//OUT DD DISP=(NEW,CATLG,DELETE),DCB=(RECFM=FB,LRECL=350),
//      DSN=A.B.GDG(+1)
//SYSIN DD *
 SORT FIELDS=COPY
/*
`);
    expect(j.name).toBe("MYJOB");
    const s = j.steps[0];
    expect(s.pgm).toBe("PROG1");
    expect(s.parm).toBe("2022071800");
    expect(s.dds.map((d) => [d.ddname, d.dsn, d.gdg, d.disp.status])).toEqual([["IN", "A.B.C", undefined, "SHR"], ["OUT", "A.B.GDG", 1, "NEW"], ["SYSIN", undefined, undefined, "NEW"]]);
    expect(s.dds[1].lrecl).toBe(350);
    expect(s.dds[2].instream).toBe(" SORT FIELDS=COPY\n");
  });
  it("expands procedures with symbols and overrides", () => {
    const j = expandProcs(parseJcl(`//J JOB
//S EXEC PROC=P,LIB=X.Y
//STEPA.IN DD DSN=OVER.RIDE,DISP=SHR
`), () => `//P PROC
//STEPA EXEC PGM=IDCAMS
//IN DD DSN=DEF.AULT,DISP=SHR
//SYSIN DD DSN=&LIB(MEM),DISP=SHR
// PEND`);
    expect(j.steps[0].name).toBe("S.STEPA");
    expect(j.steps[0].dds.find((d) => d.ddname === "IN")?.dsn).toBe("OVER.RIDE");
    expect(j.steps[0].dds.find((d) => d.ddname === "SYSIN")?.dsn).toBe("X.Y(MEM)");
  });
});

describe("IDCAMS and SORT", () => {
  it("parses DEFINE CLUSTER groups beyond column 72", () => {
    const [c] = parseIdcams(`   DEFINE CLUSTER (NAME(A.B.KSDS) -
          KEYS(11 0) -
          RECORDSIZE(300 300) -
          INDEXED)`);
    expect(c.params.NAME).toBe("A.B.KSDS");
    expect(c.params.KEYS).toBe("11 0");
    expect(c.params.RECORDSIZE).toBe("300 300");
  });
  it("sorts, filters with symbols, and repositions fields", () => {
    const r = runSort(["B2022-02", "A2021-01", "C2022-03"], " SORT FIELDS=(KEY,A)\n INCLUDE COND=(DT,GE,START)\n OUTREC FIELDS=(1:2,7,8:1,1)\n", "KEY,1,1,CH\nDT,2,4,CH\nSTART,C'2022'\n");
    expect(r.records).toEqual(["2022-02B", "2022-03C"]);
  });
});

describe.skipIf(!hasCobc)("CardDemo in the simulator", () => {
  it("boots, loads VSAM, runs INTCALC, and reads KSDS records back", async () => {
    const dir = resolve("projects/carddemo");
    const shell = new LocalShell(mkdtempSync(join(tmpdir(), "zsim-")));
    const p = await loadProject(dir);
    const lib = await buildLoadLibrary(shell, { sources: { CBACT04C: p.programs.CBACT04C }, copybooks: p.copybooks });
    expect(lib.programs.CBACT04C.ok).toBe(true);
    const r = new Region(shell, "PROD");
    for (const s of p.manifest.seeds) await r.seedPS(s.dsn, await readSeed(dir, s), s.lrecl);
    for (const j of ["ACCTFILE", "XREFFILE", "TCATBALF", "DISCGRP", "DEFGDGB"]) expect((await r.submit(p.jcl[j], lib)).retcode).toBe("CC 0000");
    const acct = await r.readDataset("AWS.M2.CARDDEMO.ACCTDATA.VSAM.KSDS", lib);
    expect(acct?.records.length).toBe(50); // regression: KSDS reads must never come back silently empty
    const job = await r.submit(p.jcl.INTCALC, lib);
    expect(job.retcode).toBe("CC 0000");
    expect(job.spool.map((s) => s.ddname)).toEqual(expect.arrayContaining(["JESMSGLG", "JESJCL", "JESYSMSG", "SYSOUT"]));
    const systran = Object.keys((await r.catalog()).datasets).find((d) => d.startsWith("AWS.M2.CARDDEMO.SYSTRAN.G"));
    expect(systran).toBeDefined();
  }, 120_000);
});
