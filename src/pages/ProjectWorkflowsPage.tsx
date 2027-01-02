import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { EvidenceSettings } from '../components/workflows/EvidenceSettings';
import { useWorkspace } from '../context/WorkspaceContext';
import { useMediaQuery, SHELL_MOBILE_QUERY } from '../hooks/useMediaQuery';
import { Button, EmptyState, Notice, Segmented, Select } from 'arc-frontend/react';
import { Coverage, useApps } from '../components/workflows/Coverage';
import { useImpact } from '../components/workflows/Impact';
import { StepPanel, useSummaries, WorkflowHead } from '../components/workflows/Panel';
import { SystemMap, type MapLook } from '../components/workflows/SystemMap';
import { readMap, type WorkflowMap } from '../lib/workflows/map';
import { listLibrary } from '../lib/workflows/library';
import type { RunProgress } from '../components/workflows/LiveRun';
import '../components/workflows/workflows.css';
import { GoalChip } from '../components/goals/GoalChip';

const LiveRun = lazy(() => import('../components/workflows/LiveRun').then(m => ({ default: m.LiveRun })));
const Offline = lazy(() => import('../components/workflows/Offline'));
const Investigation = lazy(() => import('../components/workflows/Investigation').then(m => ({ default: m.Investigation })));
const Workflow = lazy(() => import('../components/workflows/Workflow').then(m => ({ default: m.Workflow })));

export type PanelState = 'list' | 'path' | 'run' | 'failure' | 'offline';

/** Every saved `?view=` value keeps resolving: old links open the map with the matching panel. */
export function panelFor(view: string, workflow: string | null): PanelState {
  switch (view) {
    case 'map': return workflow ? 'path' : 'list';
    case 'workflow': case 'impact': return 'path';
    case 'live': return 'run';
    case 'findings': return 'failure';
    case 'offline': return 'offline';
    default: return 'list';
  }
}
const panelLabels: Record<PanelState, string> = {
  list: 'Workflows', path: 'Workflow', run: 'Run', failure: 'Failed run', offline: 'Offline run',
};
const views = [{ value: 'map', label: 'Map' }, { value: 'coverage', label: 'Coverage' }];
const transient = ['screen', 'state', 'run', 'step', 'visit', 'player', 'guided', 'branch', 'finding', 'width', 'persona', 'frame'];

export default function ProjectWorkflowsPage() {
  const { projectId, orgId } = useParams();
  return <Workspace key={projectId} projectId={projectId!} orgId={orgId!} />;
}

