import { useEffect, useRef, useSyncExternalStore } from 'react';
import { fetchRecentRuns, type AgentRun } from '../lib/api/agentRuns';
import {
  fetchGoals,
  fetchGoalsSummary,
  streamGoals,
  type GoalCard,
  type GoalProjectSummary,
  type IdeaStreamEvent,
} from '../lib/api/goals';
import { isOver, runState } from '../lib/goals/runState';

export const GOALS_RECONNECT_MS = 5_000;
/** The API sends a heartbeat every 15 s: this much silence means the connection is dead. */
const SILENT_MS = 45_000;
const TICK_MS = 1_000;
/** Between two calls an agent may think or edit for minutes: this long it is listed as quiet. */
const RECENT_MS = 10 * 60_000;

export type GoalProject = Pick<GoalProjectSummary, 'projectId' | 'organizationId' | 'name' | 'acronym' | 'color'>;

export interface GoalsLive {
  /** Running goals and goals that need the person, plus every goal the stream sent since. */
  goals: Map<string, GoalCard>;
  /** Cards that are no card any more: they became steps of a module, or were taken back. */
  gone?: ReadonlySet<string>;
  /** Agents at work now, on a goal or not (`runState`). */
  runs: AgentRun[];
  /** Agents without news, lost or stopped, and when they were last heard. */
  quiet?: { run: AgentRun; seenAt: number }[];
  /** When each agent was last heard, by this browser's clock. */
  seenAt?: Map<string, number>;
  /** Goals with an open need. */
  needs: number;
  /** False until the stream and the list are both in, and again as soon as either is lost. */
  connected: boolean;
  projects: Map<string, GoalProject>;
}

const EMPTY: GoalsLive = { goals: new Map(), runs: [], needs: 0, connected: false, projects: new Map() };

/** Null: the connection came back, so anything may have changed meanwhile. */
type IdeaListener = (change: IdeaStreamEvent | null) => void;
const ideaListeners = new Set<IdeaListener>();

