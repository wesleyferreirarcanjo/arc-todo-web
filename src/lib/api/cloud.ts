import type {
  CloudApp,
  CloudBuildPlan,
  CloudUpload,
  CloudAppStats,
  CloudContainer,
  CloudCoolifyApp,
  CloudCreatedAgentServer,
  CloudDeployment,
  CloudDeploymentDetail,
  CloudEasypanelApp,
  CloudGithubAppStatus,
  CloudImportResult,
  CloudMigration,
  CloudRetirement,
  CloudPanelStatus,
  CloudProxyView,
  CloudServer,
  CreateAgentServerInput,
  CreateAppInput,
  CreateSshServerInput,
  SetAppSourceInput,
  SetBuildPolicyInput,
  SetBuildSettingsInput,
  SetRegistryInput,
} from '../../types/cloud';
import { getToken } from '../auth/tokenStorage';
import { API_BASE_URL, apiRequest, streamSse } from './client';

export interface FleetApp {
  id: string;
  name: string;
  source: string;
  workload: string | null;
  panelWorkload: string | null;
  latestStatus: string | null;
  latestAt: string | null;
  metrics: { cpuMcores: number | null; memBytes: number | null; restarts: number | null; lastSample: string | null } | null;
  observer: { errors: number; lastSample: string | null } | null;
}

export interface FleetServer {
  id: string;
  metricsServerId: string | null;
  observerServerId: string | null;
  apps: FleetApp[];
  workloads: string[];
}

export interface Fleet {
  servers: FleetServer[];
  metricsAvailable: boolean;
  observerAvailable: boolean;
  metricsServers: import('../../types/metrics').MetricsServer[] | null;
  observerServers: import('../../types/observer').ObserverServer[] | null;
}

export function getFleet(window: string, signal: AbortSignal): Promise<Fleet> {
  return apiRequest('/cloud/fleet?window=' + window, { signal });
}

export function bindTelemetry(kind: 'apps' | 'servers', id: string, body: Record<string, string | null>) {
  return apiRequest<void>('/cloud/' + kind + '/' + encodeURIComponent(id) + '/telemetry', { method: 'PUT', body });
}

export function getServers(): Promise<CloudServer[]> {
  return apiRequest<CloudServer[]>('/cloud/servers');
}

export function createSshServer(input: CreateSshServerInput): Promise<CloudServer> {
  return apiRequest<CloudServer>('/cloud/servers', {
    method: 'POST',
    body: { transport: 'ssh', ...input },
  });
}

export function createAgentServer(
  input: CreateAgentServerInput,
): Promise<CloudCreatedAgentServer> {
  return apiRequest<CloudCreatedAgentServer>('/cloud/servers', {
    method: 'POST',
    body: { transport: 'agent', ...input },
  });
}

export function getContainers(serverId: string): Promise<CloudContainer[]> {
  return apiRequest<CloudContainer[]>(
    `/cloud/servers/${encodeURIComponent(serverId)}/containers`,
  );
}

export function refreshServer(serverId: string): Promise<CloudServer> {
  return apiRequest<CloudServer>(
    `/cloud/servers/${encodeURIComponent(serverId)}/refresh`,
    { method: 'POST' },
  );
}

export function removeServer(serverId: string): Promise<void> {
  return apiRequest<void>(`/cloud/servers/${encodeURIComponent(serverId)}`, {
    method: 'DELETE',
  });
}

export function getProxyStatus(serverId: string, inspect = false): Promise<CloudProxyView> {
  return apiRequest<CloudProxyView>(
    `/cloud/servers/${encodeURIComponent(serverId)}/proxy${inspect ? '?inspect=true' : ''}`,
  );
}

export function installProxy(serverId: string): Promise<CloudProxyView> {
  return apiRequest<CloudProxyView>(
    `/cloud/servers/${encodeURIComponent(serverId)}/proxy`,
    { method: 'POST' },
  );
}

