import { ViewportMatrix } from './ViewportMatrix';
import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { findings, routeFinding, scores, type Decision, type Finding } from '../../lib/workflows/findings';
import { Button } from '../Button';
import { ErrorAlert } from '../ErrorAlert';
import { Modal } from '../Modal';
import { Frame } from './VisitInspector';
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

export function Investigation({ projectId }: { projectId: string }) {
  const [params, setParams] = useSearchParams();
  const run = params.get('run');
  const [result, setResult] = useState<Results>();
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!run) return;
    const controller = new AbortController();
    setFailed(false);
    findings(projectId, run, controller.signal).then(data => {
      if (!controller.signal.aborted) setResult(data);
    }).catch(() => { if (!controller.signal.aborted) setFailed(true); });
    return () => controller.abort();
  }, [projectId, run, retry]);

  function navigate(view: string, step?: string) {
    const next = new URLSearchParams(params);
    next.set('view', view);
    for (const key of ['screen', 'state', 'step']) next.delete(key);
    if (step) next.set('step', step);
    if (result?.state.workflowId) next.set('workflow', result.state.workflowId);
    if (result?.state.revision) next.set('revision', String(result.state.revision));
    setParams(next);
  }
  if (!run) return <section><h1>Choose a run</h1><Button onClick={() => navigate('live')}>Open runs</Button></section>;
  if (failed) return <ErrorAlert>Could not load findings. <Button onClick={() => setRetry(retry + 1)}>Retry</Button></ErrorAlert>;
  if (!result) return <p role="status">Loading findings...</p>;
  const id = params.get('finding');
  const event = id ? result.items.find(e => keyOf(e) === id)
    : result.items.find(e => e.seq === Number(params.get('visit'))) ?? result.items[0];
  const matrix = result.state.viewportPlan && <ViewportMatrix project={projectId} events={result.events}
    plan={result.state.viewportPlan} steps={result.steps?.map(s => s.id) ?? []} />;
  if (!event && matrix) return <div className="wf-investigation"><h1>Responsive results</h1>{matrix}</div>;
  if (!event) return <section><h1>{id ? 'Finding unavailable' : 'No findings recorded'}</h1>
    <Button onClick={() => navigate('live')}>View run</Button></section>;
  const step = result.steps?.find(s => s.id === event.stepId);
  const { diagnosis, status, evaluation, comparison, verdict } = event;
  const route = result.routes.find(r => r.findingId === diagnosis?.findingId);
  const prefix = comparison?.errorCode === 'api-check' ? 'HTTP ' : '';
  const pending = status === 'pending-diagnosis' || status === 'decision';
  const confirmed = diagnosis?.classification === 'product';
  const answers = scores(event);
  const visit = { ...event, order: event.seq };
  return <div className="wf-investigation">
    <header className="wf-tools">
      <div><h1>{title(event)}</h1><span>{event.screenId}   /   <span style={confirmed ? { color: 'var(--danger-text)' } : undefined}>{event.stepId}</span>   /   Run {run}</span></div>
      <Button variant="secondary" onClick={() => navigate('workflow')}>View workflow</Button>
      <Button onClick={() => navigate('workflow', event.stepId)}>Inspect step</Button>
    </header>
    {matrix}
    {result.items.length > 1 && <select aria-label="Finding" value={keyOf(event)}
      onChange={e => { params.set('finding', e.target.value); setParams(params); }}>
      {result.items.map(item => <option key={keyOf(item)} value={keyOf(item)}>
        {item.seq} · {title(item)}
      </option>)}
    </select>}
    <div className="wf-comparison">
      <section>
        <div className="wf-results">
          <div><small>Expected</small>
            <p>{comparison ? prefix + comparison.expected : step?.outcome.expected.join(' ') || 'No expected result recorded.'}</p>
          </div>
          <div><small>Actual</small>
            <p>{comparison ? prefix + comparison.observed : event.observed || [event.outcome, ...event.errors].join(' · ')}</p>
          </div>
        </div>
        <p>{event.action} · {event.stepId} · {event.outcome}
          {comparison ? ' · ' + comparison.elapsedMs + ' ms of ' + comparison.deadlineMs + ' ms'
            : event.at ? ' · ' + new Date(event.at).toLocaleString() : ''}
        </p>
        <button className="wf-open-frame" aria-label="Open original evidence" onClick={() => setOpen(true)}>
          <Frame project={projectId} visit={visit} after title={'After ' + event.intent} />
        </button>
      </section>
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
          <Button variant="secondary" onClick={() => navigate('offline')}>View offline readiness</Button>
          <Button variant="secondary" onClick={() => setOpen(true)}>Evidence</Button>
        </footer>
        </> : <p>Inspect the step to check the expected result before replaying.</p>}
      </aside>
    </div>
    <Modal open={open} title="Evidence" onClose={() => setOpen(false)}>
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
    </Modal>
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
  return <section aria-busy={busy}>
    <ErrorAlert>{failed ? 'Could not save the decision. Check project access and retry.' : ''}</ErrorAlert>
    <p role="status" ref={status} tabIndex={-1}>{busy ? 'Saving...' : initial?.status === 'deferred' && initial.reportId
      ? 'Evidence upload pending. Retry the report.' : initial && 'Report ' + initial.status}</p>
    {(!initial || initial.status === 'deferred') && <>
      {(reportable || initial?.reportId) && <Button disabled={busy} onClick={() => apply('report')}>Report</Button>}
      {!initial?.reportId && <>
        <Button variant="secondary" disabled={busy} onClick={() => apply('defer')}>Defer</Button>
        <Button variant="secondary" disabled={busy} onClick={() => apply('dismiss')}>Dismiss</Button>
      </>}
    </>}
  </section>;
}
