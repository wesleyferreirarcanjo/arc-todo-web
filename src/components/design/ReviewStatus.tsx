import { useCallback, useRef, useState, type Dispatch, type SetStateAction } from 'react';
import { setDesignPageReviewStatus } from '../../lib/api/design';
import { REVIEW_STATE_LABEL, REVIEW_STATE_TONE, reviewStateOf } from '../../lib/design/changes';
import { userMessage, WEB_ERROR } from '../../lib/errors/messages';
import type { DesignPageSummary, DesignReviewStatus } from '../../types/design';
import { Badge, Button, Field, Notice, Popover } from 'arc-frontend/react';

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
  const trigger = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState('');
  const { busy, error, submit } = useSignOff(onChange);

  const close = () => setOpen(false);

  return (
    <>
      <Button ref={trigger} size="sm" aria-haspopup="dialog" aria-expanded={open}
        onClick={() => {
          if (!open) setNote(page.review_status === 'changes_requested' ? (page.review_note ?? '') : '');
          setOpen(!open);
        }}>
        Needs changes
      </Button>
      {open && (
        <Popover label="Needs changes" anchor={trigger} align="end" width="320px" onClose={close}>
          <form
            className="design-stack"
            onSubmit={(e) => {
              e.preventDefault();
              void submit('changes_requested', note.trim() || undefined).then((ok) => ok && close());
            }}>
            <Field as="textarea" label="Note (optional)" rows={3} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />
            {error && <Notice tone="danger" title={error} />}
            <div className="review-tray-row">
              <Button variant="primary" size="sm" type="submit" busy={busy || undefined}>Save</Button>
              <Button size="sm" variant="quiet" onClick={close}>Cancel</Button>
            </div>
          </form>
        </Popover>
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
        <Badge key={state} tone={REVIEW_STATE_TONE[state]}>{REVIEW_STATE_LABEL[state]}</Badge>
        {note && <span className="design-review-state-note" title={note}>{note}</span>}
      </span>
      {state === 'approved' ? (
        <Button size="sm" variant="quiet" busy={busy || undefined} onClick={() => void submit('none')}>
          Undo approval
        </Button>
      ) : (
        <Button size="sm" busy={busy || undefined} onClick={() => void submit('approved')}>
          Approve
        </Button>
      )}
      {!compact && <NeedsChanges page={page} onChange={onChange} />}
      {error && <span className="design-panel-error" role="alert">{error}</span>}
    </div>
  );
}
