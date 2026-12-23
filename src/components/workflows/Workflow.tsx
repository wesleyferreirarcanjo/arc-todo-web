import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { changeFor, Impact, type useImpact } from './Impact';
import { listWorkflows, type WorkflowRevision, type WorkflowSummary } from '../../lib/workflows/library';
import type { WorkflowMap } from '../../lib/workflows/map';
import { branches, openPreview, type InspectionState, type Visit } from '../../lib/workflows/openPreview';
import { Button, Notice } from 'arc-frontend/react';
import { StepSettings } from './StepSettings';
import { VisitInspector } from './VisitInspector';
import './inspection.css';

type Props = {
  revision: WorkflowRevision;
  impact: ReturnType<typeof useImpact>;
  projectId: string;
  group: WorkflowMap['groups'][number];
  map: WorkflowMap;
  navigate: (view: string, step?: string) => void;
};

export function Workflow({ revision, impact, projectId, group, map, navigate }: Props) {
  const [params, setParams] = useSearchParams();
  const reviewing = params.get('view') === 'impact';
  const [summary, setSummary] = useState<WorkflowSummary>();
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  const [origin, setOrigin] = useState<URLSearchParams>();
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

  const alert = error && <Notice tone="danger" title={error}
    actions={<Button variant="primary" onClick={() => setRetry(retry + 1)}>Retry</Button>} />;

  const { draft } = revision;
  const states = new Map<string, InspectionState>(map.states.map(s => [s.id, s]));
  const requestedStep = params.get('step');
  const selected = requestedStep && map.states.find((s: InspectionState) => s.stepIds?.includes(requestedStep));
  const current = states.get(params.get('state') || (selected && selected.id) || group.entryId);
  const steps = draft.steps.filter(s => current?.stepIds?.includes(s.id) ?? s.screenId === current?.screenId);
  const step = steps.find(s => s.id === requestedStep) ?? steps[0];
  if (!current || !step || (reviewing && step.id !== requestedStep)) return <Notice tone="danger" title="Step unavailable."
    actions={<Button variant="primary" onClick={() => navigate('map')}>System map</Button>} />;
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
  const changed = changeFor(impact.report, { screenId: step.screenId, stepIds: [step.id] })
    ?? [current, ...branches(current.id, map.edges).map(e => states.get(e.to))]
      .map(state => state && changeFor(impact.report, state)).find(Boolean);
  const otherSteps = reviewing && impact.report ? draft.steps.filter(s => s.id !== step.id &&
    changeFor(impact.report, { screenId: s.screenId, stepIds: [s.id] })) : [];
  const review = (id: string) => {
    setOrigin(params);
    navigate('impact', id);
    requestAnimationFrame(() => inspection.current?.focus());
  };
  const inspectChange = () => reviewing
    ? <Button variant="primary" onClick={() => origin ? setParams(origin) : navigate('workflow', step.id)}>View workflow</Button>
    : changed && <Button variant="primary" onClick={() => review(changed.step.id)}>Inspect change</Button>;
  const editButton = <Button onClick={edit}>Edit step</Button>;
  const active = { ...current, visits,
    resultVisit: current.resultVisit?.stepId === step.id ? current.resultVisit : undefined };
  return <>
    {editing && <StepSettings revision={revision} stepId={step.id}
      onCancel={() => { setEditing(false); requestAnimationFrame(() => editTrigger.current?.focus()); }}
      onSaved={value => changeRevision(value.revision)} onReload={() => changeRevision()} />}
    <div ref={inspection} tabIndex={-1} className="wf-inspector" hidden={editing}>
      <Button variant="link" className="wf-back" onClick={() => navigate('map')}>‹ {draft.journey}</Button>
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
      <footer>{liveRunId && <Button variant="primary" onClick={() => open({ ...active, liveRunId })}>Inspect live</Button>}
        {inspectChange()}{editButton}
        <Button onClick={() => open(active)}>Open screen</Button>
        {reason && <Notice tone="danger" title={reason} />}
      </footer>
      {steps.length > 1 && <details key={current.id} open={steps.length <= 5} className="wf-screen-steps">
        <summary>Steps on this screen ({steps.length})</summary>
        {steps.map(s => <Button key={s.id} variant="link" aria-current={s === step ? 'step' : undefined}
          onClick={() => select(current.id, s.id)}>{draft.steps.indexOf(s) + 1}　{s.action} {s.target}</Button>)}
      </details>}
      <details><summary>Assertions</summary>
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
    {preview && <VisitInspector project={projectId} revisionId={revision.id} {...preview} close={() => setPreview(undefined)} />}
  </>;
}
