import type { MapState, WorkflowMap } from './map';

export type Visit = NonNullable<MapState['visits']>[number] & {
  action?: string;
  stepId?: string;
  sourceState?: string;
  before?: string;
  after?: string;
  geometry?: { width: number; height: number; x?: number; y?: number };
};
export interface InspectionState extends MapState {
  stepIds?: string[];
  visits?: Visit[];
  approvedPage?: string;
  resultVisit?: Visit;
  liveRunId?: string;
}

type Destination =
  | { kind: 'page'; href: string }
  | { kind: 'checkpoint'; visit: Visit }
  | { kind: 'live'; runId: string }
  | { kind: 'unavailable'; reason: string };

// Never derive a link from an action target or resume a paused runner.
export function openPreview(screenId: string, stateId: string, intent: InspectionState): Destination {
  if (screenId !== intent.screenId || stateId !== intent.id)
    return { kind: 'unavailable', reason: 'Select a screen from this revision.' };
  if (intent.liveRunId) return { kind: 'live', runId: intent.liveRunId };
  if (intent.approvedPage) {
    try {
      const url = new URL(intent.approvedPage);
      if (url.protocol === 'https:' && !url.username && !url.password && !url.search && !url.hash && url.href === intent.approvedPage)
        return { kind: 'page', href: url.href };
    } catch {
      return { kind: 'unavailable', reason: 'Check the approved page address.' };
    }
  }
  const visit = intent.visits?.slice().reverse().find(v => v.before);
  if (!visit && intent.resultVisit?.after) return { kind: 'checkpoint', visit: intent.resultVisit };
  if (visit) return { kind: 'checkpoint', visit };
  return { kind: 'unavailable', reason: 'No approved page or recorded checkpoint. Record this state in a run first.' };
}

export function branches(id: string, edges: WorkflowMap['edges']) {
  const distinct = new Map<string, WorkflowMap['edges'][number]>();
  for (const edge of edges) {
    if (edge.from === id && edge.to !== id && (edge.authored || !distinct.has(edge.to)))
      distinct.set(edge.to, edge);
  }
  return [...distinct.values()];
}
