import { useRef, useState, type CSSProperties } from 'react';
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

/**
 * The one project whose blocks can grow into cards: the one under the pointer or the focus, or
 * the one the person is coming back from. The speed rule of #arc-1316: a frame of opening a
 * project was over 50 ms with a `layoutId` on every block. Kept outside the component: the wall unmounts.
 */
let armedProject: string | null = null;
export const armProject = (projectId: string) => void (armedProject = projectId);

/** The wall of projects (#arc-1317). */
export function ProjectWall({ projects, go, openGoal, picked, onStart }: GoalsSlotProps) {
  const { goals, runs } = useGoalsLive();
  const { organizations } = useWorkspace();
  const { reducedMotion, travel } = useMotionTransition();
  /** A card never turns back into a tile while the page is open, so nothing jumps away. */
  const active = useRef(new Set<string>());
  const [armed, setArmed] = useState(armedProject);
  const arm = (id: string) => {
    armProject(id);
    setArmed(id);
  };
  const busy = new Set(runs.map((run) => run.project_id));
  for (const row of projects) if (!isQuiet(row) || busy.has(row.projectId)) active.current.add(row.projectId);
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
            onPointerEnter={() => arm(row.projectId)}
            onPointerDown={() => arm(row.projectId)}
            onFocus={() => arm(row.projectId)}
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
              armed={armed === row.projectId}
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
                <Pressable className="goal-wall-tile" data-project={row.projectId} style={tint(row)} onClick={() => open(row)}>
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
