import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { bulkGoals, restoreGoals, type Before, type BulkAction } from '../lib/api/backlog';
import { fetchGoals, type GoalCard, type GoalProjectSummary } from '../lib/api/goals';
import { saveGoals } from '../lib/api/goalWindow';
import { deleteProjectTask } from '../lib/api/todos';
import { userMessage, WEB_ERROR } from '../lib/errors/messages';
import { changesOf, merge, putBack } from '../lib/goals/backlog';
import { useGoalsLive } from './useGoalsLive';

export type Undo = () => void;

/** The backlog of one project, or of all: read once, then kept current by the live stream and the actions. */
export function useBacklog(projects: GoalProjectSummary[], projectId: string | null) {
  const live = useGoalsLive();
  const [all, setItems] = useState<GoalCard[] | null>(null);
  const items = useMemo(() => all && all.filter((goal) => !live.gone?.has(goal.id)), [all, live.gone]);
  const [failed, setFailed] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const current = useRef<GoalCard[]>([]);
  current.current = items ?? [];
  const seen = useRef(new Map<string, GoalCard>());
  const lost = useRef(false);
  const wasConnected = useRef(false);

  const reload = useCallback(() => setAttempt((n) => n + 1), []);

  useEffect(() => {
    let active = true;
    setFailed(false);
    seen.current = new Map(live.goals);
    void (async () => {
      const all: GoalCard[] = [];
      try {
        let cursor: string | null = null;
        do {
          const page: Awaited<ReturnType<typeof fetchGoals>> = await fetchGoals({
            stage: 'backlog',
            limit: '200',
            ...(projectId ? { projectId } : {}),
            ...(cursor ? { cursor } : {}),
          });
          all.push(...page.items);
          cursor = page.next;
        } while (cursor);
        if (active) setItems(all);
      } catch (failure) {
        console.error('Could not load the backlog', failure);
        if (active) setFailed(true);
      }
    })();
    return () => {
      active = false;
    };
    // `live.goals` is only read, to know what the load already has.
  }, [projectId, attempt]);

  useEffect(() => {
    const changed = [...live.goals.values()].filter((goal) => seen.current.get(goal.id) !== goal);
    for (const goal of changed) seen.current.set(goal.id, goal);
    const own = changed.filter((goal) => !projectId || goal.projectId === projectId);
    if (own.length) setItems((now) => now && merge(now, own));
  }, [live.goals, projectId]);

  // What happened while the stream was away is only in the list.
  useEffect(() => {
    if (!live.connected) {
      lost.current = wasConnected.current;
      return;
    }
    wasConnected.current = true;
    if (lost.current) {
      lost.current = false;
      reload();
    }
  }, [live.connected, reload]);

  const orgOf = (id: string) => projects.find((row) => row.projectId === id)?.organizationId ?? '';
  const refused = (failure: unknown) => {
    console.error('Could not change the backlog', failure);
    setError(userMessage(failure, WEB_ERROR.SAVE, { thing: 'the backlog' }));
  };

  /**
   * One action on one or many items. The page changes at once and goes back when the API
   * refuses. Resolves to the one Undo of everything that was saved.
   */
  async function act(ids: string[], action: BulkAction): Promise<Undo | null> {
    const now = current.current;
    const changed = changesOf(now, ids, action);
    const before = now.filter((goal) => changed.some((next) => next.id === goal.id));
    const order = now.map((goal) => goal.id);
    setError(null);
    setItems((list) => list && merge(list, changed));

    const byProject = new Map<string, string[]>();
    for (const goal of now.filter((row) => ids.includes(row.id))) {
      byProject.set(goal.projectId, [...(byProject.get(goal.projectId) ?? []), goal.id]);
    }
    const saved: { projectId: string; rows: Before[] }[] = [];
    await Promise.all(
      [...byProject].map(async ([project, own]) => {
        try {
          const { changed: rows } = await bulkGoals(orgOf(project), project, own, action);
          saved.push({ projectId: project, rows });
        } catch (failure) {
          refused(failure);
          setItems((list) => list && putBack(list, before.filter((goal) => goal.projectId === project), order));
        }
      }),
    );
    if (!saved.length) return null;
    const projectsSaved = new Set(saved.map((entry) => entry.projectId));
    return () => void restore(saved, before.filter((goal) => projectsSaved.has(goal.projectId)), order);
  }

  async function restore(saved: { projectId: string; rows: Before[] }[], before: GoalCard[] = [], order: string[] = []) {
    setError(null);
    setItems((list) => list && putBack(list, before, order));
    try {
      await Promise.all(saved.map(({ projectId: id, rows }) => restoreGoals(orgOf(id), id, rows)));
      // Without the cards from before (a tip), only the list knows how they were.
      if (!before.length) reload();
    } catch (failure) {
      refused(failure);
      reload();
    }
  }

  /** Adds the items in one request. Its Undo removes them: there is nothing from before to restore. */
  async function add(project: string, titles: string[], systemId: string | null) {
    setError(null);
    try {
      // The API takes 50 in one request.
      const added: GoalCard[] = [];
      for (let at = 0; at < titles.length; at += 50) {
        const chunk = titles.slice(at, at + 50).map((title) => ({
          title,
          stage: 'backlog' as const,
          place: 'new' as const,
          ...(systemId ? { systemId } : {}),
        }));
        added.push(...(await saveGoals(orgOf(project), project, chunk)).items);
      }
      setItems((list) => list && merge(list, added));
      const undo = async () => {
        setItems((list) => list && list.filter((goal) => !added.some((row) => row.id === goal.id)));
        try {
          await Promise.all(added.map((goal) => deleteProjectTask(orgOf(project), project, goal.id)));
        } catch (failure) {
          refused(failure);
          reload();
        }
      };
      return { added, undo: () => void undo() };
    } catch (failure) {
      refused(failure);
      return null;
    }
  }

  return { items, failed, error, refused, reload, act, add, restore };
}
