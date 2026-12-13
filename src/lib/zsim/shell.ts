import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { cp, mkdir, readFile, readdir, rename, rm, stat, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";

/**
 * Minimal filesystem + process interface the simulator runs on.
 * LocalShell: this machine (tests, CLI). SandboxShell (sandbox-shell.ts): a Vercel Sandbox microVM.
 * All paths are relative to the shell's root.
 */
export type ExecResult = { code: number | null; stdout: string; stderr: string; ms: number };

export interface Shell {
  readonly kind: "local" | "sandbox";
  readonly root: string;
  exec(cmd: string, args: string[], opts?: { cwd?: string; env?: Record<string, string>; timeoutMs?: number }): Promise<ExecResult>;
  write(path: string, content: string | Buffer): Promise<void>;
  read(path: string): Promise<Buffer | null>;
  exists(path: string): Promise<boolean>;
  mkdir(path: string): Promise<void>;
  /** copy a file or directory tree */
  copy(from: string, to: string): Promise<void>;
  remove(path: string): Promise<void>;
  list(dir: string): Promise<string[]>;
  sha256(path: string): Promise<string | null>;
  /** optional batched hashing (one round trip on remote shells) */
  hashFiles?(paths: string[]): Promise<Record<string, string | null>>;
}

export class LocalShell implements Shell {
  readonly kind = "local" as const;
  constructor(readonly root: string) {}
  private abs(p: string) { return p.startsWith("/") ? p : join(this.root, p); }

  exec(cmd: string, args: string[], opts: { cwd?: string; env?: Record<string, string>; timeoutMs?: number } = {}): Promise<ExecResult> {
    const t0 = Date.now();
    return new Promise((resolve) => {
      execFile(cmd, args, {
        cwd: this.abs(opts.cwd ?? "."),
        env: { ...process.env, ...opts.env },
        timeout: opts.timeoutMs ?? 120_000,
        maxBuffer: 32 * 1024 * 1024,
      }, (err, stdout, stderr) => {
        const e = err as (NodeJS.ErrnoException & { killed?: boolean; code?: number | string }) | null;
        const code = !e ? 0 : e.killed ? null : typeof e.code === "number" ? e.code : 1;
        resolve({ code, stdout: String(stdout), stderr: String(stderr), ms: Date.now() - t0 });
      });
    });
  }
  /** atomic: readers never see a half-written catalog or job record */
  async write(p: string, c: string | Buffer) {
    const a = this.abs(p);
    await mkdir(dirname(a), { recursive: true });
    const tmp = `${a}.${process.pid}.${Math.random().toString(36).slice(2)}.tmp`;
    await writeFile(tmp, c);
    await rename(tmp, a);
  }
  async read(p: string) { try { return await readFile(this.abs(p)); } catch { return null; } }
  async exists(p: string) { try { await stat(this.abs(p)); return true; } catch { return false; } }
  async mkdir(p: string) { await mkdir(this.abs(p), { recursive: true }); }
  async copy(a: string, b: string) { await mkdir(dirname(this.abs(b)), { recursive: true }); await cp(this.abs(a), this.abs(b), { recursive: true }); }
  async remove(p: string) { await rm(this.abs(p), { recursive: true, force: true }); }
  async list(d: string) { try { return await readdir(this.abs(d)); } catch { return []; } }
  async sha256(p: string) { const b = await this.read(p); return b ? createHash("sha256").update(b).digest("hex") : null; }
}
