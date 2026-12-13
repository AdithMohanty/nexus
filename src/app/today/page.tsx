import { btn } from "@/components/ui";

export const metadata = { title: "Today" };

/**
 * The "before" screen for the first 15 seconds of the demo: how a COBOL change is checked by hand.
 * Static on purpose. Minutes are our estimate (docs/SPEC.md §4.1), not a measurement.
 */

const Mono = ({ children, className = "" }: { children: React.ReactNode; className?: string }) => (
  <pre className={`overflow-hidden rounded-md border border-line bg-bg/60 p-2.5 font-mono text-[10.5px] leading-[1.55] text-muted ${className}`}>{children}</pre>
);
const Mark = ({ children }: { children: React.ReactNode }) => <span className="rounded-sm bg-money-bg text-money">{children}</span>;

const STEPS: { title: string; minutes: number; who: string; artifact: React.ReactNode }[] = [
  {
    title: "Work out the record layout",
    minutes: 30,
    who: "Read the copybook, count bytes by hand",
    artifact: (
      <Mono>{`01 ACCOUNT-RECORD.
   05 ACCT-ID       PIC 9(11).   `}<Mark>{`1-11`}</Mark>{`
   05 ACCT-ACTIVE   PIC X(01).   `}<Mark>{`12`}</Mark>{`
   05 ACCT-CURR-BAL PIC S9(10)V99`}<Mark>{` ?`}</Mark>{`
   05 ACCT-CREDIT…  PIC S9(10)V99`}<Mark>{` ?`}</Mark>{`
   …  FILLER        PIC X(178).`}</Mono>
    ),
  },
  {
    title: "Hand-build test input",
    minutes: 60,
    who: "Type fixed-width records, guess the edge cases",
    artifact: (
      <Mono>{`00000000001Y00000017642{00000…
00000000002Y00000002050}00000…
00000000003N0000000000{000000…
`}<span className="text-faint">{`# is } a negative sign or a typo?
# which rates round? not sure`}</span></Mono>
    ),
  },
  {
    title: "Compile and run both versions",
    minutes: 30,
    who: "Two load libraries, two JCL submits, wait",
    artifact: (
      <Mono>{`//INTCALC  JOB (ACCT),'OLD'
//STEP15   EXEC PGM=CBACT04C
 SUBMIT … JOB04412 CC 0000
//INTCALC  JOB (ACCT),'NEW'
 SUBMIT … JOB04418 CC 0000`}</Mono>
    ),
  },
  {
    title: "Compare outputs line by line",
    minutes: 45,
    who: "Two spool listings, side by side, by eye",
    artifact: (
      <div className="grid grid-cols-2 gap-1.5">
        <Mono>{`ACCT         BAL
…01196   212.40
…01197  1764.21
…01198    88.02
…01199   930.15`}</Mono>
        <Mono>{`ACCT         BAL
…01196   212.40
…01197  1764.22
…01198    88.02
…01199   930.15`}</Mono>
      </div>
    ),
  },
  {
    title: "Write it up for sign-off",
    minutes: 30,
    who: "A document someone has to trust",
    artifact: (
      <Mono>{`CHANGE  CBACT04C interest calc
TESTED  6 records, hand-built
RESULT  outputs match `}<span className="text-pass">✓</span>{`
SIGNED  ____________`}</Mono>
    ),
  },
];

export default function TodayPage() {
  const total = STEPS.reduce((s, x) => s + x.minutes, 0);
  return (
    <div className="mx-auto flex min-h-screen max-w-6xl flex-col justify-center gap-6 px-4 py-8 sm:px-6">
      <div>
        <div className="font-mono text-xs uppercase tracking-[0.2em] text-faint">Before</div>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight sm:text-3xl">How a COBOL change gets checked today</h1>
        <p className="mt-2 max-w-2xl text-sm text-muted">
          The change itself is one line. An AI agent can write it in seconds. Proving it&apos;s safe is still done by hand, one change at a time.
        </p>
      </div>

      <ol className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
        {STEPS.map((s, i) => (
          <li key={s.title} className={`flex flex-col gap-2.5 rounded-xl border border-line bg-panel p-3.5 ${i < 3 ? "lg:col-span-2" : "lg:col-span-3"}`}>
            <div className="flex items-baseline justify-between gap-2">
              <span className="font-mono text-xs text-faint">{i + 1}</span>
              <span className="font-mono text-xs text-money">{s.minutes} min</span>
            </div>
            <div>
              <h2 className="text-sm font-medium leading-snug">{s.title}</h2>
              <p className="mt-0.5 text-xs text-muted">{s.who}</p>
            </div>
            <div className="mt-auto">{s.artifact}</div>
          </li>
        ))}
      </ol>

      <div className="grid gap-3 sm:grid-cols-[auto_1fr]">
        <div className="rounded-xl border border-line bg-panel px-5 py-4">
          <div className="font-mono text-3xl font-semibold tracking-tight">
            ≈ {Math.floor(total / 60)}h {total % 60}m
          </div>
          <div className="mt-1 text-xs text-muted">per change · our estimate</div>
        </div>
        <div className="flex items-center rounded-xl border border-fail/30 bg-fail-bg px-5 py-4 text-sm leading-relaxed">
          <p>
            And it still misses things. Adding <code className="font-mono text-fail">ROUNDED</code> to one COMPUTE moves 28 account balances by
            one cent (<span className="font-mono">1764.21 → 1764.22</span>). In step 4 that&apos;s a single digit in a long listing.
          </p>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-faint">Step times are our estimate of a typical manual check, not a measurement.</p>
        {/* Full page load on purpose: a client-side transition can stall in dev while /app compiles. */}
        <a href="/app" className={btn.primary}>Now with Nexus →</a>
      </div>
    </div>
  );
}
