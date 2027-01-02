import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Badge, Button, EmptyState, GroupLabel, Icon, ListRow, Notice, PageHeading, Pressable, Skeleton } from 'arc-frontend/react';
import type { IconName } from 'arc-frontend/icons';
import { resultLabels, type Tone } from '../../lib/workflows/areas';
import {
  countStates, orderFeatures, orderFlows, orderModules, readApps, readCoverage,
  type AppCoverage, type CoverageFlow, type CoverageModule, type FlowState, type MapCoverage,
} from '../../lib/workflows/coverage';
import type { WorkflowSummary } from '../../lib/workflows/library';
import './coverage.css';

type Open = (workflowId: string, revision: number) => void;

/** The project's apps, read again each time the view opens. */
export function useApps(projectId: string, enabled: boolean) {
  const [apps, setApps] = useState<AppCoverage[]>();
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    readApps(projectId, controller.signal)
      .then(result => { if (!controller.signal.aborted) setApps(result); })
      .catch(() => { if (!controller.signal.aborted) setFailed(true); });
    return () => { controller.abort(); setApps(undefined); setFailed(false); };
  }, [projectId, enabled, retry]);
  return { apps, failed, retry: () => setRetry(n => n + 1) };
}

const results: Record<FlowState, [string, Tone]> = {
  passed: resultLabels.passed, failed: resultLabels.failed, blocked: resultLabels.blocked,
  running: resultLabels.running, none: resultLabels.none,
  missing: ['No workflow', 'neutral'], skipped: ['Not testable', 'neutral'],
};
const icons: Record<Exclude<FlowState, 'missing'>, IconName> = {
  passed: 'check', failed: 'close', blocked: 'pause', running: 'play', none: 'clock', skipped: 'minus',
};

const Result = ({ state }: { state: FlowState }) =>
  <span className="wf-result" data-tone={results[state][1]}>{results[state][0]}</span>;

function Bar({ covered, failed = 0, total }: { covered: number; failed?: number; total: number }) {
  return <span className="cov-bar" aria-hidden="true">
    <span data-part="passed" style={{ width: covered / total * 100 + '%' }} />
    <span data-part="failed" style={{ width: failed / total * 100 + '%' }} />
  </span>;
}

function FlowRow({ flow, onOpen }: { flow: CoverageFlow; onOpen: Open }) {
  const { state, label, workflows } = flow;
  const only = state !== 'skipped' && workflows.length === 1 ? workflows[0] : undefined;
  const content = <>
    <span className="cov-icon" data-tone={results[state][1]}>
      {state === 'missing' ? <span className="cov-missing" /> : <Icon name={icons[state]} />}
    </span>
    <span className="cov-label">{label}</span>
    {only && <span className="cov-name">{only.name}</span>}
    {state === 'skipped' && <span className="cov-reason">{flow.reason}</span>}
    {!only && state !== 'skipped' && workflows.length > 0 && <span className="cov-links">
      {workflows.map(w => <Button key={w.workflowId} variant="link" onClick={() => onOpen(w.workflowId, w.revision)}>{w.name}</Button>)}
    </span>}
    <Result state={state} />
  </>;
  return <li data-state={state}>
    {only
      ? <Pressable className="cov-flow" aria-label={`${label}, ${only.name}, ${results[state][0]}`}
          onClick={() => onOpen(only.workflowId, only.revision)}>{content}</Pressable>
      : <div className="cov-flow">{content}</div>}
  </li>;
}

function ModuleRow({ module, onOpen }: { module: CoverageModule; onOpen: Open }) {
  const [open, setOpen] = useState(false);
  if (!module.features.length) return <li className="cov-module">
    <h3 className="cov-module-head">
      <span className="cov-icon"><span className="cov-missing" /></span>
      <span className="cov-title">{module.title}</span>
      <span className="cov-count">No features</span>
    </h3>
  </li>;
  const counts = countStates(module.features);
  const flag = counts.failed ? ['danger', counts.failed + ' failed']
    : counts.blocked ? ['warning', counts.blocked + ' stopped'] : undefined;
  return <li className="cov-module">
    <h3>
      <Pressable className="cov-module-head" aria-expanded={open} onClick={() => setOpen(!open)}>
        <Icon name="chevron-right" />
        <span className="cov-title">{module.title || 'Other'}</span>
        {flag && <span className="wf-result cov-flag" data-tone={flag[0]}>{flag[1]}</span>}
        {module.total > 0 && <Bar covered={module.covered} total={module.total} />}
        <span className="cov-count">{module.total ? `${module.covered} of ${module.total}` : 'Not testable'}</span>
      </Pressable>
    </h3>
    {open && <div className="cov-features">{orderFeatures(module.features).map(feature => {
      const here = countStates([feature]);
      const total = feature.flows.length - here.skipped;
      return <section key={feature.id}>
        <div className="cov-feature">
          <h4>{feature.title}</h4>
          {total > 0 && <span className="cov-count">{here.passed} of {total}</span>}
        </div>
        <ul>{orderFlows(feature.flows).map(flow => <FlowRow key={flow.caseId} flow={flow} onOpen={onOpen} />)}</ul>
      </section>;
    })}</div>}
  </li>;
}

