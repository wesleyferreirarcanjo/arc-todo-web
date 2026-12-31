import type { NameCandidate } from '../../types/name-session';

const TASTE_CAP = 20;

type Marked = Pick<NameCandidate, 'name' | 'favorited' | 'reaction'>;

/** Dislike on `/seo` and Pass on Names are the same mark. */
export const isDisliked = (item: Partial<Marked>) => item.reaction === 'passed';

/** Hearted and not turned down since. */
export const isKept = (item: Partial<Marked>) => item.favorited === true && !isDisliked(item);

/** What this person liked and turned down in the search: the generator follows it (BR-NAME-35). */
export function nameTaste(candidates: Partial<Marked>[]): { liked: string[]; disliked: string[] } {
  const names = (test: (item: Partial<Marked>) => boolean) =>
    candidates.flatMap((item) => (item.name && test(item) ? [item.name] : [])).slice(-TASTE_CAP);
  return {
    liked: names(
      (item) => isKept(item) || item.reaction === 'liked' || item.reaction === 'loved',
    ),
    disliked: names(isDisliked),
  };
}
