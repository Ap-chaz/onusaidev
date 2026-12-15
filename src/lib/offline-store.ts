import type { CaseBrief, LegalUnit, SavedLibrary } from "@/types/api";

const DB_NAME = "onus-offline";
const DB_VERSION = 1;
const STORE_PACKS = "packs";
const STORE_BRIEFS = "briefs";
const STORE_UNITS = "units";
const STORE_META = "meta";

export interface OfflinePackBundle {
  unitId: string;
  unit: LegalUnit;
  briefs: CaseBrief[];
  savedAt: string;
  sizeKb: number;
}

function openDb(): Promise<IDBDatabase | null> {
  if (typeof window === "undefined" || !("indexedDB" in window)) {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    try {
      const req = window.indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_PACKS)) {
          db.createObjectStore(STORE_PACKS, { keyPath: "unitId" });
        }
        if (!db.objectStoreNames.contains(STORE_BRIEFS)) {
          db.createObjectStore(STORE_BRIEFS, { keyPath: "id" });
        }
        if (!db.objectStoreNames.contains(STORE_UNITS)) {
          db.createObjectStore(STORE_UNITS, { keyPath: "id" });
        }
        if (!db.objectStoreNames.contains(STORE_META)) {
          db.createObjectStore(STORE_META, { keyPath: "key" });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function withStore<T>(
  storeName: string,
  mode: IDBTransactionMode,
  fn: (store: IDBObjectStore) => IDBRequest<T> | void,
): Promise<T | null> {
  const db = await openDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(storeName, mode);
      const store = tx.objectStore(storeName);
      const req = fn(store);
      let result: T | null = null;
      if (req) {
        req.onsuccess = () => {
          result = req.result ?? null;
        };
      }
      tx.oncomplete = () => {
        db.close();
        resolve(result);
      };
      tx.onerror = () => {
        db.close();
        resolve(null);
      };
    } catch {
      db.close();
      resolve(null);
    }
  });
}

export async function saveOfflineUnitPack(bundle: OfflinePackBundle): Promise<void> {
  const db = await openDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction([STORE_PACKS, STORE_UNITS, STORE_BRIEFS], "readwrite");
      tx.objectStore(STORE_PACKS).put(bundle);
      tx.objectStore(STORE_UNITS).put(bundle.unit);
      const briefStore = tx.objectStore(STORE_BRIEFS);
      for (const b of bundle.briefs) {
        briefStore.put(b);
      }
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    } catch {
      db.close();
      resolve();
    }
  });
}

export async function removeOfflineUnitPack(unitId: string): Promise<void> {
  const db = await openDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction([STORE_PACKS], "readwrite");
      tx.objectStore(STORE_PACKS).delete(unitId);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    } catch {
      db.close();
      resolve();
    }
  });
}

export async function cacheUnits(units: LegalUnit[]): Promise<void> {
  const db = await openDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_UNITS, "readwrite");
      const store = tx.objectStore(STORE_UNITS);
      for (const u of units) store.put(u);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    } catch {
      db.close();
      resolve();
    }
  });
}

export async function cacheBriefs(briefs: CaseBrief[]): Promise<void> {
  const db = await openDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_BRIEFS, "readwrite");
      const store = tx.objectStore(STORE_BRIEFS);
      for (const b of briefs) store.put(b);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    } catch {
      db.close();
      resolve();
    }
  });
}

export async function getOfflineUnits(): Promise<LegalUnit[] | null> {
  const res = await withStore<LegalUnit[]>(STORE_UNITS, "readonly", (s) => s.getAll());
  return res && res.length > 0 ? res : null;
}

export async function getOfflineBriefs(): Promise<CaseBrief[] | null> {
  const res = await withStore<CaseBrief[]>(STORE_BRIEFS, "readonly", (s) => s.getAll());
  return res && res.length > 0 ? res : null;
}

export async function getOfflineBrief(id: string): Promise<CaseBrief | null> {
  return withStore<CaseBrief>(STORE_BRIEFS, "readonly", (s) => s.get(id));
}

export async function cacheSavedLibrary(library: SavedLibrary): Promise<void> {
  await withStore(STORE_META, "readwrite", (s) =>
    s.put({ key: "saved-library", value: library }),
  );
}

