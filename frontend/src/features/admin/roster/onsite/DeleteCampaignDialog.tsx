import { useId } from 'react';
import { PermissionButton as Button } from '@/features/admin/shared/PermissionButton';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Card } from '@/components/ui/card';
import { formatDisplayDate } from '../../shared/adminFormatters';
import { type RosterSchedule } from '../data/rosterService';

export interface PendingCampaignDelete {
  campaign: RosterSchedule;
  assignmentCount: number;
}

export function DeleteCampaignDialog({
  open,
  pending,
  disabled,
  onOpenChange,
  onConfirm,
}: {
  open: boolean;
  pending: PendingCampaignDelete | null;
  disabled: boolean;
  onOpenChange: (open: boolean) => void;
  onConfirm: () => void;
}) {
  const cancelDeleteCampaignId = useId();

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
    >
      <DialogContent
        role="alertdialog"
        hideCloseButton
        className="dym-campaign-delete-dialog"
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          document.getElementById(cancelDeleteCampaignId)?.focus();
        }}
      >
        <DialogHeader className="text-left">
          <DialogTitle className="text-lg">Xóa đoàn khám?</DialogTitle>
          <DialogDescription className="text-sm">
            Đoàn khám và các phân công trong đoàn sẽ bị xóa.
          </DialogDescription>
        </DialogHeader>
        <Card className="dym-campaign-delete-summary">
          <p className="break-words text-base font-semibold text-foreground">
            {pending?.campaign.company_name}
          </p>
          <p className="break-words text-sm text-muted-foreground">
            {pending?.campaign.campaign_code}
          </p>
          <dl className="mt-4 grid grid-cols-2 gap-4 text-sm">
            <div>
              <dt className="text-muted-foreground">Ngày khám</dt>
              <dd className="mt-1 font-medium text-foreground">
                {pending
                  ? formatDisplayDate(pending.campaign.schedule_date)
                  : '—'}
              </dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Phân công sẽ xóa</dt>
              <dd className="mt-1 font-medium text-foreground">
                {pending?.assignmentCount ?? 0} ca nhân sự
              </dd>
            </div>
          </dl>
        </Card>
        <DialogFooter className="dym-campaign-delete-footer">
          <Button
            id={cancelDeleteCampaignId}
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
          >
            Hủy
          </Button>
          <Button permissionAction="delete"
            type="button"
            variant="destructive"
            disabled={disabled}
            onClick={() => onConfirm()}
          >
            Xóa đoàn khám
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
