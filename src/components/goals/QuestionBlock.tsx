import { useId, type ReactNode } from 'react';
import { Badge, Icon, Radio } from 'arc-frontend/react';
import type { DiscussionOption } from '../../lib/api/discussions';
import { CommentField } from './CommentField';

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
  /** Draws what an option looks like. Given only when an option has a picture. */
  picture?: (option: DiscussionOption) => ReactNode;
}

export function Points({ label, icon, points }: { label: 'Good' | 'Bad'; icon: 'check' | 'close'; points?: string[] }) {
  const written = points?.filter(Boolean);
  if (!written?.length) return null;
  return (
    <ul className="question-points" data-tone={label.toLowerCase()} aria-label={label}>
      {written.map((point) => <li key={point}><Icon name={icon} />{point}</li>)}
    </ul>
  );
}

/** Numbers and single words sit in one line, options with good and bad side by side, the rest as rows. */
export function layoutOf(options: DiscussionOption[]) {
  if (options.some((o) => o.good?.length || o.bad?.length)) return 'columns';
  return options.every((o) => o.label.length <= 12 && !o.what) ? 'inline' : 'rows';
}

/** One question with its options. Shared by the discussion page, the plan page and the goal window. */
export function QuestionBlock({
  question, why, options, value, onSelect, comment = '', onComment, stale, disabled, picture,
}: QuestionBlockProps) {
  const name = useId();
  const layout = picture ? 'pictures' : layoutOf(options);
  return (
    <fieldset className="question" disabled={disabled}>
      <legend>{question}</legend>
      {why && <p className="question-why">{why}</p>}
      {stale && <Badge tone="warning" className="question-stale">Changed, look again</Badge>}
      <div className="question-options" data-layout={layout}>
        {options.map((option) => {
          const more = `${name}-${option.id}`;
          return (
            <div key={option.id} className="question-option">
              {picture?.(option)}
              <div className="question-line">
                <Radio className="question-radio" label={option.label} detail={option.what} name={name} value={option.id}
                  aria-describedby={more} checked={value === option.id} onChange={() => onSelect(option.id)} />
                {option.recommended && <span className="question-recommended">Recommended</span>}
                <span className="question-mark" aria-hidden="true"><Icon name="check" /></span>
              </div>
              <div id={more} className="question-more">
                <Points label="Good" icon="check" points={option.good} />
                <Points label="Bad" icon="close" points={option.bad} />
              </div>
            </div>
          );
        })}
      </div>
      {onComment && <CommentField about={question} value={comment} onChange={onComment} disabled={disabled} />}
    </fieldset>
  );
}
