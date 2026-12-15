import type { SaveStatus } from './useAutosave';

const LABEL: Record<SaveStatus, string> = {
  saved: 'Saved',
  saving: 'Saving…',
  unsaved: 'Not saved',
  error: 'Not saved — retrying',
  conflict: 'Not saved',
};

export function SaveIndicator({ status }: { status: SaveStatus }) {
  return (
    <span className={`design-save design-save-${status}`} role="status" aria-live="polite">
      <span className="design-save-dot" aria-hidden="true" />
      {LABEL[status]}
    </span>
  );
}
