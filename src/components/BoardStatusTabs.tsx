import { verificationEnabled } from '../lib/verification';
import { Pressable } from 'arc-frontend/react';
import type { TaskStatus } from '../types/todo';
import type { StatusColumn } from '../lib/tasks/taskStatus';

interface BoardStatusTabsProps {
  columns: StatusColumn[];
  activeStatus: TaskStatus;
  counts: Partial<Record<TaskStatus, number>>;
  onChange: (status: TaskStatus) => void;
}

export function BoardStatusTabs({
  columns,
  activeStatus,
  counts,
  onChange,
}: BoardStatusTabsProps) {
  const rehearsal = verificationEnabled();
  return (
    <div className="board-status-tabs" data-rehearsal={rehearsal || undefined} role="tablist" aria-label="Task status">
      {columns.map((column, index) => {
        const selected = column.status === activeStatus;
        const count = counts[column.status] ?? 0;
        return (
          <Pressable
            key={column.status}
            role="tab"
            aria-selected={selected}
            tabIndex={rehearsal ? (selected ? 0 : -1) : undefined}
            onKeyDown={!rehearsal ? undefined : event => {
              const next = event.key === 'Home' ? 0 : event.key === 'End' ? columns.length - 1 :
                event.key === 'ArrowRight' ? (index + 1) % columns.length :
                event.key === 'ArrowLeft' ? (index + columns.length - 1) % columns.length : -1;
              if (next < 0) return;
              event.preventDefault();
              event.currentTarget.parentElement?.querySelectorAll<HTMLElement>('[role="tab"]')[next]?.focus();
              onChange(columns[next].status);
            }}
            aria-label={`${column.label}, ${count} tasks`}
            className={`board-status-tab${selected ? ' is-active' : ''}`}
            onClick={() => onChange(column.status)}
          >
            <span className="board-status-tab-label">{column.label}</span>
          </Pressable>
        );
      })}
    </div>
  );
}
