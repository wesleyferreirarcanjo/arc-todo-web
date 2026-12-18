import { useEffect, useId, useMemo, useState } from 'react';
import { indexDoc } from '../../lib/design/editorReducer';
import { parseLivePaste, type LivePasteResult } from '../../lib/design/livePaste';
import {
  acceptChanges,
  buildSelectionContext,
  formatRequest,
  impactOf,
  missingPins,
  planCombine,
  type EditScope,
} from '../../lib/design/review';
import type { DesignDoc } from '../../types/design';
import { Button } from '../Button';
import type { DesignReviewApi } from './useDesignReview';

interface ReviewPanelProps {
  review: DesignReviewApi;
  page: { id: string; name: string };
  /** Saved page version the editor last confirmed. */
  version: number;
  /** Editor doc (accepted state) and its resolved form (copies expanded). */
  base: DesignDoc;
  resolved: DesignDoc;
  selection: string[];
  onSelect: (ids: string[]) => void;
  onCenter: (id: string) => void;
  /** Hands the accepted doc to the editor as one undoable step. */
  onAccept: (doc: DesignDoc) => void;
}

const SCOPES: { value: EditScope; label: string }[] = [
  { value: 'instance', label: 'This copy' },
  { value: 'main', label: 'Main component' },
  { value: 'all', label: 'All copies' },
];

const touchesCopy = (ops: { op: string; id?: string }[]) => ops.some((o) => o.op === 'update' && o.id?.includes('/'));

