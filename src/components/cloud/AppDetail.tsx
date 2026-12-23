import { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ConfirmDialog, Notice, Tabs } from 'arc-frontend/react';
import { ApiError } from '../../lib/api/client';
import { userMessage, WEB_ERROR } from '../../lib/errors/messages';
import {
  appAction,
  buildDeployApp,
  previewBuild,
  confirmImport,
  createDeployKey,
  deleteApp,
  deployApp,
  getAppLogs,
  getAppStats,
  getDeployment,
  getDeployments,
  rollbackApp,
  setAppSource,
  setBuildCheckout,
  setBuildPolicy,
  setRegistry,
  streamDeployment,
  updateApp,
} from '../../lib/api/cloud';
import type {
  CloudApp,
  CloudAppStats,
  CloudBuildPlan,
  CloudDeployment,
  CloudGitProvider,
  CloudServer,
} from '../../types/cloud';
import { AppDetailDeployments } from './AppDetailDeployments';
import { AppDetailEnvironment } from './AppDetailEnvironment';
import { AppDetailLogs, RuntimeLogs } from './AppDetailLogs';
import { AppHistory } from './AppHistory';
import { sourceState, useFleet } from './Fleet';
import { AppDetailOverview } from './AppDetailOverview';
import { AppDetailSource } from './AppDetailSource';
import { focusAfterDelete } from '../../lib/ui/focusAfterDelete';


export type Tab = 'overview' | 'source' | 'deployments' | 'environment' | 'logs';

function readSection(value: string | null): Tab {
  if (
    value === 'source' ||
    value === 'deployments' ||
    value === 'environment' ||
    value === 'logs'
  ) {
    return value;
  }
  return 'overview';
}

interface Props {
  app: CloudApp;
  servers: CloudServer[];
  onChanged: (app: CloudApp) => void;
  onDeleted: (id: string) => void;
}

