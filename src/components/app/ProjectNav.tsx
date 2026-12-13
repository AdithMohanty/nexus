"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export function ProjectNav({ project, counts }: { project: string; counts: { programs: number; jobs: number; datasets: number; copybooks: number } }) {
  const path = usePathname();
  const base = `/app/${project}`;
  const items = [
    { href: base, label: "Overview", exact: true },
    { href: `${base}/programs`, label: "Programs", count: counts.programs },
    { href: `${base}/jobs`, label: "Jobs (JCL)", count: counts.jobs },
    { href: `${base}/output`, label: "Job output" },
    { href: `${base}/datasets`, label: "Data sets", count: counts.datasets },
    { href: `${base}/suites`, label: "Test suites" },
    { href: `${base}/changes`, label: "Changes" },
  ];
  return (
    <nav className="flex flex-col gap-0.5 p-2 text-sm">
      {items.map((it) => {
        const active = it.exact ? path === it.href : path.startsWith(it.href);
        return (
          <Link key={it.href} href={it.href}
            className={`flex items-center justify-between rounded-md px-3 py-1.5 ${active ? "bg-panel-2 text-fg" : "text-muted hover:bg-panel-2/60 hover:text-fg"}`}>
            <span>{it.label}</span>
            {it.count !== undefined && <span className="font-mono text-[11px] text-faint">{it.count}</span>}
          </Link>
        );
      })}
    </nav>
  );
}
