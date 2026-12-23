import { SearchField } from '@/components/search-field';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { useEffect, useId, useMemo, useState } from 'react';
import { ArrowPathIcon, PlusIcon } from '@heroicons/react/24/outline';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { PermissionButton as Button } from '@/features/admin/shared/PermissionButton';
import { DatePicker } from '@/components/ui/date-picker';
import { Card } from '@/components/ui/card';
import {
  Empty,
  EmptyHeader,
  EmptyTitle,
  EmptyDescription,
  EmptyContent,
} from '@/components/ui/empty';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';
import { formatDisplayDate } from '../../shared/adminFormatters';
import {
  CAMPAIGN_POSITION_TEMPLATES,
  isRosterDateLocked,
  shiftIsoDate,
  type RosterSchedule,
} from '../data/rosterService';
import { normalizeSettlementSearch } from '../settlement/settlementSearch';
import { RosterShell } from '../shared/RosterShell';
import { useRosterData } from '../data/useRosterData';
import { useSearchShortcut } from '../../shared/useSearchShortcut';
import './onsite.css';
import '../shared/campaignColors.css';
import '../shared/positionDrag.css';
import { fetchCampaignTemplates, type CampaignTemplates } from './campaignTemplates';
import { CampaignTemplateDialog } from './CampaignTemplateDialog';
import { RosterOnsiteWeek } from './RosterOnsiteWeek';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { getTodayInVietnam } from '../../../../lib/date';
import { navigateWithinApp } from '@/lib/navigation';
import { rosterViewHref, useRosterDeepLink } from '../shared/useRosterDeepLink';
import { getCampaignPositions } from './campaignPositionOrder';
import { CampaignDayList } from './CampaignDayList';
import { CampaignDetail } from './CampaignDetail';
import { CampaignFormDialog } from './CampaignFormDialog';
import { DeleteCampaignDialog, type PendingCampaignDelete } from './DeleteCampaignDialog';
import { useCampaignForm } from './useCampaignForm';

