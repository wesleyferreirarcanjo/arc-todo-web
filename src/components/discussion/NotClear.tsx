import { Button, Field } from 'arc-frontend/react';
import type { Answer } from '../../lib/api/discussions';

/** Marks one part of the page as not understood, with a few words when the part has no comment of its own. */
export function NotClear({ about, answer, ownComment, onMark, onComment }: {
  /** Tells the buttons of one page apart for a screen reader. */
  about: string;
  answer?: Answer;
  /** The part already has a comment field. */
  ownComment?: boolean;
  onMark: (unclear: boolean) => void;
  onComment: (comment: string) => void;
}) {
  const marked = !!answer?.unclear;
  return (
    <div className="not-clear" data-on={marked}>
      <Button variant="quiet" size="sm" icon={marked ? 'check' : 'question'} aria-pressed={marked}
        aria-label={`Not clear: ${about}`} onClick={() => onMark(!marked)}>
        Not clear
      </Button>
      {marked && !ownComment && (
        <div className="comment-field">
          <Field as="textarea" label="What is not clear? (optional)" rows={2} value={answer?.comment ?? ''}
            onChange={(e) => onComment(e.target.value)} />
        </div>
      )}
    </div>
  );
}
