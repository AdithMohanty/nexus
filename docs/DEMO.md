# Demo script (about 4 minutes)

## Before you start
```bash
npm run dev
```
```bash
scripts/demo-reset.sh
```
The reset leaves two changes, not yet tested, and no history: **Change CBACT04C** (a hidden `ROUNDED`
in the interest calculation) and **Modernize interest, posting and xref listing** (three programs, see 2b). Production code is never touched.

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

## 2b. Bigger change: three programs, four red tests (optional, about 3 minutes)
Pick **Modernize interest, posting and xref listing** in *Changes to review*. It is a refactor of
three programs that should change nothing, but each one has a realistic mistake:

| Program | Refactor | Mistake | Red test |
|---|---|---|---|
| CBTRN02C (POSTTRAN) | IF/ELSE → EVALUATE for credits and debits | `SUBTRACT` instead of `ADD` on debits flips their sign | Transaction posting, Interest calculation, Nightly |
| CBACT04C (INTCALC) | monthly rate in its own field `WS-MONTHLY-RATE` | `PIC V9(4)` truncates 25%/1200 to 0.0208 | Interest calculation, Nightly |
| CBACT03C (READXREF) | flatter read loop | prints the last xref record twice at end of file | Master file listings |

1. Run **Transaction posting**: FAIL, `sign_lost` on `ACCT-CURR-CYC-DEBIT` (-70.77 → 70.77), rejects change.
2. Press **◆ Run droid**. The task names all four tests that run these programs.
3. What to point at (recorded run `drmxmjw1m5ek4o`, about 3 minutes, about 8¢):
   - the droid diffs all three programs and fixes all three at once → **Transaction posting PASS**
   - **Interest calculation still FAILS, 1/2**: interest is 100× too big. The droid's own one-line
     `COMPUTE` ran past column 72, so the compiler kept only `12` of `/ 1200`.
     "The AI made a mistake. The verifier caught it, not a person."
   - it reads the diff, puts the statement back on two lines → all four tests **PASS**
4. A live droid can take a different path. To show this exact run, press **▶ Replay recorded run (20 steps)**.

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
