const DB_NAME = 'madhur_local_media_v1';
const DB_VERSION = 1;
const STORE_NAME = 'files';

interface StoredFileRecord {
  id: string;
  blob: Blob;
  name: string;
  mimeType: string;
  createdAt: number;
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('IndexedDB unavailable'));
  });
}

const objectUrlCache = new Map<string, string>();

export async function saveLocalMediaFile(id: string, file: File): Promise<string> {
  try {
    const db = await openDb();
    const record: StoredFileRecord = {
      id,
      blob: file,
      name: file.name,
      mimeType: file.type || 'application/octet-stream',
      createdAt: Date.now(),
    };

    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('Failed to save file'));
    });
  } catch {
    // Fallback to session object URL if IndexedDB is unavailable
  }

  const existingUrl = objectUrlCache.get(id);
  if (existingUrl) URL.revokeObjectURL(existingUrl);
  const url = URL.createObjectURL(file);
  objectUrlCache.set(id, url);
  return url;
}

export async function getLocalMediaUrl(id: string): Promise<string | null> {
  const cached = objectUrlCache.get(id);
  if (cached) return cached;

  try {
    const db = await openDb();
    const record = await new Promise<StoredFileRecord | undefined>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(id);
      req.onsuccess = () => resolve(req.result as StoredFileRecord | undefined);
      req.onerror = () => reject(req.error);
    });
    if (!record?.blob) return null;
    const url = URL.createObjectURL(record.blob);
    objectUrlCache.set(id, url);
    return url;
  } catch {
    return null;
  }
}

export async function deleteLocalMediaFile(id: string): Promise<void> {
  const cached = objectUrlCache.get(id);
  if (cached) {
    URL.revokeObjectURL(cached);
    objectUrlCache.delete(id);
  }
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // Ignore cleanup errors
  }
}

export function readMediaDuration(url: string): Promise<number> {
  return new Promise((resolve) => {
    const el = document.createElement('audio');
    el.preload = 'metadata';
    const done = (val: number) => {
      el.removeAttribute('src');
      el.load();
      resolve(Number.isFinite(val) && val > 0 ? Math.round(val) : 180);
    };
    el.onloadedmetadata = () => done(el.duration);
    el.onerror = () => done(180);
    el.src = url;
  });
}
