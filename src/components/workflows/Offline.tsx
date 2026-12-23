import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { apiRequest } from '../../lib/api/client';
import { loadOffline } from '../../lib/workflows/readiness';
import type { WorkflowMap } from '../../lib/workflows/map';
import { Button, Checkbox, ListRow, Notice, Pressable } from 'arc-frontend/react';
import { Frame } from './VisitInspector';
import './inspection.css';
import './offline.css';

type Data = Awaited<ReturnType<typeof loadOffline>>;
type Row = NonNullable<Data>['rows'][number];

const tones: Record<string, string> = { Verified: 'success', 'Needs review': 'warning', 'AI required': 'warning' };

function result({ branch, replay, finding, status }: Row) {
  if (finding?.reason === 'text') return 'The expected text changed. Review the wording.';
  if (finding?.reason === 'changed-target') return 'The target changed. Review the saved action.';
  if (finding) return finding.reason.replace(/-/g, ' ');
  if (branch.blockers.length) return branch.blockers.map(b => b.stepId + ' · ' + b.reason).join(' / ');
  if (!replay) return status === 'Learned' ? 'Replay from a clean start to verify this path.' : 'Complete a guided run first.';
  if (replay.state.mode !== 'offline') return 'Replay offline to verify this path.';
  const checks = replay.state.clefCalls;
  const usage = checks === 0 && !replay.state.clef ? 'no AI calls' : checks + (checks === 1 ? ' Clef call' : ' Clef calls') + ' · Cost ' + replay.state.cost;
  return status === 'Verified' ? branch.steps.length + ' steps passed with ' + usage + '.' :
    'Replay ' + replay.state.branches[0]?.status + ' · ' + usage;
}

