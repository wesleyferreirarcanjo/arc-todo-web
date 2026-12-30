import { verificationEnabled } from '../lib/verification';
import { createContext, useContext, useEffect, useId, useState } from 'react';
import { Button, Checkbox, ConfirmDialog, Dialog, Field, Notice, Select } from 'arc-frontend/react';
import { humanStep, noHumanReview } from '../lib/tasks/assisted';
import { AnimatePresence, motion } from 'framer-motion';
import { apiRequest } from '../lib/api/client';
import { useMotionTransition } from '../lib/motion/useMotionTransition';
import type { Project } from '../types/project';
import type { Task, VerificationOutcome } from '../types/todo';
import { formatChecklistLabel, normalizeQaChecklistState, parseQaChecklistItems } from '../lib/tasks/taskQaChecklist';
import { UpgradePreview } from './UpgradePreview';

type Mode = 'classic' | 'assisted' | 'automated';
type Policy = { mode: Mode; epoch: number; stopped: boolean; affectedRunCount: number; pending?: number; available: boolean; canPreviewUpgrade?: boolean; rehearsal?: boolean };
type Board = { manualView?: boolean; assistedOrg?: string; policy?: Policy; stale?: boolean; refresh?: () => void };
type Progress = { state: string; planRevision: string; runId?: string };
type Plan = {
  verificationPlan: {
    taskId: string; projectId: string; revision: string;
    outcomes: (VerificationOutcome & { id: string; checks: { kind: string; state: string }[] })[];
    humanPrompts: { prompt: string }[];
  };
  verificationCoverage: { saved: boolean; complete: boolean; revision: string; gaps: { reason: string }[] };
};
type Card = { label: string; manualTask?: Task; legacy?: boolean; plan?: Plan; runId?: string; enrolled?: boolean };
const modes = [
  { value: 'classic', label: 'Classic' },
  { value: 'assisted', label: 'Assisted' },
  { value: 'automated', label: 'Automated' },
];
const path = (id: string) => '/projects/' + encodeURIComponent(id) + '/qa-runs/verification';
export const VerificationBoards = createContext<Record<string, Board>>({});

type BoardProject = Pick<Project, 'id' | 'organizationId' | 'acronym' | 'assistedEnabled'>;

export function protectedProject(id: string, acronym?: string) {
  return ['d08c1b0e-abe2-44c2-bf4c-0f5076a49a57', 'd91e47c8-3f18-4c0c-a2ef-4037c111e804'].includes(id.toLowerCase()) ||
    ['fot', 'arj'].includes(acronym?.trim().toLowerCase() ?? '');
}

function assistedProject(project: BoardProject) {
  return project.assistedEnabled === true && !!project.id && !!project.organizationId &&
    !protectedProject(project.id, project.acronym);
}

export function assistedTask(board: Board | undefined, task: Task, orgId?: string) {
  if (!orgId || board?.assistedOrg !== orgId || !task.id) return false;
  // A user-selected view only reads the visible cards. Automatic summaries keep the migration exclusions.
  if (board.manualView) return true;
  if (!task.assigneeId?.trim() ||
      task.parentTaskId || task.isBug || task.metadata?.reviewOnly || task.metadata?.archivedAt ||
      ('archivedAt' in task && task.archivedAt) || ('isArchived' in task && task.isArchived) ||
      !['todo', 'dev_test', 'qa_test'].includes(task.status)) return false;
  // Keep December 30, 2026 in São Paulo (UTC−03) on Classic, including late evening edits.
  const dates = [task.createdAt, task.updatedAt];
  return dates.every(date => typeof date === 'string' && /^\d{4}-\d{2}-\d{2}T.+(Z|[+-]\d{2}:\d{2})$/.test(date) &&
    (Date.parse(date) < Date.UTC(2026, 11, 30, 3) || Date.parse(date) >= Date.UTC(2026, 11, 31, 3))) &&
    Date.parse(task.updatedAt) >= Date.parse(task.createdAt);
}

