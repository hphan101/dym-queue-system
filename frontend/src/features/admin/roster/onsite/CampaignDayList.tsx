import { PlusIcon } from '@heroicons/react/24/outline';
import { PermissionButton as Button } from '@/features/admin/shared/PermissionButton';
import { Card, CardHeader } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';
import { formatDisplayDate } from '../../shared/adminFormatters';
import {
  formatVndCurrency,
  getCountedProvisionalCost,
  SCHEDULE_TYPE_LABELS,
  type RosterSchedule,
} from '../data/rosterService';
import { useRosterData } from '../data/useRosterData';
import { groupCampaignsByCategory } from './campaignGroups';
import { setupCaption } from './setupLinks';

export function CampaignDayList({
  campaigns,
  dailyCategory,
  searchQuery,
  selectedCampaignId,
  showCosts,
  today,
  authorizedIsAdmin,
  onSelect,
  onCreate,
  onEditTemplates,
}: {
  campaigns: RosterSchedule[];
  dailyCategory: 'onsite' | 'blood_draw';
  searchQuery: string;
  selectedCampaignId: string | null;
  showCosts: boolean;
  today: string;
  authorizedIsAdmin: boolean;
  onSelect: (campaignId: string) => void;
  onCreate: () => void;
  onEditTemplates: () => void;
}) {
  const { selectedDate, assignments, isLoading } = useRosterData();

  return (
    <Card role="complementary" aria-label="Danh sách đoàn trong ngày" className="dym-roster-panel dym-onsite-daily-list">
      <CardHeader className="dym-roster-panel-header">
        <div className="dym-roster-panel-title-group">
          <h2 className="dym-roster-panel-title">
            Đoàn ngày {formatDisplayDate(selectedDate)}
          </h2>
          <p className="dym-roster-panel-subtitle">
            {campaigns.length} đoàn
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {authorizedIsAdmin && (
            <Button permissionAction="update"
              type="button"
              size="sm"
              variant="outline"
              onClick={() => onEditTemplates()}
            >
              Vị trí mẫu
            </Button>
          )}
          <Button permissionAction="create"
            type="button"
            size="sm"
            onClick={() => onCreate()}
            className="h-8 gap-1 px-2.5 text-[13px] font-medium shadow-sm"
          >
            <PlusIcon className="size-3.5" aria-hidden="true" />
            <span>Tạo đoàn</span>
          </Button>
        </div>
      </CardHeader>

      {isLoading ? (
        <div
          className="dym-roster-campaign-list"
          role="status"
          aria-live="polite"
          aria-busy="true"
        >
          <span className="sr-only">
            Đang tải danh sách đoàn khám...
          </span>
          {[0, 1, 2].map((index) => (
            <div
              key={index}
              className="dym-roster-campaign-card pointer-events-none flex flex-col gap-2"
              aria-hidden="true"
            >
              <div className="flex items-center justify-between">
                <Skeleton className="h-5 w-24 rounded-md" />
                <Skeleton className="h-4 w-20" />
              </div>
              <Skeleton className="h-4 w-44" />
              <div className="flex items-center justify-between pt-0.5">
                <Skeleton className="h-3.5 w-24" />
                <Skeleton className="h-4 w-20" />
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="dym-roster-campaign-list">
          {groupCampaignsByCategory(campaigns)
            .filter((group) => group.type === dailyCategory)
            .map((group) => (
              <section
                key={group.type}
                className="flex flex-col gap-2 border-b border-border pb-3 last:border-0"
              >
                <h3 className="flex items-center justify-between px-1 text-sm font-semibold">
                  <span>{group.label}</span>
                </h3>
                <div className="flex flex-col gap-2">
                  {!group.items.length && (
                    <p className="px-1 py-2 text-sm text-muted-foreground">
                      {searchQuery
                        ? 'Không có đoàn phù hợp.'
                        : 'Chưa có đoàn trong ngày này.'}
                    </p>
                  )}
                  {group.items.map((camp) => {
                    const campAssigns = assignments.filter(
                      (a) => a.schedule_id === camp.id,
                    );
                    const campTotal = campAssigns.reduce(
                      (s, a) =>
                        s +
                        Number(a.base_cost_snapshot) +
                        Number(a.allowance_cost),
                      getCountedProvisionalCost(camp, today),
                    );
                    const isSelected = camp.id === selectedCampaignId;

                    return (
                      <button
                        key={camp.id}
                        type="button"
                        data-type={camp.schedule_type}
                        aria-pressed={isSelected}
                        className={cn(
                          'dym-roster-campaign-card',
                          isSelected && 'is-selected',
                        )}
                        onClick={() => onSelect(camp.id)}
                      >
                        <div className="dym-roster-campaign-card-top">
                            <span className="dym-campaign-type-label">
                              {
                                SCHEDULE_TYPE_LABELS[
                                  camp.schedule_type
                                ]
                              }
                            </span>
                          {isSelected && <Badge variant="secondary" className="dym-campaign-current">Đang xem</Badge>}
                        </div>

                        <div className="dym-roster-campaign-company">
                          {camp.company_name}
                        </div>
                        <div className="dym-campaign-list-code dym-roster-tabular">{camp.campaign_code}</div>
                        {camp.schedule_type === 'setup' && (
                          <p className="dym-campaign-reference text-xs">
                            {setupCaption(camp)}
                          </p>
                        )}

                        <div className="dym-roster-campaign-meta">
                          <span className="dym-roster-tabular">
                            {campAssigns.length} người
                          </span>
                          {showCosts && (
                            <strong className="dym-roster-tabular text-[13px]">
                              {formatVndCurrency(campTotal)}
                            </strong>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </section>
            ))}
        </div>
      )}
    </Card>
  );
}
