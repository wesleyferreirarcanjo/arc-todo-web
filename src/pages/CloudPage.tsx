import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Button, Notice, Tabs } from 'arc-frontend/react';
import { AddServerModal } from '../components/cloud/AddServerModal';
import { AppsTab } from '../components/cloud/AppsTab';
import { GitHubAppModal } from '../components/cloud/GitHubAppModal';
import { isProxyBusy, ServersTab } from '../components/cloud/ServersTab';
import { userMessage, WEB_ERROR } from '../lib/errors/messages';
import { getProxyStatus, getServers } from '../lib/api/cloud';
import type { CloudServer } from '../types/cloud';

type PageTab = 'servers' | 'apps';

function readPageTab(value: string | null): PageTab {
  return value === 'apps' ? 'apps' : 'servers';
}

export function CloudPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const pageTab = readPageTab(searchParams.get('tab'));
  const [servers, setServers] = useState<CloudServer[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [formEpoch, setFormEpoch] = useState(0);
  const [ghOpen, setGhOpen] = useState(false);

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
          return params;
        },
        { replace: true },
      );
    },
    [setSearchParams],
  );

  const loadServers = useCallback(async () => {
    try {
      const next = await getServers();
      setServers(next);
      setError(null);
      return next;
    } catch (err) {
      setError(userMessage(err, WEB_ERROR.LOAD, { thing: 'servers' }));
      return [] as CloudServer[];
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    async function initial() {
      setLoading(true);
      const next = await loadServers();
      if (!cancelled) {
        setServers(next);
        setLoading(false);
      }
    }
    void initial();
    return () => {
      cancelled = true;
    };
  }, [loadServers]);

  useEffect(() => {
    if (pageTab !== 'servers') return;
    const timer = window.setInterval(() => {
      if (!document.hidden) void loadServers();
    }, 15_000);
    return () => window.clearInterval(timer);
  }, [loadServers, pageTab]);

  // Proxy install/rollback run in a master-side background task (the POST
  // answers 202 immediately) — poll the status route until the row settles
  // on a terminal state.
  useEffect(() => {
    const busy = servers.filter((server) => isProxyBusy(server.proxyState));
    if (busy.length === 0) {
      return;
    }
    let cancelled = false;
    const timer = window.setInterval(() => {
      for (const server of busy) {
        void getProxyStatus(server.id)
          .then((view) => {
            if (cancelled) return;
            setServers((current) =>
              current.map((item) =>
                item.id === server.id
                  ? {
                      ...item,
                      proxyState: view.state,
                      proxyVersion: view.version,
                    }
                  : item,
              ),
            );
            if (!isProxyBusy(view.state)) {
              setError(view.state === 'error' ? (view.detail ?? 'Proxy operation failed.') : null);
            }
          })
          .catch(() => {
            if (!cancelled) setError('Proxy status unavailable. Retrying…');
          });
      }
    }, 3000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [servers]);

  return (
    <div className="page-shell analytics-page cloud-page">
      <header className="page-header analytics-toolbar">
        <div className="analytics-toolbar-title">
          <h1>Cloud</h1>
        </div>
        <div className="analytics-toolbar-actions">
          <Button
            onClick={() => setGhOpen(true)}
          >
            GitHub App
          </Button>
          {pageTab === 'servers' ? (
            <Button
              variant="primary"
              onClick={() => {
                setFormEpoch((n) => n + 1);
                setFormOpen(true);
              }}
            >
              Add server
            </Button>
          ) : null}
        </div>
        <div className="analytics-tabs">
          <Tabs
            label="Cloud sections"
            idBase="cloud"
            tabs={[
              { id: 'servers', label: 'Servers' },
              { id: 'apps', label: 'Apps' },
            ]}
            selected={pageTab}
            onSelect={(tab) => patchParams({ tab })}
          />
        </div>
      </header>

      {error ? <Notice tone="danger" title={error} /> : null}

      <div
        className="section-panel"
        role="tabpanel"
        id={`cloud-${pageTab}-panel`}
        aria-labelledby={`cloud-${pageTab}`}
      >
        {pageTab === 'apps' ? (
          <AppsTab servers={servers} />
        ) : (
          <ServersTab
            servers={servers}
            loading={loading}
            error={error}
            onServersChange={setServers}
            onError={setError}
          />
        )}
      </div>

      <AddServerModal
        key={formEpoch}
        open={formOpen}
        onClose={() => setFormOpen(false)}
        onCreated={(server) => setServers((current) => [...current, server])}
      />

      <GitHubAppModal open={ghOpen} onClose={() => setGhOpen(false)} />
    </div>
  );
}
