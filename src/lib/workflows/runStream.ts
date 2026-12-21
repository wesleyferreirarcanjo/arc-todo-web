import { API_BASE_URL, apiRequest, triggerBrowserDownload } from '../api/client';
import { getToken } from '../auth/tokenStorage';
import type { Visit } from './openPreview';

export type ViewportPreset = { widths: number[]; discover: boolean };
export type Recorded = Omit<Visit, 'order'> & {
  seq: number;
  attemptId?: string;
  elapsedMs?: number;
  captureReason?: string;
  viewport?: { width: number };
  layout?: {
    digest?: string;
    baselineRevision: number;
    baselineRunId?: string;
    baselineRef?: string;
    status: 'passed' | 'failed' | 'changed' | 'review';
    findings: { kind: string; target: string; expected: number; actual: number }[];
  };
  verdict?: 'matched' | 'unexpected-pass' | 'wrong-failure' | 'inconclusive';
  comparison?: {
    errorCode: 'missing' | 'text' | 'api-check';
    expected: string;
    observed: string;
    elapsedMs: number;
    deadlineMs: number;
  };
  branchId: string;
  persona: string;
  action: string;
  stepId: string;
  at: number;
  evaluation?: { band?: string };
  errors: string[];
  sourceState?: string;
  resultState?: string;
};
export type RunState = {
  runId?: string;
  viewportPlan?: ViewportPreset & { skipped: { width?: number; reason: string }[] };
  workflowId?: string;
  revision?: number;
  revisionId?: string;
  environmentRef: string;
  startedAt: number;
  active: boolean;
  browser: string;
  mode: string;
  strategy: string;
  clef: boolean;
  clefCalls: number;
  branches: { id: string; stepId: string; persona: string; status: string }[];
};
export type Live = {
  owner: boolean;
  mode: string;
  lastSeq: number;
  branchId: string;
  frame?: string;
  action?: string;
  target?: string;
  instruction?: string;
  challenge?: { id: string; target: string; consequence: string };
};
export function finished(state?: RunState) {
  return (
    !!state?.branches.length &&
    state.branches.every((b) =>
      ['passed', 'failed', 'budget', 'stopped', 'reset-failed', 'uncertain'].includes(b.status),
    )
  );
}
export type Batch = { lastSeq: number; reload: boolean; events: Recorded[]; state?: RunState };
export const runsPath = (project: string) => '/projects/' + encodeURIComponent(project) + '/qa-runs';

function read(path: string, signal?: AbortSignal) {
  return fetch(API_BASE_URL + path, {
    signal,
    cache: 'no-store',
    headers: { Authorization: 'Bearer ' + getToken() },
  });
}

export async function exportBranch(path: string, branch: string) {
  const res = await read(path + '/export/' + encodeURIComponent(branch));
  if (!res.ok) {
    const body = await res.json();
    return body.stepId ? body.stepId + ' · ' + body.reason : 'Export unavailable. Check your run access.';
  }
  triggerBrowserDownload(await res.blob(), 'workflow.spec.ts');
  return '';
}

export async function timeline(path: string, signal: AbortSignal, update: (batch: Batch) => void) {
  const snapshot = await apiRequest<Batch>(path + '/snapshot', { signal });
  if (snapshot.reload) throw Error('Incomplete snapshot');
  update(snapshot);
  let cursor = snapshot.lastSeq;
  if (finished(snapshot.state)) return;
  const response = await read(path + '/stream?afterSeq=' + cursor, signal);
  if (!response.ok || !response.body) throw Error('Stream unavailable');
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let pending = '';
  while (!signal.aborted) {
    const { value, done } = await reader.read();
    if (done) throw Error('Stream closed');
    const lines = (pending + decoder.decode(value, { stream: true })).split(/\r?\n/);
    pending = lines.pop()!;
    for (const line of lines) {
      if (!line.startsWith('data:')) continue;
      const batch: Batch = JSON.parse(line.slice(5));
      if (
        batch.reload ||
        batch.lastSeq !== cursor + batch.events.length ||
        batch.events.some((e, i) => e.seq !== cursor + i + 1)
      )
        throw Error('Missing events');
      if (batch.events.length) update(batch);
      cursor = batch.lastSeq;
      if (finished(batch.state)) return reader.cancel();
    }
  }
}
