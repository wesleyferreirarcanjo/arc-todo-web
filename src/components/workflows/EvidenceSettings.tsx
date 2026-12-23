import { useEffect, useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { apiRequest } from '../../lib/api/client';
import { runsPath } from '../../lib/workflows/runStream';
import { Button } from 'arc-frontend/react';
import { ErrorAlert } from '../ErrorAlert';
import { Modal } from '../Modal';

type Policy = {
  mode: 'all' | 'failures' | 'off';
  retentionDays: number;
  maxBytes: number | null;
  usedBytes: number;
};

export function EvidenceSettings({ project }: { project: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="quiet" onClick={() => setOpen(true)}>
        Capture
      </Button>
      <Modal open={open} title="Project capture" onClose={() => setOpen(false)}>
        {open && <Settings path={runsPath(project) + '/evidence-policy'} />}
      </Modal>
    </>
  );
}

function Settings({ path }: { path: string }) {
  const { isAdmin } = useAuth();
  const [policy, setPolicy] = useState<Policy>();
  const [mode, setMode] = useState<Policy['mode']>();
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const c = new AbortController();
    apiRequest<Policy>(path, { signal: c.signal })
      .then((value) => {
        if (c.signal.aborted) return;
        setPolicy(value);
        setMode(value.mode);
      })
      .catch(() => {
        if (!c.signal.aborted) setError('Could not load capture settings. Reopen to retry.');
      });
    return () => c.abort();
  }, [path]);
  if (!policy) return error ? <ErrorAlert>{error}</ErrorAlert> : <p role="status">Loading settings...</p>;
  return (
    <form
      className="wf-capture"
      aria-busy={busy}
      onChange={() => setStatus('')}
      onSubmit={async (e) => {
        e.preventDefault();
        if (!isAdmin || busy) return;
        const fields = new FormData(e.currentTarget);
        const body = {
          mode,
          retentionDays: Number(fields.get('days')),
          maxBytes: fields.get('bytes') ? Number(fields.get('bytes')) : null,
        };
        setBusy(true);
        setError('');
        setStatus('Saving...');
        try {
          setPolicy(await apiRequest<Policy>(path, { method: 'PUT', body }));
          setStatus('Settings saved');
        } catch {
          setStatus('');
          setError('Could not save. Check admin access and available storage, then retry.');
        } finally {
          setBusy(false);
        }
      }}
    >
      <fieldset disabled={!isAdmin || busy}>
        <legend>Before and after images</legend>
        {(['all', 'failures', 'off'] as const).map((value, i) => (
          <label key={value}>
            <input
              type="radio"
              name="mode"
              value={value}
              checked={mode === value}
              onChange={() => setMode(value)}
            />
            {['Every approved test step', 'Failures only', 'Off'][i]}
          </label>
        ))}
        <label>
          Retention (days)
          <input
            type="number"
            name="days"
            required
            min={1}
            max={3650000}
            defaultValue={policy.retentionDays}
          />
        </label>
        <label>
          Storage limit (bytes)
          <input
            type="number"
            name="bytes"
            min={Math.max(1, policy.usedBytes)}
            max={Number.MAX_SAFE_INTEGER}
            required={mode !== 'off'}
            defaultValue={policy.maxBytes ?? ''}
          />
        </label>
      </fieldset>
      <small>
        {policy.usedBytes.toLocaleString()} bytes used. Capture requires a storage limit. Stricter limits
        apply to new images in active runs.
      </small>
      <ErrorAlert>{error}</ErrorAlert>
      <span role="status">{status}</span>
      {isAdmin ? (
        <Button variant="primary" type="submit" aria-disabled={busy}>
          Save settings
        </Button>
      ) : (
        <small>Only admins can edit settings.</small>
      )}
    </form>
  );
}
