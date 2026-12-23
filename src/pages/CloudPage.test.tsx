import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { CloudServer } from '../types/cloud';

const getFleet = vi.hoisted(() => vi.fn().mockResolvedValue({
  servers: [], metricsServers: [], observerServers: [], metricsAvailable: true, observerAvailable: true,
}));
const searchLogs = vi.hoisted(() => vi.fn());
vi.mock('../lib/api/observer', async importOriginal => ({
  ...await importOriginal<typeof import('../lib/api/observer')>(), searchLogs,
}));

const getServers = vi.hoisted(() => vi.fn());
const createSshServer = vi.hoisted(() => vi.fn());
const createAgentServer = vi.hoisted(() => vi.fn());
const getContainers = vi.hoisted(() => vi.fn());
const refreshServer = vi.hoisted(() => vi.fn());
const removeServer = vi.hoisted(() => vi.fn());
const installProxy = vi.hoisted(() => vi.fn());
const rollbackProxy = vi.hoisted(() => vi.fn());
const getRetirement = vi.hoisted(() => vi.fn());
const getMigration = vi.hoisted(() => vi.fn());
const migrateApp = vi.hoisted(() => vi.fn());
const getProxyStatus = vi.hoisted(() => vi.fn());
const getApps = vi.hoisted(() => vi.fn());
const createApp = vi.hoisted(() => vi.fn());
const deployApp = vi.hoisted(() => vi.fn());
const rollbackApp = vi.hoisted(() => vi.fn());
const appAction = vi.hoisted(() => vi.fn());
const getDeployments = vi.hoisted(() => vi.fn());
const getDeployment = vi.hoisted(() => vi.fn());
const getAppEnv = vi.hoisted(() => vi.fn());
const patchAppEnv = vi.hoisted(() => vi.fn());
const getAppLogs = vi.hoisted(() => vi.fn());
const streamDeployment = vi.hoisted(() => vi.fn(() => () => {}));
const setAppSource = vi.hoisted(() => vi.fn());
const setBuildPolicy = vi.hoisted(() => vi.fn());
const setRegistry = vi.hoisted(() => vi.fn());
const previewBuild = vi.hoisted(() => vi.fn());
const buildDeployApp = vi.hoisted(() => vi.fn());
const createDeployKey = vi.hoisted(() => vi.fn());
const setBuildSettings = vi.hoisted(() => vi.fn());
const setBuildCheckout = vi.hoisted(() => vi.fn());
const getGithubAppStatus = vi.hoisted(() => vi.fn());
const updateGithubApp = vi.hoisted(() => vi.fn());

vi.mock('../lib/api/cloud', async () => {
  const actual = await vi.importActual<typeof import('../lib/api/cloud')>(
    '../lib/api/cloud',
  );
  return {
    ...actual,
    getFleet,
    getServers,
    createSshServer,
    createAgentServer,
    getContainers,
    refreshServer,
    removeServer,
    installProxy,
    rollbackProxy,
    getRetirement,
    getMigration,
    migrateApp,
    getProxyStatus,
    getApps,
    createApp,
    deployApp,
    rollbackApp,
    appAction,
    getDeployments,
    getDeployment,
    getAppEnv,
    patchAppEnv,
    getAppLogs,
    streamDeployment,
    setAppSource,
    setBuildPolicy,
    setRegistry,
    previewBuild,
    buildDeployApp,
    createDeployKey,
    setBuildSettings,
    setBuildCheckout,
    getGithubAppStatus,
    updateGithubApp,
  };
});

import { CloudPage } from './CloudPage';
import type { CloudApp } from '../types/cloud';

const serverId = '11111111-1111-4111-8111-111111111111';

const server: CloudServer = {
  id: serverId,
  name: 'arc-lab-1',
  role: 'target',
  transport: 'ssh',
  status: 'online',
  dockerVersion: '28.3.0',
  panel: 'coolify',
  swarmActive: false,
  lastSeenAt: '2026-10-05T12:00:00.000Z',
  lastError: null,
  fingerprint: 'SHA256:abc123',
  proxyState: 'not_installed',
  proxyVersion: null,
  acceptBuilds: false,
  buildPriority: 0,
  maxParallelBuilds: 1,
};

function LocationProbe() {
  const location = useLocation();
  return <div data-testid="location">{location.search}</div>;
}

function renderPage(path = '/cloud') {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <LocationProbe />
      <CloudPage />
    </MemoryRouter>,
  );
}

