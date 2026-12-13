import { createHash } from "node:crypto";
import type { Shell } from "./shell";
import { addGeneration, emptyCatalog, fileFor, gdgGeneration, type Catalog, type Dataset, type Keys } from "./catalog";
import { expandProcs, parseJcl, type DDStatement, type Step } from "./jcl";
import { nums, parseIdcams } from "./idcams";
import { CEE3ABD_SOURCE, DRIVER_SOURCE, joinRecords, splitRecords, toFixed, vsamUtilName, vsamUtilSource } from "./records";
import { runSort } from "./sort";

/**
 * zsim: a z/OS-style batch environment simulator.
 * A Region is an isolated system image (catalog + data sets + spool). Programs come from a
 * load library compiled with GnuCOBOL. Jobs are real JCL. Output mirrors JES:
 * job id, retcode ("CC 0000", "ABEND S806", "ABENDU0999", "JCL ERROR"), step completions, spool files.
 */

export type SpoolFile = { id: number; ddname: string; stepname: string; text: string; records: number };
export type DatasetAction = { step: string; ddname: string; dsn: string; action: "READ" | "WRITTEN" | "CREATED" | "DELETED" | "CATALOGED" | "ROLLED OFF" };
export type StepResult = {
  name: string;
  program: string;
  completion: string;
  rc: number | null;
  abend?: string;
  ms: number;
  executed: boolean;
  reason?: string;
};
export type JobResult = {
  jobid: string;
  jobname: string;
  region: string;
  owner: string;
  status: "OUTPUT";
  retcode: string;
  submitted: string;
  ended: string;
  ms: number;
  steps: StepResult[];
  spool: SpoolFile[];
  datasets: DatasetAction[];
};

export type LoadLibrary = { dir: string; ext: string; programs: Record<string, { ok: boolean; listing: string; sha256: string }> };

/** Bump when generated runtime code changes so cached load libraries rebuild. */
const RUNTIME_VERSION = "zsim-3";
/** -std=ibm: Enterprise COBOL dialect. -fsign=EBCDIC: display signs use mainframe overpunch ({ A-I positive, } J-R negative). */
export const COMPILE_FLAGS = ["-std=ibm", "-fsign=EBCDIC"];

const SKIP_DD = new Set(["STEPLIB", "JOBLIB", "SYSUDUMP", "SYSABEND", "CEEDUMP", "SYSMDUMP"]);
const hhmmss = (d = new Date()) => d.toTimeString().slice(0, 8).replace(/:/g, ".");
const sha = (s: string | Buffer) => createHash("sha256").update(s).digest("hex");

// ---------------------------------------------------------------------------
// Load library
// ---------------------------------------------------------------------------

/**
 * Compile program sources into a load library (one dynamically loadable module per program),
 * plus the PARM driver and Language Environment stubs. Cached by content hash.
 */
export async function buildLoadLibrary(
  shell: Shell,
  opts: { sources: Record<string, string>; copybooks: Record<string, string>; only?: string[] },
): Promise<LoadLibrary> {
  const key = sha(JSON.stringify([RUNTIME_VERSION, COMPILE_FLAGS, Object.entries(opts.sources).sort(), Object.entries(opts.copybooks).sort()])).slice(0, 16);
  const dir = `loadlib/${key}`;
  const manifestPath = `${dir}/manifest.json`;
  const cached = await shell.read(manifestPath);
  if (cached) return JSON.parse(cached.toString("utf8")) as LoadLibrary;

  const info = await shell.exec("cobc", ["--info"]);
  const ext = info.stdout.match(/COB_MODULE_EXT\s*:\s*(\S+)/)?.[1] ?? (process.platform === "darwin" ? "dylib" : "so");
  await shell.mkdir(`${dir}/cpy`);
  await shell.mkdir(`${dir}/src`);
  for (const [n, t] of Object.entries(opts.copybooks)) await shell.write(`${dir}/cpy/${n}`, t);
  // copybooks are referenced without extension and in any case: also write bare upper-case names
  for (const [n, t] of Object.entries(opts.copybooks)) await shell.write(`${dir}/cpy/${n.replace(/\.[^.]+$/, "").toUpperCase()}`, t);

  const programs: LoadLibrary["programs"] = {};
  const flags = ["-m", ...COMPILE_FLAGS, "-I", "cpy"];
  const names = Object.keys(opts.sources).filter((n) => !opts.only || opts.only.includes(n));
  await Promise.all(names.map(async (name) => {
    const file = `src/${name}.cbl`;
    await shell.write(`${dir}/${file}`, opts.sources[name]);
    const r = await shell.exec("cobc", [...flags, "-o", `${name}.${ext}`, file], { cwd: dir, timeoutMs: 120_000 });
    programs[name] = { ok: r.code === 0, listing: (r.stdout + r.stderr).trim(), sha256: sha(opts.sources[name]) };
  }));
  await shell.write(`${dir}/src/ZSIMDRV.cbl`, DRIVER_SOURCE);
  await shell.write(`${dir}/src/CEE3ABD.cbl`, CEE3ABD_SOURCE);
  const drv = await shell.exec("cobc", ["-x", "-o", "zsimdrv", "src/ZSIMDRV.cbl"], { cwd: dir });
  const abd = await shell.exec("cobc", ["-m", "-o", `CEE3ABD.${ext}`, "src/CEE3ABD.cbl"], { cwd: dir });
  if (drv.code !== 0 || abd.code !== 0) throw new Error(`simulator runtime failed to build: ${drv.stderr}${abd.stderr}`);
  const lib: LoadLibrary = { dir, ext, programs };
  await shell.write(manifestPath, JSON.stringify(lib));
  return lib;
}

