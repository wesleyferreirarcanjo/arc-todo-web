import { useId } from 'react';
import { Badge, Checkbox } from 'arc-frontend/react';
import type { DiscussionPlace } from '../../../lib/api/discussions';
import { CommentField } from '../../goals/CommentField';
import { layoutOf, Points } from '../../goals/QuestionBlock';
import { OptionPicture } from './OptionPicture';
import type { AnswerProps, BlockOf } from './types';

/** A question that takes any number of its options, or none of them on purpose. */
export function Several({ block, place, answer, onAnswer, readOnly }: AnswerProps & { block: BlockOf<'several'>; place: DiscussionPlace }) {
  const id = useId();
  const picked = Array.isArray(answer?.value) ? answer.value : undefined;
  const pictured = block.options.some((o) => o.html || o.design_page_id);

  const send = (value: string[] | undefined, comment = answer?.comment) =>
    onAnswer(value !== undefined || comment ? { value, comment } : null);

  // In page order, without ids the page no longer has. "None of these" is only ever said on purpose.
  function pick(optionId: string, on: boolean) {
    const next = block.options.filter((o) => (o.id === optionId ? on : picked?.includes(o.id))).map((o) => o.id);
    send(next.length ? next : undefined);
  }

  return (
    <fieldset className="question" disabled={readOnly}>
      <legend>{block.question}</legend>
      {block.why && <p className="question-why">{block.why}</p>}
      {answer?.stale && <Badge tone="warning" className="question-stale">Changed, look again</Badge>}
      <div className="question-options" data-layout={pictured ? 'pictures' : layoutOf(block.options)}>
        {block.options.map((option) => {
          const more = `${id}-${option.id}`;
          return (
            <div key={option.id} className="question-option">
              {(option.html || option.design_page_id) && <OptionPicture option={option} place={place} />}
              <div className="question-line">
                <Checkbox className="question-check" label={option.label} detail={option.what} aria-describedby={more}
                  checked={!!picked?.includes(option.id)} onChange={(e) => pick(option.id, e.target.checked)} />
                {option.recommended && <span className="question-recommended">Recommended</span>}
              </div>
              <div id={more} className="question-more">
                <Points label="Good" icon="check" points={option.good} />
                <Points label="Bad" icon="close" points={option.bad} />
              </div>
            </div>
          );
        })}
        <div className="question-option question-none">
          <div className="question-line">
            <Checkbox className="question-check" label="None of these" checked={picked?.length === 0}
              onChange={(e) => send(e.target.checked ? [] : undefined)} />
          </div>
        </div>
      </div>
      <CommentField about={block.question} value={answer?.comment ?? ''} disabled={readOnly}
        onChange={(comment) => send(picked, comment)} />
    </fieldset>
  );
}
