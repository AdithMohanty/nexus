import { AGENT_MODEL } from "../agent/agent";
import { droidAvailable, DROID_MODEL_LABEL } from "../droid/runner";

/**
 * What the workbench is running on: which Vercel services are connected and which
 * local fallbacks are in use. Never returns secrets, only whether they are present.
 */
export type PlatformStatus = {
  deployment: { onVercel: boolean; env: string; region: string | null; url: string | null; commit: string | null };
  compute: { mode: "vercel-sandbox" | "local"; sandboxName: string | null; snapshot: boolean; runtime: string };
  gateway: { model: string; auth: "api-key" | "oidc" | "none"; pricing: { inputPerM: number; outputPerM: number } };
  storage: { mode: "vercel-blob" | "local"; access: "private" | "filesystem" };
  droid: { available: boolean; model: string; reason?: string };
};

/** Published AI Gateway list prices (USD per million tokens) for the models we use. */
export const PRICES: Record<string, { inputPerM: number; outputPerM: number }> = {
  "anthropic/claude-haiku-5.5": { inputPerM: 0.1, outputPerM: 0.5 },
  "anthropic/claude-sonnet-5.5": { inputPerM: 2, outputPerM: 10 },
};
export const priceFor = (model: string) => PRICES[model] ?? { inputPerM: 0, outputPerM: 0 };

export async function platformStatus(): Promise<PlatformStatus> {
  const e = process.env;
  const sandbox = e.ZSIM_SHELL === "sandbox";
  const droid = await droidAvailable();
  return {
    deployment: { onVercel: Boolean(e.VERCEL), env: e.VERCEL_ENV ?? "development", region: e.VERCEL_REGION ?? null, url: e.VERCEL_URL ?? null, commit: e.VERCEL_GIT_COMMIT_SHA?.slice(0, 7) ?? null },
    compute: { mode: sandbox ? "vercel-sandbox" : "local", sandboxName: sandbox ? (e.ZSIM_SANDBOX_NAME ?? "zsim-mainframe") : null, snapshot: Boolean(e.COBOL_SNAPSHOT_ID), runtime: `Node.js ${process.versions.node}` },
    gateway: { model: AGENT_MODEL, auth: e.AI_GATEWAY_API_KEY ? "api-key" : e.VERCEL_OIDC_TOKEN || e.VERCEL ? "oidc" : "none", pricing: priceFor(AGENT_MODEL) },
    storage: { mode: e.BLOB_READ_WRITE_TOKEN || e.BLOB_STORE_ID ? "vercel-blob" : "local", access: e.BLOB_READ_WRITE_TOKEN || e.BLOB_STORE_ID ? "private" : "filesystem" },
    droid: { available: droid.ok, model: DROID_MODEL_LABEL, reason: droid.reason },
  };
}

/** Connect to the Vercel Sandbox that hosts the simulated mainframe and check the COBOL toolchain. */
export async function probeSandbox(): Promise<{ ok: boolean; ms: number; detail: string }> {
  const t0 = Date.now();
  try {
    const { sandboxShell } = await import("../zsim/sandbox-shell");
    const sh = await sandboxShell();
    const r = await sh.exec("bash", ["-lc", "cobc --version | head -1; uname -sm; nproc"], { timeoutMs: 30_000 });
    return { ok: r.code === 0, ms: Date.now() - t0, detail: (r.stdout || r.stderr).trim() };
  } catch (err) {
    return { ok: false, ms: Date.now() - t0, detail: err instanceof Error ? err.message : String(err) };
  }
}