export function useVerificationBoards(projects: BoardProject[]): Record<string, Board> {
  const ids = !verificationEnabled() ? '' : [...new Set(projects.filter(p => p.acronym?.trim() && p.acronym.trim().toLowerCase() !== 'arj')
    .map(p => p.id))].sort().join(',');
  const [boards, setBoards] = useState<Record<string, Board>>({});
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    if (!ids) { setBoards({}); return; }
    let active = true;
    let request = 0;
    const refresh = () => {
      ++request;
      setBoards({});
      setRevision(n => n + 1);
    };
    function read() {
      const current = ++request;
      for (const id of ids.split(',')) {
        const update = (board: Board) => {
          if (active && current === request) setBoards(old => ({ ...old, [id]: { ...board, refresh } }));
        };
        if (!navigator.onLine) { update({ stale: true }); continue; }
        apiRequest<Policy>(path(id), { cache: 'no-store', signal: AbortSignal.timeout(10000) }).then(policy => {
          if (typeof policy.available !== 'boolean' || !modes.some(m => m.value === policy.mode) || !Number.isSafeInteger(policy.epoch) ||
              !Number.isSafeInteger(policy.affectedRunCount) || typeof policy.stopped !== 'boolean')
            throw new Error('Invalid verification policy');
          update({ policy });
        }).catch(() => update({ stale: true }));
      }
    }
    read();
    const timer = window.setInterval(read, 30000);
    window.addEventListener('offline', read);
    window.addEventListener('online', read);
    return () => {
      active = false;
      window.clearInterval(timer);
      window.removeEventListener('offline', read);
      window.removeEventListener('online', read);
    };
  }, [ids, revision]);
  if (!verificationEnabled()) {
    const live: Record<string, Board> = {};
    for (const project of projects) {
      live[project.id] = assistedProject(project) && (!live[project.id] || live[project.id].assistedOrg === project.organizationId)
        ? { assistedOrg: project.organizationId } : {};
    }
    return live;
  }
  return Object.fromEntries(ids.split(',').filter(id => boards[id]).map(id => [id, boards[id]]));
}

export function enrolled(policy?: Policy) {
  return verificationEnabled() && !!policy && policy.mode !== 'classic' && !policy.stopped;
}

export function VerificationControls({ project, tasks, admin }: {
  project: Project; tasks: Task[]; admin: boolean;
}) {
  const { policy, stale, refresh } = useContext(VerificationBoards)[project.id] ?? {};
  const [change, setChange] = useState<{ mode: Mode; stopped: boolean; epoch: number }>();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const { fast } = useMotionTransition();
  const candidate = tasks.find(t => t.projectId === project.id && !t.parentTaskId && !t.isBug &&
    !t.metadata?.reviewOnly && (t.status === 'todo' || t.status === 'dev_test'));
  if (!verificationEnabled()) return null;
  if (stale) return <div className="modal-identity" role="status">
    Verification unavailable. <Button size="sm" onClick={refresh}>Retry</Button>
  </div>;
  if (!policy || (policy.mode === 'classic' && !policy.stopped && (!admin || !policy.available) && !policy.canPreviewUpgrade)) return null;
  const { mode, stopped, epoch, affectedRunCount } = policy;
  const canStart = policy.available && !!candidate && !policy.rehearsal;
  async function submit() {
    if (!change || busy || change.epoch !== epoch || !navigator.onLine) return;
    setBusy(true);
    setFailed(false);
    try {
      await apiRequest(path(project.id), { method: 'PUT', signal: AbortSignal.timeout(15000), body: {
        requestId: crypto.randomUUID(), expectedEpoch: epoch, mode: change.mode, stopped: change.stopped,
        ...(!change.stopped && change.mode !== 'classic' && { taskId: candidate?.id }),
      } });
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
      setChange(undefined);
      refresh?.();
    }
  }
  return <motion.div className="modal-identity" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={fast}>
    <strong>{project.name}</strong>
    {policy.canPreviewUpgrade === true && <UpgradePreview key={project.id + epoch} project={project}
      path={path(project.id)} rehearsalEpoch={policy.rehearsal && mode === 'classic' && !stopped ? epoch : undefined} />}
    {admin ? <>
      {stopped && mode !== 'classic' && <Button size="sm" disabled={busy}
        onClick={() => setChange({ mode: 'classic', stopped: false, epoch })}>Return to Classic</Button>}
      {(stopped || (mode === 'classic' && epoch > 0)) && <>
        <span>{policy.pending ?? 0} pending {policy.pending === 1 ? 'run' : 'runs'}</span>
        {policy.available && <Recovery key={project.id + epoch} project={project} epoch={epoch} />}
      </>}
      <Select aria-label="Verification mode" value={mode} options={modes.filter(m => canStart || m.value === 'classic' || m.value === mode)}
        disabled={busy || (!canStart && mode === 'classic')}
        onSelect={value => value !== mode && setChange({ mode: value as Mode, stopped: false, epoch })} />
      {mode !== 'classic' && <Button disabled={busy || (stopped && !canStart)}
        onClick={() => setChange({ mode, stopped: !stopped, epoch })}>{stopped ? 'Resume' : 'Stop'}</Button>}
      <ConfirmDialog open={!!change && change.epoch === epoch}
        title={change?.stopped ? 'Stop verification in ' + project.name + '?' :
          'Switch ' + project.name + ' to ' + modes.find(m => m.value === change?.mode)?.label + '?'}
        description={affectedRunCount
          ? affectedRunCount + ' active verification ' + (affectedRunCount === 1 ? 'run' : 'runs') +
            ' will pause. Manual QA stays available.'
          : 'No active verification runs. Manual QA stays available.'}
        confirmLabel={change?.stopped ? 'Stop verification' : 'Apply mode'}
        busy={busy} onCancel={() => !busy && setChange(undefined)} onConfirm={() => void submit()} />
    </> : <span>{modes.find(m => m.value === mode)?.label}</span>}
    <span role="status">{stopped ? 'Verification paused' : !policy.available ? 'Verification unavailable' : ''}</span>
    {failed && <Notice tone="danger" title="Could not change verification. Check the mode and retry." />}
  </motion.div>;
}

