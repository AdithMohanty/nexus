# COBOL Change Verifier — Product Spec

**The verification layer for agentic mainframe modernization.**
Status: v1 spec for the Dec 13 2026 build. The demo plan lives in [PLAN.md](PLAN.md); this file defines the product.

---

## 1. Product thesis

AI agents can already read, refactor and migrate COBOL. What blocks them in production is not code
generation, it is **trust**: a bank, insurer or agency cannot merge a change to a system of record
without evidence that behavior is preserved (or changed only as intended). That evidence is
produced by hand today, one change at a time.

We make behavioral-equivalence evidence **automatic, fast, cheap and auditable**, and expose it as a
tool that both humans and agents can call. Every modernization agent becomes safer when it can
check its own work.

### Principles
1. **Code decides, AI assists.** Verdicts come from deterministic execution and diffing. Models
   generate tests and explain failures, and are always labeled.
2. **Evidence over assertions.** Every report is reproducible: program hashes, compiler version,
   inputs, outputs, timestamps.
3. **Agent-native.** Everything the UI does is available as a JSON API, a Factory skill, a CLI and
   a PR check.
4. **Show the value.** Every run reports time saved, money saved, and money at risk.
5. **A person approves.** The product never merges or deploys; it produces a decision-ready report.

---

## 2. Users and jobs

| User | Job to be done | What they need from us |
|---|---|---|
| **Mainframe developer** | "I changed (or an AI changed) a batch program. Is it safe?" | One action → verdict + exact failing cases |
| **Modernization agent** (Factory droid, any agent) | "Verify my rewrite; if it fails, tell me why so I can fix it." | JSON API, structured failure causes |
| **Reviewer / change board** | "Can I approve this change?" | Readable report, sign-off, audit trail |
| **Engineering manager / modernization lead** | "Is AI modernization paying off, and is it safe?" | Savings and risk dashboard across runs |

---

## 3. Core workflow

```
 ① Submit change  →  ② Understand layout  →  ③ Build test suite  →  ④ Execute in Sandbox
        →  ⑤ Diff + classify  →  ⑥ Explain  →  ⑦ Report + impact  →  ⑧ Sign-off
                                         ↑                                   │
                                         └──── ⑨ Agent fix loop (on FAIL) ───┘
```

### ① Submit a change
- Inputs: `original` program, `modified` program, optional copybooks, optional sample input file,
  optional "intended changes" note (e.g. "rate now applied daily" for changes that *should* differ).
- Sources: web UI (paste/upload/sample), API, Factory skill, Droid Exec in CI (from a PR diff).

### ② Understand the record layout (deterministic first)
- **Parser in code** reads the input `FD`/copybook and the output record: field name, start, length,
  `PIC` type (`X`, `9`, `S9`, implied `V` decimals, edited `Z`/`.`). Output: `Layout` JSON.
- AI fallback only when the parser can't resolve a clause; result is flagged "AI-inferred, verify".
- v1 scope: `DISPLAY` numerics, alphanumerics, signed `S9`, edited output pictures.
  Roadmap: `COMP-3` packed decimal, `COMP`, `OCCURS`, `REDEFINES`, EBCDIC.

### ③ Build the test suite (three sources, merged)
| Source | How | Why |
|---|---|---|
| **Boundary generator** (code) | From each `PIC`: zero, smallest non-zero, max value, sign flips, all-spaces/low-values for `X`, and **rounding boundaries** (values whose result lands on …5 in the dropped digit) | Guaranteed coverage, no model needed |
| **Adversarial generator** (AI via droid / Gateway) | Reads both programs and the textual diff; targets the *specific* change ("ROUNDED removed → hit half-cent boundaries") | Finds change-specific bugs; the creative core |
| **User / production-like samples** | Uploaded file or the program's sample input | Realism |

- Every record is **validated in code** against the layout (length, numeric-only fields, sign
  positions). Invalid records are dropped and logged; the report shows `generated / valid / dropped`.
- Each case carries `source` and `reason` (e.g. `adversarial · rounding boundary`).
- **Coverage map:** per field, which boundary classes were exercised (zero, min, max, sign, rounding).

### ④ Execute in Vercel Sandbox
- Sandbox created from a **snapshot** with GnuCOBOL preinstalled.
- Both programs compiled with identical flags (`cobc -x`, fixed format by default, configurable).
- Both run on byte-identical input in separate directories.
- Captured per version: compile status + messages, exit code, stdout, stderr, output files,
  wall time, compiler version, SHA-256 of source and input.
- Per-run timeout; a crash or compile failure is a recorded outcome, not an error.

