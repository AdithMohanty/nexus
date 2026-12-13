"use client";

import { useRef } from "react";

/** Monospace editor with a line-number gutter. Plain textarea: no editor dependency. */
export function CodeEditor(props: {
  label: string;
  hint?: string;
  value: string;
  onChange: (v: string) => void;
  rows?: number;
  tone?: "default" | "accent";
}) {
  const gutter = useRef<HTMLDivElement>(null);
  const lines = Math.max(props.value.split("\n").length, 1);
  return (
    <div className="flex min-w-0 flex-col overflow-hidden rounded-xl border border-line bg-panel">
      <div className="flex items-center justify-between border-b border-line px-4 py-2.5">
        <span className="text-sm font-medium">
          {props.tone === "accent" && <span className="mr-2 inline-block h-2 w-2 rounded-full bg-accent" />}
          {props.label}
        </span>
        {props.hint && <span className="font-mono text-xs text-faint">{props.hint}</span>}
      </div>
      <div className="relative flex min-h-0">
        <div
          ref={gutter}
          aria-hidden
          className="select-none overflow-hidden border-r border-line bg-panel-2 px-2 py-3 text-right font-mono text-xs leading-5 text-faint"
          style={{ height: `${(props.rows ?? 22) * 20 + 24}px` }}
        >
          {Array.from({ length: lines }, (_, i) => <div key={i}>{i + 1}</div>)}
        </div>
        <textarea
          aria-label={props.label}
          value={props.value}
          onChange={(e) => props.onChange(e.target.value)}
          onScroll={(e) => { if (gutter.current) gutter.current.scrollTop = e.currentTarget.scrollTop; }}
          spellCheck={false}
          wrap="off"
          className="w-full resize-none bg-transparent px-3 py-3 font-mono text-xs leading-5 text-fg outline-none"
          style={{ height: `${(props.rows ?? 22) * 20 + 24}px` }}
        />
      </div>
    </div>
  );
}
