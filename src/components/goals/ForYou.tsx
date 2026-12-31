/** "For you": what needs the person, on the phone (#arc-1321). */
import type { CSSProperties } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Button } from 'arc-frontend/react';
import { getProjectColor } from '../../lib/color/entityColor';
import { useMotionTransition } from '../../lib/motion/useMotionTransition';
import type { GoalsSlotProps } from './slots';

export function ForYou({ projects, openGoal }: Pick<GoalsSlotProps, 'projects' | 'openGoal'>) {
  const { base, travel, reducedMotion } = useMotionTransition();
  const rows = projects.flatMap((project) => project.needs.map((goal) => ({ project, goal })));

  return (
    <section className="goals-for-you" aria-label="For you">
      <ul>
        {/* The answered card fades out, then the next ones move up. */}
        <AnimatePresence initial={false} mode="popLayout">
          {rows.map(({ project, goal }) => {
            const decide = goal.need?.kind === 'decide';
            return (
              <motion.li
                key={goal.id}
                data-goal={goal.id}
                className="task-card has-accent is-in-progress-stage goal-for-you"
                style={{ '--entity-accent': getProjectColor({ id: project.projectId, color: project.color }) } as CSSProperties}
                layout={reducedMotion ? false : 'position'}
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ ...base, layout: travel }}
              >
                <p className="goal-for-you-where">
                  <span className="task-card-project-dot" aria-hidden="true" />
                  {project.name} · <span className="task-display-id">{goal.displayId}</span>
                </p>
                <h2>{goal.need?.question || goal.title}</h2>
                <Button icon={decide ? 'chat' : 'eye'} onClick={() => openGoal(goal)}>
                  {decide ? 'Decide' : 'Check it'}
                </Button>
              </motion.li>
            );
          })}
        </AnimatePresence>
      </ul>
      {rows.length ? null : <p className="empty-column">Nothing needs you</p>}
    </section>
  );
}
