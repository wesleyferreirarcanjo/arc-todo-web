import { useEffect, useState } from 'react';
import { apiRequest } from '../../lib/api/client';
import type { WorkflowDraft } from '../../lib/workflows/library';
import { runsPath, type ViewportPreset } from '../../lib/workflows/runStream';
import { Button } from '../Button';
import { ErrorAlert } from '../ErrorAlert';
import './viewport.css';

export function viewportPreset(text: string, discover: boolean) {
  const parts = text.trim().split(/[,\s]+/);
  if (!parts.every(w => /^\d+$/.test(w) && Number(w) >= 1 && Number(w) <= 4096)) return;
  const widths = [...new Set(parts.map(Number))].sort((a, b) => a - b);
  if (widths.length <= 32) return { widths, discover };
}

export function ViewportSettings({ project, draft }: { project: string; draft: WorkflowDraft }) {
  const [enabled, setEnabled] = useState(false);
  const [text, setText] = useState('');
  const [discover, setDiscover] = useState(false);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const path = runsPath(project) + '/viewport-preset';
  useEffect(() => {
    if (!enabled) return;
    const c = new AbortController();
    setStatus('Loading widths...');
    setError('');
    setText('');
    apiRequest<ViewportPreset>(path, { signal: c.signal }).then(value => {
      if (c.signal.aborted) return;
      setText(value.widths.join(', '));
      setDiscover(value.discover);
      setStatus('');
    }).catch(() => {
      if (!c.signal.aborted) {
        setStatus('');
        setError('Could not load widths. Check project access and retry.');
      }
    });
    return () => c.abort();
  }, [enabled, path]);
  const plan = viewportPreset(text, discover);
  const limit = enabled ? Math.min(32, Math.floor(Math.min(100, draft.budgets.maxSteps) / draft.steps.length)) : 0;
  const effects = enabled ? draft.steps.filter(step => step.sideEffects?.length || step.action === 'manual') : [];
  const unsafe = effects.length > 0 && (!draft.setupRef || ['fresh', 'none', 'guest'].includes(draft.setupRef));
  const repeated = plan && limit > 1 && (discover || plan.widths.length > 1);
  async function save() {
    if (!plan) return;
    setStatus('Saving...');
    setError('');
    try {
      await apiRequest(path, { method: 'POST', body: plan });
      setStatus('Preset saved');
    } catch {
      setStatus('');
      setError('Could not save widths. Check project access and retry.');
    }
  }
  return <>
    <label><input name="responsive" type="checkbox" checked={enabled}
      onChange={e => setEnabled(e.target.checked)} /> Compare widths</label>
    {enabled && <div className="wf-widths">
      <p role="status">{status}</p>
      <ErrorAlert>{error}</ErrorAlert>
      <label>Widths in CSS pixels
        <input required name="widths" value={text} onChange={e => { setText(e.target.value); setStatus(''); }}
          disabled={status.endsWith('...')} />
      </label>
      <label><input name="discover" type="checkbox" checked={discover} disabled={status.endsWith('...')}
        onChange={e => { setDiscover(e.target.checked); setStatus(''); }} /> Include breakpoints and one pixel on each side</label>
      {plan ? <p>{Math.min(limit, plan.widths.length)} planned widths
        {discover && ' · up to ' + limit + ' with discovery during the run'}
        {plan.widths.length > limit && ' · ' + (plan.widths.length - limit) + ' over budget'}</p>
        : !status && <p>Enter up to 32 widths from 1 to 4096, separated by commas.</p>}
      {repeated && effects.length > 0 && <p role="alert">{unsafe ? 'Choose an isolated reset before repeating' : 'Requires an approved reset for'} {effects.map(s => s.id).join(', ')}</p>}
      <Button variant="secondary" disabled={!plan || status.endsWith('...')} onClick={save}>Save project preset</Button>
    </div>}
  </>;
}
