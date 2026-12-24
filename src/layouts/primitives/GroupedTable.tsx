import { Fragment, useMemo, useState, type ReactNode } from 'react';
import { ChevronDown, ChevronLeft, ChevronRight, Columns3 } from 'lucide-react';
import type { TradeGroupSummary } from '@/layouts/compute/journalLayoutModel';
import { formatSignedMoney, paginateGroups } from '@/layouts/compute/journalLayoutModel';

export type GroupedTableColumn<T> = {
  id: string;
  label: string;
  align?: 'left' | 'right';
  render: (row: T) => ReactNode;
};

type Props<T> = {
  groups: TradeGroupSummary[];
  columns: GroupedTableColumn<T>[];
  visibleColumnIds: string[];
  onVisibleColumnsChange: (ids: string[]) => void;
  rowsOf: (group: TradeGroupSummary) => T[];
  rowKey: (row: T) => string;
  rowTestId?: (row: T) => string | undefined;
  renderExpanded?: (row: T) => ReactNode;
  columnPickerLabel: string;
  tradesLabel: string;
  winrateLabel: string;
  empty: ReactNode;
  pageSizeLabel?: string;
  rowsPerPage?: number;
};

export default function GroupedTable<T>({
  groups,
  columns,
  visibleColumnIds,
  onVisibleColumnsChange,
  rowsOf,
  rowKey,
  rowTestId,
  renderExpanded,
  columnPickerLabel,
  tradesLabel,
  winrateLabel,
  empty,
  pageSizeLabel,
  rowsPerPage = 25,
}: Props<T>) {
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({});
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [pickerOpen, setPickerOpen] = useState(false);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(rowsPerPage);

  const visibleCols = useMemo(
    () => columns.filter((c) => visibleColumnIds.includes(c.id)),
    [columns, visibleColumnIds],
  );

  const paged = useMemo(
    () => paginateGroups(groups, page, pageSize),
    [groups, page, pageSize],
  );

  function toggleCol(id: string) {
    if (visibleColumnIds.includes(id)) {
      if (visibleColumnIds.length <= 1) return;
      onVisibleColumnsChange(visibleColumnIds.filter((x) => x !== id));
    } else {
      onVisibleColumnsChange([...visibleColumnIds, id]);
    }
  }

  if (groups.length === 0 || groups.every((g) => g.trades.length === 0)) {
    return (
      <div
        data-testid="grouped-table"
        className="rounded-xl border border-ink-800 bg-ink-900 p-6 text-center text-sm text-ink-500"
      >
        {empty}
      </div>
    );
  }

  const rangeStart = paged.total === 0 ? 0 : (paged.page - 1) * pageSize + 1;
  const rangeEnd = Math.min(paged.page * pageSize, paged.total);

  return (
    <div data-testid="grouped-table" className="rounded-xl border border-ink-800 bg-ink-900">
      <div className="relative flex justify-end border-b border-ink-800 px-3 py-2">
        <button
          type="button"
          data-testid="journal-column-picker"
          onClick={() => setPickerOpen((v) => !v)}
          className="inline-flex items-center gap-1.5 rounded-lg border border-ink-700 px-2.5 py-1 text-xs text-ink-300 hover:bg-ink-850"
        >
          <Columns3 size={13} />
          {columnPickerLabel}
        </button>
        {pickerOpen ? (
          <div className="absolute right-3 top-10 z-20 max-h-64 w-52 overflow-y-auto rounded-lg border border-ink-700 bg-ink-900 p-2 shadow-xl">
            {columns.map((col) => (
              <label
                key={col.id}
                className="flex items-center gap-2 rounded px-2 py-1 text-xs text-ink-200 hover:bg-ink-850"
              >
                <input
                  type="checkbox"
                  checked={visibleColumnIds.includes(col.id)}
                  onChange={() => toggleCol(col.id)}
                />
                {col.label}
              </label>
            ))}
          </div>
        ) : null}
      </div>

      {paged.groups.map((group) => {
        const open = openGroups[group.id] !== false;
        const rows = rowsOf(group);
        return (
          <section key={group.id} className="border-b border-ink-800 last:border-b-0">
            <button
              type="button"
              data-testid={`journal-group-${group.id}`}
              onClick={() => setOpenGroups((s) => ({ ...s, [group.id]: !open }))}
              className="flex w-full flex-wrap items-center justify-between gap-2 px-3 py-2.5 text-left hover:bg-ink-850"
            >
              <span className="inline-flex items-center gap-2 text-sm font-medium text-ink-100">
                <ChevronDown size={14} className={`transition ${open ? '' : '-rotate-90'}`} />
                {group.title || '—'}
                <span className="text-xs font-normal text-ink-500">
                  {tradesLabel}: {group.count}
                </span>
              </span>
              <span className="flex flex-wrap items-center gap-3 text-xs text-ink-400">
                <span>
                  {winrateLabel}: {group.winrate.toFixed(1)}%
                </span>
                <span className={group.pnl >= 0 ? 'text-success' : 'text-danger'}>
                  {formatSignedMoney(group.pnl)}
                </span>
              </span>
            </button>
            {open ? (
              <div className="overflow-x-auto">
                <table className="min-w-full text-left text-xs">
                  <thead>
                    <tr className="border-y border-ink-850 text-[10px] uppercase tracking-wide text-ink-500">
                      {visibleCols.map((col) => (
                        <th
                          key={col.id}
                          className={`px-3 py-2 font-medium ${col.align === 'right' ? 'text-right' : ''}`}
                        >
                          {col.label}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((row) => {
                      const key = rowKey(row);
                      const isOpen = Boolean(expanded[key]);
                      return (
                        <Fragment key={key}>
                          <tr
                            data-testid={rowTestId?.(row)}
                            onClick={() => setExpanded((s) => ({ ...s, [key]: !s[key] }))}
                            className="cursor-pointer border-b border-ink-850 hover:bg-ink-850"
                          >
                            {visibleCols.map((col) => (
                              <td
                                key={col.id}
                                className={`whitespace-nowrap px-3 py-2 text-ink-200 ${col.align === 'right' ? 'text-right' : ''}`}
                              >
                                {col.render(row)}
                              </td>
                            ))}
                          </tr>
                          {isOpen && renderExpanded ? (
                            <tr className="border-b border-ink-850 bg-ink-950/60">
                              <td colSpan={Math.max(1, visibleCols.length)} className="px-3 py-3">
                                {renderExpanded(row)}
                              </td>
                            </tr>
                          ) : null}
                        </Fragment>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : null}
          </section>
        );
      })}

      <div
        data-testid="grouped-table-footer"
        className="flex flex-wrap items-center justify-between gap-3 border-t border-ink-800 px-3 py-2.5"
      >
        <span className="text-xs text-ink-500">
          {rangeStart}–{rangeEnd} / {paged.total}
        </span>
        <div className="flex flex-wrap items-center gap-2">
          {pageSizeLabel ? (
            <label className="flex items-center gap-1 text-xs text-ink-500">
              {pageSizeLabel}
              <select
                data-testid="journal-page-size"
                value={pageSize}
                onChange={(e) => {
                  setPageSize(Number(e.target.value));
                  setPage(1);
                }}
                className="rounded border border-ink-700 bg-ink-900 px-1.5 py-0.5 text-ink-200"
              >
                {[10, 25, 50].map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </select>
            </label>
          ) : null}
          <button
            type="button"
            disabled={paged.page <= 1}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            className="rounded p-1 text-ink-400 hover:bg-ink-800 disabled:opacity-40"
          >
            <ChevronLeft size={14} />
          </button>
          <span className="text-xs text-ink-400">
            {paged.page} / {paged.pageCount}
          </span>
          <button
            type="button"
            disabled={paged.page >= paged.pageCount}
            onClick={() => setPage((p) => p + 1)}
            className="rounded p-1 text-ink-400 hover:bg-ink-800 disabled:opacity-40"
          >
            <ChevronRight size={14} />
          </button>
        </div>
      </div>
    </div>
  );
}
