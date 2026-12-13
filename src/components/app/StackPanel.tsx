"use client";

import { StackChip, describe, usePlatform, type StackPart } from "@/components/process/Stack";

/** What this product is built from: each Factory and Vercel component, where it shows up, and whether it is live here. */
const ROWS: { part: StackPart; where: string; live: (p: NonNullable<ReturnType<typeof usePlatform>>) => string }[] = [
  { part: "sandbox", where: "Workbench ▶ Run tests, Submit job · Verify ▶ Run suite", live: (p) => (p.compute.mode === "vercel-sandbox" ? `connected · ${p.compute.sandboxName}` : "local fallback (zsim + GnuCOBOL on this machine)") },
  { part: "gateway", where: "Workbench ✦ Ask AI · Verify ◆ droid", live: (p) => `${p.gateway.model} · $${p.gateway.pricing.inputPerM}/$${p.gateway.pricing.outputPerM} per M tok · ${p.gateway.auth === "none" ? "no key set" : p.gateway.auth}` },
  { part: "aisdk", where: "Workbench ✦ Ask AI", live: () => "ToolLoopAgent · 10 tools · 8-step cap" },
  { part: "blob", where: "Change sets, suites, runs, droid runs", live: (p) => (p.storage.mode === "vercel-blob" ? "private Blob store" : "local filesystem fallback") },
  { part: "droid", where: "Verify ◆ Fix it with a Factory droid", live: (p) => (p.droid.available ? "droid CLI available" : p.droid.reason ?? "replay recorded runs") },
  { part: "skill", where: ".factory/skills · .factory/droids · AGENTS.md · npm run wb", live: () => "cobol-engineer droid + change-and-verify skill" },
];

export function StackPanel() {
  const p = usePlatform();
  return (
    <div className="overflow-hidden rounded-xl border border-line bg-panel">
      <div className="flex items-center justify-between border-b border-line px-5 py-3">
        <div>
          <div className="text-sm font-medium">Built on Factory and Vercel</div>
          <div className="text-xs text-faint">Live status from this server. Each tag also appears on the screen while that component is working.</div>
        </div>
        {p && <span className="font-mono text-[11px] text-faint">{p.deployment.onVercel ? `Vercel ${p.deployment.env}${p.deployment.region ? ` · ${p.deployment.region}` : ""}` : "local dev"} · {p.compute.runtime}</span>}
      </div>
      <table className="w-full text-xs">
        <tbody>
          {ROWS.map((r) => (
            <tr key={r.part} className="border-t border-line first:border-t-0 align-top">
              <td className="w-44 px-5 py-2.5"><StackChip part={r.part} platform={p} /></td>
              <td className="px-2 py-2.5 text-muted">{describe(r.part, p).why}<div className="mt-0.5 text-faint">Shows up in: {r.where}</div></td>
              <td className="w-64 px-5 py-2.5 text-right font-mono text-[11px] text-faint">{p ? r.live(p) : "…"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
