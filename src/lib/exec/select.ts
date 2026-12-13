import type { Executor } from "./types";
import { localExecutor } from "./local";
import { sandboxExecutor } from "./sandbox";

/**
 * EXECUTOR=sandbox|local overrides. Default: Sandbox when Vercel credentials are
 * present (deployed, or after `vercel env pull`), else local GnuCOBOL.
 */
export function selectExecutor(): Executor {
  const forced = process.env.EXECUTOR;
  if (forced === "local") return localExecutor();
  if (forced === "sandbox") return sandboxExecutor();
  const hasVercelAuth = Boolean(process.env.VERCEL_OIDC_TOKEN || process.env.VERCEL_TOKEN || process.env.VERCEL);
  return hasVercelAuth ? sandboxExecutor() : localExecutor();
}
