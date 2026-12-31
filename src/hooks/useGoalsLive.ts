import { useSyncExternalStore } from 'react';
import { fetchAgentRuns, type AgentRun } from '../lib/api/agentRuns';
import {
  fetchGoals,
  fetchGoalsSummary,
  streamGoals,
  type GoalCard,
  type GoalProjectSummary,
} from '../lib/api/goals';
import { AGENT_RUN_ACTIVE_MS } from './useAgentRuns';

export const GOALS_RECONNECT_MS = 5_000;
/** The API sends a heartbeat every 15 s: this much silence means the connection is dead. */
const SILENT_MS = 45_000;
const TICK_MS = 1_000;

export type GoalProject = Pick<GoalProjectSummary, 'projectId' | 'organizationId' | 'name' | 'acronym' | 'color'>;

export interface GoalsLive {
  /** Running goals and goals that need the person, plus every goal the stream sent since. */
  goals: Map<string, GoalCard>;
  runs: AgentRun[];
  /** Goals with an open need. */
  needs: number;
  /** False until the stream and the list are both in, and again as soon as either is lost. */
  connected: boolean;
  projects: Map<string, GoalProject>;
}

const EMPTY: GoalsLive = { goals: new Map(), runs: [], needs: 0, connected: false, projects: new Map() };

/** One connection for the whole app, shared by every caller. */
function createStore() {
  const listeners = new Set<() => void>();
  let goals = EMPTY.goals;
  let projects = EMPTY.projects;
  let runs = new Map<string, { run: AgentRun; seenAt: number }>();
  let snapshot = EMPTY;
  let open = false;
  let loaded = false;
  let closed = false;
  let generation = 0;
  let lastFrame = 0;
  let close: () => void = () => undefined;
  let retry: ReturnType<typeof setTimeout> | undefined;
  /** Ids the stream changed while the list was being read: the list is older than they are. */
  let touched = new Set<string>();

  const emit = () => {
    snapshot = {
      goals,
      projects,
      runs: [...runs.values()].map((seen) => seen.run),
      needs: [...goals.values()].filter((goal) => goal.need).length,
      connected: open && loaded,
    };
    listeners.forEach((listener) => listener());
  };

  const setRun = (run: AgentRun, seenAt: number) => {
    if (run.state === 'done') runs.delete(run.id);
    else runs.set(run.id, { run, seenAt });
  };

  const lost = () => {
    generation += 1;
    close();
    open = false;
    loaded = false;
    window.dispatchEvent(new CustomEvent('arc-todo:api-unreachable'));
    emit();
    clearTimeout(retry);
    retry = setTimeout(connect, GOALS_RECONNECT_MS);
    lastFrame = 0;
  };

  const load = async (mine: number) => {
    touched = new Set();
    const stale = () => closed || mine !== generation;
    try {
      const summary = await fetchGoalsSummary();
      const cards = summary.flatMap((project) => project.needs);
      let cursor: string | null = null;
      do {
        const page: Awaited<ReturnType<typeof fetchGoals>> = await fetchGoals({
          stage: 'running',
          limit: '200',
          ...(cursor ? { cursor } : {}),
        });
        cards.push(...page.items);
        cursor = page.next;
      } while (cursor);
      // ponytail: one agent-runs read per project with a running goal; a run list on the
      // goals API would make this one call.
      const busy = summary.filter((project) =>
        cards.some((card) => card.stage === 'running' && card.projectId === project.projectId),
      );
      const lists = await Promise.all(
        busy.map((project) =>
          fetchAgentRuns(project.organizationId, project.projectId).catch((error: unknown) => {
            console.error('Could not load working agents', error);
            return { runs: [] as AgentRun[] };
          }),
        ),
      );
      if (stale()) return;

      const nextGoals = new Map(cards.map((card) => [card.id, card]));
      for (const [id, card] of goals) if (touched.has(id)) nextGoals.set(id, card);
      goals = nextGoals;
      projects = new Map(summary.map((project) => [project.projectId, project]));

      for (const id of runs.keys()) if (!touched.has(id)) runs.delete(id);
      const now = Date.now();
      for (const run of lists.flatMap((list) => list.runs)) {
        const seenAt = Math.min(now, Date.parse(run.last_seen_at) || now);
        if (!touched.has(run.id) && now - seenAt <= AGENT_RUN_ACTIVE_MS) setRun(run, seenAt);
      }

      loaded = true;
      if (open) window.dispatchEvent(new CustomEvent('arc-todo:api-reachable'));
      emit();
    } catch (error) {
      if (stale()) return;
      console.error('Could not load goals', error);
      lost();
    }
  };

  function connect() {
    const mine = ++generation;
    lastFrame = Date.now();
    close = streamGoals(
      (event, data) => {
        if (mine !== generation) return;
        lastFrame = Date.now();
        if (!open) {
          open = true;
          if (loaded) {
            window.dispatchEvent(new CustomEvent('arc-todo:api-reachable'));
            emit();
          }
        }
        if (event === 'goal') {
          const card = data as GoalCard;
          touched.add(card.id);
          goals = new Map(goals).set(card.id, card);
          emit();
          // A project made after the list was read.
          if (loaded && !projects.has(card.projectId)) void load(mine);
        } else if (event === 'run') {
          const run = data as AgentRun;
          touched.add(run.id);
          setRun(run, Date.now());
          emit();
        } else if (event === 'need') {
          void load(mine);
        }
      },
      () => {
        if (!closed && mine === generation) lost();
      },
    );
    void load(mine);
  }

  const tick = setInterval(() => {
    const now = Date.now();
    if (lastFrame && now - lastFrame > SILENT_MS) {
      lost();
      return;
    }
    let pruned = false;
    for (const [id, seen] of runs) {
      if (now - seen.seenAt > AGENT_RUN_ACTIVE_MS) pruned = runs.delete(id);
    }
    if (pruned) emit();
  }, TICK_MS);
  connect();

  return {
    listeners,
    get: () => snapshot,
    stop() {
      closed = true;
      close();
      clearTimeout(retry);
      clearInterval(tick);
    },
  };
}

let store: ReturnType<typeof createStore> | null = null;

function subscribe(listener: () => void) {
  const owned = (store ??= createStore());
  owned.listeners.add(listener);
  return () => {
    owned.listeners.delete(listener);
    if (owned.listeners.size === 0) {
      owned.stop();
      store = null;
    }
  };
}

export function useGoalsLive(): GoalsLive {
  return useSyncExternalStore(subscribe, () => store?.get() ?? EMPTY);
}
