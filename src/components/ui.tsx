import Link from "next/link";
import type { ReactNode } from "react";

export function PageHeader({ title, subtitle, actions, crumbs }: { title: ReactNode; subtitle?: ReactNode; actions?: ReactNode; crumbs?: { href: string; label: string }[] }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4 border-b border-line px-6 py-5">
      <div className="min-w-0">
        {crumbs && (
          <div className="mb-1.5 flex flex-wrap items-center gap-1.5 text-xs text-faint">
            {crumbs.map((c, i) => (
              <span key={c.href} className="flex items-center gap-1.5">
                {i > 0 && <span>/</span>}
                <Link href={c.href} className="hover:text-fg">{c.label}</Link>
              </span>
            ))}
          </div>
        )}
        <h1 className="truncate text-xl font-semibold tracking-tight">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-muted">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function Card({ title, actions, children, className = "", pad = true }: { title?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string; pad?: boolean }) {
  return (
    <section className={`min-w-0 overflow-hidden rounded-xl border border-line bg-panel ${className}`}>
      {(title || actions) && (
        <div className="flex items-center justify-between gap-2 border-b border-line px-4 py-2.5">
          <div className="text-sm font-medium">{title}</div>
          {actions}
        </div>
      )}
      <div className={pad ? "p-4" : ""}>{children}</div>
    </section>
  );
}

export function Stat({ label, value, hint, tone }: { label: string; value: ReactNode; hint?: ReactNode; tone?: "pass" | "fail" | "money" | "accent" }) {
  const c = tone === "pass" ? "text-pass" : tone === "fail" ? "text-fail" : tone === "money" ? "text-money" : tone === "accent" ? "text-accent" : "text-fg";
  return (
    <div className="rounded-xl border border-line bg-panel p-4">
      <div className="text-[11px] uppercase tracking-wider text-faint">{label}</div>
      <div className={`mt-1.5 font-mono text-2xl font-semibold ${c}`}>{value}</div>
      {hint && <div className="mt-1 text-xs text-muted">{hint}</div>}
    </div>
  );
}

export function Badge({ children, tone = "neutral", className = "" }: { children: ReactNode; tone?: "neutral" | "pass" | "fail" | "money" | "accent"; className?: string }) {
  const c = {
    neutral: "border-line-strong text-muted",
    pass: "border-pass/30 bg-pass-bg text-pass",
    fail: "border-fail/30 bg-fail-bg text-fail",
    money: "border-money/30 bg-money-bg text-money",
    accent: "border-accent/30 bg-accent-bg text-accent",
  }[tone];
  return <span className={`inline-flex items-center whitespace-nowrap rounded border px-1.5 py-0.5 font-mono text-[10px] ${c} ${className}`}>{children}</span>;
}

/** JES return code badge: CC 0000 green, CC 0004 amber, ≥8 / abend / JCL error red. */
export function Retcode({ value }: { value: string }) {
  const m = value.match(/^CC (\d+)/);
  const rc = m ? Number(m[1]) : null;
  const tone = rc === 0 ? "pass" : rc !== null && rc < 8 ? "money" : value ? "fail" : "neutral";
  return <Badge tone={tone}>{value || "—"}</Badge>;
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="rounded-xl border border-dashed border-line-strong p-8 text-center text-sm text-muted">{children}</div>;
}

export const btn = {
  primary: "inline-flex items-center gap-2 rounded-lg bg-fg px-3 py-1.5 text-sm font-medium text-bg transition hover:bg-fg/90 disabled:cursor-not-allowed disabled:opacity-50",
  secondary: "inline-flex items-center gap-2 rounded-lg border border-line-strong bg-panel px-3 py-1.5 text-sm hover:bg-panel-2 disabled:cursor-not-allowed disabled:opacity-50",
  ghost: "inline-flex items-center gap-2 rounded-md px-2 py-1 text-sm text-muted hover:bg-panel-2 hover:text-fg",
};
