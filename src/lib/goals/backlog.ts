/** Groups, words and the at-once changes of the backlog (#arc-1328). */
import type { BulkAction } from '../api/backlog';
import type { GoalCard, GoalPlace, GoalSize, GoalSystem } from '../api/goals';

export type Level = 'all' | 'project' | 'system';

/** How many rows a group of Later shows before "Show n more". */
export const SHOWN = 8;

export const SIZE: Record<GoalSize, string> = { small: 'Small', medium: 'Medium', large: 'Large' };
export const PLACE: Record<GoalPlace, string> = { new: 'New', next: 'Next', later: 'Later', dropped: 'Dropped' };

/** Without a place, nobody sorted it yet. */
export const placeOf = (goal: GoalCard): GoalPlace => goal.place ?? 'new';

/** `name` makes a header. Without it the rows sit right under the section. */
export interface Group {
  key: string;
  name?: string;
  projectId?: string;
  items: GoalCard[];
}

export interface Groups {
  new: Group[];
  next: Group[];
  later: Group[];
  dropped: GoalCard[];
}

export interface Names {
  projects: { projectId: string; name: string }[];
  /** Systems and features, flat: a feature has `parentId`. */
  systems: GoalSystem[];
}

const byPosition = (a: GoalCard, b: GoalCard) =>
  (a.position ?? Number.MAX_VALUE) - (b.position ?? Number.MAX_VALUE);

export function groupsOf(items: GoalCard[], level: Level, names: Names): Groups {
  const inPlace = (place: GoalPlace) => items.filter((goal) => placeOf(goal) === place);
  const next = [...inPlace('next')].sort(byPosition);
  const later = inPlace('later');

  const byProject = (place: string, goals: GoalCard[]): Group[] =>
    names.projects.flatMap(({ projectId, name }) => {
      const own = goals.filter((goal) => goal.projectId === projectId);
      return own.length ? [{ key: `${place}-${projectId}`, name, projectId, items: own }] : [];
    });
  /** Order only has meaning inside a project. */
  const flat = (place: string, goals: GoalCard[]): Group[] =>
    level === 'all' ? byProject(place, goals) : goals.length ? [{ key: place, items: goals }] : [];

  /** Later is by the next level down: projects, systems or features. */
  const down = (): Group[] => {
    if (level === 'all') return byProject('later', later);
    const idOf = (goal: GoalCard) => (level === 'project' ? goal.systemId : goal.featureId);
    const rows = names.systems.filter((row) => (level === 'project' ? !row.parentId : !!row.parentId));
    const groups = rows.map((row) => ({
      key: `later-${row.id}`,
      name: row.name,
      items: later.filter((goal) => idOf(goal) === row.id),
    }));
    const known = new Set(rows.map((row) => row.id));
    const loose = later.filter((goal) => !known.has(idOf(goal) ?? ''));
    return [...groups, { key: 'later-loose', name: 'Not placed yet', items: loose }].filter((group) => group.items.length);
  };

  return { new: flat('new', inPlace('new')), next: flat('next', next), later: down(), dropped: inPlace('dropped') };
}

/** "Next, small" or "Drop it". */
export function suggestionText(suggestion: NonNullable<GoalCard['suggestion']>): string {
  return suggestion.place === 'dropped' ? 'Drop it' : `${PLACE[suggestion.place]}, ${suggestion.size}`;
}

/** What stands between this item and the work. */
export function readiness(goal: GoalCard): string {
  if (goal.need) return 'Needs 1 answer';
  if (goal.waitsFor.length) return `Waits for ${goal.waitsFor.join(', ')}`;
  if (goal.size === 'small') return 'Can start now';
  if (goal.size === 'medium') return 'Needs a talk';
  return goal.size === 'large' ? 'Split it first' : '';
}

/** Where it belongs, without what the headers above already say. */
export function whereText(goal: GoalCard, level: Level, systems: GoalSystem[]): string {
  const nameOf = (id: string | null) => systems.find((row) => row.id === id)?.name;
  const system = nameOf(goal.systemId);
  const feature = nameOf(goal.featureId);
  if (level === 'system') return feature ?? 'Not placed yet';
  if (placeOf(goal) === 'later' && level === 'project') return feature ?? '';
  if (!system) return placeOf(goal) === 'new' ? 'Not placed yet' : '';
  return [system, feature].filter(Boolean).join(' · ');
}

/** One title for each pasted line, without list marks. */
export function titlesOf(text: string): string[] {
  return text
    .split('\n')
    .map((line) => line.replace(/^\s*([-*•]|\d+[.)])\s+/, '').trim())
    .filter(Boolean);
}

/** The ids from `anchor` to `id` in the order on the screen; only `id` without an anchor. */
export function rangeOf(shown: string[], anchor: string | null, id: string): string[] {
  const from = anchor ? shown.indexOf(anchor) : -1;
  const to = shown.indexOf(id);
  return from < 0 || to < 0 ? [id] : shown.slice(Math.min(from, to), Math.max(from, to) + 1);
}

/**
 * What the page shows at once, before the API answers: each goal that changes, as it will be.
 * The live stream and the next load bring the API's own values.
 */
export function changesOf(items: GoalCard[], ids: string[], action: BulkAction): GoalCard[] {
  const picked = items.filter((goal) => ids.includes(goal.id));
  if (typeof action === 'object' && 'before' in action) {
    const moved = picked[0];
    if (!moved) return [];
    const list = items
      .filter((goal) => goal.projectId === moved.projectId && placeOf(goal) === 'next' && goal.id !== moved.id)
      .sort(byPosition);
    const at = action.before ? list.findIndex((goal) => goal.id === action.before) : -1;
    list.splice(at < 0 ? list.length : at, 0, moved);
    return list.map((goal, position) => ({ ...goal, position }));
  }
  return picked.map((goal) => {
    if (action === 'plan') {
      return { ...goal, stage: goal.size === 'small' && goal.lines.total ? 'ready' : 'discuss' };
    }
    if (action === 'accept') {
      const to = goal.suggestion;
      return to
        ? { ...goal, place: to.place, size: to.size, systemId: to.systemId ?? goal.systemId, suggestion: null }
        : goal;
    }
    // At the end of its new group.
    return 'place' in action ? { ...goal, place: action.place, position: null } : { ...goal, size: action.size };
  });
}

/** Each goal replaced where it is, or added on top; one that left the backlog goes away. */
export function merge(items: GoalCard[], changed: GoalCard[]): GoalCard[] {
  const next = new Map(changed.map((goal) => [goal.id, goal]));
  const known = new Set(items.map((goal) => goal.id));
  return [
    ...changed.filter((goal) => !known.has(goal.id)),
    ...items.map((goal) => next.get(goal.id) ?? goal),
  ].filter((goal) => goal.stage === 'backlog');
}

/** `merge` for an Undo: each goal also returns to where it was in the list. */
export function putBack(items: GoalCard[], before: GoalCard[], order: string[]): GoalCard[] {
  return merge(items, before).sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
}
