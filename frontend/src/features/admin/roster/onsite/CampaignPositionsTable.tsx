import { formatAssignmentShift } from '../data/shiftTime';
import { useEffect, useMemo, useState } from 'react';
import {
  EllipsisHorizontalIcon,
  PencilSquareIcon,
  PlusIcon,
  SparklesIcon,
  TrashIcon,
} from '@heroicons/react/24/outline';
import { GripVertical, ArrowDownAZ } from 'lucide-react';
import { PermissionButton as Button } from '@/features/admin/shared/PermissionButton';
import { useStaffPermissions } from '@/features/admin/shared/useStaffPermissions';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { cn } from '@/lib/utils';
import { RosterAssignmentCell, type RosterAssignmentDraft } from '../shared/RosterAssignmentCell';
import {
  formatVndCurrency,
  getProvisionalCost,
  type OnsiteScheduleInput,
  type RosterAssignment,
  type RosterSchedule,
} from '../data/rosterService';
import { useRosterData } from '../data/useRosterData';
import { useCampaignPositionDrag } from '../shared/useCampaignPositionDrag';
import { type CampaignTemplates } from './campaignTemplates';
import { RosterProvisionalCost } from '../shared/RosterProvisionalCost';
import {
  assignmentPosition,
  orderCampaignPositions,
  getCampaignPositions,
} from './campaignPositionOrder';
import { useSameDayConflicts } from './useSameDayConflicts';

interface PendingPositionRemoval {
  positionName: string;
  assignedCount: number;
  assignedCost: number;
}

