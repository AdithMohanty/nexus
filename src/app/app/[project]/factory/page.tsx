import { notFound } from "next/navigation";
import { getProject } from "@/lib/app/projects";
import { DroidFactory } from "@/components/factory/DroidFactory";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const metadata = { title: "Droid Factory" };

export default async function FactoryPage({ params }: { params: Promise<{ project: string }> }) {
  const { project } = await params;
  let data;
  try { data = await getProject(project); } catch { notFound(); }
  return <DroidFactory project={project} projectName={data.analysis.manifest.name} />;
}