export async function getOfflineSavedLibrary(): Promise<SavedLibrary | null> {
  const record = await withStore<{ key: string; value: SavedLibrary }>(
    STORE_META,
    "readonly",
    (s) => s.get("saved-library"),
  );
  return record?.value ?? null;
}

export async function deleteOfflineBrief(id: string): Promise<void> {
  await withStore(STORE_BRIEFS, "readwrite", (s) => s.delete(id));
}

export interface OfflineRefreshPlan {
  updated: CaseBrief[];
  removedIds: string[];
  unchangedIds: string[];
}

/** Fingerprint of the server fields the offline copy shows. */
export function offlineBriefFingerprint(b: CaseBrief): string {
  return JSON.stringify([
    b.caseName,
    b.citation,
    b.court,
    b.year,
    b.unitId,
    b.facts,
    b.proceduralHistory,
    b.issues,
    b.holding,
    b.ratioDecidendi,
    b.statutesAndCasesCited,
    b.sourceUrl,
    b.lastCheckedAt,
    b.treatmentStatus,
    b.treatmentNote ?? "",
    b.reviewedBy ?? "",
    b.citedAuthorities,
    b.citedBy,
  ]);
}

/** Decide which cached briefs must refresh or be removed because they no longer exist. */
export function planOfflineBriefRefresh(
  cached: CaseBrief[],
  server: CaseBrief[],
): OfflineRefreshPlan {
  const serverById = new Map(server.map((b) => [b.id, b]));
  const plan: OfflineRefreshPlan = { updated: [], removedIds: [], unchangedIds: [] };
  for (const old of cached) {
    const fresh = serverById.get(old.id);
    if (!fresh) {
      plan.removedIds.push(old.id);
    } else if (offlineBriefFingerprint(old) !== offlineBriefFingerprint(fresh)) {
      plan.updated.push(fresh);
    } else {
      plan.unchangedIds.push(old.id);
    }
  }
  return plan;
}

export interface BriefCacheStore {
  put(brief: CaseBrief): Promise<void>;
  remove(id: string): Promise<void>;
}

/** Apply a refresh plan to a cache. It never touches notes or other saved data. */
export async function applyOfflineBriefRefresh(
  plan: OfflineRefreshPlan,
  store: BriefCacheStore,
): Promise<void> {
  for (const brief of plan.updated) await store.put(brief);
  for (const id of plan.removedIds) await store.remove(id);
}

/** Remove cached offline entries whose source is gone from the server. Notes are kept. */
export function cleanOfflineLibrary(
  library: SavedLibrary,
  knownSourceIds: Set<string>,
): SavedLibrary {
  return {
    ...library,
    notes: library.notes,
    offlineSources: library.offlineSources.filter((id) => knownSourceIds.has(id)),
    ...(library.offlineItems
      ? { offlineItems: library.offlineItems.filter((s) => knownSourceIds.has(s.id)) }
      : {}),
  };
}

/** Refresh the browser offline pack from the latest server briefs and saved library. */
export async function refreshOfflineCache(
  serverBriefs: CaseBrief[],
  library: SavedLibrary,
): Promise<{ updated: number; removed: number; cleanedSources: number }> {
  const cached = (await getOfflineBriefs()) ?? [];
  const plan = planOfflineBriefRefresh(cached, serverBriefs);
  await applyOfflineBriefRefresh(plan, {
    put: async (brief) => {
      await cacheBriefs([brief]);
    },
    remove: deleteOfflineBrief,
  });
  const known = new Set<string>([
    ...serverBriefs.map((b) => b.id),
    ...(library.offlineItems ?? []).map((s) => s.id),
    ...library.bookmarks.map((s) => s.id),
  ]);
  const cachedLibrary = await getOfflineSavedLibrary();
  let cleanedSources = 0;
  if (cachedLibrary) {
    const cleaned = cleanOfflineLibrary(cachedLibrary, known);
    cleanedSources = cachedLibrary.offlineSources.length - cleaned.offlineSources.length;
    if (cleanedSources > 0) await cacheSavedLibrary(cleaned);
  }
  return { updated: plan.updated.length, removed: plan.removedIds.length, cleanedSources };
}
