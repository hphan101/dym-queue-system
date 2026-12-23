import { useState, type FormEvent } from 'react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from '@/components/ui/dialog';
import { Field, FieldError, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { formatQueueNumber } from '../../../lib/queueNumber';
import { CHECKUP_REASONS, isWorkPermitCheckup, requiresCompanyName } from '../../registration/tt25Constants';
import { getRegistrationCheckupReason } from './buildPrintData';
import { registrationEditSnapshot, saveCheckupReason } from './registrationEdits';
import type { RegistrationDetails } from './types';

/** Corrects the exam form a customer picked by mistake. Mount with a key per customer. */
export function CheckupReasonDialog({ row, onClose, onUpdated }: {
  row: RegistrationDetails;
  onClose: () => void;
  onUpdated: (row: RegistrationDetails) => void;
}) {
  const current = getRegistrationCheckupReason(row);
  const [base] = useState(() => registrationEditSnapshot(row));
  const [reason, setReason] = useState(current);
  const [company, setCompany] = useState(row.company_name ?? '');
  const [phone, setPhone] = useState(row.phone_number ?? '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  // Older customers hold wording that is no longer offered; keep it selectable until staff change it.
  const options = CHECKUP_REASONS.some((option) => option === current) ? CHECKUP_REASONS : [current, ...CHECKUP_REASONS];
  const needsPhone = !row.phone_number && !isWorkPermitCheckup(reason);

  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (saving) return;
    if (registrationEditSnapshot(row) !== base) {
      setError('Hồ sơ vừa được sửa ở máy khác. Hãy đóng và mở lại để xem bản mới.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      onUpdated(await saveCheckupReason(row, reason, company, phone));
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể đổi hình thức khám. Vui lòng thử lại.');
      setSaving(false);
    }
  };

  return (
    <Dialog open onOpenChange={(open) => { if (!open && !saving) onClose(); }}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Đổi hình thức khám</DialogTitle>
          <DialogDescription className="[overflow-wrap:anywhere]">
            #{formatQueueNumber(row.queue_number)} · {row.full_name}
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={(event) => void save(event)} className="flex flex-col gap-4">
          <fieldset disabled={saving} className="flex flex-col gap-2">
            <legend className="sr-only">Hình thức khám</legend>
            {options.map((option) => (
              <label key={option} className="flex min-h-11 cursor-pointer items-center gap-3 rounded-md border border-input px-3 py-2 text-sm has-[:checked]:border-primary has-[:checked]:bg-accent has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring">
                <input type="radio" name="checkup-reason" className="size-4 shrink-0 accent-primary" value={option}
                  checked={reason === option} onChange={() => { setReason(option); setError(''); }} />
                {option}
              </label>
            ))}
          </fieldset>
          {requiresCompanyName(reason) && (
            <Field>
              <FieldLabel htmlFor="checkup-reason-company">Tên công ty</FieldLabel>
              <Input id="checkup-reason-company" required maxLength={150} disabled={saving} value={company}
                onChange={(event) => setCompany(event.target.value)} />
            </Field>
          )}
          {needsPhone && (
            <Field>
              <FieldLabel htmlFor="checkup-reason-phone">Số điện thoại</FieldLabel>
              <Input id="checkup-reason-phone" type="tel" required disabled={saving} value={phone}
                onChange={(event) => setPhone(event.target.value)} />
            </Field>
          )}
          {row.tt25_data?.printedTT25 && reason !== current && (
            <Alert variant="warning"><AlertDescription>
              Phiếu TT25 đã in theo hình thức cũ. Lưu xong cần in lại.
            </AlertDescription></Alert>
          )}
          {error && <FieldError>{error}</FieldError>}
          <DialogFooter>
            <Button type="button" variant="outline" disabled={saving} onClick={onClose}>Hủy</Button>
            <Button type="submit" disabled={saving || reason === current}>{saving ? 'Đang lưu…' : 'Lưu'}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
