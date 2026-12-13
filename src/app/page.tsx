import Link from "next/link";
import { BRAND } from "@/lib/brand";

const STEPS = [
  {
    n: "01",
    title: "Change COBOL in a change set",
    body: "Edit a program in the workbench, or ask the AI assistant (Claude Haiku 5.5 through Vercel AI Gateway). Production source is never written.",
  },
  {
    n: "02",
    title: "Run production and the change side by side",
    body: "Vercel Sandbox hosts a simulated z/OS batch region. PROD is cloned into two isolated TEST regions and the real JCL jobs run in both.",
  },
  {
    n: "03",
    title: "Code decides",
    body: "Every data set the jobs write is decoded with its COBOL layout and diffed field by field: rounding, truncation, sign, overflow. No model in the loop.",
  },
  {
    n: "04",
    title: "A Factory droid fixes it",
    body: "The cobol-engineer droid follows the change-and-verify skill: read the diffs, edit the change set, rerun until PASS. A person still approves.",
  },
];

function PreviewCard() {
  const rows = [
    // exact values from a real run of the nightly cycle (production vs ROUNDED change)
    ["00000000002", "ACCT-CURR-BAL", "1764.21", "1764.22"],
    ["00000000005", "ACCT-CURR-BAL", "1198.69", "1198.70"],
    ["2022071800000002", "TRAN-AMT", "29.24", "29.25"],
  ];
  return (
    <div className="relative rounded-xl border border-line-strong bg-panel shadow-2xl shadow-black/50">
      <div className="flex items-center justify-between border-b border-line px-4 py-3">
        <div className="flex items-center gap-2 font-mono text-xs text-muted">
          <span className="h-2 w-2 rounded-full bg-fail" /> CardDemo · nightly batch cycle · change to CBACT04C
        </div>
        <span className="rounded-md bg-fail-bg px-2 py-0.5 font-mono text-xs font-semibold text-fail">FAIL</span>
      </div>
      <div className="grid grid-cols-3 divide-x divide-line border-b border-line text-center">
        <div className="p-3">
          <div className="font-mono text-lg font-semibold text-fail">2 / 4</div>
          <div className="text-[11px] text-muted">jobs differ</div>
        </div>
        <div className="p-3">
          <div className="font-mono text-lg font-semibold text-money">28</div>
          <div className="text-[11px] text-muted">account balances changed</div>
        </div>
        <div className="p-3">
          <div className="font-mono text-lg font-semibold text-pass">✓ PROD</div>
          <div className="text-[11px] text-muted">untouched (isolated regions)</div>
        </div>
      </div>
      <table className="w-full font-mono text-xs">
        <thead className="text-left text-faint">
          <tr>
            <th className="px-4 py-2 font-normal">record key</th>
            <th className="px-2 py-2 font-normal">field</th>
            <th className="px-2 py-2 text-right font-normal">production</th>
            <th className="px-4 py-2 text-right font-normal">change</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r[0]} className="border-t border-line">
              <td className="px-4 py-2 text-muted">{r[0]}</td>
              <td className="px-2 py-2">{r[1]}</td>
              <td className="px-2 py-2 text-right text-pass">{r[2]}</td>
              <td className="px-4 py-2 text-right text-fail">{r[3]}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="border-t border-line bg-panel-2 px-4 py-3 font-mono text-xs">
        <span className="text-faint">CBACT04C line 464 · </span>
        <span className="text-faint">COMPUTE WS-MONTHLY-INT</span>
        <span className="text-faint"> → </span>
        <span className="text-fg">COMPUTE WS-MONTHLY-INT ROUNDED</span>
        <div className="mt-1 text-muted">rounding · result rounded where production truncated</div>
      </div>
    </div>
  );
}

