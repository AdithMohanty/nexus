"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { btn } from "@/components/ui";

export function NewChangeButton({ project }: { project: string }) {
  const [name, setName] = useState("");
  const [open, setOpen] = useState(false);
  const router = useRouter();
  const go = async () => {
    const r = await fetch(`/api/projects/${project}/changes`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name }) });
    if (r.ok) router.push(`/app/${project}/changes/${(await r.json()).id}`);
  };
  if (!open) return <button onClick={() => setOpen(true)} className={btn.primary}>New change set</button>;
  return (
    <span className="flex gap-2">
      <input autoFocus value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === "Enter" && name.trim() && go()} placeholder="e.g. JIRA-1234 round monthly interest" className="w-72 rounded-lg border border-line-strong bg-panel-2 px-3 py-1.5 text-sm outline-none focus:border-accent" />
      <button onClick={go} disabled={!name.trim()} className={btn.primary}>Create</button>
    </span>
  );
}
