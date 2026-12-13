import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getRun } from "@/lib/store";
import { lineDiff, responsibleLines } from "@/lib/diff/text";
import { ReportView } from "@/components/report/ReportView";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const run = await getRun((await params).id);
  return { title: run ? `${run.verdict} · ${run.program}` : "Report not found" };
}

export default async function ReportPage({ params }: { params: Promise<{ id: string }> }) {
  const run = await getRun((await params).id);
  if (!run) notFound();

  const rows = lineDiff(run.sources?.original ?? "", run.sources?.modified ?? "");
  const failingFields = [...new Set(run.results.flatMap((r) => r.diffs.map((d) => d.field)))];
  const highlights = Object.fromEntries(
    failingFields.map((f) => [f, responsibleLines(rows, run.sources?.modified ?? "", f)]),
  );
  return <ReportView run={run} rows={rows} highlights={highlights} />;
}
