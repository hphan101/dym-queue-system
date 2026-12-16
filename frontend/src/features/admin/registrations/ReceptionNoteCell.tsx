import { Alert, AlertDescription } from '@/components/ui/alert';
import { useStaffPermissions } from '@/features/admin/shared/useStaffPermissions';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Lock, Pencil } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  createReceptionNoteLockToken, receptionNoteLocksEnabled, ReceptionNoteConflictError,
  ReceptionNoteLockError, saveReceptionNote, setReceptionNoteLock,
} from './receptionNotes';

interface ReceptionNoteCellProps {
  id: string;
  name: string;
  value: string;
  locked?: boolean;
  active?: boolean;
  onLocksChanged?: () => void;
  onEditingChange?: (id: string, editing: boolean) => void;
  onSaved: (note: string) => void;
  onRefreshNote: () => Promise<string>;
}

export function ReceptionNoteCell({ id, name, value, locked, active = true, onLocksChanged, onEditingChange, onSaved, onRefreshNote }: ReceptionNoteCellProps) {
  const { can } = useStaffPermissions();
  const canEdit = can('registrations', 'update');
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value);
  const [expected, setExpected] = useState(value);
  const [working, setWorking] = useState<'opening' | 'saving' | 'refreshing' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [conflict, setConflict] = useState<{ latest: string | null } | null>(null);
  const [lockLost, setLockLost] = useState(false);
  const pending = useRef(false);
  const mounted = useRef(true);
  const lockToken = useRef<string | null>(null);
  const disabled = working !== null || !canEdit;
  const latestNote = conflict?.latest ?? null;

  const releaseLock = useCallback((token: string) => {
    void setReceptionNoteLock(id, token, 'release').then(onLocksChanged, () => undefined);
  }, [id, onLocksChanged]);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      // A save started by blur can still be finishing after the cell unmounts.
      if (lockToken.current && !pending.current) releaseLock(lockToken.current);
    };
  }, [releaseLock]);

  // Lets the page keep this row on screen while its note is open, even if it stops matching the filters.
  useEffect(() => {
    if (!editing) return;
    onEditingChange?.(id, true);
    return () => onEditingChange?.(id, false);
  }, [editing, id, onEditingChange]);

  useEffect(() => {
    const token = lockToken.current;
    if (!editing || !token || lockLost || !canEdit || !active) return;
    let renewing = false;
    const timer = window.setInterval(async () => {
      if (renewing || pending.current) return;
      renewing = true;
      try {
        if (await setReceptionNoteLock(id, token, 'renew') !== null) return;
      } catch {
        // Keep the draft, and require a confirmed lock before editing resumes.
      } finally {
        renewing = false;
      }
      if (mounted.current && lockToken.current === token) setLockLost(true);
    }, 20_000);
    return () => window.clearInterval(timer);
  }, [active, canEdit, editing, id, lockLost]);

  const runRequest = async (request: () => Promise<void>) => {
    if (pending.current || !canEdit) return;
    pending.current = true;
    setError(null);
    try {
      await request();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể lưu ghi chú.');
    } finally {
      pending.current = false;
      setWorking(null);
    }
  };

  const openEditor = (resume = false) => runRequest(async () => {
    let currentNote = value;
    if (receptionNoteLocksEnabled) {
      setWorking('opening');
      const token = lockToken.current ?? createReceptionNoteLockToken();
      const note = await setReceptionNoteLock(id, token, 'acquire');
      if (!mounted.current) {
        if (note !== null) releaseLock(token);
        return;
      }
      onLocksChanged?.();
      if (note === null) throw new Error('Ô ghi chú đang được sửa trên máy khác.');
      lockToken.current = token;
      currentNote = note;
    }
    if (!resume) {
      setDraft(currentNote);
      setExpected(currentNote);
      setConflict(null);
    }
    setLockLost(false);
    setEditing(true);
  });

  const closeEditor = () => {
    const token = lockToken.current;
    lockToken.current = null;
    if (token) releaseLock(token);
    setEditing(false);
    setError(null);
  };

  const refreshLatestNote = async () => {
    setWorking('refreshing');
    try {
      setConflict({ latest: await onRefreshNote() });
    } catch {
      throw new Error('Chưa tải được ghi chú mới nhất. Vui lòng thử lại.');
    }
  };

  const save = (expectedNote = expected) => runRequest(async () => {
    if (lockLost) return;
    if (draft.trim() === expectedNote) {
      closeEditor();
      return;
    }
    setWorking('saving');
    try {
      const saved = await saveReceptionNote(id, draft, expectedNote, lockToken.current ?? undefined);
      onSaved(saved);
      closeEditor();
    } catch (err) {
      if (err instanceof ReceptionNoteLockError) {
        setLockLost(true);
        throw err;
      }
      if (!(err instanceof ReceptionNoteConflictError)) throw err;
      setConflict({ latest: null });
      await refreshLatestNote();
    }
  });

  if (!editing) return <div>
    <button disabled={disabled || locked} type="button" className="flex min-h-9 w-full items-start gap-2 rounded px-2 py-1.5 text-left text-sm enabled:hover:bg-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring" aria-label={`Sửa ghi chú của ${name}`} onClick={() => void openEditor()}>
      <span className={`min-w-0 flex-1 whitespace-pre-wrap break-words ${value ? '' : 'text-muted-foreground'}`}>
        {value || (locked ? 'Đang được sửa' : 'Thêm ghi chú')}
      </span>
      {locked ? <Lock className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" /> : <Pencil className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />}
    </button>
    {locked && value && <p className="px-2 text-xs text-muted-foreground">Đang được sửa</p>}
    {working === 'opening' && <p role="status" className="px-2 text-xs text-muted-foreground">Đang mở…</p>}
    {error && !locked && (
      <Alert variant="destructive" className="border-0 bg-transparent px-2 py-0 text-xs text-destructive">
        {error}
      </Alert>
    )}
  </div>;

  return <div className="flex flex-col gap-2">
    <textarea autoFocus value={draft} maxLength={500} rows={3} disabled={disabled || lockLost}
      aria-label={`Ghi chú của ${name}`} aria-invalid={Boolean(error || conflict)}
      className="w-full resize-y rounded border border-input bg-background px-2 py-1.5 text-sm text-foreground focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring"
      placeholder="Nhập ghi chú…" onChange={(event) => setDraft(event.target.value)}
      onBlur={() => { if (!conflict && !lockLost) void save(); }}
      onKeyDown={(event) => {
        if (event.key === 'Escape' || (event.key === 'Enter' && (event.ctrlKey || event.metaKey))) {
          event.preventDefault(); event.stopPropagation(); event.currentTarget.blur();
        }
      }} />
    <div className="flex items-center justify-between gap-2">
      <span className="text-xs tabular-nums text-muted-foreground">{draft.length}/500</span>
      {working && <span role="status" className="text-xs text-muted-foreground">{working === 'saving' ? 'Đang lưu…' : working === 'opening' ? 'Đang mở…' : 'Đang tải ghi chú mới nhất…'}</span>}
    </div>
    {conflict && !lockLost && (
      <Alert variant="warning">
        <AlertDescription className="flex min-w-0 flex-col items-start gap-2">
          <p>Ghi chú đã thay đổi. Nội dung bạn đang nhập vẫn ở ô trên.</p>
          {latestNote === null ? (
            <Button type="button" variant="outline" size="sm" disabled={disabled} onClick={() => void runRequest(refreshLatestNote)}>
              Tải ghi chú mới nhất
            </Button>
          ) : (
            <>
              <p className="font-medium">Ghi chú đã lưu</p>
              <p className="max-h-28 max-w-full overflow-y-auto whitespace-pre-wrap break-words">{latestNote || 'Trống'}</p>
              <div className="flex flex-wrap gap-1.5">
                <Button type="button" variant="outline" size="sm" disabled={disabled} onClick={closeEditor}>Dùng bản đã lưu</Button>
                <Button type="button" size="sm" disabled={disabled} onClick={() => void save(latestNote)}>Lưu bản đang nhập</Button>
              </div>
            </>
          )}
        </AlertDescription>
      </Alert>
    )}
    {(error || lockLost) && (
      <Alert variant="destructive">
        <AlertDescription className="flex flex-col items-start gap-1">
          <p>{error || 'Chưa xác nhận được khóa ghi chú. Bản đang nhập vẫn được giữ.'}</p>
          {lockLost ? (
            <Button type="button" variant="outline" size="sm" disabled={disabled} onClick={() => void openEditor(true)}>Mở lại ghi chú</Button>
          ) : !conflict && <Button type="button" variant="outline" size="sm" disabled={disabled} onClick={() => void save()}>Thử lại</Button>}
          <Button type="button" variant="ghost" size="sm" disabled={working !== null} onClick={closeEditor}>Bỏ chỉnh sửa</Button>
        </AlertDescription>
      </Alert>
    )}
  </div>;
}
