import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { EvidenceSettings } from '../components/workflows/EvidenceSettings';
import { useWorkspace } from '../context/WorkspaceContext';
import { useMediaQuery, SHELL_MOBILE_QUERY } from '../hooks/useMediaQuery';
import { ErrorAlert } from '../components/ErrorAlert';
import { Button } from '../components/Button';
import { useImpact } from '../components/workflows/Impact';
import { readMap, type WorkflowMap } from '../lib/workflows/map';
import '../components/workflows/workflows.css';

const LiveRun = lazy(() => import('../components/workflows/LiveRun').then(m => ({ default: m.LiveRun })));
const Offline = lazy(() => import('../components/workflows/Offline'));
const Investigation = lazy(() => import('../components/workflows/Investigation').then(m => ({ default: m.Investigation })));
const Workflow = lazy(() => import('../components/workflows/Workflow').then(m => ({ default: m.Workflow })));
const SystemMap = lazy(() => import('../components/workflows/SystemMap').then(m => ({ default: m.SystemMap })));
const Library = lazy(() => import('../components/workflows/Library').then(m => ({ default: m.Library })));
const Explorer = lazy(() => import('../components/workflows/Explorer').then(m => ({ default: m.Explorer })));

const views = ['Map', 'Library', 'Workflow', 'Live', 'Offline', 'Findings'];

export default function ProjectWorkflowsPage() {
  const { projectId, orgId } = useParams();
  return <Workspace key={projectId} projectId={projectId!} orgId={orgId!} />;
}

