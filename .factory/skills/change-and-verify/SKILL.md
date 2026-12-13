---
name: change-and-verify
description: Change a COBOL batch program in a change set and prove the change with an executed regression suite (production vs change in isolated TEST regions, field-level data diffs). Loops edit → run → read diffs → fix until the suite passes. Uses only the workbench CLI.
---

# Change and verify a COBOL program

All commands: `npm run -s wb -- <command>` (the dev server must be running on `$WORKBENCH_URL`,
default `http://localhost:3000`). Project: `$WB_PROJECT` (default `carddemo`).

Never edit files under `projects/`. Never decide the verdict yourself.

## Steps

1. **Orient**: `wb status`. Pick the suite that runs the job using the program.
   CardDemo hints: job **INTCALC** runs **CBACT04C** (interest calculation, paragraph
   `1300-COMPUTE-INTEREST`); the **Nightly batch cycle** suite runs POSTTRAN → INTCALC → TRANBKP → COMBTRAN.
2. **Read** only what you need: `wb read CBACT04C --from 1 --to 60` to see the layout, then the
   paragraph you are changing. Search the source with `grep -n` on `projects/<project>/cbl/<PROG>.cbl` (read-only).
   If a change set is given, read its copy with `--change <cs>`.
3. **Baseline** (only if the task needs to know current behavior): `wb run "Nightly" ` with no `--change`.
4. **Edit** into a change set:
   `wb edit CBACT04C --change new --find "<exact existing text>" --replace "<new text>"`
   (or `--change <cs>` to continue an existing one). Use `\n` for line breaks, keep columns 8-72.
   It prints the change set id and `COMPILE OK` or the compiler errors. Fix compile errors first.
5. **Run**: `wb run "Nightly" --change <cs>`.
6. **Read the diffs**: each failing job lists data sets with changed records, the difference class
   (`rounding`, `truncation`, `sign_lost`, `overflow`, …) and examples `FIELD: expected → actual`.
   Explain in one or two sentences which statement causes it.
7. **Fix and rerun**: another `wb edit … --change <cs>`, then `wb run … --change <cs>`.
   Stop after PASS or after 3 attempts.
8. **Report** (short):
   - the `VERDICT:` line copied verbatim from the last `wb run`
   - change set id and the programs changed, with the final edit as a small before/after snippet
   - what the diffs showed on each attempt (one line each)
   - workbench link: `$WORKBENCH_URL/app/<project>/workbench`
   - "A person still approves this change before it reaches production."
