import { Alert, AlertDescription } from '@/components/ui/alert';
import { useEffect, useMemo, useState } from 'react';
import {
  ArrowDownTrayIcon,
  DocumentDuplicateIcon,
  EllipsisHorizontalIcon,
  PencilSquareIcon,
  TrashIcon,
} from '@heroicons/react/24/outline';
import { Eye, EyeOff } from 'lucide-react';
import { PermissionButton as Button } from '@/features/admin/shared/PermissionButton';
import { Input } from '@/components/ui/input';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { formatDisplayDate } from '../../shared/adminFormatters';
import { exportScheduleCostExcel } from '../shared/exportRosterExcel';
import {
  formatCurrencyInput,
  formatVndCurrency,
  getProvisionalCost,
  getCountedProvisionalCost,
  parseCurrencyInput,
  ROSTER_BRANCH_LABELS,
  summarizeAssignmentCosts,
  SCHEDULE_TYPE_LABELS,
  type RosterAssignment,
  type RosterSchedule,
} from '../data/rosterService';
import { useRosterData } from '../data/useRosterData';
import { type CampaignTemplates } from './campaignTemplates';
import { CampaignSetupRelations } from './CampaignSetupRelations';
import { assignmentPosition, getCampaignPositions } from './campaignPositionOrder';
import { CampaignPositionsTable } from './CampaignPositionsTable';

