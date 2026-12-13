import type { Metadata } from "next";
import { loadSamples } from "@/lib/samples";
import { VerifyWorkbench } from "@/components/verify/VerifyWorkbench";

export const metadata: Metadata = { title: "Verify a change" };

export default async function VerifyPage({ searchParams }: { searchParams: Promise<{ sample?: string; auto?: string }> }) {
  const sp = await searchParams;
  const samples = await loadSamples();
  const initial = samples.find((s) => s.id === sp.sample)?.id ?? (sp.sample ? samples[0].id : undefined);
  return (
    <VerifyWorkbench
      samples={samples.map(({ id, label, description, original, modified, sampleInput }) => ({ id, label, description, original, modified, sampleInput }))}
      initialSampleId={initial ?? samples[0].id}
      autoRun={sp.auto === "1"}
    />
  );
}
