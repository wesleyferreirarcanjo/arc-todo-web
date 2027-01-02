/** One goal (#arc-1319). Always built the same way: only "Now" changes with the stage. */
import { useCallback, useContext, useEffect, useRef, useState, type ComponentType } from 'react';
import { motion } from 'framer-motion';
import { Button, Dialog, IconButton, Notice, Select, Skeleton } from 'arc-frontend/react';
import { useGoalsLive, type GoalProject } from '../../hooks/useGoalsLive';
import {
  fetchGoal,
  fetchGoals,
  type Goal,
  type GoalCard,
  type GoalKind,
  type GoalStage,
  type HandoffNote,
  fetchGoalSystems, patchGoal, type GoalSystem, type SaveGoal,
} from '../../lib/api/goals';
import { getProjectColor } from '../../lib/color/entityColor';
import { KINDS, kindOf } from '../../lib/goals/kinds';
import { useMotionTransition } from '../../lib/motion/useMotionTransition';
import { entityAccentStyle } from '../WorkspaceChrome';
import { DesignPiece } from './DesignPiece';
import { DoneWhen } from './DoneWhen';
import { JobsList } from './JobsList';
import { LinksPiece } from './LinksPiece';
import { NowFooter, NowPiece, registeredNow, type NowKind, type NowProps } from './NowPiece';
import { NeedsContext } from './needsContext';
import { OldCard } from './OldCard';
import { AgreedPiece, RulesPiece } from './RulesPiece';
import { BacklogItem } from './now/BacklogItem';
import { Discuss } from './now/Discuss';
import { Done } from './now/Done';
import { Ready } from './now/Ready';
import { Running } from './now/Running';

const STAGES: Record<GoalStage, string> = {
  backlog: 'Backlog',
  discuss: 'Discuss',
  ready: 'Ready',
  running: 'Running',
  done: 'Done',
};

/** Holds the place of Decide and Approve until `registerNow` fills it (#arc-1332). */
function NeedPiece({ goal }: NowProps) {
  return (
    <NowPiece
      eyebrow={goal.need?.kind === 'approve' ? 'Needs your OK' : 'Needs your decision'}
      title={goal.need?.question ?? ''}
    />
  );
}

const NOW: Record<NowKind, ComponentType<NowProps>> = {
  decide: NeedPiece,
  approve: NeedPiece,
  backlog: BacklogItem,
  discuss: Discuss,
  ready: Ready,
  running: Running,
  done: Done,
};