function Workspace({ projectId, orgId }: { projectId: string; orgId: string }) {
  const { projects, projectsError } = useWorkspace();
  const projectName = projects.find(p => p.id === projectId)?.name ?? '';
  const mobile = useMediaQuery(SHELL_MOBILE_QUERY);
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const view = params.get('view') || 'map';
  const workflow = params.get('workflow');
  const revision = params.get('revision');
  const panel = panelFor(view, workflow);
  const look: MapLook = params.get('map') === 'areas' ? 'areas' : 'pages';
  const detail = view === 'workflow' || view === 'impact';
  const coverage = view === 'coverage';
  const apps = useApps(projectId, coverage);
  const appId = params.get('app');
  const app = apps.apps?.find(a => a.mapId === appId)
    ?? apps.apps?.find(a => a.percent !== null) ?? apps.apps?.[0];
  const switched = useRef(false);
  const [projectMap, setProjectMap] = useState<WorkflowMap>();
  const [historical, setHistorical] = useState<{ key: string; map: WorkflowMap }>();
  const buildRef = params.get('buildRef');
  const missing = projectMap && workflow && revision && !projectMap.groups.some(g =>
    g.workflowId === workflow && String(g.revision) === revision);
  const scoped = missing ? new URLSearchParams({ workflow, revision, ...(buildRef && { buildRef }) }).toString() : '';
  const map = scoped ? historical?.key === scoped ? historical.map : undefined : projectMap;
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  const [canCreate, setCanCreate] = useState(false);
  const mapTrigger = useRef<HTMLElement | null>(null);
  const pageRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLElement>(null);
  const opened = useRef(false);
  const group = map?.groups.find(g => (!workflow || g.workflowId === workflow) &&
    (!revision || String(g.revision) === revision));
  const selectedId = workflow || (panel === 'list' ? undefined : group?.workflowId);
  const selected = panel === 'list' ? undefined : group;
  const inspecting = detail && map?.states.find(state => state.id === params.get('state'));
  const owner = inspecting && inspecting.members?.[0];
  const inspectedGroup = inspecting && owner && !inspecting.members?.some(m => m.workflowId === group?.workflowId)
    ? map?.groups.find(g => g.workflowId === owner.workflowId) : group;

  useEffect(() => { document.title = 'Workflows · ' + projectName; }, [projectName]);

  // Focus follows the panel: back to the map node that opened a step, otherwise the panel heading.
  const focusKey = panel + (detail ? ':detail' : selected?.workflowId ?? '');
  useEffect(() => {
    if (!opened.current) { opened.current = true; return; }
    if (!detail && mapTrigger.current?.isConnected) {
      mapTrigger.current.focus({ preventScroll: true });
      mapTrigger.current = null;
      return;
    }
    const frame = requestAnimationFrame(() => {
      if (panelRef.current) panelRef.current.scrollTop = 0;
      const heading = (mobile && !detail && panel === 'path' ? null : panelRef.current?.querySelector<HTMLElement>('h2, h1'))
        ?? pageRef.current?.querySelector<HTMLElement>('h1');
      heading?.setAttribute('tabindex', '-1');
      (heading ?? panelRef.current)?.focus({ preventScroll: !mobile });
    });
    return () => cancelAnimationFrame(frame);
  }, [focusKey, detail]);

  // The header moves between the map and the page, so the switch mounts again and loses focus.
  useEffect(() => {
    if (!switched.current) return;
    switched.current = false;
    pageRef.current?.querySelector<HTMLElement>('.wf-view input:checked')?.focus();
  }, [coverage]);
  // The chosen app stays in the address, so a copied link or a reload opens it again.
  useEffect(() => {
    if (coverage && app && app.mapId !== appId) showApp(app.mapId, true);
  }, [coverage, app?.mapId, appId]);

  const showRun = view === 'live' && !!params.get('run');
  const [runEnvironment, setRunEnvironment] = useState<string>();
  const [progress, setProgress] = useState<RunProgress>();
  const runPanel = panel === 'run' || panel === 'failure';
  const run = useMemo(() => {
    if (!runPanel || !progress || !map) return {};
    const stateOf = (step?: string) => step ? map.states.find(s => (s.members ? s.members.find(m => m.workflowId === selectedId)?.stepIds : s.stepIds)?.includes(step))?.id : undefined;
    const activeState = stateOf(progress.failedStepId ?? progress.activeStepId);
    const reached = new Set([...progress.passedStepIds.map(stateOf), activeState].filter((id): id is string => !!id));
    return { activeState, reached, failed: !!progress.failedStepId };
  }, [runPanel, progress, map, selectedId]);
  const environment = showRun ? runEnvironment : map?.environment;
  const impact = useImpact(projectId, inspectedGroup?.workflowId ?? '', inspectedGroup?.revision ?? 0, buildRef, !!inspectedGroup && panel !== 'list');
  const summaries = useSummaries(projectId, panel + retry);
  useEffect(() => {
    const controller = new AbortController();
    // Only the library owner can create; a failed check just leaves the button out.
    listLibrary(controller.signal).then(library => {
      if (!controller.signal.aborted) setCanCreate(library.canManage);
    }).catch(() => {});
    return () => controller.abort();
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    setFailed(false);
    const query = new URLSearchParams();
    if (buildRef) query.set('buildRef', buildRef);
    readMap(projectId, query, controller.signal)
      .then(result => { if (!controller.signal.aborted) setProjectMap(result); })
      .catch(() => { if (!controller.signal.aborted) setFailed(true); });
    return () => controller.abort();
  }, [projectId, buildRef, retry]);
  useEffect(() => {
    if (projectMap) setFailed(false);
    if (!scoped) return;
    const controller = new AbortController();
    readMap(projectId, new URLSearchParams(scoped), controller.signal)
      .then(result => { if (!controller.signal.aborted) setHistorical({ key: scoped, map: result }); })
      .catch(() => { if (!controller.signal.aborted) setFailed(true); });
    return () => controller.abort();
  }, [projectId, projectMap, scoped, retry]);

  function destination(next: string) {
    const search = new URLSearchParams(params);
    search.set('view', next);
    if (group && !showRun) {
      search.set('workflow', group.workflowId);
      search.set('revision', String(group.revision));
    }
    return search;
  }
  function go(next: string, values: Record<string, string> = {}) {
    const search = destination(next);
    for (const key of transient) search.delete(key);
    for (const [key, value] of Object.entries(values)) search.set(key, value);
    setParams(search);
  }
  function showView(next: string) {
    const search = new URLSearchParams(params);
    for (const key of ['workflow', 'revision', ...transient]) search.delete(key);
    search.set('view', next);
    switched.current = true;
    setParams(search);
  }
  function showApp(id: string, replace = false) {
    const search = new URLSearchParams(params);
    search.set('app', id);
    setParams(search, { replace });
  }
  function openWorkflow(id: string, version: number, step?: string) {
    go('map', { workflow: id, revision: String(version), ...(step && { step }) });
  }
  function showList() {
    const search = new URLSearchParams({ view: 'map' });
    const buildRef = params.get('buildRef');
    if (buildRef) search.set('buildRef', buildRef);
    if (look === 'areas') search.set('map', look);
    setParams(search);
  }
  function showLook(next: MapLook) {
    const search = new URLSearchParams(params);
    if (next === 'areas') search.set('map', next); else search.delete('map');
    setParams(search, { replace: true });
  }
  function showDetails(step: string) {
    mapTrigger.current = document.activeElement as HTMLElement;
    const search = destination('workflow');
    search.set('step', step);
    setParams(search);
  }
  const retryButton = <Button variant="primary" onClick={() => setRetry(retry + 1)}>Retry</Button>;
  const loading = (what: string) => <p role="status">Loading {what}...</p>;

  const head = panel === 'path' && !detail && selected && <WorkflowHead key={selected.workflowId} group={selected} page={mobile}
    revision={impact.revision} summary={summaries.rows.get(selected.workflowId)} onClose={mobile ? undefined : showList}
    onRun={() => go('live', { workflow: selected.workflowId, revision: String(selected.revision) })} onOffline={() => go('offline')}
    onOpenRun={(run, failure) => go(failure ? 'findings' : 'live', { run, workflow: selected.workflowId, revision: String(selected.revision) })} />;

  function pathPanel() {
    if (failed) return <Notice tone="danger" title="Could not load the workflow." actions={retryButton} />;
    if (!map) return loading('workflow');
    if (!inspectedGroup) return <>
      <h2>Workflow unavailable</h2>
      <Button onClick={showList}>All workflows</Button>
    </>;
    if (!impact.revision) return impact.status;
    if (!detail) return <StepPanel revision={impact.revision} map={map} stepId={params.get('step')}
      onStep={step => openWorkflow(impact.revision!.workflowId, impact.revision!.revision, step)}
      onOpen={openWorkflow} onDetails={showDetails} onReload={() => setRetry(retry + 1)}
      onSaved={value => {
        setRetry(retry + 1);
        openWorkflow(value.workflowId, value.revision, params.get('step') ?? undefined);
      }} />;
    return <Workflow revision={impact.revision} impact={impact} key={inspectedGroup.workflowId + inspectedGroup.revision} projectId={projectId} map={map} group={inspectedGroup}
      navigate={(next, stepId) => {
        const search = destination(next);
        if (stepId) search.set('step', stepId);
        if (next === 'map') for (const key of ['state', 'screen', 'step']) search.delete(key);
        if (next === 'impact' && stepId && search.get('state')) {
          const state = map.states.find(s => s.id === search.get('state'));
          if (!state?.stepIds?.includes(stepId)) {
            search.delete('state');
            search.delete('screen');
          }
        }
        setParams(search);
      }} />;
  }

  const anchor = selected ?? map?.groups[0];
  const total = map && (map.groups.length === 1 ? '1 workflow' : map.groups.length + ' workflows');
  const screens = map && new Set(map.states.map(s => s.title)).size;
  const meta = map && (selected ? 'Showing 1 of ' + total + (runPanel && environment ? ', ' + environment : '') : total + ', ' + (screens === 1 ? '1 screen' : screens + ' screens'));
  const inlineHeader = !mobile && !coverage && panel !== 'offline' && !failed && !!anchor;
  const viewRow = (coverage || (!workflow && panel === 'list')) && <div className="wf-view">
    <Segmented label="View" options={views} value={coverage ? 'coverage' : 'map'} onSelect={showView} />
    {coverage && apps.apps && apps.apps.length > 1 && <Select className="cov-app" aria-label="App" value={app!.mapId}
      options={apps.apps.map(a => ({ value: a.mapId, label: a.name }))} onSelect={id => showApp(id)} />}
  </div>;
  const header = (
    <header className="page-header wf-head">
      <div>
        <h1>Workflows</h1>
        {meta && <p className="page-subtitle">{meta}</p>}
        {selected && <GoalChip orgId={orgId} projectId={projectId} kind="workflow" refId={selected.workflowId} />}
        {projectsError && <Notice tone="danger" title={projectsError} />}
        {summaries.error && <Notice tone="danger" title={summaries.error} actions={retryButton} />}
      </div>
      {mobile && viewRow}
      {/* The phone coverage board has only the title, the view and the app. */}
      {(!selected || mobile) && !(mobile && coverage) && <><EvidenceSettings project={projectId} />
      <Select className="wf-project" aria-label="Project" value={projectId} options={projects.map(p => ({ value: p.id, label: p.name }))}
        onSelect={id => navigate('/organizations/' + orgId + '/projects/' + id + '/workflows')} />
      {canCreate && <Link data-variant="primary" className="arc-btn" to={'/workflows?new=' + encodeURIComponent(projectId)}>New workflow</Link>}</>}
      {!mobile && viewRow}
    </header>
  );
  const body = coverage
    ? <Coverage {...{ projectId, orgId, apps, app }} summaries={summaries.rows} onOpen={openWorkflow} />
    : panel === 'offline'
    ? <section className="wf-offline-page">
        <Button variant="link" className="wf-back" onClick={() => go('map')}>‹ {group?.title ?? 'Workflows'}</Button>
        {failed ? <Notice tone="danger" title="Could not load workflows." actions={retryButton} />
          : !map ? loading('workflows')
          : !group ? <Button onClick={showList}>All workflows</Button>
          : <Suspense fallback={loading('offline mode')}>
              <Offline key={[group.workflowId, group.revision, params.get('guided') || params.get('run')].join('/')}
                project={projectId} group={group} environment={map.environment} />
            </Suspense>}
      </section>
    : <>
        <div className="wf-canvas">
          {failed ? <Notice tone="danger" title="Could not load the map." actions={retryButton} />
            : !map ? loading('map')
            : anchor ? <SystemMap header={inlineHeader && header} summaries={summaries.rows} selected={selected?.workflowId} draft={impact.revision?.draft}
                step={params.get('step') ?? (selected && impact.revision?.draft.entry)} onShowAll={showList} onOpen={openWorkflow} onLook={showLook} {...{ map, mobile, projectId, look }} {...run} />
            : <EmptyState title="No workflows yet" body="Record one from the Arc extension." action={<Link to="/workflows">Open the Workflows hub</Link>} />}
        </div>
        {panel !== 'list' && <aside className="wf-panel" ref={panelRef} tabIndex={-1} aria-label={panelLabels[panel]}>
          <div className="wf-panel-body" key={panel + (detail ? ':detail' : selected?.workflowId)}>
            {!mobile && head}
            <Suspense fallback={loading('panel')}>
            {panel === 'path' && pathPanel()}
            {panel === 'run' && <LiveRun key={params.get('run') || selectedId + ':' + revision} projectId={projectId} mobile={mobile}
              onEnvironment={setRunEnvironment} onProgress={setProgress} workflow={selectedId} revision={Number(revision) || group?.revision} />}
            {panel === 'failure' && <Investigation key={projectId + ':' + params.get('run')} projectId={projectId}
              workflowTitle={group?.title} onProgress={setProgress} />}
            </Suspense>
          </div>
        </aside>}
      </>;
  return <div className="wf-page" ref={pageRef} data-panel={panel} data-view={coverage ? 'coverage' : undefined} data-inline={inlineHeader || undefined}>
    {mobile && selected && panel !== 'offline' && <Button className="wf-show-all" variant="link" onClick={showList}>← Show all</Button>}
    {mobile && head}
    {!inlineHeader && !(mobile && head) && header}
    {body}
  </div>;
}
