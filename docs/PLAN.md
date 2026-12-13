# COBOL Change Verifier: Hackathon Plan

> **Superseded:** the current plan is [PLAN-v2.md](PLAN-v2.md). This file is kept for positioning and submission text.


**Event:** Vercel × Factory, *Sleigh the Backlog*, San Francisco, Dec 13 2026 · **Submissions close 5:45 PM PT**
**Targets:** Overall prize (1st/2nd/3rd) + **Best use of Factory Primitives**. Vercel Board only if we finish early.
**Working name:** COBOL Change Verifier. Brandable options: **Parity**, **Twin Run**, **Ledgerproof**. Pick one by 2:00 PM.

> **Product spec:** [SPEC.md](SPEC.md) defines what we build. This file covers positioning, schedule, demo and submission.
>
> **Rule for the day:** build a real product first; the demo shows it. Every feature has to read on screen in under 5 seconds.

---

## 1. Positioning

### One-liner
**The verification layer for agentic mainframe modernization.**

### Tagline
Verify AI-generated COBOL changes before they reach production.

### The problem
Most core banking, insurance, payroll and government benefits processing still runs as COBOL batch
on mainframes. The people who wrote that code are retiring, and modernization projects are
famously slow, expensive and risky. AI coding agents can now read and rewrite COBOL quickly, so the
bottleneck has moved. **Writing the change is no longer the hard part. Proving it is safe is.**

Today, proving a change is safe is manual. For each change, a developer:

1. Works out the input record layout from the copybook or FD.
2. Builds test input files by hand, including edge cases.
3. Compiles and runs the old and new versions.
4. Compares the outputs line by line.
5. Writes up what passed and failed so a reviewer can sign off.

That takes hours per change, and it is exactly where agentic modernization stalls: regulated teams
can't ship AI changes they can't verify, and penny-level differences in money calculations are the
bugs that slip through.

### What we built
An agentic workflow that does steps 1–5 automatically in minutes:

- A **Factory droid** reads both programs, extracts the record layout, and **generates adversarial
  test data** designed to make the old and new versions disagree.
- **Vercel Sandbox** compiles and runs both versions with GnuCOBOL in an isolated microVM.
- A **deterministic diff** decides PASS or FAIL. The model never decides the verdict.
- A **shareable, audit-ready report** shows every case, the money impact, the line that caused each
  difference, and an approve/reject sign-off.

### Who it helps
- **Mainframe teams** at banks, insurers and government agencies adopting AI for modernization.
- **Modernization vendors and SIs** that need evidence that a migration preserved behavior.
- **Reviewers, auditors and change boards** who must sign off on changes to systems of record.

### Why it matters beyond the demo
Every agentic mainframe workflow (refactoring, COBOL-to-Java migration, copybook changes,
compiler upgrades) needs the same thing at the end: **behavioral equivalence evidence**. We built that
layer once, as a tool an agent can call, so any modernization agent can check its own work.

### The story in one line
**AI writes the change. AI attacks the change. Code decides. A person approves.**

---

## 2. Judging fit (3 × 10 points, equal weight; ties go to usefulness, then impact)

| Criterion | Our answer | What's on screen |
|---|---|---|
| **Usefulness** | The output *is* a check: every case, expected vs actual, verdict, sign-off. Rerunnable with your own input. | Report + Approve button |
| **Creativity** | Instead of trusting the AI rewrite, a second agent **attacks** it with adversarial edge cases (rounding, truncation, sign, overflow). | Hand-written tests miss it; adversarial tests catch it |
| **Impact** | Hours of manual test-building → minutes, for cents per run. One cent × millions of accounts is real money. | Blast-radius $ figure, cost per run |

**Best use of Factory Primitives:** a custom droid + skill produces a useful artifact (the verification
report), and validation is the whole product: generated records are checked against the layout in
code, and the verdict comes from a deterministic diff. Video timestamp **2:15**.

---

## 3. Factory vs Vercel

| Factory | Vercel |
|---|---|
| Custom droid **`cobol-verifier`** + skill **`verify-cobol-change`**: extract layout, generate adversarial cases, validate, call API, write report, explain failures | **Sandbox** compiles and runs both COBOL versions in isolated microVMs (from a snapshot with `cobc` preinstalled) |
| **Droid as modernizer**: the droid produces the "modernized" program, then verifies its own change | **Next.js app** on Vercel: one-click demo, live run log, report pages |
| **Droid Exec** in CI: every PR touching a `.cbl` file gets a verification check | **AI Gateway** for all model calls; cost per run shown in the report and the logs |
| Factory Automations (Automated QA / Droid Control) if they replace the GitHub Action | **Blob** stores reports so share links persist |

