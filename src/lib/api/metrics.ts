import type {
  MetricsAgentToken,
  MetricsAppMetric,
  MetricsAppSeries,
  MetricsCreatedToken,
  MetricsResource,
  MetricsSeries,
  MetricsServer,
  MetricsWindow,
} from '../../types/metrics';
import { METRICS_WINDOWS } from '../../types/metrics';
import { apiRequest } from './client';

export { METRICS_WINDOWS };
export type { MetricsWindow };

export const METRICS_WINDOW_OPTIONS: { value: MetricsWindow; label: string }[] = [
  { value: '1h', label: 'Last hour' },
  { value: '24h', label: 'Last 24 hours' },
  { value: '7d', label: 'Last 7 days' },
  { value: '30d', label: 'Last 30 days' },
  { value: '1y', label: 'Last year' },
];

export const METRICS_DEFAULT_WINDOW: MetricsWindow = '24h';

/** Matches raw ingest (BR-MET-01). Polling faster repeats the same sample. */
export const METRICS_LIVE_REFRESH_MS = 15_000;

export function isMetricsWindow(value: string | null): value is MetricsWindow {
  return METRICS_WINDOWS.some((window) => window === value);
}

export function getServers(): Promise<MetricsServer[]> {
  return apiRequest<MetricsServer[]>('/metrics/servers');
}

export function getServerResources(
  serverId: string,
  window: MetricsWindow,
): Promise<MetricsResource[]> {
  const params = new URLSearchParams({ window });
  return apiRequest<MetricsResource[]>(
    `/metrics/servers/${encodeURIComponent(serverId)}/resources?${params}`,
  );
}

export function getServerSeries(
  serverId: string,
  window: MetricsWindow,
): Promise<MetricsSeries> {
  const params = new URLSearchParams({ window });
  return apiRequest<MetricsSeries>(
    `/metrics/servers/${encodeURIComponent(serverId)}/series?${params}`,
  );
}

export function getResourceSeries(
  resourceId: number,
  window: MetricsWindow,
): Promise<MetricsSeries> {
  const params = new URLSearchParams({ window });
  return apiRequest<MetricsSeries>(`/metrics/resources/${resourceId}/series?${params}`);
}

export function getWorkloadSeries(
  serverId: string, workload: string, window: MetricsWindow, signal: AbortSignal,
): Promise<MetricsSeries> {
  const params = new URLSearchParams({ workload, window });
  return apiRequest('/metrics/servers/' + encodeURIComponent(serverId) + '/workload?' + params, { signal });
}

export function getAgentTokens(): Promise<MetricsAgentToken[]> {
  return apiRequest<MetricsAgentToken[]>('/metrics/agent-tokens');
}

export function createAgentToken(serverName: string): Promise<MetricsCreatedToken> {
  return apiRequest<MetricsCreatedToken>('/metrics/agent-tokens', {
    method: 'POST',
    body: { serverName },
  });
}

export function revokeAgentToken(id: string): Promise<void> {
  return apiRequest<void>(`/metrics/agent-tokens/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}

export function getAppMetrics(app?: string): Promise<MetricsAppMetric[]> {
  const qs = app ? `?app=${encodeURIComponent(app)}` : '';
  return apiRequest<MetricsAppMetric[]>(`/metrics/app-metrics${qs}`);
}

export function getAppSeries(
  app: string,
  metric: string,
  window: MetricsWindow,
): Promise<MetricsAppSeries> {
  const params = new URLSearchParams({ app, metric, window });
  return apiRequest<MetricsAppSeries>(`/metrics/app-series?${params}`);
}
