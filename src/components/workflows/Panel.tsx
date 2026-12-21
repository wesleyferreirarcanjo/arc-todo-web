import { useEffect, useState } from 'react';
import { Play } from '@phosphor-icons/react';
import { Link } from 'react-router-dom';
import { ApiError } from '../../lib/api/client';
import { listWorkflows, type LibraryPage, type WorkflowSummary } from '../../lib/workflows/library';
import type { WorkflowMap } from '../../lib/workflows/map';
import { Button } from '../Button';
import { EmptyState } from '../EmptyState';
import { ErrorAlert } from '../ErrorAlert';


interface ListProps {
  projectId: string;
  selectedId?: string;
  map?: WorkflowMap;
  group?: WorkflowMap['groups'][number];
  onRun: (id: string, revision: number) => void;
  onOffline: () => void;
  onOpenRun: (run: string, failed: boolean, id: string, revision: number) => void;
  selectWorkflow: (id: string, revision: number) => void;
}
function useLibrary(projectId: string, query: string) {
  const [page, setPage] = useState<LibraryPage>();
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  // A cursor belongs to one search: a new query starts again from the first page.
  const key = `${projectId}\n${query}`;
  const [next, setNext] = useState<{ key: string; cursor: string }>();
  const cursor = next?.key === key ? next.cursor : undefined;
  useEffect(() => {
    const controller = new AbortController();
    const signal = controller.signal;
    setBusy(true);
    setError('');
    if (!cursor) setPage(undefined);
    listWorkflows(projectId, { query, limit: 50, order: 'recent', cursor, signal })
      .then((data) => {
        if (signal.aborted) return;
        setPage((prev) =>
          cursor && prev
            ? {
                ...data,
                summaries: [
                  ...new Map(
                    [...prev.summaries, ...data.summaries].map((row) => [
                      row.workflowId,
                      row,
                    ]),
                  ).values(),
                ],
              }
            : data,
        );
      })
      .catch((err) => {
        if (!signal.aborted)
          setError(
            err instanceof ApiError && err.status === 403
              ? 'Ask a project owner for access.'
              : 'Workflows could not load. Try again.',
          );
      })
      .finally(() => {
        if (!signal.aborted) setBusy(false);
      });
    return () => controller.abort();
  }, [projectId, query, retry, cursor]);
  const status = error ? (
    <ErrorAlert>
      {error}{' '}
      <Button variant="link" onClick={() => setRetry((n) => n + 1)}>
        Retry
      </Button>
    </ErrorAlert>
  ) : busy ? (
    <span role="status">Loading workflows…</span>
  ) : !page?.summaries.length ? (
    <p>No workflows found.</p>
  ) : null;
  return {
    page,
    status,
    busy,
    error,
    more: () => page?.nextCursor && setNext({ key, cursor: page.nextCursor }),
  };
}

const results: Record<string, [label: string, tone: string]> = {
  passed: ['Passed', 'success'],
  failed: ['Failed', 'danger'],
  running: ['Running', 'info'],
  blocked: ['Blocked', 'warning'],
};
export const resultOf = (row?: Pick<WorkflowSummary, 'lastResult'>) =>
  results[row?.lastResult ?? ''] ?? ['Not run', 'neutral'];


export function ListPanel({ projectId, selectedId, selectWorkflow, map, group, onRun, onOffline, onOpenRun }: ListProps) {
  const [query, setQuery] = useState('');
  const { page, status, busy, error, more } = useLibrary(projectId, query);
  const rows = page?.summaries ?? [];
  const others = rows.filter(row => row.workflowId !== group?.workflowId);
  const groups = [
    ['Needs attention', others.filter(r => r.lastResult === 'failed' || r.lastResult === 'blocked')],
    ['In progress', others.filter(r => r.lastResult === 'running')],
    ['Not run yet', others.filter(r => !r.lastResult)],
    ['Passing', others.filter(r => r.lastResult === 'passed')],
  ] as const;
  const selected = rows.find(row => row.workflowId === selectedId && row.revision === group?.revision);
  const [label, tone] = resultOf(selected);
  const members = map?.states.flatMap(state => state.members?.filter(m => m.workflowId === selectedId) ?? []) ?? [];
  const steps = new Set(members.flatMap(m => m.stepIds)).size;
  function resultLink(row: WorkflowSummary, expanded: boolean) {
    const running = row.lastResult === 'running';
    const action = running ? 'Watch run' : 'View result';
    return row.lastRunId && <Button variant="link" className="wf-last"
      aria-label={expanded ? action : action + ' for ' + row.name}
      onClick={() => onOpenRun(row.lastRunId!, row.lastResult === 'failed', row.workflowId, row.revision)}>
      {action}
    </Button>;
  }
  const card = group && <section key={group.workflowId} className="wf-row wf-selected" aria-current="true">
    <header className="wf-panel-head">
      <h3>{selected?.name ?? group.title}</h3>
      {selected && <span className={'badge badge-' + tone}>{label}</span>}
      <small>{selected?.module ?? group.module}{members.length > 0 && <>  /  {members.length} screens  /  {steps} steps</>}</small>
    </header>
    <div className="wf-panel-actions">
      <Button onClick={() => onRun(group.workflowId, group.revision)}><Play weight="fill" aria-hidden />Run workflow</Button>
      <Button variant="secondary" onClick={onOffline}>Run offline</Button>
    </div>
    {selected && resultLink(selected, true)}
  </section>;
  const empty = !busy && !error && !rows.length && !query;
  return <>
    <div className="wf-list-heading">
      <h2>Workflow list</h2>
      {!group && !empty && <p>Select a workflow to see its path.</p>}
    </div>
    {card}
    <label className="wf-search">
      Search workflows
      <input type="search" value={query} placeholder="Name or module" onChange={e => setQuery(e.target.value)} />
    </label>
    {empty ? <EmptyState title="No workflows yet" body="Record one from the Arc extension."
      action={<Link to="/workflows">Open the Workflows hub</Link>} /> : status}
    <div aria-busy={busy}>
      {groups.map(([title, list]) => list.length > 0 && <section key={title} className="wf-group">
        <h3>{title}<span>{list.length}</span></h3>
        {list.map(row => {
          const [label, tone] = resultOf(row);
          return <div key={row.workflowId} className="wf-choice">
            <button type="button" className="wf-row"
              aria-current={row.workflowId === selectedId ? 'true' : undefined}
              onClick={() => selectWorkflow(row.workflowId, row.revision)}>
              <strong>{row.name}</strong>
              <small>{row.module}</small>
              <span className="wf-result" data-tone={tone}>{label}</span>
            </button>
            <div className="wf-choice-actions">
              <Button variant="secondary" size="sm" aria-label={'Run ' + row.name} onClick={() => onRun(row.workflowId, row.revision)}>
                <Play weight="fill" aria-hidden />Run
              </Button>
              {resultLink(row, false)}
            </div>
          </div>;
        })}
      </section>)}
    </div>
    {page?.nextCursor && <Button variant="secondary" disabled={busy} onClick={more}>Show more</Button>}
  </>;
}