/** `#Arc-12` and `arc-12` are the same number. */
const plain = (number: string) => number.replace(/^#/, '').toLowerCase();

/** A goal is named by its number (`arc-12`, the address) or by its id. */
const isGoal = (goal: { id: string; displayId: string }, name: string) =>
  goal.id === name || plain(goal.displayId) === plain(name);

interface Loaded {
  goal: Goal;
  orgId: string;
  /** The window was closed since: this goal only fades out, it is not shown again for another one. */
  closed?: boolean;
}

export interface GoalWindowProps {
  /** Number (`arc-12`) or id of the open goal; null closes the window. */
  goalId: string | null;
  /** The goals in the order of the page, for the arrows. */
  list: string[];
  onClose: () => void;
  onMove: (goalId: string) => void;
  /** A job an old link pointed at. */
  markedJob?: string;
  /** Shows the goal on the map of its project. */
  onMap?: (goal: GoalCard, project: GoalProject) => void;
}

export function GoalWindow({ goalId, list, onClose, onMove, markedJob, onMap }: GoalWindowProps) {
  const { goals, runs, quiet = [], seenAt, projects } = useGoalsLive();
  const agents = [...runs, ...quiet.map((seen) => seen.run)];
  const { base, reducedMotion } = useMotionTransition();
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [failed, setFailed] = useState('');
  const [problem, setProblem] = useState('');
  const [again, setAgain] = useState(0);
  const [footer, setFooter] = useState<HTMLDivElement | null>(null);
  const [systems, setSystems] = useState<GoalSystem[]>([]);
  /** Where each goal lives, so a second read does not search for it again. */
  const places = useRef(new Map<string, { id: string; projectId: string }>());
  /** False for the goal the window opens with: the library's opening is the only movement then. */
  const moved = useRef(false);
  const needs = useContext(NeedsContext);

  const live: GoalCard | undefined = goalId ? [...goals.values()].find((g) => isGoal(g, goalId)) : undefined;
  if (goalId && live) places.current.set(goalId, { id: live.id, projectId: live.projectId });
  const known = goalId ? places.current.get(goalId) : undefined;
  const orgOfKnown = known ? projects.get(known.projectId)?.organizationId : undefined;
  const runsNow = agents
    .filter((r) => r.task_id === known?.id)
    .map((r) => `${r.id}:${r.state}:${r.step}:${r.end_kind}`)
    .join('|');

  useEffect(() => {
    if (!goalId) {
      moved.current = false;
      setLoaded((current) => (current ? { ...current, closed: true } : null));
      setFailed('');
      return undefined;
    }
    let cancelled = false;
    const read = async () => {
      let place = places.current.get(goalId);
      if (!place) {
        const found = (await fetchGoals({ q: goalId })).items.find((g) => isGoal(g, goalId));
        if (!found) throw new Error('No goal with this number');
        place = { id: found.id, projectId: found.projectId };
        places.current.set(goalId, place);
      }
      const orgId = projects.get(place.projectId)?.organizationId;
      // The projects come with the live list; this runs again when they do.
      if (!orgId) return;
      const goal = await fetchGoal(orgId, place.projectId, place.id);
      if (cancelled) return;
      setLoaded({ goal, orgId });
      setFailed('');
    };
    read().catch((error: unknown) => {
      if (cancelled) return;
      console.error('Could not load the goal', error);
      setFailed(error instanceof Error ? error.message : 'Could not load the goal');
    });
    return () => {
      cancelled = true;
    };
    // `live` and `runsNow` change when the stream reports this goal.
  }, [goalId, live, runsNow, orgOfKnown, projects.size, again]); // eslint-disable-line react-hooks/exhaustive-deps

  const usable = loaded && !(goalId && loaded.closed && !isGoal(loaded.goal, goalId)) ? loaded : null;
  // While the next goal is read, the last one stays. A failed read does not show it under another number.
  const shown = usable && !(failed && goalId && !isGoal(usable.goal, goalId)) ? usable : null;

  let goal: Goal | null = null;
  if (shown) {
    const card = goals.get(shown.goal.id);
    if (card) {
      // In a card, jobs and lines are only counts.
      const { jobs, lines, ...rest } = card;
      goal = { ...shown.goal, ...rest };
    } else goal = shown.goal;
  }

  const orgId = shown?.orgId;
  const projectId = goal?.projectId;
  useEffect(() => {
    if (!orgId || !projectId) return undefined;
    let cancelled = false;
    fetchGoalSystems(orgId, projectId)
      .then((rows) => {
        if (!cancelled) setSystems(rows);
      })
      .catch((error: unknown) => console.error('Could not load the systems', error));
    return () => {
      cancelled = true;
    };
  }, [orgId, projectId]);

  const shownId = goal?.id;
  useEffect(() => setProblem(''), [shownId]);
  /** The kind just chosen, shown until the goal read again has it. */
  const [picked, setPicked] = useState<GoalKind | null>(null);
  useEffect(() => setPicked(null), [shownId, goal?.kind]);
  const nowKey = goal ? `${goal.need?.kind ?? goal.stage}-${goal.stopped}` : '';
  /** The same for "Now": it fades only when its kind changes under the person's eyes. */
  const nowSeen = useRef<{ id?: string; key: string; changed: boolean }>({ key: '', changed: false });
  if (nowSeen.current.id !== shownId) nowSeen.current = { id: shownId, key: nowKey, changed: false };
  else if (nowSeen.current.key !== nowKey) nowSeen.current = { id: shownId, key: nowKey, changed: true };
  const firstId = useRef<string | undefined>(undefined);
  if (!goalId) firstId.current = undefined;
  else if (!firstId.current) firstId.current = shownId;
  else if (shownId && shownId !== firstId.current) moved.current = true;

  const refresh = useCallback(() => setAgain((n) => n + 1), []);
  const change = useCallback(
    async (call: () => Promise<unknown>) => {
      setProblem('');
      try {
        await call();
        refresh();
        return true;
      } catch (error) {
        console.error('Could not change the goal', error);
        setProblem(error instanceof Error && error.message ? error.message : 'Could not save. Try again.');
        return false;
      }
    },
    [refresh],
  );

  const project = goal ? projects.get(goal.projectId) : undefined;
  const color = goal ? getProjectColor({ id: goal.projectId, color: project?.color }) : undefined;
  const names = new Map(systems.map((s) => [s.id, s.name]));
  const at = list.findIndex((name) => name === goalId);
  const step = (by: number) => onMove(list[(at + by + list.length) % list.length]);
  const save = (patch: SaveGoal) =>
    change(() => patchGoal(orgId!, goal!.projectId, goal!.id, patch));

  const kind: NowKind | null = goal ? (goal.need?.kind ?? goal.stage) : null;
  const Now = kind ? (registeredNow(kind) ?? NOW[kind]) : null;
  const handoffs = goal?.notes.filter((note) => note.kind === 'handoff') ?? [];
  const rules = goal?.rules.filter((rule) => rule.active) ?? [];
  const systemName = goal?.systemId ? names.get(goal.systemId) : undefined;

  return (
    <Dialog
      open={Boolean(goalId)}
      onClose={onClose}
      title={goal ? goal.title : 'Goal'}
      className={`task-details-modal goal-window${goal?.stage === 'backlog' && !goal.need ? ' is-item' : ''}`}
      accentColor={color}
      style={entityAccentStyle(color)}
      description={
        goal
          ? [goal.displayId, STAGES[goal.stage], systemName, goal.featureId ? names.get(goal.featureId) : undefined]
              .filter(Boolean)
              .join(' · ')
          : undefined
      }
      eyebrow={
        project ? (
          <div className="modal-identity">
            <span className="sidebar-workspace-pip" aria-hidden="true" />
            <span className="sidebar-workspace-project">{project.name}</span>
          </div>
        ) : undefined
      }
      header={
        <>
          {needs?.position}
          {goal && project && onMap && !needs?.position ? (
            <Button size="sm" variant="quiet" icon="workflows" onClick={() => onMap(goal as unknown as GoalCard, project)}>
              Map
            </Button>
          ) : null}
          <IconButton icon="chevron-left" className="goal-window-arrow" label="Previous goal" variant="quiet" disabled={list.length < 2} onClick={() => step(-1)} />
          <IconButton icon="chevron-right" className="goal-window-arrow" label="Next goal" variant="quiet" disabled={list.length < 2} onClick={() => step(1)} />
        </>
      }
      footer={
        <>
          <p className="goal-window-note" role="status">
            {problem || needs?.note}
          </p>
          <div ref={setFooter} className="goal-window-actions" />
        </>
      }
    >
      {failed ? (
        <Notice tone="danger" title="Could not open this goal" actions={<Button onClick={refresh}>Retry</Button>}>
          {failed}
        </Notice>
      ) : null}
      {!goal && !failed ? (
        <div className="goal-window-loading" aria-busy="true" aria-label="Loading the goal">
          <Skeleton width="40%" height="1.25rem" />
          <Skeleton width="90%" height="1rem" />
          <Skeleton width="70%" height="1rem" />
        </div>
      ) : null}
      {goal && shown && Now ? (
        <motion.div
          key={goal.id}
          className="goal-window-body"
          initial={moved.current ? { opacity: 0, y: reducedMotion ? 0 : 8 } : false}
          animate={{ opacity: 1, y: 0 }}
          transition={base}
        >
          <div className="goal-window-main">
            {/* Not in the title row: on a phone it leaves the title no width. */}
            {goal.kind === 'goal' || kindOf(goal.kind) ? (
              <Select
                className="goal-kind-select"
                label="Kind"
                hideLabel
                placeholder="No kind yet"
                options={KINDS}
                value={picked ?? goal.kind}
                onSelect={async (value) => {
                  setPicked(value as GoalKind);
                  if (!(await save({ kind: value as GoalKind }))) setPicked(null);
                }}
              />
            ) : null}
            <NowFooter.Provider value={footer}>
              <motion.div
                key={nowKey}
                initial={nowSeen.current.changed ? { opacity: 0 } : false}
                animate={{ opacity: 1 }}
                transition={base}
              >
                <Now goal={goal} orgId={shown.orgId} save={save} refresh={refresh} />
              </motion.div>
            </NowFooter.Provider>
            <DesignPiece goal={goal} />
            {goal.objective ? (
              <section className="goal-part">
                <h3>Objective</h3>
                <p>{goal.objective}</p>
              </section>
            ) : null}
            <AgreedPiece goal={goal} />
            <RulesPiece goal={goal} />
            <DoneWhen goal={goal} orgId={shown.orgId} change={change} />
            <OldCard goal={goal} orgId={shown.orgId} />
          </div>
          <div className="goal-window-side">
            <JobsList jobs={goal.jobs} runs={agents} seenAt={seenAt} agents={goal.agents} marked={markedJob}
              orgId={shown.orgId} projectId={goal.projectId} />
            {goal.limits.length ? (
              <section className="goal-part">
                <h3>Limits</h3>
                <ul className="goal-plain">
                  {goal.limits.map((limit) => (
                    <li key={limit}>{limit}</li>
                  ))}
                </ul>
              </section>
            ) : null}
            {handoffs.length ? (
              <section className="goal-part">
                <h3>Handoff notes</h3>
                <ul className="goal-plain">
                  {handoffs.map((note) => {
                    const body = note.body as HandoffNote;
                    return (
                      <li key={note.id}>
                        <strong>{note.agent}:</strong> {body.done} <span>Next: {body.next}</span>
                        {body.decided ? <span> Decided: {body.decided}</span> : null}
                        {body.avoid ? <span> Avoid: {body.avoid}</span> : null}
                        {body.code ? <span> Code: {body.code}</span> : null}
                      </li>
                    );
                  })}
                </ul>
              </section>
            ) : null}
            {rules.length ? (
              <section className="goal-part">
                <h3>Rules of {systemName ?? 'the project'}</h3>
                <ul className="goal-plain">
                  {rules.map((rule) => (
                    <li key={rule.id}>{rule.text}</li>
                  ))}
                </ul>
              </section>
            ) : null}
            <LinksPiece goal={goal} orgId={shown.orgId} change={change} />
          </div>
        </motion.div>
      ) : null}
    </Dialog>
  );
}
