import { useEffect, useState } from 'react';
import { SHELL_MOBILE_QUERY, useMediaQuery } from '../../hooks/useMediaQuery';
import { Button, ConfirmDialog, Field, Notice } from 'arc-frontend/react';
import { getMigration, migrateApp, updateApp } from '../../lib/api/cloud';
import { userMessage, WEB_ERROR } from '../../lib/errors/messages';
import type { CloudApp, CloudMigration } from '../../types/cloud';

type Action = Parameters<typeof migrateApp>[1];

function date(value?: string | null) {
  return value ? new Date(value).toLocaleString() : 'Pending';
}

export function AppMigration({ app, onChanged, onDeploy, busy }: {
  app: CloudApp;
  onChanged: (app: CloudApp) => void;
  onDeploy: () => void;
  busy: boolean;
}) {
  const phone = useMediaQuery(SHELL_MOBILE_QUERY);
  const [job, setJob] = useState<CloudMigration | null>();
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [confirm, setConfirm] = useState<'transfer' | 'undo' | null>(null);
  const [preview, setPreview] = useState('');
  const [production, setProduction] = useState(app.importSummary?.domains[0] ?? '');
  const [port, setPort] = useState(String(app.port));
  const [health, setHealth] = useState(app.healthPath);

  useEffect(() => {
    let active = true;
    getMigration(app.id).then((next) => {
      if (!active) return;
      setJob(next ?? null);
      if (next) {
        setPreview(next.preview);
        setProduction(next.production);
      }
    }).catch((err) => {
      if (active) setError(userMessage(err, WEB_ERROR.LOAD, { thing: 'migration' }));
    });
    return () => { active = false; };
  }, [app.id, app.currentDeploymentId]);

  async function run(action: Action) {
    setSaving(true);
    setError('');
    try {
      if (action === 'save' && (app.port !== Number(port) || app.healthPath !== health)) {
        onChanged(await updateApp(app.id, { port: Number(port), healthPath: health }));
      }
      const next = await migrateApp(app, action, action === 'save'
        ? { preview: preview.trim(), production: production.trim() } : undefined);
      setJob(next);
      setPreview(next.preview);
      setProduction(next.production);
    } catch (err) {
      setError(userMessage(err, WEB_ERROR.LOAD, { thing: 'migration' }));
      try {
        setJob(await getMigration(app.id));
      } catch (refreshError) {
        setError(userMessage(refreshError, WEB_ERROR.LOAD, { thing: 'migration status' }));
      }
    } finally {
      setConfirm(null);
      setSaving(false);
    }
  }

  const phase = job?.phase ?? 'review';
  const editable = ['review', 'prepared', 'verified', 'recovered'].includes(phase);
  const changed = preview !== job?.preview || production !== job.production
    || port !== String(app.port) || health !== app.healthPath;
  const pending = saving || busy;
  const afterWrites = ['active', 'observed', 'activating', 'reconcile'].includes(phase);
  const verified = phase === 'verified' && job?.verifiedAt
    && Date.now() - Date.parse(job.verifiedAt) < 900000;
  const prepared = job?.copiedAt && Date.now() - Date.parse(job.copiedAt) < 3600000;
  const pause = job?.inventory?.pauseSeconds;

  if (job === undefined) {
    return error ? <Notice tone="danger" title={error} /> : <p role="status">Loading migration…</p>;
  }

  return (
    <section className="cloud-import-draft" aria-label="App migration" aria-busy={saving}>
      <h3>App migration</h3>
      {(error || job?.blocker) ? <Notice tone="danger" title={error || job?.blocker || ''} /> : null}
      <dl className="cloud-app-facts" aria-live="polite">
        <dt>Checkpoint</dt><dd>{saving ? 'Working…' : phase}</dd>
        <dt>Writes</dt><dd>{job?.writeOwner ?? 'panel'}</dd>
        <dt>Recovery</dt><dd>{afterWrites ? 'Reconcile new writes before restoring traffic' :
          job?.recoveredAt ? date(job.recoveredAt) : 'Withdraw the Arc route and resume the panel'}</dd>
        <dt>Write pause</dt><dd>{pause ? `About ${pause} seconds` : 'Estimate pending'}</dd>
        <dt>Verified copy</dt><dd>{date(job?.copiedAt)}</dd>
        <dt>HTTPS check</dt><dd>{date(job?.verifiedAt)}</dd>
        {job?.switchedAt ? <><dt>Handoff</dt><dd>{date(job.switchedAt)}</dd></> : null}
      </dl>
      {phone && job?.inventory?.resources.length ? (
        <div>
          {job.inventory.resources.map((r) => (
            <dl className="cloud-app-facts" key={r.source}>
              <dt>Workload</dt><dd>{r.kind} {r.version}</dd>
              <dt>Source</dt><dd>{r.source}</dd>
              <dt>Target</dt><dd>{r.target}</dd>
            </dl>
          ))}
        </div>
      ) : job?.inventory?.resources.length ? (
        <div className="analytics-table-wrap">
          <table className="analytics-table">
            <thead><tr><th scope="col">Workload</th><th scope="col">Source</th><th scope="col">Target</th></tr></thead>
            <tbody>{job.inventory.resources.map((r) => (
              <tr key={r.source}><th scope="row">{r.kind} {r.version}</th>
                <td data-label="Source">{r.source}</td><td data-label="Target">{r.target}</td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      ) : app.importSummary?.volumes.map((v) => (
        <p className="status-message" key={v.target}>{v.source || v.type} → {v.target} · Copy pending</p>
      ))}
      <form className="cloud-app-overview" onSubmit={(event) => {
        event.preventDefault();
        if (!pending && editable && changed) void run('save');
      }}>
        <Field label="Temporary hostname" value={preview} required autoComplete="off" readOnly={!editable || pending}
          onChange={(e) => setPreview(e.target.value)} />
        <Field label="Production hostname" value={production} required autoComplete="off" readOnly={!editable || pending}
          onChange={(e) => setProduction(e.target.value)} />
        {editable ? <>
          <Field label="Port" value={port} type="number" min={1} max={65535} required readOnly={pending}
            onChange={(e) => setPort(e.target.value)} />
          <Field label="Health path" value={health} required pattern="/.*" readOnly={pending}
            onChange={(e) => setHealth(e.target.value)} />
        </> : null}
        <div className="hub-actions">
          {editable && changed ? (
            <Button type="submit" disabled={pending}>Save preview</Button>
          ) : app.importState === 'draft' ? null : editable || phase === 'copying' || phase === 'verifying' ? (
            !prepared || phase === 'copying' || phase === 'recovered' ? (
              <Button type="button" disabled={pending} variant="primary" onClick={() => void run('prepare')}>Prepare preview</Button>
            ) : phase === 'prepared' && (!job?.previewReady || app.status !== 'running') ? (
              <Button type="button" disabled={pending} variant="primary" onClick={onDeploy}>Deploy preview</Button>
            ) : verified ? (
              <Button type="button" disabled={pending} variant="primary" onClick={() => setConfirm('transfer')}>Transfer domain</Button>
            ) : (
              <Button type="button" disabled={pending} variant="primary" onClick={() => void run('verify')}>Verify preview</Button>
            )
          ) : (
            <>
              <Button type="button" disabled={pending} onClick={() => setConfirm('undo')}>Undo handoff</Button>
              {phase === 'active' && job?.switchedAt && Date.now() - Date.parse(job.switchedAt) >= 86400000 ?
                <Button type="button" disabled={pending} onClick={() => void run('observe')}>Check independence</Button> : null}
            </>
          )}
        </div>
      </form>
      <ConfirmDialog open={confirm !== null} danger busy={saving}
        title={confirm === 'transfer' ? 'Transfer domain' : 'Undo handoff'}
        description={confirm === 'transfer'
          ? `Pause writes for about ${pause} seconds and move ${production} to Arc? Recovery requires reconciling any new writes.`
          : `Restore ${production} to the panel? New writes must reconcile before traffic returns.`}
        confirmLabel={confirm === 'transfer' ? 'Pause and transfer' : 'Restore panel'}
        onCancel={() => setConfirm(null)} onConfirm={() => { if (confirm) void run(confirm); }} />
    </section>
  );
}