> **Honesty rule:** only claim in the submission what Factory actually did. If Claude Code writes most of
> the app, say Factory did the modernization, test generation, verification and CI, not "built the app".

---

## 4. Demo upgrades (what makes it look like a product)

| # | Upgrade | Why | Cost |
|---|---|---|---|
| 1 | **Impact strip** at the top of every report (model in [SPEC.md §4](SPEC.md)): **time saved** (`3h 15m manual → 2m 10s measured`), **money saved** (`$309 this change · $148k/yr at 40 changes/month`), **run cost** (`$0.04` from Gateway), and on FAIL **money at risk** (`1¢ × 2.4M accounts × 12 = $288,000/yr`). Assumptions editable with sliders; formulas visible | Judges score impact; one cent alone is forgettable | Low |
| 2 | **Hand-written vs adversarial**: typical 7 tests ✅ pass, bug missed; droid's 25 tests ❌ 1 fails, bug caught. Each case shows a reason chip ("rounding boundary", "max value") | Makes the creativity score visible | Low |
| 3 | **Live run log** streamed to the page: `booting microVM → compiling ORIGINAL ✓ → compiling MODIFIED ✓ → running 25 cases…`, rows turning green, one red | Turns waiting into the show | Medium |
| 4 | **Sandbox snapshot** with GnuCOBOL preinstalled | Removes the ~60s install from every run | Low (confirm with mentors) |
| 5 | **Click red row → jump to the changed line** in a side-by-side diff, AI explanation pinned beside it | The "aha" moment | Medium |
| 6 | **PR-check framing**: UI styled like a PR review; 10s video shot of a red check comment from Droid Exec | Banks don't paste code into websites | Medium |
| 7 | **Approve / Reject sign-off** with reviewer name, timestamp, exportable audit record | "Audit-ready" is what a bank buys | Low |
| 8 | **One-click landing**: headline + **Run the demo** button that loads and runs the sample | The 4:30 cold test must work with zero reading | Low |
| 9 | **Real public program** (AWS CardDemo `CBACT04C` interest calc) as a second sample | Kills "it's a toy" | High (VSAM); only if it runs |

---

## 5. Architecture

```
  Developer / PR ─▶ Factory droid `cobol-verifier`
                    (modernize → extract layout → adversarial cases → validate in code)
                         │ POST /api/verify  (streams progress)
                         ▼
                    Vercel app (Next.js) ──▶ Vercel Sandbox (snapshot w/ GnuCOBOL)
                         │                    compile + run original & modified on same input
                         ▼
                    Diff engine (deterministic, field-by-field)
                         ▼
                    /report/[id] (Blob): verdict, $ impact, cases, diff, AI explanation, sign-off
```

Two ways in, same engine: **web UI** (judges, demo link; tests generated via AI Gateway) and
**Factory droid / Droid Exec** (CLI and CI).

---

## 6. Components

### 6.1 Sample program: INTCALC (`cobol/samples/intcalc/`)
Reads accounts (ID, balance, annual rate) and writes monthly interest.
- `original.cbl`: `COMPUTE WS-INT ROUNDED = IN-BAL * IN-RATE / 12`
- `modified.cbl`: "AI-modernized" refactor that **drops `ROUNDED`** → truncation
- `correct.cbl`: same refactor, `ROUNDED` kept → PASS
- Record: 22 chars. Account 1–8 `X(8)`, balance 9–17 `9(7)V99`, rate 18–22 `9V9999`.
- Catch: `ACCT000100100000000500` → 10,000.00 × 5% / 12 → **41.67 vs 41.66**.
- ✅ Verified locally with GnuCOBOL 3.2 (`scripts/run-local.sh`): modified = FAIL on 1 of 7, correct = PASS.

### 6.2 Test generation (droid skill, or app via AI Gateway)
Prompt: extract layout from FD/copybook; generate 25 records most likely to expose differences
(rounding boundary, zero, max values/overflow, smallest non-zero, typical); return JSON
`{ layout, cases: [{ id, reason, record }] }`; exact record length; no invented fields.
Always include the fixed known-edge cases too.

### 6.3 Validation (code, not AI) — `scripts/validate-cases.mjs`
Exact record length; numeric fields digits only; drop and log invalid cases. Shown in the report as
"N generated, M valid, K dropped".

### 6.4 Sandbox runner — `/api/verify`
Create sandbox from snapshot → write programs + input → `cobc -x` (fixed format, **no `-free`**) →
run both → return outputs. Compile errors and crashes are a valid FAIL. Stream each step.

### 6.5 Diff engine
Line-by-line then field-by-field. Flags differing line counts, crashes, compile failures.
`PASS` only if every case matches.

