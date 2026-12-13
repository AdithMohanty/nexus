import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { VersionResult } from "../types";
import type { Executor, ProgressEvent, VersionJob } from "./types";

/** Runs GnuCOBOL (`cobc`) on this machine. Used for tests and the CLI. */

type ExecOut = { code: number | null; stdout: string; stderr: string };

function run(cmd: string, args: string[], cwd: string, timeoutMs: number): Promise<ExecOut> {
  return new Promise((resolve) => {
    execFile(cmd, args, { cwd, timeout: timeoutMs, maxBuffer: 10 * 1024 * 1024 }, (err, stdout, stderr) => {
      const code = err ? (typeof (err as NodeJS.ErrnoException).code === "number" ? Number((err as NodeJS.ErrnoException).code) : 1) : 0;
      resolve({ code: err && (err as { killed?: boolean }).killed ? null : code, stdout: String(stdout), stderr: String(stderr) });
    });
  });
}

export const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");

export function splitOutput(text: string): string[] {
  const lines = text.replace(/\r/g, "").split("\n");
  if (lines.at(-1) === "") lines.pop();
  return lines;
}

export function localExecutor(opts: { cobc?: string; timeoutMs?: number } = {}): Executor {
  const cobc = opts.cobc ?? "cobc";
  const timeoutMs = opts.timeoutMs ?? 30_000;
  return {
    name: "local-gnucobol",
    async compilerVersion() {
      const r = await run(cobc, ["--version"], tmpdir(), 10_000);
      return r.stdout.split("\n")[0]?.trim() || "unknown";
    },
    async run(job: VersionJob, onEvent?: (e: ProgressEvent) => void): Promise<VersionResult> {
      const dir = await mkdtemp(join(tmpdir(), `cobol-${job.label}-`));
      try {
        await writeFile(join(dir, "prog.cbl"), job.source);
        await writeFile(join(dir, job.inputFile), job.input);
        const t0 = Date.now();
        const c = await run(cobc, [...job.flags, "-o", "prog", "prog.cbl"], dir, 60_000);
        const compiled = c.code === 0;
        onEvent?.({ type: "compile", label: job.label, ok: compiled, ms: Date.now() - t0 });
        const base = { compileLog: (c.stdout + c.stderr).trim(), sha256: sha256(job.source) };
        if (!compiled) return { ...base, compiled, exitCode: null, stdout: "", stderr: "", output: [], ms: Date.now() - t0 };

        const t1 = Date.now();
        const r = await run(join(dir, "prog"), [], dir, timeoutMs);
        const outText = await readFile(join(dir, job.outputFile), "utf8").catch(() => "");
        const output = splitOutput(outText);
        onEvent?.({ type: "run", label: job.label, exitCode: r.code, ms: Date.now() - t1, lines: output.length });
        return { ...base, compiled, exitCode: r.code, stdout: r.stdout, stderr: r.stderr, output, ms: Date.now() - t0 };
      } finally {
        await rm(dir, { recursive: true, force: true });
      }
    },
  };
}
