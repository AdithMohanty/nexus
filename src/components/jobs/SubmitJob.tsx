"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type { JobResult } from "@/lib/zsim/system";
import { btn } from "@/components/ui";
import { JobOutput } from "./JobOutput";

export function SubmitJob({ project, job, changeSets }: { project: string; job: string; changeSets: { id: string; name: string }[] }) {
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState<JobResult | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [cs, setCs] = useState("");
  const router = useRouter();
  const go = async () => {
    setBusy(true); setErr(null);
    const r = await fetch(`/api/projects/${project}/jobs`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ job, changeSetId: cs || undefined }) });
    const j = await r.json();
    if (!r.ok) setErr(j.error ?? `HTTP ${r.status}`); else { setRes(j); router.refresh(); }
    setBusy(false);
  };
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <button onClick={go} disabled={busy} className={btn.primary}>{busy ? "Running in PROD region…" : "Submit to PROD region"}</button>
        <select value={cs} onChange={(e) => setCs(e.target.value)} className="rounded-lg border border-line-strong bg-panel px-2 py-1.5 text-sm">
          <option value="">Production load library</option>
          {changeSets.map((c) => <option key={c.id} value={c.id}>With change: {c.name}</option>)}
        </select>
        <span className="text-xs text-faint">Jobs change PROD data. Use a test suite to compare a change safely in isolated regions.</span>
      </div>
      {err && <p className="text-sm text-fail">{err}</p>}
      {res && <JobOutput job={res} project={project} />}
    </div>
  );
}
