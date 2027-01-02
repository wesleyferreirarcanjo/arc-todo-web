/** What the agents of a goal agreed on, and what it changes in the project's written rules (#okf-15). */
import { useState, type ReactNode } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Badge, Button } from 'arc-frontend/react';
import type { Goal, Learned } from '../../lib/api/goals';
import { useMotionTransition } from '../../lib/motion/useMotionTransition';

const FIRST = 5;

/** A long list starts with its first rows; the rest is one press away. */
function Rows<T>({ items, keyOf, children }: { items: T[]; keyOf: (item: T) => string; children: (item: T) => ReactNode }) {
  const { base } = useMotionTransition();
  const [all, setAll] = useState(false);
  return (
    <>
      <ul className="goal-rows">
        <AnimatePresence initial={false}>
          {(all ? items : items.slice(0, FIRST)).map((item) => (
            <motion.li
              key={keyOf(item)}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={base}
            >
              {children(item)}
            </motion.li>
          ))}
        </AnimatePresence>
      </ul>
      {items.length > FIRST ? (
        <Button className="goal-rows-more" variant="link" size="sm" aria-expanded={all} onClick={() => setAll(!all)}>
          {all ? 'Show less' : `Show all ${items.length}`}
        </Button>
      ) : null}
    </>
  );
}

function keeper(owner: string, goal: Goal): string {
  if (owner === 'person') return 'Decided by you';
  if (owner === 'lead') return 'Decided by the lead agent';
  return `Kept by: ${goal.jobs.find((job) => job.displayId === owner)?.title ?? owner}`;
}

export function AgreedPiece({ goal }: { goal: Goal }) {
  if (!goal.agreement?.length) return null;
  return (
    <section className="goal-part">
      <h3>Agreed</h3>
      <Rows items={goal.agreement} keyOf={(point) => point.text}>
        {(point) => (
          <span>
            {point.text}
            <small>{keeper(point.owner, goal)}</small>
          </span>
        )}
      </Rows>
    </section>
  );
}

const GROUPS: { op: Learned['op']; label: string }[] = [
  { op: 'change', label: 'Changed' },
  { op: 'add', label: 'New' },
  { op: 'remove', label: 'Removed' },
];

function RuleRow({ note }: { note: Learned }) {
  return (
    <div className="goal-rule">
      {note.op === 'change' ? (
        <dl className="goal-rule-change">
          <div>
            <dt>Before</dt>
            <dd>{note.before}</dd>
          </div>
          <div>
            <dt>Now</dt>
            <dd>{note.text}</dd>
          </div>
        </dl>
      ) : (
        <span>
          {note.op === 'remove' ? note.before : note.text}
          {note.op === 'remove' ? <small>{note.text}</small> : null}
        </span>
      )}
      {note.state === 'unchecked' ? <Badge tone="warning">Not checked</Badge> : null}
    </div>
  );
}

/** A refused note changes no rule, so it is not shown. */
export function RulesPiece({ goal }: { goal: Goal }) {
  const notes = goal.learned?.filter((note) => note.state !== 'refused') ?? [];
  if (!notes.length) return null;
  return (
    <section className="goal-part goal-rules">
      <h3>Rules</h3>
      {notes.some((note) => note.state === 'unchecked') ? (
        <p className="goal-soft">Other goals get a rule after another agent has checked it.</p>
      ) : null}
      {GROUPS.map(({ op, label }) => {
        const rows = notes.filter((note) => note.op === op);
        return rows.length ? (
          <div key={op} className="goal-step-group">
            <h4>{label}</h4>
            <Rows items={rows} keyOf={(note) => note.id}>
              {(note) => <RuleRow note={note} />}
            </Rows>
          </div>
        ) : null;
      })}
    </section>
  );
}
