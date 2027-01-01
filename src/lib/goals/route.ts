/** `/goals?project=<acronym>&system=<id>&view=projects|board|map|backlog|plan&goal=<number>` and back. */
export type GoalsView = 'projects' | 'board' | 'map' | 'backlog' | 'plan';

export interface GoalsRoute {
  project: string | null;
  system: string | null;
  view: GoalsView;
  /** Number of the goal in its project (`1317`), or `arc-1317` when no project is set. */
  goal: string | null;
  /** The job to mark in the open goal: an old link to a subtask (#arc-1346). */
  job?: string;
}

/** The view an address without `view` means. */
const defaultView = (project: string | null): GoalsView => (project ? 'board' : 'projects');

export function readRoute(search: string | URLSearchParams): GoalsRoute {
  const params = new URLSearchParams(search);
  const project = params.get('project')?.match(/^[a-z0-9]+$/i)?.[0] ?? null;
  const system = (project && params.get('system')) || null;
  const view = params.get('view');
  const job = params.get('job');
  return {
    ...(job ? { job } : {}),
    project,
    system,
    // A project has no wall, so `projects` with a project means its board.
    // A plan is the plan of one system.
    // A map is the map of one project.
    view: view === 'backlog' || view === 'board' || (view === 'map' && project) || (view === 'plan' && system) ? view : defaultView(project),
    goal: params.get('goal')?.match(/^([a-z0-9]+-)?\d+$/i)?.[0] ?? null,
  };
}

/** The query string, with `?`; empty for the wall of projects. */
export function writeRoute(route: GoalsRoute): string {
  const params = new URLSearchParams();
  if (route.project) params.set('project', route.project);
  if (route.project && route.system) params.set('system', route.system);
  // `projects` is only the wall, which has no project.
  if (route.view !== defaultView(route.project) && !(route.project && route.view === 'projects')) {
    params.set('view', route.view);
  }
  if (route.goal) params.set('goal', route.goal);
  if (route.goal && route.job) params.set('job', route.job);
  const query = params.toString();
  return query ? `?${query}` : '';
}
