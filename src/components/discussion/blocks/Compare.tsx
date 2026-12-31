import { Choice } from './Choice';
import type { AnswerProps, BlockOf } from './types';

/** A choice whose options stand side by side, each with its good and bad. */
export function Compare(props: AnswerProps & { block: BlockOf<'compare'> }) {
  return <div className="discussion-compare"><Choice {...props} /></div>;
}
