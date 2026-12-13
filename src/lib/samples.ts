import { readFile } from "node:fs/promises";
import { join } from "node:path";

/** Built-in public sample changes (server-only: reads cobol/samples at request time). */
export type Sample = {
  id: string;
  label: string;
  description: string;
  original: string;
  modified: string;
  sampleInput: string;
};

const DIR = join(process.cwd(), "cobol", "samples", "intcalc");
const read = (f: string) => readFile(join(DIR, f), "utf8");

export async function loadSamples(): Promise<Sample[]> {
  const [original, modified, correct, broken, handwritten] = await Promise.all([
    read("original.cbl"), read("modified.cbl"), read("correct.cbl"), read("broken.cbl"), read("handwritten.dat"),
  ]);
  return [
    {
      id: "bug",
      label: "Interest calc · AI refactor",
      description: "An AI cleanup that extracted a paragraph and quietly dropped ROUNDED.",
      original, modified, sampleInput: handwritten,
    },
    {
      id: "correct",
      label: "Interest calc · correct refactor",
      description: "The same cleanup with ROUNDED kept. Should pass.",
      original, modified: correct, sampleInput: handwritten,
    },
    {
      id: "broken",
      label: "Interest calc · doesn't compile",
      description: "A change that references a field that doesn't exist.",
      original, modified: broken, sampleInput: handwritten,
    },
  ];
}