export function CampaignDetail({
  campaign,
  campaignAssignments,
  campaignTemplates,
  showCosts,
  historyLocked,
  today,
  onToggleCosts,
  onOpenCampaign,
  onEdit,
  onClone,
  onDelete,
}: {
  campaign: RosterSchedule;
  campaignAssignments: RosterAssignment[];
  campaignTemplates: CampaignTemplates;
  showCosts: boolean;
  historyLocked: boolean;
  today: string;
  onToggleCosts: () => void;
  onOpenCampaign: (campaign: RosterSchedule) => void;
  onEdit: () => void;
  onClone: () => void;
  onDelete: () => void;
}) {
  const {
    personnelMap,
    roomMap,
    isMutating,
    clearBanners,
    showNotice,
    setErrorMessage,
    updateCampaignAllowance,
  } = useRosterData();
  const [isCampaignMenuOpen, setIsCampaignMenuOpen] = useState(false);
  const [allowanceDraft, setAllowanceDraft] = useState(0);
  useEffect(() => {
    setAllowanceDraft(Number(campaign.default_allowance ?? 0));
  }, [campaign]);

  // Campaign cost totals (3 numbers at top: Cost cố định, Phụ cấp, Tổng + Số người)
  const {
    baseCost: campaignBaseCost,
    allowanceCost: campaignAllowanceCost,
    totalCost: campaignAssignedCost,
  } = useMemo(
    () => summarizeAssignmentCosts(campaignAssignments),
    [campaignAssignments],
  );

  const campaignProvisionalCost = getProvisionalCost(campaign);
  const campaignTotalCost =
    campaignAssignedCost + getCountedProvisionalCost(campaign, today);

  const positions = getCampaignPositions(campaign, campaignAssignments);
  const staffedPositions = new Set(campaignAssignments.map(assignmentPosition));
  const staffedPositionsCount = positions.filter((position) =>
    staffedPositions.has(position),
  ).length;

  const handleApplyCampaignAllowance = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const nextAllowance = Math.max(0, Math.round(Number(allowanceDraft) || 0));
    try {
      await updateCampaignAllowance(campaign.id, nextAllowance, true);
      showNotice(
        campaignAssignments.length > 0
          ? `Đã áp dụng phụ cấp ${formatVndCurrency(nextAllowance)}/người cho toàn bộ ${campaignAssignments.length} nhân sự trong đoàn.`
          : `Đã đặt phụ cấp mặc định ${formatVndCurrency(nextAllowance)}/người cho đoàn khám.`,
      );
    } catch (err) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : 'Không thể cập nhật phụ cấp mỗi người.',
      );
    }
  };

  return (
    <>
      {/* 1. Campaign Header & Labeled Info Boxes */}
      <header className="flex flex-col gap-3.5 border-b border-border bg-card px-5 py-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className="dym-campaign-type-badge"
              data-type={campaign.schedule_type}
            >
              {
                SCHEDULE_TYPE_LABELS[
                  campaign.schedule_type
                ]
              }
            </span>
            <span className="dym-roster-code-badge">
              {campaign.campaign_code}
            </span>
            <h2 className="text-base font-semibold tracking-tight text-foreground">
              {campaign.company_name}
            </h2>
          </div>

          {/* Safe Action Bar */}
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              aria-pressed={showCosts}
              onClick={() => {
                clearBanners();
                onToggleCosts();
              }}
            >
              {showCosts ? (
                <EyeOff data-icon="inline-start" />
              ) : (
                <Eye data-icon="inline-start" />
              )}
              {showCosts ? 'Ẩn chi phí' : 'Hiện chi phí'}
            </Button>
            <Button permissionAction="update"
              type="button"
              variant="outline"
              size="sm"
              disabled={historyLocked}
              onClick={() =>
                onEdit()
              }
              className="h-8 gap-1.5 bg-background px-2.5 text-[13px] font-medium shadow-xs"
            >
              <PencilSquareIcon
                className="size-3.5"
                aria-hidden="true"
              />
              <span>Sửa</span>
            </Button>

            {showCosts && (
              <Button permissionAction="view" permissionModule="export"
                type="button"
                variant="outline"
                size="sm"
                onClick={() =>
                  exportScheduleCostExcel({
                    schedule: campaign,
                    assignments: campaignAssignments,
                    personnelMap,
                    roomMap,
                  })
                }
                className="h-8 gap-1.5 bg-background px-2.5 text-[13px] font-medium shadow-xs"
              >
                <ArrowDownTrayIcon
                  className="size-3.5"
                  aria-hidden="true"
                />
                <span>Xuất Excel</span>
              </Button>
            )}

            <Popover
              open={isCampaignMenuOpen}
              onOpenChange={setIsCampaignMenuOpen}
            >
              <PopoverTrigger asChild>
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  aria-label="Thao tác đoàn khám khác"
                  className="size-8 bg-background text-muted-foreground hover:text-foreground"
                >
                  <EllipsisHorizontalIcon
                    className="size-4"
                    aria-hidden="true"
                  />
                </Button>
              </PopoverTrigger>
              <PopoverContent
                align="end"
                className="w-52 p-1.5 shadow-md"
              >
                <div className="flex flex-col gap-0.5">
                  <button
                    type="button"
                    onClick={() =>
                      {
                      setIsCampaignMenuOpen(false);
                      onClone();
                    }
                    }
                    className="flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-left text-[13px] font-medium text-foreground transition-colors hover:bg-muted"
                  >
                    <DocumentDuplicateIcon
                      className="size-4 text-muted-foreground"
                      aria-hidden="true"
                    />
                    <span>Nhân bản đoàn khám</span>
                  </button>

                  <div className="my-0.5 h-px bg-border" />

                  <button
                    type="button"
                    disabled={historyLocked}
                    onClick={() => {
                      setIsCampaignMenuOpen(false);
                      if (!historyLocked) {
                        onDelete();
                      }
                    }}
                    className="flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-left text-[13px] font-medium text-destructive transition-colors hover:bg-destructive/10"
                  >
                    <TrashIcon
                      className="size-4"
                      aria-hidden="true"
                    />
                    <span>Xóa đoàn khám</span>
                  </button>
                </div>
              </PopoverContent>
            </Popover>
          </div>
        </div>

        {/* Labeled Metadata Strip (single divided frame instead of 4 nested cards) */}
        <div className="grid grid-cols-2 divide-y divide-border/70 rounded-md border border-border/70 bg-muted/20 sm:grid-cols-4 sm:divide-x sm:divide-y-0">
          <div className="flex flex-col gap-0.5 px-3 py-2">
            <span className="text-[11px] font-medium text-muted-foreground">
              Ngày khám
            </span>
            <span className="dym-roster-tabular text-[13px] font-semibold text-foreground">
              {formatDisplayDate(campaign.schedule_date)}
            </span>
          </div>

          <div className="flex flex-col gap-0.5 px-3 py-2">
            <span className="text-[11px] font-medium text-muted-foreground">
              Cơ sở ký hợp đồng
            </span>
            <span className="text-[13px] font-semibold text-foreground">
              {ROSTER_BRANCH_LABELS[
                campaign.branch_code as 'q1' | 'q7'
              ] ?? campaign.branch_code.toUpperCase()}
            </span>
          </div>

          <div className="flex min-w-0 flex-col gap-0.5 px-3 py-2">
            <span className="text-xs font-medium text-muted-foreground">
              Sales phụ trách
            </span>
            <span className="break-words text-[13px] font-medium text-foreground">
              {campaign.sales_person || '—'}
            </span>
          </div>
          <div className="flex min-w-0 flex-col gap-0.5 px-3 py-2">
            <span className="text-xs font-medium text-muted-foreground">
              Địa chỉ xuất phát
            </span>
            <span className="break-words text-[13px] font-medium text-foreground">
              {campaign.departure_address || '—'}
            </span>
          </div>
          <div className="flex flex-col gap-0.5 px-3 py-2">
            <span className="text-[11px] font-medium text-muted-foreground">
              Người phụ trách
            </span>
            <span className="truncate text-[13px] font-medium text-foreground">
              {campaign.contact_person || '—'}
            </span>
          </div>

          <div className="flex flex-col gap-0.5 px-3 py-2">
            <span className="text-[11px] font-medium text-muted-foreground">
              Địa chỉ khám
            </span>
            <span
              className="truncate text-[13px] font-medium text-foreground"
              title={campaign.company_address}
            >
              {campaign.company_address || '—'}
            </span>
          </div>
        </div>

        {campaign.notes && (
          <div className="rounded-md border border-border/60 bg-muted/15 px-3 py-1.5 text-xs text-muted-foreground">
            <strong className="font-medium text-foreground">
              Ghi chú điều phối:
            </strong>{' '}
            {campaign.notes}
          </div>
        )}
      </header>

      {(campaign.schedule_type === 'setup' ||
        campaign.schedule_type === 'onsite_exam') && (
        <CampaignSetupRelations
          campaign={{
            id: campaign.id,
            schedule_type: campaign.schedule_type,
            campaign_group_id: campaign.campaign_group_id,
            setup_onsite_ids: campaign.setup_onsite_ids,
          }}
          onOpen={onOpenCampaign}
        />
      )}
      {/* 2. Top Cost Summary Strip (3 Numbers + Headcount) & Per-Person Allowance Control */}
      <div className="dym-onsite-cost-summary">
        <div className="dym-onsite-summary-metrics">
          <div className="flex items-baseline gap-1.5">
            <span className="text-xs font-medium text-muted-foreground">
              Nhân sự:
            </span>
            <strong className="dym-roster-tabular text-sm font-semibold text-foreground">
              {campaignAssignments.length} người
            </strong>
            <span className="dym-roster-tabular text-xs text-muted-foreground">
              ({staffedPositionsCount}/{positions.length}{' '}
              vị trí)
            </span>
          </div>

          {showCosts && (
            <>
              <div className="flex items-baseline gap-1.5">
                <span className="text-xs font-medium text-muted-foreground">
                  Chi phí cố định:
                </span>
                <span className="dym-roster-tabular text-sm font-semibold text-foreground">
                  {formatVndCurrency(campaignBaseCost)}
                </span>
              </div>

              <div className="flex items-baseline gap-1.5">
                <span className="text-xs font-medium text-muted-foreground">
                  Phụ cấp:
                </span>
                <span className="dym-roster-tabular text-sm font-semibold text-foreground">
                  {formatVndCurrency(campaignAllowanceCost)}
                </span>
              </div>

              <div className="flex items-baseline gap-1.5">
                <span className="text-xs font-medium text-muted-foreground">
                  {campaign.schedule_date < today
                    ? 'Dự phòng (không tính thực tế):'
                    : 'Dự phòng còn thiếu:'}
                </span>
                <span className="dym-roster-tabular text-sm font-semibold text-foreground">
                  {formatVndCurrency(campaignProvisionalCost)}
                </span>
              </div>

              <div className="flex items-baseline gap-1.5 rounded-md border border-border bg-card px-2.5 py-1 shadow-2xs">
                <span className="text-xs font-medium text-muted-foreground">
                  {campaign.schedule_date < today
                    ? 'Chi phí thực tế:'
                    : 'Tổng dự kiến:'}
                </span>
                <strong className="dym-roster-tabular text-sm font-bold text-foreground">
                  {formatVndCurrency(campaignTotalCost)}
                </strong>
              </div>
            </>
          )}
        </div>

        {/* Per-person allowance input (entered once for the whole campaign) */}
        {showCosts && (
          <form
            onSubmit={(e) => void handleApplyCampaignAllowance(e)}
            className="dym-onsite-allowance-form"
          >
            <label
              htmlFor="campaign-default-allowance"
              className="whitespace-nowrap text-xs font-medium text-muted-foreground"
            >
              Phụ cấp mỗi người:
            </label>
            <div className="flex items-center gap-1.5">
              <Input
                id="campaign-default-allowance"
                disabled={historyLocked}
                type="text"
                inputMode="numeric"
                placeholder="0"
                value={formatCurrencyInput(allowanceDraft)}
                onChange={(e) =>
                  setAllowanceDraft(
                    parseCurrencyInput(e.target.value),
                  )
                }
                className="dym-roster-tabular h-8 w-28 bg-card text-right text-[13px] font-medium"
              />
              <Button
                type="submit"
                variant="outline"
                size="sm"
                disabled={isMutating || historyLocked}
                className="h-8 bg-card px-2.5 text-xs font-medium"
              >
                Áp dụng
              </Button>
            </div>
          </form>
        )}
      </div>

      {historyLocked && (
        <Alert variant="warning" role="status" className="my-3"><AlertDescription>Lịch đã khóa. Tài khoản chưa được cấp quyền sửa lịch từ
          hôm qua trở về trước.
        </AlertDescription></Alert>
      )}
      <CampaignPositionsTable
        campaign={campaign}
        campaignAssignments={campaignAssignments}
        campaignTemplates={campaignTemplates}
        showCosts={showCosts}
        historyLocked={historyLocked}
        today={today}
      />
    </>
  );
}
