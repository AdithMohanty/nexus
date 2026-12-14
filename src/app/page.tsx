import Link from "next/link";
import { BRAND } from "@/lib/brand";
import { btn } from "@/components/ui";

/** Public landing page: what Nexus is, how a change is verified, and what runs where. */

const Section = ({ id, kicker, title, children }: { id?: string; kicker: string; title: string; children: React.ReactNode }) => (
  <section id={id} className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
    <div className="mb-2 font-mono text-xs uppercase tracking-[0.18em] text-phosphor">{kicker}</div>
    <h2 className="mb-8 text-2xl font-semibold tracking-tight sm:text-3xl">{title}</h2>
    {children}
  </section>
);

const Card = ({ title, children, tag }: { title: string; children: React.ReactNode; tag?: string }) => (
  <div className="rounded-xl border border-line bg-panel p-5">
    <div className="mb-2 flex items-center justify-between gap-2">
      <h3 className="font-medium">{title}</h3>
      {tag && <span className="rounded border border-line-strong px-1.5 py-0.5 font-mono text-[10px] uppercase tracking-wider text-muted">{tag}</span>}
    </div>
    <div className="text-sm leading-relaxed text-muted">{children}</div>
  </div>
);

const Code = ({ children }: { children: React.ReactNode }) => (
  <code className="rounded bg-panel-2 px-1 py-0.5 font-mono text-[0.85em] text-fg">{children}</code>
);

const LOOP = [
  ["Save change set", "Your edit becomes a change set. Production source is never touched."],
  ["Compile", "Production and changed programs compile with GnuCOBOL."],
  ["Clone TEST regions", "PROD data sets (VSAM, GDGs, flat files) are cloned into isolated regions."],
  ["Run side by side", "The same JCL jobs run against old and new code on zsim."],
  ["Diff every data set", "Every data set written is compared record by record, field by field."],
  ["Verdict", "PASS or FAIL from execution, plus proof that PROD is untouched."],
];

const STACK: { layer: string; name: string; what: string }[] = [
  { layer: "Nexus", name: "zsim", what: "Simulated z/OS batch: JCL, PROCs, IDCAMS, SORT, IEBGENER, VSAM KSDS + alternate indexes, GDGs. COBOL compiled with GnuCOBOL." },
  { layer: "Nexus", name: "Regression runner", what: "Clones PROD into TEST regions, runs production vs changed programs, diffs every written data set by field, proves PROD untouched." },
  { layer: "Nexus", name: "Change sets", what: "The only way code changes. Production files are never edited." },
  { layer: "Nexus", name: "Workbench", what: "Three screens: Projects → Workbench (a mainframe IDE in the browser) → Verify (proof + fix)." },
  { layer: "Factory", name: "Droid + skill + AGENTS.md", what: "cobol-engineer droid with the change-and-verify skill: read → run suite → read field diffs → edit change set → rerun until PASS (max 3). Boxed into the wb CLI, so it can't touch production." },
  { layer: "Factory", name: "Droid Exec", what: "Headless droid exec runs started from the workbench, streamed live and saved as replayable recordings." },
  { layer: "Vercel", name: "Sandbox", what: "Hosts the simulated mainframe and GnuCOBOL." },
  { layer: "Vercel", name: "AI Gateway", what: "Serves Claude Haiku 5.5 to the droid and the in-app agent, with cost per run." },
  { layer: "Vercel", name: "AI SDK", what: "In-app agent (“Ask AI why”) with tools over the analysis and suites. Edits need a human Approve." },
  { layer: "Vercel", name: "Blob (private)", what: "Stores suites, change sets and run evidence." },
];

const layerColor: Record<string, string> = { Nexus: "text-phosphor", Factory: "text-money", Vercel: "text-accent" };

