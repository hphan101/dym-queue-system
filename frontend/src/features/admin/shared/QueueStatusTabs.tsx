import { Badge } from '@/components/ui/badge';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import type { QueueStatus } from '../reception/queueConstants';

export type QueueStatusFilter = QueueStatus | 'all';

const tabs = [
  { value: 'all', label: 'Tất cả', dot: '' },
  { value: 'waiting', label: 'Chờ gọi', dot: 'bg-amber-500' },
  { value: 'called', label: 'Đã gọi', dot: 'bg-emerald-500' },
] as const;

export function QueueStatusTabs({ value, onValueChange, counts, label }: {
  value: QueueStatusFilter;
  onValueChange: (status: QueueStatusFilter) => void;
  counts: Record<QueueStatusFilter, number>;
  label: string;
}) {
  return (
    <Tabs value={value} onValueChange={(status) => onValueChange(status as QueueStatusFilter)}>
      <TabsList aria-label={label} className="h-9 bg-muted p-1">
        {tabs.map((tab) => (
          <TabsTrigger key={tab.value} value={tab.value} className="h-7 gap-1.5 px-3 text-xs font-medium">
            {tab.dot && <span className={`size-1.5 rounded-full ${tab.dot}`} aria-hidden="true" />}
            <span>{tab.label}</span>
            <Badge
              variant="secondary"
              className="h-5 min-w-5 justify-center rounded-full bg-foreground/[0.06] px-1.5 text-[11px] font-semibold tabular-nums text-muted-foreground shadow-none group-data-[state=active]:bg-muted group-data-[state=active]:text-foreground"
            >
              {counts[tab.value]}
            </Badge>
          </TabsTrigger>
        ))}
      </TabsList>
    </Tabs>
  );
}
