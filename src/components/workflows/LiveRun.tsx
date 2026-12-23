import { ViewportSettings, viewportPreset } from './ViewportSettings';
import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { apiRequest } from '../../lib/api/client';
import { getRevision, listWorkflows, type WorkflowRevision } from '../../lib/workflows/library';
import { finished, runsPath, timeline, type Batch, type Live } from '../../lib/workflows/runStream';
import { Badge, Button, Checkbox, ConfirmDialog, Field, Notice, Select } from 'arc-frontend/react';
import { Frame } from './VisitInspector';
import { changeFor, useImpact } from './Impact';
import { StepSettings } from './StepSettings';
import { Schedules } from './Schedules';
import { History } from './History';
import { MiniPlayer, Path } from './MiniPlayer';
import './inspection.css';
import './live.css';
import { focusAfterDelete } from '../../lib/ui/focusAfterDelete';

export type RunProgress = { activeStepId?: string; passedStepIds: string[]; failedStepId?: string };
type Props = {
  projectId: string;
  mobile: boolean;
  workflow?: string;
  revision?: number;
  onEnvironment?: (value?: string) => void;
  /** Where the run is, for the map beside the panel. Called with nothing when the viewer closes. */
  onProgress?: (progress?: RunProgress) => void;
};
const same = (values: string[]) => values.map((value) => ({ value, label: value }));

function Start({ projectId, workflow, revision }: Props) {
  const [params, setParams] = useSearchParams();
  const [data, setData] = useState<WorkflowRevision>();
  const [schedule, setSchedule] = useState(false);
  const [last, setLast] = useState<string>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [picked, setPicked] = useState<Record<string, string>>({});
  const request = useRef({ key: '', id: '' });
  useEffect(() => {
    if (!workflow || !revision) return;
    const c = new AbortController();
    getRevision(projectId, workflow, revision, c.signal)
      .then(async (value) => {
        if (c.signal.aborted) return;
        setData(value);
        const page = await listWorkflows(projectId, {
          query: value.draft.journey,
          module: value.draft.module,
          signal: c.signal,
        });
        const item = page.summaries.find((s) => s.workflowId === workflow && s.revision === revision);
        if (!c.signal.aborted) setLast((item as { lastRunId?: string })?.lastRunId);
      })
      .catch(() => {
        if (!c.signal.aborted) setError('Could not load run details. Pick the workflow again and retry.');
      });
    return () => c.abort();
  }, [workflow, revision, projectId]);
  function open(run?: string) {
    const next = new URLSearchParams(params);
    next.delete('player');
    next.delete('visit');
    for (const key of ['width', 'persona', 'step', 'finding']) next.delete(key);
    if (run && data) {
      next.set('workflow', data.workflowId);
      next.set('revision', String(data.revision));
      next.set('run', run);
    } else next.set('view', 'map');
    setParams(next);
  }
  const draft = data?.draft;
  const choices: { name: string; label: string; options: { value: string; label: string }[]; initial?: string }[] = draft
    ? [
        { name: 'persona', label: 'Persona', options: same(draft.personaRefs) },
        {
          name: 'browser',
          label: 'Browser',
          options: [
            { value: 'remote', label: 'Remote Chrome' },
            { value: 'local', label: 'Local Chrome' },
          ],
        },
        { name: 'strategy', label: 'Strategy', options: same(['strict', 'adaptive', 'exploratory']) },
        {
          name: 'mode',
          label: 'Mode',
          options: same(['offline', 'assisted']),
          initial: draft.mode === 'offline' ? 'offline' : 'assisted',
        },
        { name: 'supervision', label: 'Supervision', options: same(['supervised', 'autonomous']) },
      ]
    : [];
  return (
    <section className="run-start">
      <h2>{draft?.journey || 'Live runs'}</h2>
      {error && <Notice tone="danger" title={error} />}
      {last && <Button variant="primary" onClick={() => open(last)}>Watch latest run</Button>}
      <Button pressed={schedule} disabled={busy} onClick={() => setSchedule(!schedule)}>
        {schedule ? 'Run now' : 'Schedule run'}
      </Button>
      {schedule && <Schedules project={projectId} revision={data} />}
      {data && draft && (
        <form
          hidden={schedule}
          aria-busy={busy}
          onSubmit={async (e) => {
            e.preventDefault();
            if (busy) return;
            const fields = Object.fromEntries(new FormData(e.currentTarget));
            const viewportPlan = fields.responsive ? viewportPreset(String(fields.widths ?? ''), !!fields.discover) : undefined;
            if (fields.responsive && (!viewportPlan || fields.browser !== 'remote')) {
              setError('Select Remote Chrome and enter valid widths for a test environment.');
              return;
            }
            const body = {
              viewportPlan,
              revisionRefs: [data.id],
              personas: [fields.persona],
              environmentRef: draft.environmentRef,
              strategy: fields.strategy,
              browser: fields.browser,
              mode: fields.mode,
              clef: fields.clef === 'on',
              supervision: fields.supervision,
            };
            const key = JSON.stringify(body);
            if (request.current.key !== key) request.current = { key, id: crypto.randomUUID() };
            setBusy(true);
            setError('');
            try {
              const { runIds } = await apiRequest<{ runIds: string[] }>(runsPath(projectId), {
                method: 'POST',
                body: { ...body, requestId: request.current.id },
              });
              open(runIds[0]);
            } catch {
              setError('Could not start the run. Check the revision and environment, then retry.');
            } finally {
              setBusy(false);
            }
          }}
        >
          <p>
            Revision {revision} · {draft.environmentRef}
          </p>
          {choices.map(({ name, label, options, initial }) => (
            <Select
              key={name}
              name={name}
              label={label}
              options={options}
              value={picked[name] ?? initial ?? options[0]?.value ?? ''}
              onSelect={(value) => setPicked({ ...picked, [name]: value })}
            />
          ))}
          <Checkbox label="Clef review" name="clef" />
          <ViewportSettings project={projectId} draft={draft} />
          <Button variant="primary" type="submit" disabled={busy}>
            {busy ? 'Starting...' : 'Start run'}
          </Button>
        </form>
      )}
      <Button onClick={() => open()}>
        Cancel
      </Button>
    </section>
  );
}

