import { useId, useMemo, useState } from 'react';
import { indexDoc } from '../../lib/design/editorReducer';
import { parseLivePaste, type LivePasteResult } from '../../lib/design/livePaste';
import { impactOf, planCombine, type EditScope } from '../../lib/design/review';
import type { DesignDoc } from '../../types/design';
import { Button } from '../Button';
import type { DesignReviewApi } from './useDesignReview';

interface ReviewPanelProps {
  review: DesignReviewApi;
  /** Saved page version the editor last confirmed. */
  version: number;
  /** Editor doc (accepted state) and its resolved form (copies expanded). */
  base: DesignDoc;
  resolved: DesignDoc;
  selection: string[];
}

const SCOPES: { value: EditScope; label: string }[] = [
  { value: 'instance', label: 'This copy' },
  { value: 'main', label: 'Main component' },
  { value: 'all', label: 'All copies' },
];

const touchesCopy = (ops: { op: string; id?: string }[]) => ops.some((o) => o.op === 'update' && o.id?.includes('/'));

/** Live paste and Proposals (alternatives, combine, scope); rendered inside the review tray's More. */
export function ReviewPanel({ review, version, base, resolved, selection }: ReviewPanelProps) {
  const { state, dispatch, branch, projection } = review;
  const ids = useId();
  const [paste, setPaste] = useState('');
  const [pending, setPending] = useState<Extract<LivePasteResult, { ok: true }> | null>(null);
  const [pasteError, setPasteError] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [combineFrom, setCombineFrom] = useState('');

  const index = useMemo(() => indexDoc(resolved), [resolved]);
  const issues = new Map(projection.issues.map((i) => [i.changeId, i.message]));
  const combineSource = state.branches.find((b) => b.id === combineFrom && b.id !== branch.id);
  const combinePlan = combineSource ? planCombine(branch.changes, combineSource.changes) : null;
  const firstSelected = selection[0] ? index.get(selection[0]) : undefined;

  function preview(text: string) {
    const target = firstSelected?.node.type === 'board' && !firstSelected.node.view?.inner
      ? { parentId: firstSelected.node.id, at: { x: 0, y: 0 } }
      : { parentId: null, at: { x: resolved.nodes.reduce((m, n) => Math.max(m, n.x + n.w), 0) + 80, y: 0 } };
    const result = parseLivePaste(text, { baseVersion: version, ...target });
    if (!result.ok) {
      setPasteError(result.error);
      setPending(null);
      return;
    }
    setPasteError(null);
    if (result.warnings.length > 0) setPending(result);
    else addPasted(result);
  }

  function addPasted(result: Extract<LivePasteResult, { ok: true }>) {
    dispatch({
      type: 'addChange',
      change: {
        id: crypto.randomUUID(),
        label: result.label,
        source: result.source,
        ops: result.ops,
        enabled: true,
        baseVersion: result.baseVersion,
        scope: 'instance',
      },
    });
    dispatch({ type: 'setView', view: 'draft' });
    setPending(null);
    setPaste('');
    setStatus('Added to draft');
  }

  return (
    <>
      <p className="sr-only" role="status" aria-live="polite">
        {status}
      </p>
      <section className="design-section" aria-labelledby={`${ids}-paste`}>
        <details>
          <summary id={`${ids}-paste`}>Live paste</summary>
          <form
            className="design-comment-form"
            onSubmit={(e) => {
              e.preventDefault();
              preview(paste);
            }}
          >
            <label htmlFor={`${ids}-paste-input`}>Agent reply or HTML and CSS</label>
            <textarea
              id={`${ids}-paste-input`}
              rows={5}
              value={paste}
              spellCheck={false}
              aria-invalid={pasteError ? true : undefined}
              aria-describedby={pasteError ? `${ids}-paste-error` : undefined}
              onChange={(e) => setPaste(e.target.value)}
            />
            {pasteError && (
              <p id={`${ids}-paste-error`} className="design-panel-error" role="alert">
                {pasteError}
              </p>
            )}
            {pending ? (
              <>
                <ul className="design-review-warnings" aria-label="Conversion warnings">
                  {pending.warnings.map((w) => (
                    <li key={w}>{w}</li>
                  ))}
                </ul>
                <div className="design-comment-actions">
                  <Button size="sm" onClick={() => addPasted(pending)}>
                    Add anyway
                  </Button>
                  <Button size="sm" variant="secondary" onClick={() => setPending(null)}>
                    Cancel
                  </Button>
                </div>
              </>
            ) : (
              <div className="design-comment-actions">
                <Button size="sm" type="submit" disabled={!paste.trim()}>
                  Add to draft
                </Button>
              </div>
            )}
          </form>
        </details>
      </section>

      <section className="design-section" aria-labelledby={`${ids}-alts`}>
        <div className="design-section-head">
          <h3 id={`${ids}-alts`}>Proposals</h3>
          <div className="design-header-group" role="group" aria-label="Proposal history">
            <Button size="sm" variant="secondary" disabled={branch.past.length === 0} onClick={() => dispatch({ type: 'undo' })}>
              Undo
            </Button>
            <Button size="sm" variant="secondary" disabled={branch.future.length === 0} onClick={() => dispatch({ type: 'redo' })}>
              Redo
            </Button>
          </div>
        </div>
        <div className="design-field">
          <label htmlFor={`${ids}-branch`}>Alternative</label>
          <select
            id={`${ids}-branch`}
            className="design-review-select"
            value={branch.id}
            onChange={(e) => dispatch({ type: 'selectBranch', branchId: e.target.value })}
          >
            {state.branches.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name} ({b.changes.length})
              </option>
            ))}
          </select>
        </div>
        <div className="design-chips">
          <Button size="sm" variant="secondary" onClick={() => dispatch({ type: 'addBranch', name: '' })}>
            New
          </Button>
          <Button size="sm" variant="secondary" onClick={() => dispatch({ type: 'fork', branchId: branch.id })}>
            Branch
          </Button>
          <Button size="sm" variant="secondary" disabled={branch.changes.length === 0} onClick={() => dispatch({ type: 'reset' })}>
            Reset
          </Button>
          <Button size="sm" variant="secondary" disabled={state.branches.length < 2} onClick={() => dispatch({ type: 'removeBranch', branchId: branch.id })}>
            Delete
          </Button>
        </div>
        {state.branches.length > 1 && (
          <div className="design-field">
            <label htmlFor={`${ids}-combine`}>Combine from</label>
            <select id={`${ids}-combine`} className="design-review-select" value={combineFrom} onChange={(e) => setCombineFrom(e.target.value)}>
              <option value="">Choose an alternative</option>
              {state.branches
                .filter((b) => b.id !== branch.id)
                .map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
            </select>
          </div>
        )}
        {combineSource && combinePlan && (
          <div className="design-comment-form" role="group" aria-label="Combine">
            <p className="design-hint">
              {combinePlan.clean.length} combine cleanly
              {combinePlan.clashes.length > 0 ? `, ${combinePlan.clashes.length} conflict` : ''}.
            </p>
            {combinePlan.clashes.map((c) => (
              <p key={c.incoming.id} className="design-review-conflict">
                Conflict: "{c.incoming.label}". {c.reason}
              </p>
            ))}
            <div className="design-comment-actions">
              <Button
                size="sm"
                onClick={() => {
                  dispatch({ type: 'combine', fromId: combineSource.id, prefer: 'current' });
                  setCombineFrom('');
                }}
              >
                {combinePlan.clashes.length > 0 ? 'Keep mine' : 'Combine'}
              </Button>
              {combinePlan.clashes.length > 0 && (
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => {
                    dispatch({ type: 'combine', fromId: combineSource.id, prefer: 'incoming' });
                    setCombineFrom('');
                  }}
                >
                  Use theirs
                </Button>
              )}
            </div>
          </div>
        )}
        {branch.changes.length === 0 && <p className="design-hint">No changes yet. Paste a proposal or connect an agent.</p>}
        <ul className="design-review-changes">
          {branch.changes.map((change) => {
            const stale = change.baseVersion !== version;
            const problem = issues.get(change.id);
            const impact = impactOf(base, change);
            return (
              <li key={change.id}>
                <label className="design-check">
                  <input type="checkbox" checked={change.enabled} onChange={() => dispatch({ type: 'toggle', changeId: change.id })} />
                  <span className="design-review-change-label">{change.label}</span>
                </label>
                <p className="design-hint">
                  {change.source === 'agent' ? `From ${change.agent ?? 'agent'}` : change.source === 'markup' ? 'From markup' : 'Pasted'}
                  {` · ${impact.count} ${impact.count === 1 ? 'layer' : 'layers'}`}
                  {impact.copies > 0 ? ` and ${impact.copies} copies` : ''}
                  {stale ? ' · older page version' : ''}
                </p>
                {problem && <p className="design-review-conflict">Doesn't apply: {problem}</p>}
                <div className="design-comment-actions">
                  {touchesCopy(change.ops) && (
                    <>
                      <label className="sr-only" htmlFor={`${ids}-scope-${change.id}`}>
                        Apply to
                      </label>
                      <select
                        id={`${ids}-scope-${change.id}`}
                        className="design-review-select"
                        value={change.scope}
                        onChange={(e) => dispatch({ type: 'setScope', changeId: change.id, scope: e.target.value as EditScope })}
                      >
                        {SCOPES.map((s) => (
                          <option key={s.value} value={s.value}>
                            {s.label}
                          </option>
                        ))}
                      </select>
                    </>
                  )}
                  <Button size="sm" variant="secondary" onClick={() => dispatch({ type: 'reject', changeId: change.id })}>
                    Reject
                  </Button>
                </div>
              </li>
            );
          })}
        </ul>
      </section>
    </>
  );
}