/** One connection for the whole app, shared by every caller. */
function createStore() {
  const listeners = new Set<() => void>();
  let goals = EMPTY.goals;
  let gone: ReadonlySet<string> = new Set();
  let projects = EMPTY.projects;
  let runs = new Map<string, { run: AgentRun; seenAt: number }>();
  let snapshot = EMPTY;
  let open = false;
  let loaded = false;
  let closed = false;
  let generation = 0;
  let lastFrame = 0;
  /** A connection was lost, and ideas may have changed since. */
  let dropped = false;
  let close: () => void = () => undefined;
  let retry: ReturnType<typeof setTimeout> | undefined;
  /** Ids the stream changed while the list was being read: the list is older than they are. */
  let touched = new Set<string>();

  type Seen = { run: AgentRun; seenAt: number };
  const stateOf = (seen: Seen) => runState(seen.run, seen.seenAt, Date.now());
  const atWork = (seen: Seen) => ['working', 'stopping'].includes(stateOf(seen));
  const signature = () => [...runs].map(([id, seen]) => `${id}:${stateOf(seen)}`).join();
  let states = '';

  /** A stopped or lost agent leaves once another one holds its job. */
  const drop = (jobId: string, but?: string) => {
    for (const [id, seen] of runs) if (id !== but && seen.run.job_id === jobId && isOver(stateOf(seen))) runs.delete(id);
  };

  const emit = () => {
    for (const seen of [...runs.values()]) {
      if (seen.run.job_id && !isOver(stateOf(seen))) drop(seen.run.job_id, seen.run.id);
    }
    states = signature();
    snapshot = {
      goals,
      gone,
      projects,
      runs: [...runs.values()].filter(atWork).map((seen) => seen.run),
      quiet: [...runs.values()].filter((seen) => !atWork(seen)),
      seenAt: new Map([...runs].map(([id, seen]) => [id, seen.seenAt])),
      needs: [...goals.values()].filter((goal) => goal.need).length,
      connected: open && loaded,
    };
    listeners.forEach((listener) => listener());
  };

  const setRun = (run: AgentRun, seenAt: number) => {
    const old = runs.get(run.id);
    // A frame without news (a message, an end) does not count as hearing from the agent.
    if (old && run.last_seen_at && old.run.last_seen_at === run.last_seen_at) seenAt = old.seenAt;
    if (run.state === 'done' && run.job_id) drop(run.job_id, run.id);
    // An agent that finished its job and then ended is only history.
    if (run.end_kind && (run.state === 'done' || !run.job_id)) {
      runs.delete(run.id);
      return;
    }
    // A finished job leaves its agent free, not gone.
    runs.set(run.id, { run: run.state === 'done' ? { ...run, task_id: null, job_id: null, step: null } : run, seenAt });
  };

  const lost = () => {
    generation += 1;
    close();
    open = false;
    loaded = false;
    dropped = true;
    // Every list is read again after this, and one of these may be a card again by then.
    gone = new Set();
    window.dispatchEvent(new CustomEvent('arc-todo:api-unreachable'));
    emit();
    clearTimeout(retry);
    retry = setTimeout(connect, GOALS_RECONNECT_MS);
    lastFrame = 0;
  };

  const load = async (mine: number) => {
    touched = new Set();
    // After a lost connection the old cards may be out of date.
    const keep = loaded;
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
      const recent = await fetchRecentRuns().catch((error: unknown) => {
        console.error('Could not load working agents', error);
        return { runs: [] as AgentRun[] };
      });
      if (stale()) return;

      const nextGoals = new Map(cards.filter((card) => !gone.has(card.id)).map((card) => [card.id, card]));
      for (const [id, card] of goals) {
        // The lists leave out a goal that is done, and the board's own copy may still say running.
        const rests = keep && !nextGoals.has(id) && card.stage !== 'running' && !card.need;
        if (touched.has(id) || rests) nextGoals.set(id, card);
      }
      goals = nextGoals;
      projects = new Map(summary.map((project) => [project.projectId, project]));

      for (const id of runs.keys()) if (!touched.has(id)) runs.delete(id);
      const now = Date.now();
      for (const run of recent.runs) {
        const seenAt = Math.min(now, Date.parse(run.last_seen_at) || now);
        // A stopped or lost agent stays as long as the API lists it.
        if (!touched.has(run.id) && (now - seenAt <= RECENT_MS || isOver(runState(run, seenAt, now)))) setRun(run, seenAt);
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
          if (dropped) {
            dropped = false;
            ideaListeners.forEach((listener) => listener(null));
          }
        }
        if (event === 'idea') {
          ideaListeners.forEach((listener) => listener(data as IdeaStreamEvent));
        } else if (event === 'goal') {
          const card = data as GoalCard;
          touched.add(card.id);
          goals = new Map(goals).set(card.id, card);
          if (gone.has(card.id)) gone = new Set([...gone].filter((id) => id !== card.id));
          emit();
          // A project made after the list was read.
          if (loaded && !projects.has(card.projectId)) void load(mine);
        } else if (event === 'gone') {
          const { id } = data as { id: string };
          goals = new Map(goals);
          goals.delete(id);
          gone = new Set(gone).add(id);
          emit();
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
    for (const [id, seen] of runs) {
      if (now - seen.seenAt > RECENT_MS && !(seen.run.job_id && isOver(stateOf(seen)))) runs.delete(id);
    }
    if (signature() !== states) emit();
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

/** Tells a page that an idea changed, over the same connection as the goals. */
export function useIdeaChanges(onChange: IdeaListener): void {
  const latest = useRef(onChange);
  latest.current = onChange;
  useEffect(() => {
    const listener: IdeaListener = (change) => latest.current(change);
    ideaListeners.add(listener);
    const off = subscribe(() => undefined);
    return () => {
      ideaListeners.delete(listener);
      off();
    };
  }, []);
}
