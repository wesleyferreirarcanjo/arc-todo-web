import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { LayoutGroup } from 'framer-motion';
import { Button, EmptyState, Notice, Segmented } from 'arc-frontend/react';
import { AgentsButton } from '../components/goals/AgentsButton';
import { BoardLinks } from '../components/goals/BoardLinks';
import { BacklogView } from '../components/goals/BacklogView';
import { ForYou } from '../components/goals/ForYou';
import { GoalsMap } from '../components/goals/GoalsMap';
import { GoalsGuide } from '../components/goals/GoalsGuide';
import { PhoneTabs } from '../components/goals/PhoneTabs';
import { GoalsBoard, GoalsPath } from '../components/goals/GoalsBoard';
import { GoalWindowSlot } from '../components/goals/GoalWindowSlot';
import { PlanView } from '../components/goals/PlanView';
import { armProject, ProjectWall } from '../components/goals/ProjectWall';
import { StartTray } from '../components/goals/StartTray';
import type { GoalsSlotProps } from '../components/goals/slots';
import { loadBoardGoals } from '../hooks/useBoardGoals';
import { useGoalsLive } from '../hooks/useGoalsLive';
import { SHELL_MOBILE_QUERY, useMediaQuery } from '../hooks/useMediaQuery';
import { fetchGoalsSummary, type GoalCard, type GoalProjectSummary, type GoalStage } from '../lib/api/goals';
import { userMessage, WEB_ERROR } from '../lib/errors/messages';
import { orderNeeds } from '../lib/goals/needs';
import { applyLive, goalRef, orderProjects } from '../lib/goals/model';
import { readRoute, writeRoute, type GoalsRoute, type GoalsView } from '../lib/goals/route';
import { getGoalsStage, setGoalsStage } from '../lib/storage/appStorage';

/** The summary read once, then kept current by the live stream. */
function useGoalProjects() {
  const live = useGoalsLive();
  const [summary, setSummary] = useState<GoalProjectSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  /** Every card the stream sent: a reload of the live list forgets goals that finished. */
  const seen = useRef(new Map<string, GoalCard>());
  const order = useRef<string[]>([]);
  const asked = useRef(new Set<string>());
  const wasLost = useRef(false);
  const wasConnected = useRef(false);

  const reload = useCallback(() => setAttempt((n) => n + 1), []);

  useEffect(() => {
    let active = true;
    setError(null);
    fetchGoalsSummary().then(
      (rows) => {
        if (active) setSummary(rows);
      },
      (failure: unknown) => {
        console.error('Could not load goals', failure);
        if (active) setError(userMessage(failure, WEB_ERROR.LOAD, { thing: 'goals' }));
      },
    );
    return () => {
      active = false;
    };
  }, [attempt]);

  // Events are missed while the stream is down, so a reconnect reads the list again.
  useEffect(() => {
    if (!live.connected) {
      wasLost.current = wasConnected.current;
      return;
    }
    if (wasLost.current) {
      wasLost.current = false;
      seen.current.clear();
      reload();
    }
    wasConnected.current = true;
  }, [live.connected, reload]);

  const projects = useMemo(() => {
    if (!summary) return null;
    for (const [id, goal] of live.goals) seen.current.set(id, goal);
    for (const id of live.gone ?? []) seen.current.delete(id);
    const rows = applyLive(summary, seen.current.values(), live.gone);
    const known = new Set(order.current);
    order.current.push(...orderProjects(rows.filter((row) => !known.has(row.projectId))).map((row) => row.projectId));
    const byId = new Map(rows.map((row) => [row.projectId, row]));
    return order.current.flatMap((id) => byId.get(id) ?? []);
  }, [summary, live.goals, live.gone]);

  // A project made after the summary was read.
  useEffect(() => {
    if (!summary) return;
    for (const goal of live.goals.values()) {
      if (asked.current.has(goal.projectId) || summary.some((row) => row.projectId === goal.projectId)) continue;
      asked.current.add(goal.projectId);
      reload();
    }
  }, [summary, live.goals, reload]);

  return { projects, error, reload, goals: live.goals };
}

/** The pressed card or path button leaves with its view: the keyboard goes where the person went. */
function useProjectFocus(shown: string | null | undefined) {
  const heading = useRef<HTMLHeadingElement>(null);
  const before = useRef(shown);
  useEffect(() => {
    const from = before.current;
    before.current = shown;
    if (from === undefined || from === shown || document.activeElement !== document.body) return;
    // No scroll on opening: the cards are still moving.
    if (shown) heading.current?.focus({ preventScroll: true });
    else document.querySelector<HTMLElement>(`.goal-wall [data-project="${from}"]`)?.focus();
  }, [shown]);
  return heading;
}

