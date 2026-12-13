"use client";

import { useEffect, useRef } from "react";
import { EditorState, StateEffect, StateField, RangeSetBuilder, type Extension } from "@codemirror/state";
import { EditorView, Decoration, lineNumbers, highlightActiveLine, keymap, drawSelection, type DecorationSet, ViewPlugin, type ViewUpdate } from "@codemirror/view";
import { StreamLanguage, syntaxHighlighting, HighlightStyle, bracketMatching } from "@codemirror/language";
import { defaultKeymap, history, historyKeymap, indentWithTab } from "@codemirror/commands";
import { cobol } from "@codemirror/legacy-modes/mode/cobol";
import { jclMode } from "./jclMode";
import { tags as t } from "@lezer/highlight";

/**
 * CodeMirror 6 editor for COBOL / JCL: syntax highlighting, fixed-format column guides
 * (7 indicator, 8 area A, 12 area B, 72 end), warnings past column 72, and line highlights
 * driven by the surrounding UI (rules, failing cases, search).
 */

const setMarks = StateEffect.define<{ lines: number[]; tone: "rule" | "fail" | "focus" }>();
const markField = StateField.define<DecorationSet>({
  create: () => Decoration.none,
  update(deco, tr) {
    deco = deco.map(tr.changes);
    for (const e of tr.effects) if (e.is(setMarks)) {
      const b = new RangeSetBuilder<Decoration>();
      const cls = Decoration.line({ class: `cm-mark-${e.value.tone}` });
      for (const n of [...new Set(e.value.lines)].sort((a, b) => a - b)) {
        if (n >= 1 && n <= tr.state.doc.lines) { const l = tr.state.doc.line(n); b.add(l.from, l.from, cls); }
      }
      deco = b.finish();
    }
    return deco;
  },
  provide: (f) => EditorView.decorations.from(f),
});

/** Tint text beyond column 72 (ignored by the compiler in fixed format). */
const pastColumn72 = ViewPlugin.fromClass(class {
  decorations: DecorationSet;
  constructor(v: EditorView) { this.decorations = this.build(v); }
  update(u: ViewUpdate) { if (u.docChanged || u.viewportChanged) this.decorations = this.build(u.view); }
  build(v: EditorView) {
    const b = new RangeSetBuilder<Decoration>();
    const mark = Decoration.mark({ class: "cm-past72" });
    for (const { from, to } of v.visibleRanges) {
      for (let pos = from; pos <= to;) {
        const line = v.state.doc.lineAt(pos);
        if (line.length > 72) b.add(line.from + 72, line.to, mark);
        pos = line.to + 1;
      }
    }
    return b.finish();
  }
}, { decorations: (p) => p.decorations });

const style = HighlightStyle.define([
  { tag: t.keyword, color: "#c4b5fd" },
  { tag: t.string, color: "#86efac" },
  { tag: t.number, color: "#fbbf24" },
  { tag: t.comment, color: "#5b6372", fontStyle: "italic" },
  { tag: t.variableName, color: "#e7e9ee" },
  { tag: t.definition(t.variableName), color: "#93c5fd" },
  { tag: t.operator, color: "#f9a8d4" },
  { tag: t.atom, color: "#fda4af" },
  { tag: t.meta, color: "#67e8f9" },
  { tag: t.standard(t.variableName), color: "#67e8f9" },
]);

