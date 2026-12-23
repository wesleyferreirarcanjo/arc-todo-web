import { useEffect, useState } from 'react';
import { Button, Notice, Select } from 'arc-frontend/react';
import { bindTelemetry, type FleetApp, type FleetServer } from '../../lib/api/cloud';
import { getWorkloadSeries, METRICS_LIVE_REFRESH_MS } from '../../lib/api/metrics';
import type { CloudDeployment } from '../../types/cloud';
import type { MetricsSeries } from '../../types/metrics';
import { MetricsSeriesChart } from '../metrics/MetricsSeriesChart';
import { sourceState, type useFleet } from './Fleet';

type Monitor = ReturnType<typeof useFleet>;

function ChooseWorkload({ server, app, reload }: {
  server: FleetServer; app: FleetApp; reload: () => void;
}) {
  const prefix = 'compose:arccloud-' + app.name + ':';
  const services = server.workloads.filter(w => w.startsWith(prefix)).map(w => w.slice(prefix.length));
  const panels = server.workloads.filter(w => w.startsWith('coolify:') || w.startsWith('swarm:'));
  const [service, setService] = useState(app.workload?.startsWith(prefix) ? app.workload.slice(prefix.length) : '');
  const [panel, setPanel] = useState(app.panelWorkload ?? '');
  const [state, setState] = useState('');
  if (app.source !== 'compose' && !panels.length && !panel) return null;
  async function save() {
    setState('Saving…');
    try {
      await bindTelemetry('apps', app.id, {
        serverId: server.id, composeService: service || null, panelWorkload: panel || null,
      });
      setState('Link saved');
      reload();
    } catch {
      setState('Could not link workload. Check the selected server.');
    }
  }
  const options = (keys: string[]) => [{ label: 'Not linked', value: '' }, ...keys.map(value => ({value, label:value}))];
  return <div className="cloud-log-actions">
    {app.source === 'compose' && <Select label="Compose service" value={service}
      onSelect={setService} options={options(services)} />}
    {(panels.length > 0 || panel) && <Select label="Compare panel workload" value={panel}
      onSelect={setPanel} options={options(panels)} />}
    <Button disabled={state === 'Saving…'} onClick={() => void save()}>Save workload</Button>
    <span role="status">{state}</span>
  </div>;
}

function Charts({ serverId, workload, period, cores, releases, label }: {
  serverId: string; workload: string; period: Monitor['period']; cores?: number | null;
  releases: CloudDeployment[]; label: string;
}) {
  const [series, setSeries] = useState<MetricsSeries | null>();
  useEffect(() => {
    const controller = new AbortController();
    let busy = false;
    async function load() {
      if (document.hidden || busy) return;
      busy = true;
      try {
        const next = await getWorkloadSeries(serverId, workload, period, controller.signal);
        if (!controller.signal.aborted) setSeries(next);
      } catch {
        if (!controller.signal.aborted) setSeries(null);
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
  }, [period, serverId, workload]);
  if (series === undefined) return <p className="status-message">Loading {label} history…</p>;
  if (!series) return <Notice tone="danger" title={label + ' history unavailable'} />;
  if (!series.points.length) return <p className="status-message">No {label} samples in this window.</p>;
  const points = series.points.flatMap((p,i) => {
    const prev = series.points[i - 1];
    if (!prev || Date.parse(p.t) - Date.parse(prev.t) <= series.resolutionSecs * 1500) return [p];
    return [{...p, t: new Date(Date.parse(prev.t) + series.resolutionSecs * 1000).toISOString(),
      cpuMcores:null, memBytes:null, netRxBps:null, netTxBps:null, diskReadBps:null, diskWriteBps:null,
      memLimitBytes:null, restarts:null}, p];
  });
  return <section className="metrics-charts" aria-label={label + ' history'}>
    <h2>{label} · {new Date(points[points.length - 1].t).toLocaleString()}</h2>
    <div className="metrics-chart-grid">
      {(['cpu', 'memory', 'network', 'disk', 'restarts'] as const).map((kind, i) => (
        <MetricsSeriesChart key={kind} kind={kind} title={['CPU', 'Memory', 'Network', 'Disk activity', 'Restarts'][i]}
          series={{...series, points}} cpuCount={cores} releases={releases} />
      ))}
    </div>
  </section>;
}

export function AppHistory({ monitor, server, app, releases, open }: {
  monitor: Monitor; server?: FleetServer; app?: FleetApp; releases: CloudDeployment[];
  open: (dep: CloudDeployment) => void;
}) {
  const { data, period, reload, picker } = monitor;
  const metrics = data?.metricsServers?.find(m => m.id === server?.metricsServerId);
  return <section className="cloud-app-section" aria-label="Monitoring">
    <div className="cloud-log-actions">
      {picker}
      <span>Metrics · {sourceState(data, server, true)} / Logs · {sourceState(data, server, false)}</span>
    </div>
    {server && app && <ChooseWorkload key={server.id} server={server} app={app} reload={reload} />}
    {releases.length > 0 && <div className="hub-actions">
      {releases.slice(0, 5).map(dep => <Button key={dep.id} onClick={() => open(dep)}>
        {dep.id.slice(0, 6)} · {dep.status} · {new Date(dep.startedAt).toLocaleString()}
      </Button>)}
    </div>}
    {server?.metricsServerId && app?.workload &&
      <Charts key={server.metricsServerId + app.workload + period} serverId={server.metricsServerId}
        workload={app.workload} period={period} cores={metrics?.cpuCount} releases={releases} label="Arc" />}
    {server?.metricsServerId && app?.panelWorkload &&
      <Charts key={server.metricsServerId + app.panelWorkload + period} serverId={server.metricsServerId}
        workload={app.panelWorkload} period={period} cores={metrics?.cpuCount} releases={[]} label="Panel" />}
  </section>;
}
