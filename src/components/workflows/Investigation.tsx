import { ViewportMatrix } from './ViewportMatrix';
import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { findings, routeFinding, scores, type Decision, type Finding } from '../../lib/workflows/findings';
import { Badge, Button, Dialog, Notice, Pressable, Select } from 'arc-frontend/react';
import { useExitContent } from '../../lib/ui/useExitContent';
import { Frame } from './VisitInspector';
import { StepSettings } from './StepSettings';
import { getRevision, type WorkflowRevision } from '../../lib/workflows/library';
import type { RunProgress } from './LiveRun';
import './inspection.css';
import './investigation.css';

type Results = Awaited<ReturnType<typeof findings>>;
const title = (event: Finding) => event.title || event.stepId + ' · ' + (event.diagnosis?.reason ?? event.outcome);
const keyOf = (event: Finding) => event.diagnosis?.findingId ?? 'visit-' + event.seq;
const verdicts = {
  matched: 'Expected failure matched',
  'wrong-failure': 'Wrong failure',
  'unexpected-pass': 'Unexpected pass',
  inconclusive: 'Inconclusive',
};
const percent = (value: number) => Math.round(value * 100) + '%';

export function Investigation({ projectId, workflowTitle, onProgress }: {
  projectId: string;
  workflowTitle?: string;
  /** Where the run broke, for the map beside the panel. Called with nothing on close. */
  onProgress?: (progress?: RunProgress) => void;
}) {
  const [params, setParams] = useSearchParams();
  const run = params.get('run');
  const [result, setResult] = useState<Results>();
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  const [open, setOpen] = useState(false);
  const evidence = useExitContent(open, true);
  const [editing, setEditing] = useState<WorkflowRevision | null>(null);
  const [editError, setEditError] = useState('');
  useEffect(() => {
    if (!run) return;
    const controller = new AbortController();
    setFailed(false);
    findings(projectId, run, controller.signal).then(data => {
      if (!controller.signal.aborted) setResult(data);
    }).catch(() => { if (!controller.signal.aborted) setFailed(true); });
    return () => controller.abort();
  }, [projectId, run, retry]);

  const id = params.get('finding');
  const event = !result ? undefined : id ? result.items.find(e => keyOf(e) === id)
    : result.items.find(e => e.seq === Number(params.get('visit'))) ?? result.items[0];
  const passedKey = [...new Set(result?.events?.filter(e => e.outcome === 'passed').map(e => e.stepId))].join('\n');
  useEffect(() => {
    if (result) onProgress?.({ passedStepIds: passedKey ? passedKey.split('\n') : [], failedStepId: event?.stepId });
  }, [onProgress, result, passedKey, event?.stepId]);
  useEffect(() => () => onProgress?.(), [onProgress]);

  function navigate(view: string, step?: string) {
    const next = new URLSearchParams(params);
    next.set('view', view);
    for (const key of ['screen', 'state', 'step']) next.delete(key);
    if (view === 'live' || view === 'map') for (const key of ['run', 'finding', 'visit', 'frame', 'player']) next.delete(key);
    if (step) next.set('step', step);
    if (result?.state.workflowId) next.set('workflow', result.state.workflowId);
    if (result?.state.revision) next.set('revision', String(result.state.revision));
    setParams(next);
  }
  if (!run) return <section><h1>Choose a run</h1><Button variant="primary" onClick={() => navigate('live')}>Open runs</Button></section>;
  if (failed) return <Notice tone="danger" title="Could not load findings."
    actions={<Button variant="primary" onClick={() => setRetry(retry + 1)}>Retry</Button>} />;
  if (!result) return <p role="status">Loading findings...</p>;
  const matrix = result.state.viewportPlan && <ViewportMatrix project={projectId} events={result.events}
    plan={result.state.viewportPlan} steps={result.steps?.map(s => s.id) ?? []} />;
  if (!event && matrix) return <div className="wf-investigation"><h1>Responsive results</h1>{matrix}</div>;
  if (!event) return <section><h1>{id ? 'Finding unavailable' : 'No findings recorded'}</h1>
    <Button variant="primary" onClick={() => navigate('live')}>View run</Button></section>;
  const step = result.steps?.find(s => s.id === event.stepId);
  const { diagnosis, status, evaluation, comparison, verdict } = event;
  const route = result.routes.find(r => r.findingId === diagnosis?.findingId);
  const prefix = comparison?.errorCode === 'api-check' ? 'HTTP ' : '';
  const pending = status === 'pending-diagnosis' || status === 'decision';
  const confirmed = diagnosis?.classification === 'product';
  const answers = scores(event);
  const visit = { ...event, order: event.seq };
  async function edit() {
    const { workflowId, revision } = result!.state;
    setEditError('');
    if (!workflowId || !revision) return setEditError('This run has no saved workflow revision to edit.');
    try {
      setEditing(await getRevision(projectId, workflowId, revision));
      requestAnimationFrame(() => document.querySelector<HTMLInputElement>('.wf-settings input')?.focus());
    } catch {
      setEditError('Could not open the step. Check project access and retry.');
    }
  }
  const close = () => {
    setEditing(null);
    // The failure view remounts after the editor closes: return focus to its Edit step button.
    requestAnimationFrame(() => document.querySelector<HTMLElement>('.wf-investigation .run-dock button')?.focus());
  };
  if (editing) return <div className="wf-investigation">
    <Button variant="link" className="wf-back" onClick={close}>‹ Run {run.slice(0, 8)}</Button>
    <StepSettings revision={editing} stepId={event.stepId} onCancel={close} onReload={close}
      onSaved={saved => {
        const next = new URLSearchParams(params);
        for (const key of ['run', 'finding', 'visit', 'screen', 'state']) next.delete(key);
        next.set('view', 'workflow');
        next.set('revision', String(saved.revision));
        next.set('step', event.stepId);
        setParams(next);
      }} />
  </div>;
  const number = (result.steps?.findIndex(s => s.id === event.stepId) ?? -1) + 1;
  const failedHere = confirmed || event.outcome === 'failed' || !!comparison;
  const others = (result.state.branches ?? []).filter(b => b.id !== event.branchId);
  return <div className="wf-investigation">
    <Button variant="link" className="wf-back" onClick={() => navigate('map')}>‹ {workflowTitle || 'Workflow'}</Button>
    <header className="run-head">
      <h2>Run {run.slice(0, 8)}</h2>
      <Badge tone={failedHere ? 'danger' : 'neutral'}>{failedHere ? 'Failed' : event.outcome[0].toUpperCase() + event.outcome.slice(1)}</Badge>
      <small>{number ? 'Stopped at step ' + number + ' of ' + result.steps!.length : event.stepId}</small>
    </header>
    {result.items.length > 1 && <Select aria-label="Finding" value={keyOf(event)}
      onSelect={value => { params.set('finding', value); setParams(params); }}
      options={result.items.map(item => ({ value: keyOf(item), label: item.seq + ' · ' + title(item) }))} />}
    {matrix}
    <small className="wf-after">{number ? 'After step ' + number + '  /  ' : ''}{step?.target ?? title(event)}</small>
    <Pressable className="wf-open-frame" aria-label="Open original evidence" onClick={() => setOpen(true)}>
      <Frame project={projectId} visit={visit} after title={'After ' + event.intent} />
    </Pressable>
    <dl className="wf-outcome">
      <dt>Expected</dt>
      <dd>{comparison ? prefix + comparison.expected : step?.outcome.expected.join(' ') || 'No expected result recorded.'}</dd>
      <dt>Observed</dt>
      <dd>{comparison ? prefix + comparison.observed : event.observed || [event.outcome, ...event.errors].join(' · ')}</dd>
      <dt>Other branches</dt>
      <dd>{others.length ? others.map(b => b.status).join(', ') : 'None in this run'}</dd>
    </dl>
    <small>{event.action} · {event.stepId} · {event.outcome}
      {comparison ? ' · ' + comparison.elapsedMs + ' ms of ' + comparison.deadlineMs + ' ms'
        : event.at ? ' · ' + new Date(event.at).toLocaleString() : ''}
    </small>
    <nav className="run-links" aria-label="Failure actions">
      <Button variant="link" onClick={() => navigate('workflow', event.stepId)}>Inspect step</Button>
      <Button variant="link" onClick={() => navigate('workflow')}>View workflow</Button>
    </nav>
    <div className="wf-comparison">
      <aside>
        {verdict && <strong>{verdicts[verdict]}</strong>}
        {result.pin && <p>Expected failure at {result.pin.stepId} · {result.pin.errorCode} {result.pin.observedValue}</p>}
        <p>{route ? 'Reporting decision · ' + route.status + (route.reason ? ' · ' + route.reason.replace(/-/g, ' ') : '') : 'No report filed'}</p>
        {route?.reportId && <a href={'/board?task=' + encodeURIComponent(route.reportId)}>Open report</a>}
        {diagnosis ? <>
        <small className="wf-verdict" data-failed={confirmed}>
          {confirmed ? 'Confirmed failure' : pending ? 'Investigating' : 'Needs review'}
        </small>
        <h2>Suggested diagnosis</h2>
        <p>{diagnosis.reason}</p>
        <small>Independent evaluation   /   {evaluation?.modelId || 'Unavailable'}</small>
        <strong>{answers ? 'Is the expected target missing or hidden?' : 'Scores unavailable'}</strong>
        <p>{answers ? percent(answers.probabilities.visibility) + ' probability' + (evaluation?.band ? ' · ' + evaluation.band + ' risk' : '')
          : 'Check the recorded evidence before deciding.'}</p>
        <small>Local model   /   {pending ? 'Investigation queued' : diagnosis.classification}</small>
        <p>{status === 'pending-diagnosis'
          ? 'The response window closed. Other branches continued. The next MCP session can resume here.'
          : status === 'decision' ? 'Waiting for a diagnosis.' : 'Inspect the step to verify the cause.'}</p>
        <footer>
          {pending ? <span>Pending diagnosis</span> : <span>{diagnosis.classification}</span>}
          <Button onClick={() => navigate('offline')}>View offline readiness</Button>
          <Button onClick={() => setOpen(true)}>Evidence</Button>
        </footer>
        </> : <p>Inspect the step to check the expected result before replaying.</p>}
      </aside>
    </div>
    {editError && <Notice tone="danger" title={editError} />}
    <div className="run-dock">
      <Button variant="primary" onClick={edit}>Edit step</Button>
      <Button onClick={() => navigate('live')}>Run again</Button>
    </div>
    <Dialog open={open} title="Evidence" onClose={() => setOpen(false)}>
      {evidence && <>
      <p>Revision {result.state.revision ?? result.state.revisionId} · Step {event.stepId} · Event {event.seq}</p>
      <h3>{event.action} · {event.intent}</h3>
      <div className="wf-evidence"><Frame project={projectId} visit={visit} title="Before action" /></div>
      <h3>After action</h3>
      <div className="wf-evidence"><Frame project={projectId} visit={visit} after title="After action" /></div>
      <p>{event.errors.join(' · ') || 'No errors recorded'}</p>
      <h3>{evaluation?.modelId || 'Independent evaluation'}</h3>
      {answers ? <>
        <p>Layout {answers.layout} · Page {answers.page.choice}</p>
        {Object.entries({ ...answers.probabilities, ...answers.page.probabilities }).map(([key, value]) =>
          <p key={key}>{key} · {percent(value)}</p>)}
        <code>{evaluation?.inputHash}</code>
      </> : <p>Scores unavailable</p>}
      {diagnosis && <Routing key={diagnosis.findingId} reportable={!result.pin && !verdict && !pending && ['product', 'workflow', 'improvement'].includes(diagnosis.classification)}
        initial={route}
        submit={async decision => {
          const route = await routeFinding(projectId, run, diagnosis.findingId, decision);
          setResult(previous => previous && ({ ...previous, routes: [route, ...previous.routes] }));
        }} />}
      </>}
    </Dialog>
  </div>;
}

