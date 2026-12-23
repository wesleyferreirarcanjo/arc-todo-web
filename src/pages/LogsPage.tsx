import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Button, EmptyState, Field, Notice, Select } from 'arc-frontend/react';
import { MetricsTokenPanel } from '../components/metrics/MetricsTokenPanel';
import { PageFiltersToolbar } from '../components/PageFiltersToolbar';
import {
  SectionPanel,
  SectionTabs,
  WindowPicker,
} from '../components/analytics/SectionControls';
import {
  createAgentToken,
  explainLogs,
  getAgentTokens,
  getApps,
  getSdkApps,
  getServers,
  isObserverLevel,
  isObserverWindow,
  OBSERVER_DEFAULT_WINDOW,
  OBSERVER_LIVE_TAIL_MS,
  OBSERVER_WINDOW_OPTIONS,
  revokeAgentToken,
  searchLogs,
  tailLogs,
} from '../lib/api/observer';
import { catalogMessage, userMessage, WEB_ERROR } from '../lib/errors/messages';
import type {
  ObserverAgentToken,
  ObserverExplainResult,
  ObserverLogLevel,
  ObserverLogLine,
  ObserverLogPage,
  ObserverServer,
  ObserverWindow,
} from '../types/observer';
import { OBSERVER_LOG_LEVELS } from '../types/observer';

const EMPTY_SERVERS =
  'No servers yet. Create an agent token and install the agent on a server.';
const SEARCH_LIMIT = 200;
const TAIL_LIMIT = 200;
const TAIL_BUFFER = 500;

const WINDOW_MINUTES: Record<ObserverWindow, number> = {
  '1h': 60,
  '24h': 24 * 60,
  '7d': 7 * 24 * 60,
};

type LogsTab = 'logs' | 'tokens';

const LOGS_SECTIONS: { id: LogsTab; label: string }[] = [
  { id: 'logs', label: 'Logs' },
  { id: 'tokens', label: 'Agent tokens' },
];

function readTab(value: string | null): LogsTab {
  return value === 'tokens' ? 'tokens' : 'logs';
}

function formatTs(ts: string): string {
  const d = new Date(ts);
  return `${d.toLocaleDateString()} ${d.toLocaleTimeString()}`;
}

