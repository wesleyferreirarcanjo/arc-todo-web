import { type ReactNode, useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useReducedMotion } from 'framer-motion';
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Button, EmptyState, Notice } from 'arc-frontend/react';
import { AnalyticsClockChip, AnalyticsKpiCard } from '../components/analytics/AnalyticsKpiCard';
import { AnalyticsMetricInfo } from '../components/analytics/AnalyticsMetricInfo';
import { AnalyticsToolbar } from '../components/analytics/AnalyticsToolbar';
import { useChartColors } from '../components/analytics/useChartColors';
import {
  ANALYTICS_DEFAULT_PERIOD,
  ANALYTICS_PERIOD_OPTIONS,
  fetchAnalyticsBugFlags,
  fetchAnalyticsSummary,
} from '../lib/api/analytics';
import { fetchOrganizations } from '../lib/api/organizations';
import { fetchProjects } from '../lib/api/projects';
import {
  dwellChartRows,
  stageChartRows,
  stageDwellRows,
  statusChartRows,
  trendChartRows,
} from '../lib/analytics/chartData';
import { formatAnalyticsDuration } from '../lib/analytics/formatDuration';
import { formatAnalyticsRelativeTime } from '../lib/analytics/formatRelative';
import {
  formatGrowthCopy,
  formatPeriodCaption,
  formatSampleCopy,
} from '../lib/analytics/growthCopy';
import {
  analyticsQueryFromFilters,
  readAnalyticsFilters,
  writeAnalyticsFilters,
  type AnalyticsPageFilters,
} from '../lib/analytics/period';
import { userMessage, WEB_ERROR } from '../lib/errors/messages';
import type { AnalyticsBugFlagDossier, AnalyticsSummary } from '../types/analytics';
import type { Organization } from '../types/organization';
import type { Project } from '../types/project';

const HERO_HEIGHT = 280;

function durationOrEmpty(ms: number | null, empty: string): string {
  return formatAnalyticsDuration(ms) || empty;
}

function formatLastInteractionClock(iso: string | null): string {
  if (!iso) {
    return '';
  }
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) {
    return '';
  }
  return at.toLocaleString();
}

function renderWhen(iso: string | null): ReactNode {
  const relative = formatAnalyticsRelativeTime(iso);
  const clock = formatLastInteractionClock(iso);
  if (!iso) {
    return <span className="analytics-last-relative">{relative}</span>;
  }
  return (
    <time className="analytics-last-when" dateTime={iso}>
      <span className="analytics-last-relative">{relative}</span>
      {clock ? <span className="analytics-last-clock">{clock}</span> : null}
    </time>
  );
}

type ChartTooltipRow = {
  name?: string;
  value?: number | string;
  payload?: Record<string, unknown>;
};

function ChartTooltip({
  active,
  label,
  payload,
  formatValue,
}: {
  active?: boolean;
  label?: string | number;
  payload?: ChartTooltipRow[];
  formatValue?: (value: number, name: string, row: Record<string, unknown>) => string;
}) {
  if (!active || !payload?.length) {
    return null;
  }

  return (
    <div className="analytics-tooltip">
      {label != null && label !== '' && <p className="analytics-tooltip-label">{label}</p>}
      {payload.map((entry) => {
        const name = String(entry.name ?? '');
        const numeric = Number(entry.value);
        const formatted = formatValue
          ? formatValue(numeric, name, entry.payload ?? {})
          : String(entry.value ?? '');
        return (
          <p key={name || String(entry.value)}>
            <span>{name}</span>
            <strong>{formatted}</strong>
          </p>
        );
      })}
    </div>
  );
}

function PanelHead({
  title,
  info,
  caption,
}: {
  title: string;
  info: ReactNode;
  caption: ReactNode;
}) {
  return (
    <header className="group-label">
      <h2>{title}</h2>
      <AnalyticsMetricInfo label={title}>{info}</AnalyticsMetricInfo>
      <div className="group-label-count">{caption}</div>
    </header>
  );
}

