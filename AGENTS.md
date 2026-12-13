# AGENTS.md

## What this is
**Nexus**, a **COBOL change verifier and workbench**. It runs a real mainframe batch system (AWS CardDemo:
31 COBOL programs, 38 JCL jobs, VSAM KSDS + alternate indexes, GDGs) on **zsim**, a simulated
z/OS batch environment (JCL, IDCAMS, SORT, IEBGENER, PROCs) compiled with **GnuCOBOL**.

A change is verified by running the production programs and the changed programs side by side
in isolated TEST regions cloned from PROD, then diffing every data set they write field by field.
The verdict comes from that execution, never from a model.

- Workbench UI: `http://localhost:3000/app/carddemo/workbench`
- Vercel: **Sandbox** hosts the simulated mainframe (`ZSIM_SHELL=sandbox`), **AI Gateway** serves
  the models (Claude Haiku 5.5), **Blob** stores suites, change sets and runs (private).
  Locally the same code runs on the local filesystem and a local GnuCOBOL.

## Commands
```bash
npm run dev            # Next.js app on :3000 (needed by the wb CLI)
npm test               # vitest (engine + zsim)
npm run lint
npm run -s wb -- help  # workbench CLI: read, change sets, edit, run suites
```

## Hard rules
1. **Never edit `projects/*/cbl`, `projects/*/cpy`, `projects/*/jcl` or `projects/*/data`.** These are production.
2. Change COBOL **only through change sets**: `npm run -s wb -- edit <PROG> --change <cs|new> --find … --replace …`.
3. **Verdicts only from `wb run`.** Quote its `VERDICT:` line verbatim. Never claim a change is safe without a run.
4. Fixed-format COBOL: sequence area 1-6, indicator 7, code in columns 8-72. Keep the original indentation.
5. Online CICS programs (`CO*`) can be read and analyzed but not executed here. Batch programs are `CB*`.
6. Keep runs cheap: read only the paragraphs you need (`wb read --from --to`), run the smallest suite that covers the change.

## The change-and-verify loop
Use the skill in `.factory/skills/change-and-verify/SKILL.md`:
status → read → edit into a change set → run the suite against the change → read field diffs →
fix → rerun until PASS (max 3 attempts) → report verdict, change set id and workbench link.

## Code map
- `src/lib/zsim/` simulator (JCL, catalog, VSAM, GDG, sort, IDCAMS, sandbox shell)
- `src/lib/app/regress.ts` suites, change sets, regression runner; `summary.ts` compact run summary
- `src/lib/agent/agent.ts` in-app agent (AI SDK `ToolLoopAgent`, edits need human approval)
- `src/lib/droid/runner.ts` headless `droid exec` runs started from the workbench
- `src/app/api/projects/[id]/…` HTTP API used by the UI and `scripts/wb.mts`
