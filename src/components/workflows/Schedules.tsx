import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { apiRequest } from '../../lib/api/client';
import type { WorkflowRevision } from '../../lib/workflows/library';
import { runsPath } from '../../lib/workflows/runStream';
import { Button } from '../Button';
import { ErrorAlert } from '../ErrorAlert';

type Schedule = {
  id: string;
  status: 'disabled' | 'active' | 'queued' | 'blocked' | 'paused';
  enabled: boolean;
  nextDueAt: string | null;
  timeZone: string;
  cadence: string;
  revisionRefs: string[];
  personas: string[];
  origin: string;
  reason?: string;
  outcomes: string[];
  runIds: string[];
};
type Overview = { schedules: Schedule[]; admin: boolean; enabled: boolean; origin?: string };

const localZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
function when(date: Date, timeZone: string) {
  return date.toLocaleString(undefined, { timeZone, dateStyle: 'medium', timeStyle: 'short' }) + ' · ' + timeZone;
}

export function Schedules({ project, revision }: { project: string; revision?: WorkflowRevision }) {
  const [params, setParams] = useSearchParams();
  const [data, setData] = useState<Overview>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const [zone, setZone] = useState(localZone);
  const [first, setFirst] = useState('');
  const path = runsPath(project) + '/schedules';
  const environmentRef = revision?.draft.environmentRef;
  const due = new Date(first + (zone === 'UTC' ? 'Z' : ''));
  const valid = due.getTime() > Date.now() && (zone === 'UTC' ||
    (due.getHours() === Number(first.slice(11, 13)) && due.getDate() === Number(first.slice(8, 10))));

  useEffect(() => {
    const controller = new AbortController();
    const query = environmentRef ? '?environmentRef=' + encodeURIComponent(environmentRef) : '';
    setError('');
    apiRequest<Overview>(path + query, { signal: controller.signal })
      .then(result => { if (!controller.signal.aborted) setData(result); })
      .catch(() => {
        if (!controller.signal.aborted) setError('Could not load schedules. Refresh to try again.');
      });
    return () => controller.abort();
  }, [path, environmentRef, refresh]);

  async function save(body: object, id?: string) {
    if (busy || !data) return;
    setBusy(true);
    setError('');
    try {
      const row = await apiRequest<Schedule>(id ? path + '/' + encodeURIComponent(id) : path,
        { method: id ? 'PATCH' : 'POST', body });
      setData({ ...data, schedules: id ? data.schedules.map(s => s.id === id ? row : s) : [row, ...data.schedules] });
      if (!id) setFirst('');
    } catch {
      setError('Refresh schedules to check what was saved. Check the test recipe and account permissions before retrying.');
    } finally {
      setBusy(false);
    }
  }

  function watch(run: string) {
    const next = new URLSearchParams(params);
    for (const key of ['workflow', 'revision', 'visit', 'player', 'branch', 'buildRef']) next.delete(key);
    next.set('run', run);
    setParams(next);
  }

  return (
    <section className="run-schedules" aria-busy={busy}>
      {data && (!data.enabled ? <p>Scheduling is disabled on this server.</p>
        : !data.admin ? <p>Only administrators can change schedules.</p>
        : !revision ? <p>Choose a workflow in the library.</p>
        : !data.origin || revision.draft.steps.some(step => step.requiresAi)
          ? <p>Choose an offline revision with a deployed test environment.</p>
          : <form onSubmit={event => {
            event.preventDefault();
            if (!valid) return;
            const fields = new FormData(event.currentTarget);
            void save({ environmentRef, revisionRefs: [revision.id], personas: [fields.get('persona')],
              timeZone: zone, cadence: fields.get('cadence'), nextDueAt: due.toISOString(), enabled: true });
          }}>
            <p>Revision {revision.revision} · {data.origin} · Remote Chrome · Offline</p>
            <label>Persona
              <select name="persona" required>
                {revision.draft.personaRefs.map(p => <option key={p}>{p}</option>)}
              </select>
            </label>
            <label>Repeat
              <select name="cadence">
                <option value="once">Once</option>
                <option value="daily">Daily</option>
                <option value="weekly">Weekly</option>
              </select>
            </label>
            <label>Time zone
              <select value={zone} onChange={e => setZone(e.target.value)}>
                {[...new Set([localZone, 'UTC'])].map(z => <option key={z}>{z}</option>)}
              </select>
            </label>
            <label>First run
              <input type="datetime-local" required value={first} onChange={e => setFirst(e.target.value)} />
            </label>
            <output>{first && (valid ? 'Next run · ' + when(due, zone) : 'Choose a valid future time.')}</output>
            <Button type="submit" disabled={busy}>Enable schedule</Button>
          </form>)}
      <ErrorAlert>{error}</ErrorAlert>
      <h2>Your schedules</h2>
      <Button variant="secondary" disabled={busy} onClick={() => { setData(undefined); setRefresh(refresh + 1); }}>
        Refresh schedules
      </Button>
      <div role="status">{busy ? 'Saving schedule...' : !data ? !error && 'Loading schedules...' :
        !data.schedules.length ? 'No schedules yet.' : null}</div>
      {data?.schedules.map(s => (
        <article key={s.id}>
          <h3>{s.cadence} · {s.status} · {s.personas.join(', ')}</h3>
          <span>{s.origin} · Revision {s.revisionRefs.map(id => revision?.id === id ? revision.revision : id).join(', ')}</span>
          {s.reason && <ErrorAlert>{s.reason} Review the pinned revision and test access.</ErrorAlert>}
          {s.outcomes.length > 0 && <span>Last run · {s.outcomes.join(', ')}</span>}
          {s.outcomes.includes('uncertain') && <p>Check the result with the test account before running again.</p>}
          {s.runIds.map((id, i) => <Button key={id} variant="secondary" onClick={() => watch(id)}>
            Open run {s.runIds.length > 1 && i + 1}
          </Button>)}
          {s.nextDueAt && <>
            <span>{!s.enabled ? 'Future runs paused' : !data.enabled ? 'Scheduling disabled' : 'Next run'} · {when(new Date(s.nextDueAt), s.timeZone)}</span>
            {data.admin && (data.enabled || s.enabled) && <Button variant="secondary" disabled={busy}
              onClick={() => save({ enabled: !s.enabled }, s.id)}>
              {s.enabled ? 'Pause schedule' : 'Resume schedule'}
            </Button>}
          </>}
        </article>
      ))}
    </section>
  );
}
