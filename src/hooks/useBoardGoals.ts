import { useEffect, useMemo, useRef, useSyncExternalStore } from 'react';
import {
  fetchGoals,
  fetchGoalSystems,
  patchGoal,
  type GoalCard,
  type GoalPlace,
  type GoalStage,
  type GoalSystem,
} from '../lib/api/goals';
import { useGoalsLive, type GoalProject } from './useGoalsLive';

/** A move by hand, shown until the stream says something newer about that goal. */
type Moved = { card: GoalCard; seen: GoalCard | undefined };

interface State {
  goals: Map<string, GoalCard> | null;
  moved: Map<string, Moved>;
  systems: Map<string, GoalSystem[]>;
  failed: boolean;
}

const EMPTY: State = { goals: null, moved: new Map(), systems: new Map(), failed: false };
let state = EMPTY;
let loading: Promise<void> | null = null;
const asked = new Set<string>();
const listeners = new Set<() => void>();

function set(patch: Partial<State>) {
  state = { ...state, ...patch };
  listeners.forEach((listener) => listener());
}

/**
 * Every goal the person can read, kept for the whole app: the board needs its cards in the same
 * frame the wall leaves, or a block cannot grow into its card.
 * ponytail: all goals are held in the browser; past a few thousand, fetch by `projectId` and
 * preload the project under the pointer.
 */
export function loadBoardGoals(): Promise<void> {
  return (loading ??= (async () => {
    const goals = new Map<string, GoalCard>();
    const first = !state.goals;
    try {
      let cursor: string | null = null;
      do {
        const page: Awaited<ReturnType<typeof fetchGoals>> = await fetchGoals({
          limit: '200',
          ...(cursor ? { cursor } : {}),
        });
        for (const goal of page.items) goals.set(goal.id, goal);
        cursor = page.next;
        if (first && cursor) set({ goals: new Map(goals) });
      } while (cursor);
      set({ goals, moved: new Map(), failed: false });
    } catch (error) {
      console.error('Could not load the board', error);
      set({ failed: true });
    } finally {
      loading = null;
    }
  })());
}

export function resetBoardGoals() {
  state = EMPTY;
  loading = null;
  asked.clear();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

export function useBoardGoals() {
  const live = useGoalsLive();
  const stored = useSyncExternalStore(subscribe, () => state);
  const wasConnected = useRef(false);
  const lost = useRef(false);

  useEffect(() => void loadBoardGoals(), []);
  // What happened while the stream was away is only in the list.
  useEffect(() => {
    if (!live.connected) {
      if (wasConnected.current) lost.current = true;
      return;
    }
    wasConnected.current = true;
    if (lost.current) {
      lost.current = false;
      void loadBoardGoals();
    }
  }, [live.connected]);

  const goals = useMemo(() => {
    if (!stored.goals) return null;
    const all = new Map(stored.goals);
    for (const [id, goal] of live.goals) all.set(id, goal);
    for (const [id, moved] of stored.moved) if (live.goals.get(id) === moved.seen) all.set(id, moved.card);
    for (const id of live.gone ?? []) all.delete(id);
    return [...all.values()];
  }, [stored.goals, stored.moved, live.goals, live.gone]);

  /** Moves a card at once and takes it back when the API refuses. */
  const move = async (goal: GoalCard, orgId: string, stage: GoalStage) => {
    const place: GoalPlace | undefined = stage === 'backlog' ? 'next' : undefined;
    const card: GoalCard = { ...goal, stage, place: place ?? goal.place };
    set({ moved: new Map(state.moved).set(goal.id, { card, seen: live.goals.get(goal.id) }) });
    try {
      await patchGoal(orgId, goal.projectId, goal.id, { stage, ...(place ? { place } : {}) });
    } catch (error) {
      const moved = new Map(state.moved);
      moved.delete(goal.id);
      set({ moved });
      throw error;
    }
  };

  return { goals, failed: stored.failed, move };
}

/** The systems and features of the given projects, each read once. */
export function forgetGoalSystems(projectId: string): void {
  asked.delete(projectId);
}

export function useGoalSystems(projects: GoalProject[]): Map<string, GoalSystem[]> {
  const stored = useSyncExternalStore(subscribe, () => state);
  const key = projects.map((project) => project.projectId).join();

  useEffect(() => {
    // ponytail: one read per project on the board; a systems list on the goals API would be one.
    for (const project of projects) {
      if (asked.has(project.projectId)) continue;
      asked.add(project.projectId);
      fetchGoalSystems(project.organizationId, project.projectId).then(
        (rows) => set({ systems: new Map(state.systems).set(project.projectId, rows) }),
        (error: unknown) => {
          asked.delete(project.projectId);
          console.error('Could not load the systems', error);
        },
      );
    }
    // `key` stands for `projects`, which is a new array on every render.
  }, [key]);

  return stored.systems;
}