export function ReviewPanel({ review, page, version, base, resolved, selection, onSelect, onCenter, onAccept }: ReviewPanelProps) {
  const { state, dispatch, branch, projection, pairing, invite } = review;
  const ids = useId();
  const [paste, setPaste] = useState('');
  const [pending, setPending] = useState<Extract<LivePasteResult, { ok: true }> | null>(null);
  const [pasteError, setPasteError] = useState<string | null>(null);
  const [manualCopy, setManualCopy] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [acceptError, setAcceptError] = useState<{ text: string; stale: boolean } | null>(null);
  const [combineFrom, setCombineFrom] = useState('');

  const index = useMemo(() => indexDoc(resolved), [resolved]);
  const missing = useMemo(() => missingPins(state.pins, resolved), [state.pins, resolved]);
  const enabled = branch.changes.filter((c) => c.enabled);
  const issues = new Map(projection.issues.map((i) => [i.changeId, i.message]));
  const totalImpact = enabled.reduce(
    (acc, c) => {
      const i = impactOf(base, c);
      return { count: acc.count + i.count, copies: acc.copies + i.copies };
    },
    { count: 0, copies: 0 },
  );
  const combineSource = state.branches.find((b) => b.id === combineFrom && b.id !== branch.id);
  const combinePlan = combineSource ? planCombine(branch.changes, combineSource.changes) : null;
  const firstSelected = selection[0] ? index.get(selection[0]) : undefined;

  const context = () => buildSelectionContext({ id: page.id, name: page.name, version }, resolved, state);

  // Continuous mode: coalesce pin and request edits, and send only when the context really changed.
  const { send, continuousDelay } = review;
  const live = state.continuous && pairing.status === 'paired';
  useEffect(() => {
    if (!live) return;
    const timer = window.setTimeout(() => {
      void send(buildSelectionContext({ id: page.id, name: page.name, version }, resolved, state), false);
    }, continuousDelay);
    return () => window.clearTimeout(timer);
    // Proposals arriving do not change pins or the request, so replies never loop back.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [live, state.pins, state.request, page.id, version, send, continuousDelay]);

  async function copyRequest() {
    const text = formatRequest(context());
    try {
      await navigator.clipboard.writeText(text);
      setManualCopy(null);
      setStatus('Copied');
    } catch {
      // Clipboard permission can be refused; the text stays available to copy by hand.
      setManualCopy(text);
      setStatus(null);
    }
  }

  async function sendRequest() {
    if (await review.send(context())) setStatus('Sent to agent');
  }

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

  function accept() {
    const chosen = new Set(enabled.map((c) => c.id));
    const result = acceptChanges(base, version, branch, chosen);
    if ('error' in result) {
      setAcceptError({ text: result.error, stale: Boolean(result.stale) });
      return;
    }
    setAcceptError(null);
    onAccept(result.doc);
    dispatch({ type: 'accepted', changeIds: [...chosen] });
    setStatus(`Accepted ${chosen.size} ${chosen.size === 1 ? 'change' : 'changes'}`);
  }

  return (
    <aside className="design-panel design-props design-panel-swap design-review" aria-label="Review">
      <header className="design-panel-head">
        <h2>Review</h2>
        <div className="design-tabs" role="group" aria-label="Canvas shows">
          {(['original', 'draft'] as const).map((view) => (
            <button
              key={view}
              type="button"
              className="design-tab"
              aria-pressed={state.view === view}
              onClick={() => dispatch({ type: 'setView', view })}
            >
              {view === 'original' ? 'Original' : 'Draft'}
            </button>
          ))}
        </div>
      </header>
      <div className="design-props-body">
        {review.error && (
          <p className="design-panel-error" role="alert">
            {review.error}
          </p>
        )}
        <p className="sr-only" role="status" aria-live="polite">
          {status}
        </p>

        <section className="design-section" aria-labelledby={`${ids}-req`}>
          <div className="design-section-head">
            <h3 id={`${ids}-req`}>Request</h3>
            <Button size="sm" variant="secondary" disabled={selection.length === 0} onClick={() => dispatch({ type: 'addPins', nodeIds: selection })}>
              Pin selection
            </Button>
          </div>
          <div className="design-chips">
            <Button
              size="sm"
              variant="secondary"
              disabled={!firstSelected?.parentId}
              onClick={() => firstSelected?.parentId && onSelect([firstSelected.parentId])}
            >
              Parent
            </Button>
            <Button
              size="sm"
              variant="secondary"
              disabled={!firstSelected?.node.children?.length}
              onClick={() => firstSelected?.node.children?.[0] && onSelect([firstSelected.node.children[0].id])}
            >
              First child
            </Button>
          </div>
          {state.pins.length === 0 && <p className="design-hint">Select layers, then pin them. Mention a pin with @1.</p>}
          <ol className="design-review-pins">
            {state.pins.map((pin) => {
              const node = index.get(pin.nodeId)?.node;
              const lost = missing.has(pin.n);
              return (
                <li key={pin.n} className={lost ? 'is-missing' : undefined}>
                  <div className="design-review-pin-head">
                    <button
                      type="button"
                      className="design-review-pin-name"
                      disabled={lost}
                      onClick={() => {
                        onSelect([pin.nodeId]);
                        onCenter(pin.nodeId);
                      }}
                    >
                      <span className="design-review-num">{pin.n}</span>
                      {lost ? 'Layer removed' : node?.name}
                    </button>
                    {lost && (
                      <Button size="sm" variant="secondary" disabled={selection.length !== 1} onClick={() => dispatch({ type: 'retarget', n: pin.n, nodeId: selection[0] })}>
                        Use selection
                      </Button>
                    )}
                    <Button size="sm" variant="secondary" onClick={() => dispatch({ type: 'removePin', n: pin.n })}>
                      Remove
                    </Button>
                  </div>
                  <label className="sr-only" htmlFor={`${ids}-note-${pin.n}`}>
                    Note for pin {pin.n}
                  </label>
                  <input
                    id={`${ids}-note-${pin.n}`}
                    className="design-review-note"
                    value={pin.note}
                    placeholder="What should change?"
                    onChange={(e) => dispatch({ type: 'setNote', n: pin.n, note: e.target.value })}
                  />
                </li>
              );
            })}
          </ol>
          <div className="design-comment-form">
            <label htmlFor={`${ids}-ask`}>Overall request</label>
            <textarea id={`${ids}-ask`} rows={3} value={state.request} onChange={(e) => dispatch({ type: 'setRequest', text: e.target.value })} />
            <div className="design-comment-actions">
              <Button size="sm" disabled={state.pins.length === 0 && !state.request.trim()} onClick={() => void copyRequest()}>
                Copy request
              </Button>
              {pairing.status === 'paired' && (
                <Button size="sm" variant="secondary" disabled={state.pins.length === 0 && !state.request.trim()} onClick={() => void sendRequest()}>
                  Send to agent
                </Button>
              )}
            </div>
            {manualCopy !== null && (
              <>
                <label htmlFor={`${ids}-manual`}>Copying was blocked. Select and copy this text.</label>
                <textarea id={`${ids}-manual`} rows={5} readOnly value={manualCopy} onFocus={(e) => e.currentTarget.select()} />
              </>
            )}
          </div>
        </section>

        <section className="design-section" aria-labelledby={`${ids}-agent`}>
          <h3 id={`${ids}-agent`}>Agent</h3>
          {pairing.status === 'none' && (
            <Button size="sm" variant="secondary" onClick={() => void review.connect()}>
              Connect agent
            </Button>
          )}
          {pairing.status === 'invited' && (
            <div className="design-comment-form">
              <p className="design-hint">
                Give your agent this code for <code>pair_design_review</code>. It works once
                {invite?.expires_at ? ` until ${new Date(invite.expires_at).toLocaleTimeString()}` : ''}.
              </p>
              {invite && <output className="design-review-code">{invite.code}</output>}
              <Button size="sm" variant="secondary" onClick={() => void review.disconnect()}>
                Cancel
              </Button>
            </div>
          )}
          {pairing.status === 'paired' && (
            <div className="design-comment-form">
              <p className="design-review-agent">
                Connected: <strong>{pairing.agent_name ?? 'Agent'}</strong>
                {pairing.pending > 0 ? ` · ${pairing.pending} waiting` : ''}
              </p>
              <label className="design-check">
                <input type="checkbox" checked={state.continuous} onChange={(e) => dispatch({ type: 'setContinuous', on: e.target.checked })} />
                Send pin changes automatically
              </label>
              <Button size="sm" variant="secondary" onClick={() => void review.disconnect()}>
                Disconnect
              </Button>
            </div>
          )}
        </section>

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
      </div>
      <footer className="design-review-accept">
        {acceptError && (
          <p className="design-panel-error" role="alert">
            {acceptError.text}
            {acceptError.stale && (
              <>
                {' '}
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => {
                    dispatch({ type: 'markCurrent', changeIds: enabled.map((c) => c.id), version });
                    setAcceptError(null);
                  }}
                >
                  Mark current
                </Button>
              </>
            )}
          </p>
        )}
        <span className="design-hint">
          {totalImpact.count} {totalImpact.count === 1 ? 'layer' : 'layers'}
          {totalImpact.copies > 0 ? ` and ${totalImpact.copies} copies` : ''}
        </span>
        <Button size="sm" disabled={enabled.length === 0} onClick={accept}>
          Accept {enabled.length || ''}
        </Button>
      </footer>
    </aside>
  );
}
