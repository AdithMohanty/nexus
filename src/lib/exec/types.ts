import type { VersionResult } from "../types";

export type VersionJob = {
  label: "original" | "modified";
  source: string;
  /** file name the program ASSIGNs its input to */
  inputFile: string;
  /** file name the program ASSIGNs its output to */
  outputFile: string;
  input: string;
  flags: string[];
};

export type ProgressEvent =
  | { type: "sandbox.ready"; executor: string }
  | { type: "compile"; label: VersionJob["label"]; ok: boolean; ms: number }
  | { type: "run"; label: VersionJob["label"]; exitCode: number | null; ms: number; lines: number }
  | { type: "diff.done"; failed: number; total: number };

/** Something that can compile and run COBOL: local GnuCOBOL today, Vercel Sandbox in the app. */
export interface Executor {
  name: string;
  compilerVersion(): Promise<string>;
  run(job: VersionJob, onEvent?: (e: ProgressEvent) => void): Promise<VersionResult>;
  dispose?(): Promise<void>;
}