type Reversal = { id: string; number: number; status: string; queues: number };
type Report = { safe: Reversal[]; conflicts: { number: number; reason: string }[] };
const reasons: Record<string, string> = {
  'task-version': 'Task edited', 'queue-version': 'Queue changed', archived: 'Archived',
  expired: 'Evidence or recovery window expired', uncertain: 'Check external effects',
  'missing-task': 'Missing task', scope: 'Check ownership',
};

function Recovery({ project, epoch }: { project: Project; epoch: number }) {
  const [state, setState] = useState<'closed' | 'loading' | 'ready' | 'saving' | 'done' | 'failed'>('closed');
  const [report, setReport] = useState<Report>();
  const [selected, setSelected] = useState<Reversal>();
  const { fast } = useMotionTransition();
  const saving = state === 'saving';
  async function request(row?: Reversal) {
    setState(row ? 'saving' : 'loading');
    try {
      const result = await apiRequest<Report & { outcome?: string }>(path(project.id) + '/recovery', {
        method: 'POST', signal: AbortSignal.timeout(15000),
        body: { expectedEpoch: epoch, ...(row && { decisionId: row.id, confirm: true }) },
      });
      if (row) setState(['already-reversed', 'reversed'].includes(result.outcome ?? '') ? 'done' : 'failed');
      else {
        setReport(result);
        setState('ready');
      }
    } catch {
      setState('failed');
    } finally {
      setSelected(undefined);
    }
  }
  const close = () => {
    if (saving) return;
    setState('closed');
    setSelected(undefined);
  };
  return <>
    <Button size="sm" disabled={state === 'loading'} onClick={() => void request()}>
      {state === 'loading' ? 'Checking…' : 'Preview reversal'}
    </Button>
    <Dialog open={state !== 'closed' && state !== 'loading'} onClose={close}
      title="Preview reversal" eyebrow={project.name} accentColor={project.color}
      footer={<>
        <Button disabled={saving} onClick={close}>{state === 'done' ? 'Done' : 'Cancel'}</Button>
        {selected && <Button variant="primary" disabled={saving} onClick={() => void request(selected)}>
          {saving ? 'Restoring…' : 'Confirm reversal'}
        </Button>}
      </>}>
      <motion.div key={state} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={fast}>
        {state === 'done' && <p role="status">Task restored. Refresh the board to see the change.</p>}
        {state === 'failed' && <Notice tone="danger" title="Check the board and preview again." />}
        {(state === 'ready' || saving) && report && <>
          <section className="task-details-section">
            <strong>Safe to restore · {report.safe.length}</strong>
            {report.safe.map(row => <p key={row.id}>
              <Button disabled={saving} pressed={selected?.id === row.id} onClick={() => setSelected(row)}>
                Restore #{project.acronym}-{row.number}
              </Button> {row.status === 'qa_test' ? 'QA Test' : 'Dev Test'} · {row.queues} queue {row.queues === 1 ? 'entry' : 'entries'}
            </p>)}
          </section>
          <section className="task-details-section">
            <strong>Conflicts · {report.conflicts.length}</strong>
            {report.conflicts.map((item, index) => <p key={index}>
              #{project.acronym}-{item.number} · {reasons[item.reason] ?? 'Review required'}
            </p>)}
          </section>
        </>}
      </motion.div>
    </Dialog>
  </>;
}