export function LiveRun(props: Props) {
  const [params] = useSearchParams();
  const run = params.get('run');
  return run ? <Viewer key={props.projectId + run} {...props} run={run} /> : <Start {...props} />;
}

function Viewer({ projectId, run, mobile, onEnvironment, onProgress }: Props & { run: string }) {
  const [params, setParams] = useSearchParams();
  const path = runsPath(projectId) + '/' + encodeURIComponent(run);
  const [batch, setBatch] = useState<Batch>();
  const [live, setLive] = useState<Live>();
  const [editing, setEditing] = useState<string>();
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  const [pending, setPending] = useState('');
  const [error, setError] = useState('');
  const [instruction, setInstruction] = useState('');
  const [confirm, setConfirm] = useState(false);
  const [history, setHistory] = useState(false);
  const lease = useRef<string | undefined>(undefined);
  const heading = useRef<HTMLHeadingElement>(null);
  const state = batch?.state;
  const done = finished(state);
  const player = params.get('player');
  const hidden = player === 'hidden';
  const mini = !!player;
  const events = batch?.events ?? [];
  const seq = Number(params.get('visit'));
  const failure = events.find((e) => e.comparison || e.verdict || e.outcome === 'failed');
  const selected = seq
    ? events.find((e) => e.seq === seq)
    : done
      ? (failure ?? events[events.length - 1])
      : undefined;
  const review =
    selected?.comparison || selected?.verdict || selected?.outcome === 'failed' ? selected : failure;
  const branch = state?.branches.find((b) => b.id === live?.branchId);
  const impact = useImpact(
    projectId,
    state?.workflowId ?? '',
    state?.revision ?? 0,
    params.get('buildRef'),
    !!state?.workflowId && !!state.revision,
  );
  const revision = impact.revision;
  const draft = revision?.id === state?.revisionId ? revision?.draft : undefined;
  const stepId = selected?.stepId ?? branch?.stepId;
  const step = draft?.steps.find((s) => s.id === stepId);
  const number = step && draft ? draft.steps.indexOf(step) + 1 : (selected?.seq ?? events.length);
  const last = events[events.length - 1];
  const cutoff = selected?.seq ?? seq;
  const pathEvents = events.filter(
    (e) => e.branchId === (selected?.branchId ?? live?.branchId) && (!cutoff || e.seq <= cutoff),
  );
  const latestVisit = pathEvents[pathEvents.length - 1];
  const changed =
    mini &&
    draft?.steps.find(
      (s) =>
        (s.id === stepId || draft.edges.some((e) => e.from === stepId && e.to === s.id)) &&
        changeFor(impact.report, { screenId: s.screenId, stepIds: [s.id] }),
    );
  const progress = 'Step ' + number + (draft ? ' of ' + draft.steps.length : '');
  const action = step?.target || stepId || live?.action;
  const mode = done ? branch?.status || last?.outcome : live?.mode === 'running' ? 'Live' : live?.mode;
  const follow = () => change({ visit: '', frame: '' });
  const select = (n: number) => change({ visit: String(n) });
  function change(values: Record<string, string>) {
    const next = new URLSearchParams(params);
    for (const [key, value] of Object.entries(values)) value ? next.set(key, value) : next.delete(key);
    if (state?.workflowId && state.revision) {
      next.set('workflow', state.workflowId);
      next.set('revision', String(state.revision));
    }
    setParams(next, { replace: !values.view });
    if ('player' in values) requestAnimationFrame(() => heading.current?.focus());
  }

  useEffect(() => {
    const c = new AbortController();
    const { signal } = c;
    let timer: number;
    let started = false;
    setFailed(false);
    function disconnect() {
      if (!signal.aborted) {
        setFailed(true);
        clearTimeout(timer);
        c.abort();
      }
    }
    async function poll() {
      try {
        const v = await apiRequest<Live>(path + '/live', {
          signal,
          headers: lease.current ? { 'x-qa-lease': lease.current } : {},
        });
        if (signal.aborted) return;
        setLive(v);
        if (v.mode !== 'takeover') lease.current = undefined;
        if (v.owner && !started) {
          started = true;
          let first = true;
          timeline(path, signal, (b) => {
            if (signal.aborted) return;
            if (first) {
              setBatch(b);
              first = false;
            } else
              setBatch((prev) => ({
                ...b,
                state: b.state ?? prev?.state,
                events: [...(prev?.events ?? []), ...b.events],
              }));
          }).catch(disconnect);
        }
        if (!done) timer = window.setTimeout(poll, 1000);
      } catch {
        disconnect();
      }
    }
    poll();
    return () => {
      c.abort();
      clearTimeout(timer);
    };
  }, [path, retry, done]);

  useEffect(() => {
    onEnvironment?.(state?.environmentRef);
    return () => onEnvironment?.();
  }, [onEnvironment, state?.environmentRef]);

  const activeStepId = done ? undefined : (branch?.stepId ?? last?.stepId);
  const passedKey = [...new Set(events.filter((e) => e.outcome === 'passed').map((e) => e.stepId))].join('\n');
  useEffect(() => {
    onProgress?.({
      activeStepId,
      passedStepIds: passedKey ? passedKey.split('\n') : [],
      failedStepId: failure?.stepId,
    });
  }, [onProgress, activeStepId, passedKey, failure?.stepId]);
  useEffect(() => () => onProgress?.(), [onProgress]);

  async function command(command: string) {
    if (!live || pending || failed) return;
    setPending(command);
    setError('');
    try {
      const result = await apiRequest<{ status: string; leaseId?: string }>(path + '/control', {
        method: 'POST',
        body: {
          expectedSeq: live.lastSeq,
          commandId: crypto.randomUUID(),
          command,
          branchId: live.branchId,
          leaseId: lease.current,
          challengeId: live.challenge?.id,
          instruction: command === 'amend' ? instruction : undefined,
        },
      });
      if (result.status === 'accepted') {
        if (command === 'take' || command === 'release') lease.current = result.leaseId;
        if (command === 'amend') setInstruction('');
      } else
        setError(
          result.status === 'stale'
            ? 'The run advanced. Review the current step and retry.'
            : 'Control denied. Check ownership and run state.',
        );
    } catch {
      setError('Command unconfirmed. Check the run before retrying.');
    } finally {
      setPending('');
      setConfirm(false);
      setRetry((n) => n + 1);
    }
  }

  const paused = live?.mode === 'paused';
  const taking = live?.mode === 'takeover';
  const canControl = live?.owner && !done;
  const blocked = !!pending || failed || live?.mode === 'pausing' || live?.lastSeq !== batch?.lastSeq;
  const controls = canControl && (
    <>
      <Button
        disabled={blocked || taking}
        onClick={() => command(paused ? 'resume' : 'pause')}
      >
        {paused ? 'Resume' : 'Pause'}
      </Button>
      <Button
        variant="quiet-danger"
        disabled={!!pending || failed}
        onClick={() => setConfirm(true)}
      >
        Stop run
      </Button>
    </>
  );
  const hide = (
    <Button variant="quiet" onClick={() => change({ player: 'hidden' })}>
      Hide player
    </Button>
  );
  const expand = () => change({ player: '' });
  const header = (
    <header className="wf-tools">
      <div>
        <h2 tabIndex={-1} ref={mini ? heading : undefined}>
          {draft?.journey || 'Run viewer'}
        </h2>
        <small>
          {seq ? 'Recorded' : mode}  /  Run {run.slice(0, 8)}  /  {mini ? progress : state?.environmentRef}
        </small>
      </div>
      {mini ? (
        <>
          <Button onClick={() => change({ view: 'map' })}>
            System map
          </Button>
          <Button variant="primary" onClick={expand}>Expand live</Button>
          {!mobile && !hidden && hide}
        </>
      ) : (
        <>
          <Button onClick={() => change({ player: 'mini' })}>
            Mini player
          </Button>
          {controls}
        </>
      )}
    </header>
  );
  const original =
    selected ??
    (!seq && (!live?.frame || done)
      ? [...events].reverse().find((e) => e.branchId === live?.branchId)
      : undefined);
  const after = params.get('frame') === 'after';
  const index = original ? events.indexOf(original) : -1;
  const frame = (
    <div className="run-image">
      {original ? (
        <Frame
          key={[run, original.branchId, original.attemptId, original.seq, after].join(':')}
          project={projectId}
          visit={{ ...original, order: original.seq }}
          after={after}
          title={after ? 'After action' : 'Before action'}
        />
      ) : seq ? (
        <span>Visit unavailable</span>
      ) : live?.frame ? (
        <img src={'data:image/png;base64,' + live.frame} alt="Live browser" />
      ) : (
        <span>{done ? 'No image recorded' : 'Waiting for browser...'}</span>
      )}
    </div>
  );
  const browser =
    state?.browser === 'local' ? 'Local Chrome' : state?.browser === 'remote' ? 'Remote Chrome' : 'Browser';
  const elapsed = Math.max(
    0,
    Math.floor(((done ? last?.at : Date.now()) - (state?.startedAt ?? NaN)) / 1000),
  );
  const time = Number.isFinite(elapsed)
    ? String(Math.floor(elapsed / 60)).padStart(2, '0') +
      ':' +
      String(elapsed % 60).padStart(2, '0') +
      ' elapsed'
    : '';
  const calls = state?.clefCalls ?? 0;
  const responses = events.filter((e) => e.outcome === 'answered' || e.outcome === 'diagnosed').length;
  const usage =
    state?.mode === 'offline' && !state.clef
      ? '0 AI calls'
      : calls + (calls === 1 ? ' Clef call · ' : ' Clef calls · ') + responses + (responses === 1 ? ' response' : ' responses');
  const info = (
    <>
      <h3>
        {number}
        {mini || mobile ? '  ' : '　'}
        {action}
      </h3>
      {original && (
        <>
          <small role="status">
            Visit {original.seq} · {original.persona} · {original.outcome}
            {original.elapsedMs != null && ' · ' + original.elapsedMs + ' ms'}
            {original.errors?.length ? ' · ' + original.errors.join(', ') : ''}
          </small>
          <div className="run-buttons run-replay">
            <Button
              aria-pressed={!after}
              onClick={() => change({ frame: '', visit: String(original.seq) })}
            >
              Before
            </Button>
            <Button
              aria-pressed={after}
              onClick={() => change({ frame: 'after', visit: String(original.seq) })}
            >
              After
            </Button>
            <Button variant="quiet" disabled={index <= 0} onClick={() => select(events[index - 1].seq)}>
              Previous visit
            </Button>
            <Button
              variant="quiet"
              disabled={index >= events.length - 1}
              onClick={() => select(events[index + 1].seq)}
            >
              Next visit
            </Button>
          </div>
        </>
      )}
      {mini && <p>{step?.outcome.expected.join(', ')}</p>}
      {state && (
        <>
          <p>
            {state.mode} mode  /  Clef {state.clef ? 'on' : 'off'}
            {!mini && '  /  ' + usage}
          </p>
          <small>{mini ? usage + '  /  ' + time : time + '  /  ' + progress}</small>
        </>
      )}
    </>
  );
  const inspect = (id: string) => change({ view: 'workflow', state: '', screen: '', step: id });
  const canvas =
    step && draft ? (
      <>
        <Path
          project={projectId}
          step={step}
          draft={draft}
          events={pathEvents}
          mobile={mobile}
          mini={mini}
          select={select}
          inspect={inspect}
          pause={() => {
            if (!seq && latestVisit) select(latestVisit.seq);
          }}
          changedId={changed ? changed.id : undefined}
          review={
            changed && (
              <Button
                onClick={() => change({ view: 'impact', state: '', screen: '', step: changed.id })}
              >
                Review {changed.screenId} change
              </Button>
            )
          }
          active={selected?.outcome || branch?.status || ''}
        />
        {mini && mobile && (
          <div className="wf-inline">
            <Button
              onClick={() => edit(step.id)}
            >
              Edit step
            </Button>
            {changed && (
              <Button
                onClick={() => change({ view: 'impact', state: '', screen: '', step: changed.id })}
              >
                Inspect change
              </Button>
            )}
          </div>
        )}
      </>
    ) : state?.workflowId && !revision ? (
      impact.status
    ) : (
      <p>{live?.owner ? 'Waiting for workflow steps...' : 'Only the owner can inspect recorded steps.'}</p>
    );
  const ended = branch?.status || last?.outcome;
  const [statusLabel, tone]: [string, 'info' | 'success' | 'danger' | 'neutral'] = !done
    ? ['Running', 'info']
    : ended === 'passed'
      ? ['Passed', 'success']
      : ended === 'failed'
        ? ['Failed', 'danger']
        : [ended ? ended[0].toUpperCase() + ended.slice(1) : 'Finished', 'neutral'];
  const edit = (id: string) => {
    setEditing(id);
    requestAnimationFrame(() => document.querySelector<HTMLInputElement>('.wf-settings input')?.focus());
  };
  const at = step && draft ? draft.steps.indexOf(step) : -1;
  const nearby = at < 0 || !draft ? [] : draft.steps.slice(Math.max(0, at - 1), at + 2);
  const later = at < 0 || !draft ? 0 : Math.max(0, draft.steps.length - (at + 2));
  const stepStatus = (id: string) => {
    if (id === stepId) return done ? statusLabel : selected?.outcome || 'Running';
    const outcome = [...events].reverse().find((e) => e.stepId === id)?.outcome;
    return outcome ? outcome[0].toUpperCase() + outcome.slice(1) : 'Next';
  };
  const full = (
    <>
      <header className="run-head">
        <h2 tabIndex={-1} ref={heading}>
          Run {run.slice(0, 8)}
        </h2>
        <Badge tone={tone}>{statusLabel}</Badge>
        <small>
          {[draft?.journey, seq || original ? 'Recorded' : mode, time].filter(Boolean).join('  /  ')}
        </small>
      </header>
      <section className="run-browser">
        <small>{browser}</small>
        {frame}
        <div className="run-meta">{info}</div>
        {nearby.length > 0 && (
          <ol className="run-steps">
            {nearby.map((s) => (
              <li key={s.id} aria-current={s.id === stepId ? 'step' : undefined}>
                <span>
                  <strong>
                    {draft!.steps.indexOf(s) + 1}  {s.target}
                  </strong>
                  <small>
                    {[s.action && s.action[0].toUpperCase() + s.action.slice(1), s.screenId].filter(Boolean).join(' · ')}
                  </small>
                </span>
                <span className="wf-result" data-tone={/passed/i.test(stepStatus(s.id)) ? 'success'
                  : /failed/i.test(stepStatus(s.id)) ? 'danger' : s.id === stepId ? 'info' : undefined}>
                  {stepStatus(s.id)}
                </span>
              </li>
            ))}
          </ol>
        )}
        {later > 0 && <small className="run-more">{later} more {later === 1 ? 'step' : 'steps'}</small>}
        {canControl && paused && <p role="status">Paused. Select Take control to claim this browser.</p>}
        {taking && lease.current && (
          <Button variant="primary" disabled={blocked || !!seq} onClick={() => command('input')}>
            Run {live.action} · {live.target}
          </Button>
        )}
        {canControl && paused && state?.mode === 'assisted' && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              command('amend');
            }}
          >
            <Field
              as="textarea"
              label="Instructions"
              placeholder={live.instruction}
              maxLength={1000}
              required
              value={instruction}
              onChange={(e) => setInstruction(e.target.value)}
            />
            <Button variant="primary" type="submit" disabled={blocked}>
              Update instructions
            </Button>
          </form>
        )}
        {canControl && !seq && (live.challenge || branch?.status === 'manual') && (
          <section className="wf-decision">
            <h3>Approve {live.action}</h3>
            <p>{live.challenge?.target || live.target}</p>
            <p>
              {live.challenge?.consequence ||
                step?.sideEffects.join(', ') ||
                'Continue beyond the manual checkpoint'}
            </p>
            <Button variant="primary" disabled={blocked} onClick={() => command('approve')}>
              Approve
            </Button>
            <Button disabled={blocked} onClick={() => command('deny')}>
              {live.challenge ? 'Deny' : 'Deny and stop'}
            </Button>
          </section>
        )}
      </section>
      <nav className="run-links" aria-label="Run actions">
        {canControl && (
          <Button variant="link" disabled={blocked || taking} onClick={() => command(paused ? 'resume' : 'pause')}>
            {paused ? 'Resume' : 'Pause'}
          </Button>
        )}
        <Button variant="quiet" size="sm" pressed={!seq} onClick={follow}>
          Follow live
        </Button>
        {review && (
          <Button variant="link" onClick={() => change({ view: 'findings', finding: '', visit: String(review.seq) })}>
            Review result
          </Button>
        )}
        <Button variant="link" onClick={() => inspect(stepId || '')}>
          Workflow
        </Button>
        {step && revision && (
          <Button variant="link" onClick={() => edit(step.id)}>
            Edit step
          </Button>
        )}
        {live?.owner && (
          <Button variant="link" onClick={() => setHistory(true)}>
            Recorded actions
          </Button>
        )}
        <Button variant="link" onClick={() => change({ player: 'mini' })}>
          Mini player
        </Button>
        <Button variant="link" onClick={() => change({ run: '', visit: '', player: '' })}>
          New run
        </Button>
      </nav>
      <small className="run-persona">
        {selected?.persona ?? branch?.persona} · {state?.strategy} · {state?.mode} · {usage}
      </small>
      {canControl && (
        <div className="run-dock">
          <Button
            disabled={blocked || !!seq || state?.browser === 'local'}
            onClick={() => command(taking ? 'release' : paused ? 'take' : 'pause')}
          >
            {taking ? 'Release control' : 'Take control'}
          </Button>
          <Button variant="danger" disabled={!!pending || failed} onClick={() => setConfirm(true)}>
            Stop run
          </Button>
        </div>
      )}
    </>
  );
  if (editing && revision) {
    const closeEditor = () => {
      setEditing(undefined);
      requestAnimationFrame(() => heading.current?.focus());
    };
    return (
      <StepSettings
        revision={revision}
        stepId={editing}
        onCancel={closeEditor}
        onReload={() =>
          change({ view: 'map', revision: '', step: '', state: '', run: '', player: '', visit: '' })
        }
        onSaved={(saved) =>
          change({
            view: 'workflow',
            revision: String(saved.revision),
            step: editing,
            state: '',
            screen: '',
            run: '',
            player: '',
            visit: '',
          })
        }
      />
    );
  }
  return (
    <div className="run-live" aria-busy={!!pending}>
      {failed && (
        <Notice
          tone="danger"
          title="Disconnected."
          actions={<Button variant="primary" onClick={() => setRetry(retry + 1)}>Reconnect</Button>}
        />
      )}
      {error && <Notice tone="danger" title={error} />}
      {pending && <p role="status">Sending command...</p>}
      {mini ? (
        <MiniPlayer
          header={header}
          hidden={hidden}
          canvas={canvas}
          player={
            <>
              <small>
                {seq || original ? 'Recorded' : mode}  /  {browser}
              </small>
              {frame}
              <Button variant="primary" onClick={expand}>Expand live view</Button>
              <div>{info}</div>
              <div className="run-buttons">{controls}</div>
              {hide}
            </>
          }
        />
      ) : (
        full
      )}
      {history && (
        <History
          project={projectId}
          path={path}
          events={events}
          selected={selected}
          select={select}
          close={() => setHistory(false)}
        />
      )}
      <ConfirmDialog
        open={confirm}
        title="Stop run?"
        description={'Stop ' + (draft?.journey || run) + ' for all personas. This run cannot resume.'}
        confirmLabel="Stop run"
        danger
        returnFocus={focusAfterDelete}
        busy={!!pending}
        onConfirm={() => command('stop')}
        onCancel={() => setConfirm(false)}
      />
    </div>
  );
}
