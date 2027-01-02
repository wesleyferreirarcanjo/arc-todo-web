/** Which questions a person sees, and what their answers lead to. Same rules as the API's discussion-blocks.util. */
import type { Answer, AnswerInput, DiscussionBlock, When } from '../api/discussions';

type Answers = Record<string, Answer>;
type Value = AnswerInput['value'];

export type Question = Extract<DiscussionBlock, { kind: 'choice' | 'compare' | 'several' | 'amount' }>;
export const isQuestion = (b: DiscussionBlock): b is Question =>
  b.kind === 'choice' || b.kind === 'compare' || b.kind === 'several' || b.kind === 'amount';

/** Only real answers of visible questions count, never a recommendation; a stale or unclear one counts too. */
export function matches(rule: When | undefined, visible: Set<string>, answers: Answers): boolean {
  return Object.entries(rule ?? {}).every(([blockId, wanted]) => {
    if (!visible.has(blockId)) return false;
    const value = answers[blockId]?.value;
    const picked: unknown[] = Array.isArray(value) ? value : [value];
    return wanted.some((option) => picked.includes(option));
  });
}

/** The same count as the goal window and the copied text. */
export const isDecided = (answer?: Answer) => answer?.value !== undefined && !answer.stale && !answer.unclear;

/** The blocks the person sees, in page order. */
export function visibleBlocks(blocks: DiscussionBlock[], answers: Answers): DiscussionBlock[] {
  const visible = new Set<string>();
  return blocks.filter((block) => {
    const shown = matches(block.when, visible, answers);
    if (shown) visible.add(block.id);
    return shown;
  });
}

/** Rounded to 2 decimals; toPrecision drops the binary noise first (1.005 -> 1.01). Never -0. */
export function resultOf(amount: number, { per, plus = 0 }: { per: number; plus?: number }): number {
  return Math.round(Number(((amount * per + plus) * 100).toPrecision(15))) / 100 || 0;
}

/** Whether a stored value can be saved again: a block can change kind or limits under the same id. */
export function fits(block: DiscussionBlock, value: Value): boolean {
  switch (block.kind) {
    case 'choice':
    case 'compare': return typeof value === 'string';
    case 'several': return Array.isArray(value);
    case 'amount': return typeof value === 'number' && value >= block.min && value <= block.max;
    case 'steps': return typeof value === 'object' && !Array.isArray(value);
    case 'note': return typeof value === 'string';
    default: return false;
  }
}

/** What "Accept all" takes for a question, when it has anything to take. */
export function recommendedAnswer(question: Question): string | string[] | number | undefined {
  if (question.kind === 'amount') return question.suggested;
  if (question.kind !== 'several') return question.options.find((o) => o.recommended)?.id;
  const ids = question.options.filter((o) => o.recommended).map((o) => o.id);
  return ids.length ? ids : undefined;
}

/** Everything "Accept all" fills, also in the questions that appear on the way. */
export function acceptAll(blocks: DiscussionBlock[], answers: Answers) {
  const next = { ...answers };
  const filled: { id: string; value: string | string[] | number }[] = [];
  for (;;) {
    const open = visibleBlocks(blocks, next).filter(isQuestion).find(
      (q) => next[q.id]?.value === undefined && !next[q.id]?.unclear && recommendedAnswer(q) !== undefined,
    );
    if (!open) return filled;
    const value = recommendedAnswer(open)!;
    next[open.id] = { ...next[open.id], value };
    filled.push({ id: open.id, value });
  }
}

/** What the drawings follow: the answer, or the recommendation while a visible question is open. */
export function activeOptions(visible: DiscussionBlock[], answers: Answers): Record<string, string | string[] | undefined> {
  return Object.fromEntries(visible.filter(isQuestion).flatMap((q) => {
    if (q.kind === 'amount') return [];
    const value = answers[q.id]?.value;
    return [[q.id, value !== undefined && fits(q, value) ? (value as string | string[]) : (recommendedAnswer(q) as string | string[] | undefined)]];
  }));
}
