import { apiRequest } from '../api/client';

export interface MapState {
  id: string
  screenId: string
  stepIds?: string[]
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
  edges: { from: string; to: string; label: string; count: number; authored: boolean; error?: string }[]
  nextCursor?: string | null
  environment?: string
}

export function readMap(projectId: string, query: URLSearchParams, signal: AbortSignal) {
  const params = new URLSearchParams();
  for (const key of ['workflow', 'revision', 'buildRef', 'cursor', 'runId']) {
    const value = query.get(key);
    if (value) params.set(key === 'workflow' ? 'workflowId' : key, value);
  }
  return apiRequest<WorkflowMap>('/projects/' + encodeURIComponent(projectId) + '/workflows/map?' + params, { signal });
}
