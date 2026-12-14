import { notFound } from "next/navigation";
import { getProject } from "@/lib/app/projects";
import { changeSets, ensureDefaultSuites, runs } from "@/lib/app/regress";
import { lineDiff } from "@/lib/diff/text";
import { VerifyScreen, type Hunk } from "@/components/verify/VerifyScreen";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const metadata = { title: "Verify" };

/** Changed lines of each program in a change set, with two lines of context (unified view). */
function hunks(prod: string, next: string): Hunk[] {
  const rows = lineDiff(prod, next);
  const keep = new Set<number>();
  rows.forEach((r, i) => { if (r.type === "change") for (let k = i - 2; k <= i + 2; k++) keep.add(k); });
  const out: Hunk[] = [];
  let last = -2;
  rows.forEach((r, i) => {
    if (!keep.has(i)) return;
    if (i !== last + 1 && out.length) out.push({ kind: "gap", text: "…" });
    last = i;
    if (r.type === "same") out.push({ kind: "same", no: r.right.no, text: r.right.text });
    else {
      if (r.left) out.push({ kind: "del", no: r.left.no, text: r.left.text });
      if (r.right) out.push({ kind: "add", no: r.right.no, text: r.right.text });
    }
  });
  return out.slice(0, 120);
}

export default async function VerifyPage({ params, searchParams }: { params: Promise<{ project: string }>; searchParams: Promise<{ suite?: string; change?: string; run?: string }> }) {
  const { project } = await params;
  const sp = await searchParams;
  let data;
  try { data = await getProject(project); } catch { notFound(); }
  const { files, analysis } = data;
  const [suiteList, cs] = await Promise.all([ensureDefaultSuites(project), changeSets.list(project)]);
  const suite = suiteList.find((s) => s.id === sp.suite) ?? suiteList[0];
  if (!suite) notFound();
  const history = await runs.list(project, suite.id);
  const diffs = Object.fromEntries(cs.map((c) => [c.id, Object.entries(c.files).map(([p, src]) => ({ program: p, hunks: files.programs[p] === undefined ? [] : hunks(files.programs[p], src) }))]));
  return (
    <VerifyScreen
      project={project}
      projectName={analysis.manifest.name}
      suites={suiteList.map((s) => ({ id: s.id, name: s.name, jobs: s.cases.map((c) => c.job) }))}
      suite={suite}
      history={history}
      changeSets={cs.map((c) => ({ id: c.id, name: c.name, programs: Object.keys(c.files) }))}
      diffs={diffs}
      jobs={analysis.jobs.map((j) => ({ name: j.name, description: j.description, programs: j.programs }))}
      initialChange={sp.change}
      initialRun={sp.run}
    />
  );
}
