"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { btn } from "@/components/ui";

export function BootButton({ project, booted }: { project: string; booted: boolean }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const router = useRouter();
  const go = async () => {
    setBusy(true); setErr(null);
    const r = await fetch(`/api/projects/${project}/boot${booted ? "?force=1" : ""}`, { method: "POST" });
    if (!r.ok) setErr((await r.json().catch(() => ({}))).error ?? `HTTP ${r.status}`);
    setBusy(false);
    router.refresh();
  };
  return (
    <span className="inline-flex items-center gap-2">
      <button onClick={go} disabled={busy} className={booted ? btn.secondary : btn.primary}>
        {busy ? "Starting region…" : booted ? "Rebuild PROD" : "Start PROD region"}
      </button>
      {err && <span className="text-xs text-fail">{err}</span>}
    </span>
  );
}
