import type { CSSProperties } from 'react';
import { useDraggable, useDroppable } from '@dnd-kit/core';
import { motion } from 'framer-motion';
import { Badge, Button, Checkbox, Icon, IconButton, Menu, Pressable } from 'arc-frontend/react';
import type { GoalCard, GoalPlace, GoalSystem } from '../../lib/api/goals';
import { placeOf, readiness, SIZE, suggestionText, whereText, type Level } from '../../lib/goals/backlog';
import { kindOf } from '../../lib/goals/kinds';
import { useMotionTransition } from '../../lib/motion/useMotionTransition';

export type Step = 'up' | 'down' | 'top';

export interface RowActions {
  pick: (id: string, range: boolean) => void;
  open: (goal: GoalCard) => void;
  place: (ids: string[], place: GoalPlace) => void;
  accept: (ids: string[]) => void;
  plan: (ids: string[]) => void;
  /** Next only: one step up or down, or to the top. `quiet` when the handle did it. */
  move: (goal: GoalCard, step: Step, quiet?: boolean) => void;
}

interface BacklogRowProps {
  goal: GoalCard;
  level: Level;
  systems: GoalSystem[];
  color: string;
  picked: boolean;
  actions: RowActions;
  /** Next only: its number, how many there are, and where a dragged row would land. */
  at?: number;
  total?: number;
  drop?: 'before' | 'after';
  draggable?: boolean;
}

export function BacklogRow({ goal, level, systems, color, picked, actions, at, total, drop, draggable }: BacklogRowProps) {
  const { base, fast, reducedMotion } = useMotionTransition();
  const place = placeOf(goal);
  const next = place === 'next';
  const drag = useDraggable({ id: goal.id, disabled: !next || !draggable });
  const over = useDroppable({ id: goal.id, disabled: !next || !draggable });
  const id = goal.displayId.replace(/^#/, '');
  const suggestion = place === 'new' ? goal.suggestion : null;
  const where = whereText(goal, level, systems);
  const kind = kindOf(goal.kind);

  const to = (value: GoalPlace, label: string) =>
    place === value
      ? []
      : [
          {
            label,
            icon: value === 'dropped' ? ('trash' as const) : value === 'next' ? ('arrow-up' as const) : ('clock' as const),
            onSelect: () => actions.place([goal.id], value),
          },
        ];
  const places = [...to('next', 'Next'), ...to('later', 'Later'), ...to('dropped', 'Drop')];
  const menu = [
    { label: 'Plan it', icon: 'chat' as const, onSelect: () => actions.plan([goal.id]) },
    // Small with a finish line goes straight to Ready.
    ...(goal.size === 'small' && goal.lines.total
      ? [{ label: 'Ready to start', icon: 'play' as const, onSelect: () => actions.plan([goal.id]) }]
      : []),
    ...(next
      ? [
          { label: 'Move up', icon: 'chevron-up' as const, disabled: at === 1, onSelect: () => actions.move(goal, 'up') },
          { label: 'Move down', icon: 'chevron-down' as const, disabled: at === total, onSelect: () => actions.move(goal, 'down') },
          { label: 'Move to top', icon: 'arrow-up' as const, disabled: at === 1, onSelect: () => actions.move(goal, 'top') },
        ]
      : []),
    ...places,
  ];

  return (
    <motion.li
      className="backlog-item"
      data-item={goal.id}
      layout={reducedMotion ? false : 'position'}
      initial={{ opacity: 0, x: reducedMotion ? 0 : -12 }}
      animate={{ opacity: 1, x: 0 }}
      exit={{ opacity: 0, x: reducedMotion ? 0 : 32 }}
      transition={base}
    >
      <div
        ref={(element) => {
          drag.setNodeRef(element);
          over.setNodeRef(element);
        }}
        className="backlog-row"
        style={{ '--entity-accent': color } as CSSProperties}
        data-place={place}
        data-picked={picked || undefined}
        data-dragged={drag.isDragging || undefined}
        data-drop={drop}
      >
        <Checkbox
          className="backlog-check"
          label={`Pick ${id} ${goal.title}`}
          hideLabel
          checked={picked}
          onChange={(event) => actions.pick(goal.id, (event.nativeEvent as MouseEvent).shiftKey)}
        />
        <span className="backlog-lead">
          {next ? (
            <span className="backlog-num">
              <span>{at}</span>
              {draggable ? (
                <IconButton
                  icon="grip"
                  size="sm"
                  variant="quiet"
                  className="backlog-handle"
                  title="Drag, or use the arrow keys"
                  label={`Move ${id}, ${at} of ${total}. Use the up and down arrow keys`}
                  {...drag.listeners}
                  onKeyDown={(event) => {
                    if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
                    event.preventDefault();
                    actions.move(goal, event.key === 'ArrowUp' ? 'up' : 'down', true);
                  }}
                />
              ) : null}
            </span>
          ) : null}
          <span className="backlog-text">
            <span className="backlog-name">
              {kind ? (
                <span className="backlog-kind" data-kind={kind.value} title={kind.label}>
                  <Icon name={kind.icon} label={kind.label} />
                </span>
              ) : null}
              <Pressable className="backlog-title" title={goal.title} onClick={() => actions.open(goal)}>
                <span>{goal.title}</span>
              </Pressable>
            </span>
            {place === 'new' ? <span className="backlog-why">{suggestion ? suggestion.why : 'Not sorted yet'}</span> : null}
          </span>
        </span>
        <span className="backlog-meta">
          <span className="backlog-where" title={where || undefined}>
            {where}
          </span>
          {place === 'new' ? (
            <span className="backlog-note backlog-says">
              <motion.strong key={String(!!suggestion)} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={fast}>
                {suggestion ? suggestionText(suggestion) : ''}
              </motion.strong>
              <span className="backlog-answer">
                {suggestion ? (
                  <Button
                    size="sm"
                    className="backlog-accept"
                    aria-label={`Accept for ${id}: ${suggestionText(suggestion)}`}
                    onClick={() => actions.accept([goal.id])}
                  >
                    Accept
                  </Button>
                ) : null}
                <Menu
                  label={`Change ${id}`}
                  items={places}
                  trigger={(props) => (
                    <Button size="sm" variant="quiet" iconEnd="chevron-down" {...props}>
                      Change
                    </Button>
                  )}
                />
              </span>
            </span>
          ) : (
            <span className="backlog-note">{readiness(goal)}</span>
          )}
          <span className="backlog-size">{place !== 'new' && goal.size ? <Badge>{SIZE[goal.size]}</Badge> : null}</span>
          <span className="backlog-from" title={goal.addedBy === 'ai' ? 'Added by the AI' : undefined}>
            {goal.addedBy === 'ai' ? 'AI' : ''}
          </span>
          <span className="backlog-id">{id}</span>
        </span>
        <Menu className="backlog-menu" label={`Actions for ${id}`} icon="more-vertical" size="sm" variant="quiet" align="end" items={menu} />
      </div>
    </motion.li>
  );
}
