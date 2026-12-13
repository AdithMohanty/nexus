# Nexus

*A COBOL change verifier.*

**The verification layer for agentic mainframe modernization.**
Verify AI-generated COBOL changes before they reach production.

AI agents can now rewrite mainframe code in seconds, but banks, insurers and government agencies
can't ship changes they can't verify, so modernization still stalls at hours of manual testing per
change. This project is an agentic workflow that proves whether a changed COBOL program behaves
exactly like the original: a Factory droid generates adversarial test data, Vercel Sandbox runs both
versions with GnuCOBOL, and a deterministic diff produces an audit-ready report with the money impact
of every difference and a sign-off for the reviewer.

**AI writes the change. AI attacks the change. Code decides. A person approves.**

Built for **Sleigh the Backlog** (Vercel × Factory), SF, Dec 13 2026. Submissions close **5:45 PM PT**.
Targets: overall prize + **Best use of Factory Primitives**.
Product spec: [docs/SPEC.md](docs/SPEC.md) · Hackathon plan, demo and submission: [docs/PLAN.md](docs/PLAN.md).

## How it works

1. **Factory droid** `cobol-verifier` ([.factory/droids](.factory/droids/cobol-verifier.md)) + skill
   `verify-cobol-change` ([.factory/skills](.factory/skills/verify-cobol-change/SKILL.md)) reads both
   programs, extracts the record layout and generates adversarial edge-case inputs.
2. **Code validates** the generated records (`scripts/validate-cases.mjs`).
3. **Vercel Sandbox** compiles and runs both versions with GnuCOBOL (`POST /api/verify`).
4. **Deterministic diff** decides PASS/FAIL. AI only generates tests and explains failures.
5. **Report page** `/report/[id]` is shareable and readable signed out.

## Layout

```
cobol/samples/intcalc/   original.cbl, modified.cbl (drops ROUNDED -> 1¢ bug),
                         correct.cbl (refactor that keeps ROUNDED -> PASS), input.dat
.factory/                custom droid + skill
scripts/run-local.sh     local GnuCOBOL run + diff (no Sandbox needed)
scripts/validate-cases.mjs
src/app/                 Next.js app (UI, /api/verify, /report/[id])
src/lib/                 sandbox runner, diff engine, test generator
docs/PLAN.md             hackathon plan, schedule, submission checklist
```

## Local check

```bash
brew install gnucobol
scripts/run-local.sh cobol/samples/intcalc modified   # FAIL: 41.67 vs 41.66
scripts/run-local.sh cobol/samples/intcalc correct    # PASS
```

## App

```bash
npm install
npm run dev
```