function summary(plan: Plan, progress?: Progress | null): Card {
  const { verificationPlan: p, verificationCoverage: coverage } = plan;
  if (!p?.outcomes?.length || !coverage?.saved || !p.revision || p.revision !== coverage.revision)
    return { label: 'Missing coverage · Review plan', plan };
  if (progress && progress.planRevision !== p.revision) return { label: 'Plan changed · Review coverage', plan };
  const labels: Record<string, string> = {
    'waiting-build': 'Waiting for build', running: 'Verification running',
    blocked: 'Blocked · Review checks', 'confirmed-failure': 'Confirmed failure · Review evidence',
    'human-review': 'Human Review · Check request',
  };
  const label = (progress && labels[progress.state]) ||
    (p.humanPrompts.length ? 'Human Review · Check request' :
      coverage.gaps.length || !coverage.complete ? 'Missing coverage · Review gaps' : 'Coverage complete · Review evidence');
  return { label, plan, runId: progress?.runId };
}

function manualChecks(task: Task) {
  const items = parseQaChecklistItems(task.testDescription);
  const state = normalizeQaChecklistState(task.qaChecklistState);
  const checked = new Set(state.checkedItemIds);
  const flagged = new Set(state.buggedItemIds);
  const failures = items.filter(item => flagged.has(item.id));
  const pending = items.filter(item => !checked.has(item.id) || flagged.has(item.id));
  return { items, pending, failures };
}

export function useCardVerification(task: Task, orgId?: string, open = true): Card | undefined {
  const board = useContext(VerificationBoards)[task.projectId];
  const [result, setResult] = useState<{ key: string; card: Card }>();
  const { id, projectId, status, updatedAt } = task;
  const key = [orgId, projectId, id, updatedAt, status, board?.policy?.epoch].join('/');
  const visible = open && !!orgId && !!board?.policy?.available && enrolled(board?.policy) && !task.parentTaskId && !task.isBug &&
    !task.metadata?.reviewOnly && ['todo', 'dev_test', 'qa_test'].includes(status);
  useEffect(() => {
    if (!visible) return;
    let active = true;
    async function load(): Promise<Card> {
      const options = { cache: 'no-store' as const, signal: AbortSignal.timeout(12000) };
      const cap = await apiRequest<Policy & { legacyFallback: boolean; progress?: Progress }>(
        path(projectId) + '/' + encodeURIComponent(id), options);
      if (!active || cap.epoch !== board?.policy?.epoch || cap.stopped) return { label: 'Verification out of date' };
      if (cap.legacyFallback !== false || cap.mode !== board.policy.mode)
        return { legacy: true, label: status === 'dev_test' ? 'Dev Test · Manual QA' : status === 'qa_test' ? 'QA Test · Manual QA' : '' };
      const plan = await apiRequest<Plan>('/organizations/' + orgId + '/projects/' + projectId +
        '/tasks/' + id + '?verificationPlanVersion=1', options);
      if (plan.verificationPlan?.taskId !== id || plan.verificationPlan.projectId !== projectId)
        return { label: 'Missing plan · Review coverage' };
      return { ...summary(plan, cap.progress), enrolled: true };
    }
    load().catch(() => ({ label: 'Verification unavailable' })).then(card => {
      if (active) setResult({ key, card });
    });
    return () => { active = false; };
  }, [board, visible, id, projectId, orgId, status, key]);
  if (!verificationEnabled()) {
    if (!open || !assistedTask(board, task, orgId)) return;
    let label = task.status === 'qa_test' ? 'Human Review' : 'Verification plan';
    if (!task.parentTaskId && task.testDescription?.trim() === noHumanReview) {
      label = 'No human review required';
    } else if (board.manualView) {
      const { items, pending, failures } = manualChecks(task);
      const action = failures.length ? failures.length + ' flagged' : !pending.length ? 'Review evidence' :
        task.status === 'dev_test' || task.status === 'qa_test' ? 'Open checklist' : 'View details';
      label = task.parentTaskId ? 'Check parent task' : !items.length ? 'Add manual checks' :
        'Manual QA · ' + (items.length - pending.length) + '/' + items.length + ' · ' + action;
    }
    // Retain the Classic checklist actions and progress while showing the manual plan.
    return { label, legacy: true, enrolled: true, manualTask: task };
  }
  if ((board?.stale || (enrolled(board?.policy) && !board?.policy?.available)) && open && (status === 'dev_test' || status === 'qa_test'))
    return { label: 'Verification unavailable' };
  if (!visible) return;
  return result?.key === key ? result.card : { label: 'Checking coverage…' };
}

