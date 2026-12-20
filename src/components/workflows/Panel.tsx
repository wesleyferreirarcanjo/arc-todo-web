import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ApiError } from '../../lib/api/client';
import { listWorkflows, type LibraryPage, type WorkflowSummary } from '../../lib/workflows/library';
import type { WorkflowMap } from '../../lib/workflows/map';
import { Button } from '../Button';
import { EmptyState } from '../EmptyState';
import { ErrorAlert } from '../ErrorAlert';
import { coverageLabels, layoutMap } from './SystemMap';

export interface LibraryProps {
  projectId: string;
  projectName: string;
  selectedId?: string;
  selectWorkflow: (id: string, revision: number) => void;
  active?: boolean;
  refreshKey?: number;
}
export function useLibrary(
  projectId: string,
  query: string,
  module: string,
  limit: number,
  refreshKey = 0,
  order = 'recent',
  result = '',
) {
  const [page, setPage] = useState<LibraryPage>();
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  const [cursor, setCursor] = useState<string>();
  useEffect(() => {
    const controller = new AbortController();
    const signal = controller.signal;
    setBusy(true);
    setError('');
    if (!cursor) setPage(undefined);
    listWorkflows(projectId, {
      query,
      module,
      limit,
      order,
      result,
      cursor,
      signal,
    })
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
  }, [
    projectId,
    query,
    module,
    limit,
    refreshKey,
    order,
    result,
    retry,
    cursor,
  ]);
  const counts = page?.moduleCounts ?? [];
  const total = counts.reduce((n, m) => n + m.count, 0);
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
    total,
    counts,
    status,
    busy,
    error,
    more: () => setCursor(page?.nextCursor ?? undefined),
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


export function ListPanel({ projectId, selectedId, selectWorkflow }: LibraryProps) {
  const [query, setQuery] = useState('');
  const { page, status, busy, error, more } = useLibrary(projectId, query, '', 50, 0, 'recent', '');
  const rows = page?.summaries ?? [];
  const groups = [
    ['Needs attention', rows.filter(r => r.lastResult !== 'passed')],
    ['Passing', rows.filter(r => r.lastResult === 'passed')],
  ] as const;
  const empty = !busy && !error && !rows.length && !query;
  return <>
    <h2 className="sr-only">Workflow list</h2>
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
          return <button key={row.workflowId} type="button" className="wf-row"
            aria-current={row.workflowId === selectedId ? 'true' : undefined}
            onClick={() => selectWorkflow(row.workflowId, row.revision)}>
            <span><strong>{row.name}</strong><small>{row.module}</small></span>
            <span className="wf-result" data-tone={tone}>{label}</span>
          </button>;
        })}
      </section>)}
    </div>
    {page?.nextCursor && <Button variant="secondary" disabled={busy} onClick={more}>Show more</Button>}
  </>;
}

type PathProps = {
  projectId: string;
  map: WorkflowMap;
  group: WorkflowMap['groups'][number];
  onBack: () => void;
  onRun: () => void;
  onOffline: () => void;
  onOpenRun: (run: string, failed: boolean) => void;
  inspect: (state?: string, screen?: string) => void;
};
export function PathPanel({ projectId, map, group, onBack, onRun, onOffline, onOpenRun, inspect }: PathProps) {
  const [summary, setSummary] = useState<WorkflowSummary | null>();
  useEffect(() => {
    const controller = new AbortController();
    setSummary(undefined);
    listWorkflows(projectId, { query: group.title, module: group.module, signal: controller.signal })
      .then(page => { if (!controller.signal.aborted) setSummary(page.summaries.find(s => s.workflowId === group.workflowId) ?? null); })
      .catch(error => {
        if (controller.signal.aborted) return;
        console.warn('Could not load the last run', error);
        setSummary(null);
      });
    return () => controller.abort();
  }, [projectId, group.workflowId, group.title, group.module]);
  const states = new Map(map.states.map(s => [s.id, s]));
  const depth = new Map<string, number>();
  const path = [...layoutMap(group.entryId, map.edges, false, false)].flatMap(([id, point]) => {
    depth.set(id, point.incoming ? (depth.get(point.incoming.from) ?? 0) + 1 : 1);
    const state = states.get(id);
    return state ? [{ state, depth: depth.get(id)!, label: point.incoming?.label }] : [];
  });
  const steps = path.reduce((n, p) => n + (p.state.stepIds?.length ?? 0), 0);
  const [label, tone] = resultOf(summary ?? undefined);
  return <>
    <Button variant="link" className="wf-back" onClick={onBack}>‹ Workflows</Button>
    <header className="wf-panel-head">
      <h2>{group.title}</h2>
      {summary && <span className={'badge badge-' + tone}>{label}</span>}
      <small>{path.length} screens  /  {steps} steps</small>
    </header>
    <div className="wf-panel-actions">
      <Button onClick={onRun}>Run workflow</Button>
      <Button variant="secondary" onClick={onOffline}>Run offline</Button>
    </div>
    <section className="wf-group">
      <h3>Last run</h3>
      {summary === undefined ? <span role="status">Loading last run…</span>
        : !summary?.lastRunId ? <p>Not run yet</p>
        : <button type="button" className="wf-row" onClick={() => onOpenRun(summary.lastRunId!, summary.lastResult === 'failed')}>
            <span><strong>Run {summary.lastRunId.slice(0, 8)}</strong><small>Revision {summary.revision}</small></span>
            <span className="wf-result" data-tone={tone}>{label}</span>
          </button>}
    </section>
    <section className="wf-group">
      <h3>Path<span>{path.length}</span></h3>
      {path.map(({ state, depth, label }) => {
        const [text, tone] = coverageLabels[state.coverage] ?? coverageLabels.unknown;
        return <button key={state.id} type="button" className="wf-row" onClick={() => inspect(state.id, state.screenId)}>
          <span>
            <strong>{depth}  {state.title}</strong>
            <small>{[(state.stepIds?.length ?? 0) + ' steps', label].filter(Boolean).join(' · ')}</small>
          </span>
          <span className="wf-result" data-tone={tone}>{text}</span>
        </button>;
      })}
    </section>
  </>;
}
