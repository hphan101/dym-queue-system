import { Pencil } from 'lucide-react';
import { memo, useEffect, useMemo, useRef, type FC } from 'react';
import { Checkbox } from '@/components/ui/checkbox';
import { PermissionButton as Button } from '@/features/admin/shared/PermissionButton';
import { formatQueueNumber } from '../../../lib/queueNumber';
import { usePrintStatus, type getPrintStatusDisplay } from './usePrintStatus';
import type { RegistrationDetails } from './types';
import { getTT25PrintCopies, PREGNANCY_STATUS_LABELS } from '../../registration/tt25Types';
import { getCheckupReasonLabel } from '../../registration/tt25Constants';
import { getRegistrationCheckupReason } from './buildPrintData';
import {
  calculateAge,
  formatBirthDate,
  formatFullAddress,
  formatPhone,
  formatRegistrationTime,
  getRegistrationDisplayState,
} from '../shared/adminFormatters';
import { HighlightText } from '../shared/HighlightText';
import { ReceptionNoteCell } from './ReceptionNoteCell';

export interface RegistrationsTableProps {
  rows: RegistrationDetails[];
  searchQuery?: string;
  onSelectRow: (row: RegistrationDetails) => void;
  onPrintRow: (row: RegistrationDetails) => void;
  onPrintConsentRow?: (row: RegistrationDetails) => void;
  onChangeReason: (row: RegistrationDetails) => void;
  checkedIds?: Set<string>;
  onToggleChecked?: (ids: string[], checked: boolean) => void;
  onNoteSaved: (id: string, note: string) => void;
  onRefreshNote: (id: string) => Promise<string>;
  lockedNoteIds?: ReadonlySet<string>;
  onNoteLocksChanged?: () => void;
  onNoteEditingChange?: (id: string, editing: boolean) => void;
  isActiveTab?: boolean;
}

interface RowActions {
  select: (row: RegistrationDetails) => void;
  print: (row: RegistrationDetails) => void;
  printConsent: (row: RegistrationDetails) => void;
  changeReason: (row: RegistrationDetails) => void;
  toggle: (id: string, index: number, checked: boolean, shiftKey: boolean) => void;
  noteSaved: (id: string, note: string) => void;
  refreshNote: (id: string) => Promise<string>;
  noteLocksChanged: () => void;
  noteEditingChange: (id: string, editing: boolean) => void;
}