function ValueList({ label, rows }: { label: string; rows: { name: string; value: string | number }[] }) {
  return (
    <ul className="analytics-list" aria-label={label}>
      {rows.map((row) => (
        <li key={row.name} className="list-row">
          <span className="list-row-text">
            <span className="list-row-title">{row.name}</span>
          </span>
          <span className="list-row-meta analytics-list-value">{row.value}</span>
        </li>
      ))}
    </ul>
  );
}

const dwellValues = (rows: { name: string; ms: number }[]) =>
  rows.map((row) => ({
    name: row.name,
    value: row.ms > 0 ? formatAnalyticsDuration(row.ms) || '—' : '—',
  }));

function AnalyticsSkeleton() {
  return (
    <div className="analytics-skeleton" aria-hidden="true">
      <div className="analytics-kpis">
        <div className="analytics-skeleton-block" />
        <div className="analytics-skeleton-block" />
        <div className="analytics-skeleton-block" />
        <div className="analytics-skeleton-block" />
      </div>
      <div className="analytics-skeleton-block analytics-skeleton-hero" />
    </div>
  );
}

const CLEARED_ANALYTICS_FILTERS: AnalyticsPageFilters = {
  organizationId: '',
  projectId: '',
  period: ANALYTICS_DEFAULT_PERIOD,
  from: '',
  to: '',
  compareMode: 'previous',
  compareFrom: '',
  compareTo: '',
};

function analyticsFiltersActive(filters: AnalyticsPageFilters): boolean {
  return (
    Boolean(filters.organizationId) ||
    Boolean(filters.projectId) ||
    filters.period !== ANALYTICS_DEFAULT_PERIOD ||
    filters.compareMode === 'custom'
  );
}

function AnalyticsEmpty({
  filtersActive,
  filterMiss,
  nextStep,
  onClear,
}: {
  filtersActive: boolean;
  filterMiss: string;
  nextStep: string;
  onClear: () => void;
}) {
  if (filtersActive) {
    return (
      <EmptyState
        role="status"
        title={filterMiss}
        action={<Button onClick={onClear}>Clear</Button>}
      />
    );
  }
  return (
    <EmptyState icon="analytics" title={nextStep} />
  );
}

