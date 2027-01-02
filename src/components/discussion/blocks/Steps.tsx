import { useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { Badge, IconButton, Segmented } from 'arc-frontend/react';
import { useMotionTransition } from '../../../lib/motion/useMotionTransition';
import type { StepsValue } from '../../../lib/api/discussions';
import { CommentField } from '../../goals/CommentField';
import type { AnswerProps, BlockOf } from './types';

const REACTIONS = [
  { value: 'good', label: 'Good', icon: 'check' },
  { value: 'change', label: 'Change it', icon: 'pencil' },
  { value: 'later', label: 'Not now', icon: 'pause' },
] as const;
type Reaction = (typeof REACTIONS)[number]['value'];

export function Steps({ block, answer, onAnswer, readOnly }: AnswerProps & { block: BlockOf<'steps'> }) {
  const { base } = useMotionTransition();
  const [moved, setMoved] = useState('');
  const pressed = useRef<HTMLButtonElement | null>(null);
  const stored = typeof answer?.value === 'object' && !Array.isArray(answer.value) ? answer.value : undefined;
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
      {answer?.stale && <Badge tone="warning" className="question-stale">Changed, look again</Badge>}
      <ol className="steps">
        {order.map((id, index) => {
          const step = byId.get(id)!;
          const reaction = value.reactions[id];
          return (
            <motion.li key={id} layout="position" transition={base} className="steps-item" data-reaction={reaction}>
              <span className="steps-number" aria-hidden="true">{index + 1}</span>
              <div className="steps-body">
                <h3>{step.title}{step.built && <Badge tone="success">Built</Badge>}</h3>
                {step.what && <p>{step.what}</p>}
                {step.gets && <p className="steps-gets">{step.gets}</p>}
              </div>
              <div className="steps-answer">
                <Segmented label={`Your reaction: ${step.title}`} options={[...REACTIONS]} value={reaction ?? ''}
                  disabled={readOnly} onSelect={(next) => react(id, next as Reaction)} />
                {reaction && !readOnly && (
                  <IconButton icon="close" size="sm" label={`Remove reaction: ${step.title}`} onClick={() => react(id)} />
                )}
                <CommentField about={step.title} value={value.comments[id] ?? ''} disabled={readOnly}
                  onChange={(comment) => save({ comments: { ...value.comments, [id]: comment } })} />
                {!readOnly && order.length > 1 && (
                  <div className="steps-move">
                    <IconButton icon="arrow-up" size="sm" label={`Move earlier: ${step.title}`}
                      aria-disabled={index === 0} onClick={(e) => move(index, -1, e.currentTarget)} />
                    <IconButton icon="arrow-down" size="sm" label={`Move later: ${step.title}`}
                      aria-disabled={index === order.length - 1} onClick={(e) => move(index, 1, e.currentTarget)} />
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