export function VerificationDetails({ card, projectId, organizationId }: {
  card: Card; projectId: string; organizationId: string;
}) {
  const [expanded, setExpanded] = useState(false);
  const { fast } = useMotionTransition();
  const plan = card.plan?.verificationPlan;
  const gaps = card.plan?.verificationCoverage?.gaps ?? [];
  const url = '/organizations/' + organizationId + '/projects/' + projectId + '/workflows';
  if (card.manualTask) {
    const task = card.manualTask;
    if (task.parentTaskId) return null;
    if (task.testDescription?.trim() === noHumanReview) return <section className="task-details-section">
      <h4>No human review required</h4>
      <p className="task-details-muted">Automated coverage unverified</p>
    </section>;
    const { items, pending, failures } = manualChecks(task);
    const next = failures[0] ?? pending[0];
    const step = next && humanStep(formatChecklistLabel(next.label));
    return <section className="task-details-section">
      <h4>{task.status === 'qa_test' ? 'Human Review' : 'Verification plan'}</h4>
      {items.length ? <>
        <strong>Manual checks · {items.length - pending.length}/{items.length} checked</strong>
        {step && <p>{failures.length ? 'Flagged · ' + failures.length : 'Next check'} · {step.action}</p>}
        {step?.expected && <p>Expected · {step.expected}</p>}
        <p>{pending.length ? 'Open Ver checklist to review each result and attach evidence.' :
          'All manual checks marked. Review the evidence before closing.'}</p>
      </> : <p>Add checks as bullets under “O que verificar” in the test description.</p>}
      <p className="task-details-muted">Automated coverage unverified</p>
      <a href={url}>Review workflows</a>
    </section>;
  }
  if (!card.label) return null;
  return <section className="task-details-section">
    <h4>{card.label}</h4>
    {plan && <>
      <Button size="sm" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
        {expanded ? 'Hide coverage' : 'Review coverage'} · {gaps.length} {gaps.length === 1 ? 'gap' : 'gaps'}
      </Button>
      <AnimatePresence>{expanded && <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }}
        exit={{ opacity: 0 }} transition={fast}>
        {plan.outcomes.map(o => <div key={o.id}>
          <strong>{o.expected}</strong>
          <p>Must prevent · {o.forbidden}</p>
          <p>Manual check · {o.manual}</p>
          {o.reviewIntent && <p>{o.reviewIntent.mode === 'none' ? 'No human review requested' :
            'Proposed question · ' + o.reviewIntent.prompt}</p>}
          {o.checks.map((c, i) => <p key={i}>{c.kind} · {c.state}</p>)}
        </div>)}
        {gaps.map((g, i) => <p key={i}>Gap · {g.reason.replace(/-/g, ' ')}</p>)}
        {plan.humanPrompts.map((p, i) => <p key={i}>Review · {p.prompt}</p>)}
        <a href={card.runId ? url + '?view=live&run=' + encodeURIComponent(card.runId) : url}>
          {card.runId ? 'Review run' : 'Review workflows'}
        </a>
      </motion.div>}</AnimatePresence>
    </>}
  </section>;
}