export function LogsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const tab = readTab(searchParams.get('tab'));
  const windowParam = searchParams.get('window');
  const windowKey: ObserverWindow = isObserverWindow(windowParam)
    ? windowParam
    : OBSERVER_DEFAULT_WINDOW;
  const serverParam = searchParams.get('server');
  const appParam = searchParams.get('app');
  const levelParam = searchParams.get('level');
  const level: ObserverLogLevel | undefined = isObserverLevel(levelParam)
    ? levelParam
    : undefined;
  const qParam = searchParams.get('q') ?? '';
  const liveTail = searchParams.get('live') === '1';

  const [servers, setServers] = useState<ObserverServer[]>([]);
  const [apps, setApps] = useState<string[]>([]);
  const [sdkApps, setSdkApps] = useState<string[]>([]);
  const [lines, setLines] = useState<ObserverLogLine[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [tokens, setTokens] = useState<ObserverAgentToken[]>([]);
  const [loading, setLoading] = useState(true);
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);
  const [tailLines, setTailLines] = useState<ObserverLogLine[]>([]);
  const [draftQ, setDraftQ] = useState(qParam);
  const [explain, setExplain] = useState<ObserverExplainResult | null>(null);
  const [explaining, setExplaining] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);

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
            params.set('tab', 'logs');
          }
          if (!params.get('window')) {
            params.set('window', OBSERVER_DEFAULT_WINDOW);
          }
          return params;
        },
        { replace: true },
      );
    },
    [setSearchParams],
  );

  const selectedServerId = useMemo(() => {
    if (serverParam && servers.some((server) => server.id === serverParam)) {
      return serverParam;
    }
    return null;
  }, [servers, serverParam]);

  const selectedServerName = useMemo(
    () => servers.find((s) => s.id === selectedServerId)?.name ?? null,
    [servers, selectedServerId],
  );

  useEffect(() => {
    let cancelled = false;
    async function loadServers() {
      setLoading(true);
      setError(null);
      try {
        const [next, nextSdkApps] = await Promise.all([
          getServers(),
          getSdkApps(),
        ]);
        if (!cancelled) {
          setServers(next);
          setSdkApps(nextSdkApps.map((a) => a.app));
        }
      } catch (err) {
        if (!cancelled) {
          setServers([]);
          setError(userMessage(err, WEB_ERROR.LOAD, { thing: 'logs' }));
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
  }, []);

  // App catalogue for the selected server.
  useEffect(() => {
    if (!selectedServerId || tab !== 'logs') {
      setApps([]);
      return;
    }
    const id = selectedServerId;
    let cancelled = false;
    void getApps(id)
      .then((next) => {
        if (!cancelled) {
          setApps(next.map((a) => a.app));
        }
      })
      .catch(() => {
        if (!cancelled) {
          setApps([]);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [selectedServerId, tab]);

  const requestVersion = useRef(0);
  // Search on filter change (server/app/level/window/q in the URL).
  useEffect(() => {
    requestVersion.current++;
    if (tab !== 'logs' || liveTail || (serverParam && !selectedServerId)) {
      return;
    }
    let cancelled = false;
    const toMs = Date.now();
    const fromMs = toMs - WINDOW_MINUTES[windowKey] * 60_000;
    setLines([]);
    setHasMore(false);
    setSearching(true);
    void searchLogs({
      server: selectedServerName ?? undefined,
      app: appParam ?? undefined,
      level,
      q: qParam || undefined,
      fromMs,
      toMs,
      limit: SEARCH_LIMIT,
    })
      .then((page: ObserverLogPage) => {
        if (!cancelled) {
          setLines(page.lines);
          setHasMore(page.hasMore);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setLines([]);
          setError(userMessage(err, WEB_ERROR.LOAD, { thing: 'logs' }));
        }
      })
      .finally(() => {
        if (!cancelled) {
          setSearching(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [tab, liveTail, selectedServerId, serverParam, selectedServerName, appParam, level, qParam, windowKey]);

  async function loadOlder() {
    const request = requestVersion.current;
    const oldest = lines[lines.length - 1];
    if (!oldest) {
      return;
    }
    const toMs = Date.now();
    setLoadingOlder(true);
    try {
      const page = await searchLogs({
        server: selectedServerName ?? undefined,
        app: appParam ?? undefined,
        level,
        q: qParam || undefined,
        fromMs: toMs - WINDOW_MINUTES[windowKey] * 60_000,
        beforeMs: new Date(oldest.ts).getTime(),
        beforeId: oldest.lineId ?? undefined,
        limit: SEARCH_LIMIT,
      });
      if (request !== requestVersion.current) return;
      setLines((current) => [...current, ...page.lines]);
      setHasMore(page.hasMore);
    } catch (err) {
      setError(userMessage(err, WEB_ERROR.LOAD, { thing: 'logs' }));
    } finally {
      setLoadingOlder(false);
    }
  }

  // Live tail polling: fetch only lines newer than the cursor.
  const tailStateRef = useRef({ server: selectedServerName, app: appParam, level, q: qParam });
  tailStateRef.current = { server: selectedServerName, app: appParam, level, q: qParam };
  const tailCursorRef = useRef<number | null>(null);

  useEffect(() => {
    if (!liveTail || tab !== 'logs' || (serverParam && !selectedServerId)) {
      return;
    }
    tailCursorRef.current = null;
    let afterId: string | undefined;
    let pending = false;
    setTailLines([]);
    let cancelled = false;
    const tick = async () => {
      if (pending || document.hidden) return;
      pending = true;
      const snap = tailStateRef.current;
      try {
        const page = await tailLogs({
          server: snap.server ?? undefined,
          app: snap.app ?? undefined,
          level: snap.level,
          q: snap.q || undefined,
          afterMs: tailCursorRef.current ?? undefined,
          afterId,
          limit: TAIL_LIMIT,
        });
        if (cancelled || page.lines.length === 0) {
          return;
        }
        afterId = page.lines[page.lines.length - 1].lineId ?? undefined;
        tailCursorRef.current = new Date(
          page.lines[page.lines.length - 1].ts,
        ).getTime();
        setTailLines((current) =>
          [...current, ...page.lines].slice(-TAIL_BUFFER),
        );
      } catch (err) {
        if (!cancelled) {
          setError(userMessage(err, WEB_ERROR.LOAD, { thing: 'logs' }));
        }
      } finally {
        pending = false;
      }
    };
    void tick();
    const timer = window.setInterval(() => void tick(), OBSERVER_LIVE_TAIL_MS);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [liveTail, tab, selectedServerId, serverParam, appParam, qParam, level, windowKey]);

  useEffect(() => {
    if (tab !== 'tokens') {
      return;
    }
    let cancelled = false;
    void getAgentTokens()
      .then((next) => {
        if (!cancelled) {
          setTokens(next);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setTokens([]);
          setError(userMessage(err, WEB_ERROR.LOAD, { thing: 'logs' }));
        }
      });
    return () => {
      cancelled = true;
    };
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

  async function handleExplain() {
    setExplaining(true);
    setExplain(null);
    try {
      const result = await explainLogs({
        serverId: selectedServerId ?? undefined,
        app: appParam ?? undefined,
        minutes: WINDOW_MINUTES[windowKey],
        query: qParam || undefined,
      });
      setExplain(result);
    } catch (err) {
      setError(userMessage(err, WEB_ERROR.LOAD, { thing: 'logs' }));
    } finally {
      setExplaining(false);
    }
  }

  const unknownServer = Boolean(serverParam && !selectedServerId);
  const visibleLines = unknownServer ? [] : liveTail ? tailLines : lines;
  const activeFilterCount =
    Number(Boolean(selectedServerId)) +
    Number(Boolean(appParam)) +
    Number(Boolean(level)) +
    Number(Boolean(qParam));
  const logFiltersActive = Boolean(
    qParam || serverParam || appParam || level,
  );

  return (
    <div className="page-shell analytics-page metrics-page logs-page is-tight-page">
      <header className="page-header analytics-toolbar">
        <div className="analytics-toolbar-title">
          <h1>Logs</h1>
        </div>
        {tab === 'logs' && (servers.length > 0 || sdkApps.length > 0) ? (
          <PageFiltersToolbar
            open={filtersOpen}
            onOpenChange={setFiltersOpen}
            activeFilterCount={activeFilterCount}
            panel={
              <>
                <Select
                  className="board-filter-field"
                  label="Server"
                  value={selectedServerId ?? ''}
                  onSelect={(value) =>
                    patchParams({ server: value || null, app: null })
                  }
                  options={[
                    { value: '', label: 'All servers' },
                    ...servers.map((s) => ({ value: s.id, label: s.name })),
                  ]}
                />
                <Select
                  className="board-filter-field"
                  label="App"
                  value={appParam ?? ''}
                  onSelect={(value) => {
                    // SDK apps have no agent server — clear the server
                    // filter so the search isn't scoped to a host.
                    const sdkOnly =
                      value !== '' &&
                      !apps.includes(value) &&
                      sdkApps.includes(value);
                    patchParams(
                      sdkOnly
                        ? { app: value, server: null }
                        : { app: value || null },
                    );
                  }}
                  disabled={!selectedServerId && sdkApps.length === 0}
                  options={[
                    { value: '', label: 'All apps' },
                    ...[...new Set([...apps, ...sdkApps])]
                      .sort()
                      .map((a) => ({ value: a, label: a })),
                  ]}
                />
                <Select
                  className="board-filter-field"
                  label="Level"
                  value={level ?? ''}
                  onSelect={(value) =>
                    patchParams({ level: value || null })
                  }
                  options={[
                    { value: '', label: 'All levels' },
                    ...OBSERVER_LOG_LEVELS.map((l) => ({
                      value: l,
                      label: l,
                    })),
                  ]}
                />
                <form
                  className="board-filter-field board-filter-search logs-search-form"
                  onSubmit={(event) => {
                    event.preventDefault();
                    patchParams({ q: draftQ || null });
                  }}
                >
                  <Field
                    type="search"
                    label="Search messages"
                    value={draftQ}
                    onChange={(event) => setDraftQ(event.target.value)}
                    placeholder="Filter text"
                    autoComplete="off"
                  />
                  <Button
                    type="submit"
                    disabled={searching}
                  >
                    {searching ? 'Searching…' : 'Search'}
                  </Button>
                </form>
              </>
            }
            mobileOverlayOpen={mobileFiltersOpen}
            onMobileOverlayOpenChange={setMobileFiltersOpen}
            mobileOverlayTitle="Log filters"
            showToggleOnMobile
          >
            <Button
              variant={liveTail ? 'primary' : 'secondary'}
              aria-pressed={liveTail}
              onClick={() => patchParams({ live: liveTail ? null : '1' })}
            >
              {liveTail ? 'Stop tail' : 'Live tail'}
            </Button>
            <Button
              disabled={explaining || unknownServer}
              onClick={() => void handleExplain()}
            >
              {explaining ? 'Explaining…' : 'Explain errors'}
            </Button>
          </PageFiltersToolbar>
        ) : null}
        <div className="analytics-tabs">
          <SectionTabs
            label="Logs sections"
            idBase="logs"
            sections={LOGS_SECTIONS}
            selected={tab}
            onSelect={(id) => patchParams({ tab: id })}
          />
          {tab === 'logs' ? (
            <WindowPicker
              options={OBSERVER_WINDOW_OPTIONS}
              value={windowKey}
              onSelect={(window) => patchParams({ window })}
            />
          ) : null}
        </div>
      </header>

      {error ? <Notice tone="danger" title={error} /> : null}

      {!loading && unknownServer && <Notice tone="danger" title="Linked Logs agent not found" />}
      <SectionPanel idBase="logs" selected={tab}>
        {tab === 'logs' ? (
          <>
            {loading && servers.length === 0 && !error ? (
              <p className="status-message">Loading logs...</p>
            ) : null}
            {!loading && servers.length === 0 && sdkApps.length === 0 && !error ? (
              <EmptyState
                icon="logs"
                title={EMPTY_SERVERS}
              />
            ) : null}
            {servers.length > 0 || sdkApps.length > 0 ? (
              <>
                {explain ? (
                  <section className="logs-explain" aria-label="AI explanation">
                    <h2>AI explanation</h2>
                    <p className="logs-explain-meta">
                      {explain.linesUsed} error lines,{' '}
                      {formatTs(new Date(explain.fromMs).toISOString())} –{' '}
                      {formatTs(new Date(explain.toMs).toISOString())}
                    </p>
                    <p className="logs-explain-text">{explain.explanation}</p>
                  </section>
                ) : null}

                <div className="analytics-table-wrap logs-table-wrap">
                  <table className="analytics-table logs-table">
                    <thead>
                      <tr>
                        <th scope="col">Level</th>
                        <th scope="col">Message</th>
                        <th scope="col">Time</th>
                        <th scope="col">Server</th>
                        <th scope="col">App</th>
                        <th scope="col">Stream</th>
                      </tr>
                    </thead>
                    <tbody>
                      {visibleLines.map((line, index) => (
                        <tr key={`${line.ts}-${index}`} className={`log-level-${line.level}`}>
                          <td className="logs-cell-level" data-label="Level">
                            <span className={`logs-level logs-level-${line.level}`}>
                              {line.level}
                            </span>
                          </td>
                          <td className="logs-cell-message" data-label="Message">
                            {line.message}
                          </td>
                          <td className="logs-cell-nowrap logs-cell-meta" data-label="Time">
                            {formatTs(line.ts)}
                          </td>
                          <td className="logs-cell-nowrap logs-cell-meta" data-label="Server">
                            {line.server ?? 'sdk'}
                          </td>
                          <td className="logs-cell-nowrap logs-cell-meta" data-label="App">
                            {line.app ?? line.name}
                          </td>
                          <td className="logs-cell-meta" data-label="Stream">
                            {line.stream}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {visibleLines.length === 0 ? (
                    <p className="status-message" role="status">
                      {searching ? 'Searching…' : 'No log lines in this window.'}
                      {logFiltersActive ? (
                        <>
                          {' '}
                          <Button
                            onClick={() => {
                              setDraftQ('');
                              patchParams({
                                q: null,
                                server: null,
                                app: null,
                                level: null,
                              });
                            }}
                          >
                            Clear
                          </Button>
                        </>
                      ) : null}
                    </p>
                  ) : null}
                </div>

                {!liveTail && hasMore ? (
                  <div className="logs-actions">
                    <Button
                      disabled={loadingOlder}
                      onClick={() => void loadOlder()}
                    >
                      {loadingOlder ? 'Loading…' : 'Load older lines'}
                    </Button>
                  </div>
                ) : null}
              </>
            ) : null}
          </>
        ) : (
          <MetricsTokenPanel
            tokens={tokens}
            onCreate={handleCreateToken}
            onRevoke={handleRevokeToken}
            envVarName="OBSERVER_AGENT_TOKEN"
            unavailable={catalogMessage(WEB_ERROR.LOAD, { thing: 'logs' })}
          />
        )}
      </SectionPanel>
    </div>
  );
}
