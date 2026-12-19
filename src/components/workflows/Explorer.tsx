import { useEffect, useState } from 'react';
import { ApiError } from '../../lib/api/client';
import { listWorkflows, type LibraryPage } from '../../lib/workflows/library';
import { Button } from '../Button';
import { ErrorAlert } from '../ErrorAlert';
import './library.css';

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
    more: () => setCursor(page?.nextCursor ?? undefined),
  };
}

type Props = LibraryProps & {
  openLibrary: (module?: string) => void;
  onHide: () => void;
};
export function Explorer(props: Props) {
  const [query, setQuery] = useState('');
  return (
    <aside className="wf-explorer" aria-label="Explorer">
      <header>
        <strong>Explorer</strong>
        <Button variant="quiet" onClick={props.onHide}>
          Hide
        </Button>
      </header>
      <input
        type="search"
        aria-label="Search explorer"
        value={query}
        placeholder="Search workflows"
        onChange={(e) => setQuery(e.target.value)}
      />
      <Groups
        key={JSON.stringify([props.projectId, query, props.refreshKey])}
        {...props}
        query={query}
      />
      <Button variant="secondary" onClick={() => props.openLibrary()}>
        Open library
      </Button>
    </aside>
  );
}
function Groups(props: Props & { query: string }) {
  const { projectId, projectName, query, openLibrary, selectedId } = props;
  const { counts, total, status, page } = useLibrary(projectId, query, '', 4);
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  return (
    <div className="wf-groups">
      <small>
        {projectName}  /  {total.toLocaleString()} workflows
      </small>
      <Button variant="quiet" onClick={() => openLibrary()}>
        All workflows <span>{total.toLocaleString()}</span>
      </Button>
      {status}
      {counts.map(({ module, count }) => {
        const open =
          expanded[module] ??
          (!!query ||
            !!page?.summaries.some(
              (s) => s.module === module && s.workflowId === selectedId,
            ));
        return (
          <div key={module}>
            <Button
              variant="quiet"
              aria-expanded={open}
              onClick={() => setExpanded({ ...expanded, [module]: !open })}
            >
              {open ? '⌄' : '›'}　{module}
              <span>{count}</span>
            </Button>
            {open && <Journeys {...props} module={module} count={count} />}
          </div>
        );
      })}
    </div>
  );
}
function Journeys({
  projectId,
  query,
  module,
  count,
  selectedId,
  selectWorkflow,
  openLibrary,
}: Props & { query: string; module: string; count: number }) {
  const { status, page } = useLibrary(projectId, query, module, 4);
  return (
    <div className="wf-journeys">
      {status}
      {page?.summaries.map((row) => (
        <Button
          variant="quiet"
          key={row.workflowId}
          aria-current={selectedId === row.workflowId ? 'true' : undefined}
          onClick={() => selectWorkflow(row.workflowId, row.revision)}
        >
          <svg aria-hidden="true" viewBox="0 0 18 18" width="18" height="18"
            fill="none" stroke="currentColor" strokeWidth="1.55"
            strokeLinecap="round" strokeLinejoin="round">
            <path d="M2 5h14M7 5v8h9M13 2l3 3-3 3M13 10l3 3-3 3" />
          </svg>
          {row.name}
        </Button>
      ))}
      {page?.nextCursor && (
        <Button variant="link" onClick={() => openLibrary(module)}>
          View all {count}
        </Button>
      )}
    </div>
  );
}
