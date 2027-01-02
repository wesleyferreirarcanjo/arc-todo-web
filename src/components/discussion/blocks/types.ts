import type { Answer, AnswerInput, DiscussionBlock, When } from '../../../lib/api/discussions';

export type BlockOf<K extends DiscussionBlock['kind']> = Extract<DiscussionBlock, { kind: K }>;

export interface AnswerProps {
  answer?: Answer;
  /** `null` takes the answer back. */
  onAnswer: (next: AnswerInput | null) => void;
  readOnly?: boolean;
}

/** Per question block: the chosen options, or the recommended ones while nothing is chosen. */
export type Active = Record<string, string | string[] | undefined>;

export const shows = ({ when }: { when?: When }, active: Active) =>
  Object.entries(when ?? {}).every(([blockId, options]) => [active[blockId] ?? []].flat().some((id) => options.includes(id)));
