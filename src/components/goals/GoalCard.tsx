import type { CSSProperties, SyntheticEvent } from 'react';
import { useDraggable } from '@dnd-kit/core';
import { motion } from 'framer-motion';
import { useNavigate } from 'react-router-dom';
import { Badge, Checkbox, Icon, Menu, Pressable, type IconProps } from 'arc-frontend/react';
import type { GoalCard as Goal, GoalStage } from '../../lib/api/goals';
import { kindOf } from '../../lib/goals/kinds';
import { BOARD_STAGES } from '../../lib/goals/model';
import { useMotionTransition } from '../../lib/motion/useMotionTransition';
import { EntityScatterLights } from '../EntityScatterLights';
import { SubtaskProgressRing } from '../TaskCard';
import { AgentLine } from './AgentLine';

/** Clicks and drags on a control of the card must not reach the card. */
const stop = (event: SyntheticEvent) => event.stopPropagation();

const SIZES = { small: 'Small', medium: 'Medium', large: 'Large' } as const;

/** Stages a card is moved between without a question. */
export const HAND_STAGES: GoalStage[] = ['backlog', 'discuss', 'ready'];

/** The line under the title: only what matters for the card's stage. */
function statusText(goal: Goal): string | null {
  if (goal.need) return goal.need.kind === 'decide' ? 'Needs your decision' : 'Needs your OK';
  if (goal.stage === 'done') return goal.lines.total ? `${goal.lines.done} of ${goal.lines.total} proved` : 'Done';
  if (goal.stage === 'ready') return goal.waitsFor.length ? `Waits for ${goal.waitsFor.join(', ')}` : 'Ready to start';
  if (goal.stage === 'backlog' && goal.size) return SIZES[goal.size];
  return null;
}

interface CardActionProps {
  icon: IconProps['name'];
  tip: string;
  label: string;
  /** What the card waits for: the round button the QA checklist had. */
  main?: boolean;
  onClick: () => void;
}

/** An icon button of the card with its name in a tooltip, as on the old QA cards. */
function CardAction({ icon, tip, label, main, onClick }: CardActionProps) {
  return (
    <Pressable className={`task-card-action-btn ${main ? 'task-card-qa-progress' : 'task-card-smart-copy-btn'}`}
      aria-label={label} onClick={onClick}>
      <Icon name={icon} className="task-card-action-icon" />
      <span className="task-card-action-tooltip" role="tooltip">{tip}</span>
    </Pressable>
  );
}

export interface GoalCardProps {
  goal: Goal;
  /** Project and system, or system and feature. Null in a system, where the row says it. */
  where: string | null;
  color: string;
  picked?: boolean;
  onPick?: (id: string) => void;
  onOpen: (goal: Goal) => void;
  onMove?: (goal: Goal, stage: GoalStage) => void;
  draggable?: boolean;
  /** False on the first paint of the board, which does not animate. */
  fadeIn?: boolean;
  /** The copy that follows the pointer. It has no `layoutId`, or the real card moves under it. */
  overlay?: boolean;
}

