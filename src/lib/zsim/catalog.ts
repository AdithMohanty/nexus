/**
 * Integrated catalog (ICF-style) for a simulated region. Maps data set names
 * to physical files and attributes. Persisted as catalog.json in the region.
 */

export type Dsorg = "PS" | "KSDS" | "ESDS" | "RRDS" | "AIX" | "PATH" | "GDG" | "PO";

export type Keys = { len: number; off: number };

export type Dataset = {
  dsn: string;
  dsorg: Dsorg;
  recfm?: string;
  lrecl?: number;
  /** physical file, relative to the region root (absent for GDG bases and PATHs) */
  file?: string;
  keys?: Keys;
  /** alternate indexes defined over this KSDS */
  aix?: { dsn: string; keys: Keys; unique: boolean }[];
  /** AIX / PATH: the base cluster (PATH: the AIX it goes through) */
  relate?: string;
  /** GDG base: generation limit and cataloged generations, oldest first */
  gdg?: { limit: number; generations: string[] };
  created: string;
  updated?: string;
};

export type Catalog = { region: string; jobCounter: number; datasets: Record<string, Dataset> };

export const emptyCatalog = (region: string): Catalog => ({ region, jobCounter: 0, datasets: {} });

export const fileFor = (dsn: string) => `ds/${dsn}`;

/** Resolve a GDG relative reference: (0) current, (-1) previous, (+1) new. */
export function gdgGeneration(cat: Catalog, base: string, rel: number, newGens: Map<string, string>): { dsn: string; isNew: boolean } | null {
  const b = cat.datasets[base];
  const gens = b?.gdg?.generations ?? [];
  if (rel > 0) {
    const existing = newGens.get(`${base}(+${rel})`);
    if (existing) return { dsn: existing, isNew: true };
    const last = gens.at(-1);
    const n = (last ? Number(last.match(/\.G(\d{4})V00$/)?.[1] ?? 0) : 0) + rel;
    const dsn = `${base}.G${String(n).padStart(4, "0")}V00`;
    newGens.set(`${base}(+${rel})`, dsn);
    return { dsn, isNew: true };
  }
  // a generation created earlier in this job counts as (0) for later steps
  const created = newGens.get(`${base}(+1)`);
  if (rel === 0 && created) return { dsn: created, isNew: false };
  const g = gens[gens.length - 1 + rel];
  return g ? { dsn: g, isNew: false } : null;
}

export function addGeneration(cat: Catalog, base: string, dsn: string): string[] {
  const b = cat.datasets[base];
  if (!b?.gdg) return [];
  b.gdg.generations.push(dsn);
  const rolled: string[] = [];
  while (b.gdg.generations.length > b.gdg.limit) rolled.push(b.gdg.generations.shift()!);
  return rolled;
}
