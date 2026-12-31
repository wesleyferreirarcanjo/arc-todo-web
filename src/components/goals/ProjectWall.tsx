import { useRef, type CSSProperties } from 'react';
import { motion } from 'framer-motion';
import { GroupLabel, Pressable } from 'arc-frontend/react';
import { useWorkspace } from '../../context/WorkspaceContext';
import { useGoalsLive } from '../../hooks/useGoalsLive';
import type { GoalProjectSummary } from '../../lib/api/goals';
import { getProjectColor } from '../../lib/color/entityColor';
import { useMotionTransition } from '../../lib/motion/useMotionTransition';
import { ProjectCard } from './ProjectCard';
import type { GoalsSlotProps } from './slots';

/** Nothing waits for the person, runs, is ready or is being discussed. */
const isQuiet = (row: GoalProjectSummary) =>
  !row.needs.length && !row.blocks.some((block) => ['discuss', 'ready', 'running'].includes(block.stage));

function tileText(row: GoalProjectSummary): string {
  const waiting = row.blocks.filter((block) => block.stage === 'backlog').length;
  return waiting ? `${waiting} in the backlog` : 'Nothing waiting';
}

/** The wall of projects (#arc-1317). */
export function ProjectWall({ projects, go, openGoal, picked, onStart }: GoalsSlotProps) {
  const { goals, runs } = useGoalsLive();
  const { organizations } = useWorkspace();
  const { reducedMotion, travel } = useMotionTransition();
  /** A card never turns back into a tile while the page is open, so nothing jumps away. */
  const active = useRef(new Set<string>());
  for (const row of projects) if (!isQuiet(row)) active.current.add(row.projectId);
  const cards = projects.filter((row) => active.current.has(row.projectId));
  const quiet = projects.filter((row) => !active.current.has(row.projectId));
  const open = (row: GoalProjectSummary) => go({ project: row.acronym, system: null, view: 'board' });
  const tint = (row: GoalProjectSummary) =>
    ({ '--entity-accent': getProjectColor({ id: row.projectId, color: row.color }) }) as CSSProperties;

  return (
    <div className="goal-wall">
      <ul className="goal-wall-grid">
        {cards.map((row) => (
          <motion.li
            key={row.projectId}
            layout={reducedMotion ? false : 'position'}
            transition={{ layout: travel }}
            className={row.needs.length > 1 ? 'is-wide' : undefined}
          >
            <ProjectCard
              row={row}
              organization={organizations.find((org) => org.id === row.organizationId)?.name ?? ''}
              tint={tint(row)}
              goals={goals}
              runs={runs}
              onOpen={() => open(row)}
              openGoal={openGoal}
              onStart={(ids) => onStart([...new Set([...picked, ...ids])])}
            />
          </motion.li>
        ))}
      </ul>
      {quiet.length ? (
        <section aria-label="Quiet projects">
          <GroupLabel text="Quiet" inset="none" />
          <ul className="goal-wall-quiet">
            {quiet.map((row) => (
              <li key={row.projectId}>
                <Pressable className="goal-wall-tile" style={tint(row)} onClick={() => open(row)}>
                  <strong>{row.name}</strong>
                  <span>{tileText(row)}</span>
                </Pressable>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
