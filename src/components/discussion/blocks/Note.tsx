import { useId } from 'react';
import { Textarea } from 'arc-frontend/react';
import type { AnswerProps, BlockOf } from './types';

export function Note({ block, answer, onAnswer, readOnly }: AnswerProps & { block: BlockOf<'note'> }) {
  const id = useId();
  return (
    <>
      <h2><label htmlFor={id}>{block.title ?? 'Anything else?'}</label></h2>
      {answer?.stale && <p className="question-mark">Changed, look again</p>}
      <Textarea id={id} rows={4} disabled={readOnly}
        value={typeof answer?.value === 'string' ? answer.value : ''}
        onChange={(e) => onAnswer(e.target.value ? { value: e.target.value } : null)} />
    </>
  );
}
