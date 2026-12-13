import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { get, put } from "@vercel/blob";
import type { Run } from "./types";

/**
 * Run storage. Vercel Blob (private) when a store is connected, otherwise
 * local JSON files in .runs/ for development.
 */
const blobEnabled = () => Boolean(process.env.BLOB_READ_WRITE_TOKEN || process.env.BLOB_STORE_ID);
const LOCAL_DIR = join(process.cwd(), ".runs");
const ID_RE = /^[A-Za-z0-9_-]{4,32}$/;

export async function saveRun(run: Run): Promise<void> {
  const body = JSON.stringify(run);
  if (blobEnabled()) {
    await put(`runs/${run.id}.json`, body, {
      access: "private", contentType: "application/json", addRandomSuffix: false, allowOverwrite: true,
    });
    return;
  }
  await mkdir(LOCAL_DIR, { recursive: true });
  await writeFile(join(LOCAL_DIR, `${run.id}.json`), body);
}

export async function getRun(id: string): Promise<Run | null> {
  if (!ID_RE.test(id)) return null;
  if (blobEnabled()) {
    const r = await get(`runs/${id}.json`, { access: "private", useCache: false }).catch(() => null);
    if (!r || r.statusCode !== 200) return null;
    return (await new Response(r.stream).json()) as Run;
  }
  try {
    return JSON.parse(await readFile(join(LOCAL_DIR, `${id}.json`), "utf8")) as Run;
  } catch {
    return null;
  }
}
