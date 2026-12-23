import { forwardRef, useEffect, useId, useImperativeHandle, useMemo, useRef, useState, type ReactNode } from 'react';
import { formatAnalyticsRelativeTime } from '../../lib/analytics/formatRelative';
import { indexDoc, type NodeInfo } from '../../lib/design/editorReducer';
import { acceptChanges, buildSelectionContext, CONNECT_PROMPT, formatRequest, missingPins } from '../../lib/design/review';
import type { DesignDoc } from '../../types/design';
import { useAgentRuns } from '../../hooks/useAgentRuns';
import { AgentRunPopover } from '../AgentRunPopover';
import { Button } from 'arc-frontend/react';
import { CloseIcon } from '../icons';
import { ReviewPanel } from './ReviewPanel';
import type { DesignReviewApi } from './useDesignReview';

interface ReviewTrayProps {
  review: DesignReviewApi;
  page: { id: string; name: string };
  /** Saved page version the editor last confirmed. */
  version: number;
  /** Editor doc (accepted state) and its resolved form (copies expanded). */
  base: DesignDoc;
  resolved: DesignDoc;
  selection: string[];
  onSelect: (ids: string[]) => void;
  onCenter: (x: number, y: number) => void;
  /** Hands the accepted doc to the editor as one undoable step. */
  onAccept: (doc: DesignDoc) => void;
  /** Hides the tray (View) or closes the Review panel (Edit). */
  onCollapse?: () => void;
  /** Below 1024px: a bottom sheet that starts collapsed to one row. */
  compact: boolean;
  /** Extra sections below Ask AI (Checks, and Needs changes in the compact sheet). */
  children?: ReactNode;
  /** View's tray card (Design viewer board): visible note labels, Original/Draft as buttons, quiet Copy notes. */
  view?: boolean;
}

export interface ReviewTrayHandle {
  /** Pins a layer (once) and focuses its note. */
  pin: (nodeId: string) => void;
}

/** How long Copy notes reads "Copied" after a successful copy. */
const COPIED_MS = 1500;
/** Matches --duration-overlay-exit: a removed pin row fades out before it leaves the list. */
const PIN_EXIT_MS = 160;

const hasAgentDraft = (review: DesignReviewApi) =>
  review.branch.changes.some((c) => c.enabled && c.source === 'agent');

/**
 * Agent connection for the Design header (role=status). Any MCP agent working on this project's
 * design (paired or not) shows as "AI working" with Stop/Redirect (BR-AGENT-01).
 */
export function AgentStatus({ review, orgId, projectId }: { review: DesignReviewApi; orgId?: string; projectId?: string }) {
  const designRun = useAgentRuns(orgId, projectId).find((run) => run.design_page_id !== null);
  if (designRun && orgId && projectId) {
    return (
      <span role="status" className="design-agent-status">
        <AgentRunPopover run={designRun} orgId={orgId} projectId={projectId} label={`AI working · ${designRun.agent_name}`} />
      </span>
    );
  }
  const { pairing } = review;
  const [text, tone] =
    pairing.status !== 'paired'
      ? ['No agent', 'badge-neutral']
      : pairing.agent_state === 'working'
        ? ['Working', 'badge-warning']
        : hasAgentDraft(review)
          ? ['Proposal ready', '']
          : [`Connected: ${pairing.agent_name ?? 'Agent'}`, 'badge-success'];
  return (
    <span className={`badge ${tone} design-agent-status`} role="status">
      {text}
    </span>
  );
}

/** Numbered pin badges drawn on the canvas over each pinned layer. */
export function ReviewPins({ review, index }: { review: DesignReviewApi; index: Map<string, NodeInfo> }) {
  return review.state.pins.map((pin) => {
    const at = index.get(pin.nodeId)?.abs;
    return at ? (
      <span key={pin.n} className="design-pin is-review" style={{ left: at.x, top: at.y }} aria-hidden="true">
        {pin.n}
      </span>
    ) : null;
  });
}

/**
 * Ask AI tray: pins with notes, the overall request and the paired agent (connect, send, status,
 * draft and Accept). One implementation for View's tray and Edit's Review panel.
 */
