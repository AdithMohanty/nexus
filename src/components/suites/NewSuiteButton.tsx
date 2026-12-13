"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { btn } from "@/components/ui";

export function NewSuiteButton({ project, jobs }: { project: string; jobs: { name: string; description: string }[] }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [picked, setPicked] = useState<string[]>([]);
  const router = useRouter();
  const create = async () => {
    const r = await fetch(`/api/projects/${project}/suites`, { method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ name, cases: picked.map((j) => ({ name: j, job: j, description: jobs.find((x) => x.name === j)?.description ?? "" })) }) });
    if (r.ok) { const s = await r.json(); router.push(`/app/${project}/suites/${s.id}`); }
  };
  if (!open) return <button onClick={() => setOpen(true)} className={btn.primary}>New suite</button>;
  return (
    <div className="w-[420px] rounded-xl border border-line-strong bg-panel p-4 shadow-2xl">
      <input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="Suite name" className="w-full rounded-lg border border-line-strong bg-panel-2 px-3 py-1.5 text-sm outline-none focus:border-accent" />
      <div className="mt-2 text-xs text-muted">Jobs, in the order they run ({picked.length} picked)</div>
      <div className="mt-1 max-h-56 overflow-y-auto rounded-lg border border-line">
        {jobs.map((j) => (
          <label key={j.name} className="flex cursor-pointer items-center gap-2 border-t border-line px-3 py-1.5 text-xs first:border-t-0 hover:bg-panel-2">
            <input type="checkbox" checked={picked.includes(j.name)} onChange={(e) => setPicked((p) => e.target.checked ? [...p, j.name] : p.filter((x) => x !== j.name))} />
            <span className="w-20 font-mono">{j.name}</span><span className="truncate text-faint">{j.description}</span>
            {picked.includes(j.name) && <span className="ml-auto font-mono text-accent">#{picked.indexOf(j.name) + 1}</span>}
          </label>
        ))}
      </div>
      <div className="mt-3 flex justify-end gap-2">
        <button onClick={() => setOpen(false)} className={btn.ghost}>Cancel</button>
        <button onClick={create} disabled={!name.trim() || !picked.length} className={btn.primary}>Create suite</button>
      </div>
    </div>
  );
}
