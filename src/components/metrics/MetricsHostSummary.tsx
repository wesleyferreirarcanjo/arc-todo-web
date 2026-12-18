import type { ReactNode } from 'react';
import type { MetricsServer } from '../../types/metrics';
import { formatBinary, formatPercent } from './format';

function coresUnit(count: number | null): string | null {
  if (count == null || count <= 0) {
    return null;
  }
  return count === 1 ? 'of 1 core' : `of ${count} cores`;
}

function totalUnit(bytes: number | null | undefined): string | null {
  if (bytes == null) {
    return null;
  }
  return `of ${formatBinary(bytes)}`;
}

function HostKpi({
  title,
  value,
  unit,
  extra,
}: {
  title: string;
  value: string;
  unit: string | null;
  extra?: ReactNode;
}) {
  return (
    <article className="analytics-kpi stat-tile">
      <header className="analytics-kpi-head">
        <h3 className="stat-tile-label">{title}</h3>
      </header>
      <p className="analytics-kpi-value stat-tile-value">
        {value}
        {unit ? <span className="analytics-kpi-unit">{unit}</span> : null}
      </p>
      {extra}
    </article>
  );
}

export function MetricsHostSummary({ server }: { server: MetricsServer }) {
  const live = server.status === 'online' ? server.current : null;
  return (
    <section className="metrics-host" aria-label={server.name}>
      <div className="analytics-group-label">
        <h2>{server.name}</h2>
        <p className="analytics-group-caption">{server.hostname?.trim() || '—'}</p>
      </div>
      <div className="analytics-kpis">
        <HostKpi
          title="CPU"
          value={formatPercent(live?.cpuPct ?? null)}
          unit={coresUnit(server.cpuCount)}
          extra={
            <p className="stat-tile-detail">
              Stolen by VPS {formatPercent(live?.cpuStealPct ?? null)}
            </p>
          }
        />
        <HostKpi
          title="Memory"
          value={formatBinary(live?.memUsedBytes ?? null)}
          unit={totalUnit(server.memTotalBytes)}
          extra={<p className="stat-tile-detail">Excludes cache</p>}
        />
        <HostKpi
          title="Disk"
          value={formatBinary(live?.diskUsedBytes ?? null)}
          unit={totalUnit(server.current?.diskTotalBytes)}
        />
      </div>
    </section>
  );
}