function Routing({ initial, reportable, submit }: {
  reportable: boolean;
  initial?: Results['routes'][number];
  submit: (decision: Decision) => Promise<void>;
}) {
  const status = useRef<HTMLParagraphElement>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  async function apply(decision: Decision) {
    if (busy) return;
    setFailed(false);
    status.current?.focus();
    setBusy(true);
    try { await submit(decision); }
    catch { setFailed(true); }
    finally { setBusy(false); }
  }
  return <section className="wf-decision" aria-busy={busy}>
    {failed && <Notice tone="danger" title="Could not save the decision. Check project access and retry." />}
    <p role="status" ref={status} tabIndex={-1}>{busy ? 'Saving...' : initial?.status === 'deferred' && initial.reportId
      ? 'Evidence upload pending. Retry the report.' : initial && 'Report ' + initial.status}</p>
    {(!initial || initial.status === 'deferred') && <>
      {(reportable || initial?.reportId) && <Button variant="primary" disabled={busy} onClick={() => apply('report')}>Report</Button>}
      {!initial?.reportId && <>
        <Button disabled={busy} onClick={() => apply('defer')}>Defer</Button>
        <Button disabled={busy} onClick={() => apply('dismiss')}>Dismiss</Button>
      </>}
    </>}
  </section>;
}
