/**
 * Size-capped LRU cache backed by IndexedDB (with in-memory fallback for non-IDB environments).
 * Caches SignScript translations & lexicon metadata for offline-first playback (Section 12).
 */

export interface CacheEntry<T> {
  key: string;
  value: T;
  bytes: number;
  lastAccess: number;
}

const DB_NAME = "signbridge_ext_cache";
const STORE_NAME = "lru_entries";
const DB_VERSION = 1;

export class LruCache<T = unknown> {
  private readonly maxBytes: number;
  private readonly memory = new Map<string, CacheEntry<T>>();
  private dbPromise: Promise<IDBDatabase | null> | null = null;

  constructor(maxBytes = 5 * 1024 * 1024) {
    this.maxBytes = maxBytes;
  }

  private openDb(): Promise<IDBDatabase | null> {
    if (this.dbPromise) return this.dbPromise;
    if (typeof indexedDB === "undefined") {
      this.dbPromise = Promise.resolve(null);
      return this.dbPromise;
    }
    this.dbPromise = new Promise((resolve) => {
      try {
        const req = indexedDB.open(DB_NAME, DB_VERSION);
        req.onupgradeneeded = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains(STORE_NAME)) {
            db.createObjectStore(STORE_NAME, { keyPath: "key" });
          }
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
    return this.dbPromise;
  }

  async get(key: string): Promise<T | undefined> {
    const db = await this.openDb();
    if (!db) {
      const hit = this.memory.get(key);
      if (!hit) return undefined;
      hit.lastAccess = Date.now();
      this.memory.delete(key);
      this.memory.set(key, hit);
      return hit.value;
    }
    return new Promise((resolve) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(key);
      req.onsuccess = () => {
        const entry = req.result as CacheEntry<T> | undefined;
        if (!entry) {
          resolve(undefined);
          return;
        }
        entry.lastAccess = Date.now();
        store.put(entry);
        resolve(entry.value);
      };
      req.onerror = () => resolve(undefined);
    });
  }

  async set(key: string, value: T): Promise<void> {
    const serialized = JSON.stringify(value);
    const bytes = serialized ? serialized.length * 2 : 0;
    if (bytes > this.maxBytes) return;

    const entry: CacheEntry<T> = { key, value, bytes, lastAccess: Date.now() };
    const db = await this.openDb();
    if (!db) {
      this.memory.delete(key);
      this.memory.set(key, entry);
      this.evictMemory();
      return;
    }

    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      const store = tx.objectStore(STORE_NAME);
      store.put(entry);
      const allReq = store.getAll();
      allReq.onsuccess = () => {
        const rows = (allReq.result as CacheEntry<T>[]) ?? [];
        let total = rows.reduce((s, r) => s + r.bytes, 0);
        if (total > this.maxBytes) {
          rows.sort((a, b) => a.lastAccess - b.lastAccess);
          for (const victim of rows) {
            if (total <= this.maxBytes) break;
            if (victim.key === key) continue;
            store.delete(victim.key);
            total -= victim.bytes;
          }
        }
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  }

  async clear(): Promise<void> {
    this.memory.clear();
    const db = await this.openDb();
    if (!db) return;
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  }

  private evictMemory(): void {
    let total = 0;
    for (const e of this.memory.values()) total += e.bytes;
    if (total <= this.maxBytes) return;
    for (const [k, e] of this.memory) {
      if (total <= this.maxBytes) break;
      this.memory.delete(k);
      total -= e.bytes;
    }
  }
}
