import { useEffect, useMemo, useRef, useState } from 'react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { DatePicker } from '@/components/ui/date-picker';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  AUDIT_CATEGORIES, fetchAuditLogs, formatAuditLog,
  type AuditCategory, type AuditLogEntry,
} from './auditLogApi';
import { getTodayInVietnam } from '@/lib/date';
import type { StaffAccount } from './types';

const timeFormat = new Intl.DateTimeFormat('vi-VN', {
  timeZone: 'Asia/Ho_Chi_Minh', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit',
});

const shiftDate = (isoDate: string, days: number) =>
  new Date(Date.parse(`${isoDate}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);

export function AuditLogDialog({ staff, onClose }: { staff: StaffAccount[]; onClose: () => void }) {
  const [category, setCategory] = useState<AuditCategory>('all');
  const [to, setTo] = useState(getTodayInVietnam);
  const [from, setFrom] = useState(() => shiftDate(to, -6));
  const [entries, setEntries] = useState<AuditLogEntry[] | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const staffNames = useMemo(() => new Map(staff.map((account) => [account.userId, account.displayName])), [staff]);
  const filter = useMemo(() => ({ category, from, to }), [category, from, to]);
  const activeFilter = useRef(filter);
  const toErrorMessage = (caught: unknown) => caught instanceof Error ? caught.message : 'Không tải được nhật ký thao tác.';

  useEffect(() => {
    let current = true;
    activeFilter.current = filter;
    setEntries(null);
    setHasMore(false);
    setError(null);
    fetchAuditLogs(filter)
      .then(({ rows, branchCodes, hasMore: more }) => {
        if (!current) return;
        setEntries(rows.map((row) => formatAuditLog(row, staffNames, branchCodes)));
        setHasMore(more);
      })
      .catch((caught: unknown) => {
        if (current) setError(toErrorMessage(caught));
      });
    return () => { current = false; };
  }, [filter, staffNames]);

  const loadMore = async () => {
    const lastId = entries?.at(-1)?.id;
    if (lastId === undefined) return;
    setIsLoadingMore(true);
    setError(null);
    try {
      const { rows, branchCodes, hasMore: more } = await fetchAuditLogs(filter, lastId);
      if (activeFilter.current !== filter) return; // The filter changed while this page loaded.
      setEntries((current) => [...(current ?? []), ...rows.map((row) => formatAuditLog(row, staffNames, branchCodes))]);
      setHasMore(more);
    } catch (caught) {
      setError(toErrorMessage(caught));
    } finally {
      setIsLoadingMore(false);
    }
  };

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent aria-describedby={undefined} className="flex max-h-[85vh] max-w-4xl flex-col gap-3">
        <DialogHeader>
          <DialogTitle>Nhật ký thao tác</DialogTitle>
        </DialogHeader>
        <Tabs value={category} onValueChange={(value) => setCategory(value as AuditCategory)}>
          <TabsList aria-label="Lọc nhật ký theo nhóm thao tác" className="h-9 bg-muted p-1">
            {(Object.keys(AUDIT_CATEGORIES) as AuditCategory[]).map((key) => (
              <TabsTrigger key={key} value={key} className="h-7 px-3 text-xs font-medium">{AUDIT_CATEGORIES[key]}</TabsTrigger>
            ))}
          </TabsList>
        </Tabs>
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="text-muted-foreground">Từ</span>
          <DatePicker value={from} ariaLabel="Từ ngày" onChange={(date) => { setFrom(date); if (date > to) setTo(date); }} />
          <span className="text-muted-foreground">đến</span>
          <DatePicker value={to} ariaLabel="Đến ngày" onChange={(date) => { setTo(date); if (date < from) setFrom(date); }} />
        </div>
        {error && <Alert variant="destructive"><AlertDescription>{error}</AlertDescription></Alert>}
        <div className="min-h-0 flex-1 overflow-auto rounded-md border border-border" aria-busy={entries === null}>
          <table className="w-full text-left text-sm">
            <thead className="sticky top-0 bg-muted text-xs text-muted-foreground">
              <tr>
                <th scope="col" className="px-3 py-2 font-medium">Thời gian</th>
                <th scope="col" className="px-3 py-2 font-medium">Người thực hiện</th>
                <th scope="col" className="px-3 py-2 font-medium">Thao tác</th>
                <th scope="col" className="px-3 py-2 font-medium">Đối tượng</th>
                <th scope="col" className="px-3 py-2 font-medium">Chi nhánh</th>
              </tr>
            </thead>
            <tbody>
              {entries?.map((entry) => (
                <tr key={entry.id} className="border-t border-border">
                  <td className="whitespace-nowrap px-3 py-2 tabular-nums">{timeFormat.format(new Date(entry.createdAt))}</td>
                  <td className="px-3 py-2">{entry.actor}</td>
                  <td className="px-3 py-2">{entry.action}</td>
                  <td className="px-3 py-2">{entry.target}</td>
                  <td className="px-3 py-2">{entry.branch}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {entries === null && !error && <p className="p-4 text-center text-sm text-muted-foreground">Đang tải…</p>}
          {entries?.length === 0 && <p className="p-4 text-center text-sm text-muted-foreground">Không có thao tác nào trong khoảng ngày này.</p>}
          {hasMore && (
            <div className="border-t border-border p-2 text-center">
              <Button type="button" variant="outline" size="sm" disabled={isLoadingMore} onClick={() => void loadMore()}>
                {isLoadingMore ? 'Đang tải…' : 'Tải thêm'}
              </Button>
            </div>
          )}
        </div>
        {entries && <p className="text-xs text-muted-foreground">Đang hiển thị {entries.length} thao tác, mới nhất ở trên.</p>}
      </DialogContent>
    </Dialog>
  );
}
