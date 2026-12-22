import { useEffect, useState } from 'react';
import { CaretLeft, CaretRight, Check, X } from '@phosphor-icons/react';
import { ApiError } from '../../lib/api/client';
import { listWorkflows, type WorkflowRevision, type WorkflowSummary } from '../../lib/workflows/library';
import type { WorkflowMap } from '../../lib/workflows/map';
import { actionLabel, resultKey, resultLabels } from '../../lib/workflows/areas';
import { Button } from '../Button';
import { StepSettings } from './StepSettings';
import { numberedSteps } from './SystemMap';

type Group = WorkflowMap['groups'][number];

/** Latest result of every workflow in the project, keyed by workflow. */
export function useSummaries(projectId: string, reload: unknown) {
  const [rows, setRows] = useState(() => new Map<string, WorkflowSummary>());
  const [error, setError] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    async function load() {
      const all = new Map<string, WorkflowSummary>();
      let cursor: string | undefined;
      do {
        const page = await listWorkflows(projectId, { limit: 50, order: 'recent', cursor, signal });
        for (const row of page.summaries) all.set(row.workflowId, row);
        cursor = page.nextCursor ?? undefined;
      } while (cursor);
      if (signal.aborted) return;
      setRows(all);
      setError('');
    }
    load().catch(err => {
      if (!signal.aborted) setError(err instanceof ApiError && err.status === 403
        ? 'Ask a project owner for access.' : 'Results could not load.');
    });
    return () => controller.abort();
  }, [projectId, reload]);
  return { rows, error };
}

export function WorkflowHead({ group, revision, summary, page, onRun, onOffline, onOpenRun, onClose }: {
  group: Group;
  revision?: WorkflowRevision;
  summary?: WorkflowSummary;
  /** On phones this is the page heading, above the map. */
  page?: boolean;
  onRun: () => void;
  onOffline: () => void;
  onOpenRun: (run: string, failed: boolean) => void;
  onClose?: () => void;
}) {
  const Heading = page ? 'h1' : 'h2';
  const current = summary?.revision === group.revision ? summary : undefined;
  const [label] = resultLabels[resultKey(current)] ?? resultLabels.none;
  const count = numberedSteps(revision?.draft).length;
  return <header className="wm-head">
    <Heading>{group.title}</Heading>
    {onClose && <Button variant="quiet" className="wm-close" aria-label="Close workflow" onClick={onClose}><X aria-hidden /></Button>}
    <p>{[count && (count === 1 ? '1 step' : count + ' steps'), 'revision ' + group.revision, label.toLowerCase()].filter(Boolean).join(', ')}</p>
    <div className="wm-actions">
      <Button onClick={onRun}>Run workflow</Button>
      <Button variant="secondary" onClick={onOffline}>Run offline</Button>
    </div>
    {current?.lastRunId && <Button variant="link" className="wm-last"
      onClick={() => onOpenRun(current.lastRunId!, current.lastResult === 'failed')}>
      {current.lastResult === 'running' ? 'Watch run' : 'View result'}
    </Button>}
  </header>;
}

export function StepPanel({ revision, map, stepId, onStep, onOpen, onDetails, onSaved, onReload }: {
  revision: WorkflowRevision;
  map: WorkflowMap;
  stepId?: string | null;
  onStep: (id: string) => void;
  onOpen: (workflowId: string, revision: number, step?: string) => void;
  onDetails: (step: string) => void;
  onSaved: (value: WorkflowRevision) => void;
  onReload: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const { draft } = revision;
  const steps = numberedSteps(draft);
  const step = steps.find(s => s.id === stepId) ?? steps.find(s => s.id === draft.entry) ?? steps[0];
  useEffect(() => setEditing(false), [step?.id]);
  if (!step) return <p>No steps yet.</p>;
  if (editing) return <StepSettings revision={revision} stepId={step.id} onSaved={onSaved} onReload={onReload}
    onCancel={() => { setEditing(false); requestAnimationFrame(() => document.querySelector<HTMLElement>('.wm-edit')?.focus()); }} />;
  const index = steps.indexOf(step);
  const state = map.states.find(s => (s.members ?? []).some(m => m.workflowId === revision.workflowId && m.stepIds.includes(step.id)));
  const others = map.groups.flatMap(g => {
    const member = g.workflowId !== revision.workflowId && state?.members?.find(m => m.workflowId === g.workflowId);
    return member ? [{ group: g, step: member.stepIds[0] }] : [];
  });
  const checks = (title: string, items: string[], Icon: typeof Check) => items.length > 0 && <>
    <h4>{title}</h4>
    <ul className="wm-checks">{items.map(item => <li key={item}><Icon aria-hidden />{item}</li>)}</ul>
  </>;
  return <section className="wm-step" key={step.id}>
    <header>
      <h3 aria-live="polite">{index + 1}. {actionLabel(step.action, step.target)}</h3>
      <Button variant="secondary" className="wm-edit" onClick={() => setEditing(true)}>Edit step</Button>
    </header>
    {checks('Should appear', step.outcome.expected, Check)}
    {checks('Must not appear', step.outcome.forbidden, X)}
    {others.length > 0 && <>
      <h4>This screen is also in</h4>
      <ul className="wm-others">{others.map(({ group, step }) => <li key={group.workflowId}>
        <button type="button" onClick={() => onOpen(group.workflowId, group.revision, step)}>
          <strong>{group.title}</strong><small>{group.module}</small>
        </button>
      </li>)}</ul>
    </>}
    <footer>
      <Button variant="secondary" aria-label="Previous step" disabled={!index} onClick={() => onStep(steps[index - 1].id)}><CaretLeft aria-hidden /></Button>
      <Button variant="secondary" aria-label="Next step" disabled={index === steps.length - 1} onClick={() => onStep(steps[index + 1].id)}><CaretRight aria-hidden /></Button>
      <Button variant="link" onClick={() => onDetails(step.id)}>Evidence and changes</Button>
    </footer>
  </section>;
}
