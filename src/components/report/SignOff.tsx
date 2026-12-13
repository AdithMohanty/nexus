"use client";

import { useState } from "react";
import type { Run } from "@/lib/types";

const LABEL = { approved: "Approved", rejected: "Rejected", changes_requested: "Changes requested" } as const;

/** Reviewer decision. One per run; the report hash at sign-off is recorded. */
export function SignOff({ run }: { run: Run }) {
  const [signoff, setSignoff] = useState(run.signoff);
  const [by, setBy] = useState("");
  const [comment, setComment] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const submit = async (status: NonNullable<Run["signoff"]>["status"]) => {
    setBusy(true); setErr(null);
    try {
      const res = await fetch(`/api/runs/${run.id}/signoff`, {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ status, by, comment: comment || undefined }),
      });
      const j = await res.json();
      if (!res.ok) throw new Error(j.error ?? `HTTP ${res.status}`);
      setSignoff(j);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  if (signoff) {
    const tone = signoff.status === "approved" ? "text-pass bg-pass-bg" : signoff.status === "rejected" ? "text-fail bg-fail-bg" : "text-money bg-money-bg";
    return (
      <section className="rounded-xl border border-line bg-panel p-5">
        <div className="flex flex-wrap items-center gap-3">
          <span className={`rounded-md px-2.5 py-1 text-sm font-semibold ${tone}`}>{LABEL[signoff.status]}</span>
          <span className="text-sm">by <span className="font-medium">{signoff.by}</span></span>
          <span className="text-xs text-faint">{new Date(signoff.at).toLocaleString()}</span>
        </div>
        {signoff.comment && <p className="mt-3 border-l-2 border-line-strong pl-3 text-sm text-muted">{signoff.comment}</p>}
        <p className="mt-3 break-all font-mono text-[11px] text-faint">report sha256 {signoff.reportSha256}</p>
      </section>
    );
  }

  return (
    <section className="rounded-xl border border-line bg-panel p-5">
      <h3 className="font-medium">Reviewer sign-off</h3>
      <p className="mt-1 text-sm text-muted">
        {run.verdict === "PASS"
          ? "Every case produced identical output. Record your decision to close out this change."
          : "This change alters program output. Record whether the difference is intended."}
      </p>
      <div className="mt-4 grid gap-3 sm:grid-cols-[220px_1fr]">
        <input value={by} onChange={(e) => setBy(e.target.value)} placeholder="Your name" maxLength={80}
          className="rounded-lg border border-line-strong bg-panel-2 px-3 py-2 text-sm outline-none focus:border-accent" />
        <input value={comment} onChange={(e) => setComment(e.target.value)} placeholder="Comment (optional)" maxLength={2000}
          className="rounded-lg border border-line-strong bg-panel-2 px-3 py-2 text-sm outline-none focus:border-accent" />
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        <button disabled={busy || !by.trim()} onClick={() => submit("approved")}
          className="rounded-lg bg-pass px-4 py-2 text-sm font-medium text-bg disabled:opacity-40">Approve</button>
        <button disabled={busy || !by.trim()} onClick={() => submit("changes_requested")}
          className="rounded-lg border border-line-strong px-4 py-2 text-sm disabled:opacity-40">Request changes</button>
        <button disabled={busy || !by.trim()} onClick={() => submit("rejected")}
          className="rounded-lg border border-fail/40 px-4 py-2 text-sm text-fail disabled:opacity-40">Reject</button>
      </div>
      {err && <p className="mt-2 text-xs text-fail">{err}</p>}
    </section>
  );
}