export default function Landing() {
  return (
    <div className="min-h-screen bg-bg text-fg">
      {/* Nav */}
      <header className="sticky top-0 z-10 border-b border-line bg-bg/80 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
          <Link href="/" className="flex items-center gap-2 font-semibold">
            <span className="inline-block h-2.5 w-2.5 rounded-full bg-phosphor shadow-[0_0_10px_var(--phosphor)]" />
            {BRAND.name}
          </Link>
          <nav className="hidden items-center gap-5 text-sm text-muted md:flex">
            <a href="#problem" className="hover:text-fg">Problem</a>
            <a href="#how" className="hover:text-fg">How it works</a>
            <a href="#carddemo" className="hover:text-fg">CardDemo</a>
            <a href="#stack" className="hover:text-fg">Stack</a>
            <a href="#try" className="hover:text-fg">Try it</a>
          </nav>
          <Link href="/app" className={btn.primary}>Open the app →</Link>
        </div>
      </header>

      {/* Hero */}
      <section className="relative overflow-hidden border-b border-line">
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top,rgba(57,217,138,0.12),transparent_60%)]" />
        <div className="relative mx-auto max-w-6xl px-4 pb-20 pt-20 sm:px-6 sm:pt-28">
          <div className="mb-5 inline-flex items-center gap-2 rounded-full border border-line-strong bg-panel px-3 py-1 font-mono text-xs text-muted">
            COBOL change verifier &amp; workbench
          </div>
          <h1 className="max-w-4xl text-4xl font-semibold leading-[1.08] tracking-tight sm:text-6xl">
            The verification layer for <span className="text-phosphor">agentic mainframe modernization</span>.
          </h1>
          <p className="mt-6 max-w-2xl text-lg leading-relaxed text-muted">
            Verify AI-generated COBOL changes before they reach production. Nexus runs the production programs and
            your changed programs side by side on a simulated mainframe, then diffs every data set they write, field by field.
          </p>
          <p className="mt-6 font-mono text-sm text-fg">{BRAND.oneLiner}</p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link href="/app" className={`${btn.primary} px-4 py-2`}>Open the workbench →</Link>
            <Link href="/today" className={`${btn.secondary} px-4 py-2`}>How it’s done today</Link>
          </div>

          {/* Verdict mock */}
          <div className="mt-14 overflow-hidden rounded-xl border border-line bg-panel font-mono text-[12.5px] shadow-2xl">
            <div className="flex items-center gap-2 border-b border-line bg-panel-2 px-4 py-2 text-xs text-faint">
              <span className="h-2.5 w-2.5 rounded-full bg-fail/70" /><span className="h-2.5 w-2.5 rounded-full bg-money/70" /><span className="h-2.5 w-2.5 rounded-full bg-pass/70" />
              <span className="ml-2">wb run --change cs_cbact04c</span>
            </div>
            <pre className="overflow-x-auto p-4 leading-relaxed text-muted">{`CBACT04C  line 464   COMPUTE WS-MONTHLY-INT `}<span className="text-money">ROUNDED</span>{` = …

▲ Sandbox  compile ok · clone TEST regions · run INTCALC, COMBTRAN side by side
DIFF  ACCTDATA  ACCT-CURR-BAL  `}<span className="text-fail">1764.21 → 1764.22</span>{`   class: rounding   28 records
`}<span className="text-fail">VERDICT: FAIL 2/4</span>{`   PROD untouched: yes

◆ droid cobol-engineer  read diffs → edit change set → rerun
`}<span className="text-pass">VERDICT: PASS 4/4</span>{`   PROD untouched: yes   42 s · $0.024`}</pre>
          </div>
        </div>
      </section>

      {/* Problem */}
      <Section id="problem" kicker="01 · The problem" title="Writing the change is easy now. Proving it is not.">
        <div className="grid gap-8 md:grid-cols-2">
          <div className="space-y-4 text-muted leading-relaxed">
            <p>
              Banks, insurers and government agencies still run their money on COBOL. Every night a batch job somewhere
              computes interest on millions of accounts.
            </p>
            <p>
              AI agents can rewrite that code in seconds, but nobody can ship a change they can’t verify. Today a
              person works out record layouts from copybooks, hand-builds test files, runs the old and new programs,
              compares printouts line by line, and writes it up for sign-off.
            </p>
            <p className="text-fg">That’s where modernization stalls, and where one-cent rounding bugs still slip through.</p>
          </div>
          <div className="rounded-xl border border-line bg-panel p-5">
            <div className="mb-4 text-sm font-medium">A manual check today</div>
            {[
              ["Work out the record layout from the copybook", 30],
              ["Hand-build test input, guess the edge cases", 60],
              ["Compile and run old + new, submit the JCL", 30],
              ["Compare the two outputs line by line", 45],
              ["Write it up so someone can sign off", 30],
            ].map(([t, m], i) => (
              <div key={i} className="flex items-baseline justify-between gap-3 border-b border-line py-2 text-sm last:border-0">
                <span className="text-muted"><span className="mr-2 font-mono text-faint">{i + 1}</span>{t}</span>
                <span className="shrink-0 font-mono text-fg">{m} min</span>
              </div>
            ))}
            <div className="mt-4 grid grid-cols-2 gap-3">
              <div className="rounded-lg border border-fail/30 bg-fail-bg p-3">
                <div className="font-mono text-xl text-fail">≈ 3h 15m</div>
                <div className="text-xs text-muted">per change, by hand (our estimate)</div>
              </div>
              <div className="rounded-lg border border-pass/30 bg-pass-bg p-3">
                <div className="font-mono text-xl text-pass">42 s · $0.024</div>
                <div className="text-xs text-muted">droid fix + verified rerun (measured)</div>
              </div>
            </div>
          </div>
        </div>
      </Section>

      {/* How */}
      <Section id="how" kicker="02 · How it works" title="The verdict comes from execution, never from a model.">
        <p className="mb-8 max-w-3xl text-muted leading-relaxed">
          A change is verified by running the production programs and the changed programs side by side in isolated TEST
          regions cloned from PROD, then diffing every data set they write, field by field.
        </p>
        <ol className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {LOOP.map(([t, d], i) => (
            <li key={t} className="rounded-xl border border-line bg-panel p-5">
              <div className="mb-2 font-mono text-xs text-phosphor">STEP {i + 1}</div>
              <div className="mb-1 font-medium">{t}</div>
              <div className="text-sm text-muted">{d}</div>
            </li>
          ))}
        </ol>
        <div className="mt-10 grid gap-3 md:grid-cols-4">
          {[
            ["AI writes the change", "An agent or a person edits COBOL through a change set."],
            ["AI attacks the change", "A Factory droid reads the field diffs, fixes the change set and reruns until PASS (max 3 attempts)."],
            ["Code decides", "PASS/FAIL comes from executed jobs and deterministic data diffs."],
            ["A person approves", "Agents propose and explain. Edits in the app need an explicit Approve."],
          ].map(([t, d]) => (
            <div key={t} className="rounded-xl border border-line-strong bg-panel-2 p-4">
              <div className="mb-1 text-sm font-semibold">{t}</div>
              <div className="text-xs leading-relaxed text-muted">{d}</div>
            </div>
          ))}
        </div>
      </Section>

      {/* CardDemo */}
      <Section id="carddemo" kicker="03 · A real mainframe batch system" title="AWS CardDemo, running on zsim.">
        <div className="mb-8 grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[["31", "COBOL programs"], ["38", "JCL jobs"], ["VSAM", "KSDS + alternate indexes"], ["GDGs", "generation data groups"]].map(([n, l]) => (
            <div key={l} className="rounded-xl border border-line bg-panel p-5">
              <div className="font-mono text-3xl text-phosphor">{n}</div>
              <div className="mt-1 text-sm text-muted">{l}</div>
            </div>
          ))}
        </div>
        <div className="grid gap-3 md:grid-cols-3">
          <Card title="zsim: a simulated z/OS batch environment" tag="simulator">
            JCL, PROCs, IDCAMS, SORT, IEBGENER, a catalog, VSAM and GDGs. COBOL is compiled with GnuCOBOL. Locally it runs on your
            filesystem; in the cloud it runs inside Vercel Sandbox.
          </Card>
          <Card title="Batch programs execute" tag="CB*">
            Batch programs like <Code>CBACT04C</Code> (interest calculation) run end to end through their JCL jobs, e.g.{" "}
            <Code>SUBMIT INTCALC</Code>.
          </Card>
          <Card title="Online programs are analyzed" tag="CO*">
            Online CICS programs can be read and analyzed in the workbench, but are not executed.
          </Card>
        </div>
      </Section>

      {/* Workbench */}
      <Section kicker="04 · The workbench" title="A mainframe IDE in the browser.">
        <div className="grid gap-3 md:grid-cols-3">
          <Card title="Projects" tag="/app">Pick a system (CardDemo) and open its workbench.</Card>
          <Card title="Workbench" tag="IDE">
            Explorer, editor tabs, a <Code>COMMAND ===&gt;</Code> line, a Jobs panel, <Code>BROWSE &lt;dsn&gt;</Code>, and{" "}
            <Code>▶ Run tests</Code> (F5) straight from the editor.
          </Card>
          <Card title="Verify" tag="proof + fix">
            Suite results per job, field-level diffs with money impact, “PROD untouched”, and a panel to fix the change with a Factory droid,
            live or by replaying a recorded run.
          </Card>
          <Card title="Change sets" tag="safety">
            The only way code changes. Production <Code>cbl</Code>, <Code>cpy</Code>, <Code>jcl</Code> and <Code>data</Code> are never edited.
          </Card>
          <Card title="Ask AI why" tag="AI SDK">
            An in-app agent with tools over the analysis and suites explains failures. Any edit it proposes waits for a human Approve.
          </Card>
          <Card title="wb CLI" tag="agents">
            <Code>wb read</Code>, <Code>wb edit --change</Code>, <Code>wb run</Code>: the same API the UI uses, and the only surface agents get.
          </Card>
        </div>
      </Section>

      {/* Stack */}
      <Section id="stack" kicker="05 · What runs where" title="Factory is the engineer. Vercel is the environment. The mainframe decides.">
        <div className="overflow-hidden rounded-xl border border-line">
          {STACK.map((s) => (
            <div key={s.name} className="grid gap-1 border-b border-line bg-panel px-5 py-4 last:border-0 sm:grid-cols-[110px_220px_1fr] sm:gap-4">
              <div className={`font-mono text-xs uppercase tracking-wider ${layerColor[s.layer]}`}>{s.layer}</div>
              <div className="font-medium">{s.name}</div>
              <div className="text-sm text-muted">{s.what}</div>
            </div>
          ))}
        </div>
      </Section>

      {/* Try */}
      <Section id="try" kicker="06 · Try it" title="Catch a one-cent bug in under a minute.">
        <div className="grid gap-6 md:grid-cols-2">
          <ol className="space-y-3 text-sm text-muted">
            {[
              <>Open <Link href="/app" className="text-fg underline underline-offset-4">/app</Link> → <b className="text-fg">CardDemo</b> → <b className="text-fg">Open workbench</b>.</>,
              <>Open <Code>CBACT04C</Code>, go to line 464.</>,
              <>Change <Code>COMPUTE WS-MONTHLY-INT</Code> to <Code>COMPUTE WS-MONTHLY-INT ROUNDED</Code>.</>,
              <>Press <Code>▶ Run tests</Code>.</>,
              <>Expect <span className="font-mono text-fail">FAIL 2/4</span>: INTCALC and COMBTRAN balances differ by 1¢. PROD untouched.</>,
              <>Click <b className="text-fg">Verify this change →</b> then <b className="text-fg">▶ Replay recorded run</b> to watch the droid fix it to <span className="font-mono text-pass">PASS 4/4</span>.</>,
            ].map((s, i) => (
              <li key={i} className="flex gap-3 rounded-lg border border-line bg-panel p-3">
                <span className="font-mono text-phosphor">{i + 1}</span><span>{s}</span>
              </li>
            ))}
          </ol>
          <div className="rounded-xl border border-line bg-panel p-5">
            <div className="mb-3 text-sm font-medium">Run it locally</div>
            <pre className="overflow-x-auto rounded-lg bg-bg p-4 font-mono text-xs leading-relaxed text-muted">{`brew install gnucobol
npm install
npm run dev            # Next.js app on :3000
npm test               # vitest (engine + zsim)
npm run -s wb -- help  # workbench CLI`}</pre>
            <p className="mt-4 text-sm text-muted">
              In the cloud the same code runs with <Code>ZSIM_SHELL=sandbox</Code> on Vercel Sandbox, models via AI Gateway, and
              suites, change sets and runs in private Blob.
            </p>
          </div>
        </div>
      </Section>

      <footer className="border-t border-line">
        <div className="mx-auto flex max-w-6xl flex-col gap-3 px-4 py-8 text-sm text-faint sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <span>{BRAND.name} · built for Sleigh the Backlog (Vercel × Factory), SF, Dec 13 2026</span>
          <div className="flex gap-4">
            <Link href="/app" className="hover:text-fg">App</Link>
            <Link href="/today" className="hover:text-fg">Today</Link>
            <a href="https://github.com/AdithMohanty/nexus" className="hover:text-fg">GitHub</a>
          </div>
        </div>
      </footer>
    </div>
  );
}
