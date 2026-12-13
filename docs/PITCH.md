# Pitch, submission and demo

Built for **Sleigh the Backlog** (Factory × Vercel), SF, Dec 13 2026. Submissions close **5:45 PM PT**.
Format follows the [builder guide](https://sleigh-backlog-deck.vercel.app/guide): sections 06 (Submit) and 07 (Judging & awards).

---

## 1. The pitch (≈60 seconds, said out loud)

> Banks still run their money on COBOL. Every night a batch job somewhere computes interest on
> millions of accounts, and the code doing it is older than most of us.
>
> AI agents can now change that code in seconds. That's not the hard part anymore. The hard part is
> proving the change didn't break anything. Today that's a person building test files by hand,
> running the old and new program, and comparing printouts line by line. It takes hours per change,
> and it's where modernization stalls.
>
> So we built Nexus, the check. We run a real mainframe batch system, AWS CardDemo, 31 COBOL programs and
> 38 JCL jobs, on a simulated mainframe inside Vercel Sandbox. When you change a program, we clone
> production into test regions, run the old and new code side by side, and diff every data set they
> write, field by field.
>
> The verdict comes from running the jobs, not from a model. A Factory droid can then read the diffs,
> fix the change and rerun until it passes. And a person still approves it before anything reaches
> production.

**Name:** Nexus

**One-liner:** AI writes the COBOL change. The mainframe runs it. Code decides. A person approves.

**Tagline for the submission card:** *Nexus is a COBOL change verifier: run production and your change side by
side on a simulated mainframe and see every field that moved.*

---

## 2. Key components

| Layer | Component | What it does | Where you see it |
|---|---|---|---|
| **Ours** | **zsim** (`src/lib/zsim/`) | Simulated z/OS batch: JCL, PROCs, IDCAMS, SORT, IEBGENER, VSAM KSDS + alternate indexes, GDGs. Compiles COBOL with GnuCOBOL. | `SUBMIT INTCALC`, Jobs panel, `BROWSE <dsn>` |
| **Ours** | **Regression runner** (`src/lib/app/regress.ts`) | Clones PROD into isolated TEST regions, runs production vs changed programs, diffs every written data set by field, proves PROD untouched. | ▶ Run tests (F5), Verify screen |
| **Ours** | **Change sets** | The only way code changes. Production files are never edited. | Workbench editor, `wb edit` |
| **Ours** | **Workbench** (Next.js) | Three screens: Projects → Workbench (mainframe IDE in the browser) → Verify (proof + fix). | `/app`, `/app/carddemo/workbench`, `/app/carddemo/verify` |
| ◆ **Factory** | **Droid** `cobol-engineer` + **skill** `change-and-verify` + **AGENTS.md** | Follows the loop: read → run suite → read field diffs → edit change set → rerun until PASS (max 3). Works only through the `wb` CLI, so it can't touch production. | "Fix it with a Factory droid" panel |
| ◆ **Factory** | **Droid Exec** | Headless `droid exec` runs started from the workbench, streamed live and saved as a replayable recording. | Droid console, ▶ Replay recorded run |
| ▲ **Vercel** | **Sandbox** | Hosts the simulated mainframe and GnuCOBOL (`ZSIM_SHELL=sandbox`). | Test run steps tagged ▲ Sandbox |
| ▲ **Vercel** | **AI Gateway** | Serves Claude Haiku 5.5 to both the droid and the in-app agent, with cost per run. | Token/cost meter, Gateway logs |
| ▲ **Vercel** | **AI SDK** | In-app agent ("✦ Ask AI why") with tools over the analysis and suites; edits need a human Approve. | Assistant panel |
| ▲ **Vercel** | **Blob** (private) | Stores suites, change sets and run evidence. | Save change set step |

**Division of labour, in one sentence:** Factory is the engineer, Vercel is the environment, and the
verdict comes from executed jobs and data diffs.

---

## 3. How this maps to the rubric (30 points, 3 × 10)

| Criterion | What judges ask | Our answer, shown on screen |
|---|---|---|
| **Usefulness** | Can the owner use and check the result? One real task. | Real task: change the interest calc in CBACT04C. The owner sees the exact field that moved (`ACCT-CURR-BAL 1764.21 → 1764.22`), the job, the record, and "PROD untouched: yes". |
| **Creativity** | Which creative choice made the result better? | Running a whole mainframe batch system (JCL, VSAM, GDGs) in a sandbox and verifying by **execution + field-level data diff** instead of asking a model "is this safe?". The droid is boxed into a CLI that can't touch production. |
| **Impact** | What changed? Time, quality, or what's now possible. | Manual check: ~3h 15m per change (our estimate, broken down in §6). Droid fix + verified rerun: **42 s, $0.024** (measured, recorded run `drmxmff4lqhm8k`). A one-cent rounding bug across 28 accounts caught before production. |

Tie-breakers are usefulness, then impact: lead with the real task and the measured numbers.

**Challenge entry: Best use of Factory Primitives** — "Show a Droid or Workstream producing a useful
artifact and explain how you validated it." Our artifact is the fixed change set plus the passing
suite run. Validation: the droid quotes `VERDICT:` lines produced by `wb run` (executed jobs + diffs),
never its own judgment. Put the video timestamp in the description (see §5, 1:30).

---

## 4. Submission text (their format)

Fields from guide section 06. Fill the `TODO`s before 5:35.

- **Project name:** Nexus
- **Roster:** TODO (1–4 builders)
- **Deployment:** TODO (Vercel URL, tested signed out)
- **Video:** TODO (YouTube, Public or Unlisted, ≤ 3:00)
- **Challenge:** Best use of Factory Primitives · timestamp **1:30**

**We built this for…** teams that maintain COBOL batch systems (banks, insurers, government) and want to
use AI to change that code without guessing whether the change is safe.

**Before, the team had to…** work out record layouts from copybooks, build test files by hand, compile
and run the old and new programs, compare outputs line by line, and write it up for sign-off. Hours
per change, and penny-level rounding bugs still slip through.

**Factory did…** the engineering: a custom droid (`cobol-engineer`) with the `change-and-verify` skill
and AGENTS.md reads the program, runs the regression suite, reads the field diffs, fixes the change set
and reruns until it passes, all through our `wb` CLI. **Vercel did…** the environment: Sandbox runs the
simulated mainframe and GnuCOBOL, AI Gateway serves Claude Haiku 5.5 with per-run cost, the AI SDK
powers the in-app agent, Blob stores change sets and run evidence, and the app is hosted on Vercel.

**To try it, open…** `<deployment>/app` → **CardDemo** → **Open workbench**. Open **CBACT04C**, go to
line 464, change `COMPUTE WS-MONTHLY-INT` to `COMPUTE WS-MONTHLY-INT ROUNDED`, press **▶ Run tests**.
**Expected:** `FAIL 2/4`, INTCALC and COMBTRAN balances differ by 1¢, PROD untouched. Then **Verify this
change →** → **▶ Replay recorded run** to watch the droid fix it to `PASS 4/4`.

**Sample input:** the one-line change above (adds `ROUNDED` to the monthly interest COMPUTE).

**We verified…** every verdict by running the production and changed jobs in cloned TEST regions and
diffing every data set they write, field by field; production data is checked unchanged after each run.
**A person still decides** whether the change ships: the droid and agent can propose and explain, and
edits in the app need an explicit Approve.

**Challenges and timestamps…** Best use of Factory Primitives at 1:30 (droid fixes the change and the
suite goes FAIL → PASS).

---

## 5. Demo / video script (≤ 3:00)

Guide rules: first 15 s on the original task, run the workflow by 1:00, show the check by 1:30, then a
harder case, a measurable improvement, or challenge evidence.

| Time | Screen | Say |
|---|---|---|
| **0:00–0:15** | **"Today" screen** (`/today`, §6) | "This is how a COBOL change gets checked today: copybook printout, hand-built test file, two job outputs compared by eye. About three hours, per change." |
| 0:15–0:30 | **Projects** (`/app`) | "This is AWS CardDemo, a real card-processing batch system: 31 COBOL programs, 38 JCL jobs, VSAM files. It runs on our simulated mainframe in Vercel Sandbox." |
| 0:30–1:00 | **Workbench** | `SUBMIT INTCALC` in `COMMAND ===>` (job shows in Jobs). Open CBACT04C, line 464, add `ROUNDED`. Press **▶ Run tests**. "Looks harmless. Let's run it." Steps light up: Save change set → Compile → Clone TEST regions → Run side by side → Diff → Verdict. |
| **1:00–1:30** | **Verify** → red INTCALC cell → ACCTDATA diff | **The check.** "FAIL. 28 balances off by one cent: `1764.21 → 1764.22`, classed as rounding. Production untouched. That's the bug that slips through a manual check." |
| **1:30–2:15** | **Fix it with a Factory droid** (live ◆ Run droid, or ▶ Replay) | **Challenge evidence.** "A Factory droid with our skill takes over. It reads the program, runs the suite, reads the diffs, removes ROUNDED, reruns." Show `VERDICT: FAIL 2/4` → `VERDICT: PASS 4/4 PROD untouched: yes`. Progression strip red → green. |
| 2:15–2:40 | Droid summary + AI Gateway logs | **Impact.** "42 seconds, two cents in model calls, versus about three hours by hand. And the verdict isn't the model's opinion. It's the jobs." |
| 2:40–3:00 | Back to Verify, "A person still approves" | "Factory is the engineer, Vercel is the environment, the mainframe decides, and a person approves. Next: real test LPARs through z/OSMF." |

Recording notes: record in a clean window (no keys, no email), set CBACT04C back to production first,
save a local copy of the best run in case the live demo stalls.

---

## 6. The "Today" screen (first 15 seconds)

Built: **`/today`** ([src/app/today/page.tsx](../src/app/today/page.tsx)). Static, no interaction, fits one
1440×900 screen; its "Now with Nexus →" button goes to Projects, which is the 0:15 cut.
Its job is to make the before-state obvious in one glance. Layout sketch:

```
┌─ HOW A COBOL CHANGE GETS CHECKED TODAY ──────────────────────────────────────────┐
│                                                                                  │
│  1  Work out the record layout from the copybook ........................ 30 min │
│        (printout of CVACT01Y.cpy with highlighter marks)                         │
│  2  Hand-build test input, guess the edge cases ......................... 60 min │
│        (a fixed-width .dat file typed in an editor)                              │
│  3  Compile and run old + new versions, submit the JCL .................. 30 min │
│  4  Compare the two outputs line by line ................................ 45 min │
│        (two spool listings side by side, one cent buried in row 1,204)           │
│  5  Write it up so someone can sign off ................................. 30 min │
│                                                                                  │
│                         ≈ 3h 15m per change  ·  our estimate                     │
│        and a 1¢ rounding error across 28 accounts can still get through          │
└──────────────────────────────────────────────────────────────────────────────────┘
```

Then cut straight to the Projects screen. Keep the "our estimate" label: the guide asks for a fair
comparison, and the after-number (42 s, $0.024) is measured.

---

## 7. Submission checklist (from the guide)

- [ ] Project name and full roster (1–4)
- [ ] What we built, who it helps, what Factory and Vercel each did (§4)
- [ ] Working deployment, one sample input, steps to try it, expected result (§4)
- [ ] YouTube video ≤ 3:00, Public or Unlisted, in project links
- [ ] Challenge name + timestamp in the description (Factory Primitives, 1:30)
- [ ] Video and deployment tested **signed out**; no credentials or private data on screen
- [ ] Another team tried the demo link (guide: 4:30)
- [ ] Submit by 5:35, save the confirmation, primary contact reachable