// ---------------------------------------------------------------------------
// Region
// ---------------------------------------------------------------------------

export class Region {
  /** Frozen clock (GnuCOBOL COB_CURRENT_DATE "YYYY/MM/DD HH:MM:SS") so regression runs are deterministic. */
  clock?: string;
  constructor(readonly shell: Shell, readonly name: string, readonly dir = `regions/${name}`) {}

  private abs(p: string) { return `${this.shell.root}/${this.dir}/${p}`; }
  private rel(p: string) { return `${this.dir}/${p}`; }

  async catalog(): Promise<Catalog> {
    const b = await this.shell.read(this.rel("catalog.json"));
    return b ? (JSON.parse(b.toString("utf8")) as Catalog) : emptyCatalog(this.name);
  }
  async saveCatalog(c: Catalog) { await this.shell.write(this.rel("catalog.json"), JSON.stringify(c, null, 1)); }

  /** Create an isolated copy of this region (catalog + all data sets). Production is never touched. */
  async clone(name: string): Promise<Region> {
    const r = new Region(this.shell, name, `${this.dir.replace(/\/[^/]+$/, "")}/${name}`);
    await this.shell.remove(r.dir);
    if (await this.shell.exists(this.rel("catalog.json"))) {
      await this.shell.copy(this.rel("catalog.json"), r.rel("catalog.json"));
      if (await this.shell.exists(this.rel("ds"))) await this.shell.copy(this.rel("ds"), r.rel("ds"));
      const c = await r.catalog(); c.region = name; await r.saveCatalog(c);
    }
    return r;
  }

  /** Seed a cataloged PS data set from text lines (converted to fixed-length records). */
  async seedPS(dsn: string, text: string, lrecl: number) {
    const c = await this.catalog();
    await this.shell.write(this.rel(fileFor(dsn)), toFixed(text, lrecl));
    c.datasets[dsn] = { dsn, dsorg: "PS", recfm: "FB", lrecl, file: fileFor(dsn), created: new Date().toISOString() };
    await this.saveCatalog(c);
  }

  /** Seed a partitioned data set (PDS) from members, e.g. a PROCLIB or control-card library. */
  async seedLibrary(dsn: string, members: Record<string, string>) {
    const c = await this.catalog();
    for (const [m, text] of Object.entries(members)) await this.shell.write(this.rel(`${fileFor(dsn)}/${m}`), text);
    c.datasets[dsn] = { dsn, dsorg: "PO", recfm: "FB", lrecl: 80, file: fileFor(dsn), created: new Date().toISOString() };
    await this.saveCatalog(c);
  }

  /** Read a PDS member's text. */
  async member(dsn: string, member: string): Promise<string | undefined> {
    const b = await this.shell.read(this.rel(`${fileFor(dsn)}/${member}`));
    return b?.toString("latin1");
  }

  /** Records of a data set (KSDS are unloaded in key order through the access-method utility). */
  async readDataset(dsn: string, lib: LoadLibrary): Promise<{ ds: Dataset; records: string[] } | null> {
    const c = await this.catalog();
    const ds = resolveBase(c, dsn);
    if (!ds?.file) return null;
    if (ds.dsorg === "KSDS") {
      const tmp = `tmp/read-${Date.now()}`;
      await this.vsamUtil(lib, "UNLOAD", ds, this.abs(ds.file), this.abs(tmp));
      const b = await this.shell.read(this.rel(tmp));
      await this.shell.remove(this.rel(tmp));
      return { ds, records: splitRecords(b ?? Buffer.alloc(0), ds.lrecl ?? 0) };
    }
    const b = await this.shell.read(this.rel(ds.file));
    return { ds, records: splitRecords(b ?? Buffer.alloc(0), ds.lrecl ?? 0) };
  }

  /** SHA-256 of every cataloged data set file: the "production untouched" evidence. */
  async fingerprint(): Promise<Record<string, string>> {
    const c = await this.catalog();
    const out: Record<string, string> = {};
    const files = Object.values(c.datasets).filter((d) => d.file && d.dsorg !== "PO");
    if (this.shell.hashFiles) {
      const h = await this.shell.hashFiles(files.map((d) => this.rel(d.file!)));
      for (const d of files) out[d.dsn] = h[this.rel(d.file!)] ?? "missing";
      return out;
    }
    for (const d of files) out[d.dsn] = (await this.shell.sha256(this.rel(d.file!))) ?? "missing";
    return out;
  }

  private async vsamUtil(lib: LoadLibrary, mode: "LOAD" | "UNLOAD", ds: Dataset, idxAbs: string, seqAbs: string) {
    const keys = ds.keys ?? { len: 1, off: 0 };
    const aix = (ds.aix ?? []).map((a) => ({ keys: a.keys, unique: a.unique }));
    const name = vsamUtilName(ds.lrecl ?? 80, keys, aix);
    const exe = `${lib.dir}/util/${name}`;
    if (!(await this.shell.exists(exe))) {
      await this.shell.write(`${lib.dir}/util/${name}.cbl`, vsamUtilSource(ds.lrecl ?? 80, keys, aix));
      const r = await this.shell.exec("cobc", ["-x", "-o", name, `${name}.cbl`], { cwd: `${lib.dir}/util` });
      if (r.code !== 0) throw new Error(`access-method utility build failed: ${r.stderr}`);
    }
    if (mode === "LOAD" && !(await this.shell.exists(seqAbs.replace(`${this.shell.root}/`, "")))) await this.shell.write(seqAbs.replace(`${this.shell.root}/`, ""), "");
    await this.shell.mkdir(this.rel("tmp"));
    const r = await this.shell.exec(`${this.shell.root}/${exe}`, [], { env: { ZMODE: mode, DD_ZSEQ: seqAbs, DD_ZIDX: idxAbs } });
    const m = r.stdout.match(/ZSIM-COUNTS (\d+) (\d+) (\d+)/);
    // never fail silently: an unreadable data set must not look like an empty one
    if (r.code !== 0 || !m) throw new Error(`access method ${mode} failed for ${ds.dsn}: ${(r.stdout + r.stderr).trim().slice(0, 300)}`);
    return { ok: true, read: +m[1], written: +m[2], dups: +m[3], log: r.stdout + r.stderr };
  }

