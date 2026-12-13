import { Sandbox } from "@vercel/sandbox";
import type { VersionResult } from "../types";
import type { Executor, ProgressEvent, VersionJob } from "./types";
import { sha256, splitOutput } from "./local";

/**
 * Runs GnuCOBOL inside a Vercel Sandbox microVM. One sandbox per verification;
 * both versions run in separate directories on byte-identical input.
 *
 * Fast path: COBOL_SNAPSHOT_ID points at a snapshot with cobc preinstalled
 * (create it with `npm run sandbox:snapshot`). Slow path: boot the managed
 * Ubuntu image and apt-get install GnuCOBOL on the fly.
 */

export const SANDBOX_IMAGE = "vercel/sandbox/ubuntu";
export const INSTALL_SCRIPT =
  "export DEBIAN_FRONTEND=noninteractive; (command -v cobc >/dev/null) || " +
  "(apt-get update -qq && (apt-get install -y -qq gnucobol3 || apt-get install -y -qq gnucobol)) && cobc --version | head -1";

const ROOT = "/vercel/sandbox";

export async function createCobolSandbox(opts: { snapshotId?: string; timeoutMs?: number } = {}): Promise<{ sandbox: Sandbox; installed: boolean }> {
  const timeout = opts.timeoutMs ?? 5 * 60_000;
  const snapshotId = opts.snapshotId ?? process.env.COBOL_SNAPSHOT_ID;
  const sandbox = snapshotId
    ? await Sandbox.create({ source: { type: "snapshot", snapshotId }, timeout })
    : await Sandbox.create({ image: SANDBOX_IMAGE, timeout });
  const check = await sandbox.runCommand("bash", ["-lc", "command -v cobc"]);
  if (check.exitCode === 0) return { sandbox, installed: false };
  const inst = await sandbox.runCommand({ cmd: "bash", args: ["-lc", INSTALL_SCRIPT], sudo: true });
  if (inst.exitCode !== 0) {
    const log = await inst.output("both");
    await sandbox.stop().catch(() => {});
    throw new Error(`GnuCOBOL install failed in Sandbox:\n${log.slice(-2000)}`);
  }
  return { sandbox, installed: true };
}

export function sandboxExecutor(opts: { snapshotId?: string; timeoutMs?: number } = {}): Executor {
  let ready: Promise<Sandbox> | undefined;
  const get = () => (ready ??= createCobolSandbox(opts).then((r) => r.sandbox));

  return {
    name: "vercel-sandbox",
    async compilerVersion() {
      const sb = await get();
      const r = await sb.runCommand("cobc", ["--version"]);
      return (await r.stdout()).split("\n")[0]?.trim() || "unknown";
    },
    async run(job: VersionJob, onEvent?: (e: ProgressEvent) => void): Promise<VersionResult> {
      const sb = await get();
      const dir = `${ROOT}/${job.label}`;
      await sb.mkDir(dir).catch(() => {});
      await sb.writeFiles([
        { path: `${dir}/prog.cbl`, content: Buffer.from(job.source) },
        { path: `${dir}/${job.inputFile}`, content: Buffer.from(job.input) },
      ]);

      const t0 = Date.now();
      const c = await sb.runCommand({ cmd: "cobc", args: [...job.flags, "-o", "prog", "prog.cbl"], cwd: dir });
      const compiled = c.exitCode === 0;
      onEvent?.({ type: "compile", label: job.label, ok: compiled, ms: Date.now() - t0 });
      const base = { compileLog: (await c.output("both")).trim(), sha256: sha256(job.source) };
      if (!compiled) return { ...base, compiled, exitCode: null, stdout: "", stderr: "", output: [], ms: Date.now() - t0 };

      const t1 = Date.now();
      // `timeout` exits 124 on a hang; treated as a crash by the diff engine.
      const r = await sb.runCommand({ cmd: "timeout", args: ["30", "./prog"], cwd: dir });
      const buf = await sb.readFileToBuffer({ path: job.outputFile, cwd: dir });
      const output = splitOutput(buf ? buf.toString("utf8") : "");
      onEvent?.({ type: "run", label: job.label, exitCode: r.exitCode, ms: Date.now() - t1, lines: output.length });
      return {
        ...base, compiled, exitCode: r.exitCode,
        stdout: await r.stdout(), stderr: await r.stderr(),
        output, ms: Date.now() - t0,
      };
    },
    async dispose() {
      if (ready) await (await ready.catch(() => undefined))?.stop().catch(() => {});
    },
  };
}