### ⑤ Diff and classify (deterministic)
- Line-by-line, then **field-by-field** using the output layout.
- Outcome per case: `match` · `value_diff` · `missing_line` · `extra_line` · `crash` · `compile_error`.
- **Difference classifier (code)** for numeric fields: `rounding` (|Δ| = 1 unit in last place and
  original is the rounded value), `truncation`, `sign_lost`, `overflow/high-order truncation`,
  `scale_shift` (×10ⁿ), `format_only` (same value, different editing). Unknown → `other`.
- Verdict: **PASS** only if every case matches (or matches an explicitly declared intended change).

### ⑥ Explain (AI, labeled)
- Input: diff of the programs, failing cases with classification.
- Output: per failure cluster: the clause and line responsible, affected input class, suggested fix.
- Rendered under "AI explanation". Never alters the verdict.

### ⑦ Report + impact
See §4 and §5.

### ⑧ Sign-off
- Approve / Reject / Request changes, with reviewer name and comment.
- Report is frozen at sign-off (immutable snapshot + hash). Export Markdown/JSON evidence bundle.

### ⑨ Agent fix loop (the agentic workflow)
Droid modernizes → verifies → on FAIL reads the structured failures → patches → re-verifies, up to N
iterations. Every iteration is a linked run, so the reviewer sees the trail:
`v1 FAIL (rounding, 1 case) → v2 PASS`. The human only sees changes that already pass, plus the history.

---

## 4. Impact model (time, money, risk)

Every report and the dashboard show three numbers. All assumptions are visible and editable; we never
present an estimate as a measurement.

### 4.1 Time saved
| Manual step (default estimate, editable) | Minutes |
|---|---|
| Work out record layout from FD/copybook | 30 |
| Hand-build test input incl. edge cases | 60 |
| Compile and run both versions | 30 |
| Compare outputs line by line | 45 |
| Write up results for sign-off | 30 |
| **Manual total** | **195 (3h15m)** |

`time_saved = manual_total − measured_run_time` (run time is **measured**, e.g. 2m 10s).
Shown as: **"3h 13m saved on this change · 98.9% faster."**

### 4.2 Money saved
- `engineer_rate` default $95/h (loaded cost, editable).
- `manual_cost = manual_total_hours × engineer_rate` → ≈ $309.
- `run_cost = model cost (from AI Gateway usage for this run) + sandbox compute estimate` → measured
  where possible, e.g. $0.04.
- `money_saved = manual_cost − run_cost` → **"$309 saved on this change."**
- Annualized: `× changes_per_month × 12` (default 40/month, editable) → **"$148k/yr for a team doing
  40 changes a month."**

### 4.3 Money at risk (blast radius)
For each failing numeric money field:
`max |Δ| per record × accounts × runs_per_year` (defaults: 2.4M accounts, 12 runs/yr, editable).
→ **"This change would misstate up to $288,000/yr."** Shown only on FAIL, with the formula visible.

### 4.4 Dashboard (`/dashboard`)
Cumulative across runs: changes verified, bugs caught (by class), hours saved, dollars saved,
dollars at risk prevented, model spend, median run time, pass rate of AI-generated changes
first-try vs after fix loop.

---

## 5. Report page (`/report/[id]`)

Order on the page:
1. **Verdict banner** — PASS / FAIL, `n of m cases differ`, program name, run time.
2. **Impact strip** — time saved · money saved · money at risk (FAIL only) · run cost.
3. **Test suite** — sources (boundary / adversarial / samples), generated/valid/dropped, coverage map.
   Comparison row: *"Boundary + sample tests: 0 failures · Adversarial tests: 1 failure"* when that's true.
4. **Cases table** — id, source, reason chip, input (decoded by field), expected, actual, diff class, result.
   Filter: failures only.
5. **Code diff** — side-by-side original vs modified; clicking a failing case highlights the responsible line.
6. **AI explanation** — labeled.
7. **Evidence** — compiler version, flags, SHA-256 of both programs and input, timestamps, run log.
8. **Sign-off** — approve/reject/comment; status history; export.
9. **Run history** — linked runs from the fix loop.

Readable signed out via unguessable link. No secrets or customer data ever displayed.

---

## 6. Interfaces

### 6.1 REST API (agent-native)
| Method | Path | Purpose |
|---|---|---|
| `POST` | `/api/layout` | Parse program → `Layout` |
| `POST` | `/api/cases/generate` | Boundary + adversarial generation → validated `Case[]` |
| `POST` | `/api/verify` | Run + diff + classify; streams progress events (SSE); returns `runId` |
| `GET` | `/api/runs/:id` | Full `Run` JSON (for agents) |
| `POST` | `/api/runs/:id/explain` | AI explanation for failures |
| `POST` | `/api/runs/:id/signoff` | Approve/reject with comment |
| `GET` | `/api/stats` | Dashboard aggregates |

Progress events: `sandbox.ready · compile.original · compile.modified · run.original · run.modified · diff.done`.

