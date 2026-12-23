import { useMemo, useState } from 'react';
import { indexDoc } from '../../lib/design/editorReducer';
import { parseLivePaste, type LivePasteResult } from '../../lib/design/livePaste';
import { impactOf, planCombine, type EditScope } from '../../lib/design/review';
import type { DesignDoc } from '../../types/design';
import { Button, Checkbox, Field, GroupLabel, IconButton, Select } from 'arc-frontend/react';
import { Fold } from './Fold';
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
      <Fold text="Live paste">
          <form
            className="design-stack"
            onSubmit={(e) => {
              e.preventDefault();
              preview(paste);
            }}
          >
            <Field as="textarea" size="sm" label="Agent reply or HTML and CSS" rows={5} value={paste} spellCheck={false}
              error={pasteError ?? undefined} onChange={(e) => setPaste(e.target.value)} />
            {pending ? (
              <>
                <ul className="design-review-warnings" aria-label="Conversion warnings">
                  {pending.warnings.map((w) => (
                    <li key={w}>{w}</li>
                  ))}
                </ul>
                <div className="design-chips">
                  <Button variant="primary" size="sm" onClick={() => addPasted(pending)}>
                    Add anyway
                  </Button>
                  <Button size="sm" onClick={() => setPending(null)}>
                    Cancel
                  </Button>
                </div>
              </>
            ) : (
              <div className="design-chips">
                <Button variant="primary" size="sm" type="submit" disabled={!paste.trim()}>
                  Add to draft
                </Button>
              </div>
            )}
          </form>
      </Fold>

      <section className="design-stack" aria-label="Proposals">
        <GroupLabel level={3} inset="none" text="Proposals" actions={
          <div className="design-header-group" role="group" aria-label="Proposal history">
            <IconButton size="sm" variant="quiet" icon="undo" label="Undo" disabled={branch.past.length === 0} onClick={() => dispatch({ type: 'undo' })} />
            <IconButton size="sm" variant="quiet" icon="redo" label="Redo" disabled={branch.future.length === 0} onClick={() => dispatch({ type: 'redo' })} />
          </div>} />
        <Select size="sm" label="Alternative" value={branch.id} onSelect={(branchId) => dispatch({ type: 'selectBranch', branchId })}
          options={state.branches.map((b) => ({ value: b.id, label: `${b.name} (${b.changes.length})` }))} />
        <div className="design-chips">
          <Button size="sm" onClick={() => dispatch({ type: 'addBranch', name: '' })}>
            New
          </Button>
          <Button size="sm" onClick={() => dispatch({ type: 'fork', branchId: branch.id })}>
            Branch
          </Button>
          <Button size="sm" disabled={branch.changes.length === 0} onClick={() => dispatch({ type: 'reset' })}>
            Reset
          </Button>
          <Button size="sm" disabled={state.branches.length < 2} onClick={() => dispatch({ type: 'removeBranch', branchId: branch.id })}>
            Delete
          </Button>
        </div>
        {state.branches.length > 1 && (
          <Select size="sm" label="Combine from" placeholder="Choose an alternative" value={combineFrom} onSelect={setCombineFrom}
            options={state.branches.filter((b) => b.id !== branch.id).map((b) => ({ value: b.id, label: b.name }))} />
        )}
        {combineSource && combinePlan && (
          <div className="design-stack" role="group" aria-label="Combine">
            <p className="design-hint">
              {combinePlan.clean.length} combine cleanly
              {combinePlan.clashes.length > 0 ? `, ${combinePlan.clashes.length} conflict` : ''}.
            </p>
            {combinePlan.clashes.map((c) => (
              <p key={c.incoming.id} className="design-review-conflict">
                Conflict: "{c.incoming.label}". {c.reason}
              </p>
            ))}
            <div className="design-chips">
              <Button variant="primary"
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
                <Checkbox label={change.label} checked={change.enabled} onChange={() => dispatch({ type: 'toggle', changeId: change.id })} />
                <p className="design-hint">
                  {change.source === 'agent' ? `From ${change.agent ?? 'agent'}` : change.source === 'markup' ? 'From markup' : 'Pasted'}
                  {` · ${impact.count} ${impact.count === 1 ? 'layer' : 'layers'}`}
                  {impact.copies > 0 ? ` and ${impact.copies} copies` : ''}
                  {stale ? ' · older page version' : ''}
                </p>
                {problem && <p className="design-review-conflict">Doesn't apply: {problem}</p>}
                <div className="design-chips">
                  {touchesCopy(change.ops) && (
                    <Select size="sm" label="Apply to" hideLabel value={change.scope} options={SCOPES}
                      onSelect={(scope) => dispatch({ type: 'setScope', changeId: change.id, scope: scope as EditScope })} />
                  )}
                  <Button size="sm" onClick={() => dispatch({ type: 'reject', changeId: change.id })}>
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
