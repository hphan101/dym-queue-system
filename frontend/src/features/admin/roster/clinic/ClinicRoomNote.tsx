import { useState } from 'react';
import { Pencil } from 'lucide-react';
import { FieldError } from '@/components/ui/field';
import { Textarea } from '@/components/ui/textarea';

export function ClinicRoomNote({
  roomName,
  value,
  readOnly,
  onSave,
}: {
  roomName: string;
  value: string;
  readOnly: boolean;
  onSave: (note: string) => Promise<void>;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const close = () => {
    setDraft(null);
    setError('');
  };
  const save = async () => {
    if (draft === null || saving) return;
    if (draft.trim() === value) return close();
    setSaving(true);
    setError('');
    try {
      await onSave(draft.trim());
      close();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể lưu ghi chú.');
    } finally {
      setSaving(false);
    }
  };

  if (readOnly)
    return (
      <p className="whitespace-pre-wrap break-words text-sm">
        {value || <span className="text-muted-foreground">—</span>}
      </p>
    );

  if (draft === null)
    return (
      <button
        type="button"
        onClick={() => setDraft(value)}
        aria-label={`Sửa ghi chú phòng ${roomName}${value ? `: ${value}` : ''}`}
        className="flex min-h-9 w-full items-start gap-2 rounded-md px-2 py-2 text-left text-sm transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <span
          className={`min-w-0 flex-1 whitespace-pre-wrap break-words ${value ? '' : 'text-muted-foreground'}`}
        >
          {value || 'Thêm ghi chú'}
        </span>
        <Pencil
          className="mt-0.5 size-3.5 shrink-0 text-muted-foreground"
          aria-hidden="true"
        />
      </button>
    );

  return (
    <div className="flex flex-col gap-1">
      <Textarea
        autoFocus
        rows={2}
        maxLength={500}
        value={draft}
        readOnly={saving}
        aria-label={`Ghi chú phòng ${roomName}`}
        aria-invalid={Boolean(error)}
        onChange={(event) => setDraft(event.target.value)}
        onBlur={() => void save()}
        onKeyDown={(event) => {
          if (event.key === 'Escape' && !saving) close();
          if (event.key === 'Enter' && (event.ctrlKey || event.metaKey))
            event.currentTarget.blur();
        }}
      />
      {saving && (
        <span role="status" className="text-xs text-muted-foreground">
          Đang lưu…
        </span>
      )}
      <FieldError className="text-xs">{error}</FieldError>
    </div>
  );
}
