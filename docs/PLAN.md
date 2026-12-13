# Hackathon plan (working copy)

**Pitch:** AI can modernize COBOL fast, but someone still has to check every change by hand. We run
the old and new code side by side in a sandbox and return a pass/fail verification report.

**Story:** AI generates tests and explains. Code decides. A person approves.

## Factory vs Vercel

| Factory | Vercel |
|---|---|
| Custom droid `cobol-verifier` + skill `verify-cobol-change` (layout, edge cases, call API, explain) | Sandbox compiles/runs both COBOL versions (GnuCOBOL) |
| Droid Exec in CI on every PR touching `.cbl` (bonus) | Next.js app + shareable report pages |
| Helped build the app | AI Gateway for all model calls (logs show cost) |

## Schedule (PT)

| Time | Goal | Done when |
|---|---|---|
| 10:00–11:45 | Factory + AI Gateway set up, credits redeemed | Gateway logs show a request |
| **11:45** | GnuCOBOL in Sandbox | `cobc --version` runs; else SQL fallback by ~12:15 |
| 12:15 | `original.cbl` runs in Sandbox | output comes back |
| **1:00** | One working example | diff shows 41.67 vs 41.66 |
| 1:00–2:00 | Test generation + validation | 25 valid cases |
| 2:00–3:00 | Report page, deploy, signed-out access | public link works |
| **3:00** | Second input: correct change → PASS | PASS and FAIL both work |
| 3:00–4:30 | Droid + skill end-to-end, AI explanation, polish | droid writes report |
| **4:30** | Another team tests the link | ran it without help |
| 5:00 | Record video (≤3 min), upload | Public/Unlisted YouTube |
| **5:35** | Submit, save confirmation | confirmation saved |

**Cut order if behind:** Droid Exec CI → Blob storage (URL-encode report) → second program → AI explanation.
**Never cut:** the rounding catch, the deployed link, the video.

## Fallback (decide by 12:15)

SQL rewrite verification: run original vs AI-rewritten query on SQLite/Postgres in Sandbox, diff result
sets. Catch: `LEFT JOIN` → `INNER JOIN` silently drops customers with no orders.

## Video (≤3:00)

0:00 task · 0:15 run droid/app · 1:00 report with 41.67 vs 41.66 · 1:30 correct change → PASS ·
**2:15 how we validated it (Factory challenge timestamp)** · 2:40 before/after.

## Submission checklist

- [ ] Project name + roster (1–4)
- [ ] What we built, who it helps, what Factory and Vercel each did
- [ ] Working deployment, sample input, steps, expected result
- [ ] YouTube video ≤3 min, Public/Unlisted, in project links
- [ ] Challenge name + timestamp 2:15 in description
- [ ] Video and deployment tested signed out; no credentials on screen
- [ ] Confirmation saved; primary contact reachable
- [ ] Only public sample programs — no employer code or data

## Resources

- Guide: https://sleigh-backlog-deck.vercel.app/guide · agent list: https://sleigh-backlog-deck.vercel.app/resources.txt
- Submit: https://community.vercel.com/hackathons/sleigh-the-backlog/rules · Credits: https://credits.vercel.sh
- Sandbox: https://vercel.com/docs/sandbox/quickstart · AI Gateway: https://vercel.com/docs/ai-gateway/getting-started
- Droid + Gateway: https://vercel.com/docs/ai-gateway/coding-agents/droid
- Factory skills: https://docs.factory.com/harness/skills · custom droids: https://docs.factory.com/harness/subagents
- Droid Exec: https://docs.factory.com/droid-exec/overview · Droid CLI: https://docs.factory.com/droid-cli/quickstart