export function AppDetail({ app, servers, onChanged, onDeleted }: Props) {
  const [searchParams, setSearchParams] = useSearchParams();
  const tab = readSection(searchParams.get('section'));
  const monitor = useFleet(tab === 'logs' || tab === 'overview' || tab === 'deployments');
  const host = monitor.data?.servers.find(s => s.id === app.serverId);
  const linked = host?.apps.find(a => a.id === app.id);
  const logState = sourceState(monitor.data, host, false);
  const history = host?.observerServerId && linked?.workload && linked.observer && monitor.data?.observerAvailable
    ? { server: host.observerServerId, workload: linked.workload, period: monitor.period }
    : null;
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
          return params;
        },
        { replace: true },
      );
    },
    [setSearchParams],
  );
  const [busy, setBusy] = useState<string | null>(null);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [imageRef, setImageRef] = useState('');
  const [mode, setMode] = useState(app.buildMode ?? 'dockerfile');
  const [start, setStart] = useState(app.startCommand ?? '');
  const [uploadId, setUploadId] = useState<string>();
  const [plan, setPlan] = useState<CloudBuildPlan | null>(null);
  const previewGeneration = useRef(0);
  const allowedBuilders = app.allowedBuildServers.join(',');
  const [gitRef, setGitRef] = useState('');

  // Source tab — git, registry, build policy, deploy key, checkouts.
  const [gitProvider, setGitProvider] = useState(app.gitProvider ?? '');
  const [repo, setRepo] = useState(app.repo ?? '');
  const [branch, setBranch] = useState(app.branch);
  const [dockerfile, setDockerfile] = useState(app.dockerfile);
  const [context, setContext] = useState(app.context);
  const [autoDeploy, setAutoDeploy] = useState(app.autoDeploy);
  const [registryRepo, setRegistryRepo] = useState(app.registryRepo ?? '');
  const [registryUser, setRegistryUser] = useState(app.registryUser ?? '');
  const [registryPass, setRegistryPass] = useState('');
  const [buildPolicy, setPolicy] = useState(app.buildPolicy);
  const [allowed, setAllowed] = useState<string[]>(app.allowedBuildServers);
  const [checkoutPaths, setCheckoutPaths] = useState<Record<string, string>>({});
  const [newKey, setNewKey] = useState<string | null>(null);

  // Deployments tab.
  const [deployments, setDeployments] = useState<CloudDeployment[]>([]);
  const [openLog, setOpenLog] = useState<string | null>(null);
  const [logText, setLogText] = useState('');
  const logTicket = useRef(0);
  const release = deployments.find(d => d.id === openLog);
  const nextRelease = release && deployments.filter(d =>
    ['healthy','rolled_back'].includes(d.status) && d.startedAt > release.startedAt)
    .sort((a,b) => a.startedAt.localeCompare(b.startedAt))[0];
  const [liveLines, setLiveLines] = useState<string[]>([]);
  const [liveStatus, setLiveStatus] = useState<string | null>(null);
  const streamClose = useRef<(() => void) | null>(null);
  const liveDep = useRef<string | null>(null);

  // Logs tab.
  const [tail, setTail] = useState(200);
  const [appLogLines, setAppLogLines] = useState<string[] | null>(null);
  const [logsLoading, setLogsLoading] = useState(false);
  const tailTicket = useRef(0);

  // Overview tab — one-shot CPU/memory sample.
  const [stats, setStats] = useState<CloudAppStats | null>(null);

  const server = servers.find((s) => s.id === app.serverId);
  const buildMachines = servers.filter((s) => s.role === 'build');
  const isDraft = app.importState === 'draft';

  const loadDeployments = useCallback(async () => {
    try {
      setDeployments((await getDeployments(app.id)) ?? []);
      setError(null);
    } catch (err) {
      setError(userMessage(err, WEB_ERROR.LOAD, { thing: 'this app' }));
    }
  }, [app.id]);

  const loadAppLogs = useCallback(async () => {
    const ticket = ++tailTicket.current;
    setLogsLoading(true);
    setAppLogLines(null);
    try {
      const data = await getAppLogs(app.id, tail);
      if (ticket !== tailTicket.current) return;
      const { lines } = data;
      setAppLogLines(Array.isArray(lines) ? lines : lines ? lines.split(/\r?\n/) : []);
      setError(null);
    } catch (err) {
      if (ticket !== tailTicket.current) return;
      setAppLogLines([]);
      setError(userMessage(err, WEB_ERROR.LOAD, { thing: 'this app' }));
    } finally {
      if (ticket === tailTicket.current) setLogsLoading(false);
    }
  }, [app.id, tail]);

  // Stats failures stay inside the row — a stopped/offline server is a
  // normal state, not a page error.
  const loadStats = useCallback(async () => {
    try {
      setStats(await getAppStats(app.id));
    } catch {
      setStats({ running: false, detail: 'stats unavailable' });
    }
  }, [app.id]);

  useEffect(() => {
    if (tab === 'deployments' || tab === 'overview') void loadDeployments();
    if (tab === 'logs' && !history && monitor.data !== undefined && (app.source !== 'compose' || linked?.workload)) void loadAppLogs();
    if (tab === 'overview' && !isDraft) void loadStats();
  }, [tab, isDraft, loadDeployments, loadAppLogs, loadStats, Boolean(history), monitor.data === undefined, app.source, linked?.workload]);

  // Follow one deployment live until it reaches a terminal status.
  useEffect(() => {
    return () => {
      streamClose.current?.();
      streamClose.current = null;
    };
  }, [app.id]);

  function watchDeployment(deploymentId: string) {
    streamClose.current?.();
    logTicket.current++;
    setLogText('');
    liveDep.current = deploymentId;
    setLiveLines([]);
    setLiveStatus(null);
    setOpenLog(deploymentId);
    streamClose.current = streamDeployment(
      deploymentId,
      (line) => { if (liveDep.current === deploymentId) setLiveLines((lines) => [...lines, line]); },
      (status) => {
        if (liveDep.current !== deploymentId) return;
        setLiveStatus(status);
        void loadDeployments();
      },
      () => { if (liveDep.current === deploymentId) setLiveStatus('stream error'); },
    );
  }

  useEffect(() => {
    const running = deployments.find((d) => d.appId === app.id && (d.status === 'queued' || d.status === 'running'));
    if (tab === 'deployments' && running && !liveDep.current) watchDeployment(running.id);
  }, [app.id, tab, deployments]);

  async function refreshApp() {
    setBusy('refresh');
    try {
      const next = await updateApp(app.id, {});
      onChanged(next);
      void loadStats();
    } catch {
      // Best-effort refresh — status errors surface on the next poll.
    } finally {
      setBusy(null);
    }
  }

  useEffect(() => {
    previewGeneration.current++;
    setPlan(null);
  }, [app.id, app.serverId, app.archiveId, app.repo, app.branch, app.context, app.dockerfile,
    app.buildMode, app.registry, app.registryRepo, app.startCommand, app.gitProvider,
    app.buildPolicy, allowedBuilders, gitRef]);

  async function handleDeploy() {
    if ((app.gitProvider || app.archiveId) && !plan) {
      setBusy('preview');
      setError(null);
      const generation = previewGeneration.current;
      try {
        const next = await previewBuild(app.id, gitRef.trim() || undefined);
        if (generation === previewGeneration.current) setPlan(next);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Check the source settings and retry.');
      } finally {
        setBusy(null);
      }
      return;
    }
    setBusy('deploy');
    setError(null);
    try {
      const { deploymentId } = app.gitProvider || app.archiveId
        ? await buildDeployApp(
            app.id,
            app.gitProvider ? plan?.revision : undefined,
            app.archiveId ?? undefined,
            plan?.previewKey,
          )
        : await deployApp(
            app.id,
            app.source === 'image' && imageRef.trim()
              ? imageRef.trim()
              : undefined,
          );
      patchParams({ section: 'deployments' });
      void loadDeployments();
      watchDeployment(deploymentId);
      onChanged({ ...app, status: 'deploying' });
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        setPlan(null);
        setError(err.message);
      } else {
        setError(userMessage(err, WEB_ERROR.LOAD, { thing: 'this app' }));
      }
    } finally {
      setBusy(null);
    }
  }

  async function handleConfirmImport() {
    setBusy('confirm');
    setError(null);
    try {
      onChanged(await confirmImport(app.id));
    } catch (err) {
      setError(userMessage(err, WEB_ERROR.LOAD, { thing: 'this app' }));
    } finally {
      setBusy(null);
    }
  }

  async function handleRollback() {
    setBusy('rollback');
    setError(null);
    try {
      const { deploymentId } = await rollbackApp(app.id);
      patchParams({ section: 'deployments' });
      void loadDeployments();
      watchDeployment(deploymentId);
      onChanged({ ...app, status: 'deploying' });
    } catch (err) {
      setError(userMessage(err, WEB_ERROR.LOAD, { thing: 'this app' }));
    } finally {
      setBusy(null);
    }
  }

  async function handleLifecycle(verb: 'restart' | 'stop' | 'start') {
    setBusy(verb);
    setError(null);
    try {
      await appAction(app.id, verb);
      onChanged({
        ...app,
        status: verb === 'stop' ? 'stopped' : 'running',
      });
    } catch (err) {
      setError(userMessage(err, WEB_ERROR.LOAD, { thing: 'this app' }));
    } finally {
      setBusy(null);
    }
  }

  async function handleDelete() {
    setBusy('delete');
    try {
      await deleteApp(app.id);
      onDeleted(app.id);
    } catch (err) {
      setError(userMessage(err, WEB_ERROR.LOAD, { thing: 'this app' }));
    } finally {
      setBusy(null);
      setDeleteOpen(false);
    }
  }

  async function handleSaveSource() {
    setBusy('source');
    setError(null);
    try {
      const next = await setAppSource(app.id, {
        ...(app.archiveId ? { uploadId } : {
          gitProvider: gitProvider as CloudGitProvider | '',
          repo: repo.trim() || undefined,
          branch: branch.trim() || undefined,
          autoDeploy,
        }),
        buildMode: mode,
        startCommand: start.trim(),
        dockerfile: dockerfile.trim() || undefined,
        context: context.trim() || undefined,
      });
      setUploadId(undefined);
      setPlan(null);
      onChanged(next);
    } catch (err) {
      setError(userMessage(err, WEB_ERROR.LOAD, { thing: 'this app' }));
    } finally {
      setBusy(null);
    }
  }

  async function handleSavePolicy() {
    setBusy('policy');
    setError(null);
    try {
      const next = await setBuildPolicy(app.id, {
        buildPolicy,
        allowedBuildServers: allowed,
      });
      onChanged(next);
    } catch (err) {
      setError(userMessage(err, WEB_ERROR.LOAD, { thing: 'this app' }));
    } finally {
      setBusy(null);
    }
  }

  async function handleSaveRegistry() {
    setBusy('registry');
    setError(null);
    try {
      const next = await setRegistry(app.id, {
        registryRepo: registryRepo.trim() || undefined,
        registryUser: registryUser.trim() || undefined,
        ...(registryPass ? { registryPass } : {}),
      });
      setRegistryPass('');
      onChanged(next);
    } catch (err) {
      setError(userMessage(err, WEB_ERROR.LOAD, { thing: 'this app' }));
    } finally {
      setBusy(null);
    }
  }

  async function handleDeployKey() {
    setBusy('deploykey');
    setError(null);
    try {
      const { publicKey } = await createDeployKey(app.id);
      setNewKey(publicKey);
      await refreshApp();
    } catch (err) {
      setError(userMessage(err, WEB_ERROR.LOAD, { thing: 'this app' }));
    } finally {
      setBusy(null);
    }
  }

  async function handleSaveCheckout(serverId: string) {
    setBusy(`checkout:${serverId}`);
    setError(null);
    try {
      await setBuildCheckout(serverId, app.id, checkoutPaths[serverId] ?? '');
    } catch (err) {
      setError(userMessage(err, WEB_ERROR.LOAD, { thing: 'this app' }));
    } finally {
      setBusy(null);
    }
  }

  function toggleAllowed(id: string) {
    setAllowed((current) =>
      current.includes(id)
        ? current.filter((s) => s !== id)
        : [...current, id],
    );
  }

  async function toggleLog(dep: CloudDeployment, force = false) {
    const ticket = ++logTicket.current;
    setLogText('');
    if (!force && openLog === dep.id) {
      setOpenLog(null);
      return;
    }
    setOpenLog(dep.id);
    if (dep.id === liveDep.current && liveLines.length > 0) {
      return;
    }
    try {
      const detail = await getDeployment(dep.id);
      if (ticket === logTicket.current) setLogText(detail.log);
    } catch {
      if (ticket === logTicket.current) setLogText('Build output unavailable.');
    }
  }

  return (
    <section className="cloud-containers cloud-app-detail" aria-label={`App ${app.name}`}>
      <h2>{app.name}</h2>
      {error ? <Notice tone="danger" title={error} /> : null}

      <Tabs
        className="cloud-app-tabs"
        label="App sections"
        idBase="cloud-app"
        tabs={[
          { id: 'overview', label: 'Overview' },
          { id: 'source', label: 'Source' },
          { id: 'deployments', label: 'Deployments' },
          { id: 'environment', label: 'Environment' },
          { id: 'logs', label: 'Logs' },
        ]}
        selected={tab}
        onSelect={(section) => patchParams({ section })}
      />

      <div
        role="tabpanel"
        id={`cloud-app-${tab}-panel`}
        aria-labelledby={`cloud-app-${tab}`}
      >

        {tab === 'overview' ? (
          <AppDetailOverview
            onChanged={onChanged}
            app={app}
            server={server}
            isDraft={isDraft}
            stats={stats}
            busy={busy}
            plan={plan}
            gitRef={gitRef}
            imageRef={imageRef}
            onGitRefChange={setGitRef}
            onImageRefChange={setImageRef}
            onConfirmImport={() => void handleConfirmImport()}
            onDeploy={() => void handleDeploy()}
            onLifecycle={(verb) => void handleLifecycle(verb)}
            onRollback={() => void handleRollback()}
            onDelete={() => setDeleteOpen(true)}
            onRefresh={() => void refreshApp()}
          />
        ) : null}

        {tab === 'overview' && !isDraft && (
          <AppHistory monitor={monitor} server={host} app={linked} releases={deployments}
            open={dep => { patchParams({ section: 'deployments' }); void toggleLog(dep, true); }} />
        )}

        {tab === 'source' ? (
          <AppDetailSource
            app={app}
            mode={mode}
            start={start}
            onMode={setMode}
            onStart={setStart}
            onUpload={setUploadId}
            gitProvider={gitProvider}
            repo={repo}
            branch={branch}
            dockerfile={dockerfile}
            context={context}
            autoDeploy={autoDeploy}
            registryRepo={registryRepo}
            registryUser={registryUser}
            registryPass={registryPass}
            buildPolicy={buildPolicy}
            allowed={allowed}
            checkoutPaths={checkoutPaths}
            newKey={newKey}
            busy={busy}
            buildMachines={buildMachines}
            onGitProviderChange={setGitProvider}
            onRepoChange={setRepo}
            onBranchChange={setBranch}
            onDockerfileChange={setDockerfile}
            onContextChange={setContext}
            onAutoDeployChange={setAutoDeploy}
            onRegistryRepoChange={setRegistryRepo}
            onRegistryUserChange={setRegistryUser}
            onRegistryPassChange={setRegistryPass}
            onBuildPolicyChange={setPolicy}
            onToggleAllowed={toggleAllowed}
            onCheckoutPathChange={(serverId, value) =>
              setCheckoutPaths((cur) => ({ ...cur, [serverId]: value }))
            }
            onSaveSource={() => void handleSaveSource()}
            onDeployKey={() => void handleDeployKey()}
            onSavePolicy={() => void handleSavePolicy()}
            onSaveCheckout={(serverId) => void handleSaveCheckout(serverId)}
            onSaveRegistry={() => void handleSaveRegistry()}
          />
        ) : null}

        {tab === 'deployments' ? (
          <AppDetailDeployments
            deployments={deployments}
            openLog={openLog}
            liveDeploymentId={liveDep.current}
            liveLines={liveLines}
            liveStatus={liveStatus}
            logText={logText}
            onToggleLog={(dep) => void toggleLog(dep)}
          />
        ) : null}

        {tab === 'deployments' && release && (
          history ? <RuntimeLogs {...history} release={release}
            end={nextRelease ? Date.parse(nextRelease.startedAt) - 1 : undefined} />
          : <p className="status-message">Runtime logs · {logState === 'Online' ? 'No linked workload' : logState}</p>
        )}

        {tab === 'environment' ? (
          <AppDetailEnvironment appId={app.id} />
        ) : null}

        {tab === 'logs' && <div className="cloud-log-actions">
          {monitor.picker}
          <span>{server?.name} · Logs · {logState} · 7 days retained</span>
        </div>}
        {tab === 'logs' && history && <RuntimeLogs {...history} />}
        {tab === 'logs' && monitor.data !== undefined && !history && app.source === 'compose' && !linked?.workload &&
          <p className="status-message">Link the Compose service in Overview to see its logs.</p>}
        {tab === 'logs' && monitor.data !== undefined && !history && (app.source !== 'compose' || linked?.workload) ? (
          <AppDetailLogs
            tail={tail}
            appLogLines={appLogLines}
            loading={logsLoading}
            onTailChange={setTail}
            onRefresh={() => void loadAppLogs()}
          />
        ) : null}
      </div>

      <ConfirmDialog
        open={deleteOpen}
        title="Delete app"
        description={`Delete ${app.name}? Its container/compose stack is stopped and removed, and deployment history is deleted.`}
        confirmLabel="Delete"
        danger
        returnFocus={focusAfterDelete}
        busy={busy === 'delete'}
        onConfirm={() => void handleDelete()}
        onCancel={() => setDeleteOpen(false)}
      />
    </section>
  );
}
