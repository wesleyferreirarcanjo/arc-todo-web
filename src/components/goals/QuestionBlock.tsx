import { useId } from 'react';
import { Textarea } from 'arc-frontend/react';
import type { DiscussionOption } from '../../lib/api/discussions';

export interface QuestionBlockProps {
  question: string;
  why?: string;
  options: DiscussionOption[];
  /** Id of the chosen option. */
  value?: string;
  onSelect: (optionId: string) => void;
  comment?: string;
  /** Leave out to hide the comment field. */
  onComment?: (comment: string) => void;
  /** The question changed since it was answered. */
  stale?: boolean;
  disabled?: boolean;
}

/** One question with its options as cards. Shared by the discussion page, the plan page and the goal window. */
export function QuestionBlock({
  question, why, options, value, onSelect, comment = '', onComment, stale, disabled,
}: QuestionBlockProps) {
  const name = useId();
  // Bare options, such as numbers, sit in one row.
  const compact = options.every((o) => o.label.length <= 12 && !o.what && !o.good?.length && !o.bad?.length);
  return (
    <fieldset className="question" data-compact={compact} disabled={disabled}>
      <legend>{question}</legend>
      {stale && <p className="question-mark">Changed, look again</p>}
      {options.map((option) => (
        <label key={option.id} className="question-option">
          {/* arc-frontend-allow: an option card holds a description, pill and lists, which Radio's text label cannot */}
          <input type="radio" name={name} value={option.id} checked={value === option.id}
            onChange={() => onSelect(option.id)} />
          <span>
            <b>{option.label}</b>
            {option.recommended && <span className="question-pill">Recommended</span>}
            {option.what && <small>{option.what}</small>}
            {option.recommended && why && <small className="question-why">{why}</small>}
            {!!option.good?.length && (
              <ul className="question-good" aria-label="Good">{option.good.map((g) => <li key={g}>{g}</li>)}</ul>
            )}
            {!!option.bad?.length && (
              <ul className="question-bad" aria-label="Bad">{option.bad.map((b) => <li key={b}>{b}</li>)}</ul>
            )}
          </span>
        </label>
      ))}
      {why && !options.some((o) => o.recommended) && <p className="question-why">{why}</p>}
      {onComment && (
        <label className="question-comment">
          Comment (optional)
          <Textarea rows={2} value={comment} onChange={(e) => onComment(e.target.value)} />
        </label>
      )}
    </fieldset>
  );
}