export function RosterOnsitePage({
  authorizedIsAdmin = true,
}: {
  authorizedIsAdmin?: boolean;
}) {
  const {
    canEditHistory,
    rosterToday,
    selectedBranch,
    setSelectedBranch,
    selectedDate,
    setSelectedDate,
    setSelectedMonth,
    schedules,
    assignments,
    isLoading,
    isMutating,
    reloadAll,
    showNotice,
    setErrorMessage,
    removeCampaign,
  } = useRosterData();

  const [showCosts, setShowCosts] = useState(false);
  const [typeFilter, setTypeFilter] = useState<
    'all' | 'onsite_exam' | 'blood_draw' | 'setup'
  >('all');
  const [searchQuery, setSearchQuery] = useState('');
  const searchInputId = useId();
  const [selectedCampaignId, setSelectedCampaignId] = useState<string | null>(
    null,
  );

  useSearchShortcut(searchInputId);

  const [campaignPendingDelete, setCampaignPendingDelete] =
    useState<PendingCampaignDelete | null>(null);
  const [isDeleteCampaignOpen, setIsDeleteCampaignOpen] = useState(false);

  const [campaignTemplates, setCampaignTemplates] = useState<CampaignTemplates>(
    CAMPAIGN_POSITION_TEMPLATES,
  );
  const [isTemplateDialogOpen, setIsTemplateDialogOpen] = useState(false);
  const [view, setView] = useState<'week' | 'details'>('week');
  const [weekDate, setWeekDate] = useState(selectedDate);
  const [weekRefresh, setWeekRefresh] = useState(0);
  const [pendingCampaignId, setPendingCampaignId] = useState<string | null>(
    null,
  );
  const [dailyCategory, setDailyCategory] = useState<'onsite' | 'blood_draw'>(
    'onsite',
  );
  const [cloneSkipped, setCloneSkipped] = useState<{
    campaignId: string;
    names: string[];
  } | null>(null);
  useRosterDeepLink('roster-onsite', (link) => {
    setSelectedDate(link.date);
    setSelectedMonth(link.date.slice(0, 7));
    setSelectedBranch(link.branch);
    setWeekDate(link.date);
    setPendingCampaignId(link.campaign);
    setView(link.campaign || link.view === 'details' ? 'details' : 'week');
    if (link.campaign) {
      setSearchQuery('');
      setTypeFilter('all');
      setSelectedCampaignId(link.campaign);
      setDailyCategory(link.type === 'blood_draw' ? 'blood_draw' : 'onsite');
    }
  });
  useEffect(() => {
    let current = true;
    void fetchCampaignTemplates()
      .then((templates) => {
        if (current) setCampaignTemplates(templates);
      })
      .catch((cause) => {
        if (current)
          setErrorMessage(
            cause instanceof Error
              ? cause.message
              : 'Không tải được vị trí mẫu.',
          );
      });
    return () => {
      current = false;
    };
  }, [setErrorMessage]);

  const loadTemplates = async () => {
    const templates = await fetchCampaignTemplates();
    setCampaignTemplates(templates);
    return templates;
  };

  const openTemplateDialog = async () => {
    try {
      await loadTemplates();
      setIsTemplateDialogOpen(true);
    } catch (cause) {
      setErrorMessage(
        cause instanceof Error ? cause.message : 'Không tải được vị trí mẫu.',
      );
    }
  };

  // Sort campaigns chronologically by schedule_date so coordinators can scan upcoming/monthly dates easily
  const allOnsiteCampaigns = useMemo(
    () =>
      schedules
        .filter((s) => s.schedule_type !== 'insite')
        .sort(
          (a, b) =>
            a.schedule_date.localeCompare(b.schedule_date) ||
            (a.campaign_code ?? '').localeCompare(b.campaign_code ?? ''),
        ),
    [schedules],
  );

  const filteredCampaigns = useMemo(() => {
    const q = normalizeSettlementSearch(searchQuery);
    return allOnsiteCampaigns.filter((c) => {
      if (c.schedule_date !== selectedDate || c.branch_code !== selectedBranch)
        return false;
      if (
        dailyCategory === 'blood_draw'
          ? c.schedule_type !== 'blood_draw'
          : c.schedule_type === 'blood_draw'
      )
        return false;
      if (!q) return true;
      const hay = normalizeSettlementSearch(
        `${c.campaign_code ?? ''} ${c.company_name} ${c.contact_person} ${c.company_address} ${c.sales_person ?? ''} ${c.departure_address ?? ''}`,
      );
      return hay.includes(q);
    });
  }, [
    allOnsiteCampaigns,
    dailyCategory,
    searchQuery,
    selectedDate,
    selectedBranch,
  ]);

  const changeDay = (date: string) => {
    setPendingCampaignId(null);
    setSelectedCampaignId(null);
    setSelectedDate(date);
    setWeekDate(date);
  };

  useEffect(() => {
    if (pendingCampaignId) {
      if (
        filteredCampaigns.some((campaign) => campaign.id === pendingCampaignId)
      ) {
        setSelectedCampaignId(pendingCampaignId);
        setPendingCampaignId(null);
      }
      return;
    }
    if (
      filteredCampaigns.length > 0 &&
      (!selectedCampaignId ||
        !filteredCampaigns.some((c) => c.id === selectedCampaignId))
    ) {
      setSelectedCampaignId(filteredCampaigns[0].id);
    } else if (filteredCampaigns.length === 0) {
      setSelectedCampaignId(null);
    }
  }, [filteredCampaigns, selectedCampaignId, pendingCampaignId]);

  const selectedCampaign = useMemo(
    () =>
      filteredCampaigns.find(
        (c) => c.id === (pendingCampaignId ?? selectedCampaignId),
      ) ?? null,
    [filteredCampaigns, selectedCampaignId, pendingCampaignId],
  );

  const today = rosterToday || getTodayInVietnam();
  const historyLocked = Boolean(
    selectedCampaign &&
    isRosterDateLocked(selectedCampaign.schedule_date, today, canEditHistory),
  );
  const selectedCampaignAssignments = useMemo(() => {
    if (!selectedCampaign) return [];
    return assignments.filter((a) => a.schedule_id === selectedCampaign.id);
  }, [assignments, selectedCampaign]);

  const weekHref = () => rosterViewHref('roster-onsite', { branch: selectedBranch, date: weekDate }, 'week');
  const returnToWeek = () => {
    navigateWithinApp(weekHref(), { replace: true });
  };
  const openCampaign = (campaign?: RosterSchedule) => {
    if (view === 'week') {
      window.history.replaceState(window.history.state, '', weekHref());
    }
    const campaignBranch = campaign?.branch_code;
    const branch = campaignBranch === 'q1' || campaignBranch === 'q7' ? campaignBranch : selectedBranch;
    navigateWithinApp(rosterViewHref('roster-onsite', {
      branch,
      date: campaign?.schedule_date ?? selectedDate,
    }, 'details', campaign));
  };

  const campaignForm = useCampaignForm({
    allOnsiteCampaigns,
    selectedCampaign,
    campaignTemplates,
    defaultType:
      view === 'week' && typeFilter !== 'all'
        ? typeFilter
        : dailyCategory === 'blood_draw'
          ? 'blood_draw'
          : 'onsite_exam',
    loadTemplates,
    openCampaign,
    onCreated: () => setWeekRefresh((value) => value + 1),
    onCloned: (campaign, names) =>
      setCloneSkipped(
        names.length ? { campaignId: campaign.id, names } : null,
      ),
  });
  const { openCreateCampaignModal } = campaignForm;

  const handleConfirmDeleteCampaign = async () => {
    if (!campaignPendingDelete) return;
    const target = campaignPendingDelete.campaign;
    setIsDeleteCampaignOpen(false);
    try {
      await removeCampaign(target);
      showNotice(`Đã xóa đoàn khám "${target.company_name}".`);
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Không thể xóa đoàn khám.',
      );
    }
  };

  return (
    <RosterShell
      activePage="roster-onsite"
      contentClassName="dym-onsite-content"
      breadcrumbs={view === 'details' ? [
        { label: 'Điều phối' },
        { label: 'Đoàn khám Onsite', onSelect: returnToWeek },
        { label: selectedCampaign
          ? `${selectedCampaign.company_name || selectedCampaign.campaign_code} · ${formatDisplayDate(selectedCampaign.schedule_date)}`
          : 'Danh sách & chi tiết' },
      ] : undefined}
      title="Đoàn khám Onsite & Lấy máu ngoại viện"
      authorizedIsAdmin={authorizedIsAdmin}
      headerActions={
        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={isLoading}
            onClick={() => {
              setWeekRefresh((value) => value + 1);
              void reloadAll(true);
            }}
            className="h-9 gap-1.5 bg-card px-3 text-[13px] font-medium shadow-sm"
          >
            <ArrowPathIcon
              className={cn('size-4 shrink-0', isLoading && 'animate-spin')}
              aria-hidden="true"
            />
            <span>{isLoading ? 'Đang tải...' : 'Làm mới'}</span>
          </Button>
        </div>
      }
    >
      <div className="dym-onsite-page">
        <div className="dym-onsite-view-bar">
          <Tabs
            value={view}
            onValueChange={(value) => value === 'week' ? returnToWeek() : openCampaign()}
          >
            <TabsList aria-label="Cách xem đoàn khám">
              <TabsTrigger value="week">Lịch tuần</TabsTrigger>
              <TabsTrigger value="details">Danh sách & chi tiết</TabsTrigger>
            </TabsList>
          </Tabs>
          {view === 'week' && (
            <div className="flex flex-wrap gap-2">
              {authorizedIsAdmin && (
                <Button permissionAction="update"
                  type="button"
                  variant="outline"
                  onClick={() => void openTemplateDialog()}
                >
                  Vị trí mẫu
                </Button>
              )}
              <Button permissionAction="create"
                type="button"
                onClick={() => void openCreateCampaignModal()}
              >
                <PlusIcon data-icon="inline-start" />
                Tạo đoàn
              </Button>
            </div>
          )}
        </div>
        {view === 'week' ? (
          <RosterOnsiteWeek
            date={weekDate}
            refreshKey={weekRefresh}
            type={typeFilter}
            onTypeChange={setTypeFilter}
            onDateChange={(date) => {
              setWeekDate(date);
              setSelectedDate(date);
            }}
            onOpenCampaign={openCampaign}
            onCreateCampaign={(date) => void openCreateCampaignModal(date)}
          />
        ) : (
          <>
            {/* Daily scope and search */}
            <div className="dym-roster-scope-bar dym-onsite-daily-filters">
              <div className="dym-roster-scope-left">
                <Tabs
                  value={selectedBranch}
                  onValueChange={(value) => {
                    setPendingCampaignId(null);
                    setSelectedCampaignId(null);
                    setSelectedBranch(value as 'q1' | 'q7');
                  }}
                >
                  <TabsList aria-label="Chọn cơ sở D1 hoặc D7">
                    <TabsTrigger value="q1">D1</TabsTrigger>
                    <TabsTrigger value="q7">D7</TabsTrigger>
                  </TabsList>
                </Tabs>
                <div className="flex items-center gap-1">
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    aria-label="Ngày hôm trước"
                    onClick={() => changeDay(shiftIsoDate(selectedDate, -1))}
                  >
                    <ChevronLeft />
                  </Button>
                  <DatePicker
                    value={selectedDate}
                    onChange={changeDay}
                    ariaLabel="Chọn ngày thực hiện đoàn"
                  />
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    aria-label="Ngày tiếp theo"
                    onClick={() => changeDay(shiftIsoDate(selectedDate, 1))}
                  >
                    <ChevronRight />
                  </Button>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  disabled={selectedDate === today}
                  onClick={() => changeDay(today)}
                >
                  Hôm nay
                </Button>

                <Tabs
                  value={dailyCategory}
                  onValueChange={(value) => {
                    setPendingCampaignId(null);
                    setSelectedCampaignId(null);
                    setDailyCategory(value as 'onsite' | 'blood_draw');
                  }}
                >
                  <TabsList aria-label="Chọn nhóm đoàn">
                    <TabsTrigger value="onsite">Onsite</TabsTrigger>
                    <TabsTrigger value="blood_draw">Blood sampling</TabsTrigger>
                  </TabsList>
                </Tabs>
              </div>

              <div className="dym-roster-scope-right">
                <SearchField
                id={searchInputId}
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Tìm mã đoàn, công ty, phụ trách..."
                aria-label="Tìm kiếm đoàn khám"
                onClear={() => setSearchQuery('')}
                shortcut
              />
              </div>
            </div>

            {cloneSkipped && cloneSkipped.campaignId === selectedCampaign?.id && (
              <Alert variant="destructive">
                <AlertDescription className="flex flex-wrap items-center justify-between gap-2">
                  <span>
                    Chưa sao chép {cloneSkipped.names.length} người vì bận hoặc
                    ngừng hoạt động: {cloneSkipped.names.join(', ')}.
                  </span>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setCloneSkipped(null)}
                  >
                    Đã hiểu
                  </Button>
                </AlertDescription>
              </Alert>
            )}

            {/* Master-Detail Split Layout */}
            <div className="dym-roster-split-layout">
              <CampaignDayList
                campaigns={filteredCampaigns}
                dailyCategory={dailyCategory}
                searchQuery={searchQuery}
                selectedCampaignId={selectedCampaignId}
                showCosts={showCosts}
                today={today}
                authorizedIsAdmin={authorizedIsAdmin}
                onSelect={(campaignId) => {
                  setPendingCampaignId(null);
                  setSelectedCampaignId(campaignId);
                }}
                onCreate={() => void openCreateCampaignModal()}
                onEditTemplates={() => void openTemplateDialog()}
              />

              {/* Right Detail Panel: Selected Campaign */}
              <Card role="region" aria-label="Chi tiết và phân công đoàn khám" className="dym-roster-panel dym-onsite-detail-panel">
                {isLoading ? (
                  <div
                    className="flex flex-col gap-4 p-6"
                    role="status"
                    aria-live="polite"
                    aria-busy="true"
                  >
                    <span className="sr-only">
                      Đang tải thông tin đoàn khám...
                    </span>
                    <div
                      className="flex items-center justify-between"
                      aria-hidden="true"
                    >
                      <div className="flex flex-col gap-2">
                        <Skeleton className="h-5 w-56" />
                        <Skeleton className="h-4 w-72" />
                      </div>
                      <Skeleton className="h-8 w-28 rounded-md" />
                    </div>
                    <Skeleton
                      className="h-20 w-full rounded-lg"
                      aria-hidden="true"
                    />
                    <Skeleton
                      className="h-48 w-full rounded-lg"
                      aria-hidden="true"
                    />
                  </div>
                ) : !selectedCampaign ? (
                  <Empty className="dym-onsite-detail-empty">
                    <EmptyHeader>
                      <EmptyTitle>Chọn đoàn khám</EmptyTitle>
                      <EmptyDescription>
                        Chọn đoàn trong danh sách để xem vị trí và phân công nhân sự, hoặc tạo đoàn mới.
                      </EmptyDescription>
                    </EmptyHeader>
                    <EmptyContent>
                    <Button permissionAction="create"
                      type="button"
                      onClick={() => void openCreateCampaignModal()}
                    >
                      <PlusIcon data-icon="inline-start" aria-hidden="true" />
                      <span>Tạo đoàn khám</span>
                    </Button>
                    </EmptyContent>
                  </Empty>
                ) : (
                  <CampaignDetail
                    campaign={selectedCampaign}
                    campaignAssignments={selectedCampaignAssignments}
                    campaignTemplates={campaignTemplates}
                    showCosts={showCosts}
                    historyLocked={historyLocked}
                    today={today}
                    onToggleCosts={() => setShowCosts((value) => !value)}
                    onOpenCampaign={openCampaign}
                    onEdit={() =>
                      campaignForm.openEditCampaignModal(selectedCampaign)
                    }
                    onClone={() =>
                      campaignForm.openCloneCampaignModal(
                        selectedCampaign,
                        getCampaignPositions(
                          selectedCampaign,
                          selectedCampaignAssignments,
                        ),
                      )
                    }
                    onDelete={() => {
                      setCampaignPendingDelete({
                        campaign: selectedCampaign,
                        assignmentCount: selectedCampaignAssignments.length,
                      });
                      setIsDeleteCampaignOpen(true);
                    }}
                  />
                )}
              </Card>
            </div>
          </>
        )}
        {isTemplateDialogOpen && authorizedIsAdmin && (
          <CampaignTemplateDialog
            templates={campaignTemplates}
            onClose={() => setIsTemplateDialogOpen(false)}
            onSaved={(type, positions) => {
              campaignForm.applySavedTemplate(type, positions);
              setCampaignTemplates((previous) => ({
                ...previous,
                [type]: positions,
              }));
            }}
          />
        )}
        <CampaignFormDialog
          form={campaignForm}
          campaignTemplates={campaignTemplates}
          showCosts={showCosts}
          historyLocked={historyLocked}
          today={today}
          authorizedIsAdmin={authorizedIsAdmin}
          onEditTemplates={() => void openTemplateDialog()}
        />

        <DeleteCampaignDialog
          open={isDeleteCampaignOpen && !historyLocked}
          pending={campaignPendingDelete}
          disabled={isMutating || historyLocked}
          onOpenChange={setIsDeleteCampaignOpen}
          onConfirm={() => void handleConfirmDeleteCampaign()}
        />
      </div>
    </RosterShell>
  );
}

export default RosterOnsitePage;
