"use client";

import { useMemo, useState } from "react";
import { computeImpact, DEFAULT_ASSUMPTIONS } from "@/lib/impact/impact";
import type { ImpactAssumptions, Run } from "@/lib/types";

const usd = (n: number, d = 0) => `$${n.toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d })}`;

function fmtDuration(min: number) {
  const h = Math.floor(min / 60), m = Math.round(min % 60);
  return h ? `${h}h ${m}m` : `${m}m`;
}

function Slider(props: { label: string; value: number; min: number; max: number; step: number; format: (n: number) => string; onChange: (n: number) => void }) {
  return (
    <label className="block">
      <span className="flex justify-between text-xs"><span className="text-muted">{props.label}</span><span className="font-mono">{props.format(props.value)}</span></span>
      <input type="range" min={props.min} max={props.max} step={props.step} value={props.value}
        onChange={(e) => props.onChange(Number(e.target.value))} className="mt-2 w-full accent-[var(--accent)]" />
    </label>
  );
}

/** Time saved · money saved · money at risk. Assumptions are editable and recomputed client-side. */
export function ImpactStrip({ run }: { run: Run }) {
  const [a, setA] = useState<ImpactAssumptions>({ ...DEFAULT_ASSUMPTIONS, ...run.impact.assumptions });
  const [open, setOpen] = useState(false);
  const i = useMemo(
    () => computeImpact({ runMs: run.impact.runMs, runCostUsd: run.impact.runCostUsd, results: run.results, outLayout: run.outputLayout, assumptions: a }),
    [a, run],
  );
  const set = <K extends keyof ImpactAssumptions>(k: K, v: ImpactAssumptions[K]) => setA((p) => ({ ...p, [k]: v }));

  return (
    <section className="overflow-hidden rounded-xl border border-line bg-panel">
      <div className="grid divide-y divide-line md:grid-cols-4 md:divide-x md:divide-y-0">
        <div className="p-5">
          <div className="text-xs uppercase tracking-wider text-faint">Time</div>
          <div className="mt-2 font-mono text-2xl font-semibold text-pass">{fmtDuration(i.timeSavedMinutes)} saved</div>
          <div className="mt-1 text-xs text-muted">{fmtDuration(i.manualMinutes)} manual (est.) → {(i.runMs / 1000).toFixed(1)}s measured</div>
        </div>
        <div className="p-5">
          <div className="text-xs uppercase tracking-wider text-faint">Money saved</div>
          <div className="mt-2 font-mono text-2xl font-semibold">{usd(i.moneySavedUsd)}</div>
          <div className="mt-1 text-xs text-muted">this change · <span className="text-fg">{usd(i.annualSavedUsd)}/yr</span> at {a.changesPerMonth} changes/mo</div>
        </div>
        <div className={`p-5 ${i.atRisk ? (i.atRisk.kind === "corruption" ? "bg-fail-bg" : "bg-money-bg") : ""}`}>
          <div className="text-xs uppercase tracking-wider text-faint">Money at risk</div>
          {i.atRisk?.kind === "corruption" ? (
            <>
              <div className="mt-2 font-mono text-2xl font-semibold text-fail">{usd(i.atRisk.perRecordUsd)}</div>
              <div className="mt-1 text-xs text-muted">
                largest error on a single record: values are corrupted, not rounded
                {i.atRisk.perYearUsd ? <> · plus <span className="text-money">{usd(i.atRisk.perYearUsd)}/yr</span> systematic</> : null}
              </div>
            </>
          ) : i.atRisk ? (
            <>
              <div className="mt-2 font-mono text-2xl font-semibold text-money">{usd(i.atRisk.perYearUsd ?? 0)}/yr</div>
              <div className="mt-1 font-mono text-[11px] text-muted">{i.atRisk.formula}</div>
            </>
          ) : (
            <>
              <div className="mt-2 font-mono text-2xl font-semibold text-faint">$0</div>
              <div className="mt-1 text-xs text-muted">no money field differs</div>
            </>
          )}
        </div>
        <div className="p-5">
          <div className="text-xs uppercase tracking-wider text-faint">Run cost</div>
          <div className="mt-2 font-mono text-2xl font-semibold">{usd(i.runCostUsd, 2)}</div>
          <div className="mt-1 text-xs text-muted">{i.runCostUsd ? "model spend via AI Gateway" : "no model calls in this run"} · sandbox compute not included</div>
        </div>
      </div>
      <div className="border-t border-line">
        <button onClick={() => setOpen((o) => !o)} className="flex w-full items-center justify-between px-5 py-2.5 text-xs text-muted hover:text-fg">
          <span>Assumptions: {fmtDuration(i.manualMinutes)} manual per change · ${a.engineerRatePerHour}/h · {a.accounts.toLocaleString()} accounts · {a.runsPerYear} runs/yr</span>
          <span>{open ? "Hide" : "Edit"}</span>
        </button>
        {open && (
          <div className="grid gap-6 border-t border-line bg-panel-2 p-5 md:grid-cols-2">
            <div className="space-y-4">
              <Slider label="Loaded engineer rate" value={a.engineerRatePerHour} min={30} max={300} step={5} format={(n) => `$${n}/h`} onChange={(n) => set("engineerRatePerHour", n)} />
              <Slider label="Changes verified per month" value={a.changesPerMonth} min={1} max={500} step={1} format={(n) => String(n)} onChange={(n) => set("changesPerMonth", n)} />
              <Slider label="Accounts processed" value={a.accounts} min={10_000} max={50_000_000} step={10_000} format={(n) => n.toLocaleString()} onChange={(n) => set("accounts", n)} />
              <Slider label="Program runs per year" value={a.runsPerYear} min={1} max={365} step={1} format={(n) => String(n)} onChange={(n) => set("runsPerYear", n)} />
            </div>
            <div>
              <div className="text-xs text-muted">Manual steps replaced (minutes, estimate)</div>
              <div className="mt-2 space-y-2">
                {Object.entries(a.manualSteps).map(([step, min]) => (
                  <label key={step} className="flex items-center justify-between gap-3 text-xs">
                    <span className="text-muted">{step}</span>
                    <input type="number" min={0} max={1000} value={min}
                      onChange={(e) => set("manualSteps", { ...a.manualSteps, [step]: Math.max(0, Number(e.target.value) || 0) })}
                      className="w-20 rounded-md border border-line-strong bg-panel px-2 py-1 text-right font-mono outline-none focus:border-accent" />
                  </label>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
