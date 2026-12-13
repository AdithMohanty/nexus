# Plan v2: one IDE, the highest-value features, low credit use

Status: plan only. Nothing in this file is built yet unless marked ✅.
Supersedes the task list in PLAN.md. The engine work in SPEC.md stays; the UI and scope change.

## 1. Goal
One screen that feels like a mainframe developer's IDE: files, data sets, jobs, an editor,
a terminal-style output pane and an agent, all on the CardDemo project. Retro (green-screen /
ISPF cues) but modern. Everything we built is reachable from this one screen.

The layout is inspired by IDE-style mainframe tools (three columns: explorer, workspace,
assistant). The look is our own: no copying another product's name, logo or design.

## 2. What already works (keep, don't rebuild) ✅
- zsim simulator: JCL, VSAM/KSDS + AIX, GDG, PROCs, IDCAMS, SORT, IEBGENER; CardDemo batch runs.
- Regression runner: production vs change in isolated TEST regions, field-level diffs, PROD-untouched proof.
- Analysis: programs, rules, lineage, layouts, batch system map.
- APIs: jobs, suites (run/stream, from failures), change sets, compile, agent.
- In-app agent (AI SDK + AI Gateway) and Droid CLI via AI Gateway both verified.

## 3. The IDE layout (the one new UI)
Route: `/ide/carddemo` (becomes the default; old pages stay as deep links).

```
┌ top bar ── CardDemo · CARDSYS · PROD ● online · change set ▾ · Classic | Agentic ─────────┐
├ EXPLORER (left) ──┬ WORKSPACE (center, tabs) ─────────────────────┬ AGENT (right) ────────┤
│ ▾ Programs (cbl)  │ [CBACT04C.cbl] [INTCALC.jcl] [Run #3] [+]      │ conversation          │
│ ▾ Copybooks (cpy) │  CodeMirror editor · rules gutter · col guides │ tool steps (Read…,    │
│ ▾ JCL             │  ─────────────────────────────────────────────  │  Ran suite…)          │
│ ─ DATA SETS ───── │ BOTTOM PANEL tabs:                             │ proposed edit card:   │
│ filter: AWS.M2.*  │  Jobs (like SDSF) · Output/spool · Test runs   │  diff + Approve/Deny  │
│ ▸ KSDS / PS / GDG │  · Problems (compile)                          │ input box             │
└───────────────────┴────────────────────────────────────────────────┴───────────────────────┘
status bar: zsim · GnuCOBOL 3.2 · region PROD · last job JOB00012 CC 0000 · Vercel Sandbox / local
```

Panels map to what exists:
| Panel | Backed by (already built) |
|---|---|
| Explorer: programs, copybooks, JCL | `getProject` analysis |
| Data sets tree | PROD catalog (`region().catalog()`) |
| Editor tabs | `CobolEditor` (COBOL + JCL modes), change sets for edits |
| Rules / lineage side pane in editor | `ProgramWorkspace` logic, moved into a collapsible pane |
| Jobs panel (SDSF-like) | `jobHistory`, `JobOutput` |
| Test runs panel | `SuiteWorkbench` progression + diffs (compact) |
| Agent | `AgentDock` + approve/deny on `propose_edit` |

### Visual direction ("retro but modern")
- Dark base (keep tokens); accent shifts to phosphor green `#39d98a` for "online/RC 0",
  amber `#f5b544` for warnings/RC 4, red for abends. Blue only for links.
- Monospace (Geist Mono) for all mainframe artifacts: DSNs, job IDs, retcodes, spool.
- 3270 cues, used sparingly: uppercase panel titles, `===>` command line in the bottom
  panel (accepts `SUBMIT INTCALC`, `BROWSE <dsn>`, `RUN SUITE NIGHTLY`), F-key hint bar
  (F3=Close F5=Run F6=Diff F9=Agent), status-colored job rows like SDSF.
- Subtle scanline/grid texture only on the terminal pane. No CRT gimmicks elsewhere.
- Modern bits: tabs, resizable panes, command palette (⌘K), inline diffs, smooth live run log.

## 4. Scope: what to build, cut, keep

### Build (in order, each shippable alone)
1. **IDE shell** with explorer, data sets tree, editor tabs, bottom panel, status bar. Reuse existing components. (~2h)
2. **Run from the editor**: F5 runs the selected suite against the open change set; results land in the bottom panel with the progression strip. (~45m)
3. **Agent approve/deny**: `propose_edit` shows the diff in the agent panel with Approve (save to change set) / Deny. (~45m)
4. **`===>` command line**: SUBMIT / BROWSE / RUN SUITE / OPEN. Cheap, very on-theme. (~30m)
5. **Factory, minimal and real**: `AGENTS.md` + one skill `change-and-verify` that calls the workbench API; one recorded `droid exec` run that edits CBACT04C, runs the suite, reads diffs, fixes, reruns. (~1h)
6. **Deploy**: Blob store + preview. Use the **local simulator** for the demo recording if Sandbox boot isn't solid in time; say so in the submission. (~45m)

### Cut (not worth it now)
- Separate marketing-style pages for Programs / Jobs / Data sets / Suites (keep as deep links, stop extending them).
- `/verify` single-program flow and its report page (keep, don't touch; not in the demo).
- Droid SDK in-app agent, Mission mode, Workstreams, Automations, Code Review.
- Droid Exec GitHub Action (no repo yet); show the `droid exec` command in the video instead.
- z/OSMF real-mainframe connector (roadmap slide only).
- Dashboard / signoff / impact strip polish.

### Keep as-is
Simulator, regression runner, analysis, APIs, CardDemo bundle, tests.

## 5. Credit budget (AI Gateway $50)
Model calls happen only in the agent panel and droid runs. Everything else is free compute.
- Default in-app agent model: `anthropic/claude-haiku-5.5` for Q&A; switch to
  `anthropic/claude-sonnet-5.5` only for edit + verify tasks. (env `AGENT_MODEL`)
- Agent step cap 16 → **8**; tool outputs already compact; keep it that way.
- Development: test the agent with at most a handful of short prompts; no long sessions.
- Droid: one rehearsal run + one recorded run, `-m anthropic/claude-sonnet-5.5`, `--auto low`.
- **Freeze ≥ $20 for demo day.** Check spend in the Vercel AI Gateway dashboard before recording.
- Demo safety: record the agent and droid runs once; in the live demo, replay/show the
  recorded run if credits or network are tight. The deterministic parts (suite run, diffs,
  job output) cost nothing and can always run live.

## 6. Demo script (≤ 3 min) built on the IDE
0:00 the problem: AI can change COBOL, nobody can verify it fast.
0:15 IDE on CardDemo: explorer, data sets, SDSF-style jobs, `SUBMIT INTCALC` from `===>`.
0:45 edit CBACT04C (add ROUNDED) → F5 → TEST regions run → 28 account balances off by 1¢, PROD untouched.
1:30 agent/droid: "make interest rounding match production" → proposes edit → approve → rerun → PASS; progression strip shows fail → pass.
2:15 how we validated it (Factory challenge timestamp): verdict from executed jobs + data diff, never the model.
2:40 Factory = engineers (droid + skill), Vercel = environment (Sandbox, Gateway, hosting). Roadmap: z/OSMF to real test LPARs.

## 7. Later (after the hackathon)
z/OSMF connector, CICS/Db2 coverage, Droid SDK in-app, GitHub PR checks with Droid Exec,
Missions with validator droids, multi-project import, auth.
