import { useRef, useState } from 'react';
import { Button, Popover, Pressable } from 'arc-frontend/react';
import type { TaskStatus } from '../types/todo';
import {
  TASK_STATUS_OPTIONS,
  canHideColumn,
  formatTaskStatusLabel,
} from '../lib/tasks/taskStatus';

interface BoardColumnVisibilityMenuProps {
  assisted?: boolean;
  hiddenColumns: TaskStatus[];
  onChange: (hidden: TaskStatus[]) => void;
}

export function BoardColumnVisibilityMenu({
  assisted,
  hiddenColumns,
  onChange,
}: BoardColumnVisibilityMenuProps) {
  const triggerRef = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const hiddenSet = new Set(hiddenColumns);

  function toggleColumn(status: TaskStatus) {
    if (hiddenSet.has(status)) {
      onChange(hiddenColumns.filter((item) => item !== status));
      return;
    }
    if (!canHideColumn(status, hiddenColumns)) return;
    onChange([...hiddenColumns, status]);
  }

  const visibleOptions = TASK_STATUS_OPTIONS.filter(({ value }) => !hiddenSet.has(value));
  const hiddenOptions = TASK_STATUS_OPTIONS.filter(({ value }) => hiddenSet.has(value));

  return (
    <div className="board-column-visibility">
      <Button
        ref={triggerRef}
        iconEnd="chevron-down"
        className="board-column-visibility-trigger"
        aria-expanded={open}
        aria-haspopup="menu"
        onClick={() => setOpen((current) => !current)}
      >
        Columns
        {hiddenColumns.length > 0 && (
          <span className="board-column-visibility-badge" aria-hidden="true">
            {hiddenColumns.length}
          </span>
        )}
      </Button>

      {open && (
        <Popover
          role="menu"
          label="Board column visibility"
          anchor={triggerRef}
          onClose={() => setOpen(false)}
          className="board-column-visibility-panel"
        >
          <p className="arc-menu-group">Visible columns</p>
          <ul className="board-column-visibility-list">
            {visibleOptions.map(({ value }) => {
              const label = formatTaskStatusLabel(value, assisted);
              const hideAllowed = canHideColumn(value, hiddenColumns);
              return (
                <li key={value}>
                  <Pressable
                    role="menuitemcheckbox"
                    className="arc-menu-item"
                    aria-checked
                    disabled={!hideAllowed}
                    title={
                      hideAllowed
                        ? `Hide ${label} column`
                        : 'At least one column must stay visible'
                    }
                    onClick={() => toggleColumn(value)}
                  >
                    <span className="arc-menu-text">{label}</span>
                    <span className="arc-menu-hint">Hide</span>
                  </Pressable>
                </li>
              );
            })}
          </ul>

          {hiddenOptions.length > 0 && (
            <>
              <p className="arc-menu-group">Hidden columns</p>
              <ul className="board-column-visibility-list">
                {hiddenOptions.map(({ value }) => (
                  <li key={value}>
                    <Pressable
                      role="menuitemcheckbox"
                      className="arc-menu-item"
                      aria-checked={false}
                      onClick={() => toggleColumn(value)}
                    >
                      <span className="arc-menu-text">{formatTaskStatusLabel(value, assisted)}</span>
                      <span className="arc-menu-hint">Show</span>
                    </Pressable>
                  </li>
                ))}
              </ul>
            </>
          )}

          {hiddenColumns.length > 0 && (
            <p className="board-column-visibility-hint" role="note">
              Tasks in hidden columns remain in list view and are not deleted.
            </p>
          )}
        </Popover>
      )}
    </div>
  );
}