export function GoalCard({ goal, where, color, picked, onPick, onOpen, onMove, draggable, fadeIn, overlay }: GoalCardProps) {
  const navigate = useNavigate();
  const { base, fast, travel, reducedMotion } = useMotionTransition();
  const movable = !overlay && !!draggable && !!onMove && HAND_STAGES.includes(goal.stage);
  const { setNodeRef, setActivatorNodeRef, listeners, isDragging } = useDraggable({
    id: overlay ? `overlay:${goal.id}` : goal.id,
    disabled: !movable,
  });
  const still = overlay || reducedMotion;
  const text = statusText(goal);
  const done = goal.stage === 'done';
  const kind = goal.kind === 'bug' ? undefined : kindOf(goal.kind);
  const working = goal.stage === 'running' && !goal.need;
  const page = done ? undefined : goal.discussionId;
  const design = done ? undefined : goal.design;
  const pickable = !!onPick && goal.stage === 'ready' && !goal.need && !goal.stopped;

  return (
    <motion.article
      ref={(node: HTMLElement | null) => {
        setNodeRef(node);
        setActivatorNodeRef(node);
      }}
      {...listeners}
      data-goal={goal.id}
      layoutId={still ? undefined : goal.id}
      layout={still ? false : 'position'}
      initial={fadeIn && !reducedMotion ? { opacity: 0 } : false}
      animate={{ opacity: isDragging ? 0.4 : 1 }}
      transition={{ ...base, layout: travel }}
      className={`task-card goal-card has-accent has-scatter-lights ${working || goal.need ? 'is-in-progress-stage' : 'is-todo-stage'}${movable ? ' is-draggable' : ''}${picked ? ' is-smart-copy-basket' : ''}${overlay ? ' task-card-overlay' : ''}`}
      style={{ '--entity-accent': color } as CSSProperties}
    >
      <EntityScatterLights seed={goal.id} stage={done ? 'done' : 'todo'} />
      <div className="task-card-content">
        <div className="goal-card-head">
          {pickable ? (
            <span className="goal-card-pick" data-guide="pick" onPointerDown={stop}>
              <Checkbox label={`Pick ${goal.title} to start`} hideLabel checked={!!picked} onChange={() => onPick(goal.id)} />
            </span>
          ) : null}
          <h3>
            <Pressable className="goal-card-open" onClick={() => onOpen(goal)}>
              {goal.title}
            </Pressable>
          </h3>
        </div>
        {where ? <p className="goal-card-where">{where}</p> : null}
        {goal.kind === 'bug' ? (
          <span className={`task-bug-badge goal-card-bug${done ? ' is-resolved' : ''}`}>
            <Icon name="bug" />
            Bug by {goal.foundBy === 'ai' ? 'AI' : 'you'}
          </span>
        ) : null}
        {kind ? (
          <Badge className="goal-card-kind">
            <Icon name={kind.icon} />
            {kind.label}
          </Badge>
        ) : null}
        {working ? (
          <AgentLine goal={goal} />
        ) : text ? (
          <p className="goal-card-status">
            <motion.span key={text} initial={reducedMotion ? false : { opacity: 0 }} animate={{ opacity: 1 }} transition={fast}>
              {goal.need ? (
                <Badge tone="attention">
                  <span className="goal-need-text">{text}</span>
                </Badge>
              ) : (
                text
              )}
            </motion.span>
          </p>
        ) : null}
        {page || design || goal.need ? (
          <div className="goal-card-actions" onPointerDown={stop}>
            {page && goal.toAnswer !== undefined ? (
              <Badge key={String(!goal.toAnswer)} tone={goal.toAnswer ? 'warning' : 'success'} className="goal-card-answers">
                <Icon name={goal.toAnswer ? 'question' : 'check'} />
                {goal.toAnswer ? `${goal.toAnswer} to answer` : 'Answered'}
              </Badge>
            ) : null}
            {page ? (
              <CardAction icon="chat" tip="Discussion" label={`Open the discussion of ${goal.displayId}`}
                onClick={() => navigate(`/discuss/${encodeURIComponent(page)}`)} />
            ) : null}
            {design ? (
              <CardAction icon="design" tip={design.toReview ? 'Review design' : 'Design'}
                label={`${design.toReview ? 'Review' : 'Open'} the design of ${goal.displayId}`}
                onClick={() => navigate(design.url)} />
            ) : null}
            {goal.need ? (
              <CardAction main icon={goal.need.kind === 'decide' ? 'question' : 'eye'}
                tip={goal.need.kind === 'decide' ? 'Decide' : 'Review'}
                label={`${goal.need.kind === 'decide' ? 'Decide' : 'Review'} ${goal.displayId}`}
                onClick={() => onOpen(goal)} />
            ) : null}
          </div>
        ) : null}
      </div>
      <div className="task-context-badges">
        <div className="task-context-badges-main">
          <span className="task-card-project-dot" aria-hidden="true" />
          <span className="task-display-id">{goal.displayId}</span>
        </div>
        <div className="task-context-badges-meta">
          {onMove && !overlay ? (
            <span className="goal-card-menu" onPointerDown={stop}>
              <Menu
                label={`Move ${goal.displayId}`}
                icon="more-vertical"
                variant="quiet"
                size="sm"
                align="end"
                items={BOARD_STAGES.filter((stage) => stage.id !== goal.stage).map((stage) => ({
                  label: `Move to ${stage.label}`,
                  onSelect: () => onMove(goal, stage.id),
                }))}
              />
            </span>
          ) : null}
          {goal.jobs.total ? (
            <span className="subtask-progress-badge">
              <SubtaskProgressRing done={goal.jobs.done} total={goal.jobs.total} />
              {`${goal.jobs.done} of ${goal.jobs.total} ${goal.jobs.total === 1 ? 'step' : 'steps'}`}
            </span>
          ) : null}
        </div>
      </div>
    </motion.article>
  );
}