// Memoized so ticking one checkbox re-renders one row instead of the whole day's table.
const RegistrationTableRow = memo(function RegistrationTableRow({
  row, index, isSelectable, checked, searchQuery, printStatus, locked, active, canPrintConsent, actions,
}: {
  row: RegistrationDetails;
  index: number;
  isSelectable: boolean;
  checked: boolean;
  searchQuery?: string;
  printStatus: ReturnType<typeof getPrintStatusDisplay>;
  locked: boolean;
  active?: boolean;
  canPrintConsent: boolean;
  actions: RowActions;
}) {
  const displayState = getRegistrationDisplayState(
    row.state,
    row.first_called_at,
  );
  const age = calculateAge(row.birth_date);
  const checkupReason = getRegistrationCheckupReason(row);
  const reasonLabel = getCheckupReasonLabel(checkupReason);
  const tt25Copies = getTT25PrintCopies({ checkupReason });
  const isPregnant = row.gender === 'Nữ' && row.tt25_data?.pregnancyStatus === 'pregnant';

  return (
    <tr data-selected={checked} data-pregnant={isPregnant || undefined}>
      {isSelectable && (
        <td className="w-10">
          <input
            type="checkbox"
            className="size-4 align-middle accent-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring"
            checked={checked}
            onChange={(event) => {
                        const { nativeEvent } = event;
                        actions.toggle(row.id, index, event.currentTarget.checked, 'shiftKey' in nativeEvent && nativeEvent.shiftKey === true);
                      }}
            aria-label={`Chọn hồ sơ ${row.full_name}`}
          />
        </td>
      )}
      {/* Ticket & Time */}
      <td className="col-ticket">
        <div className="inline-flex flex-col items-center gap-1">
          <span className="dym-ticket-tag" data-parity={row.queue_number % 2 === 0 ? 'even' : 'odd'}>
            <HighlightText
              text={formatQueueNumber(row.queue_number)}
              query={searchQuery}
            />
          </span>
          <div className="dym-time-cell">
            <span>{formatRegistrationTime(row.registered_at, false)}</span>
          </div>
        </div>
      </td>

      {/* Patient Info */}
      <td>
        <div className="dym-patient-block">
          <div className="flex items-center gap-2">
            <strong className="dym-patient-name whitespace-nowrap uppercase">
              <HighlightText
                text={row.full_name}
                query={searchQuery}
              />
            </strong>
            <span
              className={`inline-flex items-center text-[11px] font-bold px-1.5 py-0.5 rounded shrink-0 ${
                row.gender === 'Nữ'
                  ? 'bg-rose-100 text-rose-700 border border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-900'
                  : 'bg-blue-100 text-blue-700 border border-blue-200 dark:bg-blue-950/40 dark:text-blue-300 dark:border-blue-900'
              }`}
            >
              {isPregnant ? `${row.gender} · ${PREGNANCY_STATUS_LABELS.pregnant.vi}` : row.gender}
            </span>
          </div>
          <div className="dym-patient-meta">
            {age !== null && <span>{age} tuổi</span>}
            {row.birth_date && (
              <span>({formatBirthDate(row.birth_date)})</span>
            )}
          </div>
        </div>
      </td>

      <td className="w-44 min-w-44 max-w-44">
        <ReceptionNoteCell
          id={row.id}
          name={row.full_name}
          value={row.reception_note ?? ''}
          locked={locked}
          active={active}
          onLocksChanged={actions.noteLocksChanged}
          onEditingChange={actions.noteEditingChange}
          onSaved={(note) => actions.noteSaved(row.id, note)}
          onRefreshNote={() => actions.refreshNote(row.id)}
        />
      </td>

      <td>
        <Button permissionAction="update" permissionModule="registrations"
          type="button"
          variant="ghost"
          size="sm"
          className="-ml-2 h-9 px-2 text-sm"
          onClick={() => actions.changeReason(row)}
          title={checkupReason}
          aria-label={`Đổi hình thức khám của ${row.full_name}, hiện là ${reasonLabel}`}
        >
          {reasonLabel}
          <Pencil className="text-muted-foreground" aria-hidden="true" />
        </Button>
      </td>

      {/* Contact & ID */}
      <td>
        <div className="flex flex-col gap-0.5">
          <span className="dym-contact-phone">
            <HighlightText
              text={formatPhone(row.phone_number)}
              query={searchQuery}
            />
          </span>
          <span className="dym-contact-id">
            {row.identity_document ? (
              <HighlightText
                text={row.identity_document}
                query={searchQuery}
              />
            ) : (
              '—'
            )}
          </span>
        </div>
      </td>

      {/* Company & Location */}
      <td>
        <div className="flex flex-col gap-0.5 max-w-[280px]">
          {row.company_name &&
            row.company_name !== '—' &&
            row.company_name !== 'Khách vãng lai' && (
              <span
                className="dym-company-name truncate"
                title={row.company_name}
              >
                {row.company_name}
              </span>
            )}
          <span
            className="dym-address-line line-clamp-2"
            title={formatFullAddress(
              row.address_detail,
              row.ward,
              row.province,
            )}
          >
            {formatFullAddress(row.address_detail, row.ward, row.province)}
          </span>
        </div>
      </td>

      {/* Status */}
      <td>
        <span className={`dym-status-badge ${displayState.cls}`}>
          <span className="dym-status-indicator-dot" />
          {displayState.label}
        </span>
      </td>

      {/* Print Status */}
      <td>
        <span
          title={printStatus.title}
          className={`dym-status-badge ${printStatus.cls}`}
        >
          <span className="dym-status-indicator-dot" />
          {printStatus.label}
        </span>
      </td>

      {/* Action Button */}
      <td className="text-right">
        <div className="dym-table-actions-group">
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-8 bg-card px-3 text-xs"
            onClick={() => actions.select(row)}
            title="Xem hồ sơ chi tiết"
          >
            Chi tiết
          </Button>
          {canPrintConsent && (
            <Button permissionAction="view" permissionModule="printing"
              type="button"
              variant="outline"
              size="sm"
              className="h-8 bg-card px-3 text-xs"
              onClick={() => actions.printConsent(row)}
              title="In phiếu Đồng thuận khám sức khỏe"
            >
              In Đồng thuận · 1 bộ
            </Button>
          )}
          <Button permissionAction="view" permissionModule="printing"
            type="button"
            variant="outline"
            size="sm"
            className="h-8 bg-card px-3 text-xs"
            onClick={() => actions.print(row)}
            title="In phiếu khám sức khỏe TT25"
          >
            In TT25 · {tt25Copies} bộ
          </Button>
        </div>
      </td>
    </tr>
  );
});