const reviewModes = [
  { value: 'observe', label: 'Observe' },
  { value: 'interact', label: 'Find without hints' },
  { value: 'explore', label: 'Explore' },
];
const blank = (key: string): VerificationOutcome => ({ key, expected: '', forbidden: '', manual: '' });

function questionError({ reviewIntent: intent }: VerificationOutcome) {
  if (!intent || intent.mode === 'none') return '';
  const question = intent.prompt.trim();
  if (!/\p{L}/u.test(question) || !/^[^.!?→#<>\[\]\x00-\x1f]+\?$/u.test(question) ||
      /https?:|(?:expected|esperado|selector|seletor)\s*:/i.test(question))
    return 'Ask one short question without steps, links or answers.';
  if (intent.mode === 'explore' && (!Number.isSafeInteger(intent.maxSteps) || !intent.maxSteps || intent.maxSteps < 1))
    return 'Choose a positive step limit.';
  return '';
}

function ReviewOptions({ outcome, change }: {
  outcome: VerificationOutcome; change: (next: VerificationOutcome) => void;
}) {
  const { fast } = useMotionTransition();
  const intent = outcome.reviewIntent;
  const ask = intent && intent.mode !== 'none' ? intent : undefined;
  const set = (reviewIntent: VerificationOutcome['reviewIntent']) => change({ ...outcome, reviewIntent });
  return <>
    <div className="modal-identity">
      <Checkbox label="No human review required" checked={intent?.mode === 'none'}
        onChange={() => set(intent?.mode === 'none' ? undefined : { mode: 'none' })} />
      {intent?.mode !== 'none' && <Checkbox label="Ask a question" checked={!!ask}
        onChange={() => set(ask ? undefined : { mode: 'observe', prompt: '' })} />}
    </div>
    <AnimatePresence>{ask && <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }}
      exit={{ opacity: 0 }} transition={fast} className="task-details-section">
      <Field as="textarea" rows={2} label="Review question" maxLength={500} required value={ask.prompt}
        error={ask.prompt && questionError(outcome) || undefined}
        onChange={event => set({ ...ask, prompt: event.target.value })} />
      <Select label="Review mode" value={ask.mode} options={reviewModes}
        onSelect={mode => set({ mode: mode as typeof ask.mode, prompt: ask.prompt,
          ...(mode === 'explore' && { maxSteps: 1 }) })} />
      {ask.mode === 'explore' && <Field label="Step limit" type="number" required min={1}
        value={ask.maxSteps || ''} onChange={event => set({ ...ask, maxSteps: Number(event.target.value) })} />}
      <strong>Handoff preview</strong>
      <p>{ask.mode === 'interact' ? 'Pause before the first action. Hide hints.' :
        ask.mode === 'explore' ? 'Pause for exploration · ' + ask.maxSteps + ' steps' : 'Pause for observation.'}</p>
      {!questionError(outcome) && <p>{ask.prompt}</p>}
    </motion.div>}</AnimatePresence>
    <p role="status">Automated coverage unverified{ask && ' · Checkpoint pending'}</p>
  </>;
}

