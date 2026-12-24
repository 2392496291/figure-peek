import type { PinnedTarget } from "./types";

/** Where a document came from. */
export type DocKind = "local" | "url";

/** Identity of a document, independent of where its bytes live. */
export interface DocMeta {
  /** `local:<sha256>` for local files, `url:<normalized url>` for online PDFs. */
  id: string;
  name: string;
  kind: DocKind;
  url?: string;
  size: number;
}

/** Everything we remember about one document, persisted in IndexedDB. */
export interface DocRecord extends DocMeta {
  numPages: number;
  lastReadAt: number;
  /** 0-based page index at the top of the viewport. */
  lastPage: number;
  /** 0..1 — how far into that page the reader is. */
  pageFraction: number;
  zoom: number;
  pins: PinnedTarget[];
  /** Whether the PDF bytes are cached locally, so it can reopen offline. */
  fileStored: boolean;
}

const DB_NAME = "figurepeek";
const DB_VERSION = 1;
const STORE_DOCS = "docs";
const STORE_FILES = "files";
const MAX_DOCS = 40;
export const MAX_STORED_FILE_BYTES = 80 * 1024 * 1024;

let dbPromise: Promise<IDBDatabase | null> | null = null;

function openDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === "undefined") return Promise.resolve(null);
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_DOCS)) {
          db.createObjectStore(STORE_DOCS, { keyPath: "id" });
        }
        if (!db.objectStoreNames.contains(STORE_FILES)) {
          db.createObjectStore(STORE_FILES);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
  return dbPromise;
}

function requestToPromise<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function txDone(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

/** SHA-256 (or a cheap fallback) used as the identity of a local file. */
export async function fingerprint(data: ArrayBuffer): Promise<string> {
  try {
    if (globalThis.crypto?.subtle) {
      const digest = await crypto.subtle.digest("SHA-256", data);
      const bytes = new Uint8Array(digest);
      let hex = "";
      for (const b of bytes) hex += b.toString(16).padStart(2, "0");
      return `local:${hex}`;
    }
  } catch {
    /* fall through */
  }
  const view = new Uint8Array(data);
  let h = 2166136261;
  for (let i = 0; i < view.length; i += 1) {
    h ^= view[i];
    h = Math.imul(h, 16777619);
  }
  return `local:${(h >>> 0).toString(16)}-${view.length}`;
}

export async function listDocs(): Promise<DocRecord[]> {
  const db = await openDb();
  if (!db) return [];
  try {
    const tx = db.transaction(STORE_DOCS, "readonly");
    const all = await requestToPromise<DocRecord[]>(
      tx.objectStore(STORE_DOCS).getAll() as IDBRequest<DocRecord[]>,
    );
    return all.sort((a, b) => b.lastReadAt - a.lastReadAt);
  } catch {
    return [];
  }
}

export async function getDoc(id: string): Promise<DocRecord | null> {
  const db = await openDb();
  if (!db) return null;
  try {
    const tx = db.transaction(STORE_DOCS, "readonly");
    const rec = await requestToPromise<DocRecord | undefined>(
      tx.objectStore(STORE_DOCS).get(id) as IDBRequest<DocRecord | undefined>,
    );
    return rec ?? null;
  } catch {
    return null;
  }
}

export async function getFile(id: string): Promise<ArrayBuffer | null> {
  const db = await openDb();
  if (!db) return null;
  try {
    const tx = db.transaction(STORE_FILES, "readonly");
    const value = await requestToPromise<ArrayBuffer | undefined>(
      tx.objectStore(STORE_FILES).get(id) as IDBRequest<ArrayBuffer | undefined>,
    );
    return value ?? null;
  } catch {
    return null;
  }
}

/** Save a document record, optionally caching its PDF bytes. Returns the record as stored. */
export async function saveDocument(record: DocRecord, fileData: ArrayBuffer | null): Promise<DocRecord> {
  const db = await openDb();
  if (!db) return { ...record, fileStored: false };
  let next: DocRecord = record;

  if (fileData && fileData.byteLength <= MAX_STORED_FILE_BYTES) {
    try {
      const tx = db.transaction([STORE_DOCS, STORE_FILES], "readwrite");
      tx.objectStore(STORE_FILES).put(fileData, record.id);
      next = { ...record, fileStored: true };
      tx.objectStore(STORE_DOCS).put(next);
      await txDone(tx);
      void pruneOldest();
      return next;
    } catch {
      // Quota exceeded or similar: keep the metadata, drop the cached bytes.
      next = { ...record, fileStored: false };
    }
  }
  try {
    const tx = db.transaction(STORE_DOCS, "readwrite");
    tx.objectStore(STORE_DOCS).put(next);
    await txDone(tx);
  } catch {
    /* best-effort persistence */
  }
  void pruneOldest();
  return next;
}

export async function deleteDoc(id: string): Promise<void> {
  const db = await openDb();
  if (!db) return;
  try {
    const tx = db.transaction([STORE_DOCS, STORE_FILES], "readwrite");
    tx.objectStore(STORE_DOCS).delete(id);
    tx.objectStore(STORE_FILES).delete(id);
    await txDone(tx);
  } catch {
    /* ignore */
  }
}

async function pruneOldest(): Promise<void> {
  const docs = await listDocs();
  if (docs.length <= MAX_DOCS) return;
  const db = await openDb();
  if (!db) return;
  const extra = docs.slice(MAX_DOCS);
  try {
    const tx = db.transaction([STORE_DOCS, STORE_FILES], "readwrite");
    for (const d of extra) {
      tx.objectStore(STORE_DOCS).delete(d.id);
      tx.objectStore(STORE_FILES).delete(d.id);
    }
    await txDone(tx);
  } catch {
    /* ignore */
  }
}

export function formatAgo(ts: number, now = Date.now()): string {
  const diff = Math.max(0, now - ts);
  const min = Math.floor(diff / 60000);
  if (min < 1) return "刚刚";
  if (min < 60) return `${min} 分钟前`;
  const hours = Math.floor(min / 60);
  if (hours < 24) return `${hours} 小时前`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days} 天前`;
  const d = new Date(ts);
  return `${d.getMonth() + 1} 月 ${d.getDate()} 日`;
}