export function rollbackProxy(serverId: string): Promise<CloudProxyView> {
  return apiRequest<CloudProxyView>(
    `/cloud/servers/${encodeURIComponent(serverId)}/proxy/rollback`,
    { method: 'POST' },
  );
}

export function getRetirement(serverId: string): Promise<CloudRetirement> {
  return apiRequest(`/cloud/servers/${encodeURIComponent(serverId)}/retirement`);
}

export function getMigration(appId: string): Promise<CloudMigration | null> {
  return apiRequest(`/cloud/apps/${encodeURIComponent(appId)}/migration`);
}

export function migrateApp(
  app: CloudApp,
  action: 'save' | 'prepare' | 'verify' | 'transfer' | 'undo' | 'observe',
  settings?: { preview: string; production: string },
): Promise<CloudMigration> {
  return apiRequest(`/cloud/apps/${encodeURIComponent(app.id)}/migration`, {
    method: 'POST',
    body: {
      ...settings,
      action,
      actionId: crypto.randomUUID(),
      expectedDeploymentId: app.currentDeploymentId,
      confirmPause: action === 'transfer',
    },
  });
}

// ---------------------------------------------------------------------------
// Apps
// ---------------------------------------------------------------------------

export function getApps(serverId?: string): Promise<CloudApp[]> {
  const query = serverId ? `?serverId=${encodeURIComponent(serverId)}` : '';
  return apiRequest<CloudApp[]>(`/cloud/apps${query}`);
}

export function previewBuild(appId: string, ref?: string): Promise<CloudBuildPlan> {
  return apiRequest('/cloud/apps/' + encodeURIComponent(appId) + '/plan', {
    method: 'POST',
    body: { ref },
  });
}

export function uploadSource(file: File, signal: AbortSignal, progress: (n: number) => void) {
  return new Promise<CloudUpload>((resolve, reject) => {
    const request = new XMLHttpRequest();
    request.open('POST', API_BASE_URL + '/cloud/uploads');
    request.setRequestHeader('Authorization', 'Bearer ' + getToken());
    request.setRequestHeader('Content-Type', 'application/octet-stream');
    request.responseType = 'json';
    request.upload.onprogress = (e) => progress(Math.round((e.loaded / file.size) * 100));
    request.onload = () => {
      if (request.status >= 200 && request.status < 300 && request.response?.uploadId) {
        resolve(request.response);
      } else {
        reject(new Error(request.response?.message || 'Check the archive and retry.'));
      }
    };
    request.onerror = () => reject(new Error('Upload interrupted. Check your connection.'));
    request.onabort = () => reject(new Error('Upload cancelled.'));
    signal.addEventListener('abort', () => request.abort(), { once: true });
    request.send(file);
  });
}

export function createApp(input: CreateAppInput): Promise<CloudApp> {
  return apiRequest<CloudApp>('/cloud/apps', { method: 'POST', body: input });
}

export function updateApp(
  appId: string,
  input: Partial<CreateAppInput>,
): Promise<CloudApp> {
  return apiRequest<CloudApp>(`/cloud/apps/${encodeURIComponent(appId)}`, {
    method: 'PATCH',
    body: input,
  });
}

export function deleteApp(appId: string): Promise<void> {
  return apiRequest<void>(`/cloud/apps/${encodeURIComponent(appId)}`, {
    method: 'DELETE',
  });
}

/** Masked by default; `reveal` returns values and is audited server-side. */
export function getAppEnv(
  appId: string,
  reveal = false,
): Promise<{ env: Record<string, string>; revision: string }> {
  const query = reveal ? '?reveal=true' : '';
  return apiRequest(
    `/cloud/apps/${encodeURIComponent(appId)}/env${query}`,
  );
}

export function patchAppEnv(
  appId: string,
  changes: { set: Record<string, string>; unset: string[]; revision: string },
): Promise<{ keys: string[]; revision: string }> {
  return apiRequest(
    `/cloud/apps/${encodeURIComponent(appId)}/env`,
    { method: 'PATCH', body: changes },
  );
}

