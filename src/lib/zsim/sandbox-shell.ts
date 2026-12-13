import { Sandbox } from "@vercel/sandbox";
import type { ExecResult, Shell } from "./shell";

/**
 * Shell backed by a persistent, named Vercel Sandbox: the project's simulated mainframe
 * (catalog, data sets, spool, load libraries) lives on the sandbox filesystem and survives
 * between requests. GnuCOBOL is installed once on first creation (or comes from
 * COBOL_SNAPSHOT_ID when starting from the prepared snapshot).
 */
const ROOT = "/vercel/sandbox/zsim";
const INSTALL = "export DEBIAN_FRONTEND=noninteractive; (command -v cobc >/dev/null) || (apt-get update -qq && (apt-get install -y -qq gnucobol3 || apt-get install -y -qq gnucobol))";

const q = (s: string) => `'${s.replace(/'/g, `'\\''`)}'`;

export class SandboxShell implements Shell {
  readonly kind = "sandbox" as const;
  readonly root = ROOT;
  constructor(private sb: Sandbox) {}
  private abs(p: string) { return p.startsWith("/") ? p : `${ROOT}/${p}`; }

  async exec(cmd: string, args: string[], opts: { cwd?: string; env?: Record<string, string>; timeoutMs?: number } = {}): Promise<ExecResult> {
    const t0 = Date.now();
    const secs = Math.ceil((opts.timeoutMs ?? 120_000) / 1000);
    const r = await this.sb.runCommand({ cmd: "timeout", args: [String(secs), cmd, ...args], cwd: this.abs(opts.cwd ?? "."), env: opts.env });
    const [stdout, stderr] = await Promise.all([r.stdout(), r.stderr()]);
    return { code: r.exitCode === 124 ? null : r.exitCode, stdout, stderr, ms: Date.now() - t0 };
  }
  private async sh(script: string) {
    const r = await this.sb.runCommand("bash", ["-c", script]);
    return { code: r.exitCode, out: await r.stdout() };
  }
  async write(p: string, c: string | Buffer) {
    const a = this.abs(p);
    const tmp = `${a}.${Math.random().toString(36).slice(2)}.tmp`;
    await this.sh(`mkdir -p ${q(a.replace(/\/[^/]*$/, ""))}`);
    await this.sb.writeFiles([{ path: tmp, content: typeof c === "string" ? Buffer.from(c, "latin1") : c }]);
    await this.sh(`mv -f ${q(tmp)} ${q(a)}`);
  }
  async read(p: string) { return this.sb.readFileToBuffer({ path: this.abs(p) }); }
  async exists(p: string) { return (await this.sh(`test -e ${q(this.abs(p))}`)).code === 0; }
  async mkdir(p: string) { await this.sh(`mkdir -p ${q(this.abs(p))}`); }
  async copy(a: string, b: string) { await this.sh(`mkdir -p ${q(this.abs(b).replace(/\/[^/]*$/, ""))} && cp -a ${q(this.abs(a))} ${q(this.abs(b))}`); }
  async remove(p: string) { await this.sh(`rm -rf ${q(this.abs(p))}`); }
  async list(d: string) { const r = await this.sh(`ls -1 ${q(this.abs(d))} 2>/dev/null`); return r.out.split("\n").filter(Boolean); }
  async sha256(p: string) { const r = await this.sh(`sha256sum ${q(this.abs(p))} 2>/dev/null`); return r.out.split(" ")[0] || null; }
  /** One round trip for many files. */
  async hashFiles(paths: string[]): Promise<Record<string, string | null>> {
    if (!paths.length) return {};
    const r = await this.sh(`for f in ${paths.map((p) => q(this.abs(p))).join(" ")}; do if [ -e "$f" ]; then sha256sum "$f"; else echo "- $f"; fi; done`);
    const out: Record<string, string | null> = {};
    const lines = r.out.split("\n").filter(Boolean);
    paths.forEach((p, i) => { const h = lines[i]?.split(/\s+/)[0]; out[p] = h && h !== "-" ? h : null; });
    return out;
  }
}

export async function sandboxShell(): Promise<SandboxShell> {
  const name = process.env.ZSIM_SANDBOX_NAME ?? "zsim-mainframe";
  const snapshotId = process.env.COBOL_SNAPSHOT_ID;
  const base = snapshotId ? { source: { type: "snapshot" as const, snapshotId } } : { image: "vercel/sandbox/ubuntu" };
  const sb = await Sandbox.getOrCreate({
    name,
    persistent: true,
    timeout: 45 * 60_000,
    ...base,
    onCreate: async (s: Sandbox) => {
      const r = await s.runCommand({ cmd: "bash", args: ["-lc", INSTALL], sudo: true });
      if (r.exitCode !== 0) throw new Error(`GnuCOBOL install failed: ${(await r.output("both")).slice(-500)}`);
    },
  } as Parameters<typeof Sandbox.getOrCreate>[0]);
  const check = await sb.runCommand("bash", ["-lc", "command -v cobc"]);
  if (check.exitCode !== 0) {
    const r = await sb.runCommand({ cmd: "bash", args: ["-lc", INSTALL], sudo: true });
    if (r.exitCode !== 0) throw new Error("GnuCOBOL is not available in the sandbox");
  }
  await sb.runCommand("mkdir", ["-p", ROOT]);
  return new SandboxShell(sb);
}
