import { useEffect, useRef, useState } from 'react';
import {
  getRevision,
  type WorkflowSummary,
  type WorkflowDraft,
} from '../../lib/workflows/library';
import { Button } from '../Button';
import { Select } from '../Select';
import { useLibrary, type LibraryProps } from './Explorer';
import { readMap } from '../../lib/workflows/map';
import type { InspectionState } from '../../lib/workflows/openPreview';
import { Thumbnail } from './VisitInspector';

type Props = LibraryProps & { module?: string };
export function Library(props: Props) {
  return (
    <Collection
      {...props}
      key={JSON.stringify([props.projectId, props.module])}
    />
  );
}
function Collection(props: Props) {
  const [query, setQuery] = useState('');
  const [module, setModule] = useState(props.module ?? '');
  const [order, setOrder] = useState('recent');
  const [result, setResult] = useState('');
  const opened = useRef<HTMLButtonElement | null>(null);
  const active = props.active ?? true;
  useEffect(() => {
    if (active) opened.current?.focus({ preventScroll: true });
  }, [active]);
  return (
    <section className="wf-library" hidden={!active}>
      <h1>Workflow library</h1>
      <label className="wf-search">
        Search workflows
        <input
          type="search"
          value={query}
          placeholder="Name, page or action"
          onChange={(e) => setQuery(e.target.value)}
        />
      </label>
      <Rows
        key={JSON.stringify([query, module, result, order, props.refreshKey])}
        {...props}
        query={query}
        module={module}
        result={result}
        order={order}
        setModule={setModule}
        setOrder={setOrder}
        setResult={setResult}
        onOpen={(button, row) => {
          opened.current = button;
          props.selectWorkflow(row.workflowId, row.revision);
        }}
      />
    </section>
  );
}
function Rows({
  projectId,
  projectName,
  query,
  module,
  result,
  order,
  setModule,
  setOrder,
  setResult,
  onOpen,
}: Props & {
  query: string;
  module: string;
  result: string;
  order: string;
  setModule: (v: string) => void;
  setOrder: (v: string) => void;
  setResult: (v: string) => void;
  onOpen: (button: HTMLButtonElement, row: WorkflowSummary) => void;
}) {
  const { counts, total, page, busy, status, more } = useLibrary(
    projectId,
    query,
    module,
    6,
    0,
    order,
    result,
  );
  const size = module
    ? (counts.find((m) => m.module === module)?.count ?? 0)
    : total;
  return (
    <>
      <div className="wf-count">
        {projectName}{'  /  '}
        {page
          ? total.toLocaleString() +
            ' workflows in ' +
            counts.length +
            ' modules'
          : '…'}
      </div>
      <div className="wf-filters">
        <div>
          Module
          <Select
            aria-label="Module"
            value={module}
            onChange={setModule}
            options={[
              { value: '', label: 'All modules' },
              ...[
                ...new Set([
                  ...counts.map((m) => m.module),
                  ...(module ? [module] : []),
                ]),
              ].map((value) => ({ value, label: value })),
            ]}
          />
        </div>
        <div>
          Result
          <Select
            aria-label="Result"
            value={result}
            onChange={setResult}
            options={[
              { value: '', label: 'Any result' },
              { value: 'passed', label: 'Passed' },
              { value: 'failed', label: 'Failed' },
              { value: 'running', label: 'Running' },
              { value: 'blocked', label: 'Blocked' },
              { value: 'none', label: 'Not run' },
            ]}
          />
        </div>
        <div>
          Order
          <Select
            aria-label="Order"
            value={order}
            onChange={setOrder}
            options={[
              { value: 'recent', label: 'Recently changed' },
              { value: 'name', label: 'Name' },
            ]}
          />
        </div>
      </div>
      <div className="wf-results" aria-busy={busy}>
        <div className="wf-columns" aria-hidden="true">
          <span>Workflow</span>
          <span>Path preview</span>
          <span>Coverage</span>
          <span>Last result</span>
        </div>
        {page?.summaries.map((row) => (
          <Row
            key={row.revisionId ?? row.workflowId}
            projectId={projectId}
            row={row}
            onOpen={onOpen}
          />
        ))}
        {status}
        {page && (
          <footer>
            <small>
              Showing {page.summaries.length} of {size.toLocaleString()}{' '}
              workflows
            </small>
            {page.nextCursor && (
              <Button variant="secondary" disabled={busy} onClick={more}>
                Show more
              </Button>
            )}
          </footer>
        )}
      </div>
    </>
  );
}
function Row({
  projectId,
  row,
  onOpen,
}: {
  projectId: string;
  row: WorkflowSummary;
  onOpen: (button: HTMLButtonElement, row: WorkflowSummary) => void;
}) {
  const [draft, setDraft] = useState<WorkflowDraft | null>();
  const [states, setStates] = useState<InspectionState[]>([]);
  useEffect(() => {
    setStates([]);
    if (!row.lastRunId || !draft?.screens.slice(0, 3).some(s => !s.maskedImageRef)) return;
    const controller = new AbortController();
    const query = new URLSearchParams({
      workflow: row.workflowId, revision: String(row.revision), runId: row.lastRunId,
    });
    readMap(projectId, query, controller.signal)
      .then(map => { if (!controller.signal.aborted) setStates(map.states); })
      .catch(error => { if (!controller.signal.aborted) console.warn('Could not load workflow previews', error); });
    return () => controller.abort();
  }, [draft, projectId, row.workflowId, row.revision, row.lastRunId]);
  useEffect(() => {
    const controller = new AbortController();
    getRevision(projectId, row.workflowId, row.revision, controller.signal)
      .then((r) => {
        if (!controller.signal.aborted) setDraft(r.draft);
      })
      .catch(() => {
        if (!controller.signal.aborted) setDraft(null);
      });
    return () => controller.abort();
  }, [projectId, row.workflowId, row.revision]);
  return (
    <article className="wf-columns">
      <div>
        <strong>{row.name}</strong>
        <small>{row.module}</small>
      </div>
      <div className="wf-strip">
        {draft?.screens
          .slice(0, 3)
          .map((screen, index) => {
            const state = states.find(s => s.screenId === screen.id &&
              (s.visits?.some(v => v.before || (v.action === 'navigate' && v.after)) || s.resultVisit?.after));
            return [
              index > 0 && <i key={screen.id + '-link'} aria-hidden="true" />,
              screen.maskedImageRef ? (
                <img key={screen.id} src={'/' + screen.maskedImageRef} alt={screen.id} />
              ) : state ? (
                <Thumbnail key={screen.id} project={projectId} state={state} />
              ) : (
                <span key={screen.id}>{screen.id}</span>
              ),
            ];
          })}
        {draft && draft.screens.length > 3 && (
          <small>+{draft.screens.length - 3}</small>
        )}
      </div>
      <div className="wf-coverage">
        <span>{row.module}  /  </span>
        {draft
          ? draft.screens.length +
            ' screens  /  ' +
            draft.steps.length +
            ' steps'
          : draft === null
            ? 'Preview unavailable'
            : 'Loading…'}
      </div>
      <span className="wf-state" data-result={row.lastResult || 'none'} data-success={row.lastResult === 'passed'}>
        {row.lastResult
          ? row.lastResult[0].toUpperCase() + row.lastResult.slice(1)
          : 'Not run'}
      </span>
      <Button
        variant="link"
        aria-label={'Open ' + row.name}
        onClick={(e) => onOpen(e.currentTarget, row)}
      >
        Open
      </Button>
    </article>
  );
}
