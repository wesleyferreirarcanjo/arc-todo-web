import type { ReactNode } from 'react';

export type AnalyticsColumn<T> = {
  id: string;
  header: string;
  cell: (row: T) => ReactNode;
  /** Cell modifier from the table-row primitive: `is-primary` or `is-numeric`. */
  cellClassName?: string;
};

export function AnalyticsTable<T>({
  rows,
  rowKey,
  columns,
  onRowClick,
  selectedKey,
}: {
  rows: T[];
  rowKey: (row: T) => string;
  columns: AnalyticsColumn<T>[];
  onRowClick?: (row: T) => void;
  selectedKey?: string | null;
}) {
  return (
    <div className="data-table-wrap">
      <table className="data-table">
        <thead>
          <tr>
            {columns.map((column) => (
              <th key={column.id} scope="col">
                {column.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => {
            const key = rowKey(row);
            const rowClass = [
              onRowClick ? 'is-interactive' : '',
              key === selectedKey ? 'is-selected' : '',
            ]
              .filter(Boolean)
              .join(' ');
            return (
              <tr
                key={key}
                className={rowClass || undefined}
                onClick={onRowClick ? () => onRowClick(row) : undefined}
              >
                {columns.map((column) => (
                  <td key={column.id} className={column.cellClassName}>
                    {column.cell(row)}
                  </td>
                ))}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
