import { Badge, Field } from 'arc-frontend/react';
import type { AnswerProps, BlockOf } from './types';

export function Note({ block, answer, onAnswer, readOnly }: AnswerProps & { block: BlockOf<'note'> }) {
  return (
    <>
      {answer?.stale && <Badge tone="warning" className="question-stale">Changed, look again</Badge>}
      <Field as="textarea" label={block.title ?? 'Anything else?'} rows={3} disabled={readOnly}
        value={typeof answer?.value === 'string' ? answer.value : ''}
        onChange={(e) => onAnswer(e.target.value ? { value: e.target.value } : null)} />
    </>
  );
}
