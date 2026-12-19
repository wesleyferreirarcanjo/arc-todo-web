import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { changeFor, Impact, type useImpact } from './Impact';
import { listWorkflows, type WorkflowRevision, type WorkflowSummary } from '../../lib/workflows/library';
import type { WorkflowMap } from '../../lib/workflows/map';
import { branches, openPreview, type InspectionState, type Visit } from '../../lib/workflows/openPreview';
import { Button } from '../Button';
import { ErrorAlert } from '../ErrorAlert';
import { Branch, type Curve } from './Branch';
import { StepSettings } from './StepSettings';
import { Frame, VisitInspector } from './VisitInspector';
import './inspection.css';

type Props = {
  revision: WorkflowRevision;
  impact: ReturnType<typeof useImpact>;
  projectId: string;
  projectName: string;
  group: WorkflowMap['groups'][number];
  map: WorkflowMap;
  mobile: boolean;
  navigate: (view: string, step?: string) => void;
};
type Summary = WorkflowSummary & { lastResult?: string; lastRunId?: string };

export function Workflow({ revision, impact, projectId, projectName, group, map, mobile, navigate }: Props) {
  const [params, setParams] = useSearchParams();
  const reviewing = params.get('view') === 'impact';
  const [summary, setSummary] = useState<Summary>();
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  const [origin, setOrigin] = useState<{ params: URLSearchParams; stateId: string; label: string; affected: string }>();
  const [editing, setEditing] = useState(false);
  const [preview, setPreview] = useState<{ visit: Visit; live?: boolean }>();
  const [reason, setReason] = useState('');
  const editTrigger = useRef<HTMLElement | null>(null);
  const inspection = useRef<HTMLDivElement>(null);
  const { workflowId, revision: version } = group;
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    setError('');
    listWorkflows(projectId, { query: group.title, module: group.module, signal }).then(page => {
      if (!signal.aborted) setSummary(page.summaries.find(row => row.workflowId === workflowId));
    }).catch(() => { if (!signal.aborted) setError('Could not check the latest run.'); });
    return () => controller.abort();
  }, [projectId, workflowId, version, retry, group.title, group.module]);

  const alert = <ErrorAlert>{error && <>{error} <Button onClick={() => setRetry(retry + 1)}>Retry</Button></>}</ErrorAlert>;

  const { draft } = revision;
  const states = new Map<string, InspectionState>(map.states.map(s => [s.id, s]));
  const requestedStep = params.get('step');
  const selected = requestedStep && map.states.find((s: InspectionState) => s.stepIds?.includes(requestedStep));
  const current = states.get(params.get('state') || (selected && selected.id) || group.entryId);
  const steps = draft.steps.filter(s => current?.stepIds?.includes(s.id) ?? s.screenId === current?.screenId);
  const step = steps.find(s => s.id === params.get('step')) ?? steps[steps.length - 1];
  if (!current || !step || (reviewing && step.id !== requestedStep)) return <ErrorAlert>Step unavailable. <Button onClick={() => navigate('map')}>System map</Button></ErrorAlert>;
  const number = draft.steps.indexOf(step) + 1;
  const visits = current.visits?.filter(v => v.stepId === step.id) ?? [];
  const latest = visits[visits.length - 1];
  const liveRunId = summary?.revision === version && summary.lastResult === 'running' ? summary.lastRunId : undefined;
  function select(id: string, stepId?: string) {
    const next = new URLSearchParams(params);
    next.set('view', 'workflow');
    next.set('state', id);
    next.set('screen', states.get(id)!.screenId);
    if (stepId) next.set('step', stepId);
    else next.delete('step');
    setReason('');
    setParams(next);
    requestAnimationFrame(() => inspection.current?.focus({ preventScroll: true }));
  }
  function changeRevision(next?: number) {
    const search = new URLSearchParams(params);
    search.set('view', 'workflow');
    if (next) {
      search.set('revision', String(next));
      search.set('step', step.id);
      search.delete('state');
    } else {
      search.delete('revision');
      search.delete('state');
      search.delete('screen');
    }
    setEditing(false);
    setParams(search);
  }
  function edit() {
    editTrigger.current = document.activeElement as HTMLElement;
    setEditing(true);
    requestAnimationFrame(() => document.querySelector<HTMLInputElement>('.wf-settings input')?.focus());
  }
  function open(state: InspectionState) {
    const destination = openPreview(state.screenId, state.id, state);
    setReason('');
    switch (destination.kind) {
      case 'live': return setPreview({ live: true, visit: { runId: destination.runId, stepId: step.id, order: 0, outcome: '' } });
      case 'checkpoint': return setPreview({ visit: destination.visit });
      case 'page': window.open(destination.href, '_blank', 'noopener,noreferrer'); return;
      case 'unavailable': setReason(destination.reason);
    }
  }
  const label = mobile ? 'Step ' + number : number + '　/　' + step.target;
  const branch = reviewing && origin?.affected === step.id ? origin : undefined;
  const root = (branch && states.get(branch.stateId)) || current;
  const nodes = [{ state: root, label: branch?.label ?? label,
    x: mobile ? 14 : 40, y: mobile ? 258 : 341, depth: 0 }];
  const curves: Curve[] = [];
  const seen = new Set([root.id]);
  const width = mobile ? 130 : 224;
  for (const node of nodes) {
    if (node.depth >= (mobile ? 1 : 2)) continue;
    const children = branches(node.state.id, map.edges).filter(e => !seen.has(e.to) && states.has(e.to));
    children.forEach((edge, i) => {
      const state = states.get(edge.to)!;
      const x = node.x + (mobile ? 217 : 354);
      const rise = mobile || node.depth ? 100 : 140;
      const gap = mobile ? 200 : node.depth ? 240 : 320;
      let y = node.y + (children.length === 1 ? 0 : i * gap - rise);
      while (nodes.some(n => n.x === x && Math.abs(n.y - y) < (mobile ? 180 : 226))) y += gap;
      curves.push({ x: node.x + width + (mobile ? 7 : 9), y: node.y, width: mobile ? 72 : 112, dy: y - node.y, muted: false });
      nodes.push({ state, x, y, depth: node.depth + 1, label: edge.label });
      seen.add(edge.to);
    });
  }
  const changed = changeFor(impact.report, { screenId: step.screenId, stepIds: [step.id] })
    ?? nodes.map(n => changeFor(impact.report, n.state)).find(Boolean);
  const otherSteps = reviewing && impact.report ? draft.steps.filter(s => s.id !== step.id &&
    changeFor(impact.report, { screenId: s.screenId, stepIds: [s.id] })) : [];
  const review = (id: string) => {
    setOrigin({ params, stateId: current.id, label, affected: id });
    navigate('impact', id);
    requestAnimationFrame(() => inspection.current?.focus());
  };
  const inspectChange = (inline = false) => reviewing
    ? <Button onClick={() => origin ? setParams(origin.params) : navigate('workflow', step.id)}>View workflow</Button>
    : changed && <Button variant={inline ? 'secondary' : 'primary'}
      onClick={() => review(changed.step.id)}>Inspect change</Button>;
  const editButton = <Button variant="secondary" onClick={edit}>Edit step</Button>;
  const active = { ...current, visits,
    resultVisit: current.resultVisit?.stepId === step.id ? current.resultVisit : undefined };
  return <>
    {editing && <StepSettings revision={revision} stepId={step.id}
      onCancel={() => { setEditing(false); requestAnimationFrame(() => editTrigger.current?.focus()); }}
      onSaved={value => changeRevision(value.revision)} onReload={() => changeRevision()} />}
    <div className="wf-inspection" hidden={editing}>
      <section className="wf-map">
        <header className="wf-tools">
          <div><h1>{draft.journey}</h1><small>{projectName}　/　{draft.module}　/　Revision {version}</small></div>
          <Button variant="secondary" onClick={() => navigate('map')}>System map</Button>
          <Button variant="secondary" onClick={() => navigate('offline')}>Offline mode</Button>
          {!mobile && <Button variant="quiet" onClick={edit}>Edit step</Button>}
        </header>
        <div className="wf-forks">
          <div className="wf-scene" style={{ width: Math.max(...nodes.map(n => n.x)) + width + 14,
            height: Math.max(mobile ? 506 : 750, ...nodes.map(n => n.y + (mobile ? 148 : 180))) }}>
            <Branch curves={curves} />
            {nodes.map(({ state, x, y, label }) => {
              const warning = changeFor(impact.report, state);
              const selected = state.id === current.id;
              const frame = selected ? latest : state.visits?.slice().reverse().find(v => v.before);
              const result = selected ? active.resultVisit : state.resultVisit;
              const ref = draft.screens.find(s => s.id === state.screenId)?.maskedImageRef;
              const src = state.thumbnailUrl || (ref && '/' + ref);
              return <button key={state.id} className="wf-node" data-entry={selected} data-status={warning && state.coverage !== 'failed' ? 'changed' : state.coverage}
                style={{ left: x, top: y - width * 5 / 16, width }}
                onClick={() => selected ? open(active) : select(state.id)}>
                <small>{label}</small>
                {frame?.before ? <Frame project={projectId} visit={frame} title={state.title} />
                  : result?.after ? <Frame project={projectId} visit={result} after title={state.title} />
                  : src ? <img src={src} alt="" /> : <span>No preview</span>}
                <strong>{state.title}</strong><small>{state.coverage === 'failed' ? 'Failed' : state.summary || (warning ? warning.change.ref + ' changed' : state.coverage)}</small>
              </button>;
            })}
            {!mobile && changed && !reviewing && <div className="wf-review-change"
              style={{ top: Math.max(609, ...nodes.filter(n => n.depth === 2).map(n => n.y + 150)) }}>
              <Button variant="secondary" onClick={() => review(changed.step.id)}>Review {changed.change.ref.replace(/ validation$/i, '')} change</Button>
            </div>}
            {!mobile && <div className="wf-actions">
              <small>Actions on {current.title}</small>
              {steps.map(s => <Button key={s.id} variant="link" aria-current={s.id === step.id}
                onClick={() => select(current.id, s.id)}>{draft.steps.indexOf(s) + 1}　{s.target}</Button>)}
            </div>}
          </div>
        </div>
        {mobile && <div className="wf-inline">{editButton}{inspectChange(true)}</div>}
      </section>
      <div ref={inspection} tabIndex={-1} className="wf-inspector">
        {alert}
        <section><small>Selected step　/　{number} of {draft.steps.length}</small>
          <h2>{step.target}</h2>
          {reviewing && <p>{current.title} · {current.coverage}</p>}
          <p>{step.action[0].toUpperCase() + step.action.slice(1)}
            {step.preconditions.length > 0 && ' · ' + step.preconditions.join(' · ')}</p>
        </section>
        <section><small>Expected outcome</small>
          <p>{step.outcome.expected.join(' · ')}</p>
          {step.includeInClef && <><small className="wf-question">Clef　/　Optional visual check</small>
            <p>{draft.screens.find(s => s.id === step.screenId)?.description}</p></>}
        </section>
        {impact.status}
        {reviewing && impact.report
          ? <Impact projectId={projectId} impact={impact.report} stepId={step.id} />
          : changed && <section><small>Affected by a change</small>
              <p>{changed.change.ref} changed {changed.change.stage === 'development' ? 'in development' : 'in ' + impact.report?.environmentRef}. Recheck {draft.steps.find(s => s.id === changed.step.id)?.target}.</p>
            </section>}
        {otherSteps.length > 0 && <details><summary>Other affected steps ({otherSteps.length})</summary>
          {otherSteps.map(s => <Button key={s.id} variant="link" onClick={() => navigate('impact', s.id)}>
            {draft.steps.indexOf(s) + 1}　{s.target}</Button>)}
        </details>}
        <footer>{inspectChange()}{editButton}
          <Button variant="secondary" onClick={() => open(active)}>Open screen</Button>
          {liveRunId && <Button onClick={() => open({ ...active, liveRunId })}>Inspect live</Button>}
          <ErrorAlert>{reason}</ErrorAlert>
        </footer>
        <details><summary>Actions and assertions</summary>
          {steps.map(s => <Button key={s.id} variant="link" onClick={() => select(current.id, s.id)}>{s.action} {s.target}</Button>)}
          {latest && <p>Actual　{latest.outcome}</p>}
          <p>Forbidden　{step.outcome.forbidden.join(' · ') || 'None'}</p>
          <p>Deadline　{step.outcome.deadlineMs} ms</p>
          {draft.edges.filter(e => e.from === step.id).map(e =>
            <p key={e.to + e.condition}>{e.condition} → {draft.steps.find(s => s.id === e.to)?.target}</p>)}
        </details>
        {visits.length > 0 && <details><summary>Recorded visits ({visits.length})</summary>
          {visits.map(v => <Button key={v.runId + '/' + v.order} variant="link" onClick={() => setPreview({visit:v})}>
            {v.order}　{v.outcome}</Button>)}
        </details>}
      </div>
    </div>
    {preview && <VisitInspector project={projectId} revisionId={revision.id} {...preview} close={() => setPreview(undefined)} />}
  </>;
}