  // -------------------------------------------------------------------------
  // Job submission
  // -------------------------------------------------------------------------

  async submit(jcl: string, lib: LoadLibrary, opts: { owner?: string } = {}): Promise<JobResult> {
    const started = Date.now();
    const cat = await this.catalog();
    cat.jobCounter += 1;
    const jobid = `JOB${String(cat.jobCounter).padStart(5, "0")}`;
    await this.saveCatalog(cat);
    const parsed = parseJcl(jcl);
    // procedures come from any cataloged PDS (JCLLIB / PROCLIB) holding a member of that name
    const libs = Object.values(cat.datasets).filter((d) => d.dsorg === "PO");
    const procs: Record<string, string> = {};
    for (const st of parsed.steps) if (st.proc) for (const l of libs) {
      const t = await this.member(l.dsn, st.proc);
      if (t) { procs[st.proc] = t; break; }
    }
    const job = expandProcs(parsed, (n) => procs[n], { SYSUID: opts.owner ?? "ZSIMUSR" });
    const spoolDir = `spool/${jobid}`;
    await this.shell.mkdir(this.rel(spoolDir));

    const msglg: string[] = [];
    const sysmsg: string[] = [];
    const spool: SpoolFile[] = [];
    const steps: StepResult[] = [];
    const actions: DatasetAction[] = [];
    const newGens = new Map<string, string>();
    const temps = new Map<string, string>();
    const owner = opts.owner ?? "ZSIMUSR";
    const log = (s: string) => msglg.push(`${hhmmss()} ${jobid}  ${s}`);

    msglg.push(`                    J E S 2  J O B  L O G  --  S Y S T E M  Z S I M  --  R E G I O N  ${this.name}`);
    msglg.push(`${hhmmss()} ${jobid} ---- ${new Date().toDateString().toUpperCase()} ----`);
    log(`$HASP373 ${job.name.padEnd(8)} STARTED - INIT 1    - CLASS ${job.params.CLASS ?? "A"} - SYS ZSIM`);
    log(`IEF403I ${job.name.padEnd(8)} - STARTED - TIME=${hhmmss()}`);

    let jclError = job.errors.length > 0;
    for (const e of job.errors) sysmsg.push(`IEFC452I ${job.name} - JOB NOT RUN - JCL ERROR: ${e}`);
    let abended = false;

    for (const step of job.steps) {
      if (jclError) break;
      const pgm = (step.pgm ?? step.proc ?? "").toUpperCase();
      const skip = shouldSkip(step, steps, abended);
      if (skip) {
        steps.push({ name: step.name, program: pgm, completion: "FLUSHED", rc: null, ms: 0, executed: false, reason: skip });
        sysmsg.push(`IEF272I ${job.name} ${step.name} - STEP WAS NOT EXECUTED.`);
        continue;
      }
      if (step.proc) {
        steps.push({ name: step.name, program: pgm, completion: "JCL ERROR", rc: null, ms: 0, executed: false, reason: `cataloged procedure ${step.proc} not available in this region` });
        sysmsg.push(`IEFC612I PROCEDURE ${step.proc} WAS NOT FOUND`);
        jclError = true;
        break;
      }

      const t0 = Date.now();
      const stepDir = `${spoolDir}/${step.name}`;
      await this.shell.mkdir(this.rel(stepDir));

      // ---- allocation
      const alloc = await this.allocate(step, cat, newGens, temps, stepDir, lib);
      if (alloc.error) {
        sysmsg.push(`IEF212I ${job.name} ${step.name} ${alloc.error}`);
        sysmsg.push(`IEF272I ${job.name} ${step.name} - STEP WAS NOT EXECUTED.`);
        steps.push({ name: step.name, program: pgm, completion: "JCL ERROR", rc: null, ms: Date.now() - t0, executed: false, reason: alloc.error });
        jclError = true;
        break;
      }

      // ---- execute
      let rc: number | null = 0;
      let abend: string | undefined;
      const out: { dd: string; text: string }[] = [];
      try {
        if (pgm === "IEFBR14") rc = 0;
        else if (pgm === "IDCAMS") ({ rc } = await this.idcams(step, alloc.dds, cat, lib, out));
        else if (pgm === "IEBGENER") ({ rc } = await this.iebgener(alloc.dds, out));
        else if (pgm === "SORT" || pgm === "ICEMAN" || pgm === "SYNCSORT") ({ rc } = await this.sort(alloc.dds, out));
        else if (pgm === "SDSF") {
          // SDSF batch is used by CardDemo to open/close CICS files around batch windows.
          // There is no CICS region in the simulator, so the commands are logged and skipped.
          rc = 0;
          out.push({ dd: "ISFOUT", text: `ZSIM: no CICS region in this simulator; operator commands skipped:\n${alloc.dds.ISFIN?.instream ?? ""}` });
        }
        else if (lib.programs[pgm]?.ok) {
          const r = await this.runProgram(pgm, step.parm ?? "", alloc.dds, lib, stepDir);
          rc = r.rc; abend = r.abend;
          if (r.sysout) out.push({ dd: "SYSOUT", text: r.sysout });
          if (r.syserr) out.push({ dd: "SYSERR", text: r.syserr });
        } else {
          abend = "S806";
          out.push({ dd: "SYSOUT", text: `CSV003I REQUESTED MODULE ${pgm} NOT FOUND${lib.programs[pgm] ? " (module failed to compile)" : ""}\n` });
        }
      } catch (e) {
        abend = "S0C4";
        out.push({ dd: "SYSOUT", text: `ZSIM internal error: ${(e as Error).message}\n` });
      }

      // collect SYSOUT-class DDs written by the program as files
      for (const [dd, a] of Object.entries(alloc.dds)) {
        if (!a.sysoutFile) continue;
        const b = await this.shell.read(this.rel(a.sysoutFile));
        if (b && b.length) out.push({ dd, text: a.lrecl ? splitRecords(b, a.lrecl).map((r) => r.trimEnd()).join("\n") + "\n" : b.toString("latin1") });
      }
      for (const o of out) spool.push({ id: 0, ddname: o.dd, stepname: step.name, text: o.text, records: o.text.split("\n").filter(Boolean).length });

      // ---- disposition
      const failed = Boolean(abend);
      await this.dispose(step, alloc.dds, cat, failed, actions, sysmsg, job.name);

      const completion = abend ? (abend.startsWith("U") ? `ABENDU${abend.slice(1)}` : `ABEND ${abend}`) : `CC ${String(rc ?? 0).padStart(4, "0")}`;
      if (abend) {
        abended = true;
        sysmsg.push(`IEF450I ${job.name} ${step.name} - ABEND=${abend.startsWith("U") ? `S000 U${abend.slice(1)}` : `${abend} U0000`} REASON=00000000`);
      } else {
        sysmsg.push(`IEF142I ${job.name} ${step.name} - STEP WAS EXECUTED - COND CODE ${String(rc ?? 0).padStart(4, "0")}`);
      }
      log(`-${step.name.padEnd(8)} ${pgm.padEnd(8)} ${abend ? `ABEND=${abend}` : `RC=${String(rc ?? 0).padStart(4, "0")}`}  ${((Date.now() - t0) / 1000).toFixed(2)}s`);
      steps.push({ name: step.name, program: pgm, completion, rc: abend ? null : rc, abend, ms: Date.now() - t0, executed: true });
    }

    // job end: catalog new GDG generations
    await this.saveCatalog(cat);
    const executed = steps.filter((s) => s.executed);
    const retcode = jclError ? "JCL ERROR"
      : steps.find((s) => s.abend)?.completion
      ?? `CC ${String(Math.max(0, ...executed.map((s) => s.rc ?? 0))).padStart(4, "0")}`;
    log(`IEF404I ${job.name.padEnd(8)} - ENDED - TIME=${hhmmss()}`);
    log(`$HASP395 ${job.name.padEnd(8)} ENDED - ${retcode === "JCL ERROR" ? "JCL ERROR" : `RC=${retcode.replace(/^CC /, "")}`}`);

    const head: SpoolFile[] = [
      { id: 1, ddname: "JESMSGLG", stepname: "JES2", text: msglg.join("\n") + "\n", records: msglg.length },
      { id: 2, ddname: "JESJCL", stepname: "JES2", text: jcl.split("\n").map((l, i) => `${String(i + 1).padStart(6)} ${l}`).join("\n") + "\n", records: jcl.split("\n").length },
      { id: 3, ddname: "JESYSMSG", stepname: "JES2", text: sysmsg.join("\n") + "\n", records: sysmsg.length },
    ];
    const all = [...head, ...spool.map((s, i) => ({ ...s, id: 100 + i }))];
    const result: JobResult = {
      jobid, jobname: job.name, region: this.name, owner, status: "OUTPUT", retcode,
      submitted: new Date(started).toISOString(), ended: new Date().toISOString(), ms: Date.now() - started,
      steps, spool: all, datasets: actions,
    };
    await this.shell.write(this.rel(`${spoolDir}/job.json`), JSON.stringify(result));
    return result;
  }

