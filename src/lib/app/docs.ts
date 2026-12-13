import { mkdir, readFile, readdir, rename, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { get, list, put } from "@vercel/blob";

/**
 * Small JSON document store: Vercel Blob (private) when connected, local files in .data/ otherwise.
 * Used for test suites, change sets and suite-run history.
 */
const blob = () => Boolean(process.env.BLOB_READ_WRITE_TOKEN || process.env.BLOB_STORE_ID);
const LOCAL = join(process.cwd(), ".data");
const SAFE = /^[a-z0-9][a-z0-9/_-]*$/i;

export async function putDoc<T>(path: string, value: T): Promise<void> {
  if (!SAFE.test(path)) throw new Error("bad doc path");
  const body = JSON.stringify(value);
  if (blob()) { await put(`docs/${path}.json`, body, { access: "private", contentType: "application/json", addRandomSuffix: false, allowOverwrite: true }); return; }
  const f = join(LOCAL, `${path}.json`);
  await mkdir(dirname(f), { recursive: true });
  const tmp = `${f}.${Math.random().toString(36).slice(2)}.tmp`;
  await writeFile(tmp, body);
  await rename(tmp, f);
}

export async function getDoc<T>(path: string): Promise<T | null> {
  if (!SAFE.test(path)) return null;
  if (blob()) {
    const r = await get(`docs/${path}.json`, { access: "private", useCache: false }).catch(() => null);
    if (!r || r.statusCode !== 200) return null;
    return (await new Response(r.stream).json()) as T;
  }
  try { return JSON.parse(await readFile(join(LOCAL, `${path}.json`), "utf8")) as T; } catch { return null; }
}

export async function listDocs<T>(prefix: string): Promise<T[]> {
  if (!SAFE.test(prefix)) return [];
  if (blob()) {
    const { blobs } = await list({ prefix: `docs/${prefix}/` });
    const out: T[] = [];
    for (const b of blobs) { const v = await getDoc<T>(b.pathname.replace(/^docs\//, "").replace(/\.json$/, "")); if (v) out.push(v); }
    return out;
  }
  const dir = join(LOCAL, prefix);
  const out: T[] = [];
  for (const f of await readdir(dir).catch(() => [])) if (f.endsWith(".json") && !f.endsWith(".tmp")) { try { out.push(JSON.parse(await readFile(join(dir, f), "utf8"))); } catch { /* skip */ } }
  return out;
}

export const newId = (p: string) => `${p}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
