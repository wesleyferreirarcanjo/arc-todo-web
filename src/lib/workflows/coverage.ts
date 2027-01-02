import { apiRequest } from '../api/client';
import type { WorkflowSummary } from './library';

export type FlowState = 'passed' | 'failed' | 'blocked' | 'running' | 'none' | 'missing' | 'skipped';
export interface CoverageTotals { total: number; covered: number; skipped: number }
export interface AppCoverage extends CoverageTotals { mapId: string; name: string; percent: number | null }
export interface CoverageWorkflow {
  workflowId: string;
  revision: number;
  name: string;
  lastResult?: WorkflowSummary['lastResult'] | null;
  lastRunId?: string | null;
}
export interface CoverageFlow {
  caseId: string;
  label: string;
  state: FlowState;
  reason?: string;
  workflows: CoverageWorkflow[];
}
export interface CoverageFeature { id: string; title: string; flows: CoverageFlow[] }
export interface CoverageModule extends CoverageTotals { id: string; title: string; features: CoverageFeature[] }
export interface MapCoverage extends AppCoverage {
  modules: CoverageModule[];
  unlinked: { workflowId: string; revision: number; name: string }[];
  stale: { featureId: string; caseId: string; workflowId: string }[];
}

const path = (projectId: string) => '/projects/' + encodeURIComponent(projectId) + '/workflows/coverage';

export async function readApps(projectId: string, signal: AbortSignal) {
  return (await apiRequest<{ apps: AppCoverage[] }>(path(projectId), { signal })).apps;
}

export function readCoverage(projectId: string, mapId: string, signal: AbortSignal) {
  return apiRequest<MapCoverage>(path(projectId) + '?mapId=' + encodeURIComponent(mapId), { signal });
}

/** A module without features first, as its flows are not known; then lowest share, one with a flow nobody tests before one that failed; nothing to test last. */
export function orderModules(modules: CoverageModule[]) {
  const share = (m: CoverageModule) => m.total ? m.covered / m.total : m.features.length ? 2 : -1;
  const untested = (m: CoverageModule) => Number(m.features.some(f => f.flows.some(flow => flow.state === 'missing')));
  return [...modules].sort((a, b) => share(a) - share(b) || untested(b) - untested(a) || a.title.localeCompare(b.title));
}

const STATE_ORDER: FlowState[] = ['failed', 'blocked', 'running', 'none', 'missing', 'passed', 'skipped'];
const gap = (flow: CoverageFlow) => flow.state !== 'passed' && flow.state !== 'skipped';

export function orderFlows(flows: CoverageFlow[]) {
  return [...flows].sort((a, b) => STATE_ORDER.indexOf(a.state) - STATE_ORDER.indexOf(b.state));
}

/** Features with a gap first; map order otherwise. */
export function orderFeatures(features: CoverageFeature[]) {
  return [...features].sort((a, b) => Number(b.flows.some(gap)) - Number(a.flows.some(gap)));
}

export function countStates(features: CoverageFeature[]) {
  const counts = Object.fromEntries(STATE_ORDER.map(state => [state, 0])) as Record<FlowState, number>;
  for (const feature of features) for (const flow of feature.flows) counts[flow.state]++;
  return counts;
}