  // -------------------------------------------------------------------------

  private async allocate(step: Step, cat: Catalog, newGens: Map<string, string>, temps: Map<string, string>, stepDir: string, lib: LoadLibrary) {
    type Alloc = { dd: DDStatement; dsn?: string; file?: string; abs?: string; isNew?: boolean; sysoutFile?: string; lrecl?: number; instream?: string; ds?: Dataset };
    const dds: Record<string, Alloc> = {};
    for (const dd of step.dds) {
      if (SKIP_DD.has(dd.ddname)) continue;
      const a: Alloc = { dd };
      if (dd.dummy) { a.abs = "/dev/null"; dds[dd.ddname] = a; continue; }
      if (dd.instream !== undefined) {
        a.instream = dd.instream;
        a.file = `${stepDir}/${dd.ddname}.instream`;
        await this.shell.write(this.rel(a.file), toFixed(dd.instream, dd.lrecl ?? 80));
        a.abs = this.abs(a.file); a.lrecl = 80;
        dds[dd.ddname] = a; continue;
      }
      if (dd.sysout !== undefined) {
        a.sysoutFile = `${stepDir}/${dd.ddname}.sysout`;
        a.abs = this.abs(a.sysoutFile); a.lrecl = dd.lrecl;
        dds[dd.ddname] = a; continue;
      }
      if (!dd.dsn) { a.abs = "/dev/null"; dds[dd.ddname] = a; continue; }

      // temporary data sets (&&TEMP) live for the job
      if (dd.temp) {
        const t = temps.get(dd.dsn) ?? `${stepDir}/../tmp.${dd.dsn.slice(2)}`;
        temps.set(dd.dsn, t);
        a.file = t; a.abs = this.abs(t); a.dsn = dd.dsn; a.lrecl = dd.lrecl;
        dds[dd.ddname] = a; continue;
      }
      let dsn = dd.dsn;
      if (dd.gdg !== undefined) {
        if (!cat.datasets[dsn]) {
          if (dd.gdg > 0) cat.datasets[dsn] = { dsn, dsorg: "GDG", gdg: { limit: 255, generations: [] }, created: new Date().toISOString() };
          else return { dds, error: `${dd.ddname} - GDG BASE ${dsn} NOT FOUND` };
        }
        const g = gdgGeneration(cat, dsn, dd.gdg, newGens);
        if (!g) return { dds, error: `${dd.ddname} - GENERATION ${dsn}(${dd.gdg}) NOT FOUND` };
        dsn = g.dsn;
        a.isNew = g.isNew && !cat.datasets[dsn];
      }
      // PDS member: DSN=LIB(MEMBER)
      const mem = dsn.match(/^(.+)\(([A-Z#@$][A-Z0-9#@$]{0,7})\)$/);
      if (mem) {
        const lib0 = cat.datasets[mem[1]];
        const text = lib0?.dsorg === "PO" ? await this.member(mem[1], mem[2]) : undefined;
        if (text === undefined) return { dds, error: `${dd.ddname} - MEMBER ${mem[2]} NOT FOUND IN ${mem[1]}` };
        a.dsn = dsn; a.instream = text; a.file = `${fileFor(mem[1])}/${mem[2]}`; a.abs = this.abs(a.file); a.lrecl = 80;
        dds[dd.ddname] = a; continue;
      }
      a.dsn = dsn;
      const existing = resolveBase(cat, dsn);
      // DISP=MOD on a data set that doesn't exist allocates it as NEW (the "delete if exists" idiom)
      if (dd.disp.status === "MOD" && !existing) a.isNew = true;
      if (dd.disp.status === "NEW" || a.isNew) {
        if (existing && !a.isNew) return { dds, error: `${dd.ddname} - DUPLICATE NAME ON DIRECT ACCESS VOLUME ${dsn}` };
        a.isNew = true;
        a.file = fileFor(dsn); a.abs = this.abs(a.file); a.lrecl = dd.lrecl;
        await this.shell.write(this.rel(a.file), "");
      } else {
        if (!existing?.file) return { dds, error: `${dd.ddname} - DATA SET ${dsn} NOT FOUND` };
        a.ds = existing; a.file = existing.file; a.abs = this.abs(existing.file); a.lrecl = existing.lrecl;
        if (dd.concat.length) {
          // concatenated input: build one combined file
          const parts = [await this.shell.read(this.rel(existing.file))];
          for (const c of dd.concat) {
            const cds = c.dsn ? resolveBase(cat, c.gdg !== undefined ? gdgGeneration(cat, c.dsn, c.gdg, newGens)?.dsn ?? c.dsn : c.dsn) : undefined;
            if (!cds?.file) return { dds, error: `${dd.ddname} - CONCATENATED DATA SET ${c.dsn} NOT FOUND` };
            parts.push(await this.shell.read(this.rel(cds.file)));
          }
          a.file = `${stepDir}/${dd.ddname}.concat`;
          await this.shell.write(this.rel(a.file), Buffer.concat(parts.filter(Boolean) as Buffer[]));
          a.abs = this.abs(a.file);
        }
      }
      dds[dd.ddname] = a;
    }
    void lib;
    return { dds, error: undefined as string | undefined };
  }

  private async dispose(step: Step, dds: Record<string, { dd: DDStatement; dsn?: string; file?: string; isNew?: boolean; lrecl?: number }>, cat: Catalog, failed: boolean, actions: DatasetAction[], sysmsg: string[], jobname: string) {
    for (const [ddname, a] of Object.entries(dds)) {
      if (!a.dsn || a.dd.temp) continue;
      const disp = failed ? a.dd.disp.abnormal : a.dd.disp.normal;
      if (a.isNew) {
        if (disp === "CATLG" || disp === "KEEP" || disp === "PASS") {
          const base = a.dd.gdg !== undefined ? a.dd.dsn! : undefined;
          cat.datasets[a.dsn] = { dsn: a.dsn, dsorg: "PS", recfm: a.dd.recfm ?? "FB", lrecl: a.lrecl ?? a.dd.lrecl, file: a.file, created: new Date().toISOString() };
          if (base) for (const old of addGeneration(cat, base, a.dsn)) {
            const od = cat.datasets[old]; if (od?.file) await this.shell.remove(this.rel(od.file));
            delete cat.datasets[old];
            actions.push({ step: step.name, ddname, dsn: old, action: "ROLLED OFF" });
          }
          actions.push({ step: step.name, ddname, dsn: a.dsn, action: "CATALOGED" });
          sysmsg.push(`IEF285I   ${a.dsn.padEnd(44)} CATALOGED`);
        } else {
          if (a.file) await this.shell.remove(this.rel(a.file));
          actions.push({ step: step.name, ddname, dsn: a.dsn, action: "DELETED" });
          sysmsg.push(`IEF285I   ${a.dsn.padEnd(44)} DELETED`);
        }
      } else {
        const written = a.dd.disp.status === "OLD" || a.dd.disp.status === "MOD";
        if (disp === "DELETE" && a.dd.disp.status !== "SHR") {
          if (a.file) await this.shell.remove(this.rel(a.file));
          delete cat.datasets[a.dsn];
          actions.push({ step: step.name, ddname, dsn: a.dsn, action: "DELETED" });
          sysmsg.push(`IEF285I   ${a.dsn.padEnd(44)} DELETED`);
        } else {
          actions.push({ step: step.name, ddname, dsn: a.dsn, action: written ? "WRITTEN" : "READ" });
          sysmsg.push(`IEF285I   ${a.dsn.padEnd(44)} KEPT`);
        }
      }
    }
    void jobname;
  }

  private async runProgram(pgm: string, parm: string, dds: Record<string, { abs?: string }>, lib: LoadLibrary, stepDir: string) {
    const env: Record<string, string> = {
      COB_LIBRARY_PATH: `${this.shell.root}/${lib.dir}`,
      ZSIM_PGM: pgm,
      ZSIM_PARM: parm,
      ZSIM_PARMLEN: String(parm.length),
      COB_SET_TRACE: "N",
      ...(this.clock ? { COB_CURRENT_DATE: this.clock } : {}),
    };
    for (const [dd, a] of Object.entries(dds)) if (a.abs) { env[`DD_${dd}`] = a.abs; }
    const r = await this.shell.exec(`${this.shell.root}/${lib.dir}/zsimdrv`, [], { cwd: this.rel(stepDir), env, timeoutMs: 120_000 });
    const all = r.stdout + r.stderr;
    const u = all.match(/ZSIM-ABEND U(\d{4})/);
    let abend: string | undefined;
    if (u) abend = `U${u[1]}`;
    else if (/ZSIM-NOTFOUND|module '[^']+' not found/.test(all)) abend = "S806"; // module not in load library (e.g. assembler routine)
    else if (r.code === null) abend = "S322"; // time limit exceeded
    else if (/libcob: error/i.test(all) || (r.code !== 0 && r.code !== null && r.code > 200)) abend = "U4038"; // LE severe condition
    return { rc: abend ? null : r.code ?? 0, abend, sysout: r.stdout, syserr: r.stderr };
  }

  // ---- utilities ----------------------------------------------------------

  private async idcams(step: Step, dds: Record<string, { dd: DDStatement; abs?: string; file?: string; instream?: string; ds?: Dataset; dsn?: string; lrecl?: number }>, cat: Catalog, lib: LoadLibrary, out: { dd: string; text: string }[]) {
    const sysin = dds.SYSIN?.instream ?? "";
    const print: string[] = [];
    let maxcc = 0, lastcc = 0;
    const now = () => new Date().toISOString();
    const dsOf = (ddOrDsn: { dd?: string; dsn?: string }) => {
      if (ddOrDsn.dd) { const a = dds[ddOrDsn.dd]; return a?.dsn ? resolveBase(cat, a.dsn) ?? (a.file ? { dsn: a.dsn, dsorg: "PS", file: a.file, lrecl: a.lrecl, created: now() } as Dataset : undefined) : undefined; }
      return ddOrDsn.dsn ? resolveBase(cat, ddOrDsn.dsn) : undefined;
    };

    for (const cmd of parseIdcams(sysin)) {
      print.push(`  ${cmd.text}`);
      let cc = 0;
      const p = cmd.params;
      try {
        if (cmd.verb === "IF" || cmd.verb === "SET") {
          const m = cmd.text.match(/IF\s+(LASTCC|MAXCC)\s*(EQ|NE|GT|GE|LT|LE|=|>|<)\s*(\d+)\s+THEN\s+SET\s+MAXCC\s*=\s*(\d+)/i) ?? cmd.text.match(/^()SET\s+MAXCC\s*=\s*(\d+)/i);
          if (m && m[1]) {
            const v = m[1].toUpperCase() === "LASTCC" ? lastcc : maxcc;
            const n = Number(m[3]);
            const ok = { EQ: v === n, "=": v === n, NE: v !== n, GT: v > n, ">": v > n, GE: v >= n, LT: v < n, "<": v < n, LE: v <= n }[m[2].toUpperCase() as "EQ"];
            if (ok) maxcc = Number(m[4]);
          } else if (m) maxcc = Number(m[2]);
          continue;
        }
        if (cmd.verb === "DELETE") {
          const name = cmd.text.split(/\s+/)[1];
          const d = cat.datasets[name];
          if (!d) { print.push(`IDC3012I ENTRY ${name} NOT FOUND`); cc = 8; }
          else {
            const victims = [d, ...Object.values(cat.datasets).filter((x) => x.relate === name || (d.gdg?.generations ?? []).includes(x.dsn))];
            for (const v of victims) { if (v.file) await this.shell.remove(this.rel(v.file)); delete cat.datasets[v.dsn]; print.push(`IDC0550I ENTRY (${v.dsorg === "KSDS" ? "C" : "A"}) ${v.dsn} DELETED`); }
            for (const b of Object.values(cat.datasets)) if (b.aix) b.aix = b.aix.filter((x) => x.dsn !== name);
          }
        } else if (cmd.verb === "DEFINE") {
          const type = p.TYPE;
          const name = p.NAME;
          if (!name) { print.push("IDC3203I ITEM 'NAME' DOES NOT ADHERE TO RESTRICTIONS"); cc = 12; }
          else if (cat.datasets[name]) { print.push(`IDC3013I DUPLICATE DATA SET NAME ${name}`); cc = 12; }
          else if (type === "CLUSTER") {
            const indexed = !cmd.flags.includes("NONINDEXED") && !cmd.flags.includes("NUMBERED") && !cmd.flags.includes("LINEAR");
            const [, max] = nums(p.RECORDSIZE ?? p["DATA.RECORDSIZE"]);
            const [klen, koff] = nums(p.KEYS ?? p["DATA.KEYS"]);
            const d: Dataset = { dsn: name, dsorg: indexed ? "KSDS" : cmd.flags.includes("NUMBERED") ? "RRDS" : "ESDS", recfm: "F", lrecl: max ?? 80, file: fileFor(name), created: now() };
            if (indexed) {
              d.keys = { len: klen ?? 1, off: koff ?? 0 };
              await this.vsamUtil(lib, "LOAD", d, this.abs(d.file!), this.abs(`tmp/empty`));
            } else await this.shell.write(this.rel(d.file!), "");
            cat.datasets[name] = d;
            print.push(`IDC0508I DATA ALLOCATION STATUS FOR VOLUME ZSIM01 IS 0`);
          } else if (type === "ALTERNATEINDEX") {
            const base = cat.datasets[p.RELATE];
            if (!base || base.dsorg !== "KSDS") { print.push(`IDC3012I ENTRY ${p.RELATE} NOT FOUND`); cc = 8; }
            else {
              const [klen, koff] = nums(p.KEYS);
              const unique = cmd.flags.includes("UNIQUEKEY") && !cmd.flags.includes("NONUNIQUEKEY");
              base.aix = [...(base.aix ?? []), { dsn: name, keys: { len: klen, off: koff }, unique }];
              cat.datasets[name] = { dsn: name, dsorg: "AIX", relate: base.dsn, keys: { len: klen, off: koff }, created: now() };
            }
          } else if (type === "PATH") {
            cat.datasets[name] = { dsn: name, dsorg: "PATH", relate: p.PATHENTRY, created: now() };
          } else if (type === "GENERATIONDATAGROUP") {
            cat.datasets[name] = { dsn: name, dsorg: "GDG", gdg: { limit: nums(p.LIMIT)[0] ?? 255, generations: [] }, created: now() };
          } else { print.push(`IDC3211I KEYWORD ${type} IS IMPROPER`); cc = 12; }
        } else if (cmd.verb === "BLDINDEX") {
          // rebuild the base cluster so its alternate keys are physically present
          const aixName = p.OUTDATASET ?? (p.OUTFILE && dds[p.OUTFILE]?.dsn);
          const aix = aixName ? cat.datasets[aixName] : undefined;
          const base = aix?.relate ? cat.datasets[aix.relate] : undefined;
          if (!base?.file) { print.push(`IDC3012I ENTRY ${aixName} NOT FOUND`); cc = 8; }
          else {
            const tmp = this.abs(`tmp/bld-${Date.now()}`);
            const oldAix = base.aix; base.aix = [];
            await this.vsamUtil(lib, "UNLOAD", base, this.abs(base.file), tmp);
            base.aix = oldAix;
            await this.shell.remove(this.rel(base.file));
            const r = await this.vsamUtil(lib, "LOAD", base, this.abs(base.file), tmp);
            print.push(`IDC0652I ${aixName} SUCCESSFULLY BUILT (${r.written} RECORDS)`);
          }
        } else if (cmd.verb === "REPRO") {
          const src = dsOf(p.INFILE ? { dd: p.INFILE } : { dsn: p.INDATASET });
          const tgt = dsOf(p.OUTFILE ? { dd: p.OUTFILE } : { dsn: p.OUTDATASET });
          if (!src?.file || !tgt?.file) { print.push(`IDC3300I ERROR OPENING ${!src ? p.INFILE ?? p.INDATASET : p.OUTFILE ?? p.OUTDATASET}`); cc = 12; }
          else {
            const r = await this.copyData(src, tgt, lib);
            print.push(`IDC0005I NUMBER OF RECORDS PROCESSED WAS ${r.written}`);
            if (r.dups) { print.push(`IDC3314I RECORD OUT OF SEQUENCE OR DUPLICATE KEY (${r.dups} RECORDS)`); cc = 8; }
          }
        } else if (cmd.verb === "PRINT") {
          const src = dsOf(p.INFILE ? { dd: p.INFILE } : { dsn: p.INDATASET });
          if (!src?.file) { print.push(`IDC3300I ERROR OPENING ${p.INFILE ?? p.INDATASET}`); cc = 12; }
          else {
            const recs = (await this.recordsOf(src, lib)).slice(0, nums(p.COUNT)[0] ?? Infinity);
            print.push(`LISTING OF DATA SET -${src.dsn}`);
            recs.forEach((r) => print.push(r.trimEnd()));
            print.push(`IDC0005I NUMBER OF RECORDS PROCESSED WAS ${recs.length}`);
          }
        } else if (cmd.verb === "LISTCAT") {
          const pat = p.ENTRIES ?? p.LEVEL ?? "";
          for (const d of Object.values(cat.datasets).filter((x) => x.dsn.startsWith(pat)))
            print.push(`${d.dsorg.padEnd(8)} ------- ${d.dsn}${d.keys ? `  KEYS(${d.keys.len} ${d.keys.off})` : ""}${d.lrecl ? `  LRECL ${d.lrecl}` : ""}`);
        } else {
          print.push(`IDC3211I KEYWORD ${cmd.verb} IS NOT SUPPORTED IN THIS SIMULATOR`); cc = 12;
        }
      } catch (e) {
        print.push(`IDC3351I ** VSAM I/O RETURN CODE IS 8 - ${(e as Error).message.slice(0, 200)}`); cc = 12;
      }
      lastcc = cc; maxcc = Math.max(maxcc, cc);
      print.push(`IDC0001I FUNCTION COMPLETED, HIGHEST CONDITION CODE WAS ${cc}`, "");
    }
    print.push(`IDC0002I IDCAMS PROCESSING COMPLETE. MAXIMUM CONDITION CODE WAS ${maxcc}`);
    out.push({ dd: "SYSPRINT", text: print.join("\n") + "\n" });
    void step;
    return { rc: maxcc };
  }

  private async recordsOf(ds: Dataset, lib: LoadLibrary): Promise<string[]> {
    if (ds.dsorg === "KSDS") {
      const tmp = `tmp/rd-${Date.now()}`;
      await this.vsamUtil(lib, "UNLOAD", ds, this.abs(ds.file!), this.abs(tmp));
      const b = await this.shell.read(this.rel(tmp)); await this.shell.remove(this.rel(tmp));
      return splitRecords(b ?? Buffer.alloc(0), ds.lrecl ?? 0);
    }
    const b = await this.shell.read(this.rel(ds.file!));
    return splitRecords(b ?? Buffer.alloc(0), ds.lrecl ?? 0);
  }

  private async copyData(src: Dataset, tgt: Dataset, lib: LoadLibrary) {
    let recs = await this.recordsOf(src, lib);
    const lrecl = tgt.lrecl ?? src.lrecl ?? 80;
    recs = recs.map((r) => r.slice(0, lrecl).padEnd(lrecl, " "));
    if (tgt.dsorg === "KSDS") {
      const tmp = `tmp/cp-${Date.now()}`;
      await this.shell.write(this.rel(tmp), joinRecords(recs, lrecl));
      const r = await this.vsamUtil(lib, "LOAD", tgt, this.abs(tgt.file!), this.abs(tmp));
      await this.shell.remove(this.rel(tmp));
      return { written: r.written, dups: r.dups };
    }
    await this.shell.write(this.rel(tgt.file!), joinRecords(recs, lrecl));
    if (!tgt.lrecl) tgt.lrecl = lrecl;
    return { written: recs.length, dups: 0 };
  }

  private async iebgener(dds: Record<string, { file?: string; abs?: string; ds?: Dataset; lrecl?: number; instream?: string; dd: DDStatement }>, out: { dd: string; text: string }[]) {
    const ut1 = dds.SYSUT1, ut2 = dds.SYSUT2;
    if (!ut1 || !ut2?.file) { out.push({ dd: "SYSPRINT", text: "IEB311I CONFLICTING DCB PARAMETERS / MISSING SYSUT1 OR SYSUT2\n" }); return { rc: 12 }; }
    const inL = ut1.lrecl ?? ut1.ds?.lrecl ?? 80;
    const outL = ut2.dd.lrecl ?? ut2.lrecl ?? inL;
    const recs = ut1.instream !== undefined
      ? ut1.instream.replace(/\n$/, "").split("\n")
      : splitRecords((await this.shell.read(this.rel(ut1.file!))) ?? Buffer.alloc(0), inL);
    await this.shell.write(this.rel(ut2.file), joinRecords(recs, outL));
    ut2.lrecl = outL;
    out.push({ dd: "SYSPRINT", text: `DATA SET UTILITY - GENERATE\nIEB147I END OF JOB - 0 WAS HIGHEST SEVERITY CODE\n${recs.length} RECORDS COPIED\n` });
    return { rc: 0 };
  }

  private async sort(dds: Record<string, { file?: string; ds?: Dataset; lrecl?: number; instream?: string; dd: DDStatement }>, out: { dd: string; text: string }[]) {
    const inp = dds.SORTIN, o = dds.SORTOUT;
    if (!inp?.file || !o?.file) { out.push({ dd: "SYSOUT", text: "ICE056A 0 SORTIN OR SORTOUT NOT DEFINED\n" }); return { rc: 16 }; }
    const lrecl = inp.ds?.lrecl ?? inp.lrecl ?? 80;
    const recs = splitRecords((await this.shell.read(this.rel(inp.file))) ?? Buffer.alloc(0), lrecl);
    const r = runSort(recs, dds.SYSIN?.instream ?? "", dds.SYMNAMES?.instream);
    const outL = o.dd.lrecl ?? (r.records[0]?.length || lrecl);
    await this.shell.write(this.rel(o.file), joinRecords(r.records, outL));
    o.lrecl = outL;
    out.push({ dd: "SYSOUT", text: ["ICE000I 1 - CONTROL STATEMENTS FOR ZSIM SORT", ...r.messages, `ICE052I ${r.rc ? "3 END OF SORT WITH ERRORS" : "0 END OF DFSORT"}`].join("\n") + "\n" });
    return { rc: r.rc };
  }
}

/** Follow PATH → AIX → base cluster. */
export function resolveBase(cat: Catalog, dsn: string): Dataset | undefined {
  let d: Dataset | undefined = cat.datasets[dsn];
  for (let i = 0; d && (d.dsorg === "PATH" || d.dsorg === "AIX") && i < 3; i++) d = d.relate ? cat.datasets[d.relate] : undefined;
  return d;
}

function shouldSkip(step: Step, prior: StepResult[], abended: boolean): string | null {
  const c = step.cond;
  if (c === "EVEN") return null;
  if (c === "ONLY") return abended ? null : "COND=ONLY and no prior abend";
  if (abended) return "a previous step abended";
  if (!c) return null;
  for (const t of c) {
    const targets = t.step ? prior.filter((s) => s.name === t.step) : prior.filter((s) => s.executed);
    for (const s of targets) {
      const rc = s.rc ?? 0;
      const hit = { GT: t.code > rc, GE: t.code >= rc, EQ: t.code === rc, NE: t.code !== rc, LT: t.code < rc, LE: t.code <= rc }[t.op as "GT"];
      if (hit) return `COND=(${t.code},${t.op}${t.step ? `,${t.step}` : ""}) satisfied by ${s.name} RC=${rc}`;
    }
  }
  return null;
}

export type { Keys };
