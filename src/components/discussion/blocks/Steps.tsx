import { useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { Button, Icon, IconButton, Pressable, Radio, Textarea } from 'arc-frontend/react';
import { useMotionTransition } from '../../../lib/motion/useMotionTransition';
import type { StepsValue } from '../../../lib/api/discussions';
import type { AnswerProps, BlockOf } from './types';

const REACTIONS = {
  good: ['Good', 'check'], change: ['Change it', 'pencil'], later: ['Not now', 'pause'],
} as const;
type Reaction = keyof typeof REACTIONS;

export function Steps({ block, answer, onAnswer, readOnly }: AnswerProps & { block: BlockOf<'steps'> }) {
  const { base } = useMotionTransition();
  const [open, setOpen] = useState(() => block.steps.slice(0, 1).map((s) => s.id));
  const [moved, setMoved] = useState('');
  const pressed = useRef<HTMLButtonElement | null>(null);
  const stored = typeof answer?.value === 'object' ? answer.value : undefined;
  const value: StepsValue = { order: [], reactions: {}, comments: {}, ...stored };
  const byId = new Map(block.steps.map((s) => [s.id, s]));
  // A newer page may add or drop steps: keep the person's order, append the new ones.
  const order = [
    ...value.order.filter((id) => byId.has(id)),
    ...block.steps.map((s) => s.id).filter((id) => !value.order.includes(id)),
  ];
  const orderKey = order.join();

  // Moving a row can drop its focus, so the pressed arrow takes it back and stays in view.
  useEffect(() => {
    pressed.current?.focus({ preventScroll: true });
    pressed.current?.scrollIntoView?.({ block: 'nearest' });
    pressed.current = null;
  }, [orderKey]);

  const save = (patch: Partial<StepsValue>) => onAnswer({ value: { ...value, order, ...patch } });

  function move(from: number, by: number, button: HTMLButtonElement) {
    const to = from + by;
    if (readOnly || to < 0 || to >= order.length) return;
    const next = [...order];
    next.splice(to, 0, ...next.splice(from, 1));
    pressed.current = button;
    setMoved(`${byId.get(order[from])!.title} is now step ${to + 1} of ${order.length}`);
    save({ order: next });
  }

  function react(id: string, reaction?: Reaction) {
    const reactions = { ...value.reactions };
    if (reaction) reactions[id] = reaction;
    else delete reactions[id];
    save({ reactions });
  }

  return (
    <>
      {block.title && <h2>{block.title}</h2>}
      {answer?.stale && <p className="question-mark">Changed, look again</p>}
      <ol className="steps">
        {order.map((id, index) => {
          const step = byId.get(id)!;
          const isOpen = open.includes(id);
          const reaction = value.reactions[id];
          return (
            <motion.li key={id} layout="position" transition={base} className="steps-item" data-open={isOpen}>
              <span className="steps-number" aria-hidden="true">{index + 1}</span>
              <div className="steps-card">
                <div className="steps-row">
                  <h3>
                    <Pressable className="steps-head" aria-expanded={isOpen}
                      onClick={() => setOpen((ids) => (isOpen ? ids.filter((o) => o !== id) : [...ids, id]))}>
                      <span className="steps-chevron"><Icon name="chevron-right" /></span>
                      <span>
                        {step.title}
                        <span className="steps-marks">
                          {step.built && <span className="question-pill">Built</span>}
                          {reaction && (
                            <span className="question-pill" data-reaction={reaction}>
                              <Icon name={REACTIONS[reaction][1]} />{REACTIONS[reaction][0]}
                            </span>
                          )}
                          {value.comments[id]?.trim() && <span className="question-pill">Comment</span>}
                        </span>
                      </span>
                    </Pressable>
                  </h3>
                  <IconButton icon="arrow-up" label={`Move earlier: ${step.title}`}
                    aria-disabled={index === 0 || readOnly} onClick={(e) => move(index, -1, e.currentTarget)} />
                  <IconButton icon="arrow-down" label={`Move later: ${step.title}`}
                    aria-disabled={index === order.length - 1 || readOnly} onClick={(e) => move(index, 1, e.currentTarget)} />
                </div>
                {isOpen && (
                  <div className="steps-body discussion-in">
                    {(step.what || step.gets) && (
                      <dl className="steps-facts">
                        {step.what && <div><dt>What you get</dt><dd>{step.what}</dd></div>}
                        {step.gets && <div><dt>What gets built</dt><dd>{step.gets}</dd></div>}
                      </dl>
                    )}
                    <fieldset className="steps-reaction" disabled={readOnly}>
                      <legend>Your reaction</legend>
                      {(Object.keys(REACTIONS) as Reaction[]).map((r) => (
                        <span key={r} className="steps-chip" data-on={reaction === r}>
                          <Radio label={REACTIONS[r][0]} name={`${block.id}-${id}`} checked={reaction === r}
                            onChange={() => react(id, r)} />
                        </span>
                      ))}
                      {reaction && <Button variant="quiet" onClick={() => react(id)}>Remove reaction</Button>}
                    </fieldset>
                    <label className="question-comment">
                      Comment
                      <Textarea rows={2} disabled={readOnly} value={value.comments[id] ?? ''}
                        onChange={(e) => save({ comments: { ...value.comments, [id]: e.target.value } })} />
                    </label>
                  </div>
                )}
              </div>
            </motion.li>
          );
        })}
      </ol>
      <p className="sr-only" role="status">{moved}</p>
    </>
  );
}