export const ReviewTray = forwardRef<ReviewTrayHandle, ReviewTrayProps>(function ReviewTray(
  { review, page, version, base, resolved, selection, onSelect, onCenter, onAccept, onCollapse, compact, children, view },
  ref,
) {
  const { state, dispatch, branch, pairing, invite } = review;
  const ids = useId();
  const root = useRef<HTMLElement>(null);
  const [expanded, setExpanded] = useState(false);
  const [sending, setSending] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const [manualCopy, setManualCopy] = useState<string | null>(null);
  const [acceptError, setAcceptError] = useState<{ text: string; stale: boolean } | null>(null);
  const [copied, setCopied] = useState(false);
  const [removing, setRemoving] = useState<Set<number>>(() => new Set());
  const timers = useRef(new Set<number>());
  useEffect(() => {
    const pending = timers.current;
    return () => pending.forEach((t) => window.clearTimeout(t));
  }, []);
  const later = (fn: () => void, ms: number) => {
    const t = window.setTimeout(() => {
      timers.current.delete(t);
      fn();
    }, ms);
    timers.current.add(t);
    return t;
  };
  const copiedTimer = useRef(0);

  const index = useMemo(() => indexDoc(resolved), [resolved]);
  const missing = useMemo(() => missingPins(state.pins, resolved), [state.pins, resolved]);
  const enabled = branch.changes.filter((c) => c.enabled);
  const hasDraft = enabled.length > 0;
  const draftShown = hasDraft && state.view === 'draft';
  const busy = sending || pairing.pending > 0 || pairing.agent_state === 'working';
  const hasNotes = state.pins.length > 0 || state.request.trim() !== '';
  const open = !compact || expanded;
  const pill = draftShown
    ? { text: 'Draft shown', tone: 'badge' }
    : pairing.status === 'paired' && busy
      ? { text: 'Waiting for agent', tone: 'badge badge-warning' }
      : { text: 'Off', tone: 'badge badge-neutral' };

  useImperativeHandle(
    ref,
    () => ({
      pin(nodeId) {
        dispatch({ type: 'addPins', nodeIds: [nodeId] });
        setExpanded(true);
        // Wait for the pin row (and an expanding sheet) to render before moving focus.
        requestAnimationFrame(() => {
          const notes = root.current?.querySelectorAll<HTMLInputElement>('[data-pin-node]') ?? [];
          [...notes].find((n) => n.dataset.pinNode === nodeId)?.focus();
        });
      },
    }),
    [dispatch],
  );

  const context = () => buildSelectionContext({ id: page.id, name: page.name, version }, resolved, state);

  // Send pins as I add them: coalesce pin and request edits, send only when the context changed.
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

  async function copy(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setManualCopy(null);
      setStatus('Copied');
      return true;
    } catch {
      // Clipboard permission can be refused; the text stays available to copy by hand.
      setManualCopy(text);
      setStatus(null);
      return false;
    }
  }

  async function copyNotes() {
    if (!(await copy(formatRequest(context())))) return;
    setCopied(true);
    window.clearTimeout(copiedTimer.current);
    timers.current.delete(copiedTimer.current);
    copiedTimer.current = later(() => setCopied(false), COPIED_MS);
  }

  // The row fades out first, then the pin leaves the list.
  function removePin(n: number) {
    setRemoving((prev) => new Set(prev).add(n));
    later(() => {
      dispatch({ type: 'removePin', n });
      setRemoving((prev) => {
        const next = new Set(prev);
        next.delete(n);
        return next;
      });
    }, PIN_EXIT_MS);
  }

  async function sendRequest() {
    if (busy) return;
    setSending(true);
    try {
      if (await send(context())) setStatus('Sent to agent');
    } finally {
      setSending(false);
    }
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

  const emptyId = `${ids}-empty`;
  const noNotes = hasNotes ? undefined : emptyId;
  const primary =
    pairing.status === 'none' ? (
      <Button size="sm" variant={hasDraft ? 'secondary' : 'primary'} onClick={() => void review.connect()}>
        Connect agent
      </Button>
    ) : pairing.status === 'paired' ? (
      <Button
        size="sm"
        variant={hasDraft ? 'secondary' : 'primary'}
        disabled={!hasNotes}
        aria-describedby={noNotes}
        busy={busy || undefined}
        onClick={() => void sendRequest()}
      >
        Send to agent
      </Button>
    ) : null;
  const count = `${state.pins.length} ${state.pins.length === 1 ? 'pin' : 'pins'}`;

  return (
    <section ref={root} className={`review-tray${compact ? ' is-compact' : ''}`} aria-labelledby={`${ids}-title`}>
      <header className="review-tray-head">
        {compact && !expanded ? (
          <>
            <h2 id={`${ids}-title`} className="sr-only">Ask AI</h2>
            <button type="button" className="review-tray-count" aria-expanded="false" aria-controls={`${ids}-body`}
              onClick={() => setExpanded(true)}>
              {count}
            </button>
            {hasDraft ? (
              <Button variant="primary" size="sm" onClick={accept}>Accept {enabled.length}</Button>
            ) : primary}
          </>
        ) : (
          <>
            <h2 id={`${ids}-title`}>Ask AI</h2>
            <span className="review-tray-meta">{count}</span>
            {compact ? (
              <button type="button" className="icon-btn icon-btn-quiet" aria-label="Collapse Ask AI" aria-expanded="true"
                aria-controls={`${ids}-body`} onClick={() => setExpanded(false)}>
                <CloseIcon className="icon-btn-glyph" />
              </button>
            ) : onCollapse && (
              <button type="button" className="icon-btn icon-btn-quiet" aria-label="Hide Ask AI" onClick={onCollapse}>
                <CloseIcon className="icon-btn-glyph" />
              </button>
            )}
          </>
        )}
      </header>

      <div id={`${ids}-body`} className="review-tray-body" hidden={!open}>
        {review.error && (
          <p className="design-panel-error" role="alert">
            {review.error}
          </p>
        )}
        <p className="sr-only" role="status" aria-live="polite">
          {status}
        </p>
        <p className="sr-only" aria-live="polite">
          {review.announce}
        </p>

        {state.pins.length === 0 ? (
          <div className="review-tray-empty">
            <h3>No pins yet</h3>
            <p id={emptyId}>Click a layer on the design to pin it.</p>
          </div>
        ) : (
          <ol className="design-review-pins">
            {state.pins.map((pin) => {
              const node = index.get(pin.nodeId);
              const lost = missing.has(pin.n);
              return (
                <li key={pin.n} className={lost ? 'is-missing' : undefined} data-state={removing.has(pin.n) ? 'removing' : undefined}>
                  <div className="design-review-pin-head">
                    <button
                      type="button"
                      className="design-review-pin-name"
                      disabled={lost}
                      onClick={() => {
                        onSelect([pin.nodeId]);
                        if (node) onCenter(node.abs.x + node.abs.w / 2, node.abs.y + node.abs.h / 2);
                      }}
                    >
                      <span className="design-review-num">{pin.n}</span>
                      {lost ? 'Layer removed' : node?.node.name}
                    </button>
                    {lost && (
                      <Button size="sm" disabled={selection.length !== 1}
                        onClick={() => dispatch({ type: 'retarget', n: pin.n, nodeId: selection[0] })}>
                        Use selection
                      </Button>
                    )}
                    <button type="button" className="icon-btn icon-btn-quiet" aria-label={`Remove pin ${pin.n}`}
                      disabled={removing.has(pin.n)} onClick={() => removePin(pin.n)}>
                      <CloseIcon className="icon-btn-glyph" />
                    </button>
                  </div>
                  {view ? (
                    <label className="review-tray-label" htmlFor={`${ids}-note-${pin.n}`}>
                      <span className="sr-only">Pin {pin.n}: </span>What should change?
                    </label>
                  ) : (
                    <label className="sr-only" htmlFor={`${ids}-note-${pin.n}`}>
                      Note for pin {pin.n}
                    </label>
                  )}
                  <input
                    id={`${ids}-note-${pin.n}`}
                    data-pin-node={pin.nodeId}
                    className="design-review-note"
                    value={pin.note}
                    placeholder={view ? undefined : 'What should change?'}
                    onChange={(e) => dispatch({ type: 'setNote', n: pin.n, note: e.target.value })}
                  />
                </li>
              );
            })}
          </ol>
        )}

        <div className="design-comment-form">
          <label htmlFor={`${ids}-ask`}>Overall request</label>
          <textarea id={`${ids}-ask`} rows={3} value={state.request} onChange={(e) => dispatch({ type: 'setRequest', text: e.target.value })} />
        </div>

        <section className="review-tray-live" aria-labelledby={`${ids}-live`}>
          <div className="review-tray-row">
            <h3 id={`${ids}-live`}>Live changes</h3>
            <span className={pill.tone}>{pill.text}</span>
          </div>
          <div className="review-tray-agent" aria-live="polite">
            {pairing.agent_message && (
              <p>
                {pairing.agent_message}{' '}
                {pairing.agent_message_at && (
                  <time dateTime={pairing.agent_message_at}>{formatAnalyticsRelativeTime(pairing.agent_message_at)}</time>
                )}
              </p>
            )}
          </div>
          {review.dropped && pairing.status === 'none' && (
            <p className="design-panel-error" role="alert">
              The agent disconnected. Connect again to resend.
            </p>
          )}
          {pairing.status === 'invited' && (
            <div className="design-comment-form">
              {invite && <output className="design-review-code" aria-label="Connection code">{invite.code}</output>}
              {invite?.expires_at && (
                <p className="design-hint">Works once, until {new Date(invite.expires_at).toLocaleTimeString()}.</p>
              )}
              {invite && (
                <Button size="sm"
                  onClick={() => void copy(CONNECT_PROMPT(invite.code, review.orgId, review.projectId))}>
                  Copy prompt
                </Button>
              )}
            </div>
          )}
          {pairing.status === 'paired' && (
            <label className="design-check">
              <input type="checkbox" checked={state.continuous} onChange={(e) => dispatch({ type: 'setContinuous', on: e.target.checked })} />
              Send pins as I add them
            </label>
          )}
          {hasDraft && (
            <div className="design-tabs" role="group" aria-label="Canvas shows">
              {(['original', 'draft'] as const).map((shown) => {
                const label = shown === 'original' ? 'Original' : 'Draft';
                const toggle = { 'aria-pressed': state.view === shown, onClick: () => dispatch({ type: 'setView', view: shown }) };
                return view
                  ? <Button key={shown} variant="quiet" size="sm" {...toggle}>{label}</Button>
                  : <button key={shown} type="button" className="design-tab" {...toggle}>{label}</button>;
              })}
            </div>
          )}
        </section>

        <details className="review-tray-more">
          <summary>
            More
            {state.branches.length > 1 && <span className="review-tray-meta">{state.branches.length} alternatives</span>}
          </summary>
          <ReviewPanel review={review} version={version} base={base} resolved={resolved} selection={selection} />
          {pairing.status !== 'none' && (
            <Button size="sm" onClick={() => void review.disconnect()}>
              Disconnect
            </Button>
          )}
        </details>

        {children}

        {manualCopy !== null && (
          <div className="design-comment-form">
            <label htmlFor={`${ids}-manual`}>Copying was blocked. Select and copy this text.</label>
            <textarea id={`${ids}-manual`} rows={5} readOnly value={manualCopy} onFocus={(e) => e.currentTarget.select()} />
          </div>
        )}
      </div>

      <footer className="review-tray-foot" hidden={!open}>
        {acceptError && (
          <p className="design-panel-error" role="alert">
            {acceptError.text}
            {acceptError.stale && (
              <>
                {' '}
                <Button size="sm"
                  onClick={() => {
                    dispatch({ type: 'markCurrent', changeIds: enabled.map((c) => c.id), version });
                    setAcceptError(null);
                  }}>
                  Mark current
                </Button>
              </>
            )}
          </p>
        )}
        <div className="review-tray-row">
          {primary}
          <Button size="sm" variant={view ? 'quiet' : 'secondary'} disabled={!hasNotes} aria-describedby={noNotes}
            onClick={() => void copyNotes()}>
            {copied ? 'Copied' : 'Copy notes'}
          </Button>
        </div>
        {hasDraft && (
          <Button variant="primary" className="review-tray-accept" onClick={accept}>
            Accept {enabled.length}
          </Button>
        )}
      </footer>
    </section>
  );
});
