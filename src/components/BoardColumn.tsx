import { useDroppable } from '@dnd-kit/core';
import { motion } from 'framer-motion';
import type { KeyboardEvent as ReactKeyboardEvent, ReactNode } from 'react';
import { getColumnDroppableId } from '../lib/board/useTaskBoardDnd';
import { useMotionTransition } from '../lib/motion/useMotionTransition';
import { IconButton } from 'arc-frontend/react';

interface BoardColumnProps {
  /** A task status, or any other key that is unique among the drop targets. */
  status: string;
  title: string;
  taskCount: number;
  isDropTarget: boolean;
  isFocused: boolean;
  isCompact: boolean;
  canHideColumn?: boolean;
  focusEnabled?: boolean;
  onFocus?: () => void;
  onToggleVisibility?: () => void;
  /** What the count counts, for screen readers. */
  noun?: string;
  droppable?: boolean;
  /** At the end of the header, such as "Pick all". */
  action?: ReactNode;
  children: ReactNode;
}

export function BoardColumn({
  status,
  title,
  taskCount,
  isDropTarget,
  isFocused,
  isCompact,
  canHideColumn = true,
  focusEnabled = true,
  onFocus,
  onToggleVisibility,
  noun = 'tasks',
  droppable = true,
  action,
  children,
}: BoardColumnProps) {
  const { base } = useMotionTransition();
  const { setNodeRef, isOver } = useDroppable({
    id: getColumnDroppableId(status),
    disabled: !droppable,
  });

  const highlighted = isDropTarget || isOver;
  const isEmpty = taskCount === 0;
  const hideBlocked = !canHideColumn;

  function handleKeyDown(event: ReactKeyboardEvent<HTMLElement>) {
    if (!focusEnabled) {
      return;
    }
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      onFocus?.();
    }
  }

  function handleToggleVisibility(event: React.MouseEvent<HTMLButtonElement>) {
    event.stopPropagation();
    if (hideBlocked) return;
    onToggleVisibility?.();
  }

  return (
    <motion.section
      ref={setNodeRef}
      className={`board-column${isFocused ? ' is-focused' : ''}${isCompact ? ' is-compact' : ''}${isEmpty ? ' is-empty' : ''}${highlighted ? ' is-drop-target' : ''}`}
      tabIndex={focusEnabled ? 0 : undefined}
      role={focusEnabled ? 'button' : undefined}
      aria-pressed={focusEnabled ? isFocused : undefined}
      aria-label={`${title} column, ${taskCount} ${noun}`}
      onClick={focusEnabled ? onFocus : undefined}
      onKeyDown={handleKeyDown}
      animate={{ scale: highlighted ? 1.008 : 1 }}
      transition={base}
    >
      <motion.div
        className="board-column-drop-highlight"
        aria-hidden="true"
        initial={false}
        animate={{ opacity: highlighted ? 1 : 0 }}
        transition={base}
      />

      <motion.div
        className="board-column-drop-accent"
        aria-hidden="true"
        initial={false}
        animate={{
          opacity: highlighted ? 1 : 0,
          scaleX: highlighted ? 1 : 0.55,
        }}
        transition={base}
      />

      <header className="board-column-header">
        <div className="board-column-header-main">
          <h2>{title}</h2>
          <span className="count-badge">{taskCount}</span>
        </div>
        {action}
        {onToggleVisibility && (
          <IconButton
            icon="eye"
            label={`Hide ${title} column`}
            variant="quiet"
            size="xs"
            className="board-column-visibility-toggle"
            disabled={hideBlocked}
            title={
              hideBlocked
                ? 'At least one column must stay visible'
                : `Hide ${title}`
            }
            onClick={handleToggleVisibility}
          />
        )}
      </header>
      <div className="board-column-body">{children}</div>
    </motion.section>
  );
}
