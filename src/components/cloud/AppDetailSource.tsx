import { ArchiveField, BuildFields, type BuildMode } from './BuildFields';
import { Button, Checkbox, Field, Select } from 'arc-frontend/react';
import type { CloudApp, CloudServer } from '../../types/cloud';

interface Props {
  app: CloudApp;
  mode: BuildMode;
  start: string;
  onMode: (value: BuildMode) => void;
  onStart: (value: string) => void;
  onUpload: (value: string | undefined) => void;
  gitProvider: string;
  repo: string;
  branch: string;
  dockerfile: string;
  context: string;
  autoDeploy: boolean;
  registryRepo: string;
  registryUser: string;
  registryPass: string;
  buildPolicy: CloudApp['buildPolicy'];
  allowed: string[];
  checkoutPaths: Record<string, string>;
  newKey: string | null;
  busy: string | null;
  buildMachines: CloudServer[];
  onGitProviderChange: (value: string) => void;
  onRepoChange: (value: string) => void;
  onBranchChange: (value: string) => void;
  onDockerfileChange: (value: string) => void;
  onContextChange: (value: string) => void;
  onAutoDeployChange: (value: boolean) => void;
  onRegistryRepoChange: (value: string) => void;
  onRegistryUserChange: (value: string) => void;
  onRegistryPassChange: (value: string) => void;
  onBuildPolicyChange: (value: CloudApp['buildPolicy']) => void;
  onToggleAllowed: (id: string) => void;
  onCheckoutPathChange: (serverId: string, value: string) => void;
  onSaveSource: () => void;
  onDeployKey: () => void;
  onSavePolicy: () => void;
  onSaveCheckout: (serverId: string) => void;
  onSaveRegistry: () => void;
}

