---
name: verify-cobol-change
description: Verify a modified COBOL program against its original. Extracts the input record layout, generates edge-case test records, validates them, calls the verifier API, and writes VERIFICATION_REPORT.md.
---

# Verify a COBOL change

Inputs: paths to `original.cbl` and `modified.cbl` (default: `cobol/samples/intcalc/`).
Verifier URL: `$VERIFIER_URL` (default `http://localhost:3000`).

## Steps

1. **Read** both programs.
2. **Extract the input record layout** from the FD / copybook: field name, start column,
   length, PIC clause, implied decimals. Record length = sum of field lengths.
3. **Generate 25 records** most likely to expose differences:
   - rounding vs truncation (third decimal >= 5)
   - zero balance, zero rate
   - maximum field values (overflow risk)
   - smallest non-zero values
   - typical values
   Output JSON: `{ "layout": [...], "cases": [ { "id": 1, "reason": "...", "record": "..." } ] }`.
   Every record must be exactly the record length. Do not invent fields.
4. **Validate in code** (run `node scripts/validate-cases.mjs <cases.json> <recordLength>`):
   drop and log any record with the wrong length or non-digits in numeric fields.
   Always add the fixed known-edge cases from `cobol/samples/intcalc/input.dat`.
5. **Call** `POST $VERIFIER_URL/api/verify` with `{ original, modified, extraCases: [{ record, source: "adversarial", reason }] }`. The response is the full Run (verdict, results, dropped, impact) plus `reportUrl`. Boundary cases are added server-side automatically.
6. **Write** `VERIFICATION_REPORT.md` with the verdict, per-case table and the report link.
7. If any case fails, add an **AI explanation** section: name the line/clause that changed
   and which inputs are affected. The verdict itself comes only from the API response.