export function AnalyticsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const filters = useMemo(() => readAnalyticsFilters(searchParams), [searchParams]);
  const colors = useChartColors();
  const reducedMotion = useReducedMotion();

  const [organizations, setOrganizations] = useState<Organization[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [summary, setSummary] = useState<AnalyticsSummary | null>(null);
  const [bugFlags, setBugFlags] = useState<AnalyticsBugFlagDossier[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const projectOptions = useMemo(
    () =>
      filters.organizationId
        ? projects.filter((project) => project.organizationId === filters.organizationId)
        : projects,
    [projects, filters.organizationId],
  );

  const setFilters = useCallback(
    (next: AnalyticsPageFilters) => {
      setSearchParams(writeAnalyticsFilters(next), { replace: true });
    },
    [setSearchParams],
  );

  const queryState = analyticsQueryFromFilters(filters);

  useEffect(() => {
    let cancelled = false;
    async function loadFilters() {
      try {
        const orgs = await fetchOrganizations();
        const projectGroups = await Promise.all(
          orgs.map((organization) => fetchProjects(organization.id)),
        );
        if (!cancelled) {
          setOrganizations(orgs);
          setProjects(projectGroups.flat());
        }
      } catch (err) {
        if (!cancelled) {
          setError(userMessage(err, WEB_ERROR.LOAD, { thing: 'organizations and projects' }));
        }
      }
    }
    void loadFilters();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!filters.projectId) {
      return;
    }
    const project = projects.find((entry) => entry.id === filters.projectId);
    if (project && filters.organizationId && project.organizationId !== filters.organizationId) {
      setFilters({ ...filters, projectId: '' });
    }
  }, [filters, projects, setFilters]);

  useEffect(() => {
    if ('pending' in queryState) {
      setLoading(false);
      setSummary(null);
      setBugFlags([]);
      setError(null);
      return;
    }
    if ('error' in queryState) {
      setLoading(false);
      setSummary(null);
      setBugFlags([]);
      setError(queryState.error);
      return;
    }

    const request = queryState;
    let cancelled = false;
    async function loadSummary() {
      setLoading(true);
      setError(null);
      try {
        const [next, flags] = await Promise.all([
          fetchAnalyticsSummary(request),
          fetchAnalyticsBugFlags(request),
        ]);
        if (!cancelled) {
          setSummary(next);
          setBugFlags(flags.items);
        }
      } catch (err) {
        if (!cancelled) {
          setSummary(null);
          setBugFlags([]);
          setError(userMessage(err, WEB_ERROR.LOAD, { thing: 'analytics' }));
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }
    void loadSummary();
    return () => {
      cancelled = true;
    };
  }, [searchParams]);

  const statusRows = summary ? statusChartRows(summary.byStatus) : [];
  const dwellRows = summary ? dwellChartRows(summary.dwellByStatus) : [];
  const trendRows = summary ? trendChartRows(summary.trend.buckets) : [];
  const goals = summary?.goals;
  // Without goals projects in the view, the page is the old board's.
  const showOld = !goals || goals.oldBoard;
  const mixed = Boolean(goals?.oldBoard);
  const movesName = goals ? 'Moves' : 'Column moves';
  const pendingDates = 'pending' in queryState;
  const periodLabel =
    summary?.period.label ??
    ANALYTICS_PERIOD_OPTIONS.find((option) => option.value === filters.period)?.label;
  const compareCaption =
    summary?.period.previousLabel ??
    (filters.period === 'all' ? null : 'the previous window');
  const windowName = periodLabel ?? 'this window';
  const filtersActive = analyticsFiltersActive(filters);
  const clearFilters = () => setFilters(CLEARED_ANALYTICS_FILTERS);
  const completedGrowth = summary?.growth.tasksCompleted ?? {
    current: summary?.tasksCompleted ?? summary?.sampleSize ?? 0,
    previous: null,
    delta: null,
    percent: null,
  };
  const checklistTotal = summary?.checklistItemsTotal ?? 0;
  const checklistChecked = summary?.checklistItemsChecked ?? 0;
  const checklistPercent =
    checklistTotal > 0 ? Math.round((checklistChecked / checklistTotal) * 100) : 0;
  const doneEmpty = !summary || summary.averageMsToDone === null;
  const bugEmpty = !summary || summary.averageMsToSolveBug === null;
  const devTestEmpty = !summary || summary.averageMsInDevTest === null;
  const qaTestEmpty = !summary || summary.averageMsInQaTest === null;
  const windowCaption =
    !pendingDates && periodLabel
      ? `${periodLabel}${filters.period !== 'all' && compareCaption ? ` vs ${compareCaption}` : ''}`
      : null;
  const caption = formatPeriodCaption({
    pending: pendingDates,
    periodKey: filters.period,
    periodLabel,
    compareLabel: compareCaption,
  });

  return (
    <div className="page-shell analytics-page">
      <AnalyticsToolbar
        filters={filters}
        organizations={organizations}
        projectOptions={projectOptions}
        caption={caption}
        onChange={setFilters}
      />

      {error && <Notice tone="danger" title={error} />}
      {pendingDates && !error ? (
        <p className="status-message">
          Pick a From date and a To date to see this window.
        </p>
      ) : null}
      {loading && !summary && <p className="status-message">Loading analytics...</p>}
      {loading && !summary && <AnalyticsSkeleton />}

      {!loading && !summary && !error && !pendingDates && (
        <AnalyticsEmpty
          filtersActive={filtersActive}
          filterMiss="0 tasks match these filters."
          nextStep="No tasks in this view yet. Create a task on the board, then it shows up here."
          onClear={clearFilters}
        />
      )}

      {summary && (
        <>
          <section className="analytics-row" aria-label="What changed">
            <div className="group-label">
              <AnalyticsClockChip clock="window" />
              {windowCaption ? (
                <p className="group-label-count">{windowCaption}</p>
              ) : null}
            </div>
            <div className="analytics-kpis analytics-growth">
              <AnalyticsKpiCard
                title="New tasks"
                value={String(summary.growth.tasksCreated.current)}
                metric={summary.growth.tasksCreated}
                info={
                  <>
                    <p>Tasks opened in this window.</p>
                    <p>{formatGrowthCopy(summary.growth.tasksCreated, summary.period.previousLabel)}</p>
                  </>
                }
              />
              <AnalyticsKpiCard
                title="Tasks completed"
                value={String(completedGrowth.current)}
                metric={completedGrowth}
                info={
                  <>
                    <p>
                      Tasks that reached Done in {windowName}, including work archived when a
                      sprint closed. This count can be larger than the Done {showOld ? 'column' : 'count'} right now.
                    </p>
                    <p>
                      {formatGrowthCopy(completedGrowth, summary.period.previousLabel)}
                    </p>
                  </>
                }
              />
              <AnalyticsKpiCard
                title={movesName}
                value={String(summary.growth.moves.current)}
                metric={summary.growth.moves}
                info={
                  <>
                    <p>{goals ? 'Times a task, goal or step changed state.' : 'Times a task changed status.'}</p>
                    <p>{formatGrowthCopy(summary.growth.moves, summary.period.previousLabel)}</p>
                  </>
                }
              />
              <AnalyticsKpiCard
                title="Bugs flagged"
                value={String(summary.growth.bugReports.current)}
                metric={summary.growth.bugReports}
                info={
                  <>
                    <p>Times a task was marked Bug.</p>
                    <p>{formatGrowthCopy(summary.growth.bugReports, summary.period.previousLabel)}</p>
                  </>
                }
              />
            </div>
          </section>

          <section className="analytics-hero" aria-label="Trend">
            <PanelHead
              title="Trend"
              info={`New tasks, tasks completed, ${movesName.toLowerCase()}, and bugs flagged across ${windowName}.`}
              caption={
                <p className="analytics-scope">
                  Counts per {summary.trend.granularity} in this window.
                </p>
              }
            />
            <article className="chart-panel">
              <div className="analytics-chart">
                <ResponsiveContainer width="100%" height={HERO_HEIGHT}>
                  <LineChart data={trendRows} margin={{ top: 8, left: 0, right: 8, bottom: 4 }}>
                    <CartesianGrid stroke={colors.grid} vertical={false} />
                    <XAxis
                      dataKey="label"
                      stroke={colors.muted}
                      tick={{ fill: colors.muted, fontSize: 12 }}
                      tickLine={false}
                      minTickGap={16}
                    />
                    <YAxis
                      allowDecimals={false}
                      stroke={colors.muted}
                      tick={{ fill: colors.muted, fontSize: 12 }}
                      tickLine={false}
                      axisLine={false}
                      width={36}
                    />
                    <Tooltip
                      cursor={{ stroke: colors.grid }}
                      content={
                        <ChartTooltip
                          formatValue={(value, name) =>
                            `${value} ${name.toLowerCase()} in ${windowName}`
                          }
                        />
                      }
                    />
                    <Legend
                      verticalAlign="top"
                      align="left"
                      iconType="plainline"
                      wrapperStyle={{ fontSize: 13, paddingBottom: 8 }}
                      formatter={(value) => (
                        <span style={{ color: colors.text }}>{value}</span>
                      )}
                    />
                    <Line isAnimationActive={!reducedMotion}
                      type="monotone"
                      dataKey="created"
                      name="New tasks"
                      stroke={colors.series1}
                      strokeWidth={2}
                      dot={false}
                    />
                    <Line isAnimationActive={!reducedMotion}
                      type="monotone"
                      dataKey="completed"
                      name="Tasks completed"
                      stroke={colors.series2}
                      strokeWidth={2}
                      dot={false}
                    />
                    <Line isAnimationActive={!reducedMotion}
                      type="monotone"
                      dataKey="moves"
                      name={movesName}
                      stroke={colors.series3}
                      strokeWidth={2}
                      dot={false}
                    />
                    <Line isAnimationActive={!reducedMotion}
                      type="monotone"
                      dataKey="bugs"
                      name="Bugs flagged"
                      stroke={colors.series4}
                      strokeWidth={2}
                      dot={false}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </article>
          </section>

          <section className={mixed ? 'analytics-flow is-mixed' : 'analytics-flow'} aria-label="Flow">
            {showOld && (
              <>
                <article className="analytics-flow-list">
                  <PanelHead
                    title={mixed ? 'Longest stays on the old board' : 'Where work stayed longest'}
                    info={
                      summary.longestStay
                        ? `Tasks spent the most time in ${summary.longestStay.label} before moving on — ${formatAnalyticsDuration(summary.longestStay.averageMs)} on average. ${formatSampleCopy(summary.longestStay.sampleSize, 'finished stay')} Sprint close counts time in Done.`
                        : 'No finished stays in this window yet. A stay counts when the task leaves that column, or when Done work is archived at sprint close.'
                    }
                    caption={<AnalyticsClockChip clock="window" />}
                  />
                  <ValueList label="Average time in each column" rows={dwellValues(dwellRows)} />
                </article>

                <article className="analytics-flow-list">
                  <PanelHead
                    title={mixed ? 'Tasks on the old board' : 'Tasks by column'}
                    info="How many tasks sit in each status right now. Sprint-archived Done work is not in this list — it still counts in Tasks completed for the window."
                    caption={
                      <>
                        <AnalyticsClockChip clock="now" />
                        {!mixed && (
                          <p className="analytics-kpi-meta">
                            {summary.activeCount} active · {summary.archivedCount} archived ·{' '}
                            {summary.openBugs} open bugs
                          </p>
                        )}
                      </>
                    }
                  />
                  <ValueList
                    label="Tasks in each column now"
                    rows={statusRows.map((row) => ({ name: row.name, value: row.count }))}
                  />
                </article>
              </>
            )}
            {goals && (
              <>
                <article className="analytics-flow-list">
                  <PanelHead
                    title="Where goals stayed longest"
                    info={`${
                      goals.longestStay
                        ? `Work on goals spent the most time in ${goals.longestStay.label} — ${formatAnalyticsDuration(goals.longestStay.averageMs)} on average. ${formatSampleCopy(goals.longestStay.sampleSize, 'finished stay')}`
                        : 'No finished stays in this window yet.'
                    } Backlog, Discuss and Ready are timed together: moves between them are not recorded.`}
                    caption={<AnalyticsClockChip clock="window" />}
                  />
                  <ValueList label="Average time in each stage" rows={dwellValues(stageDwellRows(goals.dwell))} />
                </article>

                <article className="analytics-flow-list">
                  <PanelHead
                    title="Goals by stage"
                    info="Goals on the wall right now, without their steps. A goal that needs you also counts in its stage."
                    caption={<AnalyticsClockChip clock="now" />}
                  />
                  <div className="analytics-needs stat-tile">
                    <span className="stat-tile-label">Needs you</span>
                    <span className="stat-tile-value">{goals.needsYou}</span>
                  </div>
                  <ValueList
                    label="Goals in each stage now"
                    rows={stageChartRows(goals.byStage).map((row) => ({ name: row.name, value: row.count }))}
                  />
                </article>
              </>
            )}
          </section>

          <section className="analytics-timing" aria-label="How long work took">
            <div className="group-label">
              <AnalyticsClockChip clock="window" />
            </div>
            <div className="analytics-kpis analytics-timing-kpis">
              <AnalyticsKpiCard
                title="Create to Done"
                value={durationOrEmpty(summary.averageMsToDone, '—')}
                empty={doneEmpty}
                info={
                  <>
                    <p>
                      From opening a task until it reached Done, for work that finished in{' '}
                      {windowName}, including tasks archived after sprint close.
                    </p>
                    <p>
                      {doneEmpty
                        ? 'No completed tasks in this window yet.'
                        : formatSampleCopy(summary.sampleSize, 'completed task')}
                    </p>
                  </>
                }
              />
              <AnalyticsKpiCard
                title="Bug to solved"
                value={durationOrEmpty(summary.averageMsToSolveBug, '—')}
                empty={bugEmpty}
                info={
                  <>
                    <p>From marking Bug until it was resolved.</p>
                    <p>
                      {bugEmpty
                        ? 'No solved bugs in this window yet.'
                        : formatSampleCopy(summary.sampleSizeBugSolves, 'solved bug')}
                    </p>
                  </>
                }
              />
              {showOld && (
                <>
                  <AnalyticsKpiCard
                    title="Time in Dev Test"
                    value={durationOrEmpty(summary.averageMsInDevTest, '—')}
                    empty={devTestEmpty}
                    info={
                      <>
                        <p>Average stay in Dev Test before moving on.</p>
                        <p>
                          {devTestEmpty
                            ? 'No finished Dev Test stays in this window yet.'
                            : formatSampleCopy(summary.sampleSizeDevTestDwells, 'finished stay')}
                        </p>
                      </>
                    }
                  />
                  <AnalyticsKpiCard
                    title="Time in QA Test"
                    value={durationOrEmpty(summary.averageMsInQaTest, '—')}
                    empty={qaTestEmpty}
                    info={
                      <>
                        <p>Average stay in QA Test before moving on.</p>
                        <p>
                          {qaTestEmpty
                            ? 'No finished QA Test stays in this window yet.'
                            : formatSampleCopy(summary.sampleSizeQaTestDwells, 'finished stay')}
                        </p>
                      </>
                    }
                  />
                </>
              )}
              {goals && (
                <AnalyticsKpiCard
                  title="Time in Running"
                  value={durationOrEmpty(goals.dwell.running.averageMs, '—')}
                  empty={goals.dwell.running.averageMs === null}
                  info={
                    <>
                      <p>Average stay in Running, for goals.</p>
                      <p>
                        {goals.dwell.running.averageMs === null
                          ? 'No finished Running stays in this window yet.'
                          : formatSampleCopy(goals.dwell.running.sampleSize, 'finished stay')}
                      </p>
                    </>
                  }
                />
              )}
              <article className="analytics-kpi stat-tile">
                <header className="analytics-kpi-head">
                  <h2 className="stat-tile-label">QA checklist</h2>
                  <AnalyticsMetricInfo label="QA checklist">
                    Checklist items on tasks that are on the board now. These are not limited to{' '}
                    {windowName}.
                  </AnalyticsMetricInfo>
                </header>
                {checklistTotal === 0 ? (
                  <p className="analytics-kpi-empty">No checklist items on the board yet.</p>
                ) : (
                  <>
                    <p className="analytics-kpi-value stat-tile-value">
                      {checklistChecked}
                      <span className="analytics-kpi-unit">of {checklistTotal} checked</span>
                    </p>
                    <div
                      className="analytics-progress"
                      role="img"
                      aria-label={`${checklistChecked} of ${checklistTotal} checklist items checked`}
                    >
                      <span style={{ width: `${checklistPercent}%` }} />
                    </div>
                    <p className="analytics-kpi-meta">
                      {checklistPercent}% checked · {summary.checklistCompleteTasks} tasks fully
                      checked · {summary.checklistOpenBugs} open bugs
                    </p>
                  </>
                )}
                <AnalyticsClockChip clock="now" />
              </article>
            </div>
          </section>

          <section className="analytics-people" aria-label="By person">
            <PanelHead
              title="By person"
              info={`New tasks, tasks completed, and column moves are for ${windowName}. Open bugs are the board right now.`}
              caption={<p className="analytics-scope">Both clocks</p>}
            />
            {summary.byPerson.length === 0 ? (
              <AnalyticsEmpty
                filtersActive={filtersActive}
                filterMiss="0 people match these filters."
                nextStep="No person activity in this view yet. Assign or move tasks in this window, then people show up here."
                onClear={clearFilters}
              />
            ) : (
              <div className="analytics-table-wrap">
                <table className="analytics-table">
                  <caption className="sr-only">
                    By person: window counts and board-now open bugs
                  </caption>
                  <thead>
                    <tr>
                      <th scope="col" rowSpan={2}>
                        Person
                      </th>
                      <th scope="colgroup" colSpan={3}>
                        In this window
                      </th>
                      <th scope="col">Right now</th>
                      <th scope="colgroup" colSpan={showOld ? 2 : 1}>
                        In this window
                      </th>
                    </tr>
                    <tr>
                      <th scope="col">New tasks</th>
                      <th scope="col">Completed</th>
                      <th scope="col">{movesName}</th>
                      <th scope="col">Open bugs</th>
                      <th scope="col">Avg to Done</th>
                      {showOld && <th scope="col">Avg in test</th>}
                    </tr>
                  </thead>
                  <tbody>
                    {summary.byPerson.map((row) => (
                      <tr key={row.userId ?? 'unassigned'}>
                        <th scope="row">{row.username}</th>
                        <td data-label="New tasks">{row.tasksCreated}</td>
                        <td data-label="Completed">{row.tasksCompleted ?? row.sampleSizeToDone}</td>
                        <td data-label={movesName}>{row.moves}</td>
                        <td data-label="Open bugs">{row.openBugs}</td>
                        <td data-label="Avg to Done">
                          {durationOrEmpty(row.averageMsToDone, '—')}
                        </td>
                        {showOld && (
                          <td data-label="Avg in test">
                            {durationOrEmpty(row.averageMsInTest, '—')}
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
          <section className="analytics-activity" aria-label="Last interaction">
            <PanelHead
              title="Last interaction"
              info="Last seen is right now. Tasks, checklist, and bug flags are rolling Last 24 hours and Last 7 days — not the toolbar dates. Tasks are distinct cards the person created, moved, edited, deleted, or checked. Checklist is checked Ver items on tasks they last saved (Updated or Checked) — column moves do not take that credit. Bug flags are times they marked a task as Bug. Org and project still apply."
              caption={<p className="analytics-scope">Both clocks</p>}
            />
              {(summary.lastInteractions ?? []).length === 0 ? (
                <AnalyticsEmpty
                  filtersActive={filtersActive}
                  filterMiss="0 people match these filters."
                  nextStep="No people in this view yet. Add organization members, then they show up here."
                  onClear={clearFilters}
                />
              ) : (
                <div className="analytics-table-wrap">
                  <table className="analytics-table">
                    <caption className="sr-only">
                      Last recorded interaction, plus tasks, checklist, and bug flags in the last
                      24 hours and last 7 days
                    </caption>
                    <thead>
                      <tr>
                        <th scope="col" rowSpan={2}>
                          Person
                        </th>
                        <th scope="col" rowSpan={2}>
                          Last interaction
                        </th>
                        <th scope="colgroup" colSpan={3}>
                          Last 24 hours
                        </th>
                        <th scope="colgroup" colSpan={3}>
                          Last 7 days
                        </th>
                        <th scope="col" rowSpan={2}>
                          What they did
                        </th>
                      </tr>
                      <tr>
                        <th scope="col">Tasks</th>
                        <th scope="col">Checklist</th>
                        <th scope="col">Bug flags</th>
                        <th scope="col">Tasks</th>
                        <th scope="col">Checklist</th>
                        <th scope="col">Bug flags</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(summary.lastInteractions ?? []).map((row) => {
                        const never = !row.lastInteractedAt;
                        return (
                          <tr
                            key={row.userId}
                            className={never ? 'analytics-last-never' : undefined}
                          >
                            <th scope="row">{row.username}</th>
                            <td data-label="Last interaction">{renderWhen(row.lastInteractedAt)}</td>
                            <td className="analytics-last-count" data-label="Last 24 hours tasks">
                              {row.tasksLast24h ?? 0}
                            </td>
                            <td
                              className="analytics-last-count"
                              data-label="Last 24 hours checklist"
                            >
                              {row.checklistLast24h ?? 0}
                            </td>
                            <td className="analytics-last-count" data-label="Last 24 hours bug flags">
                              {row.bugsLast24h ?? 0}
                            </td>
                            <td className="analytics-last-count" data-label="Last 7 days tasks">
                              {row.tasksLast7d ?? 0}
                            </td>
                            <td
                              className="analytics-last-count"
                              data-label="Last 7 days checklist"
                            >
                              {row.checklistLast7d ?? 0}
                            </td>
                            <td className="analytics-last-count" data-label="Last 7 days bug flags">
                              {row.bugsLast7d ?? 0}
                            </td>
                            <td className="analytics-last-summary" data-label="What they did">
                              {row.summary || '—'}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
          </section>

          <section className="analytics-flags" aria-label="Grok bug flags">
            <PanelHead
              title="Grok bug flags"
              info={`Latest Grok dossier per task in ${windowName}, with when it was filed. Task is a 1–10 rating of the ticket; Flag is a 1–10 rating of the bug report. Admin-only — never on the board or in task details.`}
              caption={<AnalyticsClockChip clock="window" />}
            />
              {bugFlags.length === 0 ? (
                <AnalyticsEmpty
                  filtersActive={filtersActive}
                  filterMiss="0 Grok bug-flag dossiers match these filters."
                  nextStep="No Grok bug-flag dossiers in this window yet. Flag a task as a bug, then the latest dossier shows up here."
                  onClear={clearFilters}
                />
              ) : (
                <div className="analytics-table-wrap">
                  <table className="analytics-table">
                    <caption className="sr-only">
                      Grok bug-flag dossiers for {windowName}, including when each was filed
                    </caption>
                    <thead>
                      <tr>
                        <th scope="col">#</th>
                        <th scope="col">When</th>
                        <th scope="col">Title</th>
                        <th scope="col">Primary</th>
                        <th scope="col">Secondary</th>
                        <th scope="col">Task score</th>
                        <th scope="col">Flag score</th>
                        <th scope="col">Motivo</th>
                        <th scope="col">Evidence</th>
                      </tr>
                    </thead>
                    <tbody>
                      {bugFlags.map((row) => (
                        <tr key={row.id}>
                          <th scope="row" className="analytics-flag-id">
                            {row.displayId}
                          </th>
                          <td data-label="When">{renderWhen(row.createdAt)}</td>
                          <td className="analytics-flag-title" data-label="Title">
                            {row.title}
                          </td>
                          <td data-label="Primary">
                            <span className="analytics-flag-chip">{row.primary}</span>
                          </td>
                          <td data-label="Secondary">
                            {row.secondary.length === 0 ? (
                              '—'
                            ) : (
                              <div className="analytics-flag-chips">
                                {row.secondary.map((tag) => (
                                  <span key={tag} className="analytics-flag-chip">
                                    {tag}
                                  </span>
                                ))}
                              </div>
                            )}
                          </td>
                          <td className="analytics-flag-id" data-label="Task score">
                            {row.taskScore == null ? '—' : `${row.taskScore}/10`}
                          </td>
                          <td className="analytics-flag-id" data-label="Flag score">
                            {row.flagScore == null ? '—' : `${row.flagScore}/10`}
                          </td>
                          <td className="analytics-flag-motivo" data-label="Motivo">
                            {row.motivo}
                          </td>
                          <td className="analytics-flag-evidence" data-label="Evidence">
                            {row.evidence || '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
          </section>
        </>
      )}
    </div>
  );
}
