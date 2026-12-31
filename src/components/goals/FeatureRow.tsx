import type { ReactNode } from 'react';
import { useDroppable } from '@dnd-kit/core';
import { AnimatePresence, motion } from 'framer-motion';
import { Badge, Button, IconButton } from 'arc-frontend/react';
import type { GoalStage } from '../../lib/api/goals';
import { COLUMN_DROPPABLE_PREFIX } from '../../lib/board/columnCollisionDetection';
import { BOARD_STAGES, type BoardRow } from '../../lib/goals/model';
import { useMotionTransition } from '../../lib/motion/useMotionTransition';

function Cell({ id, stage, label, droppable, children }: { id: string; stage: string; label: string; droppable: boolean; children: ReactNode }) {
  const { setNodeRef, isOver } = useDroppable({ id, disabled: !droppable });
  const { base } = useMotionTransition();
  return (
    <section ref={setNodeRef} className="goal-cell" data-stage={stage} aria-label={label}>
      <motion.div
        className="board-column-drop-highlight"
        aria-hidden="true"
        initial={false}
        animate={{ opacity: isOver ? 1 : 0 }}
        transition={base}
      />
      {children}
    </section>
  );
}

interface FeatureRowProps {
  row: BoardRow;
  open: boolean;
  onToggle: () => void;
  /** Cells that take the dragged card: only those of its own row, since a drag changes the stage only. */
  droppable: (stage: GoalStage) => boolean;
  renderCell: (stage: GoalStage) => ReactNode;
  onStart?: (ids: string[]) => void;
  /** The phone shows the cells of one stage only. */
  only?: GoalStage;
}

export function FeatureRow({ row, open, onToggle, droppable, renderCell, onStart, only }: FeatureRowProps) {
  const { base } = useMotionTransition();
  const name = row.feature?.name ?? 'Not placed yet';
  const goals = Object.values(row.cells).flat();
  const needs = goals.filter((goal) => goal.need).length;
  const ready = row.cells.ready.filter((goal) => goal.canStart).map((goal) => goal.id);
  return (
    <section className="goal-row" aria-label={name}>
      <header className="goal-row-head">
        <IconButton
          icon={open ? 'chevron-down' : 'chevron-right'}
          label={`${open ? 'Fold' : 'Open'} ${name}`}
          variant="quiet"
          size="sm"
          aria-expanded={open}
          onClick={onToggle}
        />
        <h3>{name}</h3>
        {row.shared ? <span className="goal-row-soft">Every feature builds on this</span> : null}
        <span className="goal-row-soft">
          {row.cells.done.length} of {goals.length} done
        </span>
        {needs ? (
          <Badge tone="attention">
            {needs} {needs === 1 ? 'needs' : 'need'} you
          </Badge>
        ) : null}
        {onStart && ready.length ? (
          <Button size="sm" variant="quiet" icon="play" aria-label={`Start ${name}`} onClick={() => onStart(ready)}>
            Start
          </Button>
        ) : null}
      </header>
      <AnimatePresence initial={false}>
        {open ? (
          <motion.div
            key="cells"
            initial={{ height: 0, opacity: 0, overflow: 'hidden' }}
            // Visible once open, so a card that travels out of the row is not cut.
            animate={{ height: 'auto', opacity: 1, transitionEnd: { overflow: 'visible' } }}
            exit={{ height: 0, opacity: 0, overflow: 'hidden' }}
            transition={base}
          >
            <div className="goals-columns goal-row-cells">
              {BOARD_STAGES.filter((stage) => !only || stage.id === only).map((stage) => (
                <Cell
                  key={stage.id}
                  stage={stage.label}
                  id={`${COLUMN_DROPPABLE_PREFIX}${stage.id}:${row.feature?.id ?? 'loose'}`}
                  label={`${stage.label}, ${name}`}
                  droppable={droppable(stage.id)}
                >
                  {renderCell(stage.id)}
                </Cell>
              ))}
            </div>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </section>
  );
}
