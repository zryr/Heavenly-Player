import type { ResumeRecord } from '../types/player';
import {
  computePrunedRecordIds,
  DEFAULT_MAX_PROGRESS_RECORDS,
  normalizeStoredProgressRecord,
} from './progressSyncLogic';

export const PROGRESS_IDB_NAME = 'heavenly_player_progress_v1';
export const PROGRESS_IDB_VERSION = 1;
export const PROGRESS_STORE_NAME = 'playback_progress';
export const FILE_HANDLE_STORE_NAME = 'file_handles';
export const PROGRESS_SYNC_CHANNEL_NAME = 'heavenly_player_progress_sync_v1';

interface PermissionCapableFileHandle extends FileSystemFileHandle {
  queryPermission?: (desc?: { mode?: 'read' | 'readwrite' }) => Promise<PermissionState>;
  requestPermission?: (desc?: { mode?: 'read' | 'readwrite' }) => Promise<PermissionState>;
}

export type ProgressSyncEvent =
  | { type: 'upsert'; record: ResumeRecord }
  | { type: 'delete'; fileId: string };

type ProgressSyncWireMessage =
  | { type: 'upsert'; senderId: string; record: ResumeRecord }
  | { type: 'delete'; senderId: string; fileId: string };

const SESSION_TAB_ID = `hp-tab-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

let cachedDbPromise: Promise<IDBDatabase | null> | null = null;

function openProgressDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  if (cachedDbPromise) return cachedDbPromise;

  cachedDbPromise = new Promise<IDBDatabase | null>((resolve) => {
    try {
      const req = indexedDB.open(PROGRESS_IDB_NAME, PROGRESS_IDB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(PROGRESS_STORE_NAME)) {
          const progressStore = db.createObjectStore(PROGRESS_STORE_NAME, {
            keyPath: 'fileId',
          });
          progressStore.createIndex('by_updatedAt', 'updatedAt', { unique: false });
        }
        if (!db.objectStoreNames.contains(FILE_HANDLE_STORE_NAME)) {
          db.createObjectStore(FILE_HANDLE_STORE_NAME);
        }
      };
      req.onsuccess = () => {
        const db = req.result;
        db.onversionchange = () => {
          db.close();
          cachedDbPromise = null;
        };
        db.onclose = () => {
          cachedDbPromise = null;
        };
        resolve(db);
      };
      req.onerror = () => {
        cachedDbPromise = null;
        resolve(null);
      };
      req.onblocked = () => {
        cachedDbPromise = null;
        resolve(null);
      };
    } catch {
      cachedDbPromise = null;
      resolve(null);
    }
  });

  return cachedDbPromise;
}

/**
 * Loads all persisted playback progress records from IndexedDB, returning a clean
 * `fileId -> ResumeRecord` map safe against malformed/partial records.
 */
export async function loadAllProgressRecords(): Promise<Record<string, ResumeRecord>> {
  const db = await openProgressDb();
  if (!db) return {};

  return new Promise<Record<string, ResumeRecord>>((resolve) => {
    try {
      const tx = db.transaction(PROGRESS_STORE_NAME, 'readonly');
      const store = tx.objectStore(PROGRESS_STORE_NAME);
      const req = store.getAll();
      req.onsuccess = () => {
        const rawList = Array.isArray(req.result) ? req.result : [];
        const out: Record<string, ResumeRecord> = {};
        for (const item of rawList) {
          const normalized = normalizeStoredProgressRecord(item);
          if (normalized) {
            out[normalized.fileId] = normalized;
          }
        }
        resolve(out);
      };
      req.onerror = () => resolve({});
    } catch {
      resolve({});
    }
  });
}

/**
 * Loads a single playback progress record by `fileId` directly from IndexedDB.
 * Useful when a user opens a file immediately after reload before full hydration finishes.
 */
export async function loadProgressRecord(fileId: string): Promise<ResumeRecord | null> {
  if (!fileId) return null;
  const db = await openProgressDb();
  if (!db) return null;

  return new Promise<ResumeRecord | null>((resolve) => {
    try {
      const tx = db.transaction(PROGRESS_STORE_NAME, 'readonly');
      const req = tx.objectStore(PROGRESS_STORE_NAME).get(fileId);
      req.onsuccess = () => resolve(normalizeStoredProgressRecord(req.result));
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

/**
 * Upserts a single playback progress record into IndexedDB.
 */
export async function putProgressRecord(record: ResumeRecord): Promise<boolean> {
  const normalized = normalizeStoredProgressRecord(record);
  if (!normalized) return false;

  const db = await openProgressDb();
  if (!db) return false;

  return new Promise<boolean>((resolve) => {
    try {
      const tx = db.transaction(PROGRESS_STORE_NAME, 'readwrite');
      tx.objectStore(PROGRESS_STORE_NAME).put(normalized);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
      tx.onabort = () => resolve(false);
    } catch {
      resolve(false);
    }
  });
}

/**
 * Batch-upserts multiple playback progress records in a single IndexedDB transaction
 * (used for legacy localStorage migration and startup backfill).
 */
export async function putProgressRecordsBatch(records: ResumeRecord[]): Promise<boolean> {
  if (records.length === 0) return true;
  const normalizedList = records
    .map((r) => normalizeStoredProgressRecord(r))
    .filter((r): r is ResumeRecord => r !== null);
  if (normalizedList.length === 0) return true;

  const db = await openProgressDb();
  if (!db) return false;

  return new Promise<boolean>((resolve) => {
    try {
      const tx = db.transaction(PROGRESS_STORE_NAME, 'readwrite');
      const store = tx.objectStore(PROGRESS_STORE_NAME);
      for (const rec of normalizedList) {
        store.put(rec);
      }
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
      tx.onabort = () => resolve(false);
    } catch {
      resolve(false);
    }
  });
}

/**
 * Permanently deletes a playback progress record from IndexedDB.
 */
export async function deleteProgressRecord(fileId: string): Promise<boolean> {
  if (!fileId) return false;
  const db = await openProgressDb();
  if (!db) return false;

  return new Promise<boolean>((resolve) => {
    try {
      const tx = db.transaction(PROGRESS_STORE_NAME, 'readwrite');
      tx.objectStore(PROGRESS_STORE_NAME).delete(fileId);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
      tx.onabort = () => resolve(false);
    } catch {
      resolve(false);
    }
  });
}

/**
 * Prunes oldest playback records & matching file handles if IndexedDB grows past `maxEntries`.
 */
export async function pruneOldProgressRecords(
  maxEntries = DEFAULT_MAX_PROGRESS_RECORDS
): Promise<void> {
  const all = await loadAllProgressRecords();
  const staleIds = computePrunedRecordIds(Object.values(all), maxEntries);
  if (staleIds.length === 0) return;

  const db = await openProgressDb();
  if (!db) return;

  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction([PROGRESS_STORE_NAME, FILE_HANDLE_STORE_NAME], 'readwrite');
      const progressStore = tx.objectStore(PROGRESS_STORE_NAME);
      const handleStore = tx.objectStore(FILE_HANDLE_STORE_NAME);
      for (const id of staleIds) {
        progressStore.delete(id);
        handleStore.delete(id);
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    } catch {
      resolve();
    }
  });
}

/* ==================== PERSISTENT FILE HANDLES (OPTIONAL 1-CLICK RESUME) ==================== */

export async function saveFileHandle(
  fileId: string,
  handle: FileSystemFileHandle
): Promise<boolean> {
  if (!fileId || !handle) return false;
  const db = await openProgressDb();
  if (!db) return false;

  return new Promise<boolean>((resolve) => {
    try {
      const tx = db.transaction(FILE_HANDLE_STORE_NAME, 'readwrite');
      tx.objectStore(FILE_HANDLE_STORE_NAME).put(handle, fileId);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
      tx.onabort = () => resolve(false);
    } catch {
      resolve(false);
    }
  });
}

export async function loadFileHandle(fileId: string): Promise<FileSystemFileHandle | null> {
  if (!fileId) return null;
  const db = await openProgressDb();
  if (!db) return null;

  return new Promise<FileSystemFileHandle | null>((resolve) => {
    try {
      const tx = db.transaction(FILE_HANDLE_STORE_NAME, 'readonly');
      const req = tx.objectStore(FILE_HANDLE_STORE_NAME).get(fileId);
      req.onsuccess = () => resolve((req.result as FileSystemFileHandle) ?? null);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function listSavedFileHandleIds(): Promise<string[]> {
  const db = await openProgressDb();
  if (!db) return [];

  return new Promise<string[]>((resolve) => {
    try {
      const tx = db.transaction(FILE_HANDLE_STORE_NAME, 'readonly');
      const req = tx.objectStore(FILE_HANDLE_STORE_NAME).getAllKeys();
      req.onsuccess = () => {
        const keys = Array.isArray(req.result) ? req.result : [];
        resolve(keys.filter((k): k is string => typeof k === 'string'));
      };
      req.onerror = () => resolve([]);
    } catch {
      resolve([]);
    }
  });
}

export async function deleteFileHandle(fileId: string): Promise<void> {
  if (!fileId) return;
  const db = await openProgressDb();
  if (!db) return;

  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(FILE_HANDLE_STORE_NAME, 'readwrite');
      tx.objectStore(FILE_HANDLE_STORE_NAME).delete(fileId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function ensureFileHandleReadPermission(
  handle: FileSystemFileHandle,
  requestIfPrompt: boolean
): Promise<'granted' | 'prompt' | 'denied'> {
  const h = handle as PermissionCapableFileHandle;
  try {
    const status = (await h.queryPermission?.({ mode: 'read' })) ?? 'granted';
    if (status === 'granted') return 'granted';
    if (requestIfPrompt && typeof h.requestPermission === 'function') {
      const next = await h.requestPermission({ mode: 'read' });
      return next === 'granted' ? 'granted' : 'denied';
    }
    return status === 'denied' ? 'denied' : 'prompt';
  } catch {
    return 'denied';
  }
}

/* ==================== CROSS-SESSION REAL-TIME SYNC (BroadcastChannel) ==================== */

let sharedBroadcastChannel: BroadcastChannel | null = null;

function getSyncChannel(): BroadcastChannel | null {
  if (typeof BroadcastChannel === 'undefined') return null;
  if (sharedBroadcastChannel) return sharedBroadcastChannel;
  try {
    sharedBroadcastChannel = new BroadcastChannel(PROGRESS_SYNC_CHANNEL_NAME);
    return sharedBroadcastChannel;
  } catch {
    return null;
  }
}

export function broadcastProgressUpsert(record: ResumeRecord): void {
  const normalized = normalizeStoredProgressRecord(record);
  if (!normalized) return;
  try {
    const channel = getSyncChannel();
    const message: ProgressSyncWireMessage = {
      type: 'upsert',
      senderId: SESSION_TAB_ID,
      record: normalized,
    };
    channel?.postMessage(message);
  } catch {
    // Ignore environments where BroadcastChannel posting is restricted
  }
}

export function broadcastProgressDelete(fileId: string): void {
  if (!fileId) return;
  try {
    const channel = getSyncChannel();
    const message: ProgressSyncWireMessage = {
      type: 'delete',
      senderId: SESSION_TAB_ID,
      fileId,
    };
    channel?.postMessage(message);
  } catch {
    // Ignore
  }
}

/**
 * Subscribes to playback progress updates and removals broadcast from other open tabs/windows.
 */
export function subscribeProgressSync(
  onEvent: (event: ProgressSyncEvent) => void
): () => void {
  if (typeof BroadcastChannel === 'undefined') return () => {};
  let channel: BroadcastChannel | null = null;
  try {
    channel = new BroadcastChannel(PROGRESS_SYNC_CHANNEL_NAME);
  } catch {
    return () => {};
  }

  const handleMessage = (ev: MessageEvent<unknown>) => {
    const data = ev.data as Partial<ProgressSyncWireMessage> | null;
    if (!data || typeof data !== 'object') return;
    if (data.senderId === SESSION_TAB_ID) return;

    if (data.type === 'upsert') {
      const normalized = normalizeStoredProgressRecord(data.record);
      if (normalized) {
        onEvent({ type: 'upsert', record: normalized });
      }
    } else if (data.type === 'delete' && typeof data.fileId === 'string' && data.fileId.trim()) {
      onEvent({ type: 'delete', fileId: data.fileId.trim() });
    }
  };

  channel.addEventListener('message', handleMessage);
  return () => {
    channel?.removeEventListener('message', handleMessage);
    try {
      channel?.close();
    } catch {
      // Ignore
    }
  };
}
