import { Button, Field } from 'arc-frontend/react';
import { AppMigration } from './AppMigration';
import type { CloudApp, CloudAppStats, CloudServer } from '../../types/cloud';

/** Bytes → "12.3 MiB" (IEC). */
function fmtBytes(bytes?: number): string {
  if (bytes === undefined) return '—';
  const units = ['B', 'KiB', 'MiB', 'GiB', 'TiB'];
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return `${value.toFixed(value >= 100 || unit === 0 ? 0 : 1)} ${units[unit]}`;
}

interface Props {
  app: CloudApp;
  server: CloudServer | undefined;
  isDraft: boolean;
  stats: CloudAppStats | null;
  busy: string | null;
  gitRef: string;
  imageRef: string;
  onGitRefChange: (value: string) => void;
  onImageRefChange: (value: string) => void;
  onChanged: (app: CloudApp) => void;
  onConfirmImport: () => void;
  onDeploy: () => void;
  onLifecycle: (verb: 'restart' | 'stop' | 'start') => void;
  onRollback: () => void;
  onDelete: () => void;
  onRefresh: () => void;
}

export function AppDetailOverview({
  app,
  server,
  isDraft,
  stats,
  busy,
  gitRef,
  imageRef,
  onGitRefChange,
  onImageRefChange,
  onChanged,
  onConfirmImport,
  onDeploy,
  onLifecycle,
  onRollback,
  onDelete,
  onRefresh,
}: Props) {
  return (
    <div className="cloud-app-overview">
      {isDraft ? (
        <div className="cloud-import-draft">
          <p className="status-message">
            Review the draft from {app.importSource ?? 'the panel'}. Confirmation keeps the live route on the panel.
          </p>
          {app.importSummary?.warnings.map((w) => (
            <p key={w} className="status-message">
              {w}
            </p>
          )) ?? null}
          {app.importSummary &&
          (app.importSummary.domains.length > 0 ||
            app.importSummary.envCount > 0) ? (
            <dl className="cloud-app-facts">
              <dt>Panel domains</dt>
              <dd>{app.importSummary.domains.join(', ') || '—'}</dd>
              <dt>Env vars</dt>
              <dd>
                {app.importSummary.envKeys.join(', ') || '—'}
              </dd>
            </dl>
          ) : null}
          <div className="hub-actions">
            <Button
              variant="primary"
              disabled={busy !== null}
              onClick={onConfirmImport}
            >
              {busy === 'confirm' ? 'Confirming…' : 'Confirm import'}
            </Button>
          </div>
        </div>
      ) : null}
      <dl className="cloud-app-facts">
        <dt>Server</dt>
        <dd>{server?.name ?? '—'}</dd>
        <dt>Source</dt>
        <dd>
          {app.gitProvider
            ? `Git — ${app.repo ?? 'unconfigured'}`
            : app.source === 'compose'
              ? 'Compose file'
              : app.image}
        </dd>
        <dt>Domains</dt>
        <dd>{app.domains.join(', ') || '—'}</dd>
        <dt>Port</dt>
        <dd>{app.port}</dd>
        <dt>Health check</dt>
        <dd>{app.healthPath}</dd>
        <dt>Status</dt>
        <dd>{app.status}</dd>
        {!isDraft ? (
          <>
            <dt>CPU</dt>
            <dd>
              {stats === null
                ? '…'
                : stats.running
                  ? `${(stats.cpuPercent ?? 0).toFixed(1)}%`
                  : '—'}
            </dd>
            <dt>Memory</dt>
            <dd>
              {stats === null
                ? '…'
                : stats.running
                  ? `${fmtBytes(stats.memUsedBytes)} / ${fmtBytes(stats.memLimitBytes)} (${(stats.memPercent ?? 0).toFixed(1)}%)`
                  : '—'}
            </dd>
          </>
        ) : null}
      </dl>
      {!isDraft && stats && !stats.running && stats.detail ? (
        <p className="status-message">{stats.detail}</p>
      ) : null}

      {app.importSource ? (
        <AppMigration key={app.id} app={app} busy={busy !== null} onChanged={onChanged} onDeploy={onDeploy} />
      ) : app.gitProvider ? (
        <Field
          label={`Git ref for next build (blank = ${app.branch} tip)`}
          value={gitRef}
          onChange={(event) => onGitRefChange(event.target.value)}
          autoComplete="off"
          spellCheck={false}
          placeholder="commit sha or branch"
        />
      ) : app.source === 'image' ? (
        <Field
          label="Image ref for next deploy (blank = stored image)"
          value={imageRef}
          onChange={(event) => onImageRefChange(event.target.value)}
          autoComplete="off"
          spellCheck={false}
          placeholder={app.image ?? 'ghcr.io/org/app:tag'}
        />
      ) : null}

      <div className="hub-actions cloud-app-actions">
        {!app.importSource ? <>
        <Button
          variant="primary"
          disabled={busy !== null || isDraft}
          title={isDraft ? 'Confirm the import first' : undefined}
          onClick={onDeploy}
        >
          {busy === 'deploy'
            ? 'Deploying…'
            : app.gitProvider
              ? 'Build & deploy'
              : 'Deploy'}
        </Button>
        <Button
          disabled={busy !== null || isDraft || app.status !== 'running'}
          onClick={() => onLifecycle('restart')}
        >
          Restart
        </Button>
        {app.status === 'stopped' || isDraft ? (
          <Button
            disabled={busy !== null || isDraft}
            onClick={() => onLifecycle('start')}
          >
            Start
          </Button>
        ) : (
          <Button
            disabled={busy !== null || isDraft || app.status !== 'running'}
            onClick={() => onLifecycle('stop')}
          >
            Stop
          </Button>
        )}
        <Button
          disabled={busy !== null || isDraft}
          onClick={onRollback}
        >
          {busy === 'rollback' ? 'Rolling back…' : 'Rollback'}
        </Button>
        </> : null}
        <Button
          variant="quiet-danger"
          disabled={busy !== null || Boolean(app.importSource && !isDraft)}
          onClick={onDelete}
        >
          Delete
        </Button>
        <Button
          disabled={busy !== null}
          onClick={onRefresh}
        >
          {busy === 'refresh' ? 'Refreshing…' : 'Refresh'}
        </Button>
      </div>
    </div>
  );
}
