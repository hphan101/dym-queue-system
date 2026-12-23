import { Alert, AlertDescription } from '@/components/ui/alert';
import { PermissionButton as Button } from '@/features/admin/shared/PermissionButton';
import { DatePicker } from '@/components/ui/date-picker';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Checkbox } from '@/components/ui/checkbox';
import { Field, FieldGroup, FieldLabel } from '@/components/ui/field';
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { cn } from '@/lib/utils';
import { animateDetails } from '@/lib/animateDetails';
import type { BranchCode } from '../../../../types/domain';
import {
  formatCurrencyInput,
  isRosterDateLocked,
  parseCurrencyInput,
} from '../data/rosterService';
import { useRosterData } from '../data/useRosterData';
import { type CampaignTemplates } from './campaignTemplates';
import { CampaignPositionsEditor } from './CampaignPositionsEditor';
import { MultiDatePicker } from '@/components/ui/multi-date-picker';
import { SetupTargetPicker } from './SetupTargetPicker';
import { type CampaignFormState } from './useCampaignForm';

export function CampaignFormDialog({
  form,
  campaignTemplates,
  showCosts,
  historyLocked,
  today,
  authorizedIsAdmin,
  onEditTemplates,
}: {
  form: CampaignFormState;
  campaignTemplates: CampaignTemplates;
  showCosts: boolean;
  historyLocked: boolean;
  today: string;
  authorizedIsAdmin: boolean;
  onEditTemplates: () => void;
}) {
  const { canEditHistory, isMutating } = useRosterData();
  const {
    isCampaignModalOpen,
    setIsCampaignModalOpen,
    campaignModalMode,
    cloneSourceCampaign,
    startFromTemplate,
    setStartFromTemplate,
    copyAssignmentsOnClone,
    setCopyAssignmentsOnClone,
    campaignForm,
    setCampaignForm,
    campaignDates,
    setCampaignDates,
    campaignFormError,
    createSetupTogether,
    setCreateSetupTogether,
    setupDates,
    setSetupDates,
    setupPositions,
    setSetupPositions,
    handleSaveCampaign,
  } = form;
  const formHistoryLocked =
    isRosterDateLocked(campaignForm.schedule_date, today, canEditHistory) ||
    (campaignModalMode === 'edit' && historyLocked);

  return (
    <Dialog
      open={isCampaignModalOpen}
      onOpenChange={(open) => setIsCampaignModalOpen(open)}
    >
      <DialogContent className="dym-campaign-form-dialog" data-mode={campaignModalMode}>
        <DialogHeader className="dym-campaign-form-header">
          <DialogTitle>
            {campaignModalMode === 'edit'
              ? 'Cập nhật thông tin đoàn khám'
              : campaignModalMode === 'clone'
                ? 'Nhân bản đoàn khám'
                : 'Tạo đoàn khám'}
          </DialogTitle>
          <DialogDescription>
            {campaignModalMode === 'clone'
              ? `Sao chép thông tin từ đoàn "${cloneSourceCampaign?.company_name ?? ''}" sang ngày khám mới.`
              : 'Thông tin đơn vị khám và lịch phân công'}
          </DialogDescription>
        </DialogHeader>

        <form
          onSubmit={(e) => void handleSaveCampaign(e)}
          className="dym-campaign-form"
        >
          <FieldGroup className="dym-campaign-form-body">
          <FieldGroup className="dym-campaign-main-fields">
            <Field className="flex flex-col gap-1.5">
              <FieldLabel
                htmlFor="camp-code-input"
                className="text-xs font-medium text-foreground"
              >
                Mã đoàn khám (ID Đoàn)
              </FieldLabel>
              <Input
                id="camp-code-input"
                type="text"
                required
                autoFocus
                autoCapitalize="characters"
                autoCorrect="off"
                spellCheck={false}
                maxLength={80}
                value={campaignForm.campaign_code}
                onChange={(e) =>
                  setCampaignForm((prev) => ({
                    ...prev,
                    campaign_code: e.target.value.toUpperCase(),
                  }))
                }
                className="dym-roster-tabular h-9"
              />
            </Field>

            <Field className="flex flex-col gap-1.5">
              <FieldLabel
                htmlFor="camp-type-select"
                className="text-xs font-medium text-foreground"
              >
                Loại đoàn ngoại viện
              </FieldLabel>
              <Select
                value={campaignForm.schedule_type}
                onValueChange={(value) => {
                  const nextType = value as
                    'onsite_exam' | 'blood_draw' | 'setup';
                  setCampaignForm((prev) => ({
                    ...prev,
                    schedule_type: nextType,
                    setup_onsite_ids: [],
                    position_list:
                      campaignModalMode === 'create'
                        ? startFromTemplate
                          ? [...campaignTemplates[nextType]]
                          : []
                        : prev.position_list,
                  }));
                }}
              >
                <SelectTrigger id="camp-type-select" className="h-9">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectGroup>
                    <SelectItem value="blood_draw">
                      Blood sampling
                    </SelectItem>
                    <SelectItem value="onsite_exam">Onsite HC</SelectItem>
                    <SelectItem value="setup">
                      Onsite set-up
                    </SelectItem>
                  </SelectGroup>
                </SelectContent>
              </Select>
            </Field>

            <Field className="flex flex-col gap-1.5">
              <FieldLabel
                htmlFor="camp-branch-select"
                className="text-xs font-medium text-foreground"
              >
                Cơ sở ký hợp đồng
              </FieldLabel>
              <Select
                value={campaignForm.branch_code}
                onValueChange={(value) =>
                  setCampaignForm((prev) => ({
                    ...prev,
                    branch_code: value as BranchCode,
                    setup_onsite_ids: [],
                  }))
                }
              >
                <SelectTrigger id="camp-branch-select" className="h-9">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectGroup>
                    <SelectItem value="q1">D1 — Quận 1</SelectItem>
                    <SelectItem value="q7">D7 — Quận 7</SelectItem>
                  </SelectGroup>
                </SelectContent>
              </Select>
            </Field>

            <Field className="flex flex-col gap-1.5">
              <span className="text-xs font-medium text-foreground">
                {campaignForm.schedule_type === 'setup'
                  ? 'Ngày set-up'
                  : 'Ngày khám'}
              </span>
              {campaignModalMode === 'create' ? (
                <MultiDatePicker
                  value={campaignDates}
                  label={
                    campaignForm.schedule_type === 'setup'
                      ? 'ngày set-up'
                      : 'ngày khám'
                  }
                  onChange={(dates) => {
                    setCampaignDates(dates);
                    if (dates.length)
                      setCampaignForm((previous) => ({
                        ...previous,
                        schedule_date: dates[0],
                      }));
                  }}
                />
              ) : (
                <DatePicker
                  value={campaignForm.schedule_date}
                  onChange={(nextDate) =>
                    setCampaignForm((prev) => ({
                      ...prev,
                      schedule_date: nextDate,
                    }))
                  }
                  ariaLabel={
                    campaignForm.schedule_type === 'setup'
                      ? 'Chọn ngày set-up'
                      : 'Chọn ngày khám'
                  }
                  className="h-9 w-full justify-start"
                />
              )}
              {campaignModalMode === 'create' && (
                <p className="text-xs text-muted-foreground">
                  Chọn một hoặc nhiều ngày. Mỗi ngày có lịch phân công
                  riêng.
                </p>
              )}
              {formHistoryLocked && (
                <p className="text-xs text-destructive">
                  Ngày đã qua cần quyền sửa lịch cũ.
                </p>
              )}
            </Field>

            {campaignForm.schedule_type === 'setup' && (
              <SetupTargetPicker
                branch={campaignForm.branch_code}
                ids={campaignForm.setup_onsite_ids ?? []}
                onChange={(targets) =>
                  setCampaignForm((previous) => ({
                    ...previous,
                    setup_onsite_ids: targets.map((item) => item.id),
                    ...(targets[0]
                      ? {
                          company_name: targets[0].company_name,
                          contact_person: targets[0].contact_person,
                          company_address: targets[0].company_address,
                          sales_person: targets[0].sales_person ?? '',
                        }
                      : {}),
                  }))
                }
              />
            )}
            <Field className="flex flex-col gap-1.5 sm:col-span-2">
              <FieldLabel
                htmlFor="camp-company-input"
                className="text-xs font-medium text-foreground"
              >
                Tên công ty / Đơn vị khám
              </FieldLabel>
              <Input
                id="camp-company-input"
                type="text"
                required
                readOnly={
                  campaignForm.schedule_type === 'setup' &&
                  Boolean(campaignForm.setup_onsite_ids?.length)
                }
                maxLength={300}
                value={campaignForm.company_name}
                onChange={(e) =>
                  setCampaignForm((prev) => ({
                    ...prev,
                    company_name: e.target.value,
                  }))
                }
                className="h-9"
              />
            </Field>

            <Field
              className={cn(
                'flex flex-col gap-1.5',
                !showCosts && 'sm:col-span-2',
              )}
            >
              <FieldLabel
                htmlFor="camp-contact-input"
                className="text-xs font-medium text-foreground"
              >
                Người phụ trách đoàn
              </FieldLabel>
              <Input
                id="camp-contact-input"
                type="text"
                maxLength={300}
                value={campaignForm.contact_person}
                onChange={(e) =>
                  setCampaignForm((prev) => ({
                    ...prev,
                    contact_person: e.target.value,
                  }))
                }
                className="h-9"
              />
            </Field>

            {showCosts && (
              <Field className="flex flex-col gap-1.5">
                <FieldLabel
                  htmlFor="camp-allowance-input"
                  className="text-xs font-medium text-foreground"
                >
                  Phụ cấp mỗi người (VNĐ)
                </FieldLabel>
                <Input
                  id="camp-allowance-input"
                  type="text"
                  inputMode="numeric"
                  placeholder="0"
                  value={formatCurrencyInput(
                    campaignForm.default_allowance ?? 0,
                  )}
                  onChange={(e) =>
                    setCampaignForm((prev) => ({
                      ...prev,
                      default_allowance: parseCurrencyInput(e.target.value),
                    }))
                  }
                  className="dym-roster-tabular h-9 text-right"
                />
              </Field>
            )}

            <Field className="flex flex-col gap-1.5 sm:col-span-2">
              <FieldLabel
                htmlFor="camp-sales_person"
                className="text-xs font-medium text-foreground"
              >
                Sales phụ trách
              </FieldLabel>
              <Input
                id="camp-sales_person"
                type="text"
                maxLength={255}
                value={campaignForm.sales_person ?? ''}
                onChange={(event) =>
                  setCampaignForm((previous) => ({
                    ...previous,
                    sales_person: event.target.value,
                  }))
                }
                className="h-9"
              />
            </Field>

            <Field className="flex flex-col gap-1.5 sm:col-span-2">
              <FieldLabel
                htmlFor="camp-departure_address"
                className="text-xs font-medium text-foreground"
              >
                Địa chỉ xuất phát
              </FieldLabel>
              <Input
                id="camp-departure_address"
                type="text"
                maxLength={1000}
                value={campaignForm.departure_address ?? ''}
                onChange={(event) =>
                  setCampaignForm((previous) => ({
                    ...previous,
                    departure_address: event.target.value,
                  }))
                }
                className="h-9"
              />
            </Field>

            <Field className="flex flex-col gap-1.5 sm:col-span-2">
              <FieldLabel
                htmlFor="camp-address-input"
                className="text-xs font-medium text-foreground"
              >
                Địa chỉ thực hiện khám
              </FieldLabel>
              <Input
                id="camp-address-input"
                type="text"
                maxLength={1000}
                value={campaignForm.company_address}
                onChange={(e) =>
                  setCampaignForm((prev) => ({
                    ...prev,
                    company_address: e.target.value,
                  }))
                }
                className="h-9"
              />
            </Field>

            <Field className="flex flex-col gap-1.5 sm:col-span-2">
              <FieldLabel
                htmlFor="camp-notes-input"
                className="text-xs font-medium text-foreground"
              >
                Ghi chú điều phối
              </FieldLabel>
              <Input
                id="camp-notes-input"
                type="text"
                maxLength={2000}
                value={campaignForm.notes}
                onChange={(e) =>
                  setCampaignForm((prev) => ({
                    ...prev,
                    notes: e.target.value,
                  }))
                }
                className="h-9"
              />
            </Field>
          </FieldGroup>

          {/* Template initialization toggle on Create */}
          <FieldGroup className="dym-campaign-options">
          {campaignModalMode === 'create' && (
            <div className="dym-campaign-option-panel">
              <div className="dym-campaign-option-heading">
              <label className="flex cursor-pointer items-center gap-2 font-medium text-foreground">
                <Checkbox
                  checked={startFromTemplate}
                  onCheckedChange={(checked) => {
                    const enabled = checked === true;
                    setStartFromTemplate(enabled);
                    const template =
                      campaignTemplates[campaignForm.schedule_type];
                    setCampaignForm((previous) => {
                      const extra = (previous.position_list ?? []).filter(
                        (position) => !template.includes(position),
                      );
                      return {
                        ...previous,
                        position_list: [
                          ...new Set([
                            ...(enabled ? template : []),
                            ...extra,
                          ]),
                        ],
                      };
                    });
                  }}
                  className="size-4 rounded border-border accent-primary"
                />
                <span>Dùng vị trí mẫu</span>
              </label>
              {authorizedIsAdmin && (
                <Button permissionAction="update"
                  type="button"
                  variant="outline"
                  size="sm"
                  className="dym-campaign-edit-template"
                  onClick={() => onEditTemplates()}
                >
                  Chỉnh mẫu chung
                </Button>
              )}
              </div>
              <div className="dym-campaign-position-count">
                <span>Vị trí trong đoàn</span>
                <Badge variant="secondary">{(campaignForm.position_list ?? []).length} vị trí</Badge>
              </div>
              {(campaignForm.position_list ?? []).length > 0 && (
                <ul className="dym-campaign-position-preview" aria-label="Vị trí trong đoàn">
                  {(campaignForm.position_list ?? []).map((pos, index) => (
                    <li key={index}>
                      {pos}
                    </li>
                  ))}
                </ul>
              )}
              <details className="dym-campaign-position-details">
                <summary onClick={animateDetails} className="cursor-pointer select-none text-sm font-medium">
                  Chỉnh vị trí cho đoàn này
                </summary>
                <div className="pt-3">
                  <CampaignPositionsEditor
                    positions={campaignForm.position_list ?? []}
                    disabled={isMutating}
                    onChange={(positions) =>
                      setCampaignForm((previous) => ({
                        ...previous,
                        position_list: positions,
                      }))
                    }
                  />
                </div>
              </details>
            </div>
          )}

          {campaignModalMode === 'create' &&
            campaignForm.schedule_type === 'onsite_exam' && (
              <section className="dym-campaign-option-panel">
                <label className="flex cursor-pointer items-center gap-2">
                  <Checkbox
                    className="size-4 accent-primary"
                    checked={createSetupTogether}
                    disabled={isMutating}
                    onCheckedChange={(checked) =>
                      setCreateSetupTogether(checked === true)
                    }
                  />
                  <span>Tạo kèm lịch set-up</span>
                </label>
                {createSetupTogether && (
                  <>
                    <div className="flex flex-col gap-1.5">
                      <span className="text-sm font-medium">
                        Ngày set-up
                      </span>
                      <MultiDatePicker
                        value={setupDates}
                        onChange={setSetupDates}
                        label="ngày set-up"
                      />
                      <p className="text-xs text-muted-foreground">
                        Dùng chung thông tin đơn vị và liên kết với các ngày khám đã chọn.
                      </p>
                      {setupDates.some((date) =>
                        isRosterDateLocked(date, today, canEditHistory),
                      ) && (
                        <p className="text-xs text-destructive">
                          Ngày set-up đã qua cần quyền sửa lịch cũ.
                        </p>
                      )}
                    </div>
                    <details>
                      <summary onClick={animateDetails} className="cursor-pointer select-none text-sm font-medium">
                        Vị trí set-up ({setupPositions.length})
                      </summary>
                      <div className="pt-3">
                        <CampaignPositionsEditor
                          positions={setupPositions}
                          onChange={setSetupPositions}
                          disabled={isMutating}
                        />
                      </div>
                    </details>
                  </>
                )}
              </section>
            )}
          {/* Copy personnel option on Clone */}
          {campaignModalMode === 'clone' && (
            <div className="flex flex-col gap-1.5 rounded-lg border border-border bg-muted/25 p-3">
              <label className="flex cursor-pointer items-center gap-2 font-medium text-foreground">
                <Checkbox
                  checked={copyAssignmentsOnClone}
                  onCheckedChange={(checked) =>
                    setCopyAssignmentsOnClone(checked === true)
                  }
                  className="size-4 rounded border-border accent-primary"
                />
                <span>
                  Sao chép luôn danh sách vị trí và nhân sự từ đoàn gốc
                </span>
              </label>
            </div>
          )}

          </FieldGroup>
          {campaignFormError && (
            <Alert variant="destructive"><AlertDescription>
              {campaignFormError}
            </AlertDescription></Alert>
          )}
          </FieldGroup>
          <DialogFooter className="dym-campaign-form-footer">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setIsCampaignModalOpen(false)}
              className="h-9 px-4"
            >
              Hủy
            </Button>
            <Button
              type="submit"
              size="sm"
              disabled={
                isMutating ||
                formHistoryLocked ||
                (campaignModalMode === 'create' &&
                  (!campaignDates.length ||
                    (campaignForm.schedule_type === 'onsite_exam' &&
                      createSetupTogether &&
                      (!setupDates.length ||
                        setupDates.some((date) =>
                          isRosterDateLocked(date, today, canEditHistory),
                        )))))
              }
              className="h-9 px-4"
            >
              {isMutating
                ? 'Đang lưu...'
                : campaignModalMode === 'clone'
                  ? 'Tạo đoàn nhân bản'
                  : campaignModalMode === 'create' &&
                      campaignForm.schedule_type === 'onsite_exam' &&
                      createSetupTogether
                    ? 'Tạo HC và set-up'
                    : campaignModalMode === 'create' &&
                        campaignDates.length > 1
                      ? `Tạo đoàn cho ${campaignDates.length} ngày`
                      : 'Lưu thông tin đoàn'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