export function GoalsPage() {
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const { projects, error, reload, goals } = useGoalProjects();
  const [creating, setCreating] = useState(false);
  const [starting, setStarting] = useState<string[]>([]);
  const isPhone = useMediaQuery(SHELL_MOBILE_QUERY);
  /** The phone shows one stage of a project at a time. The backlog is a view of its own. */
  const [stage, setStageState] = useState<GoalStage>(() => (getGoalsStage() as GoalStage | null) ?? 'running');
  const setStage = useCallback((next: GoalStage) => {
    setGoalsStage(next);
    setStageState(next);
  }, []);
  const [run, setRun] = useState<GoalCard[] | null>(null);

  const asked = readRoute(params);
  const project = projects?.find((row) => row.acronym.toLowerCase() === asked.project?.toLowerCase()) ?? null;
  // An unknown project is the wall.
  const route: GoalsRoute =
    asked.project && projects && !project ? { ...asked, project: null, system: null, view: 'projects' } : asked;

  // Also for a project opened by its address: going back shrinks its cards into its blocks.
  useEffect(() => {
    if (project) armProject(project.projectId);
  }, [project]);

  // Undefined until the list is read, so an address that names a project moves nothing.
  const heading = useProjectFocus(projects ? (project?.projectId ?? null) : undefined);

  const go = useCallback<GoalsSlotProps['go']>(
    (patch, options) => {
      setParams((current) => new URLSearchParams(writeRoute({ ...readRoute(current), ...patch })), options);
    },
    [setParams],
  );
  // The board's cards are read ahead, so a block of the wall can grow into its card.
  useEffect(() => void loadBoardGoals(), []);
  const openGoal = useCallback<GoalsSlotProps['openGoal']>(
    (goal) => {
      setParams((current) => {
        const now = readRoute(current);
        return new URLSearchParams(writeRoute({ ...now, goal: goalRef(goal, now.project) }));
      });
    },
    [setParams],
  );

  // Inside a project the run stays in it.
  const needs = orderNeeds((project ? [project] : (projects ?? [])).flatMap((row) => row.needs));
  const backlog = (project ? [project] : (projects ?? [])).reduce(
    (total, row) => total + row.blocks.filter((block) => block.stage === 'backlog').length,
    0,
  );
  const slot: GoalsSlotProps = { route, go, projects: projects ?? [], project, openGoal, picked: starting, onStart: setStarting };

  return (
    <div className="page-shell goals-page">
      <header className="page-header page-header-with-actions">
        <h1 ref={heading} tabIndex={-1}>{route.view !== 'projects' && projects ? <GoalsPath {...slot} /> : 'Goals'}</h1>
        <div className="tasks-page-actions">
          <BoardLinks />
          {needs.length ? (
            <span data-guide="needs">
              <Button
                variant="primary"
                icon="bell"
                onClick={() => {
                  setRun(needs);
                  openGoal(needs[0]);
                }}
              >
                Needs you {needs.length}
              </Button>
            </span>
          ) : null}
          <AgentsButton
            onOpen={(id) => {
              const goal = goals.get(id);
              if (goal) openGoal(goal);
            }}
            onProject={(id) => {
              const row = projects?.find((entry) => entry.projectId === id);
              if (row) go({ project: row.acronym, system: null, view: 'board', goal: null });
            }}
          />
          {projects?.length ? (
            <Button variant={needs.length ? 'secondary' : 'primary'} icon="plus" onClick={() => setCreating(true)}>
              New
            </Button>
          ) : null}
          {projects?.length ? (
            <GoalsGuide
              route={route}
              go={go}
              projects={projects}
              setStage={setStage}
              needs={needs.length}
              picked={starting.length}
            />
          ) : null}
        </div>
      </header>

      {error ? (
        <Notice tone="danger" title={error} data-error-code={WEB_ERROR.LOAD}>
          <Button size="sm" icon="retry" onClick={reload}>
            Retry
          </Button>
        </Notice>
      ) : null}
      {!projects && !error ? (
        <p className="status-message" role="status">
          Loading goals...
        </p>
      ) : null}
      {projects && !projects.length ? (
        <EmptyState
          icon="organizations"
          title="No projects yet"
          action={<Button onClick={() => navigate('/organizations')}>Organizations</Button>}
        />
      ) : null}

      {projects?.length ? (
        <>
          {isPhone ? (
            <PhoneTabs route={route} go={go} project={project} stage={stage} onStage={setStage} needs={needs.length} />
          ) : null}
          {route.view === 'plan' ? null : (
            <div className="goals-toolbar" hidden={isPhone}>
              <span data-guide="views">
                <Segmented
                  label="Goals view"
                  options={[
                    { value: 'projects', label: 'Projects' },
                    { value: 'board', label: 'Board' },
                    ...(project ? [{ value: 'map', label: 'Map' }] : []),
                    { value: 'backlog', label: `Backlog ${backlog}` },
                  ]}
                  value={route.view}
                  onSelect={(view) =>
                    go({
                      view: view as GoalsView,
                      system: null,
                      goal: null,
                      ...(view === 'projects' ? { project: null } : {}),
                    })
                  }
                />
              </span>
            </div>
          )}
          {/* One group for the wall and the board, so a block can grow into its card. */}
          <LayoutGroup>
            {route.view === 'projects' ? <ProjectWall {...slot} /> : null}
            {route.view === 'board' ? (
              isPhone && !project ? <ForYou {...slot} /> : <GoalsBoard {...slot} stage={isPhone ? stage : undefined} />
            ) : null}
          </LayoutGroup>
          {route.view === 'map' ? <GoalsMap key={project?.projectId} {...slot} /> : null}
          {route.view === 'backlog' ? <BacklogView {...slot} /> : null}
          <PlanView {...slot} />
          <GoalWindowSlot
            {...slot}
            creating={creating}
            onCreateClose={() => setCreating(false)}
            run={run}
            onRun={setRun}
          />
          <StartTray {...slot} goalIds={starting} onClose={() => setStarting([])} />
        </>
      ) : null}
    </div>
  );
}
