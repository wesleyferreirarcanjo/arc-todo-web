import { useEffect, useState, type Dispatch, type SetStateAction } from 'react';
import {
  Button,
  Checkbox,
  ConfirmDialog,
  EmptyState,
  Field,
  Notice,
  Pressable,
} from 'arc-frontend/react';
import { SHELL_MOBILE_QUERY, useMediaQuery } from '../../hooks/useMediaQuery';
import { userMessage, WEB_ERROR } from '../../lib/errors/messages';
import {
  getContainers,
  getProxyStatus,
  installProxy,
  refreshServer,
  removePanel,
  removeServer,
  rollbackProxy,
  setBuildSettings,
} from '../../lib/api/cloud';
import type {
  CloudContainer,
  CloudProxyState,
  CloudProxyView,
  CloudServer,
} from '../../types/cloud';
import { FleetApps, FleetStatus, FleetToolbar, fleetRows, useFleet } from './Fleet';
import { focusAfterDelete } from '../../lib/ui/focusAfterDelete';

const EMPTY_SERVERS =
  'No servers yet. Add a Docker server over SSH or with an outbound agent.';

type ProxyAction = 'install' | 'rollback';

function panelLabel(panel: CloudServer['panel']): string | null {
  if (panel === 'coolify') return 'Coolify';
  if (panel === 'easypanel') return 'Easypanel';
  return null;
}

function proxyLabel(state: CloudProxyState): string {
  if (state === 'running') return 'Running';
  if (state === 'installing') return 'Installing…';
  if (state === 'restoring') return 'Restoring…';
  if (state === 'error') return 'Error';
  return 'Not installed';
}

export function isProxyBusy(state: CloudProxyState): boolean {
  return state === 'installing' || state === 'restoring';
}

function errorMessage(err: unknown): string {
  return userMessage(err, WEB_ERROR.LOAD, { thing: 'Cloud' });
}

interface Props {
  servers: CloudServer[];
  loading: boolean;
  error: string | null;
  onServersChange: Dispatch<SetStateAction<CloudServer[]>>;
  onError: (message: string | null) => void;
}

