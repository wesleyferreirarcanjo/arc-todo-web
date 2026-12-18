import { cpuBreakdown } from './cpuBreakdown';
import { formatPercent, mcoresToMachinePct } from './format';
import type { MetricsOtherTask, MetricsResource, MetricsSeries } from '../../types/metrics';

const PARTS = [
  { key: 'apps', label: 'Apps' },
  { key: 'system', label: 'Coolify and system' },
  { key: 'other', label: 'Other on this machine' },
  { key: 'steal', label: 'Stolen by VPS' },
] as const;

export function MetricsCpuBreakdown({
  series,
  resources,
  cpuCount,
  otherTasks,
}: {
  series: MetricsSeries | null;
  resources: MetricsResource[];
  cpuCount: number | null;
  otherTasks?: MetricsOtherTask[] | null;
}) {
  const breakdown = cpuBreakdown({ series, resources, cpuCount });
  if (!breakdown) {
    return null;
  }
  const percents = {
    apps: breakdown.appsPct,
    system: breakdown.systemPct,
    other: breakdown.otherPct,
    steal: breakdown.stealPct,
  };

  return (
    <section className="metrics-cpu-breakdown" aria-label="CPU breakdown">
      <div className="analytics-group-label">
        <h2>CPU breakdown</h2>
      </div>
      <ul className="analytics-list">
        {PARTS.map((part) => (
          <li key={part.key} className="list-row">
            <span className="list-row-text">
              <span className="list-row-title">{part.label}</span>
              {part.key === 'other' && otherTasks && otherTasks.length > 0 ? (
                <span className="list-row-detail">
                  {otherTasks
                    .map(
                      (task) =>
                        `${task.comm} ${formatPercent(mcoresToMachinePct(task.cpuMcores, cpuCount))}`,
                    )
                    .join(' · ')}
                </span>
              ) : null}
            </span>
            <span className="list-row-meta analytics-list-value">
              {formatPercent(percents[part.key])}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
