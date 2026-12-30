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
  return (
    <div className="board-status-tabs" role="tablist" aria-label="Task status">
      {columns.map((column, index) => {
        const selected = column.status === activeStatus;
        const count = counts[column.status] ?? 0;
        return (
          <Pressable
            key={column.status}
            role="tab"
            aria-selected={selected}
            tabIndex={selected ? 0 : -1}
            onKeyDown={event => {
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