function Workspace({ projectId, orgId }: { projectId: string; orgId: string }) {
  const { projects, projectsError } = useWorkspace();
  const projectName = projects.find(p => p.id === projectId)?.name ?? '';
  const mobile = useMediaQuery(SHELL_MOBILE_QUERY);
  const wideLibrary = useMediaQuery('(min-width: 68.01em)');
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const view = params.get('view') || 'map';
  const [libraryVisited, setLibraryVisited] = useState(false);
  const [explorer, setExplorer] = useState(!mobile);
  const [map, setMap] = useState<WorkflowMap>();
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  const mapTrigger = useRef<HTMLElement | null>(null);
  const heading = useRef<HTMLElement>(null);
  const base = '/organizations/' + orgId + '/projects/';
  const workflow = params.get('workflow');
  const revision = params.get('revision');
  const group = map?.groups.find(g => (!workflow || g.workflowId === workflow) &&
    (!revision || String(g.revision) === revision));
  const selectedId = workflow || group?.workflowId;

  useEffect(() => {
    document.title = 'Workflows · ' + projectName;
    if (view === 'map' && mapTrigger.current?.isConnected) {
      mapTrigger.current.focus({ preventScroll: true });
      mapTrigger.current = null;
    } else heading.current?.focus({ preventScroll: true });
    if (view === 'library') setLibraryVisited(true);
  }, [view, projectName]);

  const mapQuery = new URLSearchParams(params);
  for (const key of [...mapQuery.keys()]) {
    if (!['workflow','revision','buildRef'].includes(key)) mapQuery.delete(key);
  }
  const query = mapQuery.toString();
  const showRun = view === 'live' && !!params.get('run');
  const [runEnvironment, setRunEnvironment] = useState<string>();
  const environment = showRun ? runEnvironment : map?.environment;
  const inspecting = view === 'workflow' || view === 'impact';
  const needsMap = view === 'map' || inspecting || view === 'offline' || (view === 'live' && !showRun);
  const impact = useImpact(projectId, group?.workflowId ?? '', group?.revision ?? 0, params.get('buildRef'), needsMap && !!group);
  useEffect(() => {
    if (!needsMap) return;
    const controller = new AbortController();

    setFailed(false);
    readMap(projectId, new URLSearchParams(query), controller.signal)
      .then(result => { if (!controller.signal.aborted) setMap(result); })
      .catch(() => { if (!controller.signal.aborted) setFailed(true); });
    return () => controller.abort();
  }, [projectId, query, retry, needsMap]);

  function destination(next: string) {
    const search = new URLSearchParams(params);
    search.set('view', next);
    if (group && !showRun) {
      search.set('workflow', group.workflowId);
      search.set('revision', String(group.revision));
    }
    return search;
  }
  function selectWorkflow(id: string, version: number) {
    const search = destination(view === 'library' ? 'workflow' : 'map');
    search.set('workflow', id);
    search.set('revision', String(version));
    for (const key of ['screen', 'state', 'run', 'step', 'visit', 'player', 'guided', 'branch', 'finding', 'width', 'persona']) search.delete(key);
    setParams(search);
  }
  function openLibrary(module?: string) {
    const search = destination('library');
    if (module) search.set('module',module);
    else search.delete('module');
    setParams(search);
  }
  function inspect(state?: string, screen?: string, step?: string) {
    mapTrigger.current = document.activeElement as HTMLElement;
    const search = destination('workflow');
    if (step) search.set('step', step);
    else search.delete('step');
    if (state && screen) {
      search.set('state', state);
      search.set('screen', screen);
    } else {
      search.delete('state');
      search.delete('screen');
    }
    setParams(search);
  }
  function toggleExplorer() {
    setExplorer(!explorer);
    requestAnimationFrame(() => heading.current?.querySelector<HTMLElement>(
      '.wf-body #wf-explorer-toggle, .wf-body #wf-full-canvas, .wf-library-wrap:not([hidden]) > button, .wf-library-wrap:not([hidden]) .wf-explorer header button'
    )?.focus());
  }
  const shared = { projectId, projectName, selectedId, selectWorkflow };
  return <div className="wf-shell">
    <header className="wf-nav">
      <Link to={base + projectId}>Workflows</Link>
      <select name="project" aria-label="Project" value={projectId} onChange={e => navigate(base + e.target.value + '/workflows')}>
        {projects.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
      </select>
      <nav aria-label="Workflow views">
        {views.filter(v => !mobile || v !== 'Live').map(v =>
          <Link key={v} to={'?' + destination(v.toLowerCase())} aria-current={(inspecting ? 'workflow' : view) === v.toLowerCase() ? 'page' : undefined}>
            {mobile && v === 'Workflow' ? 'Flow' : v}
          </Link>)}
        <EvidenceSettings project={projectId} />
      </nav>
      {!mobile && environment && <small>{environment}</small>}
      <Button onClick={() => {
        const search = destination('live');
        if (showRun && !mobile && !params.get('player')) search.set('player','mini');
        else search.delete('player');
        setParams(search);
      }}>{!params.get('run') ? 'New run' : mobile ? 'Watch run' : showRun && !params.get('player') ? 'Mini player' : 'Watch live run'}</Button>
    </header>
    <main tabIndex={-1} ref={heading}>
      <ErrorAlert>{projectsError}</ErrorAlert>
      <Suspense fallback={<p role="status">Loading workflows...</p>}>
        {(libraryVisited || view === 'library') && <div className="wf-library-wrap" hidden={view !== 'library'}>
          {wideLibrary && (explorer
            ? <Explorer {...shared} openLibrary={openLibrary} onHide={toggleExplorer} />
            : <Button variant="secondary" onClick={toggleExplorer}>Show explorer</Button>)}
          <Library {...shared} active={view === 'library'} module={params.get('module') ?? undefined} />
        </div>}
        {view === 'live' && <LiveRun key={params.get('run') || selectedId + ':' + revision} projectId={projectId} mobile={mobile}
          onEnvironment={setRunEnvironment} workflow={selectedId} revision={Number(revision) || group?.revision} />}
        {view === 'offline' && (failed ? <ErrorAlert>Could not load workflows. <Button onClick={() => setRetry(retry+1)}>Retry</Button></ErrorAlert>
          : !map ? <p role="status">Loading workflows...</p>
          : !group ? <Button onClick={() => openLibrary()}>Open library</Button>
          : <Offline key={[group.workflowId, group.revision, params.get('guided') || params.get('run')].join('/')}
              project={projectId} group={group} environment={map.environment} />)}
        {view === 'findings' && <Investigation key={projectId + ':' + params.get('run')} projectId={projectId} />}
        {inspecting && (failed ? <ErrorAlert>Could not load steps. <Button onClick={() => setRetry(retry+1)}>Retry</Button></ErrorAlert>
          : !map ? <p role="status">Loading workflow...</p>
          : !group ? <Button onClick={() => openLibrary()}>Open library</Button>
          : !impact.revision ? impact.status
          : <Workflow revision={impact.revision} impact={impact} key={group.workflowId + group.revision} {...{ projectId, projectName, map, group, mobile }}
              navigate={(next, stepId) => {
                const search = destination(next);
                if (stepId) search.set('step', stepId);
                if (next === 'impact' && stepId && search.get('state')) {
                  const state = map.states.find(s => s.id === search.get('state'));
                  if (!state?.stepIds?.includes(stepId)) {
                    search.delete('state');
                    search.delete('screen');
                  }
                }
                setParams(search);
              }} />)}
        {needsMap && <div className="wf-body" hidden={view !== 'map'}>
          {explorer && <Explorer {...shared} openLibrary={openLibrary} onHide={toggleExplorer} />}
          {failed ? <ErrorAlert>Could not load the map. <Button onClick={() => setRetry(retry+1)}>Retry</Button></ErrorAlert>
            : !map ? <p role="status">Loading map...</p>
            : !group ? <div><h1>No workflow selected</h1><Button onClick={() => openLibrary()}>Open library</Button></div>
            : <SystemMap impact={impact} key={group.workflowId + group.revision} {...{map,group,projectId,projectName,explorer,toggleExplorer,mobile,inspect,openLibrary}} />}
        </div>}
      </Suspense>
    </main>
  </div>;
}