export function ServersTab({
  servers,
  loading,
  error,
  onServersChange,
  onError,
}: Props) {
  const isPhone = useMediaQuery(SHELL_MOBILE_QUERY);
  const monitor = useFleet(servers.length > 0);
  const rows = fleetRows(servers, monitor);
  const selectedId = monitor.params.get('server');
  const setSelectedId = (id: string | null) => monitor.patch('server', id);
  const [containers, setContainers] = useState<CloudContainer[] | null>(null);
  const [containersError, setContainersError] = useState<string | null>(null);
  const [refreshingId, setRefreshingId] = useState<string | null>(null);
  const [removeTarget, setRemoveTarget] = useState<CloudServer | null>(null);
  const [removing, setRemoving] = useState(false);
  const [panelRemove, setPanelRemove] = useState<CloudServer | null>(null);
  const [panelBusy, setPanelBusy] = useState(false);
  const [proxyConfirm, setProxyConfirm] = useState<{
    server: CloudServer;
    action: ProxyAction;
  } | null>(null);
  const [review, setReview] = useState<{ id: string; action: ProxyAction } | null>(null);
  const [checkingId, setCheckingId] = useState<string | null>(null);
  const [inspectionFailed, setInspectionFailed] = useState(false);
  const [evidence, setEvidence] = useState<{ id: string; view: CloudProxyView } | null>(null);
  const [proxyBusy, setProxyBusy] = useState(false);
  const [acceptBuilds, setAcceptBuilds] = useState(true);
  const [buildPriority, setBuildPriority] = useState('10');
  const [maxParallel, setMaxParallel] = useState('2');
  const [buildBusy, setBuildBusy] = useState(false);

  useEffect(() => {
    if (!selectedId) {
      setContainers(null);
      setContainersError(null);
      return;
    }
    const id = selectedId;
    let cancelled = false;
    async function loadContainers() {
      setContainersError(null);
      try {
        const next = await getContainers(id);
        if (!cancelled) {
          setContainers(next ?? []);
        }
      } catch (err) {
        if (!cancelled) {
          setContainers(null);
          // The API forwards the master's message (SSH auth refused, agent
          // offline…) — show the real cause, not a generic "unavailable".
          setContainersError(
            userMessage(err, WEB_ERROR.LOAD, { thing: 'containers' }),
          );
        }
      }
    }
    void loadContainers();
    return () => {
      cancelled = true;
    };
  }, [selectedId]);

  const selectedServer = servers.find((server) => server.id === selectedId) ?? null;

  useEffect(() => {
    if (selectedServer?.role === 'build') {
      setAcceptBuilds(selectedServer.acceptBuilds);
      setBuildPriority(String(selectedServer.buildPriority));
      setMaxParallel(String(selectedServer.maxParallelBuilds));
    }
  }, [selectedServer]);

  const current = evidence?.id === selectedId ? evidence.view : null;
  const inspection = current?.inspection;
  const routes = inspection?.routes.length ? inspection.routes : current?.report?.routes ?? [];

  useEffect(() => {
    if (!selectedId || selectedServer?.role !== 'target' || isProxyBusy(selectedServer.proxyState)) {
      setCheckingId(null);
      return;
    }
    let cancelled = false;
    const id = selectedId;
    setCheckingId(id);
    setInspectionFailed(false);
    const inspect = async () => {
      try {
        const view = await getProxyStatus(id, true);
        if (cancelled || !view) return;
        setEvidence({ id, view });
        if (review?.id === id && view.inspection) {
          const { ok, owner } = view.inspection;
          const rollback = review.action === 'rollback';
          if ((rollback && owner === 'arc') || (!rollback && ok && owner !== 'arc')) {
            setProxyConfirm({ server: selectedServer, action: review.action });
          }
        }
      } catch (err) {
        if (!cancelled) {
          setInspectionFailed(true);
          onError(errorMessage(err));
        }
      } finally {
        if (!cancelled) setCheckingId(null);
      }
    };
    void inspect();
    return () => { cancelled = true; };
  }, [selectedId, selectedServer?.role, selectedServer?.proxyState, review, onError]);

  function reviewProxy(server: CloudServer, action: ProxyAction) {
    setSelectedId(server.id);
    setReview({ id: server.id, action });
  }

  async function handleRefresh(server: CloudServer) {
    setRefreshingId(server.id);
    try {
      const next = await refreshServer(server.id);
      onServersChange((current) =>
        current.map((item) => (item.id === next.id ? next : item)),
      );
      onError(null);
    } catch (err) {
      onError(errorMessage(err));
    } finally {
      setRefreshingId(null);
    }
  }

  async function handleRemove() {
    if (!removeTarget) {
      return;
    }
    setRemoving(true);
    try {
      await removeServer(removeTarget.id);
      onServersChange((current) =>
        current.filter((item) => item.id !== removeTarget.id),
      );
      if (selectedId === removeTarget.id) {
        setSelectedId(null);
      }
      setRemoveTarget(null);
      onError(null);
    } catch (err) {
      onError(errorMessage(err));
    } finally {
      setRemoving(false);
    }
  }

  async function handleRemovePanel() {
    if (!panelRemove) {
      return;
    }
    setPanelBusy(true);
    try {
      const { server: updated } = await removePanel(panelRemove.id);
      onServersChange((current) =>
        current.map((item) => (item.id === updated.id ? updated : item)),
      );
      // The containers table was a snapshot of the pre-wipe host — reload it
      // when this server's section is open.
      if (selectedId === updated.id) {
        try {
          setContainers(await getContainers(updated.id));
        } catch {
          setContainers(null);
        }
      }
      setPanelRemove(null);
      onError(null);
    } catch (err) {
      onError(errorMessage(err));
      setPanelRemove(null);
    } finally {
      setPanelBusy(false);
    }
  }

  async function handleProxyAction() {
    if (!proxyConfirm) {
      return;
    }
    const { server, action } = proxyConfirm;
    setReview(null);
    setProxyBusy(true);
    try {
      const view =
        action === 'install'
          ? await installProxy(server.id)
          : await rollbackProxy(server.id);
      onServersChange((current) =>
        current.map((item) =>
          item.id === server.id
            ? { ...item, proxyState: view.state, proxyVersion: view.version }
            : item,
        ),
      );
      setProxyConfirm(null);
      onError(null);
    } catch (err) {
      // Refusals (build machine, unsafe routing) and post-check rollbacks
      // come back as the master's message — show it verbatim.
      onError(errorMessage(err));
      setProxyConfirm(null);
    } finally {
      setProxyBusy(false);
    }
  }

  async function handleSaveBuildSettings(server: CloudServer) {
    const priority = Number.parseInt(buildPriority, 10);
    const parallel = Number.parseInt(maxParallel, 10);
    if (!Number.isInteger(priority) || !Number.isInteger(parallel) || parallel < 1) {
      onError('Priority and max parallel builds must be whole numbers (parallel ≥ 1).');
      return;
    }
    setBuildBusy(true);
    try {
      await setBuildSettings(server.id, {
        acceptBuilds,
        buildPriority: priority,
        maxParallelBuilds: parallel,
      });
      onServersChange((current) =>
        current.map((s) =>
          s.id === server.id
            ? {
                ...s,
                acceptBuilds,
                buildPriority: priority,
                maxParallelBuilds: parallel,
              }
            : s,
        ),
      );
      onError(null);
    } catch (err) {
      onError(errorMessage(err));
    } finally {
      setBuildBusy(false);
    }
  }

  function serverActions(server: CloudServer) {
    const checking = checkingId === server.id;
    const busy = checking || proxyBusy || isProxyBusy(server.proxyState);
    const owner = evidence?.id === server.id ? evidence.view.inspection?.owner : null;
    return (
      <>
        {server.role === 'build' ? null : isProxyBusy(
            server.proxyState,
          ) ? (
          <Button disabled>
            Working…
          </Button>
        ) : owner === 'arc' || (!owner && server.proxyState === 'running') ? (
          <Button
            disabled={busy}
            onClick={() => reviewProxy(server, 'rollback')}
          >
            Roll back proxy
          </Button>
        ) : (
          <Button
            disabled={busy}
            onClick={() => reviewProxy(server, 'install')}
          >
            Install proxy
          </Button>
        )}
        <Button
          disabled={busy || refreshingId === server.id}
          onClick={() => void handleRefresh(server)}
        >
          {refreshingId === server.id ? 'Refreshing…' : 'Refresh'}
        </Button>
        {server.panel === 'coolify' ? (
          <Button
            variant="quiet-danger"
            disabled={panelBusy || busy}
            onClick={() => setPanelRemove(server)}
          >
            Remove Coolify
          </Button>
        ) : null}
        <Button
          variant="quiet-danger"
          disabled={busy}
          onClick={() => setRemoveTarget(server)}
        >
          Remove
        </Button>
      </>
    );
  }

  return (
    <>
      {loading && servers.length === 0 && !error ? (
        <p className="status-message">Loading servers...</p>
      ) : null}
      {!loading && servers.length === 0 && !error ? (
        <EmptyState
          icon="deploys"
          title={EMPTY_SERVERS}
        />
      ) : null}

      {servers.length > 0 && <FleetToolbar rows={rows} monitor={monitor} />}
      {servers.length > 0 && isPhone ? (
        <ul className="phone-cards">
          {rows.map(item => { const { server } = item; return (
            <li key={server.id} className="entity-card management-card">
              <h2 className="hub-card-title">
                <span className={`hub-card-dot is-${server.status}`} aria-hidden="true" />
                <Pressable
                  className="cloud-server-name"
                  id={`proxy-row-${server.id}`}
                  aria-expanded={selectedId === server.id}
                  onClick={() => { setReview(null); setSelectedId(selectedId === server.id ? null : server.id); }}
                >
                  {server.name}
                </Pressable>
              </h2>
              <p className="entity-meta">
                {[
                  server.transport === 'ssh' ? 'SSH' : 'Agent',
                  server.role === 'build' ? 'Build machine' : 'Target',
                  server.status === 'online' ? 'Online' : 'Offline',
                  panelLabel(server.panel),
                  server.dockerVersion && `Docker ${server.dockerVersion}`,
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </p>
              <FleetStatus item={item} />
              {server.fingerprint ? (
                <p className="entity-meta cloud-server-print">{server.fingerprint}</p>
              ) : null}
              {server.lastError ? (
                <p className="cloud-server-error">{server.lastError}</p>
              ) : null}
              {server.role === 'build' ? null : (
                <p className={`cloud-status cloud-server-proxy cloud-proxy-${server.proxyState}`}>
                  Proxy: {proxyLabel(server.proxyState)}
                  {server.proxyState === 'running' && server.proxyVersion
                    ? ` ${server.proxyVersion}`
                    : ''}
                </p>
              )}
              <div className="cloud-card-actions">{serverActions(server)}</div>
            </li>
          ); })}
        </ul>
      ) : null}

      {servers.length > 0 && !isPhone ? (
        <div className="analytics-table-wrap">
          <table className="analytics-table cloud-server-table">
            <thead>
              <tr>
                <th scope="col">Name</th>
                <th scope="col">Transport</th>
                <th scope="col">Role</th>
                <th scope="col">Status</th>
                <th scope="col">Monitoring</th>
                <th scope="col">Docker</th>
                <th scope="col">Fingerprint</th>
                <th scope="col">Panel</th>
                <th scope="col">Proxy</th>
                <th scope="col"><span className="sr-only">Actions</span></th>
              </tr>
            </thead>
            <tbody>
              {rows.map(item => { const { server } = item; return (
                <tr
                  key={server.id}
                  className={selectedId === server.id ? 'is-selected' : undefined}
                >
                  <th scope="row">
                    <Pressable
                      className="analytics-row-name"
                      id={`proxy-row-${server.id}`}
                      aria-expanded={selectedId === server.id}
                      onClick={() => { setReview(null); setSelectedId(selectedId === server.id ? null : server.id); }}
                    >
                      {server.name}
                    </Pressable>
                  </th>
                  <td data-label="Transport">{server.transport === 'ssh' ? 'SSH' : 'Agent'}</td>
                  <td data-label="Role">{server.role === 'build' ? 'Build machine' : 'Target'}</td>
                  <td data-label="Status">
                    <span
                      className={`cloud-status cloud-status-${server.status}`}
                    >
                      {server.status === 'online' ? 'Online' : 'Offline'}
                    </span>
                    {server.lastError ? (
                      <span className="cloud-server-error">
                        {server.lastError}
                      </span>
                    ) : null}
                  </td>
                  <td data-label="Monitoring"><FleetStatus item={item} /></td>
                  <td data-label="Docker">{server.dockerVersion || '—'}</td>
                  <td className="cloud-fingerprint" data-label="Fingerprint">
                    {server.fingerprint || '—'}
                  </td>
                  <td data-label="Panel">
                    {panelLabel(server.panel) ? (
                      <span className="cloud-panel-badge">
                        {panelLabel(server.panel)}
                      </span>
                    ) : (
                      '—'
                    )}
                  </td>
                  <td data-label="Proxy">
                    {server.role === 'build' ? (
                      '—'
                    ) : (
                      <span
                        className={`cloud-status cloud-proxy-${server.proxyState}`}
                      >
                        {proxyLabel(server.proxyState)}
                        {server.proxyState === 'running' && server.proxyVersion
                          ? ` ${server.proxyVersion}`
                          : ''}
                      </span>
                    )}
                  </td>
                  <td className="cloud-server-actions" data-label="Actions">
                    {serverActions(server)}
                  </td>
                </tr>
              ); })}
            </tbody>
          </table>
        </div>
      ) : null}

      {selectedServer?.role === 'target' ? (
        <section className="cloud-containers cloud-route-check" aria-label={`Routing on ${selectedServer.name}`}>
          <h2>Routing on {selectedServer.name}</h2>
          <p className="status-message" role="status">
            {isProxyBusy(selectedServer.proxyState) ? 'Switching routing…'
              : inspectionFailed ? 'Current routing unknown'
              : checkingId === selectedId || !current ? 'Checking routes…'
              : `Owner · ${inspection?.owner || 'unknown'} · ${routes.length} routes`}
          </p>
          {inspection && !inspection.ok ? <Notice tone="danger" title={inspection.detail} /> : null}
          {current?.detail && current.state === 'error' && current.detail !== inspection?.detail ? (
            <Notice tone="danger" title={current.detail} />
          ) : null}
          {routes.length ? (
            <div className="analytics-table-wrap">
              <table className="analytics-table">
                <thead>
                  <tr>
                    {['Host', 'Before', 'After', 'Recovery'].map((label) => (
                      <th key={label} scope="col">{label}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {routes.map((route) => {
                    const saved = current?.report?.routes.find((r) => r.hostname === route.hostname);
                    return (
                      <tr key={route.hostname}>
                        <th scope="row">{route.hostname}</th>
                        <td data-label="Before">{saved?.baseline ?? route.baseline}</td>
                        <td data-label="After">{saved?.result ?? route.result}</td>
                        <td data-label="Recovery">{saved?.recovery ?? route.recovery}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : null}
        </section>
      ) : null}

      {selectedServer && <FleetApps key={selectedServer.id} server={selectedServer} monitor={monitor} />}
      {selectedServer?.role === 'build' ? (
        <section
          className="cloud-containers cloud-app-form"
          aria-label={`Build settings for ${selectedServer.name}`}
        >
          <h2>Build settings — {selectedServer.name}</h2>
          <p className="status-message">
            Build machines only build and push images; they never run apps.
          </p>
          <Checkbox
            label="Accept builds"
            checked={acceptBuilds}
            onChange={(event) => setAcceptBuilds(event.target.checked)}
          />
          <Field
            label="Build priority (higher wins)"
            type="number"
            value={buildPriority}
            onChange={(event) => setBuildPriority(event.target.value)}
          />
          <Field
            label="Max parallel builds"
            type="number"
            value={maxParallel}
            onChange={(event) => setMaxParallel(event.target.value)}
            min={1}
          />
          <div className="hub-actions">
            <Button
              variant="primary"
              disabled={buildBusy}
              onClick={() => void handleSaveBuildSettings(selectedServer)}
            >
              {buildBusy ? 'Saving…' : 'Save build settings'}
            </Button>
          </div>
        </section>
      ) : null}

      {selectedServer ? (
        <section
          className="cloud-containers"
          aria-label={`Containers on ${selectedServer.name}`}
        >
          <h2>Containers on {selectedServer.name}</h2>
          {containersError ? (
            <Notice
              tone="danger"
              title={`Could not load containers: ${containersError}`}
            />
          ) : containers === null ? (
            <p className="status-message">Loading containers...</p>
          ) : containers.length === 0 ? (
            <p className="status-message">No containers on this server.</p>
          ) : (
            <div className="analytics-table-wrap">
              <table className="analytics-table">
                <thead>
                  <tr>
                    <th scope="col">Name</th>
                    <th scope="col">Image</th>
                    <th scope="col">State</th>
                    <th scope="col">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {containers.map((container) => (
                    <tr key={container.id || container.name}>
                      <th scope="row">{container.name}</th>
                      <td data-label="Image">{container.image}</td>
                      <td data-label="State">{container.state}</td>
                      <td data-label="Status">{container.status}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      ) : null}

      <ConfirmDialog
        open={Boolean(removeTarget)}
        title="Remove server"
        description={`Remove ${removeTarget?.name ?? ''} from Cloud? Containers on the host are left running.`}
        confirmLabel="Remove"
        danger
        returnFocus={focusAfterDelete}
        busy={removing}
        onConfirm={() => void handleRemove()}
        onCancel={() => setRemoveTarget(null)}
      />

      <ConfirmDialog
        open={Boolean(panelRemove)}
        title="Remove Coolify"
        description={`Completely remove Coolify from ${panelRemove?.name ?? ''}? Every coolify* container — including the apps Coolify deployed — its networks and volumes, and /data/coolify are permanently deleted. This cannot be undone.`}
        confirmLabel="Remove Coolify"
        danger
        returnFocus={focusAfterDelete}
        busy={panelBusy}
        onConfirm={() => void handleRemovePanel()}
        onCancel={() => setPanelRemove(null)}
      />

      <ConfirmDialog
        open={Boolean(proxyConfirm)}
        title={
          proxyConfirm?.action === 'install'
            ? 'Install proxy'
            : 'Roll back proxy'
        }
        description={
          proxyConfirm?.action === 'install'
            ? `Switch ports 80 and 443 on ${proxyConfirm.server.name} from ${inspection?.owner} to Arc? Traffic may pause. Routes: ${current?.hosts.join(', ') || 'none'}.`
            : `Restore the previous proxy on ${proxyConfirm?.server.name}? Traffic may pause. Routes: ${current?.hosts.join(', ') || 'none'}.`
        }
        returnFocus={() => document.getElementById(`proxy-row-${proxyConfirm?.server.id ?? selectedId}`)}
        confirmLabel={
          proxyConfirm?.action === 'install' ? 'Install' : 'Roll back'
        }
        danger={proxyConfirm?.action === 'rollback'}
        busy={proxyBusy}
        onConfirm={() => void handleProxyAction()}
        onCancel={() => { setProxyConfirm(null); setReview(null); }}
      />
    </>
  );
}