describe('CloudPage', () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('keeps the selected server, filters and time range in an app link, including a partial outage', async () => {
    getServers.mockResolvedValue([server]);
    getContainers.mockResolvedValue([]);
    getFleet.mockResolvedValueOnce({
      servers: [{ id: serverId, metricsServerId: 'm', observerServerId: 'o', workloads: [],
        apps: [{ id:'a', name:'api', workload:'arc:a', latestStatus:'failed', metrics:null, observer:{errors:0} }] }],
      metricsServers: null, observerServers: [{id:'o', name:'host', status:'online', lastSeenAt:new Date().toISOString()}],
      metricsAvailable:false, observerAvailable:true,
    });
    const view = renderPage('/cloud?server=' + serverId + '&filter=api&window=7d');
    const link = await screen.findByRole('link', { name: 'Logs for api' });
    const href = new URLSearchParams(link.getAttribute('href')!.split('?')[1]);
    expect(Object.fromEntries(href)).toMatchObject({server:serverId,filter:'api',window:'7d',tab:'apps',app:'a',section:'logs'});
    expect(screen.getByText(/Metrics · Unavailable/)).toBeInTheDocument();
    expect(screen.getAllByText(/0 errors/).length).toBeGreaterThan(0);
    const signal = getFleet.mock.calls.at(-1)![1] as AbortSignal;
    view.unmount();
    expect(signal.aborted).toBe(true);
  });

  it('lists servers with status, fingerprint, and panel badge', async () => {
    getServers.mockResolvedValue([server]);

    renderPage();

    expect(await screen.findByText('arc-lab-1')).toBeInTheDocument();
    expect(screen.getByText('SSH')).toBeInTheDocument();
    expect(screen.getByText('Online')).toBeInTheDocument();
    expect(screen.getByText('28.3.0')).toBeInTheDocument();
    expect(screen.getByText('SHA256:abc123')).toBeInTheDocument();
    expect(screen.getByText('Coolify')).toBeInTheDocument();
  });

  it('shows containers after clicking a server name', async () => {
    getServers.mockResolvedValue([server]);
    getContainers.mockResolvedValue([
      {
        id: 'c1',
        name: 'web',
        image: 'nginx:1',
        state: 'running',
        status: 'Up 2 hours',
        labels: {},
      },
    ]);

    const user = userEvent.setup();
    renderPage();
    await screen.findByText('arc-lab-1');

    await user.click(screen.getByRole('button', { name: 'arc-lab-1' }));

    expect(await screen.findByText('web')).toBeInTheDocument();
    expect(screen.getByText('nginx:1')).toBeInTheDocument();
    expect(getContainers).toHaveBeenCalledWith(serverId);
  });

  it('shows server cards with the same actions on phones', async () => {
    vi.stubGlobal('matchMedia', () => ({
      matches: true,
      addEventListener() {},
      removeEventListener() {},
    }));
    getServers.mockResolvedValue([server]);
    getContainers.mockResolvedValue([]);

    const user = userEvent.setup();
    renderPage();

    const card = (await screen.findByRole('heading', { name: 'arc-lab-1' })).closest('li')!;
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    expect(card).toHaveTextContent('SSH · Target · Online · Coolify · Docker 28.3.0');
    for (const name of ['Install proxy', 'Refresh', 'Panel dependencies', 'Remove']) {
      expect(within(card).getByRole('button', { name })).toBeInTheDocument();
    }

    await user.click(within(card).getByRole('button', { name: 'arc-lab-1' }));
    expect(getContainers).toHaveBeenCalledWith(serverId);
  });

  it('creates an agent server, shows the token once, then hides it on close', async () => {
    getServers.mockResolvedValue([]);
    createAgentServer.mockResolvedValue({
      server: { ...server, transport: 'agent', fingerprint: null },
      agentToken: 'act_secret_token',
    });

    const user = userEvent.setup();
    renderPage();
    await screen.findByText(/No servers yet/);

    await user.click(screen.getByRole('button', { name: 'Add server' }));
    expect(screen.getByRole('group', { name: 'Connection type' })).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'SSH' })).toBeChecked();
    await user.click(screen.getByRole('radio', { name: 'Agent' }));
    expect(screen.getByRole('radio', { name: 'Agent' })).toBeChecked();
    await user.type(screen.getByLabelText('Server name'), 'arc-lab-2');
    await user.click(screen.getByRole('button', { name: 'Create agent token' }));

    expect(createAgentServer).toHaveBeenCalledWith({
      name: 'arc-lab-2',
      role: 'target',
    });
    expect(await screen.findByText(/act_secret_token/)).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Copy install command' }),
    ).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Close' }));

    await waitFor(() => {
      expect(screen.queryByText(/act_secret_token/)).not.toBeInTheDocument();
    });
    expect(screen.getByText('arc-lab-1')).toBeInTheDocument();
  });

  it('marks build machines when the toggle is set', async () => {
    getServers.mockResolvedValue([]);
    createAgentServer.mockResolvedValue({
      server: { ...server, transport: 'agent', role: 'build' },
      agentToken: 'act_x',
    });

    const user = userEvent.setup();
    renderPage();
    await screen.findByText(/No servers yet/);

    await user.click(screen.getByRole('button', { name: 'Add server' }));
    await user.click(screen.getByRole('radio', { name: 'Agent' }));
    await user.type(screen.getByLabelText('Server name'), 'wesley-pc');
    await user.click(screen.getByLabelText(/Build machine only/));
    await user.click(screen.getByRole('button', { name: 'Create agent token' }));

    expect(createAgentServer).toHaveBeenCalledWith({
      name: 'wesley-pc',
      role: 'build',
    });
  });

  it('clears the private key field after an SSH submit', async () => {
    getServers.mockResolvedValue([]);
    createSshServer.mockResolvedValue(server);

    const user = userEvent.setup();
    renderPage();
    await screen.findByText(/No servers yet/);

    await user.click(screen.getByRole('button', { name: 'Add server' }));
    await user.type(screen.getByLabelText('Server name'), 'arc-lab-1');
    await user.type(screen.getByLabelText('Host'), '192.168.1.10');
    const keyField = screen.getByLabelText('Private key');
    await user.type(keyField, 'KEY-MATERIAL');
    await user.click(screen.getByRole('button', { name: 'Save server' }));

    await waitFor(() => {
      expect(createSshServer).toHaveBeenCalled();
    });
    expect(createSshServer).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'arc-lab-1',
        sshHost: '192.168.1.10',
        sshPort: 22,
        sshUser: 'root',
        sshPrivateKey: 'KEY-MATERIAL',
      }),
    );
    // Dialog closed and state reset: reopening shows an empty key field.
    await user.click(screen.getByRole('button', { name: 'Add server' }));
    expect(screen.getByLabelText('Private key')).toHaveValue('');
  });

  it('requires confirmation before removing a server', async () => {
    getServers.mockResolvedValue([server]);
    removeServer.mockResolvedValue(undefined);

    const user = userEvent.setup();
    renderPage();
    await screen.findByText('arc-lab-1');

    await user.click(screen.getByRole('button', { name: 'Remove' }));
    expect(removeServer).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(removeServer).not.toHaveBeenCalled();
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    await user.click(screen.getByRole('button', { name: 'Remove' }));
    const dialog = await screen.findByRole('dialog');
    await user.click(
      within(dialog).getByRole('button', { name: 'Remove' }),
    );

    await waitFor(() => {
      expect(removeServer).toHaveBeenCalledWith(serverId);
    });
  });

  it('shows unresolved routes and blocks an unverified takeover', async () => {
    getServers.mockResolvedValue([server]);
    getContainers.mockResolvedValue([]);
    getProxyStatus.mockResolvedValue({
      state: 'not_installed', hosts: ['shop.test'],
      inspection: {
        owner: 'coolify', ok: false, detail: 'Certificate verification failed',
        routes: [{ hostname: 'shop.test', owner: 'coolify', baseline: 'tls-failed', result: 'unchecked', recovery: 'none' }],
      },
    });
    const user = userEvent.setup();
    renderPage();
    await user.click(await screen.findByRole('button', { name: 'Install proxy' }));
    expect(await screen.findByText('shop.test')).toBeInTheDocument();
    expect(getProxyStatus).toHaveBeenCalledWith(serverId, true);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByText('Certificate verification failed')).toBeInTheDocument();
  });

  it('shows the proxy column and installs after confirmation', async () => {
    getServers.mockResolvedValue([server]);
    // Install is async: POST answers 202 + `installing`, the status poll
    // then observes the terminal `running` state.
    installProxy.mockResolvedValue({
      state: 'installing',
      version: null,
      detail: 'installing arc-cloud-proxy',
      hosts: [],
    });
    getProxyStatus.mockResolvedValueOnce({
      state: 'not_installed',
      inspection: { owner: 'coolify', ok: true, routes: [] },
      hosts: ['app.coolify.test'],
    }).mockResolvedValue({
      state: 'running',
      version: '3.5.0',
      inspection: { owner: 'arc', ok: true, routes: [] },
      detail: 'arc-cloud-proxy running',
      hosts: ['app.coolify.test'],
    });

    const user = userEvent.setup();
    renderPage();
    await screen.findByText('arc-lab-1');

    expect(screen.getByText('Not installed')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Install proxy' }));
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Install' }));

    await waitFor(() => {
      expect(installProxy).toHaveBeenCalledWith(serverId);
    });
    expect(await screen.findByText('Installing…')).toBeInTheDocument();
    expect(
      await screen.findByText(/Running 3\.5\.0/, undefined, { timeout: 5000 }),
    ).toBeInTheDocument();
    expect(
      await screen.findByRole('button', { name: 'Roll back proxy' }),
    ).toBeInTheDocument();
  });

  it('rolls back a running proxy after confirmation', async () => {
    getServers.mockResolvedValue([
      { ...server, proxyState: 'running', proxyVersion: '3.5.0' },
    ]);
    rollbackProxy.mockResolvedValue({
      state: 'restoring',
      version: null,
      detail: 'restoring the previous proxy',
      hosts: [],
    });
    getProxyStatus.mockResolvedValueOnce({
      state: 'running',
      inspection: { owner: 'arc', ok: true, routes: [] },
      hosts: ['app.coolify.test'],
    }).mockResolvedValue({
      state: 'not_installed',
      version: null,
      inspection: { owner: 'coolify', ok: true, routes: [] },
      detail: 'restored stop:coolify-proxy',
      hosts: ['app.coolify.test'],
    });

    const user = userEvent.setup();
    renderPage();
    await screen.findByText('arc-lab-1');

    await user.click(screen.getByRole('button', { name: 'Roll back proxy' }));
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Roll back' }));

    await waitFor(() => {
      expect(rollbackProxy).toHaveBeenCalledWith(serverId);
    });
    expect(
      await screen.findByText('Not installed', undefined, { timeout: 5000 }),
    ).toBeInTheDocument();
  });

  it('shows panel-only workloads and recovery blockers without offering a wipe', async () => {
    getServers.mockResolvedValue([server]);
    getRetirement.mockResolvedValue({
      pending: ['worker · send-mail'],
      blockers: ['Rehearse panel restart.'],
      canRemove: false,
    });
    const user = userEvent.setup();
    renderPage();
    await user.click(await screen.findByRole('button', { name: 'Panel dependencies' }));
    expect(getRetirement).toHaveBeenCalledWith(serverId);
    expect(await screen.findByText('worker · send-mail')).toBeInTheDocument();
    expect(screen.getByText('Rehearse panel restart.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Remove Coolify' })).toBeNull();
  });

  it('does not offer the Coolify wipe on a panel-less server', async () => {
    getServers.mockResolvedValue([{ ...server, panel: 'none' }]);

    renderPage();
    await screen.findByText('arc-lab-1');

    expect(
      screen.queryByRole('button', { name: 'Remove Coolify' }),
    ).not.toBeInTheDocument();
  });

  it('names the real cause when a refresh fails instead of a generic outage', async () => {
    getServers.mockResolvedValue([server]);
    refreshServer.mockRejectedValue(new Error('unreachable: ssh auth refused'));

    const user = userEvent.setup();
    renderPage();
    await screen.findByText('arc-lab-1');

    await user.click(screen.getByRole('button', { name: 'Refresh' }));

    expect(
      await screen.findByText('unreachable: ssh auth refused'),
    ).toBeInTheDocument();
  });

  it('shows the refusal message and never offers proxy actions on build machines', async () => {
    getServers.mockResolvedValue([{ ...server, role: 'build' }]);

    renderPage();
    await screen.findByText('arc-lab-1');

    expect(screen.queryByRole('button', { name: 'Install proxy' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Roll back proxy' })).toBeNull();
  });

  it('shows the stored last error on the row and the real containers failure', async () => {
    const failing = {
      ...server,
      status: 'offline' as const,
      lastError: 'unreachable: ssh auth refused',
    };
    getServers.mockResolvedValue([failing]);
    getContainers.mockRejectedValue(new Error('unreachable: ssh auth refused'));

    const user = userEvent.setup();
    renderPage();
    await screen.findByText('arc-lab-1');

    // The row itself names the cause next to the Offline badge.
    expect(screen.getByText('unreachable: ssh auth refused')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'arc-lab-1' }));

    // The containers section ends in an error state, never a spinner.
    expect(
      await screen.findByText(/Could not load containers/),
    ).toBeInTheDocument();
    expect(screen.queryByText('Loading containers...')).toBeNull();
  });

  it('falls back to the catalog load message when the Cloud API is generic', async () => {
    getServers.mockRejectedValue(new Error('Internal Server Error'));

    renderPage();

    expect(
      await screen.findByText(
        "Couldn't load servers. Check your connection and try again.",
      ),
    ).toBeInTheDocument();
  });

  it('edits build settings on a selected build machine', async () => {
    const build = {
      ...server,
      role: 'build' as const,
      acceptBuilds: true,
      buildPriority: 10,
      maxParallelBuilds: 2,
    };
    getServers.mockResolvedValue([build]);
    getContainers.mockResolvedValue([]);
    setBuildSettings.mockResolvedValue({});

    const user = userEvent.setup();
    renderPage();
    await screen.findByText('arc-lab-1');
    await user.click(screen.getByRole('button', { name: 'arc-lab-1' }));

    expect(
      await screen.findByText(`Build settings — ${build.name}`),
    ).toBeInTheDocument();
    const parallel = screen.getByLabelText(/Max parallel builds/);
    await user.clear(parallel);
    await user.type(parallel, '4');
    await user.click(
      screen.getByRole('button', { name: 'Save build settings' }),
    );

    await waitFor(() => {
      expect(setBuildSettings).toHaveBeenCalledWith(build.id, {
        acceptBuilds: true,
        buildPriority: 10,
        maxParallelBuilds: 4,
      });
    });
  });

  it('shows visible loading text while servers load', async () => {
    let resolveServers!: (value: CloudServer[]) => void;
    getServers.mockReturnValue(
      new Promise((resolve) => {
        resolveServers = resolve;
      }),
    );

    renderPage();

    const loading = screen.getByText('Loading servers...');
    expect(loading).toHaveClass('status-message');
    expect(loading).not.toHaveClass('sr-only');

    resolveServers([]);
    expect(await screen.findByText(/No servers yet/)).toBeInTheDocument();
  });

  it('surfaces add-server failures in ErrorAlert', async () => {
    getServers.mockResolvedValue([]);
    createSshServer.mockRejectedValue(
      new Error('host key fingerprint mismatch'),
    );

    const user = userEvent.setup();
    renderPage();
    await screen.findByText(/No servers yet/);

    await user.click(screen.getByRole('button', { name: 'Add server' }));
    await user.type(screen.getByLabelText('Server name'), 'arc-lab-1');
    await user.type(screen.getByLabelText('Host'), '192.168.1.10');
    await user.type(screen.getByLabelText('Private key'), 'KEY-MATERIAL');
    await user.click(screen.getByRole('button', { name: 'Save server' }));

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('host key fingerprint mismatch');
  });

  it('surfaces GitHub App failures in ErrorAlert', async () => {
    getServers.mockResolvedValue([server]);
    getGithubAppStatus.mockRejectedValue(
      new Error('GitHub App is not configured.'),
    );

    const user = userEvent.setup();
    renderPage();
    await screen.findByText('arc-lab-1');
    await user.click(screen.getByRole('button', { name: 'GitHub App' }));

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('GitHub App is not configured.');
  });

  it('shows GitHub App status in the config dialog', async () => {
    getServers.mockResolvedValue([server]);
    getGithubAppStatus.mockResolvedValue({
      configured: true,
      appId: '42',
      clientId: 'Iv1.abc',
      installationId: '77',
      hasWebhookSecret: true,
    });

    const user = userEvent.setup();
    renderPage();
    await screen.findByText('arc-lab-1');
    await user.click(screen.getByRole('button', { name: 'GitHub App' }));

    expect(await screen.findByText(/app 42/)).toBeInTheDocument();
    expect(screen.getByLabelText('App ID')).toHaveValue('42');
    expect(screen.getByLabelText('Client ID')).toHaveValue('Iv1.abc');
  });
});

