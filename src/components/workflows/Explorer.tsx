import { useState } from 'react';
import { Button } from '../Button';
import { useLibrary, type LibraryProps } from './Panel';
import './library.css';

export { useLibrary, type LibraryProps };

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