export function CampaignPositionsTable({
  campaign,
  campaignAssignments,
  campaignTemplates,
  showCosts,
  historyLocked,
  today,
}: {
  campaign: RosterSchedule;
  campaignAssignments: RosterAssignment[];
  campaignTemplates: CampaignTemplates;
  showCosts: boolean;
  historyLocked: boolean;
  today: string;
}) {
  const { can } = useStaffPermissions();
  const canUpdateOnsite = can('onsite', 'update');
  // Removing a position deletes its assignments and rewrites the position list, so it needs both rights.
  const canRemovePosition = canUpdateOnsite && can('onsite', 'delete');
  const {
    activePersonnel,
    personnelMap,
    isLoading,
    isMutating,
    reloadAll,
    showNotice,
    setErrorMessage,
    updateCampaignPositions,
    renamePositionInCampaign,
    removePositionFromCampaign,
    upsertCampaignAssignment,
    removeAssignment,
  } = useRosterData();
  const { sameDayAssignmentsByPerson, getConflictLocationLabel } =
    useSameDayConflicts(campaign);
  const campaignProvisionalCost = getProvisionalCost(campaign);

  // Position rows management state (add, rename, delete)
  const [isAddingPosition, setIsAddingPosition] = useState(false);
  const [newPositionName, setNewPositionName] = useState('');
  const [openPositionMenuKey, setOpenPositionMenuKey] = useState<string | null>(
    null,
  );
  const [renamingPosition, setRenamingPosition] = useState<string | null>(null);
  const [renamePositionDraft, setRenamePositionDraft] = useState('');
  const [pendingPositionRemoval, setPendingPositionRemoval] =
    useState<PendingPositionRemoval | null>(null);

  // Per-position Popover state for adding/editing personnel chip
  const [popoverPositionName, setPopoverPositionName] = useState<string | null>(
    null,
  );

  useEffect(() => {
    setIsAddingPosition(false);
    setNewPositionName('');
    setRenamingPosition(null);
    setPopoverPositionName(null);
  }, [campaign]);

  const savedPositions = useMemo(
    () => getCampaignPositions(campaign, campaignAssignments),
    [campaign, campaignAssignments],
  );
  const positionDrag = useCampaignPositionDrag({
    campaignId: campaign.id,
    positions: savedPositions,
    disabled: isMutating || historyLocked,
    onSave: (positions) =>
      updateCampaignPositions(campaign.id, positions, 'manual'),
    onError: setErrorMessage,
  });
  const effectivePositions = positionDrag.positions;

  // Template suggestions that are not yet in effectivePositions
  const remainingTemplateSuggestions = useMemo<string[]>(() => {
    const templateType =
      campaign.schedule_type as OnsiteScheduleInput['schedule_type'];
    const existingSet = new Set(effectivePositions.map((p) => p.toLowerCase()));
    return campaignTemplates[templateType].filter(
      (item) => !existingSet.has(item.toLowerCase()),
    );
  }, [effectivePositions, campaign, campaignTemplates]);

  const assignmentsByPosition = useMemo(() => {
    const map = new Map<string, RosterAssignment[]>();
    for (const pos of effectivePositions) {
      map.set(pos, []);
    }
    for (const assign of campaignAssignments) {
      const key = assignmentPosition(assign);
      const list = map.get(key) ?? [];
      list.push(assign);
      map.set(key, list);
    }
    return map;
  }, [effectivePositions, campaignAssignments]);

  const handleAddPosition = async (positionToAdd?: string) => {
    const trimmed = (positionToAdd ?? newPositionName).trim();
    if (!trimmed) {
      setIsAddingPosition(false);
      return;
    }
    if (
      effectivePositions.some((p) => p.toLowerCase() === trimmed.toLowerCase())
    ) {
      setErrorMessage(`Vị trí "${trimmed}" đã có trong đoàn khám này.`);
      return;
    }
    try {
      const nextList = [...effectivePositions, trimmed];
      await updateCampaignPositions(campaign.id, nextList);
      setNewPositionName('');
      if (!positionToAdd) {
        setIsAddingPosition(false);
      }
      showNotice(`Đã thêm vị trí "${trimmed}".`);
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Không thể thêm vị trí.',
      );
    }
  };

  const handleApplyTemplatePositions = async () => {
    const templateType =
      campaign.schedule_type as OnsiteScheduleInput['schedule_type'];
    const merged = Array.from(
      new Set([...effectivePositions, ...campaignTemplates[templateType]]),
    );
    try {
      await updateCampaignPositions(campaign.id, merged);
      showNotice('Đã nạp danh sách vị trí mẫu cho đoàn khám.');
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Không thể nạp vị trí mẫu.',
      );
    }
  };

  const handleSaveRenamePosition = async (oldName: string) => {
    const trimmedNew = renamePositionDraft.trim();
    if (!trimmedNew || trimmedNew === oldName) {
      setRenamingPosition(null);
      return;
    }
    try {
      await renamePositionInCampaign(
        campaign.id,
        oldName,
        trimmedNew,
        effectivePositions,
      );
      setRenamingPosition(null);
      showNotice(`Đã đổi tên vị trí thành "${trimmedNew}".`);
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Không thể đổi tên vị trí.',
      );
    }
  };

  const requestRemovePosition = (positionName: string) => {
    setOpenPositionMenuKey(null);
    const posAssigns = assignmentsByPosition.get(positionName) ?? [];
    if (posAssigns.length > 0) {
      const posCost = posAssigns.reduce(
        (sum, a) =>
          sum + Number(a.base_cost_snapshot) + Number(a.allowance_cost),
        0,
      );
      setPendingPositionRemoval({
        positionName,
        assignedCount: posAssigns.length,
        assignedCost: posCost,
      });
      return;
    }
    void executeRemovePosition(positionName);
  };

  const executeRemovePosition = async (positionName: string) => {
    try {
      await removePositionFromCampaign(
        campaign.id,
        positionName,
        effectivePositions,
      );
      setPendingPositionRemoval(null);
      showNotice(`Đã xóa vị trí "${positionName}" khỏi đoàn khám.`);
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Không thể xóa vị trí.',
      );
    }
  };

  const handleSubmitPositionAssignment = async (
    positionName: string,
    draft: RosterAssignmentDraft,
  ): Promise<boolean | string> => {
    if (!draft.personnelId) {
      return 'Vui lòng chọn nhân sự.';
    }

    if (draft.conflictAssignment) {
      const conflictPerson = personnelMap.get(draft.personnelId);
      return `${conflictPerson?.full_name || 'Nhân sự'} đã xếp tại ${getConflictLocationLabel(draft.conflictAssignment)} (${formatAssignmentShift(draft.conflictAssignment)}).`;
    }

    const posAssigns = assignmentsByPosition.get(positionName) ?? [];

    try {
      // Ensure position is persisted in campaign's position_list
      if (!campaign.position_list.includes(positionName)) {
        await updateCampaignPositions(campaign.id, effectivePositions);
      }

      await upsertCampaignAssignment({
        id: draft.editingAssignmentId,
        expected_personnel_id: draft.expectedPersonnelId,
        schedule_id: campaign.id,
        room_id: null,
        daily_override_id: null,
        position_label: positionName,
        personnel_id: draft.personnelId,
        shift_period: draft.shiftPeriod,
        base_cost_snapshot: draft.baseCostSnapshot,
        allowance_cost: draft.allowanceCost,
        note: draft.note,
        sort_order: draft.editingAssignmentId
          ? undefined
          : posAssigns.length * 10 + 10,
      });

      return true;
    } catch (err) {
      return err instanceof Error ? err.message : 'Không thể lưu phân công vào đoàn khám.';
    }
  };

  const handleDeleteAssignment = async (assignmentId: string) => {
    try {
      await removeAssignment(assignmentId);
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Không thể xóa phân công.',
      );
    }
  };

  return (
    <>
      <fieldset disabled={historyLocked} className="min-w-0 border-0 p-0">
        <div className="dym-onsite-position-heading">
          <div>
            <h3>Vị trí & phân công</h3>
            <span>{effectivePositions.length} vị trí</span>
          </div>
          <span
            id="campaign-position-order-help"
            className="sr-only"
          >
            Giữ tay nắm để kéo vị trí rồi thả tại vị trí mới. Có
            thể dùng phím mũi tên lên hoặc xuống, Escape để hủy.
          </span>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={isMutating}
            onClick={() => {
              void updateCampaignPositions(
                campaign.id,
                orderCampaignPositions(effectivePositions),
                'alphabetical',
              ).catch(() =>
                setErrorMessage('Không thể lưu thứ tự A–Z.'),
              );
            }}
          >
            <ArrowDownAZ data-icon="inline-start" /> Sắp xếp A–Z
          </Button>
        </div>

        {/* 3. Position-Grouped 3-Column Table (Vị trí / Bàn khám | Nhân sự trực | Chi phí vị trí) */}
        <div className="dym-roster-table-wrap">
          <table className="dym-roster-table" aria-label="Phân công theo vị trí">
            <thead>
              <tr>
                <th className="dym-position-handle-cell">
                  <span className="sr-only">Sắp xếp vị trí</span>
                </th>
                <th className="dym-onsite-position-column">Vị trí / Bàn khám</th>
                <th>Nhân sự trực</th>
                {showCosts && (
                  <th className="is-right w-[160px]">
                    Chi phí vị trí
                  </th>
                )}
              </tr>
            </thead>
            <tbody ref={positionDrag.bodyRef}>
              {effectivePositions.length === 0 ? (
                <tr>
                  <td
                    colSpan={showCosts ? 4 : 3}
                    className="py-6"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-dashed border-border px-4 py-3">
                      <span className="text-[13px] text-muted-foreground">
                        Đoàn khám này chưa có danh sách vị trí.
                        Bạn có thể nạp nhanh các vị trí mẫu hoặc
                        tự thêm từng vị trí bên dưới.
                      </span>
                      <Button permissionAction="update"
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() =>
                          void handleApplyTemplatePositions()
                        }
                        className="h-8 gap-1.5 text-xs font-medium"
                      >
                        <SparklesIcon
                          className="size-3.5"
                          aria-hidden="true"
                        />
                        <span>Bắt đầu từ vị trí mẫu</span>
                      </Button>
                    </div>
                  </td>
                </tr>
              ) : (
                effectivePositions.map((positionName) => {
                  const posAssignments =
                    assignmentsByPosition.get(positionName) ?? [];
                  const posCost = posAssignments.reduce(
                    (sum, a) =>
                      sum +
                      Number(a.base_cost_snapshot) +
                      Number(a.allowance_cost),
                    0,
                  );
                  const isPopoverOpenForPosition =
                    popoverPositionName === positionName;
                  const isRowMenuOpen =
                    openPositionMenuKey === positionName;
                  const isRenamingThis =
                    renamingPosition === positionName;

                  return (
                    <tr
                      key={positionName}
                      data-position={positionName}
                      data-staffed={posAssignments.length > 0}
                      data-dragging={
                        positionDrag.drag?.source === positionName
                      }
                      style={
                        positionDrag.drag?.source === positionName
                          ? {
                              transform: `translate3d(0, ${positionDrag.drag.offset}px, 0)`,
                            }
                          : undefined
                      }
                      className={cn(
                        'dym-position-row group/row',
                        posAssignments.length === 0 &&
                          'bg-muted/10',
                      )}
                    >
                      <td className="dym-position-handle-cell">
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-sm"
                          disabled={
                            isMutating ||
                            historyLocked ||
                            isRenamingThis
                          }
                          className="dym-position-drag-handle"
                          aria-label={`Đổi thứ tự vị trí ${positionName}`}
                          aria-describedby="campaign-position-order-help"
                          {...positionDrag.handleProps(
                            positionName,
                          )}
                        >
                          <GripVertical />
                        </Button>
                      </td>
                      <td className="align-middle font-semibold">
                        {isRenamingThis ? (
                          <form
                            onSubmit={(e) => {
                              e.preventDefault();
                              void handleSaveRenamePosition(
                                positionName,
                              );
                            }}
                            className="flex items-center gap-1.5"
                          >
                            <Input
                              type="text"
                              maxLength={200}
                              value={renamePositionDraft}
                              onChange={(e) =>
                                setRenamePositionDraft(
                                  e.target.value,
                                )
                              }
                              onKeyDown={(e) => {
                                if (e.key === 'Escape') {
                                  setRenamingPosition(null);
                                }
                              }}
                              autoFocus
                              className="h-8 w-44 text-[13px]"
                            />
                            <Button
                              type="submit"
                              size="sm"
                              className="h-8 px-2.5 text-xs"
                            >
                              Lưu
                            </Button>
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              onClick={() =>
                                setRenamingPosition(null)
                              }
                              className="h-8 px-2 text-xs text-muted-foreground"
                            >
                              Hủy
                            </Button>
                          </form>
                        ) : (
                          <div className="flex items-center gap-1.5">
                            <Popover
                              open={isRowMenuOpen}
                              onOpenChange={(open) =>
                                setOpenPositionMenuKey(
                                  open ? positionName : null,
                                )
                              }
                            >
                              <PopoverTrigger asChild>
                                <button
                                  type="button"
                                  aria-label={`Tùy chọn cho vị trí ${positionName}`}
                                  className={cn(
                                    'inline-flex size-6 shrink-0 items-center justify-center rounded text-muted-foreground transition-opacity hover:bg-muted hover:text-foreground focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                                    isRowMenuOpen
                                      ? 'bg-muted text-foreground opacity-100'
                                      : 'opacity-0 group-hover/row:opacity-100 [@media(hover:none)]:opacity-100',
                                  )}
                                >
                                  <EllipsisHorizontalIcon
                                    className="size-4"
                                    aria-hidden="true"
                                  />
                                </button>
                              </PopoverTrigger>
                              <PopoverContent
                                align="start"
                                className="w-48 p-1 shadow-md"
                              >
                                <button
                                  type="button"
                                  disabled={!canUpdateOnsite}
                                  onClick={() => {
                                    setOpenPositionMenuKey(null);
                                    setRenamingPosition(
                                      positionName,
                                    );
                                    setRenamePositionDraft(
                                      positionName,
                                    );
                                  }}
                                  className="flex w-full items-center gap-2 rounded-sm px-2.5 py-1.5 text-left text-[13px] font-medium text-foreground transition-colors hover:bg-muted disabled:pointer-events-none disabled:opacity-50"
                                >
                                  <PencilSquareIcon
                                    className="size-4 text-muted-foreground"
                                    aria-hidden="true"
                                  />
                                  <span>Đổi tên vị trí</span>
                                </button>
                                <button
                                  type="button"
                                  disabled={!canRemovePosition}
                                  onClick={() =>
                                    requestRemovePosition(
                                      positionName,
                                    )
                                  }
                                  className="flex w-full items-center gap-2 rounded-sm px-2.5 py-1.5 text-left text-[13px] font-medium text-destructive transition-colors hover:bg-destructive/10 disabled:pointer-events-none disabled:opacity-50"
                                >
                                  <TrashIcon
                                    className="size-4"
                                    aria-hidden="true"
                                  />
                                  <span>Xóa vị trí</span>
                                </button>
                              </PopoverContent>
                            </Popover>

                            <span className="text-foreground">
                              {positionName}
                            </span>
                          </div>
                        )}
                      </td>

                      {/* Column 2: Personnel Chips + [+ Thêm] Popover (synchronized 1:1 with RosterInsitePage) */}
                      <td className="align-middle">
                        <RosterAssignmentCell
                          readOnly={historyLocked}
                          showCosts={showCosts}
                          rowKey={`onsite-${positionName}`}
                          targetLabel={positionName}
                          assignmentDate={campaign.schedule_date}
                          assignments={posAssignments}
                          activePersonnel={activePersonnel}
                          personnelMap={personnelMap}
                          sameDayAssignmentsByPerson={
                            sameDayAssignmentsByPerson
                          }
                          getConflictLocationLabel={
                            getConflictLocationLabel
                          }
                          isOpen={isPopoverOpenForPosition}
                          onOpenChange={(nextOpen) =>
                            setPopoverPositionName(
                              nextOpen ? positionName : null,
                            )
                          }
                          isMutating={isMutating}
                          defaultAllowance={Number(
                            campaign.default_allowance ??
                              0,
                          )}
                          expandExtraOnAllowance={false}
                          deleteChipTitle="Xóa khỏi vị trí"
                          updateButtonLabel="Cập nhật"
                          formatChipTooltip={(item, person) => {
                            const hasAllowance =
                              Number(item.allowance_cost) > 0;
                            return [
                              `${person?.full_name || 'Nhân sự'} (${person?.personnel_code || '—'})`,
                              `Ca: ${formatAssignmentShift(item)}`,
                              hasAllowance
                                ? `Chi phí: Cố định ${formatVndCurrency(item.base_cost_snapshot)} + Phụ cấp ${formatVndCurrency(item.allowance_cost)} = ${formatVndCurrency(Number(item.base_cost_snapshot) + Number(item.allowance_cost))}`
                                : `Chi phí: ${formatVndCurrency(item.base_cost_snapshot)}`,
                              item.note
                                ? `Ghi chú: ${item.note}`
                                : '',
                            ]
                              .filter(Boolean)
                              .join(' · ');
                          }}
                          onSaveAssignment={(draft) =>
                            handleSubmitPositionAssignment(
                              positionName,
                              draft,
                            )
                          }
                          onDeleteAssignment={
                            handleDeleteAssignment
                          }
                        />
                      </td>

                      {/* Column 3: Position Total Cost */}
                      {showCosts && (
                        <td className="is-right dym-roster-tabular align-middle font-semibold">
                          <span
                            className={cn(
                              posCost === 0
                                ? 'font-normal text-muted-foreground'
                                : 'text-foreground',
                            )}
                          >
                            {formatVndCurrency(posCost)}
                          </span>
                        </td>
                      )}
                    </tr>
                  );
                })
              )}

              {/* Bottom Dashed Row: + Thêm vị trí cho đoàn này */}
              <tr className="border-t border-dashed border-border/80">
                <td
                  colSpan={showCosts ? 4 : 3}
                  className="py-2.5"
                >
                  {isAddingPosition ? (
                    <div className="flex flex-col gap-2">
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          void handleAddPosition();
                        }}
                        className="flex flex-wrap items-center gap-2"
                      >
                        <Input
                          type="text"
                          maxLength={200}
                          value={newPositionName}
                          onChange={(e) =>
                            setNewPositionName(e.target.value)
                          }
                          onKeyDown={(e) => {
                            if (e.key === 'Escape') {
                              setIsAddingPosition(false);
                              setNewPositionName('');
                            }
                          }}
                          placeholder="Tên vị trí"
                          autoFocus
                          className="h-8 w-64 text-[13px]"
                        />
                        <Button
                          type="submit"
                          size="sm"
                          disabled={
                            isMutating || !newPositionName.trim()
                          }
                          className="h-8 px-3 text-xs font-medium"
                        >
                          Thêm (Enter)
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => {
                            setIsAddingPosition(false);
                            setNewPositionName('');
                          }}
                          className="h-8 px-2.5 text-xs text-muted-foreground"
                        >
                          Hủy
                        </Button>
                      </form>

                      {remainingTemplateSuggestions.length >
                        0 && (
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-[11px] font-medium text-muted-foreground">
                            Chọn nhanh vị trí mẫu:
                          </span>
                          {remainingTemplateSuggestions.map(
                            (sug) => (
                              <button
                                key={sug}
                                type="button"
                                onClick={() =>
                                  void handleAddPosition(sug)
                                }
                                className="inline-flex items-center gap-1 rounded border border-border bg-card px-2 py-0.5 text-xs font-medium text-foreground transition-colors hover:bg-muted"
                              >
                                <PlusIcon
                                  className="size-3 text-muted-foreground"
                                  aria-hidden="true"
                                />
                                <span>{sug}</span>
                              </button>
                            ),
                          )}
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setIsAddingPosition(true);
                          setNewPositionName('');
                        }}
                        className="inline-flex h-9 flex-1 items-center gap-1.5 rounded-md border border-dashed border-border px-3 pl-7 text-left text-[13px] font-medium text-muted-foreground transition-[border-color,background-color,color,transform] duration-150 ease-out-quint hover:border-ring/60 hover:bg-card hover:text-foreground active:scale-[0.99]"
                      >
                        <PlusIcon
                          className="size-4 shrink-0"
                          aria-hidden="true"
                        />
                        <span>Thêm vị trí</span>
                      </button>

                      {remainingTemplateSuggestions.length > 0 &&
                        effectivePositions.length > 0 && (
                          <button
                            type="button"
                            onClick={() =>
                              void handleApplyTemplatePositions()
                            }
                            className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground underline underline-offset-4 hover:text-foreground"
                          >
                            <span>
                              + Bổ sung{' '}
                              {
                                remainingTemplateSuggestions.length
                              }{' '}
                              vị trí mẫu còn thiếu
                            </span>
                          </button>
                        )}
                    </div>
                  )}
                </td>
              </tr>
            </tbody>
            {showCosts && (
              <tfoot>
                <tr>
                  <td colSpan={4}>
                    <RosterProvisionalCost
                      key={`${campaign.id}-${campaignProvisionalCost}`}
                      scheduleId={campaign.id}
                      branch={
                        campaign.branch_code as
                          'q1' | 'q7'
                      }
                      date={campaign.schedule_date}
                      amount={campaignProvisionalCost}
                      readOnly={historyLocked}
                      historical={
                        campaign.schedule_date < today
                      }
                      disabled={
                        isLoading || isMutating || historyLocked
                      }
                      onSaved={() => reloadAll(false)}
                    />
                  </td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </fieldset>

      <Dialog
        open={Boolean(pendingPositionRemoval)}
        onOpenChange={(open) => {
          if (!open) setPendingPositionRemoval(null);
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Xóa vị trí khỏi đoàn khám</DialogTitle>
            <DialogDescription>
              Vị trí{' '}
              <strong className="text-foreground">
                {pendingPositionRemoval?.positionName}
              </strong>{' '}
              đang có{' '}
              <strong className="dym-roster-tabular text-foreground">
                {pendingPositionRemoval?.assignedCount} nhân sự
              </strong>{' '}
              {showCosts && (
                <>
                  (tổng chi phí{' '}
                  <strong className="dym-roster-tabular text-foreground">
                    {formatVndCurrency(
                      pendingPositionRemoval?.assignedCost ?? 0,
                    )}
                  </strong>
                  ).
                </>
              )}{' '}
              Khi xóa vị trí này, các phân công thuộc vị trí cũng sẽ bị xóa.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setPendingPositionRemoval(null)}
              className="h-9 px-3 text-xs font-medium"
            >
              Hủy
            </Button>
            <Button permissionAction="delete"
              type="button"
              variant="destructive"
              size="sm"
              disabled={isMutating || historyLocked}
              onClick={() => {
                if (pendingPositionRemoval) {
                  void executeRemovePosition(
                    pendingPositionRemoval.positionName,
                  );
                }
              }}
              className="h-9 px-3 text-xs font-medium"
            >
              Xóa vị trí và ca trực
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
