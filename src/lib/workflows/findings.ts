import { apiRequest } from '../api/client';
import { getRevision } from './library';
import { runsPath, type Recorded, type RunState } from './runStream';

type Scores = {
  probabilities: Record<string, number>;
  layout: number;
  page: { choice: string; probabilities?: Record<string, number> };
};
export type Finding = Recorded & {
  intent: string;
  screenId: string;
  status: string;
  title?: string;
  observed?: string;
  diagnosis?: { findingId: string; classification: string; reason: string };
  evaluation?: {
    modelId: string;
    status: string;
    answers?: Scores;
    inputHash?: string;
  };
};
type Route = {
  findingId: string;
  status: 'created' | 'linked' | 'dismissed' | 'deferred';
  reportId?: string;
  reason?: string;
};
export type Decision = 'report' | 'dismiss' | 'defer' | 'auto';

function path(project: string, run: string) {
  return runsPath(project) + '/' + encodeURIComponent(run);
}

export function routeFinding(project: string, run: string, id: string, decision: Decision) {
  return apiRequest<Route>(path(project, run) + '/findings/' + encodeURIComponent(id) + '/route', {
    method: 'POST', body: { destinationProjectId: project, decision },
  });
}

export async function findings(project: string, run: string, signal: AbortSignal) {
  const base = path(project, run);
  const [{ events, state, reload }, routes] = await Promise.all([
    apiRequest<{ events: Finding[]; state: RunState; reload: boolean }>(base + '/snapshot', { signal }),
    apiRequest<Route[]>(base + '/findings', { signal }),
  ]);
  if (reload) throw Error('Incomplete snapshot');
  const revision = state.workflowId && state.revision
    ? await getRevision(project, state.workflowId, state.revision, signal) : undefined;
  if (revision && revision.id !== state.revisionId) throw Error('Revision mismatch');
  // A later diagnosis can update the same finding without another interaction.
  const byId = new Map<string, Finding>();
  for (const event of events) {
    const id = event.diagnosis?.findingId;
    if (!id) {
      if (event.comparison || event.verdict || ['failed', 'uncertain', 'reset-failed'].includes(event.outcome))
        byId.set('visit-' + event.seq, event);
      continue;
    }
    const first = byId.get(id);
    byId.set(id, first ? { ...first, diagnosis: event.diagnosis, status: event.status, verdict: event.verdict ?? first.verdict } : event);
  }
  return { events, items: [...byId.values()], state, routes, steps: revision?.draft.steps, pin: revision?.draft.expectedFailure };
}

export function scores(event: Finding) {
  const evaluation = event.evaluation;
  const answers = evaluation?.answers;
  return evaluation?.status === 'available' && answers && Number.isFinite(answers.layout) &&
    answers.page?.choice && Number.isFinite(answers.probabilities?.visibility) ? answers : undefined;
}
