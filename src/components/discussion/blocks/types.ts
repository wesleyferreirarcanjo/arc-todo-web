import type { Answer, AnswerInput, DiscussionBlock } from '../../../lib/api/discussions';

export type BlockOf<K extends DiscussionBlock['kind']> = Extract<DiscussionBlock, { kind: K }>;

export interface AnswerProps {
  answer?: Answer;
  /** `null` takes the answer back. */
  onAnswer: (next: AnswerInput | null) => void;
  readOnly?: boolean;
}

/** What a drawing needs from the choice it follows. */
export interface Follow {
  /** Options whose parts show: the chosen one, or the recommended while nothing is chosen. */
  active?: string;
  chosen: boolean;
}

export const shows = (part: { when?: string[] }, follow: Follow) =>
  !part.when?.length || !follow.active || part.when.includes(follow.active);
