// One-time setup: boot a Vercel Sandbox, install GnuCOBOL, snapshot it.
// Prints COBOL_SNAPSHOT_ID to add to the Vercel project env and .env.local.
// Usage: npm run sandbox:snapshot   (needs `vercel link` + `vercel env pull`)
import { createCobolSandbox } from "../src/lib/exec/sandbox";

const t0 = Date.now();
console.error("booting sandbox (ubuntu) and installing GnuCOBOL…");
const { sandbox, installed } = await createCobolSandbox({ snapshotId: "", timeoutMs: 15 * 60_000 });
const v = await sandbox.runCommand("cobc", ["--version"]);
console.error(`${(await v.stdout()).split("\n")[0]}  (installed: ${installed}, ${((Date.now() - t0) / 1000).toFixed(1)}s)`);

// smoke test: compile and run a one-liner
await sandbox.writeFiles([{ path: "/vercel/sandbox/hello.cbl", content: Buffer.from(
  "       IDENTIFICATION DIVISION.\n       PROGRAM-ID. HELLO.\n       PROCEDURE DIVISION.\n           DISPLAY \"COBOL OK\".\n           STOP RUN.\n") }]);
const hello = await sandbox.runCommand({ cmd: "bash", args: ["-lc", "cobc -x -o hello hello.cbl && ./hello"], cwd: "/vercel/sandbox" });
console.error(`smoke test: ${(await hello.output("both")).trim()}`);
if (hello.exitCode !== 0) process.exit(1);

const snap = await sandbox.snapshot({ expiration: 0 });
console.log(`COBOL_SNAPSHOT_ID=${snap.snapshotId}`);
console.error(`done in ${((Date.now() - t0) / 1000).toFixed(1)}s`);
