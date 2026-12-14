import Link from "next/link";
import { redirect } from "next/navigation";
import { listProjects } from "@/lib/app/projects";
import { ArchitectureMap } from "@/components/app/ArchitectureMap";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const metadata = { title: "How Nexus works" };

/** How Nexus works: one system map with playable demos. Any other /app/how/* path lands here. */
export default async function HowPage({ params }: { params: Promise<{ part: string }> }) {
  if ((await params).part !== "overview") redirect("/app/how/overview");
  const project = (await listProjects())[0]?.id ?? "carddemo";
  return (
    <div className="mx-auto max-w-[1300px] px-6 pb-20">
      <div className="pt-5 text-xs"><Link href="/app" className="text-muted hover:text-fg">← Projects</Link></div>
      <header className="mt-4">
        <h1 className="text-3xl font-semibold tracking-tight">How Nexus works</h1>
        <p className="mt-2 max-w-2xl text-base text-muted">Every component and how they connect. Press a demo to watch one request travel through the system.</p>
      </header>
      <div className="mt-6"><ArchitectureMap project={project} /></div>
    </div>
  );
}
