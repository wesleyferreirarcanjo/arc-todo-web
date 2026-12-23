import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Button, Field, Notice, Select } from 'arc-frontend/react';
import { motion, useReducedMotion } from 'framer-motion';
import { bindTelemetry, getFleet, type Fleet, type FleetApp, type FleetServer } from '../../lib/api/cloud';
import { METRICS_LIVE_REFRESH_MS } from '../../lib/api/metrics';
import { OBSERVER_WINDOW_OPTIONS, isObserverWindow } from '../../lib/api/observer';
import { WindowPicker } from '../analytics/SectionControls';
import { formatBinary, formatPercent, mcoresToMachinePct } from '../metrics/format';
import type { CloudServer } from '../../types/cloud';

export function useFleet(enabled = true) {
  const [params, setParams] = useSearchParams();
  const range = params.get('window');
  const period = isObserverWindow(range) ? range : '24h';
  const [revision, refresh] = useState(0);
  const [snapshot, setSnapshot] = useState<{ period: string; data: Fleet | null }>();
  const data = snapshot?.period === period ? snapshot.data : undefined;

  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    let busy = false;
    async function load() {
      if (busy || document.hidden) return;
      busy = true;
      try {
        const next = await getFleet(period, controller.signal);
        if (!controller.signal.aborted) setSnapshot({ period, data: next });
      } catch {
        if (!controller.signal.aborted) setSnapshot({ period, data: null });
      } finally {
        busy = false;
      }
    }
    void load();
    const timer = window.setInterval(load, METRICS_LIVE_REFRESH_MS);
    document.addEventListener('visibilitychange', load);
    return () => {
      controller.abort();
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', load);
    };
  }, [enabled, period, revision]);

  function patch(key: string, value: string | null) {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    setParams(next, { replace: true });
  }
  return {
    data, params, patch, period, reload: () => refresh(n => n + 1),
    picker: <WindowPicker value={period} options={OBSERVER_WINDOW_OPTIONS} onSelect={v => patch('window', v)} />,
  };
}

type Monitor = ReturnType<typeof useFleet>;

export function sourceState(fleet: Fleet | null | undefined, link: FleetServer | undefined, metrics: boolean) {
  if (fleet === undefined) return 'Loading…';
  if (!fleet || !link) return 'Unavailable';
  const id = metrics ? link.metricsServerId : link.observerServerId;
  if (!id) return 'Not linked';
  const agents = metrics ? fleet.metricsServers : fleet.observerServers;
  if (!agents || !(metrics ? fleet.metricsAvailable : fleet.observerAvailable)) return 'Unavailable';
  const agent = agents.find(s => s.id === id);
  if (!agent) return 'Missing agent';
  if (agent.status === 'revoked') return 'Revoked';
  if (!agent.lastSeenAt) return 'No data';
  return agent.status === 'online' ? 'Online' : 'Stale';
}

function failures(row?: FleetServer) {
  return row?.apps.filter(a => a.latestStatus === 'failed').length ?? 0;
}

function count(apps: FleetApp[], value: (a: FleetApp) => number | null | undefined) {
  const samples = apps.map(value).filter((v): v is number => v != null);
  return samples.length ? samples.reduce((total, n) => total + n, 0) : null;
}

export function fleetRows(servers: CloudServer[], monitor: Monitor) {
  const { params, data } = monitor;
  const term = params.get('filter')?.trim().toLowerCase();
  const ranked = servers.map(server => {
    const row = data?.servers.find(s => s.id === server.id);
    const m = data?.metricsServers?.find(s => s.id === row?.metricsServerId);
    const current = m?.status === 'online' ? m.current : null;
    const cpu = current?.cpuPct;
    const mem = current?.memUsedBytes != null && m?.memTotalBytes
      ? 100 * current.memUsedBytes / m.memTotalBytes : null;
    const disk = current?.diskUsedBytes != null && current.diskTotalBytes
      ? 100 * current.diskUsedBytes / current.diskTotalBytes : null;
    const errors = count(row?.apps ?? [], a => a.observer?.errors);
    const restarts = count(row?.apps ?? [], a => a.metrics?.restarts);
    const busy = Math.max(cpu ?? 0, mem ?? 0, disk ?? 0) >= 90;
    const metricState = sourceState(data, row, true);
    const logState = sourceState(data, row, false);
    const issue = server.status !== 'online' || busy || failures(row) || errors || restarts ||
      metricState !== 'Online' || logState !== 'Online' ||
      row?.apps.some(a => !a.workload || !a.metrics?.lastSample || isStale(a));
    return { server, row, cpu, mem, disk, busy, errors, restarts, metricState, logState, issue };
  }).filter(({server, row, issue}) =>
    (params.get('issues') !== '1' || issue) &&
    (!term || server.name.toLowerCase().includes(term) || row?.apps.some(a => a.name.toLowerCase().includes(term))));
  const sort = params.get('sort');
  ranked.sort((a, b) => {
    if (sort === 'cpu' || sort === 'errors' || sort === 'restarts') return (b[sort] ?? -1) - (a[sort] ?? -1);
    return failures(b.row) - failures(a.row) || Number(Boolean(b.issue)) - Number(Boolean(a.issue));
  });
  return ranked;
}

function isStale(app: FleetApp) {
  return app.metrics?.lastSample && Date.now() - Date.parse(app.metrics.lastSample) > 120_000;
}

