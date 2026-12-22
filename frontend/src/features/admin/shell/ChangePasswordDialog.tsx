import { useState, type FormEvent } from 'react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { MAX_PASSWORD_LENGTH, MIN_PASSWORD_LENGTH, PASSWORD_HINT } from '@/lib/passwordPolicy';
import { changeOwnPassword } from '../shared/adminIdentity';

export function ChangePasswordDialog({ onClose }: { onClose: () => void }) {
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmedPassword, setConfirmedPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [isDone, setIsDone] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (newPassword !== confirmedPassword) {
      setError('Mật khẩu xác nhận không khớp.');
      return;
    }
    setIsSaving(true);
    setError(null);
    try {
      await changeOwnPassword(currentPassword, newPassword);
      setIsDone(true);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Chưa đổi được mật khẩu. Vui lòng thử lại.');
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <Dialog open onOpenChange={(open) => { if (!open && !isSaving) onClose(); }}>
      <DialogContent aria-describedby={undefined} className="max-w-sm">
        <DialogHeader>
          <DialogTitle>Đổi mật khẩu</DialogTitle>
        </DialogHeader>
        {isDone ? (
          <>
            <Alert role="status"><AlertDescription>Đã đổi mật khẩu. Lần đăng nhập sau hãy dùng mật khẩu mới.</AlertDescription></Alert>
            <DialogFooter><Button type="button" onClick={onClose}>Đóng</Button></DialogFooter>
          </>
        ) : (
          <form className="flex flex-col gap-3" onSubmit={(event) => void handleSubmit(event)} aria-busy={isSaving}>
            {error && <Alert variant="destructive"><AlertDescription>{error}</AlertDescription></Alert>}
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="own-current-password">Mật khẩu hiện tại</Label>
              <Input id="own-current-password" type="password" required autoFocus autoComplete="current-password"
                disabled={isSaving} value={currentPassword} onChange={(event) => setCurrentPassword(event.target.value)} />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="own-new-password">Mật khẩu mới</Label>
              <Input id="own-new-password" type="password" required minLength={MIN_PASSWORD_LENGTH} maxLength={MAX_PASSWORD_LENGTH} autoComplete="new-password"
                placeholder={PASSWORD_HINT} disabled={isSaving} value={newPassword} onChange={(event) => setNewPassword(event.target.value)} />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="own-confirm-password">Xác nhận mật khẩu mới</Label>
              <Input id="own-confirm-password" type="password" required minLength={MIN_PASSWORD_LENGTH} maxLength={MAX_PASSWORD_LENGTH} autoComplete="new-password"
                disabled={isSaving} value={confirmedPassword} onChange={(event) => setConfirmedPassword(event.target.value)} />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" disabled={isSaving} onClick={onClose}>Hủy</Button>
              <Button type="submit" disabled={isSaving}>{isSaving ? 'Đang lưu…' : 'Lưu'}</Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
