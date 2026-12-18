import { useCallback, useEffect, useId, useRef, useState, type Dispatch, type SetStateAction } from 'react';
import { setDesignPageReviewStatus } from '../../lib/api/design';
import { REVIEW_STATE_LABEL, REVIEW_STATE_TONE, reviewStateOf } from '../../lib/design/changes';
import { userMessage, WEB_ERROR } from '../../lib/errors/messages';
import type { DesignPageSummary, DesignReviewStatus } from '../../types/design';
import { Button } from '../Button';

type OnChange = (status: DesignReviewStatus, note?: string) => Promise<void>;
type Page = Pick<DesignPageSummary, 'version' | 'review_status' | 'review_note' | 'reviewed_version'>;

/** Saves a sign-off and merges the server's page summary into the page list (no optimistic update). */
export function usePageSignOff(
  orgId: string | undefined,
  projectId: string | undefined,
  pageId: string | null,
  setPages: Dispatch<SetStateAction<DesignPageSummary[]>>,
): OnChange {
  return useCallback(async (status, note) => {
    if (!orgId || !projectId || !pageId) return;
    const updated = await setDesignPageReviewStatus(orgId, projectId, pageId, { status, note });
    setPages((prev) => prev.map((p) => (p.id === updated.id ? { ...p, ...updated } : p)));
  }, [orgId, projectId, pageId, setPages]);
}

/** One decision at a time: no optimistic update, a second click while pending does nothing. */
function useSignOff(onChange: OnChange) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const pending = useRef(false);
  async function submit(status: DesignReviewStatus, note?: string) {
    if (pending.current) return false;
    pending.current = true;
    setBusy(true);
    setError('');
    try {
      await onChange(status, note);
      return true;
    } catch (err) {
      setError(userMessage(err, WEB_ERROR.SAVE, { thing: 'the review' }));
      return false;
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }
  return { busy, error, submit };
}

/** Needs changes button with a note popover (top layer, closes on Escape or an outside click). */
export function NeedsChanges({ page, onChange }: { page: Page; onChange: OnChange }) {
  const id = useId();
  // Button takes no ref; the trigger is found by id.
  const trigger = () => document.getElementById(`${id}-trigger`);
  const pop = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState('');
  const { busy, error, submit } = useSignOff(onChange);

  function close() {
    setOpen(false);
    trigger()?.focus();
  }

  useEffect(() => {
    const el = pop.current;
    if (!open || !el) return;
    const rect = trigger()!.getBoundingClientRect();
    el.style.top = `${rect.bottom + 4}px`;
    el.style.right = `${Math.max(8, window.innerWidth - rect.right)}px`;
    // ponytail: manual popover so the trigger toggles cleanly; light dismiss is the pointerdown listener below.
    el.showPopover?.();
    el.querySelector('textarea')?.focus();
    const outside = (e: PointerEvent) => {
      const target = e.target as Node;
      if (!el.contains(target) && !trigger()?.contains(target)) setOpen(false);
    };
    document.addEventListener('pointerdown', outside);
    return () => document.removeEventListener('pointerdown', outside);
  }, [open]);

  return (
    <>
      <Button id={`${id}-trigger`} size="sm" variant="secondary" aria-expanded={open} aria-controls={open ? id : undefined}
        onClick={() => {
          if (!open) setNote(page.review_status === 'changes_requested' ? (page.review_note ?? '') : '');
          setOpen(!open);
        }}>
        Needs changes
      </Button>
      {open && (
        <div ref={pop} id={id} popover="manual" className="design-review-popover" role="dialog" aria-label="Needs changes"
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              e.stopPropagation();
              close();
            }
          }}>
          <form
            className="design-comment-form"
            onSubmit={(e) => {
              e.preventDefault();
              void submit('changes_requested', note.trim() || undefined).then((ok) => ok && close());
            }}>
            <label htmlFor={`${id}-note`}>Note (optional)</label>
            <textarea id={`${id}-note`} rows={3} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />
            {error && <p className="design-panel-error" role="alert">{error}</p>}
            <div className="review-tray-row">
              <Button size="sm" type="submit" aria-busy={busy || undefined}>Save</Button>
              <Button size="sm" variant="quiet" onClick={close}>Cancel</Button>
            </div>
          </form>
        </div>
      )}
    </>
  );
}

/**
 * Page sign-off for the Design header: state badge, Approve (or Undo approval) and Needs changes.
 * `compact` (below 1024px) leaves Needs changes to the tray sheet.
 */
export function ReviewStatus({ page, onChange, compact }: { page: Page; onChange: OnChange; compact?: boolean }) {
  const state = reviewStateOf(page);
  const { busy, error, submit } = useSignOff(onChange);
  const note = state === 'changes_requested' ? page.review_note : null;
  return (
    <div className="design-review-status" role="group" aria-label="Review">
      <span className="design-review-state" aria-live="polite">
        <span key={state} className={`badge ${REVIEW_STATE_TONE[state]}`}>{REVIEW_STATE_LABEL[state]}</span>
        {note && <span className="design-review-state-note" title={note}>{note}</span>}
      </span>
      {state === 'approved' ? (
        <Button size="sm" variant="quiet" aria-busy={busy || undefined} onClick={() => void submit('none')}>
          Undo approval
        </Button>
      ) : (
        <Button size="sm" variant="secondary" aria-busy={busy || undefined} onClick={() => void submit('approved')}>
          Approve
        </Button>
      )}
      {!compact && <NeedsChanges page={page} onChange={onChange} />}
      {error && <span className="design-panel-error" role="alert">{error}</span>}
    </div>
  );
}