export function FleetStatus({ item }: { item: ReturnType<typeof fleetRows>[number] }) {
  const { row, metricState, logState, cpu, mem, disk, busy, errors, restarts } = item;
  return <div className="entity-meta">
    Metrics · {metricState} / Logs · {logState}
    {row && <>
      <div>{failures(row)} failed · {restarts ?? '—'} restarts · {errors ?? '—'} errors</div>
      <div>{busy && <strong>Busy · </strong>}CPU {formatPercent(cpu)} · RAM {formatPercent(mem)} · Disk {formatPercent(disk)}</div>
    </>}
  </div>;
}

export function FleetToolbar({ monitor, rows }: { monitor: Monitor; rows: ReturnType<typeof fleetRows> }) {
  const { params, patch } = monitor;
  return <div className="cloud-app-section">
    <div className="cloud-log-actions">
      <strong>{rows.length} servers · {rows.filter(x => x.server.status !== 'online').length} offline · {monitor.data ? rows.reduce((n, x) => n + failures(x.row), 0) : '—'} failed releases</strong>
      {monitor.picker}
    </div>
    <div className="cloud-log-actions">
      <Field type="search" label="Find server or app" value={params.get('filter') ?? ''}
        onChange={e => patch('filter', e.target.value)} />
      <Select label="Sort by" value={params.get('sort') ?? 'issues'} onSelect={v => patch('sort', v)}
        options={[{value:'issues',label:'Issues first'}, {value:'cpu',label:'CPU'}, {value:'errors',label:'Errors'}, {value:'restarts',label:'Restarts'}]} />
      <Button aria-pressed={params.get('issues') === '1'} onClick={() => patch('issues', params.get('issues') ? null : '1')}>Needs attention</Button>
    </div>
    {monitor.data === null && <Notice tone="danger" title="Monitoring unavailable" />}
    {!rows.length && <p className="status-message">No matching servers.</p>}
  </div>;
}

function AgentLinks({ row, data, reload }: { row: FleetServer; data: Fleet; reload: () => void }) {
  const [metrics, setMetrics] = useState(row.metricsServerId ?? '');
  const [observer, setObserver] = useState(row.observerServerId ?? '');
  const [state, setState] = useState('');
  async function save() {
    setState('Saving…');
    try {
      await bindTelemetry('servers', row.id, { metricsServerId: metrics || null, observerServerId: observer || null });
      setState('Links saved');
      reload();
    } catch {
      setState('Could not save. Check whether another server uses this agent.');
    }
  }
  const options = (agents: {id: string; name: string; status: string}[] | null, id: string) => [
    { value: '', label: 'Not linked' },
    ...(agents ?? []).map(a => ({ value: a.id, label: a.name + ' · ' + a.status })),
    ...(id && !agents?.some(a => a.id === id) ? [{value:id, label:'Missing agent'}] : []),
  ];
  return <div className="cloud-log-actions">
    <Select label="Metrics agent" value={metrics} onSelect={setMetrics} options={options(data.metricsServers, metrics)} />
    <Select label="Logs agent" value={observer} onSelect={setObserver} options={options(data.observerServers, observer)} />
    <Button disabled={state === 'Saving…'} onClick={() => void save()}>Save links</Button>
    <span role="status">{state}</span>
  </div>;
}

export function FleetApps({ server, monitor }: { server: CloudServer; monitor: Monitor }) {
  const { data, params, reload, period } = monitor;
  const row = data?.servers.find(s => s.id === server.id);
  const reduce = useReducedMotion();
  if (!row || !data) return null;
  const metrics = data.metricsServers?.find(m => m.id === row.metricsServerId);
  const order = (a: FleetApp) => [Number(a.latestStatus === 'failed'), a.observer?.errors ?? -1,
    a.metrics?.restarts ?? -1, a.metrics?.cpuMcores ?? -1];
  const apps = [...row.apps].sort((a,b) => {
    const left = order(a);
    return order(b).map((v,i) => v - left[i]).find(v => v !== 0) ?? 0;
  });
  function target(app: FleetApp, section: string) {
    const next = new URLSearchParams(params);
    next.set('tab','apps');
    next.set('app',app.id);
    next.set('section',section);
    next.set('window',period);
    return '?' + next;
  }
  return <motion.section className="cloud-containers" initial={reduce ? false : { opacity: 0 }} animate={{ opacity: 1 }}>
    <h2>Monitoring · {server.name}</h2>
    <AgentLinks row={row} data={data} reload={reload} />
    <div className="hub-actions">
      {row.metricsServerId && <Link to={'/metrics?server=' + row.metricsServerId + '&window=' + period}>Metrics</Link>}
      {row.observerServerId && <Link to={'/logs?server=' + row.observerServerId + '&window=' + period}>Logs</Link>}
    </div>
    {apps.length === 0 && <p className="status-message">No Cloud apps on this server.</p>}
    {apps.map(a => <div key={a.id} className="list-row">
      <div className="list-row-text">
        <Link className="list-row-title" to={target(a, 'overview')}>{a.name}</Link>
        <div className="list-row-detail">
          {a.latestStatus ?? 'No releases'} · {a.workload ? isStale(a) ? 'Stale' : a.metrics?.lastSample ? new Date(a.metrics.lastSample).toLocaleString() : 'No samples' : 'Link a Compose service'}
          {' · '}CPU {formatPercent(mcoresToMachinePct(a.metrics?.cpuMcores, metrics?.cpuCount))}
          {' · '}{formatBinary(a.metrics?.memBytes)} · {a.metrics?.restarts ?? '—'} restarts · {a.observer?.errors ?? '—'} errors
        </div>
      </div>
      <Link to={target(a, 'logs')} aria-label={'Logs for ' + a.name}>Logs</Link>
    </div>)}
  </motion.section>;
}
