import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Button,
  Dialog,
  EmptyState,
  Field,
  Notice,
  Pressable,
  Segmented,
  Select,
} from 'arc-frontend/react';
import { createApp, getApps } from '../../lib/api/cloud';
import { userMessage, WEB_ERROR } from '../../lib/errors/messages';
import type {
  CloudApp,
  CloudAppSource,
  CloudGitProvider,
  CloudUpload,
  CloudImportSource,
  CloudServer,
} from '../../types/cloud';
import { ArchiveField, BuildFields, type BuildMode } from './BuildFields';
import { AppDetail } from './AppDetail';
import { ImportDialog } from './ImportDialog';

type Source = CloudAppSource | 'git' | 'upload';
const EMPTY_APPS = 'No applications yet.';

function statusLabel(status: CloudApp['status']): string {
  switch (status) {
    case 'running':
      return 'Running';
    case 'deploying':
      return 'Deploying';
    case 'failed':
      return 'Failed';
    case 'draft':
      return 'Draft';
    default:
      return 'Stopped';
  }
}

export function AppsTab({ servers }: { servers: CloudServer[] }) {
  const [searchParams, setSearchParams] = useSearchParams();
  const selectedId = searchParams.get('app');
  const [apps, setApps] = useState<CloudApp[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const patchParams = useCallback(
    (next: Record<string, string | null>) => {
      setSearchParams(
        (prev) => {
          const params = new URLSearchParams(prev);
          for (const [key, value] of Object.entries(next)) {
            if (value == null || value === '') {
              params.delete(key);
            } else {
              params.set(key, value);
            }
          }
          if (!params.get('tab')) {
            params.set('tab', 'apps');
          }
          return params;
        },
        { replace: true },
      );
    },
    [setSearchParams],
  );

  function selectApp(id: string | null) {
    if (id) {
      patchParams({ app: id });
    } else {
      patchParams({ app: null, section: null });
    }
  }

  // New-app dialog state.
  const [formOpen, setFormOpen] = useState(false);
  const [source, setSource] = useState<Source>('image');
  const [provider, setProvider] = useState<CloudGitProvider>('public');
  const [repo, setRepo] = useState('');
  const [branch, setBranch] = useState('main');
  const [upload, setUpload] = useState<CloudUpload | null>(null);
  const [buildMode, setBuildMode] = useState<BuildMode>('auto');
  const [context, setContext] = useState('.');
  const [dockerfile, setDockerfile] = useState('Dockerfile');
  const [start, setStart] = useState('');
  const [registryRepo, setRegistryRepo] = useState('');
  const [registryUser, setRegistryUser] = useState('');
  const [registryPass, setRegistryPass] = useState('');
  const build = source === 'git' || source === 'upload';
  const [formName, setFormName] = useState('');
  const [serverId, setServerId] = useState('');
  const [image, setImage] = useState('');
  const [composeYaml, setComposeYaml] = useState('');
  const [port, setPort] = useState('80');
  const [healthPath, setHealthPath] = useState('/');
  const [domains, setDomains] = useState('');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [importPanel, setImportPanel] = useState<CloudImportSource | null>(null);

  const targets = servers.filter((s) => s.role !== 'build');

  const load = useCallback(async () => {
    try {
      const next = await getApps();
      setApps(next);
      setError(null);
      return next;
    } catch (err) {
      setError(userMessage(err, WEB_ERROR.LOAD, { thing: 'applications' }));
      return [] as CloudApp[];
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    async function initial() {
      setLoading(true);
      const next = await load();
      if (!cancelled) {
        setApps(next);
        setLoading(false);
      }
    }
    void initial();
    const timer = setInterval(() => { if (!document.hidden) void load(); }, 15_000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [load]);

  function resetForm() {
    setFormName('');
    setServerId(targets[0]?.id ?? '');
    setImage('');
    setComposeYaml('');
    setPort('80');
    setHealthPath('/');
    setDomains('');
    setSource('image');
    setUpload(null);
    setProvider('public');
    setBranch('main');
    setRepo('');
    setBuildMode('auto');
    setDockerfile('Dockerfile');
    setContext('.');
    setStart('');
    setRegistryRepo('');
    setRegistryUser('');
    setRegistryPass('');
    setFormError(null);
  }

  async function handleCreate() {
    if (!formName.trim()) {
      setFormError('Enter an app name.');
      return;
    }
    if (!serverId) {
      setFormError('Pick a target server.');
      return;
    }
    if (source === 'image' && !image.trim()) {
      setFormError('Enter the image to deploy.');
      return;
    }
    if (source === 'compose' && !composeYaml.trim()) {
      setFormError('Paste the compose YAML.');
      return;
    }
    if (source === 'upload' && !upload) {
      setFormError('Upload an archive first.');
      return;
    }
    if (source === 'git' && !repo.trim()) {
      setFormError('Enter a repository.');
      return;
    }
    if (build && !registryRepo.trim()) {
      setFormError('Enter a registry repository.');
      return;
    }
    const parsedPort = Number(port);
    if (!Number.isInteger(parsedPort) || parsedPort < 1 || parsedPort > 65535) {
      setFormError('Port must be between 1 and 65535.');
      return;
    }
    setSaving(true);
    setFormError(null);
    try {
      const app = await createApp({
        name: formName.trim(),
        serverId,
        source: source === 'compose' ? 'compose' : 'image',
        ...(source === 'image' && { image: image.trim() }),
        ...(source === 'compose' && { composeYaml }),
        ...(source === 'git' && { gitProvider: provider, repo: repo.trim(), branch: branch.trim() || 'main' }),
        ...(source === 'upload' && upload && { uploadId: upload.uploadId }),
        ...(build && {
          registryRepo: registryRepo.trim(),
          registry: registryRepo.trim().startsWith('ghcr.io/') ? 'ghcr' : 'private',
          buildMode,
          context: context.trim() || '.',
          dockerfile: buildMode === 'dockerfile' ? dockerfile.trim() : 'Dockerfile',
          ...(start.trim() && { startCommand: start.trim() }),
        }),
        ...(source !== 'compose' && (registryUser || registryPass) && { registryUser: registryUser.trim(), registryPass }),
        port: parsedPort,
        healthPath: healthPath.trim() || '/',
        domains: domains
          .split(',')
          .map((d) => d.trim())
          .filter(Boolean),
      });
      setApps((current) => [...current, app]);
      setFormOpen(false);
      resetForm();
      selectApp(app.id);
    } catch (err) {
      setFormError(userMessage(err, WEB_ERROR.CREATE, { thing: 'this app' }));
    } finally {
      setSaving(false);
    }
  }

  const selected = apps.find((a) => a.id === selectedId) ?? null;

  return (
    <div className="cloud-apps">
      <div className="analytics-toolbar-controls cloud-apps-toolbar">
        <Button
          variant="primary"
          disabled={targets.length === 0}
          title={
            targets.length === 0
              ? 'Add a target server first — build machines cannot host apps'
              : undefined
          }
          onClick={() => {
            resetForm();
            setFormOpen(true);
          }}
        >
          New app
        </Button>
        <Button
          disabled={targets.length === 0}
          title={
            targets.length === 0
              ? 'Add a target server first'
              : 'Read an app from the Coolify API and create a draft'
          }
          onClick={() => setImportPanel('coolify')}
        >
          Import from Coolify
        </Button>
        <Button
          disabled={targets.length === 0}
          title={
            targets.length === 0
              ? 'Add a target server first'
              : 'Read an app from the Easypanel API and create a draft'
          }
          onClick={() => setImportPanel('easypanel')}
        >
          Import from Easypanel
        </Button>
      </div>

      {error ? <Notice tone="danger" title={error} /> : null}

      {loading && apps.length === 0 && !error ? (
        <p className="status-message">Loading applications...</p>
      ) : null}
      {!loading && apps.length === 0 && !error ? (
        <EmptyState
          icon="deploys"
          title={EMPTY_APPS}
        />
      ) : null}

      {apps.length > 0 ? (
        <div className="analytics-table-wrap">
          <table className="analytics-table cloud-server-table">
            <thead>
              <tr>
                <th scope="col">Name</th>
                <th scope="col">Source</th>
                <th scope="col">Server</th>
                <th scope="col">Domains</th>
                <th scope="col">Status</th>
              </tr>
            </thead>
            <tbody>
              {apps.map((app) => (
                <tr
                  key={app.id}
                  className={selectedId === app.id ? 'is-selected' : undefined}
                >
                  <th scope="row">
                    <Pressable
                      className="analytics-row-name"
                      aria-expanded={selectedId === app.id}
                      onClick={() =>
                        selectApp(selectedId === app.id ? null : app.id)
                      }
                    >
                      {app.name}
                    </Pressable>
                  </th>
                  <td data-label="Source">
                    {app.archiveDigest ? "Upload · " + app.archiveDigest.slice(0, 12) : app.gitProvider
                      ? `Git — ${app.repo ?? 'unconfigured'}`
                      : app.source === 'compose'
                        ? 'Compose'
                        : app.image}
                  </td>
                  <td data-label="Server">
                    {servers.find((s) => s.id === app.serverId)?.name ?? '—'}
                  </td>
                  <td data-label="Domains">{app.domains.join(', ') || '—'}</td>
                  <td data-label="Status">
                    <span
                      className={`cloud-status cloud-app-status-${app.status}`}
                    >
                      {statusLabel(app.status)}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}

      {selected ? (
        <AppDetail
          key={selected.id}
          app={selected}
          servers={servers}
          onChanged={(next) =>
            setApps((current) =>
              current.map((a) => (a.id === next.id ? next : a)),
            )
          }
          onDeleted={(id) => {
            setApps((current) => current.filter((a) => a.id !== id));
            selectApp(null);
          }}
        />
      ) : null}

      {importPanel ? (
        <ImportDialog
          panel={importPanel}
          servers={servers}
          open={importPanel !== null}
          onClose={() => setImportPanel(null)}
          onImported={(app) => {
            setApps((current) => [...current.filter((a) => a.id !== app.id), app]);
            selectApp(app.id);
          }}
        />
      ) : null}

      <Dialog open={formOpen} onClose={() => { setFormOpen(false); resetForm(); }} title="New app">
        {formOpen ? (
          <form
            className="cloud-add-form"
            onSubmit={(event) => {
              event.preventDefault();
              void handleCreate();
            }}
          >
            {formError ? <Notice tone="danger" title={formError} /> : null}
            <Segmented
              className="cloud-choice"
              label="Source type"
              value={source}
              onSelect={(value) => {
                setSource(value as Source);
                setFormError(null);
                setUpload(null);
                setRegistryPass('');
                setRegistryUser('');
              }}
              options={[
                { value: 'git', label: 'Git' },
                { value: 'image', label: 'Image' },
                { value: 'upload', label: 'Upload' },
                { value: 'compose', label: 'Compose' },
              ]}
            />
            <Field
              label="App name"
              value={formName}
              onChange={(event) => setFormName(event.target.value)}
              autoComplete="off"
              spellCheck={false}
              placeholder="my-app"
            />
            <Select
              label="Server"
              value={serverId}
              onSelect={setServerId}
              options={[
                { value: '', label: 'Pick a target server…' },
                ...targets.map((s) => ({ value: s.id, label: s.name })),
              ]}
            />
            {source === 'image' ? (
              <Field
                label="Image"
                value={image}
                onChange={(event) => setImage(event.target.value)}
                autoComplete="off"
                spellCheck={false}
                placeholder="ghcr.io/org/app:tag"
              />
            ) : source === 'compose' ? (
              <Field
                label="Compose YAML"
                as="textarea"
                value={composeYaml}
                onChange={(event) => setComposeYaml(event.target.value)}
                rows={8}
                autoComplete="off"
                spellCheck={false}
                placeholder={'services:\n  web:\n    image: nginx:alpine'}
              />
            ) : source === 'git' ? (
              <div className="cloud-fieldset cloud-source-fields">
                <Select label="Git provider" value={provider}
                  onSelect={(v) => setProvider(v as CloudGitProvider)}
                  options={[
                    { value: 'public', label: 'Public repository' },
                    { value: 'github_app', label: 'GitHub App' },
                    { value: 'deploy_key', label: 'Deploy key (SSH)' },
                  ]} />
                <Field label="Repository" placeholder="owner/repo or Git URL" value={repo}
                  onChange={(e) => setRepo(e.target.value)} />
                <Field label="Branch" value={branch} onChange={(e) => setBranch(e.target.value)} />
              </div>
            ) : <ArchiveField onChange={setUpload} />}
            {build && (
              <>
                <BuildFields mode={buildMode} context={context} dockerfile={dockerfile} start={start}
                  onMode={setBuildMode} onContext={setContext} onDockerfile={setDockerfile} onStart={setStart} />
                <Field label="Registry repository" value={registryRepo} placeholder="ghcr.io/org/app"
                  onChange={(e) => setRegistryRepo(e.target.value)} />
              </>
            )}
            {source !== 'compose' && (
              <details className="cloud-source-fields">
                <summary>Private registry</summary>
                <Field label="Username" autoComplete="off" value={registryUser}
                  onChange={(e) => setRegistryUser(e.target.value)} />
                <Field label="Password or token" type="password" autoComplete="new-password"
                  value={registryPass} onChange={(e) => setRegistryPass(e.target.value)} />
              </details>
            )}
            {source !== 'compose' && <>
            <Field
              label="Port"
              type="number"
              value={port}
              onChange={(event) => setPort(event.target.value)}
              min={1}
              max={65535}
            />
            <Field
              label="Health check path"
              value={healthPath}
              onChange={(event) => setHealthPath(event.target.value)}
              autoComplete="off"
              spellCheck={false}
            />
            <Field
              label="Domains (comma separated)"
              value={domains}
              onChange={(event) => setDomains(event.target.value)}
              autoComplete="off"
              spellCheck={false}
              placeholder="app.example.com, www.example.com"
            />
            </>}
            <div className="hub-actions">
              <Button
                type="submit"
                variant="primary"
                disabled={saving || (source === 'upload' && !upload)}
              >
                {saving ? 'Creating…' : 'Create app'}
              </Button>
            </div>
          </form>
        ) : null}
      </Dialog>
    </div>
  );
}
