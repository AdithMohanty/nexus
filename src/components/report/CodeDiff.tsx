"use client";

import { useEffect, useRef } from "react";
import type { DiffRow } from "@/lib/diff/text";

type Mark = { side: "left" | "right"; no: number };

/** Side-by-side source diff. `marks` are lines responsible for the selected failure. */
export function CodeDiff({ rows, marks, caption }: { rows: DiffRow[]; marks: Mark[]; caption?: string }) {
  const firstMark = useRef<HTMLTableRowElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const has = (side: "left" | "right", no?: number) => no !== undefined && marks.some((m) => m.side === side && m.no === no);
  const firstKey = rows.findIndex((r) => has("left", r.left?.no) || has("right", r.right?.no));

  // Scroll only inside the diff panel, never the page.
  useEffect(() => {
    const row = firstMark.current, el = box.current;
    if (!marks.length || !row || !el) return;
    el.scrollTo({ top: Math.max(0, row.offsetTop - el.clientHeight / 2), behavior: "smooth" });
  }, [marks]);

  const changed = rows.filter((r) => r.type === "change").length;

  return (
    <section className="overflow-hidden rounded-xl border border-line bg-panel">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-2.5">
        <span className="text-sm font-medium">Code change</span>
        <span className="font-mono text-xs text-faint">{caption ?? `${changed} changed line${changed === 1 ? "" : "s"}`}</span>
      </div>
      <div ref={box} className="relative max-h-[520px] overflow-auto">
        <table className="w-full border-collapse font-mono text-xs leading-5">
          <colgroup><col className="w-10" /><col /><col className="w-10" /><col /></colgroup>
          <thead className="sticky top-0 z-10 bg-panel-2 text-left text-faint">
            <tr><th colSpan={2} className="px-3 py-1.5 font-normal">original</th><th colSpan={2} className="border-l border-line px-3 py-1.5 font-normal">modified</th></tr>
          </thead>
          <tbody>
            {rows.map((r, k) => {
              const lm = has("left", r.left?.no), rm = has("right", r.right?.no);
              const ch = r.type === "change";
              return (
                <tr key={k} ref={k === firstKey ? firstMark : undefined}>
                  <td className="select-none px-2 text-right text-faint">{r.left?.no ?? ""}</td>
                  <td className={`whitespace-pre px-2 ${ch && r.left ? "bg-fail-bg text-fail/90" : ""} ${lm ? "outline outline-1 -outline-offset-1 outline-money bg-money-bg" : ""}`}>{r.left?.text ?? ""}</td>
                  <td className="select-none border-l border-line px-2 text-right text-faint">{r.right?.no ?? ""}</td>
                  <td className={`whitespace-pre px-2 ${ch && r.right ? "bg-pass-bg text-pass/90" : ""} ${rm ? "outline outline-1 -outline-offset-1 outline-money bg-money-bg text-fg" : ""}`}>{r.right?.text ?? ""}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}