export default function Offline({ project, group, environment }: {
  project: string; group: WorkflowMap['groups'][number]; environment?: string;
}) {
  const [params, setParams] = useSearchParams();
  const run = params.get('guided') || params.get('run');
  const [data, setData] = useState<Data>();
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  const [busy, setBusy] = useState(false);
  const [clef, setClef] = useState(false);
  const request = useRef('');
  const selected = params.get('branch');
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    loadOffline(project, group, run, signal).then(value => {
      if (!signal.aborted) setData(value);
    }).catch(() => { if (!signal.aborted) setError('Could not load readiness. Check the run and revision.'); });
    return () => controller.abort();
  }, [project, group, run, retry]);

  function navigate(view: string, row?: Row, finding?: string, replay?: string, stepId?: string) {
    const next = new URLSearchParams(params);
    next.set('view', view);
    next.set('workflow', group.workflowId);
    next.set('revision', String(group.revision));
    if (row && data) {
      next.set('guided', data.run);
      next.set('branch', row.branch.branchId);
      next.set('run', replay || row.branch.replayRunId || data.run);
      next.delete('state');
      next.delete('screen');
      if (row.branch.steps.length) next.set('step', stepId ?? row.branch.steps.find(id => id === params.get('step')) ?? row.branch.steps[0]);
      else next.delete('step');
    }
    if (finding) next.set('finding', finding);
    else next.delete('finding');
    setParams(next);
  }
  const alert = error && <Notice tone="danger" title={error} actions={<Button variant="primary" onClick={() => {
    setError(''); setRetry(retry + 1);
  }}>Retry</Button>} />;
  if (data === undefined) return error ? alert : <p role="status">Loading readiness...</p>;
  const row = data?.rows.find(r => r.branch.branchId === selected) ?? data?.rows[0];
  if (!data || !row) return <div className="wf-offline"><h1>Offline mode</h1>
    <p>Open a guided run for this revision to check readiness.</p>
    <Button variant="primary" onClick={() => navigate('workflow')}>View workflow</Button></div>;

  const { rows, revision, url } = data;
  const { branch, events, replay } = row;
  const { draft } = revision;
  const step = draft.steps.find(s => s.id === params.get('step') && branch.steps.includes(s.id)) ??
    draft.steps.find(s => branch.steps.includes(s.id) && events.some(e => e.before && e.stepId === s.id)) ??
    draft.steps.find(s => s.id === branch.steps[0]);
  const visit = events.find(e => e.stepId === step?.id && e.before);
  const verified = row.status === 'Verified' ? row : rows.find(r => r.status === 'Verified');
  const issue = row.finding ? row : rows.find(r => r.finding);
  const learned = branch.coverage !== 'untested';
  const browser = replay?.state.browser ?? data.browser;
  const model = row.status === 'AI required' ? 'Required' :
    replay?.state.mode === 'offline' ? 'Disconnected' : null;
  async function start() {
    setBusy(true);
    setError('');
    try {
      if (!learned) {
        await apiRequest(url + '/learn', { method: 'POST', body: { branchId: branch.branchId } });
        setRetry(n => n + 1);
      } else {
        request.current ||= crypto.randomUUID();
        const { runIds } = await apiRequest<{ runIds: string[] }>(url + '/replay', {
          method: 'POST', body: { branchId: branch.branchId, requestId: request.current, clef },
        });
        navigate('live', row, undefined, runIds[0]);
      }
    } catch {
      setError('Could not ' + (learned ? 'start replay' : 'save this path') + '. Check run access.');
    } finally {
      setBusy(false);
    }
  }
  return <div className="wf-offline">
    <header className="wf-tools">
      <div><h1>Offline mode</h1><small>{group.title}   /   Revision {group.revision}   /   {environment?.split('/')[0].trim() || draft.environmentRef}</small></div>
      <Button onClick={() => navigate('workflow', row)}>View workflow</Button>
      <Button variant="primary" disabled={!replay} onClick={() => navigate('live', row)}>Watch replay</Button>
    </header>
    {alert}
    <div className="wf-replay">
      <section>
        <small>01    Guided run   /   Local model via MCP</small>
        <div className="wf-guided">
          <div>{visit && step ? <Pressable aria-label={'Open ' + step.screenId}
            onClick={() => navigate('workflow', row, undefined, data.run, step.id)}>
            <Frame project={project} visit={{ ...visit, order: visit.seq }} title={step.screenId} />
          </Pressable> : 'No image recorded'}</div>
          <div><h2>Turn actions into repeatable steps</h2>
            <p>{draft.screens.find(s => s.id === step?.screenId)?.description || branch.persona}</p>
            <small>{learned ? 'Saved action' : 'Guided action'}</small>
            <strong>{step ? step.action[0].toUpperCase() + step.action.slice(1) + ' ' + step.target : 'No action recorded'}</strong>
            <small>{step?.outcome.expected.join(' / ')}</small>
          </div>
        </div>
        <small>02    Replay from a clean start   /   {model ? 'Local model ' + model.toLowerCase() : 'No offline replay'}</small>
        <ol>
          <li><strong>Prepare fresh data</strong><p>{draft.setupRef}</p></li>
          <li><strong>Replay the saved actions</strong><p>Use the saved controls and conditions. Stop the branch if a target changes.</p></li>
          <li><strong>Verify the outcome and clean up</strong><p>Verify the outcome and remove only this run’s test data.</p></li>
        </ol>
      </section>
      <aside>
        <h2>Offline readiness</h2>
        {rows.map(r => <div key={r.branch.branchId} className="wf-ready">
          <ListRow title={r.branch.persona} selected={row === r} disabled={busy}
            end={<span className="wf-result" data-tone={tones[r.status]}>{r.status}</span>} onClick={() => {
            request.current = '';
            const next = new URLSearchParams(params);
            next.set('branch', r.branch.branchId);
            next.set('guided', data.run);
            next.set('workflow', group.workflowId);
            next.set('revision', String(group.revision));
            next.delete('step');
            setParams(next, { replace: true });
          }} />
          <p>{result(r)}</p>
        </div>)}
        <Button disabled={!issue} onClick={() => navigate('findings', issue, issue?.finding?.findingId)}>Inspect finding</Button>
        <Checkbox className="wf-clef" label="Use Clef for visual checks" checked={clef} disabled={busy}
          detail="Clef only evaluates selected checkpoints. It cannot change the next action."
          onChange={e => { request.current = ''; setClef(e.target.checked); }} />
        <small>Local model   /   {model ?? 'No offline replay'}</small>
        <small>Browser   /   {browser === 'remote' ? 'Remote Chrome' : 'Local extension'}</small>
        {(row.status !== 'Verified' || clef) && !branch.blockers.length &&
          <Button variant="primary" busy={busy} disabled={busy} onClick={start}>{busy ? 'Saving...' : learned ? 'Start replay' : 'Learn path'}</Button>}
        <Button disabled={!verified} onClick={() => navigate('workflow', verified)}>View verified branch</Button>
      </aside>
    </div>
  </div>;
}
