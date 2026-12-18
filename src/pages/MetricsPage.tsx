import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ErrorAlert } from '../components/ErrorAlert';
import { MetricsIcon } from '../components/icons';
import { PageFiltersToolbar } from '../components/PageFiltersToolbar';
import { serverStatusLabel } from '../components/metrics/format';
import { MetricsCpuBreakdown } from '../components/metrics/MetricsCpuBreakdown';
import { MetricsHostSummary } from '../components/metrics/MetricsHostSummary';
import { MetricsResourceTable } from '../components/metrics/MetricsResourceTable';
import { MetricsSeriesChart } from '../components/metrics/MetricsSeriesChart';
import { MetricsServerList } from '../components/metrics/MetricsServerList';
import { MetricsAppPanel } from '../components/metrics/MetricsAppPanel';
import { MetricsTokenPanel } from '../components/metrics/MetricsTokenPanel';
import {
  createAgentToken,
  getAgentTokens,
  getResourceSeries,
  getServerResources,
  getServers,
  getServerSeries,
  isMetricsWindow,
  METRICS_DEFAULT_WINDOW,
  METRICS_LIVE_REFRESH_MS,
  METRICS_WINDOW_OPTIONS,
  revokeAgentToken,
} from '../lib/api/metrics';
import { userMessage, WEB_ERROR } from '../lib/errors/messages';
import type {
  MetricsAgentToken,
  MetricsResource,
  MetricsSeries,
  MetricsServer,
  MetricsWindow,
} from '../types/metrics';

const EMPTY_SERVERS =
  'No servers yet. Create an agent token and install the agent on a server.';

type MetricsTab = 'servers' | 'apps' | 'tokens';

function readTab(value: string | null): MetricsTab {
  if (value === 'tokens') {
    return 'tokens';
  }
  return value === 'apps' ? 'apps' : 'servers';
}

function readResource(value: string | null): number | null {
  if (!value) {
    return null;
  }
  const parsed = Number.parseInt(value, 10);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : null;
}

