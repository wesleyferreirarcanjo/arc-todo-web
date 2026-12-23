import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { apiRequest, ApiError } from '../../lib/api/client';
import { runsPath, type Recorded, type RunState } from '../../lib/workflows/runStream';
import { Button } from 'arc-frontend/react';
import { ErrorAlert } from '../ErrorAlert';
import { Frame } from './VisitInspector';
import './viewport.css';

type Props = {
  project: string;
  events: Recorded[];
  steps: string[];
  plan: NonNullable<RunState['viewportPlan']>;
};

export function ViewportMatrix({ project, events, steps, plan }: Props) {
  const [params, setParams] = useSearchParams();
  const records = events.filter(e => e.layout && e.viewport);
  const personas = [...new Set(records.map(e => e.persona))];
  const initial = records.find(e => e.seq === Number(params.get('visit'))) ??
    records.find(e => e.layout?.status === 'failed') ?? records[0];
  const persona = params.get('persona') ?? initial?.persona;
  const rows = [...new Set([...steps, ...records.map(e => e.stepId)])];
  const step = params.get('step') ?? initial?.stepId ?? rows[0];
  const widths = plan.widths;
  const width = params.has('width') ? Number(params.get('width')) : initial?.viewport?.width ?? widths[0];
  const index = widths.indexOf(width);
  const cells = new Map<string, Recorded>();
  for (const e of records) {
    if (e.persona === persona) cells.set(e.viewport!.width + ':' + e.stepId, e);
  }
  const selected = cells.get(width + ':' + step);
  function choose(w: number, id: string, who = persona) {
    const next = new URLSearchParams(params);
    next.set('width', String(w));
    next.set('step', id);
    if (who) next.set('persona', who);
    setParams(next);
  }
  return <section className="wf-matrix">
    <h2>Width comparison</h2>
    {personas.length > 1 && <label>Persona <select value={persona} onChange={e => choose(width, step, e.target.value)}>
      {personas.map(p => <option key={p}>{p}</option>)}
    </select></label>}
    <div className="wf-width-nav">
      <Button variant="quiet" disabled={index <= 0} onClick={() => choose(widths[index - 1], step)}>Previous</Button>
      <label>Width <select value={width} onChange={e => choose(Number(e.target.value), step)}>
        {index < 0 && <option value={width}>Unavailable</option>}
        {widths.map(w => <option key={w} value={w}>{w} px</option>)}
      </select></label>
      <Button variant="quiet" disabled={index >= widths.length - 1} onClick={() => choose(widths[index + 1], step)}>Next</Button>
    </div>
    <div className="wf-width-table" tabIndex={0} role="region" aria-label="Results by width">
      <table>
        <thead><tr><th scope="col">Step</th>{widths.map(w =>
          <th scope="col" key={w} data-current={width === w}>{w} px</th>)}</tr></thead>
        <tbody>{rows.map(id => <tr key={id}><th scope="row">{id}</th>
          {widths.map(w => {
            const event = cells.get(w + ':' + id);
            return <td key={w} data-current={width === w}>
              <Button variant="quiet" aria-pressed={width === w && step === id}
                aria-label={id + ', ' + w + ' px, ' + (event?.layout?.status ?? 'Missing')}
                onClick={() => choose(w, id)}>{event?.layout?.status ?? 'Missing'}</Button>
            </td>;
          })}
        </tr>)}</tbody>
      </table>
    </div>
    {plan.skipped.length > 0 && <details><summary>Skipped widths and discovery issues</summary>
      {plan.skipped.map((s, i) => <p key={i}>{s.width} {s.reason}</p>)}
    </details>}
    <h3 aria-live="polite">{step} · {width} px · {persona} · {selected?.layout?.status ?? 'No result'}</h3>
    {selected && <Comparison key={selected.seq} project={project} event={selected} />}
  </section>;
}

function Comparison({ project, event }: { project: string; event: Recorded }) {
  const layout = event.layout!;
  const visit = { ...event, order: event.seq };
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  async function approve() {
    setStatus('Approving...');
    setError('');
    try {
      const saved = await apiRequest<{ revision: number }>(
        runsPath(project) + '/' + encodeURIComponent(event.runId) + '/baselines/' + event.seq,
        { method: 'POST', body: { expectedRevision: layout.baselineRevision } },
      );
      setStatus('Approved revision ' + saved.revision);
    } catch (err) {
      setStatus('');
      setError(err instanceof ApiError && err.status === 409
        ? 'Reference changed or evidence expired. Review a new run.'
        : 'Could not approve. Check run access and retry.');
    }
  }
  return <div className="wf-layout-review">
    {layout.findings.map((f, i) => <p key={i}>{f.target} · {f.kind} · expected {f.expected}, measured {f.actual}</p>)}
    <div className="wf-width-images">
      <div>Reference {layout.baselineRevision || 'not set'}
        {layout.baselineRunId && layout.baselineRef
          ? <Frame title="Approved reference" project={project} after
            visit={{ ...visit, runId: layout.baselineRunId, after: layout.baselineRef }} />
          : layout.baselineRevision > 0 && <p>Reference unavailable</p>}
      </div>
      <div>Recorded result<Frame title="Recorded result" project={project} after visit={visit} /></div>
    </div>
    <ErrorAlert>{error}</ErrorAlert>
    <p role="status">{status}</p>
    {layout.digest && event.after && !layout.findings.length && layout.status !== 'passed' &&
      <Button variant="primary" onClick={approve} disabled={!!status}>{layout.baselineRevision ? 'Replace reference' : 'Approve reference'}</Button>}
  </div>;
}
