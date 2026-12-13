# End-to-end demo workflow

Three screens, in order: **1 Projects → 2 Workbench → 3 Verify** (top-right nav).
Everything below runs live and costs nothing except the two AI steps (marked 💲).

## Before recording
- `npm run dev` (restart it after pulling: `next.config.ts` holds the old-URL redirects).
- In the Workbench, set CBACT04C back to production if a droid already fixed it (the change set
  "Change CBACT04C" should show **same as production** on Verify before step 4).

## 1. Projects (`/app`) — "what this is and what it's built on"
- Show the **CardDemo** card: 31 programs, 38 JCL jobs, 20k lines, PROD online, last run.
  If PROD is not started, press **Start PROD region** (seeds data, runs the setup jobs).
- Scroll to **Built on Factory and Vercel**: each row is a component, what it does, where it
  shows up in the UI, and its live status from this server (Sandbox, AI Gateway + model price,
  AI SDK agent, Blob, Factory Droid, change-and-verify skill).
- Say: every ▲ (Vercel) and ◆ (Factory) tag you see later is the same component, lit up while it works.

## 2. Workbench (`/app/carddemo/workbench`) — "a mainframe IDE in the browser"
1. Explorer: open **CBACT04C** (interest calculation). Show the status bar tags (Sandbox, Blob, Gateway).
2. Mainframe feel: type `SUBMIT INTCALC` in `COMMAND ===>` → job appears in **Jobs** → click its
   JOBID → output opens as a tab (steps, DISP, spool). Type `BROWSE AWS.M2.CARDDEMO.ACCTDATA.VSAM.KSDS`
   → the VSAM file opens decoded by its COBOL layout.
3. Make the risky change: line 464, `COMPUTE WS-MONTHLY-INT` → `COMPUTE WS-MONTHLY-INT ROUNDED`.
4. Press **▶ Run tests** (F5). The **Test run** panel lights up each step with its component:
   Save change set (Blob) → Check PROD (Sandbox) → Compile (GnuCOBOL) → Clone TEST regions →
   Run jobs side by side → Diff every data set (diff engine) → Verdict.
   Result: **FAIL 2/4**, INTCALC and COMBTRAN balances differ, **PROD untouched**.
5. 💲 (optional) **✦ Ask AI why** → the assistant panel opens on the right (Claude Haiku 5.5 via
   Vercel AI Gateway, AI SDK agent). Its tool cards show which component runs each step and the
   token/cost meter in the header. Point out: it explains, it doesn't decide the verdict.
6. Press **Verify this change →**.

## 3. Verify (`/app/carddemo/verify`) — "proof, then a Factory droid fixes it"
1. **What changed**: the one-line diff (− without ROUNDED / + with ROUNDED).
2. **What happens when you press Run suite**: the 7 steps with their components (hover a tag).
3. **Progression** + **Cases**: click the red INTCALC cell → **Data set differences** → expand
   ACCTDATA: `ACCT-CURR-BAL 1764.21 → 1764.22`, class **rounding**. This is the money moment.
4. 💲 **Fix it with a Factory droid** (right): the panel lists the loop it will follow
   (AGENTS.md + change-and-verify skill → wb read → wb run → read diffs → wb edit → rerun).
   - Live: **◆ Run droid** (local only, ~40 s, ~$0.02 on Haiku 5.5). Steps stream in with tags:
     Loading the skill · Reading COBOL · Running the suite in TEST regions · Editing the change set.
     Verdict lines appear verbatim: `VERDICT: FAIL 2/4` then `VERDICT: PASS 4/4 PROD untouched: yes`.
   - Safe fallback / on Vercel: **▶ Replay recorded run** plays the real recorded run step by step.
5. After the run the page refreshes: the Progression strip goes red → green, What changed is back to
   "same as production", and the droid's summary ends with "A person still approves this change".

## Closing line
Factory is the engineer (droid + skill + AGENTS.md, working only through the workbench CLI).
Vercel is the environment (Sandbox runs the mainframe, AI Gateway serves the model, Blob stores the
evidence, AI SDK runs the in-app agent). The verdict always comes from executed jobs and data diffs.