export function MetricsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const tab = readTab(searchParams.get('tab'));
  const windowParam = searchParams.get('window');
  const windowKey: MetricsWindow = isMetricsWindow(windowParam)
    ? windowParam
    : METRICS_DEFAULT_WINDOW;
  const serverId = searchParams.get('server');
  const resourceId = readResource(searchParams.get('resource'));
  const appName = searchParams.get('app');
  const appMetric = searchParams.get('metric');
  const allColumns = searchParams.get('columns') === 'all';
  const appFilter = searchParams.get('q') ?? '';

  const [servers, setServers] = useState<MetricsServer[]>([]);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [resources, setResources] = useState<MetricsResource[]>([]);
  const [serverSeries, setServerSeries] = useState<MetricsSeries | null>(null);
  const [resourceSeries, setResourceSeries] = useState<MetricsSeries | null>(null);
  const [tokens, setTokens] = useState<MetricsAgentToken[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const patchParams = useCallback(
    (next: Record<string, string | null>) => {
      setSearchParams(
        (prev) => {
          const params = new URLSearchParams(prev);
          for (const [key, value] of Object.entries(next)) {
            if (value == null || value === '') {
              params.delete(key);
            } else {
              params.set(key, value);
            }
          }
          if (!params.get('tab')) {
            params.set('tab', 'servers');
          }
          if (!params.get('window')) {
            params.set('window', METRICS_DEFAULT_WINDOW);
          }
          return params;
        },
        { replace: true },
      );
    },
    [setSearchParams],
  );

  const selectedServerId = useMemo(() => {
    if (serverId && servers.some((server) => server.id === serverId)) {
      return serverId;
    }
    return servers[0]?.id ?? null;
  }, [servers, serverId]);

  const selectedServer = useMemo(
    () => servers.find((server) => server.id === selectedServerId) ?? null,
    [servers, selectedServerId],
  );
  const emptyLabel =
    selectedServer && selectedServer.status !== 'online'
      ? serverStatusLabel(selectedServer.status, selectedServer.lastSeenAt)
      : undefined;

  useEffect(() => {
    let cancelled = false;
    async function loadServers() {
      setLoading(true);
      setError(null);
      try {
        const next = await getServers();
        if (cancelled) {
          return;
        }
        setServers(next);
        if (next.length > 0) {
          setSearchParams(
            (prev) => {
              const params = new URLSearchParams(prev);
              const current = params.get('server');
              const exists = next.some((server) => server.id === current);
              if (!current || !exists) {
                params.set('server', next[0].id);
              }
              if (!isMetricsWindow(params.get('window'))) {
                params.set('window', METRICS_DEFAULT_WINDOW);
              }
              if (params.get('tab') === null) {
                params.set('tab', 'servers');
              }
              return params;
            },
            { replace: true },
          );
        }
      } catch (err) {
        if (!cancelled) {
          setServers([]);
          setError(userMessage(err, WEB_ERROR.METRICS_UNAVAILABLE));
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }
    void loadServers();
    return () => {
      cancelled = true;
    };
  }, [setSearchParams]);

  useEffect(() => {
    if (!selectedServerId || tab !== 'servers') {
      return;
    }
    const selectedId = selectedServerId;
    const selectedWindow = windowKey;
    let cancelled = false;
    async function loadWindow() {
      const [resourcesResult, seriesResult] = await Promise.allSettled([
        getServerResources(selectedId, selectedWindow),
        getServerSeries(selectedId, selectedWindow),
      ]);
      if (cancelled) {
        return;
      }
      if (resourcesResult.status === 'fulfilled') {
        setResources(resourcesResult.value);
      } else {
        setResources([]);
        setError(userMessage(resourcesResult.reason, WEB_ERROR.METRICS_UNAVAILABLE));
      }
      if (seriesResult.status === 'fulfilled') {
        setServerSeries(seriesResult.value);
      } else {
        setServerSeries(null);
        setError(userMessage(seriesResult.reason, WEB_ERROR.METRICS_UNAVAILABLE));
      }
    }
    void loadWindow();
    return () => {
      cancelled = true;
    };
  }, [selectedServerId, windowKey, tab]);

  useEffect(() => {
    if (resourceId == null || tab !== 'servers') {
      setResourceSeries(null);
      return;
    }
    const selectedResourceId = resourceId;
    let cancelled = false;
    async function loadResource() {
      try {
        const next = await getResourceSeries(selectedResourceId, windowKey);
        if (!cancelled) {
          setResourceSeries(next);
        }
      } catch (err) {
        if (!cancelled) {
          setResourceSeries(null);
          setError(userMessage(err, WEB_ERROR.METRICS_UNAVAILABLE));
        }
      }
    }
    void loadResource();
    return () => {
      cancelled = true;
    };
  }, [resourceId, windowKey, tab]);

  useEffect(() => {
    if (tab !== 'tokens') {
      return;
    }
    let cancelled = false;
    async function loadTokens() {
      try {
        const next = await getAgentTokens();
        if (!cancelled) {
          setTokens(next);
        }
      } catch (err) {
        if (!cancelled) {
          setTokens([]);
          setError(userMessage(err, WEB_ERROR.METRICS_UNAVAILABLE));
        }
      }
    }
    void loadTokens();
    return () => {
      cancelled = true;
    };
  }, [tab]);

  const liveRef = useRef({ selectedServerId, windowKey, resourceId });
  liveRef.current = { selectedServerId, windowKey, resourceId };

  useEffect(() => {
    if (tab !== 'servers') {
      return;
    }
    let serverTicket = 0;
    let resourcesBusy = false;
    let seriesBusy = false;
    const timer = window.setInterval(() => {
      const snap = liveRef.current;
      const ticket = ++serverTicket;
      void getServers()
        .then((next) => {
          if (ticket === serverTicket) {
            setServers(next);
          }
        })
        .catch((err) => setError(userMessage(err, WEB_ERROR.METRICS_UNAVAILABLE)));
      if (snap.selectedServerId && !resourcesBusy) {
        resourcesBusy = true;
        const serverId = snap.selectedServerId;
        const selectedWindow = snap.windowKey;
        void getServerResources(serverId, selectedWindow)
          .then((next) => {
            const current = liveRef.current;
            if (current.selectedServerId === serverId && current.windowKey === selectedWindow) {
              setResources(next);
            }
          })
          .catch((err) => setError(userMessage(err, WEB_ERROR.METRICS_UNAVAILABLE)))
          .finally(() => {
            resourcesBusy = false;
          });
      }
      if (snap.windowKey !== '1h' || seriesBusy) {
        return;
      }
      seriesBusy = true;
      const seriesServerId = snap.selectedServerId;
      const seriesResourceId = snap.resourceId;
      const pending: Promise<unknown>[] = [];
      if (seriesServerId) {
        pending.push(
          getServerSeries(seriesServerId, '1h').then((next) => {
            const current = liveRef.current;
            if (current.windowKey === '1h' && current.selectedServerId === seriesServerId) {
              setServerSeries(next);
            }
          }),
        );
      }
      if (seriesResourceId != null) {
        pending.push(
          getResourceSeries(seriesResourceId, '1h').then((next) => {
            const current = liveRef.current;
            if (current.windowKey === '1h' && current.resourceId === seriesResourceId) {
              setResourceSeries(next);
            }
          }),
        );
      }
      void Promise.all(pending)
        .catch((err) => setError(userMessage(err, WEB_ERROR.METRICS_UNAVAILABLE)))
        .finally(() => {
          seriesBusy = false;
        });
    }, METRICS_LIVE_REFRESH_MS);
    return () => window.clearInterval(timer);
  }, [tab]);

  async function handleCreateToken(serverName: string) {
    const created = await createAgentToken(serverName);
    setTokens((current) => {
      if (current.some((token) => token.id === created.id)) {
        return current;
      }
      return [
        ...current,
        {
          id: created.id,
          serverName: created.serverName,
          createdAt: new Date().toISOString(),
          revokedAt: null,
          lastSeenAt: null,
        },
      ];
    });
    return created;
  }

  async function handleRevokeToken(id: string) {
    await revokeAgentToken(id);
    setTokens((current) =>
      current.map((token) =>
        token.id === id ? { ...token, revokedAt: new Date().toISOString() } : token,
      ),
    );
  }

  return (
    <div className="page-shell analytics-page metrics-page">
      <header className="page-header analytics-toolbar">
        <div className="analytics-toolbar-title">
          <h1>Metrics</h1>
        </div>
        {tab === 'servers' ? (
          <PageFiltersToolbar
            open={filtersOpen}
            onOpenChange={setFiltersOpen}
            activeFilterCount={appFilter.trim() ? 1 : 0}
            panel={
              <label className="board-filter-field board-filter-search">
                Filter apps
                <input
                  type="search"
                  aria-label="Filter apps"
                  placeholder="Filter apps"
                  value={appFilter}
                  onChange={(event) => patchParams({ q: event.target.value })}
                />
              </label>
            }
            mobileOverlayOpen={filtersOpen}
            onMobileOverlayOpenChange={setFiltersOpen}
          />
        ) : null}
        <div className="analytics-tabs">
          <div className="analytics-tab-group" role="group" aria-label="Metrics sections">
            <button
              type="button"
              className="btn btn-quiet"
              aria-pressed={tab === 'servers'}
              onClick={() => patchParams({ tab: 'servers' })}
            >
              Servers
            </button>
            <button
              type="button"
              className="btn btn-quiet"
              aria-pressed={tab === 'apps'}
              onClick={() => patchParams({ tab: 'apps' })}
            >
              Custom metrics
            </button>
            <button
              type="button"
              className="btn btn-quiet"
              aria-pressed={tab === 'tokens'}
              onClick={() => patchParams({ tab: 'tokens' })}
            >
              Agent tokens
            </button>
          </div>
          {tab === 'servers' || tab === 'apps' ? (
            <div className="analytics-period-toggle" role="group" aria-label="Time window">
              {METRICS_WINDOW_OPTIONS.map((option) => (
                <button
                  key={option.value}
                  type="button"
                  className="btn btn-quiet"
                  aria-pressed={windowKey === option.value}
                  onClick={() => patchParams({ window: option.value })}
                >
                  {option.label}
                </button>
              ))}
            </div>
          ) : null}
        </div>
      </header>

      {error ? <ErrorAlert>{error}</ErrorAlert> : null}

      {tab === 'servers' ? (
        <>
          {loading && servers.length === 0 && !error ? (
            <p className="status-message">Loading metrics...</p>
          ) : null}
          {!loading && servers.length === 0 && !error ? (
            <div className="diagrams-empty">
              <div className="hub-empty-glyph" aria-hidden="true">
                <MetricsIcon className="arc-icon arc-icon-empty" />
              </div>
              <p className="status-message">{EMPTY_SERVERS}</p>
            </div>
          ) : null}
          {servers.length > 0 ? (
            <>
              <div className="metrics-layout">
                <MetricsServerList
                  servers={servers}
                  selectedId={selectedServerId}
                  onSelect={(id) => patchParams({ server: id, resource: null })}
                />
                <div className="metrics-detail">
                  {selectedServer ? <MetricsHostSummary server={selectedServer} /> : null}
                  <MetricsCpuBreakdown
                    series={serverSeries}
                    resources={resources}
                    cpuCount={selectedServer?.cpuCount ?? null}
                    otherTasks={selectedServer?.current?.otherTasks}
                  />
                </div>
              </div>
              <MetricsResourceTable
                resources={resources}
                selectedId={resourceId}
                allColumns={allColumns}
                filter={appFilter}
                emptyLabel={emptyLabel}
                onClearFilter={() => patchParams({ q: null })}
                onToggleColumns={() =>
                  patchParams({ columns: allColumns ? null : 'all' })
                }
                onSelect={(id) =>
                  patchParams({ resource: id === resourceId ? null : String(id) })
                }
              />
              <div className="metrics-charts">
                <div className="analytics-group-label">
                  <h2>Server totals</h2>
                </div>
                <div className="metrics-chart-grid">
                  <MetricsSeriesChart
                    title="CPU"
                    series={serverSeries}
                    kind="cpu"
                    cpuCount={selectedServer?.cpuCount ?? null}
                    emptyLabel={emptyLabel}
                  />
                  <MetricsSeriesChart
                    title="Memory"
                    series={serverSeries}
                    kind="memory"
                    memoryLimitName="Memory total"
                    emptyLabel={emptyLabel}
                  />
                  <MetricsSeriesChart
                    title="Disk"
                    series={serverSeries}
                    kind="hostDisk"
                    capacityBytes={selectedServer?.current?.diskTotalBytes ?? null}
                    emptyLabel={emptyLabel}
                  />
                </div>
              </div>
              {resourceId != null ? (
                <div className="metrics-charts">
                  <div className="analytics-group-label">
                    <h2>App</h2>
                  </div>
                  <div className="metrics-chart-grid">
                    <MetricsSeriesChart
                      title="CPU"
                      series={resourceSeries}
                      kind="cpu"
                      cpuCount={selectedServer?.cpuCount ?? null}
                      emptyLabel={emptyLabel}
                    />
                    <MetricsSeriesChart
                      title="Memory"
                      series={resourceSeries}
                      kind="memory"
                      emptyLabel={emptyLabel}
                    />
                    <MetricsSeriesChart
                      title="Network"
                      series={resourceSeries}
                      kind="network"
                      emptyLabel={emptyLabel}
                    />
                    <MetricsSeriesChart
                      title="Disk"
                      series={resourceSeries}
                      kind="disk"
                      emptyLabel={emptyLabel}
                    />
                  </div>
                </div>
              ) : null}
            </>
          ) : null}
        </>
      ) : tab === 'apps' ? (
        <MetricsAppPanel
          window={windowKey}
          selectedApp={appName}
          selectedMetric={appMetric}
          onSelect={(row) =>
            patchParams({
              app: row ? row.app : null,
              metric: row ? row.metric : null,
            })
          }
        />
      ) : (
        <MetricsTokenPanel
          tokens={tokens}
          onCreate={handleCreateToken}
          onRevoke={handleRevokeToken}
        />
      )}
    </div>
  );
}
