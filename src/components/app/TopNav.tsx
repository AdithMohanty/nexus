"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

/** The three screens. Workbench and Verify follow the project in the URL (CardDemo by default). */
export function TopNav() {
  const path = usePathname();
  const project = path.match(/^\/app\/([^/]+)/)?.[1] ?? "carddemo";
  const items = [
    { href: "/app", label: "Projects", on: path === "/app" },
    { href: `/app/${project}/workbench`, label: "Workbench", on: path.endsWith("/workbench") },
    { href: `/app/${project}/verify`, label: "Verify", on: path.endsWith("/verify") },
  ];
  return (
    <div className="flex items-center gap-1 text-sm">
      {items.map((it, i) => (
        <Link key={it.href} href={it.href}
          className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 ${it.on ? "bg-panel-2 text-fg" : "text-muted hover:bg-panel-2 hover:text-fg"}`}>
          <span className="font-mono text-[10px] text-faint">{i + 1}</span>{it.label}
        </Link>
      ))}
    </div>
  );
}
