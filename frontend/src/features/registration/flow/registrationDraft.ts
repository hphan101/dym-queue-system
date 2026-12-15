import type { BranchCode } from '../../../types/domain';

const STORAGE_KEY = 'dym_registration_draft_v1';
// Matches the longest QR registration session, so a draft never outlives the visit.
export const REGISTRATION_DRAFT_TTL_MS = 20 * 60_000;

type DraftPart = 'flow' | 'form';

interface StoredDraft {
  branch: BranchCode;
  savedAt: number;
  flow?: unknown;
  form?: unknown;
}

function readStored(): StoredDraft | null {
  try {
    return JSON.parse(sessionStorage.getItem(STORAGE_KEY) ?? 'null');
  } catch {
    return null;
  }
}

// Tab-scoped draft so a reload or a killed background tab does not wipe a half-filled form.
export function readRegistrationDraft<T>(branch: BranchCode | null, part: DraftPart, now = Date.now()): Partial<T> | null {
  const draft = readStored();
  if (!branch || draft?.branch !== branch || !Number.isFinite(draft.savedAt) ||
    now - draft.savedAt > REGISTRATION_DRAFT_TTL_MS) return null;
  const value = draft[part];
  return value && typeof value === 'object' ? value as Partial<T> : null;
}

export function storeRegistrationDraft(branch: BranchCode, part: DraftPart, value: unknown, now = Date.now()): void {
  const current = readStored();
  const base = current?.branch === branch && now - current.savedAt <= REGISTRATION_DRAFT_TTL_MS ? current : {};
  try {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify({ ...base, branch, savedAt: now, [part]: value }));
  } catch { /* The form still works without a draft. */ }
}

export function clearRegistrationDraft(): void {
  try { sessionStorage.removeItem(STORAGE_KEY); } catch { /* Nothing to clear. */ }
}
