/** The map of a project: its goals by system and feature, or the pages of its app with their pictures. */
import { lazy, Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { motion } from 'framer-motion';
import { Badge, Button, EmptyState, Notice, Pressable, Segmented } from 'arc-frontend/react';
import { loadBoardGoals, useBoardGoals, useGoalSystems } from '../../hooks/useBoardGoals';
import { useGoalsLive } from '../../hooks/useGoalsLive';
import { agentName } from '../../lib/goals/runState';
import type { GoalCard } from '../../lib/api/goals';
import { mapOf, type MapArea } from '../../lib/goals/map';
import { BOARD_STAGES, onBoard } from '../../lib/goals/model';
import { useMotionTransition } from '../../lib/motion/useMotionTransition';
import { readMap, type WorkflowMap } from '../../lib/workflows/map';
import type { GoalsSlotProps } from './slots';
import '../../styles/goals-map.css';

const PagesMap = lazy(() => import('./PagesMap'));

/** Goals of one feature without an arrow, shown before "Show more". */
const MOST = 8;
const STAGE = new Map(BOARD_STAGES.map(({ id, label }) => [id, label]));

/** The goal to point at when the map opens from its window. The window is gone by then. */
let wanted: string | null = null;
export const findOnMap = (goalId: string) => void (wanted = goalId);

type Line = { key: string; d: string };

function Node({ goal, agent, found, onOpen }: { goal: GoalCard; agent?: string; found: boolean; onOpen: () => void }) {
  const waits = !goal.need && goal.stage !== 'done' && goal.waitsFor.length ? `Waits for ${goal.waitsFor.join(', ')}` : null;
  return (
    <Pressable className="gmap-node" data-goal={goal.id} data-stage={goal.stage} data-need={Boolean(goal.need)} data-found={found || undefined} onClick={onOpen}>
      <small>
        <span>{goal.displayId}</span>
        <span>{goal.stopped ? 'Stopped' : STAGE.get(goal.stage)}</span>
      </small>
      <strong>{goal.title}</strong>
      {goal.need ? <span className="gmap-need"><Badge tone="attention">{goal.need.kind === 'decide' ? 'Needs your decision' : 'Needs your review'}</Badge></span>
        : agent ? <small className="gmap-agent">{agent}</small>
          : waits ? <small>{waits}</small> : null}
    </Pressable>
  );
}

function Area({ area, agents, found, openGoal }: {
  area: MapArea; agents: Map<string, string>; found: string | null; openGoal: GoalsSlotProps['openGoal'];
}) {
  const scene = useRef<HTMLDivElement>(null);
  const [lines, setLines] = useState<Line[]>([]);
  const [whole, setWhole] = useState<string[]>([]);
  const done = area.goals.filter((goal) => goal.stage === 'done').length;

  // The arrows follow the boxes as they are on the page, whatever their text and width.
  useLayoutEffect(() => {
    const element = scene.current;
    if (!element || typeof ResizeObserver === 'undefined') return undefined;
    const draw = () => {
      const origin = element.getBoundingClientRect();
      const box = (id: string) => element.querySelector(`[data-goal="${CSS.escape(id)}"]`)?.getBoundingClientRect();
      setLines(area.links.flatMap(({ from, to }) => {
        const [a, b] = [box(from), box(to)];
        // On a phone the steps stand below each other and the words say what waits.
        if (!a || !b || b.left < a.right) return [];
        const [x1, y1, x2, y2] = [a.right - origin.left, a.top + a.height / 2 - origin.top, b.left - origin.left - 2, b.top + b.height / 2 - origin.top];
        const bend = Math.max(16, (x2 - x1) / 2);
        return [{ key: `${from}>${to}`, d: `M${x1} ${y1}C${x1 + bend} ${y1} ${x2 - bend} ${y2} ${x2} ${y2}M${x2 - 6} ${y2 - 5}L${x2} ${y2}L${x2 - 6} ${y2 + 5}` }];
      }));
    };
    draw();
    const watch = new ResizeObserver(draw);
    watch.observe(element);
    return () => watch.disconnect();
  }, [area, whole]);

  const node = (goal: GoalCard) => (
    <Node key={goal.id} goal={goal} agent={agents.get(goal.id)} found={goal.id === found} onOpen={() => openGoal(goal)} />
  );

  return (
    <section className="gmap-area">
      <header>
        <h2>{area.system?.name ?? 'No system yet'}</h2>
        <span>{done} of {area.goals.length} done</span>
      </header>
      <div className="gmap-scroll">
        <div className="gmap-scene" ref={scene}>
          <svg aria-hidden="true">{lines.map((line) => <path key={line.key} d={line.d} />)}</svg>
          {area.rows.map(({ feature, steps, loose }) => {
            const key = feature?.id ?? 'loose';
            const open = whole.includes(key) || loose.findIndex((goal) => goal.id === found) >= MOST;
            return (
              <div className="gmap-row" key={key}>
                <h3>{feature?.name ?? (area.system ? 'Other goals' : 'Goals')}{feature?.shared ? <Badge>Shared</Badge> : null}</h3>
                {steps.length ? (
                  <div className="gmap-steps" style={{ '--gmap-steps': steps.length } as CSSProperties}>
                    {steps.map((goals, at) => <div key={at}>{goals.map(node)}</div>)}
                  </div>
                ) : null}
                {loose.length ? <div className="gmap-loose">{(open ? loose : loose.slice(0, MOST)).map(node)}</div> : null}
                {!open && loose.length > MOST ? (
                  <Button variant="quiet" size="sm" onClick={() => setWhole([...whole, key])}>Show {loose.length - MOST} more</Button>
                ) : null}
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}

export function GoalsMap({ project, openGoal }: GoalsSlotProps) {
  const { goals, failed } = useBoardGoals();
  const { runs } = useGoalsLive();
  const { base, reducedMotion } = useMotionTransition();
  const systems = useGoalSystems(project ? [project] : []);
  const [found] = useState(wanted);
  const [chosen, setChosen] = useState<'goals' | 'pages' | null>(null);
  /** The pictures of the app's pages: undefined while loading, null when there are none. */
  const [pages, setPages] = useState<WorkflowMap | null>();
  const look = chosen ?? (pages && !found ? 'pages' : 'goals');
  const projectId = project?.projectId;
  const rows = projectId ? systems.get(projectId) : undefined;

  useEffect(() => {
    if (!projectId) return undefined;
    const controller = new AbortController();
    readMap(projectId, new URLSearchParams(), controller.signal).then(
      (map) => { if (!controller.signal.aborted) setPages(map.groups.length ? map : null); },
      (error: unknown) => {
        if (controller.signal.aborted) return;
        console.error('Could not read the pages of the project', error);
        setPages(null);
      },
    );
    return () => controller.abort();
  }, [projectId]);

  const areas = useMemo(
    () => mapOf((goals ?? []).filter((goal) => goal.projectId === projectId && onBoard(goal)), rows ?? []),
    [goals, projectId, rows],
  );
  const ready = Boolean(goals && rows && (found || pages !== undefined));
  useEffect(() => {
    if (!ready || !found) return;
    wanted = null;
    const node = document.querySelector<HTMLElement>(`.gmap-node[data-goal="${CSS.escape(found)}"]`);
    node?.scrollIntoView?.({ block: 'center', inline: 'nearest' });
    node?.focus({ preventScroll: true });
  }, [ready, found]);

  if (!project) return null;
  const agents = new Map(runs.flatMap((run) => (run.task_id ? [[run.task_id, `${agentName(run)}${run.step ? `: ${run.step}` : ''}`] as const] : [])));

  return (
    <div className="gmap">
      {pages ? (
        <Segmented label="Map of" value={look} onSelect={(value) => setChosen(value as 'goals' | 'pages')}
          options={[{ value: 'goals', label: 'Goals' }, { value: 'pages', label: 'Pages of the app' }]} />
      ) : null}
      <motion.div key={look} initial={reducedMotion ? false : { opacity: 0 }} animate={{ opacity: 1 }} transition={base}>
        {look === 'pages' && pages ? (
          <Suspense fallback={<p className="status-message" role="status">Loading the pages...</p>}>
            <PagesMap project={project} map={pages} />
          </Suspense>
        ) : failed && !goals ? (
          <Notice tone="danger" title="Could not load the goals">
            <Button size="sm" icon="retry" onClick={() => void loadBoardGoals()}>Retry</Button>
          </Notice>
        ) : !ready ? (
          <p className="status-message" role="status">Loading the map...</p>
        ) : areas.length ? (
          <div className="gmap-areas">
            {areas.map((area) => <Area key={area.system?.id ?? 'none'} area={area} agents={agents} found={found} openGoal={openGoal} />)}
          </div>
        ) : <EmptyState icon="workflows" title="No goals yet" />}
      </motion.div>
    </div>
  );
}
