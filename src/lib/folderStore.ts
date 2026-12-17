import {
  isExternalSubtitleFilename,
  isPlayableVideoFilename,
  type RawFolderFileEntry,
} from './folderLogic';

const IDB_NAME = 'heavenly_player_folders_v1';
const IDB_STORE = 'directory_handles';

interface PermissionCapableHandle extends FileSystemDirectoryHandle {
  queryPermission?: (desc?: { mode?: 'read' | 'readwrite' }) => Promise<PermissionState>;
  requestPermission?: (desc?: { mode?: 'read' | 'readwrite' }) => Promise<PermissionState>;
}

export function supportsDirectoryPicker(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof (window as unknown as { showDirectoryPicker?: unknown }).showDirectoryPicker === 'function'
  );
}

function openHandleDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          db.createObjectStore(IDB_STORE);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function saveDirectoryHandle(
  folderId: string,
  handle: FileSystemDirectoryHandle
): Promise<boolean> {
  const db = await openHandleDb();
  if (!db) return false;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).put(handle, folderId);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
    } catch {
      resolve(false);
    }
  });
}

export async function loadDirectoryHandle(
  folderId: string
): Promise<FileSystemDirectoryHandle | null> {
  const db = await openHandleDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const req = tx.objectStore(IDB_STORE).get(folderId);
      req.onsuccess = () => resolve((req.result as FileSystemDirectoryHandle) ?? null);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function deleteDirectoryHandle(folderId: string): Promise<void> {
  const db = await openHandleDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).delete(folderId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

/**
 * Checks or requests read permission on a saved FileSystemDirectoryHandle.
 */
export async function ensureDirectoryReadPermission(
  handle: FileSystemDirectoryHandle,
  requestIfPrompt: boolean
): Promise<'granted' | 'prompt' | 'denied'> {
  const h = handle as PermissionCapableHandle;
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

const IGNORED_DIRECTORY_NAMES = new Set([
  '.git',
  '.svn',
  '.hg',
  '.Trash',
  '.Trashes',
  '@eaDir',
  '__MACOSX',
  '$RECYCLE.BIN',
  'System Volume Information',
  'node_modules',
]);

function shouldSkipDirectoryName(name: string): boolean {
  return !name || name.startsWith('.') || IGNORED_DIRECTORY_NAMES.has(name);
}

export interface FolderMediaEntriesResult {
  videoEntries: RawFolderFileEntry[];
  subtitleEntries: RawFolderFileEntry[];
}

/**
 * Recursively enumerates playable video files AND companion external subtitle files
 * (.ass, .ssa, .srt, .vtt) from a FileSystemDirectoryHandle across nested subfolders.
 */
export async function readFolderMediaEntriesFromDirectoryHandle(
  rootHandle: FileSystemDirectoryHandle,
  maxDepth = 6
): Promise<FolderMediaEntriesResult> {
  const videoEntries: RawFolderFileEntry[] = [];
  const subtitleEntries: RawFolderFileEntry[] = [];

  async function walk(
    dir: PermissionCapableHandle,
    prefix: string,
    depth: number
  ): Promise<void> {
    if (depth > maxDepth || typeof dir.values !== 'function') return;
    for await (const entry of dir.values()) {
      if (entry.kind === 'file') {
        const isVideo = isPlayableVideoFilename(entry.name);
        const isSub = !isVideo && isExternalSubtitleFilename(entry.name);
        if (!isVideo && !isSub) continue;
        try {
          const fileHandle = entry as FileSystemFileHandle;
          const file = await fileHandle.getFile();
          const relativePath = prefix ? `${prefix}/${entry.name}` : entry.name;
          if (isVideo) {
            videoEntries.push({ file, relativePath, fileHandle });
          } else {
            subtitleEntries.push({ file, relativePath, fileHandle });
          }
        } catch {
          // Skip unreadable individual files
        }
      } else if (entry.kind === 'directory' && depth < maxDepth) {
        if (shouldSkipDirectoryName(entry.name)) continue;
        const subPrefix = prefix ? `${prefix}/${entry.name}` : entry.name;
        await walk(entry as PermissionCapableHandle, subPrefix, depth + 1);
      }
    }
  }

  await walk(rootHandle as PermissionCapableHandle, rootHandle.name, 0);
  return { videoEntries, subtitleEntries };
}

/**
 * Recursively enumerates playable video files from a FileSystemDirectoryHandle
 * across nested season/show subfolders (bounded depth 6, skipping hidden/system dirs).
 */
export async function readPlayableFilesFromDirectoryHandle(
  rootHandle: FileSystemDirectoryHandle,
  maxDepth = 6
): Promise<RawFolderFileEntry[]> {
  const { videoEntries } = await readFolderMediaEntriesFromDirectoryHandle(rootHandle, maxDepth);
  return videoEntries;
}

interface WebkitFileSystemEntryLike {
  isFile: boolean;
  isDirectory: boolean;
  name: string;
  fullPath?: string;
  file?: (success: (f: File) => void, error?: (err: unknown) => void) => void;
  createReader?: () => {
    readEntries: (
      success: (entries: WebkitFileSystemEntryLike[]) => void,
      error?: (err: unknown) => void
    ) => void;
  };
}

async function readAllDirectoryEntryChildren(
  dirEntry: WebkitFileSystemEntryLike
): Promise<WebkitFileSystemEntryLike[]> {
  if (!dirEntry.createReader) return [];
  const reader = dirEntry.createReader();
  const collected: WebkitFileSystemEntryLike[] = [];
  // Spec requires calling readEntries repeatedly until an empty batch is returned
  while (true) {
    const batch = await new Promise<WebkitFileSystemEntryLike[]>((resolve) => {
      try {
        reader.readEntries(
          (entries) => resolve(entries || []),
          () => resolve([])
        );
      } catch {
        resolve([]);
      }
    });
    if (batch.length === 0) break;
    collected.push(...batch);
  }
  return collected;
}

async function walkWebkitEntry(
  entry: WebkitFileSystemEntryLike,
  prefix: string,
  depth: number,
  maxDepth: number,
  outVideos: RawFolderFileEntry[],
  outSubtitles: RawFolderFileEntry[]
): Promise<void> {
  if (depth > maxDepth) return;
  if (entry.isFile && entry.file) {
    const isVideo = isPlayableVideoFilename(entry.name);
    const isSub = !isVideo && isExternalSubtitleFilename(entry.name);
    if (!isVideo && !isSub) return;
    const file = await new Promise<File | null>((resolve) => {
      try {
        entry.file?.(
          (f) => resolve(f),
          () => resolve(null)
        );
      } catch {
        resolve(null);
      }
    });
    if (file) {
      const relativePath = prefix ? `${prefix}/${file.name}` : file.name;
      if (isPlayableVideoFilename(file.name)) {
        outVideos.push({ file, relativePath });
      } else if (isExternalSubtitleFilename(file.name)) {
        outSubtitles.push({ file, relativePath });
      }
    }
    return;
  }
  if (entry.isDirectory && depth < maxDepth) {
    if (depth > 0 && shouldSkipDirectoryName(entry.name)) return;
    const subPrefix = prefix ? `${prefix}/${entry.name}` : entry.name;
    const children = await readAllDirectoryEntryChildren(entry);
    for (const child of children) {
      await walkWebkitEntry(child, subPrefix, depth + 1, maxDepth, outVideos, outSubtitles);
    }
  }
}

export interface DroppedDataTransferResult {
  hasDirectory: boolean;
  rootDirectoryName: string | null;
  directoryEntries: RawFolderFileEntry[];
  directorySubtitleEntries: RawFolderFileEntry[];
  looseFiles: File[];
}

/**
 * Inspects a browser `DataTransfer` from a drop event and recursively scans any dropped
 * folders via `webkitGetAsEntry()` while preserving loose files for standard single/playlist drop.
 */
export async function collectEntriesFromDataTransfer(
  dataTransfer: DataTransfer | null | undefined,
  maxDepth = 6
): Promise<DroppedDataTransferResult> {
  if (!dataTransfer) {
    return {
      hasDirectory: false,
      rootDirectoryName: null,
      directoryEntries: [],
      directorySubtitleEntries: [],
      looseFiles: [],
    };
  }

  const items = Array.from(dataTransfer.items ?? []);
  const webkitEntries: WebkitFileSystemEntryLike[] = [];
  for (const item of items) {
    const fn = (item as DataTransferItem & { webkitGetAsEntry?: () => unknown }).webkitGetAsEntry;
    if (typeof fn === 'function') {
      const entry = fn.call(item) as WebkitFileSystemEntryLike | null;
      if (entry) webkitEntries.push(entry);
    }
  }

  const hasDirectory = webkitEntries.some((e) => e.isDirectory);
  if (!hasDirectory) {
    return {
      hasDirectory: false,
      rootDirectoryName: null,
      directoryEntries: [],
      directorySubtitleEntries: [],
      looseFiles: Array.from(dataTransfer.files ?? []),
    };
  }

  const directoryEntries: RawFolderFileEntry[] = [];
  const directorySubtitleEntries: RawFolderFileEntry[] = [];
  const topLevelDirNames: string[] = [];
  for (const entry of webkitEntries) {
    if (entry.isDirectory) {
      topLevelDirNames.push(entry.name);
    }
    await walkWebkitEntry(entry, '', 0, maxDepth, directoryEntries, directorySubtitleEntries);
  }
  const rootDirectoryName = topLevelDirNames.length === 1 ? topLevelDirNames[0] : null;

  return {
    hasDirectory: true,
    rootDirectoryName,
    directoryEntries,
    directorySubtitleEntries,
    looseFiles: [],
  };
}

export async function pickLocalDirectory(): Promise<{
  handle: FileSystemDirectoryHandle;
  entries: RawFolderFileEntry[];
  subtitleEntries: RawFolderFileEntry[];
} | null> {
  if (!supportsDirectoryPicker()) return null;
  try {
    const picker = (
      window as unknown as {
        showDirectoryPicker: (opts?: { mode?: 'read' }) => Promise<FileSystemDirectoryHandle>;
      }
    ).showDirectoryPicker;
    const handle = await picker({ mode: 'read' });
    const { videoEntries, subtitleEntries } =
      await readFolderMediaEntriesFromDirectoryHandle(handle);
    return { handle, entries: videoEntries, subtitleEntries };
  } catch (err) {
    // User cancelled AbortError
    if (err instanceof DOMException && err.name === 'AbortError') return null;
    throw err;
  }
}
