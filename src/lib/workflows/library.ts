export interface WorkflowScreen {
  id: string;
  version: number;
  description: string;
  maskedImageRef?: string;
}

export const actions = [
  'navigate',
  'click',
  'fill',
  'select',
  'check',
  'assert',
  'wait',
  'manual',
  'pass',
  'fail',
] as const;
export interface WorkflowDraft {
  expectedFailure?: {
    stepId: string;
    errorCode: 'missing' | 'text' | 'api-check';
    observedValue?: string;
  };
  module: string;
  journey: string;
  entry: string;
  screens: WorkflowScreen[];
  steps: {
    id: string;
    action: (typeof actions)[number];
    target: string;
    screenId: string;
    preconditions: string[];
    outcome: { expected: string[]; forbidden: string[]; deadlineMs: number };
    checkpoint: 'none' | 'manual' | 'automatic';
    requiresAi: boolean;
    onTargetChange?: 'stop' | 'manual';
    includeInClef?: boolean;
    sideEffects: string[];
    dependencies?: { repository: string; ref: string; fingerprint: string }[];
  }[];
  edges: { from: string; to: string; condition: string; maxVisits?: number }[];
  personaRefs: string[];
  environmentRef: string;
  setupRef: string;
  mode: 'offline' | 'assisted' | 'autonomous';
  budgets: { maxSteps: number; timeoutMs: number };
  provenance: string;
}
export type WorkflowStep = WorkflowDraft['steps'][number];
export interface WorkflowRevision {
  id: string;
  projectId: string;
  workflowId: string;
  revision: number;
  draft: WorkflowDraft;
  createdAt: string;
  authorId: string | null;
}
export interface WorkflowSummary {
  workflowId: string;
  revisionId: string;
  revision: number;
  publishedRevision: number | null;
  lastRunId?: string | null;
  lastResult?: 'running' | 'failed' | 'passed' | 'blocked';
  name: string;
  module: string;
}
export interface LibraryPage {
  summaries: WorkflowSummary[];
  moduleCounts: { module: string; count: number }[];
  nextCursor: string | null;
}
import { apiRequest } from '../api/client';
const path = (projectId: string) =>
  '/projects/' + encodeURIComponent(projectId) + '/workflows';
export function listWorkflows(
  projectId: string,
  options: {
    query?: string;
    module?: string;
    cursor?: string;
    limit?: number;
    order?: string;
    result?: string;
    signal?: AbortSignal;
  } = {},
) {
  const { signal, ...params } = options;
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params))
    if (value != null && value !== '') query.set(key, String(value));
  return apiRequest<LibraryPage>(path(projectId) + '?' + query, { signal });
}
export function getRevision(
  projectId: string,
  id: string,
  revision: number,
  signal?: AbortSignal,
) {
  return apiRequest<WorkflowRevision>(
    path(projectId) + '/' + encodeURIComponent(id) + '/revisions/' + revision,
    { signal },
  );
}
export function saveRevision(
  projectId: string,
  id: string,
  baseRevision: number,
  draft: WorkflowDraft,
) {
  return apiRequest<WorkflowRevision>(
    path(projectId) + '/' + encodeURIComponent(id) + '/revisions',
    { method: 'POST', body: { baseRevision, draft } },
  );
}

/** One workflow in the cross-project library; projects lists only links the caller can open. */
export interface LibraryEntry {
  workflowId: string;
  revisionId: string | null;
  revision: number;
  publishedRevision: number | null;
  name: string | null;
  module: string | null;
  changed: string | null;
  projects: { id: string; name: string; organizationId: string }[];
}
export interface WorkflowLibrary {
  workflows: LibraryEntry[];
  /** Server-derived: only the library owner may create standalone workflows and change links. */
  canManage: boolean;
}
export function listLibrary(signal?: AbortSignal) {
  return apiRequest<WorkflowLibrary>('/workflows', { signal });
}
export function createWorkflow(draft: WorkflowDraft, projectIds: string[]) {
  return apiRequest<LibraryEntry>('/workflows', {
    method: 'POST',
    body: { draft, projectIds },
  });
}
export function setWorkflowProjects(workflowId: string, projectIds: string[]) {
  return apiRequest<LibraryEntry>(
    '/workflows/' + encodeURIComponent(workflowId) + '/projects',
    { method: 'PUT', body: { projectIds } },
  );
}
