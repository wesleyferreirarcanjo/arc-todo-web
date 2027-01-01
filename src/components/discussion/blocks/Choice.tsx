import { QuestionBlock } from '../../goals/QuestionBlock';
import type { DiscussionPlace } from '../../../lib/api/discussions';
import { OptionPicture } from './OptionPicture';
import type { AnswerProps, BlockOf } from './types';

export function Choice({ block, place, answer, onAnswer, readOnly }: AnswerProps & { block: BlockOf<'choice'> | BlockOf<'compare'>; place: DiscussionPlace }) {
  const value = typeof answer?.value === 'string' ? answer.value : undefined;
  const send = (next: { value?: string; comment?: string }) =>
    onAnswer(next.value || next.comment ? next : null);
  return (
    <QuestionBlock
      question={block.question ?? block.title ?? 'Which one?'}
      why={'why' in block ? block.why : undefined}
      options={block.options}
      picture={block.options.some((o) => o.html || o.design_page_id)
        ? (o) => (o.html || o.design_page_id ? <OptionPicture option={o} place={place} /> : null) : undefined}
      value={value}
      comment={answer?.comment}
      stale={answer?.stale}
      disabled={readOnly}
      onSelect={(id) => send({ value: id, comment: answer?.comment })}
      onComment={(comment) => send({ value, comment })}
    />
  );
}