### 6.2 Factory
- **Custom droid `cobol-verifier`** + **skill `verify-cobol-change`** (calls the API, writes
  `VERIFICATION_REPORT.md`, prints report link).
- **Skill `modernize-cobol`**: refactors a program, then invokes `verify-cobol-change`; on FAIL runs the
  fix loop (§3 ⑨).
- **Droid Exec in CI**: GitHub Action on PRs touching `*.cbl`/`*.cpy` → posts a check + comment with
  verdict, impact strip and report link.

### 6.3 Later
MCP server exposing `verify_cobol_change` so any agent (not only Factory) can call it.

---

## 7. Data model

```ts
type Field   = { name: string; start: number; length: number; pic: string;
                 kind: "alnum" | "numeric" | "signed" | "edited"; scale: number };
type Layout  = { recordLength: number; fields: Field[]; inferredBy: "parser" | "ai" };

type Case    = { id: number; record: string; source: "boundary" | "adversarial" | "sample";
                 reason: string };

type VersionResult = { compiled: boolean; compileLog: string; exitCode: number | null;
                       stdout: string; stderr: string; output: string[]; ms: number; sha256: string };

type CaseResult = { caseId: number; expected: string; actual: string;
                    outcome: "match" | "value_diff" | "missing_line" | "extra_line" | "crash" | "compile_error";
                    field?: string; diffClass?: "rounding" | "truncation" | "sign_lost" | "overflow"
                      | "scale_shift" | "format_only" | "other"; delta?: number };

type Impact  = { manualMinutes: number; runMs: number; timeSavedMin: number;
                 engineerRate: number; runCostUsd: number; moneySavedUsd: number;
                 annualSavedUsd: number; atRiskUsdPerYear?: number; assumptions: Record<string, number> };

type Run     = { id: string; program: string; createdAt: string; parentRunId?: string;
                 layout: Layout; cases: Case[]; dropped: { record: string; why: string }[];
                 original: VersionResult; modified: VersionResult; results: CaseResult[];
                 verdict: "PASS" | "FAIL"; explanation?: string; impact: Impact;
                 env: { compiler: string; flags: string[] };
                 signoff?: { status: "approved" | "rejected" | "changes_requested";
                             by: string; at: string; comment?: string } };
```
Storage: Vercel Blob (one JSON per run) + a small index for the dashboard.

---

## 8. Tech stack
Next.js 15 (App Router, TS, Tailwind) on Vercel · `@vercel/sandbox` (snapshot with GnuCOBOL) ·
AI SDK via **Vercel AI Gateway** · Vercel Blob · Factory droid/skills/Droid Exec · GnuCOBOL 3.2.

Repo layout:
```
src/lib/layout/      PIC/FD parser (deterministic)
src/lib/cases/       boundary generator, AI generator, validator
src/lib/sandbox/     snapshot create, compile+run
src/lib/diff/        field diff + classifier
src/lib/impact/      time/money/risk model
src/app/             /, /verify, /report/[id], /dashboard, /api/*
.factory/            droids + skills
cobol/samples/       INTCALC (+ more)
```

---

## 9. Quality bar / acceptance criteria
- [ ] Layout parser correctly parses INTCALC input and output records (unit tests).
- [ ] Boundary generator alone produces a case that catches the `ROUNDED` removal.
- [ ] `original` vs `modified` → FAIL, classified `rounding`, ACCT0001 41.67 vs 41.66.
- [ ] `original` vs `correct` → PASS.
- [ ] A modified program that doesn't compile → FAIL with compiler output shown.
- [ ] Invalid generated records are dropped and listed with a reason.
- [ ] Report shows time saved, money saved, run cost, and money at risk with editable assumptions.
- [ ] Report is reproducible: hashes + compiler version present; rerun yields the same verdict.
- [ ] Report link works signed out.
- [ ] Droid skill runs end to end and writes `VERIFICATION_REPORT.md`.
- [ ] Fix loop: modernize → FAIL → patch → PASS, with linked runs.
- [ ] Median run under 60s from snapshot.

---

## 10. Build order (maps to the day)
1. **Engine:** layout parser → boundary generator → validator → diff + classifier (pure TS, testable
   locally against `scripts/run-local.sh` outputs). *Owns correctness.*
2. **Sandbox runner** + snapshot; `/api/verify` with progress events.
3. **Report page** + impact model.
4. **AI:** adversarial generator + explanation via Gateway.
5. **Factory:** `verify-cobol-change` skill → `modernize-cobol` + fix loop → Droid Exec PR check.
6. **Sign-off, evidence export, dashboard.**
7. Second sample program (sign handling or field-size change) to show generality.

## 11. Out of scope for v1
Real mainframe connectivity (z/OS, JCL submission), CICS/IMS online transactions, VSAM/Db2,
EBCDIC/COMP-3, auto-merge, multi-tenant auth. All listed on the roadmap in PLAN.md §7.