### 6.6 AI explanation (labeled)
Per failing case: the changed clause, its line, which inputs it affects. Never decides the verdict.

### 6.7 Report — `/report/[id]`
Verdict banner · $ blast radius · hand-written vs adversarial comparison · per-case table with reason
chips · side-by-side code diff · AI explanation · cost per run · Approve/Reject · export Markdown.
Readable signed out.

---

## 7. Roadmap slide (say it in the video, don't build it)
The same verification layer extends to the rest of the mainframe estate:
- **Data:** COMP-3 packed decimal, signed fields, EBCDIC, copybook-driven layouts
- **Runtime:** JCL job steps, VSAM files, CICS transactions, Db2 SQL
- **Migrations:** COBOL → Java/C# equivalence checks; compiler and runtime upgrades
- **Pipelines:** a required check on every PR; evidence bundles for change boards and auditors

---

## 8. Schedule (PT)

| Time | Goal | Done when |
|---|---|---|
| 10:00–11:45 | Redeem **Pro trial + $50 Gateway** on one team; Factory + Gateway connected | Gateway logs show a request |
| 10:45 | Walkthrough: ask about **cobc in Sandbox, snapshots, Factory Automations for PRs** | Answers written down |
| **11:45** | GnuCOBOL in Sandbox, then snapshot it | `cobc --version` runs; SQL fallback if not by 12:15 |
| 12:15 | UI shell against mocked `/api/verify` (real local outputs) | Landing + report render |
| **1:00** | One working example end to end | 41.67 vs 41.66 in the report |
| 1:00–2:00 | Droid test generation + validation; hand-written vs adversarial view | 25 valid cases |
| 2:00–3:00 | Live log, $ blast radius, deploy, signed-out access | Public link works |
| **3:00** | Correct change → PASS; diff jump; AI explanation | PASS and FAIL both work |
| 3:00–4:30 | Droid as modernizer + verifier; Droid Exec PR check; sign-off | Droid writes the report |
| **4:30** | Another team runs the link cold | Worked without help |
| 5:00 | Record video, local backup of best run, upload | Public/Unlisted YouTube |
| **5:35** | Submit, save confirmation | Confirmation saved |

**Cut order if behind:** CardDemo → Approve button → real PR check (use a screenshot) → Blob (URL-encode report) → diff jump.
**Never cut:** the rounding catch, hand-written vs adversarial, $ blast radius, live log, deployed link, video.

---

## 9. Fallback: SQL rewrite verification (decide by 12:15)
Same story, report and UI; engine swaps to SQLite/Postgres in Sandbox. Catch: AI "optimizes" a query
and turns `LEFT JOIN` into `INNER JOIN`, silently dropping customers with no orders.
Pitch: "Verify AI-rewritten Db2 queries before they reach production."

---

## 10. Demo video (≤ 3:00)

| Time | Show | Say |
|---|---|---|
| 0:00–0:15 | Two COBOL files side by side | "AI agents can rewrite mainframe code in seconds. Proving the rewrite is safe still takes a developer hours." |
| 0:15–1:00 | Droid modernizes the program, then verifies it; live log in the app | "The droid reads the record layout and generates test data designed to break the new version. Vercel Sandbox compiles and runs both." |
| 1:00–1:30 | Hand-written ✅ vs adversarial ❌; red row → changed line; $ blast radius | "Typical tests pass. The droid's tests catch it: 41.67 vs 41.66. The rewrite dropped ROUNDED. Across 2.4 million accounts that's $288,000 a year." |
| 1:30–2:15 | Correct change → PASS → Approve; PR check shot | "When the change is right, you get a clean PASS and an audit record a reviewer can sign. It runs on every pull request." |
| 2:15–2:40 | **How we validated it** | "Generated tests are checked against the layout in code. The verdict comes from a deterministic diff, never the model." |
| 2:40–3:00 | Impact strip + dashboard, then roadmap | "Three hours of manual testing became two minutes and four cents: about $300 saved per change, $148,000 a year for one team, and a $288,000 error caught before production. Next: JCL, VSAM, Db2 and COBOL-to-Java. The verification layer for agentic mainframe modernization." |

---

## 11. Submission text (draft)

**Project name:** COBOL Change Verifier *(or chosen brand name)*

**Tagline:** The verification layer for agentic mainframe modernization.