export default function Home() {
  return (
    <div>
      <section className="relative overflow-hidden border-b border-line">
        <div className="grid-bg pointer-events-none absolute inset-0" />
        <div className="relative mx-auto grid max-w-7xl gap-12 px-4 py-20 sm:px-6 lg:grid-cols-[1.1fr_1fr] lg:py-28">
          <div className="flex flex-col justify-center">
            <p className="mb-5 inline-flex w-fit items-center gap-2 rounded-full border border-line-strong bg-panel px-3 py-1 text-xs text-muted">
              <span className="h-1.5 w-1.5 rounded-full bg-pass" />
              {BRAND.tagline}
            </p>
            <h1 className="text-4xl font-semibold leading-[1.05] tracking-tight sm:text-6xl">
              AI rewrote your COBOL.
              <br />
              <span className="text-muted">Prove it didn&apos;t change anything.</span>
            </h1>
            <p className="mt-6 max-w-xl text-lg leading-relaxed text-muted">
              Agents can modernize mainframe code in seconds, but banks, insurers and agencies can&apos;t ship
              changes they can&apos;t verify. {BRAND.name} runs the old and new program side by side and returns
              behavioral-equivalence evidence a reviewer can sign.
            </p>
            <div className="mt-9 flex flex-wrap gap-3">
              <Link
                href="/app/carddemo/workbench"
                className="rounded-lg bg-fg px-5 py-3 font-medium text-bg transition hover:bg-fg/90"
              >
                Open the CardDemo workbench →
              </Link>
              <Link
                href="/app"
                className="rounded-lg border border-line-strong bg-panel px-5 py-3 font-medium hover:bg-panel-2"
              >
                Projects and the Factory + Vercel stack
              </Link>
            </div>
            <p className="mt-6 font-mono text-xs text-faint">{BRAND.oneLiner}</p>
          </div>
          <div className="flex items-center">
            <div className="w-full">
              <PreviewCard />
              <p className="mt-3 text-center text-xs text-faint">
                Real result: AWS CardDemo&apos;s batch cycle run in the simulator, production vs a one-word change.
              </p>
            </div>
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-4 py-20 sm:px-6">
        <h2 className="text-sm font-medium uppercase tracking-widest text-faint">How it works</h2>
        <div className="mt-8 grid gap-px overflow-hidden rounded-xl border border-line bg-line sm:grid-cols-2 lg:grid-cols-4">
          {STEPS.map((s) => (
            <div key={s.n} className="bg-panel p-6">
              <div className="font-mono text-xs text-accent">{s.n}</div>
              <h3 className="mt-3 font-semibold">{s.title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-muted">{s.body}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="border-y border-line bg-panel">
        <div className="mx-auto grid max-w-7xl gap-10 px-4 py-16 sm:px-6 md:grid-cols-3">
          <div>
            <div className="font-mono text-3xl font-semibold">3h 15m → ~15s</div>
            <p className="mt-2 text-sm text-muted">Layout, test data, two compiles, a line-by-line compare and a write-up, per change. Manual time is an editable estimate; run time is measured.</p>
          </div>
          <div>
            <div className="font-mono text-3xl font-semibold text-money">$309 per change</div>
            <p className="mt-2 text-sm text-muted">At a $95/h loaded engineer rate. About $148k a year for a team verifying 40 changes a month. Every assumption is visible on the report.</p>
          </div>
          <div>
            <div className="font-mono text-3xl font-semibold text-pass">Code decides</div>
            <p className="mt-2 text-sm text-muted">Models generate tests and explain failures. The verdict always comes from executing both programs and diffing the output.</p>
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-4 py-20 sm:px-6">
        <div className="grid gap-10 md:grid-cols-2">
          <div>
            <h2 className="text-2xl font-semibold tracking-tight">Built for agents, not just people</h2>
            <p className="mt-3 text-muted">
              Every modernization agent needs the same thing at the end: evidence. The verifier is a JSON API, a Factory
              droid skill, and a pull-request check, so an agent can check its own rewrite, read the structured failures,
              fix them and re-verify before a human ever looks.
            </p>
          </div>
          <pre className="overflow-x-auto rounded-xl border border-line bg-panel p-5 font-mono text-xs leading-relaxed text-muted">
{`$ curl -X POST $VERIFIER_URL/api/verify \\
    -d '{"original": "...", "modified": "..."}'

{ "verdict": "FAIL",
  "summary": { "failed": 27, "total": 83,
               "byClass": { "rounding": 27 } },
  "impact":  { "moneySavedUsd": 308.75,
               "atRisk": { "perYearUsd": 288000 } },
  "reportUrl": "…/report/ZC8wrIZ5" }`}
          </pre>
        </div>
      </section>

      <footer className="border-t border-line">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 py-8 text-xs text-faint sm:px-6">
          <span>{BRAND.name} · Built with Factory and Vercel</span>
          <span>Public sample programs only. A person still approves every change.</span>
        </div>
      </footer>
    </div>
  );
}