export function deployApp(
  appId: string,
  imageRef?: string,
): Promise<{ deploymentId: string }> {
  return apiRequest<{ deploymentId: string }>(
    `/cloud/apps/${encodeURIComponent(appId)}/deploy`,
    { method: 'POST', body: imageRef ? { imageRef } : {} },
  );
}

export function rollbackApp(appId: string): Promise<{ deploymentId: string }> {
  return apiRequest<{ deploymentId: string }>(
    `/cloud/apps/${encodeURIComponent(appId)}/rollback`,
    { method: 'POST', body: {} },
  );
}

export function appAction(
  appId: string,
  verb: 'restart' | 'stop' | 'start',
): Promise<{ status: string }> {
  return apiRequest<{ status: string }>(
    `/cloud/apps/${encodeURIComponent(appId)}/${verb}`,
    { method: 'POST', body: {} },
  );
}

export function getDeployments(appId: string): Promise<CloudDeployment[]> {
  return apiRequest<CloudDeployment[]>(
    `/cloud/apps/${encodeURIComponent(appId)}/deployments`,
  );
}

export function getDeployment(id: string): Promise<CloudDeploymentDetail> {
  return apiRequest<CloudDeploymentDetail>(
    `/cloud/deployments/${encodeURIComponent(id)}`,
  );
}

export function getAppLogs(
  appId: string,
  tail = 200,
): Promise<{ lines: string[] | string }> {
  return apiRequest<{ lines: string[] | string }>(
    `/cloud/apps/${encodeURIComponent(appId)}/logs?tail=${tail}`,
  );
}

/** One-shot CPU/memory sample; `running: false` carries a `detail` reason. */
export function getAppStats(appId: string): Promise<CloudAppStats> {
  return apiRequest<CloudAppStats>(
    `/cloud/apps/${encodeURIComponent(appId)}/stats`,
  );
}

// ---------------------------------------------------------------------------
// Git builds — source, registry, build policy, machines, GitHub App.
// ---------------------------------------------------------------------------

export function setAppSource(
  appId: string,
  input: SetAppSourceInput,
): Promise<CloudApp> {
  return apiRequest<CloudApp>(`/cloud/apps/${encodeURIComponent(appId)}/source`, {
    method: 'PUT',
    body: input,
  });
}

export function setBuildPolicy(
  appId: string,
  input: SetBuildPolicyInput,
): Promise<CloudApp> {
  return apiRequest<CloudApp>(
    `/cloud/apps/${encodeURIComponent(appId)}/build-policy`,
    { method: 'PUT', body: input },
  );
}

export function setRegistry(
  appId: string,
  input: SetRegistryInput,
): Promise<CloudApp> {
  return apiRequest<CloudApp>(
    `/cloud/apps/${encodeURIComponent(appId)}/registry`,
    { method: 'PUT', body: input },
  );
}

/** Build the app's image from git (branch tip or a pushed ref) and deploy. */
export function buildDeployApp(
  appId: string,
  ref?: string,
  archiveId?: string,
  previewKey?: string,
): Promise<{ deploymentId: string }> {
  return apiRequest<{ deploymentId: string }>(
    `/cloud/apps/${encodeURIComponent(appId)}/build-deploy`,
    { method: 'POST', body: { ref, archiveId, previewKey } },
  );
}

/** Returns the public half — add it as a read-only deploy key on GitHub. */
export function createDeployKey(appId: string): Promise<{ publicKey: string }> {
  return apiRequest<{ publicKey: string }>(
    `/cloud/apps/${encodeURIComponent(appId)}/deploy-key`,
    { method: 'POST', body: {} },
  );
}

export function setBuildSettings(
  serverId: string,
  input: SetBuildSettingsInput,
): Promise<unknown> {
  return apiRequest<unknown>(
    `/cloud/servers/${encodeURIComponent(serverId)}/build-settings`,
    { method: 'PUT', body: input },
  );
}