export const RegistrationsTable: FC<RegistrationsTableProps> = ({
  rows,
  searchQuery,
  onSelectRow,
  onPrintRow,
  onPrintConsentRow,
  onChangeReason,
  checkedIds,
  onToggleChecked,
  onNoteSaved,
  onRefreshNote,
  lockedNoteIds,
  onNoteLocksChanged,
  onNoteEditingChange,
  isActiveTab,
}) => {
  const { getStatus } = usePrintStatus();
  const selectionAnchor = useRef<string | null>(null);
  const isSelectable = Boolean(checkedIds && onToggleChecked);
  const allChecked =
    isSelectable && rows.length > 0 && rows.every((r) => checkedIds!.has(r.id));
  const someChecked = isSelectable && rows.some((r) => checkedIds!.has(r.id));

  // The page passes new callbacks on every render; rows read the latest ones through this ref.
  const latest = useRef({ rows, checkedIds, onSelectRow, onPrintRow, onPrintConsentRow, onChangeReason, onToggleChecked, onNoteSaved, onRefreshNote, onNoteLocksChanged, onNoteEditingChange });
  useEffect(() => {
    latest.current = { rows, checkedIds, onSelectRow, onPrintRow, onPrintConsentRow, onChangeReason, onToggleChecked, onNoteSaved, onRefreshNote, onNoteLocksChanged, onNoteEditingChange };
  });
  const actions = useMemo<RowActions>(() => ({
    select: (row) => latest.current.onSelectRow(row),
    print: (row) => latest.current.onPrintRow(row),
    printConsent: (row) => latest.current.onPrintConsentRow?.(row),
    changeReason: (row) => latest.current.onChangeReason(row),
    toggle: (id, index, checked, shiftKey) => {
      const { rows: currentRows, checkedIds: currentChecked, onToggleChecked: toggle } = latest.current;
      if (!toggle) return;
      const anchor = selectionAnchor.current;
      if (shiftKey && anchor && currentChecked?.has(anchor)) {
        const anchorIndex = currentRows.findIndex((entry) => entry.id === anchor);
        if (anchorIndex >= 0) {
          const range = currentRows.slice(Math.min(anchorIndex, index), Math.max(anchorIndex, index) + 1);
          toggle(range.map((entry) => entry.id), true);
          return;
        }
      }
      selectionAnchor.current = checked ? id : null;
      toggle([id], checked);
    },
    noteSaved: (id, note) => latest.current.onNoteSaved(id, note),
    refreshNote: (id) => latest.current.onRefreshNote(id),
    noteLocksChanged: () => latest.current.onNoteLocksChanged?.(),
    noteEditingChange: (id, editing) => latest.current.onNoteEditingChange?.(id, editing),
  }), []);

  return (
    <div className="dym-table-scroller">
      <table className="dym-table-precision">
        <thead>
          <tr>
            {isSelectable && (
              <th scope="col" className="w-10">
                <Checkbox
                  checked={allChecked ? true : someChecked ? 'indeterminate' : false}
                  disabled={rows.length === 0}
                  onCheckedChange={(checked) => {
                    selectionAnchor.current = null;
                    onToggleChecked!(rows.map((r) => r.id), checked === true);
                  }}
                  aria-label="Chọn tất cả hồ sơ trong danh sách"
                />
              </th>
            )}
            <th scope="col">Số phiếu & giờ</th>
            <th scope="col">Tên khách hàng</th>
            <th scope="col">Ghi chú</th>
            <th scope="col">Hình thức khám</th>
            <th scope="col">SĐT & CCCD</th>
            <th scope="col">Đơn vị & địa chỉ</th>
            <th scope="col">Trạng thái</th>
            <th scope="col">Trạng thái in</th>
            <th scope="col" className="text-right">Hồ sơ</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row, index) => (
            <RegistrationTableRow
              key={row.id}
              row={row}
              index={index}
              isSelectable={isSelectable}
              checked={checkedIds?.has(row.id) ?? false}
              searchQuery={searchQuery}
              printStatus={getStatus(row.id, row.tt25_data)}
              locked={lockedNoteIds?.has(row.id) ?? false}
              active={isActiveTab}
              canPrintConsent={Boolean(onPrintConsentRow)}
              actions={actions}
            />
          ))}
        </tbody>
      </table>
    </div>
  );
};
