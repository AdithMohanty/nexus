# Demo script (about 4 minutes)

## Before you start
```bash
npm run dev
```
```bash
scripts/demo-reset.sh
```
The reset leaves one change, **Change CBACT04C**, with a hidden bug (`ROUNDED` added to the interest
calculation), not yet tested, and no history. Production code is never touched.

## Words on screen
- **Change**: your edited copy of a program. It is kept apart from production until a person approves it.
- **Test**: a named list of batch jobs that run in order. **Nightly batch cycle** (5 jobs: post
  transactions, calculate interest, back up, combine, reload accounts) and **Reports** (2 jobs).
- **Run test**: runs every job twice, once on production code and once with your change, on
  throwaway copies of production. Then it compares every output file field by field.
- **VERDICT**: PASS means the output is identical to production. FAIL lists every field that differs.

## 1. The problem (Review a change) → http://localhost:3000/app/carddemo/verify
1. Point at **What changed**: one word, `ROUNDED`, added to the interest formula. It looks harmless.
2. Test to run: **Nightly batch cycle** → press **Run test**.
3. Result: **FAIL 3/5 jobs**. INTCALC and COMBTRAN show 56 one-cent differences
   (`expected → actual`). "Code decides, not a model."

## 2. A droid fixes it (same page, right panel)
4. Press **◆ Run droid**. Narrate the steps as they light up: reads the skill → reads the code →
   runs the test → reads the diffs → edits the change → reruns.
5. About 30 seconds later: **VERDICT: PASS 5/5**, quoted from the run and not written by the model.

## 3. The Droid Factory → http://localhost:3000/app/carddemo/factory
6. Press **▶ Start the line (4 droids)**. Three droids start at once:
   - **Auditor** checks production on the Reports test → PASS
   - **Refactorer** modernizes the interest formula (named constant instead of 1200) → PASS
   - **Red team** sneaks in the `ROUNDED` bug on purpose → **FAIL, caught by the verifier**
   - Then the **Fixer** takes the Red team's change and repairs it → PASS
7. Point at the meters: about 1.5 minutes wall clock, 2× parallel, under 10¢ of model cost.
8. Approval queue: "AI writes the change. AI attacks the change. Code decides. A person approves."

## Reset between rehearsals
```bash
scripts/demo-reset.sh
```
