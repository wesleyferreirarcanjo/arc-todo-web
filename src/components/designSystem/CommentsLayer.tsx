import { useState, type KeyboardEvent, type MouseEvent } from 'react';
import { ErrorAlert } from '../ErrorAlert';
import type { DesignComment } from '../../types/designSystem';

interface CommentsLayerProps {
  /** Comments already filtered to this board and breakpoint. */
  comments: DesignComment[];
  commenting: boolean;
  onCreate: (input: { x_pct: number; y_pct: number; body: string }) => Promise<void>;
  onSetStatus: (
    comment: DesignComment,
    status: 'open' | 'resolved',
    note: string,
  ) => Promise<void>;
}

function clampPct(value: number): number {
  return Math.round(Math.min(100, Math.max(0, value)) * 100) / 100;
}

export function CommentsLayer({
  comments,
  commenting,
  onCreate,
  onSetStatus,
}: CommentsLayerProps) {
  const [draft, setDraft] = useState<{ x: number; y: number } | null>(null);
  const [draftBody, setDraftBody] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function startDraft(x: number, y: number) {
    setSelectedId(null);
    setDraft({ x: clampPct(x), y: clampPct(y) });
    setDraftBody('');
    setError(null);
  }

  function onOverlayClick(event: MouseEvent<HTMLDivElement>) {
    const rect = event.currentTarget.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;
    startDraft(
      ((event.clientX - rect.left) / rect.width) * 100,
      ((event.clientY - rect.top) / rect.height) * 100,
    );
  }

  function onOverlayKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      startDraft(50, 50);
    }
  }

  async function save() {
    const body = draftBody.trim();
    if (!draft) return;
    if (!body) {
      setError('Write a comment before saving.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await onCreate({ x_pct: draft.x, y_pct: draft.y, body });
      setDraft(null);
      setDraftBody('');
    } catch {
      setError('Could not save this comment. Try again.');
    } finally {
      setBusy(false);
    }
  }

  async function changeStatus(
    comment: DesignComment,
    status: 'open' | 'resolved',
  ) {
    setBusy(true);
    setError(null);
    try {
      await onSetStatus(comment, status, note.trim());
      setNote('');
    } catch {
      setError(
        status === 'resolved'
          ? 'Could not resolve this comment. Try again.'
          : 'Could not reopen this comment. Try again.',
      );
    } finally {
      setBusy(false);
    }
  }

  function popoverClass(x: number): string {
    return `ds-pin-popover${x > 60 ? ' ds-pin-popover--left' : ''}`;
  }

  return (
    <>
      {commenting && (
        <div
          className="ds-comment-overlay"
          role="button"
          tabIndex={0}
          aria-label="Place a comment. Click the spot, or press Enter to pin at the center."
          onClick={onOverlayClick}
          onKeyDown={onOverlayKeyDown}
        />
      )}
      {comments.map((comment, index) => {
        const selected = selectedId === comment.id;
        return (
          <div
            key={comment.id}
            className="ds-pin-anchor"
            style={{ left: `${comment.x_pct}%`, top: `${comment.y_pct}%` }}
          >
            <button
              type="button"
              className={`ds-pin${comment.status === 'resolved' ? ' is-resolved' : ''}`}
              aria-expanded={selected}
              aria-label={`Comment ${index + 1}, ${comment.status}`}
              onClick={() => {
                setDraft(null);
                setError(null);
                setNote('');
                setSelectedId(selected ? null : comment.id);
              }}
            >
              {index + 1}
            </button>
            {selected && (
              <div
                className={popoverClass(comment.x_pct)}
                role="dialog"
                aria-label={`Comment ${index + 1}`}
                onKeyDown={(event) => {
                  if (event.key === 'Escape') {
                    event.stopPropagation();
                    setSelectedId(null);
                  }
                }}
              >
                <p className="ds-pin-meta">
                  {comment.author_name ?? 'Unknown author'}
                  {' · '}
                  {comment.status === 'resolved' ? 'Resolved' : 'Open'}
                </p>
                <p className="ds-pin-body">{comment.body}</p>
                {comment.status === 'resolved' && comment.resolution_note && (
                  <p className="ds-pin-note">
                    <strong>Resolution:</strong> {comment.resolution_note}
                  </p>
                )}
                {comment.status === 'open' && (
                  <label className="form-field">
                    <span>Resolution note</span>
                    <input
                      type="text"
                      value={note}
                      onChange={(event) => setNote(event.target.value)}
                    />
                  </label>
                )}
                {error && <ErrorAlert>{error}</ErrorAlert>}
                <div className="hub-actions">
                  {comment.status === 'open' ? (
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      disabled={busy}
                      onClick={() => void changeStatus(comment, 'resolved')}
                    >
                      {busy ? 'Resolving...' : 'Resolve'}
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      disabled={busy}
                      onClick={() => void changeStatus(comment, 'open')}
                    >
                      {busy ? 'Reopening...' : 'Reopen'}
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        );
      })}
      {draft && (
        <div
          className="ds-pin-anchor"
          style={{ left: `${draft.x}%`, top: `${draft.y}%` }}
        >
          <span className="ds-pin is-draft" aria-hidden="true">
            +
          </span>
          <div
            className={popoverClass(draft.x)}
            role="dialog"
            aria-label="New comment"
            onKeyDown={(event) => {
              if (event.key === 'Escape') {
                event.stopPropagation();
                setDraft(null);
              }
            }}
          >
            <label className="form-field">
              <span>Comment</span>
              <textarea
                rows={3}
                value={draftBody}
                onChange={(event) => setDraftBody(event.target.value)}
                autoFocus
              />
            </label>
            {error && <ErrorAlert>{error}</ErrorAlert>}
            <div className="hub-actions">
              <button
                type="button"
                className="btn btn-primary btn-sm"
                disabled={busy}
                onClick={() => void save()}
              >
                {busy ? 'Saving...' : 'Save comment'}
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                disabled={busy}
                onClick={() => setDraft(null)}
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