export function AppDetailSource({
  app,
  mode, start, onMode, onStart, onUpload,
  gitProvider,
  repo,
  branch,
  dockerfile,
  context,
  autoDeploy,
  registryRepo,
  registryUser,
  registryPass,
  buildPolicy,
  allowed,
  checkoutPaths,
  newKey,
  busy,
  buildMachines,
  onGitProviderChange,
  onRepoChange,
  onBranchChange,
  onDockerfileChange,
  onContextChange,
  onAutoDeployChange,
  onRegistryRepoChange,
  onRegistryUserChange,
  onRegistryPassChange,
  onBuildPolicyChange,
  onToggleAllowed,
  onCheckoutPathChange,
  onSaveSource,
  onDeployKey,
  onSavePolicy,
  onSaveCheckout,
  onSaveRegistry,
}: Props) {
  return (
    <div className="cloud-app-overview">
      {app.archiveId ? (
        <>
          <p className="status-message">Current revision · {app.archiveDigest?.slice(0, 12)}</p>
          <ArchiveField key={app.archiveId} onChange={(value) => onUpload(value?.uploadId)} />
        </>
      ) : (
      <Select
        label="Git provider"
        value={gitProvider}
        onSelect={onGitProviderChange}
        options={[
          { value: '', label: 'None (image / compose deploys)' },
          { value: 'github_app', label: 'GitHub App' },
          { value: 'deploy_key', label: 'Deploy key (SSH)' },
          { value: 'public', label: 'Public repository' },
        ]}
      />
      )}
      {gitProvider ? (
        <>
          <Field
            label="Repository"
            value={repo}
            onChange={(event) => onRepoChange(event.target.value)}
            autoComplete="off"
            spellCheck={false}
            placeholder="owner/repo or full git URL"
          />
          <Field
            label="Branch"
            value={branch}
            onChange={(event) => onBranchChange(event.target.value)}
            autoComplete="off"
            spellCheck={false}
            placeholder="main"
          />
          <Checkbox
            label="Auto-deploy on push (signed GitHub webhook)"
            checked={autoDeploy}
            onChange={(event) => onAutoDeployChange(event.target.checked)}
          />
        </>
      ) : null}
      {gitProvider || app.archiveId ? (
        <BuildFields mode={mode} start={start} context={context} dockerfile={dockerfile}
          onMode={onMode} onStart={onStart} onContext={onContextChange} onDockerfile={onDockerfileChange} />
      ) : null}
      <div className="hub-actions cloud-app-actions">
        <Button
          variant="primary"
          disabled={busy !== null}
          onClick={onSaveSource}
        >
          Save source
        </Button>
      </div>

      {gitProvider === 'deploy_key' ? (
        <>
          <div className="hub-actions cloud-app-actions">
            <Button
              disabled={busy !== null}
              onClick={onDeployKey}
            >
              {busy === 'deploykey'
                ? 'Generating…'
                : app.deployKeyPub
                  ? 'Rotate deploy key'
                  : 'Generate deploy key'}
            </Button>
          </div>
          {newKey || app.deployKeyPub ? (
            <pre className="cloud-log-view" aria-label="Deploy key">
              {newKey ?? app.deployKeyPub}
            </pre>
          ) : null}
          <p className="status-message">
            Add this as a read-only deploy key on the repository.
          </p>
        </>
      ) : null}

      <Select
        label="Build policy"
        value={buildPolicy}
        onSelect={(value) => onBuildPolicyChange(value as CloudApp['buildPolicy'])}
        options={[
          {
            value: 'local_preferred',
            label:
              'Local preferred — build on a build machine when online, otherwise on the target',
          },
          {
            value: 'local_only',
            label: 'Local only — queue until a build machine is free',
          },
          {
            value: 'server_only',
            label: 'Server only — always build on the target',
          },
        ]}
      />
      {buildPolicy !== 'server_only' && buildMachines.length > 0 ? (
        <fieldset className="cloud-fieldset">
          <legend>Allowed build machines (none checked = all)</legend>
          {buildMachines.map((m) => (
            <Checkbox
              key={m.id}
              label={m.name}
              checked={allowed.includes(m.id)}
              onChange={() => onToggleAllowed(m.id)}
            />
          ))}
        </fieldset>
      ) : null}
      <div className="hub-actions cloud-app-actions">
        <Button
          variant="primary"
          disabled={busy !== null}
          onClick={onSavePolicy}
        >
          Save build policy
        </Button>
      </div>

      {!app.archiveId && buildPolicy !== 'server_only' && buildMachines.length > 0 ? (
        <fieldset className="cloud-fieldset">
          <legend>Checkout mapping (persistent path per machine)</legend>
          {buildMachines.map((m) => (
            <div key={m.id} className="cloud-checkout-row">
              <Field
                label={m.name}
                value={checkoutPaths[m.id] ?? ''}
                onChange={(event) =>
                  onCheckoutPathChange(m.id, event.target.value)
                }
                autoComplete="off"
                spellCheck={false}
                placeholder="D:\\arc-checkouts\\app or /var/lib/arc/app"
              />
              <Button
                disabled={busy !== null}
                onClick={() => onSaveCheckout(m.id)}
              >
                Save
              </Button>
            </div>
          ))}
        </fieldset>
      ) : null}

      <Field
        label="Registry repository"
        value={registryRepo}
        onChange={(event) => onRegistryRepoChange(event.target.value)}
        autoComplete="off"
        spellCheck={false}
        placeholder="ghcr.io/owner/image"
      />
      <Field
        label="Registry user"
        value={registryUser}
        onChange={(event) => onRegistryUserChange(event.target.value)}
        autoComplete="off"
        spellCheck={false}
      />
      <Field
        label="Registry token / password (write-only, stored encrypted)"
        type="password"
        value={registryPass}
        onChange={(event) => onRegistryPassChange(event.target.value)}
        autoComplete="new-password"
        spellCheck={false}
      />
      <div className="hub-actions cloud-app-actions">
        <Button
          variant="primary"
          disabled={busy !== null}
          onClick={onSaveRegistry}
        >
          Save registry
        </Button>
      </div>
    </div>
  );
}