describe('CloudPage apps tab', () => {
  const app: CloudApp = {
    id: '22222222-2222-4222-8222-222222222222',
    name: 'whoami',
    serverId,
    source: 'image',
    image: 'traefik/whoami:v1.10',
    port: 80,
    healthPath: '/',
    domains: ['app.arc.test'],
    status: 'running',
    currentDeploymentId: '33333333-3333-4333-8333-333333333333',
    createdAt: '2026-10-05T12:00:00.000Z',
    gitProvider: null,
    repo: null,
    branch: 'main',
    dockerfile: 'Dockerfile',
    context: '.',
    autoDeploy: false,
    registry: 'ghcr',
    registryRepo: null,
    registryUser: null,
    buildPolicy: 'local_preferred',
    allowedBuildServers: [],
    deployKeyPub: null,
  };

  afterEach(() => {
    cleanup();
  });

  async function openAppsTab() {
    const user = userEvent.setup();
    renderPage();
    await screen.findByRole('tab', { name: 'Apps' });
    await user.click(screen.getByRole('tab', { name: 'Apps' }));
    return user;
  }

  it('reopens a live handoff and confirms recovery before changing ownership', async () => {
    const imported = { ...app, importSource: 'coolify', importState: null };
    getServers.mockResolvedValue([server]);
    getApps.mockResolvedValue([imported]);
    getMigration.mockResolvedValue({
      phase: 'active', writeOwner: 'arc', preview: 'stage.example.org', production: 'app.example.org',
    });
    migrateApp.mockResolvedValue({
      phase: 'recovered', writeOwner: 'panel', preview: 'stage.example.org', production: 'app.example.org',
    });
    const user = userEvent.setup();
    renderPage(`/cloud?tab=apps&app=${app.id}`);
    const undo = await screen.findByRole('button', { name: 'Undo handoff' });
    expect(screen.getByDisplayValue('stage.example.org')).toHaveAttribute('readonly');
    await user.click(undo);
    expect(migrateApp).not.toHaveBeenCalled();
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Restore panel' }));
    expect(migrateApp).toHaveBeenCalledWith(imported, 'undo', undefined);
    expect(await screen.findByText('recovered')).toBeInTheDocument();
  });

  it('opens the Apps section from ?tab=apps', async () => {
    getServers.mockResolvedValue([server]);
    getApps.mockResolvedValue([app]);

    renderPage('/cloud?tab=apps');

    expect(await screen.findByRole('tab', { name: 'Apps' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    expect(await screen.findByText('whoami')).toBeInTheDocument();
    expect(screen.getByTestId('location').textContent).toContain('tab=apps');
  });

  it('ignores a late search from a previous window and preserves the line cursor', async () => {
    const data = {
      servers:[{id:serverId, observerServerId:'obs', workloads:[], apps:[{...app, workload:'arc:' + app.id, observer:{errors:0}}]}],
      observerServers:[{id:'obs', name:'lab', status:'online', lastSeenAt:new Date().toISOString()}],
      observerAvailable:true, metricsAvailable:true,
    };
    getFleet.mockResolvedValueOnce(data).mockResolvedValueOnce(data);
    getServers.mockResolvedValue([server]);
    getApps.mockResolvedValue([app]);
    const ts = new Date().toISOString();
    let finish!: (value: unknown) => void;
    searchLogs.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }))
      .mockResolvedValueOnce({lines:[{ts, message:'current line', lineId:'20'}],hasMore:true})
      .mockResolvedValueOnce({lines:[{ts, message:'older line', lineId:'19'}],hasMore:false});
    const user = userEvent.setup();
    renderPage('/cloud?tab=apps&app=' + app.id + '&section=logs');
    await waitFor(() => expect(searchLogs).toHaveBeenCalled());
    const first = searchLogs.mock.calls.at(-1)!;
    expect(first[0]).toMatchObject({server:'obs',workload:'arc:' + app.id});
    await user.click(screen.getByText('Last hour'));
    await screen.findByText(/current line/);
    finish({lines:[{ts,message:'old window'}],hasMore:false});
    expect(first[1].aborted).toBe(true);
    await user.click(screen.getByRole('button',{name:'Load older lines'}));
    expect(searchLogs.mock.calls.at(-1)![0]).toMatchObject({beforeMs:Date.parse(ts),beforeId:'20'});
    expect(await screen.findByLabelText('Runtime output')).toHaveTextContent(/older line.*current line/);
    expect(screen.queryByText(/old window/)).not.toBeInTheDocument();
  });

  it('opens app logs from the URL without clicking', async () => {
    getServers.mockResolvedValue([server]);
    getApps.mockResolvedValue([app]);
    getAppLogs.mockResolvedValue({ lines: 'whoami started' });

    renderPage(
      `/cloud?tab=apps&app=${app.id}&section=logs`,
    );

    expect(await screen.findByLabelText('Container logs')).toHaveTextContent(
      'whoami started',
    );
    expect(screen.getByRole('tab', { name: 'Logs' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    expect(screen.getByTestId('location').textContent).toContain(`app=${app.id}`);
    expect(screen.getByTestId('location').textContent).toContain('section=logs');
  });

  it('writes tab, app, and section into the URL and clears them on close', async () => {
    getServers.mockResolvedValue([server]);
    getApps.mockResolvedValue([app]);
    getAppLogs.mockResolvedValue({ lines: 'whoami started' });

    const user = userEvent.setup();
    renderPage();
    await user.click(await screen.findByRole('tab', { name: 'Apps' }));
    await waitFor(() => {
      expect(screen.getByTestId('location').textContent).toContain('tab=apps');
    });

    await user.click(await screen.findByRole('button', { name: 'whoami' }));
    await waitFor(() => {
      expect(screen.getByTestId('location').textContent).toContain(`app=${app.id}`);
    });

    await user.click(screen.getByRole('tab', { name: 'Logs' }));
    await waitFor(() => {
      expect(screen.getByTestId('location').textContent).toContain('section=logs');
    });
    expect(await screen.findByLabelText('Container logs')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'whoami' }));
    await waitFor(() => {
      expect(screen.getByTestId('location').textContent).not.toContain('app=');
      expect(screen.getByTestId('location').textContent).not.toContain('section=');
    });
    expect(screen.queryByLabelText('Container logs')).not.toBeInTheDocument();
  });

  it('shows visible loading text while applications load', async () => {
    let resolveApps!: (value: CloudApp[]) => void;
    getServers.mockResolvedValue([server]);
    getApps.mockReturnValue(
      new Promise((resolve) => {
        resolveApps = resolve;
      }),
    );

    const user = userEvent.setup();
    renderPage();
    await screen.findByRole('tab', { name: 'Apps' });
    await user.click(screen.getByRole('tab', { name: 'Apps' }));

    const loading = screen.getByText('Loading applications...');
    expect(loading).toHaveClass('status-message');
    expect(loading).not.toHaveClass('sr-only');

    resolveApps([]);
    expect(await screen.findByText(/No applications yet/)).toBeInTheDocument();
  });

  it('lists apps with status and domain', async () => {
    getServers.mockResolvedValue([server]);
    getApps.mockResolvedValue([app]);

    await openAppsTab();

    expect(await screen.findByText('whoami')).toBeInTheDocument();
    expect(screen.getByText('traefik/whoami:v1.10')).toBeInTheDocument();
    expect(screen.getByText('app.arc.test')).toBeInTheDocument();
    expect(screen.getByText('Running')).toBeInTheDocument();
  });

  it('creates a Git app once without an image or an implicit launch', async () => {
    getServers.mockResolvedValue([server]);
    getApps.mockResolvedValue([]);
    createApp.mockResolvedValue(app);
    createApp.mockClear();
    buildDeployApp.mockClear();
    const user = await openAppsTab();
    await screen.findByText(/No applications yet/);
    await user.click(screen.getByRole('button', { name: 'New app' }));
    await user.type(screen.getByRole('textbox', { name: 'Image' }), 'unused');
    await user.click(screen.getByText('Git'));
    await user.type(screen.getByLabelText('App name'), 'demo');
    await user.type(screen.getByLabelText('Repository'), 'org/demo');
    await user.type(screen.getByLabelText('Registry repository'), 'ghcr.io/org/demo');
    await user.click(screen.getByRole('button', { name: 'Create app' }));
    expect(createApp).toHaveBeenCalledTimes(1);
    const input = createApp.mock.calls[0][0];
    expect(input).toMatchObject({ source: 'image', gitProvider: 'public', repo: 'org/demo',
      branch: 'main', context: '.', buildMode: 'auto', registryRepo: 'ghcr.io/org/demo' });
    expect(input).not.toHaveProperty('image');
    expect(input).not.toHaveProperty('composeYaml');
    expect(buildDeployApp).not.toHaveBeenCalled();
  });

  it('creates an image app and never offers build machines as targets', async () => {
    getServers.mockResolvedValue([
      server,
      { ...server, id: '44444444-4444-4444-8444-444444444444', name: 'wesley-pc', role: 'build' },
    ]);
    getApps.mockResolvedValue([]);
    createApp.mockResolvedValue(app);

    const user = await openAppsTab();
    await screen.findByText(/No applications yet/);
    await user.click(screen.getByRole('button', { name: 'New app' }));

    await user.click(screen.getByRole('combobox', { name: 'Server' }));
    expect(screen.getByRole('option', { name: 'arc-lab-1' })).toBeInTheDocument();
    expect(screen.queryByRole('option', { name: 'wesley-pc' })).toBeNull();
    await user.click(screen.getByRole('option', { name: 'arc-lab-1' }));

    await user.type(screen.getByLabelText('App name'), 'whoami');
    await user.type(screen.getByRole('textbox', { name: 'Image' }), 'traefik/whoami:v1.10');
    await user.type(screen.getByLabelText(/Domains/), 'app.arc.test');
    await user.click(screen.getByRole('button', { name: 'Create app' }));

    await waitFor(() => {
      expect(createApp).toHaveBeenCalledWith(
        expect.objectContaining({
          name: 'whoami',
          serverId,
          source: 'image',
          image: 'traefik/whoami:v1.10',
          domains: ['app.arc.test'],
        }),
      );
    });
  });

  it('deploys and streams the deployment log', async () => {
    getServers.mockResolvedValue([server]);
    getApps.mockResolvedValue([app]);
    deployApp.mockResolvedValue({ deploymentId: 'dep-1' });
    getDeployments.mockResolvedValue([
      {
        id: 'dep-1',
        appId: app.id,
        imageRef: 'traefik/whoami:v1.10',
        status: 'running',
        trigger: 'ui',
        actor: 'u1',
        startedAt: '2026-10-05T12:00:00.000Z',
        finishedAt: null,
        commitSha: null,
        builtOnServerId: null,
        builtOnName: null,
        buildSeconds: null,
        pushSeconds: null,
      },
    ]);

    const user = await openAppsTab();
    await user.click(await screen.findByRole('button', { name: 'whoami' }));
    await user.click(screen.getByRole('button', { name: 'Deploy' }));

    await waitFor(() => {
      expect(deployApp).toHaveBeenCalledWith(app.id, undefined);
    });
    expect(streamDeployment).toHaveBeenCalledWith(
      'dep-1',
      expect.any(Function),
      expect.any(Function),
      expect.any(Function),
    );
    // Image ref shows both in the app row and the deployment row.
    expect(
      (await screen.findAllByText('traefik/whoami:v1.10')).length,
    ).toBeGreaterThanOrEqual(2);
    expect(screen.getByLabelText('Deployment log')).toBeInTheDocument();
  });

  it('saves only reviewed changes and never reveals untouched keys', async () => {
    getServers.mockResolvedValue([server]);
    getApps.mockResolvedValue([app]);
    getAppEnv.mockResolvedValue({ env: { A: '••••', OLD: '••••' }, revision: 'first' });
    patchAppEnv.mockResolvedValue({ keys: ['A', 'B', 'C'], revision: 'next' });
    const user = await openAppsTab();
    await user.click(await screen.findByRole('button', { name: 'whoami' }));
    await user.click(screen.getByRole('tab', { name: 'Environment' }));
    await user.click(await screen.findByRole('button', { name: 'Edit' }));
    const paste = screen.getByRole('textbox', { name: 'Paste variables' });
    await user.click(paste);
    await user.paste('# comment\r\nexport B="a=$x#"\r\nC=\r\n');
    await user.click(screen.getByRole('button', { name: 'Remove OLD' }));
    expect(screen.getByText(/Add B, C/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Save environment' }));
    expect(patchAppEnv).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Remove variables' }));
    expect(patchAppEnv).toHaveBeenCalledWith(app.id, {
      revision: 'first', set: { B: 'a=$x#', C: '' }, unset: ['OLD'],
    });
    expect(getAppEnv).not.toHaveBeenCalledWith(app.id, true);
    expect(await screen.findByText(/next deploy/i)).toBeInTheDocument();
    expect(screen.getByText('A')).toBeInTheDocument();
    expect(screen.queryByText('OLD')).toBeNull();
  });

  it('clears drafts on tab exit and app switch', async () => {
    patchAppEnv.mockClear();
    getServers.mockResolvedValue([server]);
    getApps.mockResolvedValue([app, { ...app, name: 'second', id: 'app-two' }]);
    getAppEnv.mockResolvedValue({ env: { A: '••••' }, revision: 'v1' });
    const user = await openAppsTab();
    await user.click(await screen.findByRole('button', { name: 'whoami' }));
    await user.click(screen.getByRole('tab', { name: 'Environment' }));
    await user.click(await screen.findByRole('button', { name: 'Edit' }));
    await user.type(screen.getByLabelText('Paste variables'), 'B=example');
    await user.click(screen.getByRole('button', { name: 'second' }));
    expect(screen.queryByLabelText('Paste variables')).toBeNull();
    await user.click(await screen.findByRole('button', { name: 'Edit' }));
    expect(screen.getByLabelText('Paste variables')).toHaveValue('');
    await user.type(screen.getByLabelText('Paste variables'), 'C=example');
    await user.click(screen.getByRole('tab', { name: 'Source' }));
    await user.click(screen.getByRole('tab', { name: 'Environment' }));
    expect(await screen.findByRole('button', { name: 'Edit' })).toBeInTheDocument();
    expect(patchAppEnv).not.toHaveBeenCalled();
  });

  it('rejects invalid lines and keeps edits for review on a conflict', async () => {
    getServers.mockResolvedValue([server]);
    getApps.mockResolvedValue([app]);
    getAppEnv.mockResolvedValueOnce({ env: { A: '••••' }, revision: 'old' })
      .mockResolvedValueOnce({ env: { A: '••••', B: '••••' }, revision: 'fresh' });
    patchAppEnv.mockReset().mockRejectedValueOnce({ status: 409 })
      .mockResolvedValueOnce({ keys: ['A', 'B'], revision: 'saved' });
    const user = await openAppsTab();
    await user.click(await screen.findByRole('button', { name: 'whoami' }));
    await user.click(screen.getByRole('tab', { name: 'Environment' }));
    await user.click(await screen.findByRole('button', { name: 'Change A' }));
    const save = screen.getByRole('button', { name: 'Save environment' });
    expect(save).toBeDisabled();
    await user.type(screen.getByLabelText('New value for A'), 'local');
    const paste = screen.getByLabelText('Paste variables');
    for (const invalid of ['B=one\nB=two', '# Comment\nA=more', '# Comment\nB="open\nend"', '# Comment\n9=bad']) {
      await user.click(paste);
      await user.paste(invalid);
      expect(screen.getByText(/Line 2\./)).toBeInTheDocument();
      expect(save).toBeDisabled();
      await user.clear(paste);
    }
    await user.click(save);
    expect(save).toBeDisabled();
    await user.click(await screen.findByRole('button', { name: 'Reload and review' }));
    expect(await screen.findByText('B')).toBeInTheDocument();
    expect(screen.getByLabelText('New value for A')).toHaveValue('local');
    await user.click(save);
    expect(patchAppEnv).toHaveBeenLastCalledWith(app.id, {
      revision: 'fresh', set: { A: 'local' }, unset: [],
    });
  });

  it('masks env values and reveals them only on request', async () => {
    getServers.mockResolvedValue([server]);
    getApps.mockResolvedValue([app]);
    getAppEnv
      .mockResolvedValueOnce({ env: { SECRET: '••••••••' }, revision: 'v1' })
      .mockResolvedValueOnce({ env: { SECRET: 'real-value' }, revision: 'v1' });

    const user = await openAppsTab();
    await user.click(await screen.findByRole('button', { name: 'whoami' }));
    await user.click(screen.getByRole('tab', { name: 'Environment' }));

    expect(await screen.findByText('SECRET')).toBeInTheDocument();
    expect(screen.getByText('••••••••')).toBeInTheDocument();
    expect(getAppEnv).toHaveBeenCalledWith(app.id);

    await user.click(screen.getByRole('button', { name: 'Reveal values' }));
    expect(getAppEnv).toHaveBeenCalledWith(app.id, true);
    expect(await screen.findByText('real-value')).toBeInTheDocument();
  });

  it('stops the app after the Stop action', async () => {
    getServers.mockResolvedValue([server]);
    getApps.mockResolvedValue([app]);
    appAction.mockResolvedValue({ status: 'stopped' });

    const user = await openAppsTab();
    await user.click(await screen.findByRole('button', { name: 'whoami' }));
    await user.click(screen.getByRole('button', { name: 'Stop' }));

    await waitFor(() => {
      expect(appAction).toHaveBeenCalledWith(app.id, 'stop');
    });
  });

  it('configures a git source on the Source tab', async () => {
    getServers.mockResolvedValue([server]);
    getApps.mockResolvedValue([app]);
    setAppSource.mockResolvedValue({
      ...app,
      gitProvider: 'public',
      repo: 'owner/repo',
    });

    const user = await openAppsTab();
    await user.click(await screen.findByRole('button', { name: 'whoami' }));
    await user.click(screen.getByRole('tab', { name: 'Source' }));

    await user.click(screen.getByRole('combobox', { name: 'Git provider' }));
    await user.click(screen.getByRole('option', { name: 'Public repository' }));
    await user.type(screen.getByLabelText('Repository'), 'owner/repo');
    await user.click(screen.getByRole('button', { name: 'Save source' }));

    await waitFor(() => {
      expect(setAppSource).toHaveBeenCalledWith(
        app.id,
        expect.objectContaining({
          gitProvider: 'public',
          repo: 'owner/repo',
        }),
      );
    });
  });

  it('builds and deploys a git app from the Overview tab', async () => {
    const gitApp: CloudApp = {
      ...app,
      gitProvider: 'public',
      repo: 'owner/repo',
      buildPolicy: 'local_preferred',
    };
    getServers.mockResolvedValue([server]);
    getApps.mockResolvedValue([gitApp]);
    previewBuild.mockResolvedValue({ previewKey: 'checked-source', revision: 'a'.repeat(40), plan: 'Node / Buildpacks / npm start', builder: 'lab' });
    buildDeployApp.mockResolvedValue({ deploymentId: 'dep-9' });
    getDeployments.mockResolvedValue([]);

    const user = await openAppsTab();
    await user.click(await screen.findByRole('button', { name: 'whoami' }));
    await user.click(screen.getByRole('button', { name: 'Preview build' }));
    expect(await screen.findByText(/Node \/ Buildpacks/)).toBeInTheDocument();
    await user.click(
      screen.getByRole('button', { name: 'Build & deploy' }),
    );

    await waitFor(() => {
      expect(buildDeployApp).toHaveBeenCalledWith(gitApp.id, 'a'.repeat(40), undefined, 'checked-source');
    });
    expect(streamDeployment).toHaveBeenCalledWith(
      'dep-9',
      expect.any(Function),
      expect.any(Function),
      expect.any(Function),
    );
  });
});