const Modules = ({ modules, onOpen }: { modules: CoverageModule[]; onOpen: Open }) =>
  <ul className="cov-modules">{orderModules(modules).map(m => <ModuleRow key={m.id} module={m} onOpen={onOpen} />)}</ul>;

function Summary({ data }: { data: MapCoverage }) {
  const counts = countStates(data.modules.flatMap(m => m.features));
  const badges: [number, string, 'success' | 'neutral' | 'danger' | 'warning' | 'info', boolean?][] = [
    [data.covered, 'passed', 'success', true],
    [counts.failed, 'failed', 'danger'],
    [counts.blocked, 'stopped', 'warning'],
    [counts.running, 'running', 'info'],
    [counts.none, 'not run', 'neutral'],
    [counts.missing, 'no workflow', 'neutral', true],
  ];
  return <div className="cov-summary">
    <PageHeading size="sm" level={2} title={`${data.percent}% covered`} detail={`${data.covered} of ${data.total} flows`} />
    <Bar covered={data.covered} failed={counts.failed} total={data.total} />
    <div className="cov-badges">
      {badges.map(([count, text, tone, always]) => (always || count > 0) && <Badge key={text} tone={tone}>{count} {text}</Badge>)}
      {data.skipped > 0 && <span className="cov-left-out">{data.skipped} not testable, left out</span>}
    </div>
  </div>;
}

function Loading() {
  return <div className="cov-summary" aria-busy="true">
    <p role="status" className="cov-hidden">Loading coverage</p>
    <Skeleton width="12rem" height="2.5rem" />
    <Skeleton width="8rem" />
    <Skeleton height="0.5rem" />
    <Skeleton width="16rem" height="1.5rem" />
    {[0, 1, 2, 3, 4].map(i => <Skeleton key={i} height="3rem" />)}
  </div>;
}

const LoadFailure = ({ onRetry }: { onRetry: () => void }) =>
  <Notice tone="danger" title="Could not load the coverage." actions={<Button variant="primary" onClick={onRetry}>Retry</Button>} />;

function Unknown({ body, to }: { body: string; to: string }) {
  return <EmptyState title="Flows not known yet" level={2} body={body}
    action={<Link className="arc-btn" data-variant="secondary" to={to}>Open Product</Link>} />;
}

interface Props {
  projectId: string;
  orgId: string;
  apps: ReturnType<typeof useApps>;
  app?: AppCoverage;
  summaries: Map<string, WorkflowSummary>;
  onOpen: Open;
}

function AppView({ projectId, product, app, summaries, onOpen, onRetried }: Omit<Props, 'apps' | 'orgId' | 'app'> & { app: AppCoverage; product: string; onRetried: () => void }) {
  const [retry, setRetry] = useState(0);
  const [loaded, setLoaded] = useState<{ data?: MapCoverage }>();
  useEffect(() => {
    const controller = new AbortController();
    setLoaded(undefined);
    readCoverage(projectId, app.mapId, controller.signal)
      .then(data => { if (!controller.signal.aborted) setLoaded({ data }); })
      .catch(() => { if (!controller.signal.aborted) setLoaded({}); });
    return () => controller.abort();
  }, [projectId, app.mapId, retry]);
  if (!loaded) return <Loading />;
  const { data } = loaded;
  if (!data) return <LoadFailure onRetry={() => { onRetried(); setRetry(retry + 1); }} />;
  if (data.percent === null && !data.skipped)
    return <Unknown body="This Product map has no features yet." to={product + '/' + encodeURIComponent(app.mapId)} />;
  return <div className="cov-content">
    {data.percent === null
      ? <PageHeading size="sm" level={2} title="No testable flows" detail={data.skipped + ' not testable'} />
      : <Summary data={data} />}
    <Modules modules={data.modules} onOpen={onOpen} />
    {data.unlinked.length > 0 && <div className="cov-unlinked">
      <GroupLabel text="Workflows not linked to a flow" meta={String(data.unlinked.length)} level={3} inset="none" />
      <ul>{data.unlinked.map(w => {
        const row = summaries.get(w.workflowId);
        return <li key={w.workflowId}><ListRow title={w.name} detail={row?.module || undefined} inset="none"
          end={row && <Result state={row.lastResult ?? 'none'} />} onClick={() => onOpen(w.workflowId, w.revision)} /></li>;
      })}</ul>
    </div>}
  </div>;
}

export function Coverage({ apps, app, orgId, ...props }: Props) {
  const product = `/organizations/${orgId}/projects/${props.projectId}/product`;
  const section = useRef<HTMLElement>(null);
  // Retry removes its own button, so the section keeps the focus.
  const keepFocus = () => section.current?.focus({ preventScroll: true });
  return <section className="cov" aria-label="Coverage" ref={section} tabIndex={-1}>
    {apps.failed ? <LoadFailure onRetry={() => { keepFocus(); apps.retry(); }} />
      : !apps.apps ? <Loading />
      : !app ? <Unknown body="This project has no Product map." to={product} />
      : <AppView key={app.mapId} app={app} product={product} onRetried={keepFocus} {...props} />}
  </section>;
}
