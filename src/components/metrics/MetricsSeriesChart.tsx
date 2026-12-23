import {
  Area,
  AreaChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useReducedMotion } from 'framer-motion';
import { useChartColors } from '../analytics/useChartColors';
import type { MetricsSeries, MetricsSeriesPoint } from '../../types/metrics';
import { formatBinary, formatCores, formatPercent, mcoresToMachinePct } from './format';

const CHART_HEIGHT = 220;
const EMPTY_HISTORY = 'Not enough history for this window yet.';

function tickLabel(value: string): string {
  const at = Date.parse(value);
  if (Number.isNaN(at)) {
    return value;
  }
  return new Date(at).toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

type ChartPoint = MetricsSeriesPoint & {
  diskTotalBytes?: number | null;
  cpuPct?: number | null;
  cpuStealPct?: number | null;
};

function historyKeys(
  kind: 'cpu' | 'memory' | 'network' | 'disk' | 'hostDisk' | 'restarts',
  cpuAsPct: boolean,
): Array<keyof ChartPoint> {
  if (kind === 'restarts') return ['restarts'];
  if (kind === 'cpu') {
    return [cpuAsPct ? 'cpuPct' : 'cpuMcores'];
  }
  if (kind === 'memory') {
    return ['memBytes'];
  }
  if (kind === 'network') {
    return ['netRxBps', 'netTxBps'];
  }
  if (kind === 'hostDisk') {
    return ['diskUsedBytes'];
  }
  return ['diskReadBps', 'diskWriteBps'];
}

function hasEnoughHistory(points: ChartPoint[], keys: Array<keyof ChartPoint>): boolean {
  return keys.some((key) => points.filter((point) => point[key] != null).length >= 2);
}

export function MetricsSeriesChart({
  title,
  series,
  kind,
  memoryLimitName = 'Memory limit',
  capacityBytes = null,
  cpuCount = null,
  emptyLabel,
  releases,
}: {
  releases?: { id: string; startedAt: string }[];
  title: string;
  series: MetricsSeries | null;
  kind: 'cpu' | 'memory' | 'network' | 'disk' | 'hostDisk' | 'restarts';
  memoryLimitName?: string;
  capacityBytes?: number | null;
  cpuCount?: number | null;
  emptyLabel?: string;
}) {
  const colors = useChartColors();
  const reducedMotion = useReducedMotion();
  const cpuAsPct = kind === 'cpu' && cpuCount != null && cpuCount > 0;
  const points: ChartPoint[] = (series?.points ?? []).map((point) => {
    const withDisk = kind === 'hostDisk' ? { ...point, diskTotalBytes: capacityBytes } : point;
    if (!cpuAsPct) {
      return withDisk;
    }
    return {
      ...withDisk,
      cpuPct: mcoresToMachinePct(point.cpuMcores, cpuCount),
      cpuStealPct: mcoresToMachinePct(point.cpuStealMcores, cpuCount),
    };
  });
  const markers = releases?.map(release => {
    const at = Date.parse(release.startedAt);
    const point = points.find(p => Date.parse(p.t) <= at &&
      at - Date.parse(p.t) < (series?.resolutionSecs ?? 0) * 1000);
    return point ? <ReferenceLine key={release.id} x={point.t} stroke={colors.muted}
      strokeDasharray="4 4" label={release.id.slice(0, 6)} /> : null;
  });
  const hasLimit = kind === 'memory' && points.some((point) => point.memLimitBytes != null);
  const hasCapacity = kind === 'hostDisk' && capacityBytes != null;
  const hasSteal = kind === 'cpu' && points.some((point) => point.cpuStealMcores != null);
  const enoughHistory = hasEnoughHistory(points, historyKeys(kind, cpuAsPct));

  return (
    <section className="chart-panel" aria-label={title}>
      <h2>{title}</h2>
      {enoughHistory ? (
        <div className="analytics-chart">
          <ResponsiveContainer width="100%" height={CHART_HEIGHT}>
            {kind === 'cpu' ? (
              <AreaChart data={points}>
                {markers}
                <CartesianGrid stroke={colors.grid} vertical={false} />
                <XAxis dataKey="t" tickFormatter={tickLabel} stroke={colors.muted} />
                <YAxis
                  domain={cpuAsPct ? [0, 100] : undefined}
                  tickFormatter={(value) =>
                    cpuAsPct ? `${value}%` : formatCores(Number(value))
                  }
                  stroke={colors.muted}
                />
                <Tooltip
                  labelFormatter={(label) => tickLabel(String(label))}
                  formatter={(value) =>
                    cpuAsPct ? formatPercent(Number(value)) : formatCores(Number(value))
                  }
                />
                <Area isAnimationActive={!reducedMotion}
                  type="monotone"
                  dataKey={cpuAsPct ? 'cpuPct' : 'cpuMcores'}
                  name="CPU"
                  stroke={colors.series1}
                  fill={colors.series1}
                  fillOpacity={0.2}
                  dot={false}
                />
                {hasSteal ? (
                  <Area isAnimationActive={!reducedMotion}
                    dataKey={cpuAsPct ? 'cpuStealPct' : 'cpuStealMcores'}
                    name="Stolen by VPS"
                    stroke={colors.series2}
                    fill={colors.series2}
                    fillOpacity={0.15}
                    dot={false}
                    type="monotone"
                  />
                ) : null}
                {hasSteal ? <Legend /> : null}
              </AreaChart>
            ) : kind === 'restarts' ? (
              <LineChart data={points}>
                {markers}
                <CartesianGrid stroke={colors.grid} vertical={false} />
                <XAxis dataKey="t" tickFormatter={tickLabel} stroke={colors.muted} />
                <YAxis allowDecimals={false} stroke={colors.muted} />
                <Tooltip labelFormatter={(label) => tickLabel(String(label))} />
                <Line isAnimationActive={!reducedMotion} type="step" dataKey="restarts"
                  name="Restarts" stroke={colors.series1} dot={false} />
              </LineChart>
            ) : kind === 'memory' ? (
              <LineChart data={points}>
                {markers}
                <CartesianGrid stroke={colors.grid} vertical={false} />
                <XAxis dataKey="t" tickFormatter={tickLabel} stroke={colors.muted} />
                <YAxis tickFormatter={(value) => formatBinary(Number(value))} stroke={colors.muted} />
                <Tooltip
                  labelFormatter={(label) => tickLabel(String(label))}
                  formatter={(value) => formatBinary(Number(value))}
                />
                <Legend />
                <Line isAnimationActive={!reducedMotion}
                  type="monotone"
                  dataKey="memBytes"
                  name="Memory"
                  stroke={colors.series1}
                  dot={false}
                />
                {hasLimit ? (
                  <Line isAnimationActive={!reducedMotion}
                    type="monotone"
                    dataKey="memLimitBytes"
                    name={memoryLimitName}
                    stroke={colors.muted}
                    strokeDasharray="6 4"
                    dot={false}
                  />
                ) : null}
              </LineChart>
            ) : kind === 'network' ? (
              <LineChart data={points}>
                {markers}
                <CartesianGrid stroke={colors.grid} vertical={false} />
                <XAxis dataKey="t" tickFormatter={tickLabel} stroke={colors.muted} />
                <YAxis
                  tickFormatter={(value) => formatBinary(Number(value), true)}
                  stroke={colors.muted}
                />
                <Tooltip
                  labelFormatter={(label) => tickLabel(String(label))}
                  formatter={(value) => formatBinary(Number(value), true)}
                />
                <Legend />
                <Line isAnimationActive={!reducedMotion}
                  type="monotone"
                  dataKey="netRxBps"
                  name="Network in"
                  stroke={colors.series1}
                  dot={false}
                />
                <Line isAnimationActive={!reducedMotion}
                  type="monotone"
                  dataKey="netTxBps"
                  name="Network out"
                  stroke={colors.series2}
                  dot={false}
                />
              </LineChart>
            ) : kind === 'hostDisk' ? (
              <LineChart data={points}>
                {markers}
                <CartesianGrid stroke={colors.grid} vertical={false} />
                <XAxis dataKey="t" tickFormatter={tickLabel} stroke={colors.muted} />
                <YAxis tickFormatter={(value) => formatBinary(Number(value))} stroke={colors.muted} />
                <Tooltip
                  labelFormatter={(label) => tickLabel(String(label))}
                  formatter={(value) => formatBinary(Number(value))}
                />
                <Legend />
                <Line isAnimationActive={!reducedMotion}
                  type="monotone"
                  dataKey="diskUsedBytes"
                  name="Disk used"
                  stroke={colors.series1}
                  dot={false}
                />
                {hasCapacity ? (
                  <Line isAnimationActive={!reducedMotion}
                    type="monotone"
                    dataKey="diskTotalBytes"
                    name="Disk total"
                    stroke={colors.muted}
                    strokeDasharray="6 4"
                    dot={false}
                  />
                ) : null}
              </LineChart>
            ) : (
              <LineChart data={points}>
                {markers}
                <CartesianGrid stroke={colors.grid} vertical={false} />
                <XAxis dataKey="t" tickFormatter={tickLabel} stroke={colors.muted} />
                <YAxis
                  tickFormatter={(value) => formatBinary(Number(value), true)}
                  stroke={colors.muted}
                />
                <Tooltip
                  labelFormatter={(label) => tickLabel(String(label))}
                  formatter={(value) => formatBinary(Number(value), true)}
                />
                <Legend />
                <Line isAnimationActive={!reducedMotion}
                  type="monotone"
                  dataKey="diskReadBps"
                  name="Disk read"
                  stroke={colors.series1}
                  dot={false}
                />
                <Line isAnimationActive={!reducedMotion}
                  type="monotone"
                  dataKey="diskWriteBps"
                  name="Disk write"
                  stroke={colors.series2}
                  dot={false}
                />
              </LineChart>
            )}
          </ResponsiveContainer>
        </div>
      ) : (
        <p className="status-message">{emptyLabel ?? EMPTY_HISTORY}</p>
      )}
    </section>
  );
}
