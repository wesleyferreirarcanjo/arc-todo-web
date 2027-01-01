import { useState } from 'react';
import { Button, Field } from 'arc-frontend/react';

/** A comment stays behind a quiet button until it is wanted or already has text. */
export function CommentField({ value, onChange, about, disabled }: {
  value: string;
  onChange: (comment: string) => void;
  /** Tells several comment buttons of one page apart for a screen reader. */
  about: string;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  if (!open && !value) {
    return disabled ? null : (
      <Button className="comment-add" variant="quiet" size="sm" icon="chat" aria-label={`Add comment: ${about}`}
        onClick={() => setOpen(true)}>
        Add comment
      </Button>
    );
  }
  return (
    <div className="comment-field">
      <Field as="textarea" label="Comment" rows={2} autoFocus={open} disabled={disabled} value={value}
        // Emptying the field must not take it away from under the cursor.
        onFocus={() => setOpen(true)} onChange={(e) => onChange(e.target.value)} />
    </div>
  );
}