export function setBuildCheckout(
  serverId: string,
  appId: string,
  path: string,
): Promise<unknown> {
  return apiRequest<unknown>(
    `/cloud/servers/${encodeURIComponent(serverId)}/checkouts/${encodeURIComponent(appId)}`,
    { method: 'PUT', body: { path } },
  );
}

export function getGithubAppStatus(): Promise<CloudGithubAppStatus> {
  return apiRequest<CloudGithubAppStatus>('/cloud/github-app');
}

// ---------------------------------------------------------------------------
// Panel import — read-only Coolify/Easypanel reads; drafts until confirmed.
// ---------------------------------------------------------------------------

export function getPanels(): Promise<CloudPanelStatus[]> {
  return apiRequest<CloudPanelStatus[]>('/cloud/panels');
}

/** Saves the panel API token (write-only, encrypted) and/or URL override. */
export function updatePanel(
  panel: 'coolify' | 'easypanel',
  body: { apiUrl?: string; token?: string },
): Promise<{ configured: boolean }> {
  return apiRequest<{ configured: boolean }>(
    `/cloud/panels/${encodeURIComponent(panel)}`,
    { method: 'PUT', body },
  );
}

export function listCoolifyApps(): Promise<CloudCoolifyApp[]> {
  return apiRequest<CloudCoolifyApp[]>('/cloud/coolify/apps');
}

export function listEasypanelApps(): Promise<CloudEasypanelApp[]> {
  return apiRequest<CloudEasypanelApp[]>('/cloud/easypanel/apps');
}

export function importCoolifyApp(
  uuid: string,
  body: { serverId: string; name?: string },
): Promise<CloudImportResult> {
  return apiRequest<CloudImportResult>(
    `/cloud/coolify/apps/${encodeURIComponent(uuid)}/import`,
    { method: 'POST', body },
  );
}

export function importEasypanelApp(
  project: string,
  service: string,
  body: { serverId: string; name?: string },
): Promise<CloudImportResult> {
  return apiRequest<CloudImportResult>(
    `/cloud/easypanel/apps/${encodeURIComponent(project)}/${encodeURIComponent(service)}/import`,
    { method: 'POST', body },
  );
}

export function confirmImport(appId: string): Promise<CloudApp> {
  return apiRequest<CloudApp>(
    `/cloud/apps/${encodeURIComponent(appId)}/confirm-import`,
    { method: 'POST', body: {} },
  );
}

/**
 * Save GitHub App config. privateKey and webhookSecret are write-only —
 * the master encrypts them and only reports `hasWebhookSecret` back.
 */
export function updateGithubApp(body: {
  appId?: string;
  clientId?: string;
  installationId?: string;
  privateKey?: string;
  webhookSecret?: string;
}): Promise<CloudGithubAppStatus> {
  return apiRequest<CloudGithubAppStatus>('/cloud/github-app', {
    method: 'PUT',
    body,
  });
}

/** Subscribe to the live deploy log over SSE. Returns a close function. */
export function streamDeployment(
  id: string,
  onLine: (line: string) => void,
  onStatus: (status: string) => void,
  onError: () => void,
): () => void {
  return streamSse(
    `/cloud/deployments/${encodeURIComponent(id)}/stream`,
    (event, data) => {
      if (event === 'status') onStatus(data.join('\n'));
      else if (data.length) onLine(data.join('\n'));
    },
    (failed) => {
      if (failed) onError();
    },
  );
}

/** One-time install command shown to the operator after agent registration. */
export function agentInstallCommand(masterUrl: string, token: string): string {
  return [
    'docker run -d --name arc-cloud-agent --restart unless-stopped',
    `--env CLOUD_MASTER_URL=${masterUrl}`,
    `--env CLOUD_AGENT_TOKEN=${token}`,
    '-v /var/run/docker.sock:/var/run/docker.sock',
    'ghcr.io/wesleyferreirarcanjo/arc-cloud-agent:latest',
  ].join(' ');
}
