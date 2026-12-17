import type { ResumeRecord } from '../types/player';
import { computeFileFingerprint } from './fileIdentity';
import { isPlayableVideoFilename } from './folderLogic';

const RELOAD_KEY = 'hp_reload_local_v1';

// Store only the checkpoint in this tab. File objects must be reselected after reload.
export function rememberReload(record: ResumeRecord): boolean {
  try {
    sessionStorage.setItem(RELOAD_KEY, JSON.stringify(record));
    return true;
  } catch {
    return false;
  }
}

export function readReload(): ResumeRecord | null {
  try {
    const r = JSON.parse(sessionStorage.getItem(RELOAD_KEY) ?? 'null');
    if (r?.sourceKind !== 'file' || typeof r.fileId !== 'string' || typeof r.fileName !== 'string' ||
        !Number.isFinite(r.positionSec) || r.positionSec < 0 || !Number.isFinite(r.durationSec) ||
        !Number.isFinite(r.fileSize) || !Number.isFinite(r.updatedAt) ||
        Math.abs(Date.now() - r.updatedAt) > 15 * 60_000) return null;
    return r;
  } catch {
    return null;
  }
}

export function clearReload(): void {
  try { sessionStorage.removeItem(RELOAD_KEY); } catch { /* unavailable in private mode */ }
}

// File names and directory paths can change. Never seek a different episode just
// because its name or size is similar. Avoid waking unrelated iCloud files.
export async function findResumeFile(
  files: readonly File[],
  target: ResumeRecord,
  signal?: AbortSignal
): Promise<File | null> {
  const candidates = files.filter(file => isPlayableVideoFilename(file.name) && file.size === target.fileSize);
  candidates.sort((a, b) => Number(b.name === target.fileName) - Number(a.name === target.fileName));
  let unreadable = false;
  for (const file of candidates) {
    if (signal?.aborted) return null;
    try {
      const id = await computeFileFingerprint(file);
      if (id === target.fileId && !signal?.aborted) return file;
    } catch {
      unreadable = true;
    }
  }
  if (unreadable) throw new Error('Could not read a matching video. Download it in Files and try again.');
  return null;
}
