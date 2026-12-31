import { QuestionBlock } from '../../goals/QuestionBlock';
import type { AnswerProps, BlockOf } from './types';

export function Choice({ block, answer, onAnswer, readOnly }: AnswerProps & { block: BlockOf<'choice'> | BlockOf<'compare'> }) {
  const value = typeof answer?.value === 'string' ? answer.value : undefined;
  const send = (next: { value?: string; comment?: string }) =>
    onAnswer(next.value || next.comment ? next : null);
  return (
    <QuestionBlock
      question={block.question ?? block.title ?? 'Which one?'}
      why={'why' in block ? block.why : undefined}
      options={block.options}
      value={value}
      comment={answer?.comment}
      stale={answer?.stale}
      disabled={readOnly}
      onSelect={(id) => send({ value: id, comment: answer?.comment })}
      onComment={(comment) => send({ value, comment })}
    />
  );
}
