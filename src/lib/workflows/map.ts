import { apiRequest } from '../api/client';

export interface MapState {
  id: string
  screenId: string
  stepIds?: string[]
  members?: { workflowId: string; screenId: string; stepIds: string[] }[]
  title: string
  thumbnailUrl?: string
  summary?: string
  coverage: 'fresh' | 'failed' | 'changed' | 'blocked' | 'untested' | 'unknown'
  actions?: string[]
  assertions?: string[]
  visits?: { runId: string; order: number; outcome: string }[]
}
export interface WorkflowMap {
  groups: { workflowId: string; revision: number; title: string; module: string; entryId: string }[]
  states: MapState[]
  edges: { from: string; to: string; label: string; count: number; authored: boolean; workflowIds?: string[]; error?: string }[]
  nextCursor?: string | null
  environment?: string
}

export async function readMap(projectId: string, query: URLSearchParams, signal: AbortSignal) {
  const params = new URLSearchParams();
  for (const key of ['workflow', 'revision', 'buildRef', 'cursor', 'runId']) {
    const value = query.get(key);
    if (value) params.set(key === 'workflow' ? 'workflowId' : key, value);
  }
  const fetchPage = () => apiRequest<WorkflowMap>('/projects/' + encodeURIComponent(projectId) + '/workflows/map?' + params, { signal });
  const map = await fetchPage();
  if (!map.nextCursor) return map;

  // A project page contains at most 50 workflows. Shared routes can straddle pages.
  const priority = ['untested', 'changed', 'fresh', 'unknown', 'blocked', 'failed'];
  const states = new Map(map.states.map(state => [state.id, state]));
  const edgeKey = (e: WorkflowMap['edges'][number]) => JSON.stringify([e.from, e.to, e.label, e.authored, e.error]);
  const edges = new Map(map.edges.map(edge => [edgeKey(edge), edge]));
  while (map.nextCursor) {
    params.set('cursor', map.nextCursor);
    const page = await fetchPage();
    map.groups.push(...page.groups);
    for (const state of page.states) {
      const prev = states.get(state.id);
      if (!prev) { states.set(state.id, state); continue; }
      prev.members?.push(...state.members ?? []);
      for (const key of ['stepIds', 'actions', 'assertions'] as const)
        prev[key] = [...new Set([...(prev[key] ?? []), ...(state[key] ?? [])])];
      prev.visits?.push(...state.visits ?? []);
      if (priority.indexOf(state.coverage) > priority.indexOf(prev.coverage)) prev.coverage = state.coverage;
    }
    for (const edge of page.edges) {
      const prev = edges.get(edgeKey(edge));
      if (!prev) { edges.set(edgeKey(edge), edge); continue; }
      prev.workflowIds?.push(...edge.workflowIds ?? []);
      prev.count += edge.count;
    }
    map.nextCursor = page.nextCursor;
  }
  return { ...map, states: [...states.values()], edges: [...edges.values()] };
}
