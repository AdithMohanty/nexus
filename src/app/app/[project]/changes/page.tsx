import Link from "next/link";
import { getProject } from "@/lib/app/projects";
import { changeSets } from "@/lib/app/regress";
import { Empty, PageHeader } from "@/components/ui";
import { NewChangeButton } from "@/components/changes/NewChangeButton";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export default async function Changes({ params }: { params: Promise<{ project: string }> }) {
  const { project } = await params;
  const { analysis, files } = await getProject(project);
  const list = await changeSets.list(project);
  return (
    <div>
      <PageHeader title="Changes" subtitle="A change set is a group of edited programs, like a branch or a package in Endevor / ChangeMan. Run any suite against it before it goes to production."
        actions={<NewChangeButton project={project} />} />
      <div className="p-6">
        {!list.length ? <Empty>No change sets yet. Open a program and choose <b>Edit in a change set</b>, or create one here.</Empty> : (
          <div className="overflow-hidden rounded-xl border border-line">
            <table className="w-full text-sm">
              <thead className="bg-panel-2 text-left text-xs text-faint"><tr><th className="px-4 py-2 font-normal">Change set</th><th className="px-3 py-2 font-normal">Programs changed</th><th className="px-4 py-2 font-normal">Updated</th></tr></thead>
              <tbody>
                {list.map((c) => {
                  const changed = Object.keys(c.files).filter((p) => c.files[p] !== files.programs[p]);
                  return (
                    <tr key={c.id} className="border-t border-line hover:bg-panel-2/50">
                      <td className="px-4 py-2"><Link href={`/app/${project}/changes/${c.id}`} className="text-accent hover:underline">{c.name}</Link>{c.description && <div className="text-xs text-faint">{c.description}</div>}</td>
                      <td className="px-3 py-2 font-mono text-xs">{changed.length ? changed.join(", ") : <span className="text-faint">no edits yet ({Object.keys(c.files).join(", ") || "empty"})</span>}</td>
                      <td className="px-4 py-2 text-xs text-faint">{new Date(c.updatedAt).toLocaleString()}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        <p className="mt-4 text-xs text-faint">{analysis.totals.batch} batch programs can be changed and executed; online (CICS) programs can be edited and analyzed.</p>
      </div>
    </div>
  );
}