**What we built:**
AI agents can now rewrite COBOL quickly, but regulated teams can't ship changes they can't verify, so
modernization still stalls at manual testing. We built an agentic workflow that proves whether a
changed COBOL program behaves exactly like the original. A Factory droid modernizes a program, reads
the record layout, and generates adversarial test data designed to make the old and new versions
disagree. Vercel Sandbox compiles and runs both versions with GnuCOBOL on the same inputs, and a
deterministic diff produces an audit-ready report: every case, the money impact of any difference,
the line that caused it, and an approve/reject sign-off. The same check runs on every pull request.

**Who it helps:** Mainframe teams at banks, insurers and government agencies adopting AI for
modernization; the vendors running those migrations; and the reviewers and auditors who must sign off.

**What Factory did:** A custom droid and skill that modernize the program, extract the record layout,
generate and validate adversarial test cases, call the verifier, write the report and explain
failures. Droid Exec runs the same workflow in CI on every PR that touches COBOL.

**What Vercel did:** Sandbox runs the COBOL compiler and both programs in isolated microVMs. The
Next.js app and shareable report pages are deployed on Vercel. AI Gateway powers every model call,
and its logs give the cost per verification. Blob stores the reports.

**Try it:**
1. Open [deployment link] and click **Run the demo**.
2. **Expected:** FAIL. Typical tests pass, but the generated tests catch case `ACCT0001`: 41.67 vs 41.66 (`ROUNDED` was removed).
3. Click **Load correct change** → Run. **Expected:** PASS, ready for sign-off.

**How we validated it:** Generated records are checked against the extracted layout in code before
they run. The verdict comes only from a deterministic diff. AI generates tests and explains failures;
a person approves the change.

**Challenge:** Best use of Factory Primitives, video timestamp **2:15**.

---

## 12. Free resources: use all of them

| Resource | How we use it |
|---|---|
| **Pro trial** (credits.vercel.sh) | Redeem first, same team as everything. Higher function/Sandbox limits |
| **$50 AI Gateway** (credits.vercel.sh) | Test generation, explanations, droid calls; cost per run in the report |
| **AI Gateway logs** | Video shot proving real model calls and cost |
| **Vercel Sandbox + snapshots** | Core engine; snapshot kills cold-start install |
| **Vercel Blob** | Persistent shareable reports |
| **Factory free plan via Gateway** | No API key; droid spends Gateway credits |
| **Factory skills / custom droids / Droid Exec** | What the Factory challenge judges |
| **Factory Automations** (Automated QA, Droid Control) | Possible PR check without hand-writing an Action |
| **Vercel MCP / Vercel plugin** | Droid can deploy and inspect the app |
| **Mentors + 10:45 walkthrough** | Unblock Sandbox/cobc/snapshots early |
| **Vercel Board** ($200/person) | Only if a Board task can trigger the droid cheaply, after 3:00 |
| **Orion raffle + keyboards** | Automatic for every person on a winning roster; list all teammates |

---

## 13. Risks

| Risk | Plan |
|---|---|
| GnuCOBOL not installable in Sandbox | Decide by 12:15 → SQL fallback |
| Slow cold start | Snapshot; pre-warm before judging; local recording of best run |
| Malformed generated records | Validate in code; drop and log |
| Generated tests miss the rounding case | Always include fixed known-edge cases |
| Deployment needs login | Check deployment protection; test signed out at 4:30 |
| Credentials on screen | Record in a clean window; review before upload |
| Overclaiming Factory's role | Follow the honesty rule in §3 |
| Employer conflict | Public sample programs only; no employer code, data or internal knowledge |

---

## 14. Final checklist
- [ ] Project name + full roster (1–4)
- [ ] What we built, who it helps, what Factory and Vercel each did
- [ ] Working deployment, sample input, steps, expected result
- [ ] YouTube video ≤ 3 min, Public/Unlisted, in project links
- [ ] Challenge name + timestamp 2:15 in description
- [ ] Video and deployment tested signed out; no credentials on screen
- [ ] Submission confirmation saved; primary contact reachable

## Resources
- Guide: https://sleigh-backlog-deck.vercel.app/guide · agent list: https://sleigh-backlog-deck.vercel.app/resources.txt
- Submit: https://community.vercel.com/hackathons/sleigh-the-backlog/rules · Credits: https://credits.vercel.sh
- Sandbox: https://vercel.com/docs/sandbox/quickstart · AI Gateway: https://vercel.com/docs/ai-gateway/getting-started
- Droid + Gateway: https://vercel.com/docs/ai-gateway/coding-agents/droid
- Factory skills: https://docs.factory.com/harness/skills · custom droids: https://docs.factory.com/harness/subagents
- Droid Exec: https://docs.factory.com/droid-exec/overview · Automations: https://docs.factory.com/automations/automated-qa
- AWS CardDemo (public mainframe sample app): https://github.com/aws-samples/aws-mainframe-modernization-carddemo
