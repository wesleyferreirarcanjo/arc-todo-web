import { motion } from 'framer-motion';
import { Icon } from 'arc-frontend/react';
import { useMotionTransition } from '../../lib/motion/useMotionTransition';

export interface PlanFeature {
  id: string;
  name: string;
  shared: boolean;
  /** Questions of its goals in Discuss without an answer. */
  open: number;
  /** A goal of it is in Discuss. */
  talking: boolean;
  /** It has a question, so "All answered" means something. */
  asked: boolean;
  done: number;
  goals: number;
}

function note(f: PlanFeature): string {
  if (f.open) return `${f.open} to answer`;
  if (f.talking) return f.asked ? 'All answered' : 'No questions yet';
  return `${f.done} of ${f.goals} done`;
}

/** The build order: the shared part first, then what goes side by side. */
export function PlanPath({ features }: { features: PlanFeature[] }) {
  const { travel } = useMotionTransition();
  const first = features.filter((f) => f.shared);
  const side = features.filter((f) => !f.shared);
  const nodes = (list: PlanFeature[]) => (
    <ul>
      {list.map((f) => (
        <motion.li key={f.id} layout="position" transition={travel} className="plan-node" data-talking={f.talking}>
          <strong>{f.name}</strong>
          <span>{note(f)}</span>
        </motion.li>
      ))}
    </ul>
  );
  return (
    <div className="plan-path" role="group" aria-label="Build order">
      {first.length ? (
        <div>
          <p className="plan-eyebrow">First</p>
          {nodes(first)}
        </div>
      ) : null}
      {first.length && side.length ? <Icon name="arrow-right" className="plan-arrow" /> : null}
      {side.length ? (
        <div className="plan-side">
          <p className="plan-eyebrow">{first.length ? 'Then, side by side' : 'Side by side'}</p>
          {nodes(side)}
        </div>
      ) : null}
    </div>
  );
}