const theme = EditorView.theme({
  "&": { backgroundColor: "transparent", color: "var(--fg)", fontSize: "12px", height: "100%" },
  ".cm-content": { fontFamily: "var(--font-geist-mono), ui-monospace, monospace", caretColor: "#93c5fd" },
  ".cm-scroller": { fontFamily: "var(--font-geist-mono), ui-monospace, monospace", lineHeight: "1.6" },
  ".cm-gutters": { backgroundColor: "var(--panel-2)", color: "var(--faint)", border: "none", borderRight: "1px solid var(--line)" },
  ".cm-activeLine": { backgroundColor: "rgba(255,255,255,0.025)" },
  ".cm-activeLineGutter": { backgroundColor: "transparent", color: "var(--fg)" },
  ".cm-selectionBackground, &.cm-focused .cm-selectionBackground": { backgroundColor: "rgba(96,165,250,0.25) !important" },
  ".cm-mark-rule": { backgroundColor: "rgba(96,165,250,0.12)", boxShadow: "inset 2px 0 0 #60a5fa" },
  ".cm-mark-fail": { backgroundColor: "rgba(248,113,113,0.12)", boxShadow: "inset 2px 0 0 #f87171" },
  ".cm-mark-focus": { backgroundColor: "rgba(251,191,36,0.12)", boxShadow: "inset 2px 0 0 #fbbf24" },
  // columns 73-80: sequence-number area, ignored by the compiler
  ".cm-past72": { color: "var(--faint)", opacity: "0.55" },
  // column guides at 7 / 8 / 12 / 72 (character widths)
  ".cm-line": {
    backgroundImage: "linear-gradient(to right, transparent calc(6ch), rgba(255,255,255,0.05) calc(6ch), rgba(255,255,255,0.05) calc(6ch + 1px), transparent calc(6ch + 1px), transparent calc(11ch), rgba(255,255,255,0.04) calc(11ch), rgba(255,255,255,0.04) calc(11ch + 1px), transparent calc(11ch + 1px), transparent calc(72ch), rgba(248,113,113,0.25) calc(72ch), rgba(248,113,113,0.25) calc(72ch + 1px), transparent calc(72ch + 1px))",
    backgroundPosition: "4px 0",
  },
}, { dark: true });

export type EditorMark = { lines: number[]; tone: "rule" | "fail" | "focus" };

export function CobolEditor(props: {
  value: string;
  onChange?: (v: string) => void;
  readOnly?: boolean;
  language?: "cobol" | "jcl";
  marks?: EditorMark;
  scrollTo?: number;
  onLineClick?: (line: number) => void;
  className?: string;
}) {
  const host = useRef<HTMLDivElement>(null);
  const view = useRef<EditorView | null>(null);
  const onChange = useRef(props.onChange);
  const onLineClick = useRef(props.onLineClick);
  onChange.current = props.onChange;
  onLineClick.current = props.onLineClick;

  useEffect(() => {
    if (!host.current) return;
    const exts: Extension[] = [
      lineNumbers(),
      highlightActiveLine(),
      drawSelection(),
      bracketMatching(),
      history(),
      keymap.of([...defaultKeymap, ...historyKeymap, indentWithTab]),
      StreamLanguage.define(props.language === "jcl" ? jclMode : cobol),
      syntaxHighlighting(style),
      theme,
      markField,
      pastColumn72,
      EditorState.readOnly.of(Boolean(props.readOnly)),
      EditorView.editable.of(!props.readOnly),
      EditorView.updateListener.of((u) => { if (u.docChanged) onChange.current?.(u.state.doc.toString()); }),
      EditorView.domEventHandlers({
        mousedown: (e, v) => {
          const pos = v.posAtCoords({ x: e.clientX, y: e.clientY });
          if (pos != null && onLineClick.current) onLineClick.current(v.state.doc.lineAt(pos).number);
          return false;
        },
      }),
    ];
    const v = new EditorView({ state: EditorState.create({ doc: props.value, extensions: exts }), parent: host.current });
    view.current = v;
    return () => { v.destroy(); view.current = null; };
    // the editor is created once per language/readOnly; value updates are applied below
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.language, props.readOnly]);

  // external value changes (switching program, accepting an agent edit)
  useEffect(() => {
    const v = view.current;
    if (v && v.state.doc.toString() !== props.value) v.dispatch({ changes: { from: 0, to: v.state.doc.length, insert: props.value } });
  }, [props.value]);

  useEffect(() => {
    const v = view.current;
    if (!v) return;
    v.dispatch({ effects: setMarks.of(props.marks ?? { lines: [], tone: "rule" }) });
  }, [props.marks]);

  useEffect(() => {
    const v = view.current;
    if (!v || !props.scrollTo || props.scrollTo > v.state.doc.lines) return;
    const l = v.state.doc.line(props.scrollTo);
    v.dispatch({ effects: EditorView.scrollIntoView(l.from, { y: "center" }) });
  }, [props.scrollTo, props.marks]);

  return <div ref={host} className={`h-full min-h-0 overflow-hidden ${props.className ?? ""}`} />;
}
