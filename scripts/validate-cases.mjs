// Validate generated test records before running them. Usage: node scripts/validate-cases.mjs cases.json 22
import { readFileSync } from "node:fs";
const [file, len = "22"] = process.argv.slice(2);
const { cases } = JSON.parse(readFileSync(file, "utf8"));
const L = Number(len);
const valid = [], dropped = [];
for (const c of cases) {
  const r = c.record ?? "";
  // INTCALC layout: acct 1-8 (X), balance 9-17 (9), rate 18-22 (9)
  const ok = r.length === L && /^\d+$/.test(r.slice(8));
  (ok ? valid : dropped).push(c);
}
for (const d of dropped) console.error(`dropped case ${d.id}: ${JSON.stringify(d.record)}`);
console.log(JSON.stringify({ cases: valid }, null, 2));
