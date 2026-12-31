import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { motion } from 'framer-motion';
import { Button, Dialog } from 'arc-frontend/react';
import type { GoalTip } from '../../lib/api/backlog';
import type { GoalCard, GoalSystem } from '../../lib/api/goals';
import { PLACE, placeOf, whereText } from '../../lib/goals/backlog';
import { useMotionTransition } from '../../lib/motion/useMotionTransition';

const YES: Record<GoalTip['kind'], string> = {
  same: 'Join them',
  done: 'Close it',
  split: 'Split it',
  drop: 'Drop it',
  first: 'Move to top',
};
const SAID: Record<GoalTip['kind'], string> = {
  same: 'Joined',
  done: 'Closed',
  split: 'Split',
  drop: 'Dropped',
  first: 'Moved to the top',
};

export interface TipUndo {
  message: string;
  undo: () => void;
}

interface BacklogTipsProps {
  /** The tips as they were when the window opened, so answering does not move them. */
  tips: GoalTip[];
  /** The goals then, so a joined or split item stays readable. */
  goals: GoalCard[];
  systems: GoalSystem[];
  project: (projectId: string) => { name: string; color: string };
  /** Sends the yes. Resolves to its Undo, or null when the API refused. */
  onAccept: (tip: GoalTip) => Promise<(() => void) | null>;
  onLeave: (tip: GoalTip) => void;
  /** `last` is the Undo of the last answer, when the window went past the last tip. */
  onClose: (last: TipUndo | null) => void;
}

export function BacklogTips({ tips, goals: given, systems, project, onAccept, onLeave, onClose }: BacklogTipsProps) {
  const { base, reducedMotion } = useMotionTransition();
  const [at, setAt] = useState(0);
  const [last, setLast] = useState<TipUndo | null>(null);
  const [busy, setBusy] = useState(false);
  const seen = useRef(given);
  /** "Leave it" is sent only once its Undo is gone: the API cannot open a left tip again. */
  const left = useRef<GoalTip | null>(null);
  const flush = () => {
    if (left.current) onLeave(left.current);
    left.current = null;
  };
  const flushRef = useRef(flush);
  flushRef.current = flush;
  useEffect(() => () => flushRef.current(), []);

  const tip = tips[at];
  const goals = tip.goalIds.flatMap((id) => seen.current.find((goal) => goal.id === id) ?? []);
  const own = project(tip.projectId);
  const idOf = (goal: GoalCard) => goal.displayId.replace(/^#/, '');

  async function answer(yes: boolean) {
    flush();
    let undo: () => void;
    if (yes) {
      setBusy(true);
      const sent = await onAccept(tip);
      setBusy(false);
      if (!sent) return;
      undo = sent;
    } else {
      left.current = tip;
      undo = () => {
        left.current = null;
      };
    }
    const message = yes ? SAID[tip.kind] : 'Left as it is';
    if (at + 1 < tips.length) {
      const back = at;
      setLast({
        message,
        undo: () => {
          undo();
          setAt(back);
          setLast(null);
        },
      });
      setAt(at + 1);
      return;
    }
    // After the last one the toast holds the Undo, so a "Leave it" is final here.
    onClose(yes ? { message, undo } : null);
  }

  return (
    <Dialog
      open
      onClose={() => onClose(null)}
      title={tip.ask}
      accentColor={own.color}
      className="backlog-tips"
      eyebrow={
        <div className="modal-identity" style={{ '--entity-accent': own.color } as CSSProperties}>
          <span className="sidebar-workspace-pip" aria-hidden="true" />
          <span className="sidebar-workspace-copy">
            <span className="sidebar-workspace-project">{own.name}</span>
          </span>
        </div>
      }
      header={
        <span className="backlog-soft">
          {at + 1} of {tips.length}
        </span>
      }
      footer={
        <div className="backlog-tips-foot">
          <p className="backlog-tips-undo" role="status">
            {last ? (
              <>
                <span>{last.message}</span>
                <Button variant="link" size="sm" onClick={last.undo}>
                  Undo
                </Button>
              </>
            ) : null}
          </p>
          <div className="backlog-tips-actions">
            <Button disabled={busy} onClick={() => void answer(false)}>
              Leave it
            </Button>
            <Button variant="primary" busy={busy} data-autofocus="" onClick={() => void answer(true)}>
              {YES[tip.kind]}
            </Button>
          </div>
        </div>
      }
    >
      <motion.div
        key={tip.id}
        className="backlog-tip"
        style={{ '--entity-accent': own.color } as CSSProperties}
        initial={{ opacity: 0, x: reducedMotion ? 0 : 16 }}
        animate={{ opacity: 1, x: 0 }}
        transition={base}
      >
        <p>
          {tip.why}
          {tip.kind === 'same' && goals[0] ? ` ${idOf(goals[0])} stays.` : ''}
        </p>
        <ul aria-label="Items">
          {goals.map((goal, i) => (
            <li key={goal.id}>
              <span className="backlog-id">{idOf(goal)}</span>
              <span className="backlog-tip-title">
                {goal.title}
                <small>
                  {[whereText(goal, 'project', systems), PLACE[placeOf(goal)]].filter(Boolean).join(' · ')}
                </small>
              </span>
              {tip.kind === 'same' && i === 0 ? <span className="backlog-soft">Stays</span> : null}
            </li>
          ))}
        </ul>
        {tip.parts?.length ? (
          <>
            <h3>It becomes</h3>
            <ul aria-label="Parts">
              {tip.parts.map((part) => {
                const title = typeof part === 'string' ? part : part.title;
                return (
                  <li key={title}>
                    <span className="backlog-tip-title">{title}</span>
                  </li>
                );
              })}
            </ul>
          </>
        ) : null}
      </motion.div>
    </Dialog>
  );
}
