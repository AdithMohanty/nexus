import Link from "next/link";

/** Projects page: one link to the system map that shows how Nexus works. */
export function StackPanel() {
  return (
    <Link href="/app/how/overview" className="flex items-center justify-between gap-4 rounded-xl border border-line bg-panel px-5 py-4 hover:bg-panel-2">
      <div>
        <div className="text-sm font-medium">How Nexus works</div>
        <div className="text-xs text-muted">One map of every component and how they connect, with step-by-step demos you can play.</div>
      </div>
      <span className="shrink-0 text-xs text-accent">See the system map →</span>
    </Link>
  );
}
