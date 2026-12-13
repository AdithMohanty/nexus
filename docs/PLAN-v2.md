# Plan v2: one workbench screen, the highest-value features, low credit use

Status: plan only. Nothing in this file is built yet unless marked ✅.
Supersedes the task list in PLAN.md. The engine work in SPEC.md stays; the UI and scope change.

## 1. Goal
One **browser screen** (a single page, not an app shell or desktop app) with an IDE-style
layout: files, data sets, jobs, an editor, an output pane and an agent, all on the CardDemo
project. Retro (green-screen / ISPF cues) but modern. Everything we built is reachable from it.
Browser only for now; a desktop app can come later.

Intuitive first: every action is a clearly labeled button that says what it does
("Run tests on this change", "Submit job", "Approve edit", "Open data set"). Keyboard
shortcuts and the command line are extras, never the only way to do something.

The layout is inspired by IDE-style mainframe tools (three columns: explorer, workspace,
assistant). The look is our own: no copying another product's name, logo or design.

## 2. What already works (keep, don't rebuild) ✅
- zsim simulator: JCL, VSAM/KSDS + AIX, GDG, PROCs, IDCAMS, SORT, IEBGENER; CardDemo batch runs.
- Regression runner: production vs change in isolated TEST regions, field-level diffs, PROD-untouched proof.
- Analysis: programs, rules, lineage, layouts, batch system map.
- APIs: jobs, suites (run/stream, from failures), change sets, compile, agent.
- In-app agent (AI SDK + AI Gateway) and Droid CLI via AI Gateway both verified.

## 3. The workbench screen (the one new UI)
Route: `/app/carddemo/workbench`, linked as the main entry from the landing page and project
overview. It is one page; the existing pages stay as deep links, not extended further.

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
- Modern bits: tabs, resizable panes, inline diffs, smooth live run log.
- Intuitive: primary action per panel is one obvious button (editor: **Run tests on this
  change**; job: **Submit job**; data set: **Open**; agent edit: **Approve** / **Deny**).
  Empty states explain the next step. Tooltips on every icon. No hidden-only features.

## 4. Scope: what to build, cut, keep

### Build (in order, each shippable alone)
1. ✅ **Workbench screen**: one page with explorer, data sets tree, editor tabs, bottom panel, status bar. Reuse existing components. (~2h)
2. ✅ **Run from the editor**: a **Run tests on this change** button (F5 as a shortcut) runs the selected suite against the open change set; results land in the bottom panel with the progression strip. (~45m)
3. ✅ **Agent approve/deny** (AI SDK tool approvals; not yet exercised live with a model call): `propose_edit` shows the diff in the agent panel with Approve (save to change set) / Deny. (~45m)
4. ✅ **`===>` command line**: SUBMIT / BROWSE / RUN SUITE / OPEN. Cheap, very on-theme. (~30m)
5. 🟡 **Factory, minimal and real** (AGENTS.md, change-and-verify skill, cobol-engineer droid, `npm run wb` CLI and in-app Droid console built; recorded run still to do): `AGENTS.md` + one skill `change-and-verify` that calls the workbench API; one recorded `droid exec` run that edits CBACT04C, runs the suite, reads diffs, fixes, reruns. (~1h)
6. **Deploy**: Blob store + preview. Use the **local simulator** for the demo recording if Sandbox boot isn't solid in time; say so in the submission. (~45m)

### Added in v2 build
- Retro-HUD theme for the workbench (IBM Plex, phosphor/ion palette, boot sequence, scan sweep), scoped to `.hud`.
- Vercel panel: live platform status (`/api/platform`), Sandbox probe, AI Gateway token/cost meter vs the $50 budget, Blob/local storage.
- Droid console: launches `droid exec` on Haiku 5.5 via AI Gateway, live timeline, stop, replay, save as demo recording (`projects/<id>/droid-runs/`).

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
- **One model everywhere: `anthropic/claude-haiku-5.5`**, the cheapest capable model on the
  Gateway ($0.10 / M input, $0.50 / M output; Sonnet 5.5 is $2 / $10, 20× more).
  In-app agent via `AGENT_MODEL`; Droid via a Haiku entry in `~/.factory/settings.json`
  `customModels` and `droid exec -m anthropic/claude-haiku-5.5`.
- Upgrade to Sonnet only if Haiku fails a specific task in rehearsal, and only for that task.
- Agent step cap 16 → **8**; tool outputs already compact; keep it that way.
- Development: test the agent with at most a handful of short prompts; no long sessions.
- Droid: one rehearsal run + one recorded run, `-m anthropic/claude-haiku-5.5`, `--auto low`.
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
Desktop application, z/OSMF connector, CICS/Db2 coverage, Droid SDK in-app, GitHub PR checks with Droid Exec,
Missions with validator droids, multi-project import, auth.