export function usePlanDraft(project?: Project, initialChecks = '', initial?: VerificationOutcome[]) {
  const boards = useVerificationBoards(project && !protectedProject(project.id, project.acronym) ? [project] : []);
  const [drafts, setDrafts] = useState(() => initial?.length ? initial : [blank('acceptance')]);
  const [expanded, setExpanded] = useState(false);
  const panel = useId();
  const { fast } = useMotionTransition();
  const [manual, setManual] = useState<{ projectId: string; text: string; skip?: boolean }>();
  useEffect(() => {
    setDrafts(initial?.length ? initial : [blank('acceptance')]);
    setExpanded(false);
    setManual(undefined);
  }, [project?.id, initial]);
  const board = project && boards[project.id];
  const assisted = !!board?.assistedOrg;
  const enabled = assisted || (board?.policy?.available && enrolled(board.policy));
  const text = manual && manual.projectId === project?.id ? manual.text : initialChecks;
  const skip = manual?.projectId === project?.id && !!manual?.skip;
  const description = skip ? noHumanReview : text.trim();
  const clear = () => {
    setManual(undefined);
    setDrafts([blank('acceptance')]);
    setExpanded(false);
  };
  const started = !assisted && (drafts.length > 1 || drafts.some(d => d.expected || d.forbidden || d.manual || d.reviewIntent));
  const missing = drafts.some(d => !d.expected.trim() || !d.forbidden.trim() || !d.manual.trim());
  const invalid = drafts.map(questionError).find(Boolean);
  const error = invalid || 'Complete or clear the verification outcome.';
  const incomplete = started && (!enabled || missing || !!invalid);
  const technical = drafts.every(d => d.reviewIntent?.mode === 'none');
  return {
    enabled, clear, error, incomplete, reveal: () => setExpanded(true),
    input: assisted ? (description ? { testDescription: description } : {}) : enabled && started && !incomplete ? {
      verificationPlanVersion: 1 as const,
      verificationOutcomes: drafts.map(d => d.reviewIntent && d.reviewIntent.mode !== 'none'
        ? { ...d, reviewIntent: { ...d.reviewIntent, prompt: d.reviewIntent.prompt.trim() } } : d),
      testDescription: initialChecks || (technical ? noHumanReview : undefined),
    } : {},
    fields: assisted ? <>
      <Checkbox label="No human review required" checked={skip}
        onChange={() => setManual({ projectId: project!.id, text, skip: !skip })} />
      <Field as="textarea" label="Test description" rows={3} disabled={skip}
        hint={skip ? 'The manual checklist will be omitted. Status stays as selected.' :
          'One check per line. Start with a dash and use action → expected result. Include the exact page URL.'}
        placeholder={skip ? undefined : '- Open https://qa.example.test/inbox → Unread messages appear first'}
        value={skip ? '' : text} onChange={event => setManual({ projectId: project!.id, text: event.target.value })} />
    </> : enabled ? <section className="task-details-section">
      <Button size="sm" type="button" aria-controls={panel} aria-expanded={expanded}
        onClick={() => setExpanded(!expanded)}>Review options</Button>
      <AnimatePresence>{expanded && <motion.div id={panel} className="task-details-more" initial={{ opacity: 0 }} animate={{ opacity: 1 }}
        exit={{ opacity: 0 }} transition={fast}>
        {drafts.map((draft, index) => {
          const change = (next: VerificationOutcome) => setDrafts(items => items.map(d => d === draft ? next : d));
          return <section key={draft.key} className="task-details-section" aria-label={'Outcome ' + (index + 1)}>
            <strong>Outcome {index + 1}</strong>
            {(['expected', 'forbidden', 'manual'] as const).map((key, field) =>
              <Field key={key} label={['Expected outcome', 'What must never happen', 'Manual fallback'][field]}
                value={draft[key]} required={started} maxLength={2048}
                onChange={event => change({ ...draft, [key]: event.target.value })} />)}
            <ReviewOptions outcome={draft} change={change} />
          </section>;
        })}
        <div className="task-details-section modal-identity">
          {drafts.length < 100 && <Button type="button" size="sm" onClick={() =>
            setDrafts([...drafts, blank(crypto.randomUUID())])}>Add outcome</Button>}
          {started && <Button type="button" size="sm" onClick={clear}>Clear plan</Button>}
          <a href={'/organizations/' + project!.organizationId + '/projects/' + project!.id + '/workflows'}
            target="_blank" rel="noreferrer">Review workflows</a>
        </div>
      </motion.div>}</AnimatePresence>
    </section> : started ? <><Notice tone="danger" title="Verification unavailable. Clear the plan to use manual QA." />
      <Button type="button" onClick={clear}>Clear plan</Button></> : null,
  };
}
