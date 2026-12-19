import { apiRequest } from '../api/client';
import { getRevision, listWorkflows } from './library';
import type { WorkflowMap } from './map';
import type { Visit } from './openPreview';

export type Branch = {
  branchId: string;
  persona: string;
  coverage: 'untested' | 'learned' | 'verified';
  blockers: { stepId: string; reason: string }[];
  steps: string[];
  replayRunId?: string;
};
type State = { mode: string; clef?: boolean; branches: { status: string }[] };
type Snapshot = {
  state: State & { revisionId: string; browser: string; cost: number };
  events: (Visit & {
    branchId: string; action: string; seq: number; evaluation?: unknown;
    diagnosis?: { findingId: string; reason: string };
  })[];
  reload: boolean;
};

export function readiness(branch: Branch, replay?: State) {
  if (branch.blockers.some(b => b.reason === 'AI decision required.')) return 'AI required';
  const status = replay?.branches[0]?.status;
  if (status && ['failed', 'uncertain', 'reset-failed'].includes(status)) return 'Needs review';
  if (branch.coverage === 'verified' && branch.replayRunId && replay?.mode === 'offline' &&
      status === 'passed' && !branch.blockers.length) return 'Verified';
  return branch.coverage === 'untested' ? 'Untested' : 'Learned';
}

export async function loadOffline(project: string, group: WorkflowMap['groups'][number], run: string | null, signal: AbortSignal) {
  const revision = await getRevision(project, group.workflowId, group.revision, signal);
  if (!run) {
    const page = await listWorkflows(project, { module: group.module, query: group.title, signal });
    const summary = page.summaries.find(s => s.revisionId === revision.id);
    if (summary && 'lastRunId' in summary && typeof summary.lastRunId === 'string') run = summary.lastRunId;
  }
  if (!run) return null;
  const path = (id: string) => '/projects/' + encodeURIComponent(project) + '/qa-runs/' + encodeURIComponent(id);
  const url = path(run);
  async function snapshot(id: string) {
    const result = await apiRequest<Snapshot>(path(id) + '/snapshot', { signal });
    if (result.reload || result.state.revisionId !== revision.id) throw new Error('Run evidence does not match this revision.');
    return result;
  }
  const [summary, guided] = await Promise.all([
    apiRequest<{ revisionId: string; branches: Branch[] }>(url + '/readiness', { signal }),
    snapshot(run),
  ]);
  if (summary.revisionId !== revision.id || guided.state.mode !== 'assisted') return null;
  const rows = await Promise.all(summary.branches.map(async branch => {
    const replay = branch.replayRunId ? await snapshot(branch.replayRunId) : undefined;
    const events = guided.events.filter(e => e.branchId === branch.branchId);
    const finding = (replay?.events ?? events).find(e => e.diagnosis?.findingId)?.diagnosis;
    return { branch, replay, events, finding, status: readiness(branch, replay?.state) };
  }));
  return { revision, run, url, rows, browser: guided.state.browser };
}
