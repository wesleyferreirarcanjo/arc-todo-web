import type { NameCandidate } from '../../types/name-session';
import { generateNameSuggestions } from '../api/chat';
import { addNameCandidates, checkNameCandidate, checkNameCompetition } from '../api/names';
import { DEFAULT_NAMING_GOAL, normalizeNameKey } from '../names/catalog';
import { nameTaste } from '../names/taste';
import { dropAvoidedNames, sessionAvoidList } from '../names/wave';
import { LATE_ENDINGS, lateKey, NAME_ENDINGS, type LateCheck } from './nameFacts';

export const SEARCH_GROUP = 10;
const CHECKS_AT_ONCE = 4;
const TITLE_MAX = 60;
const FIRST_ENDINGS = NAME_ENDINGS.filter((tld) => !LATE_ENDINGS.includes(tld));

/** Sent with every search: common words and short names almost never have a free .com. */
const FREE_NAMES =
  'Every name must be one word with a .com that nobody has registered. Assume dictionary words, pairs of common words, trendy endings (-ly, -ify, -io, -hub, -ora) and anything under 8 letters are taken. Skip the first ideas that come to mind, because other companies had them too.';
/** A first style, until the person's own likes show one. */
const FIRST_STYLE =
  'Blend a word tied to this business with an unexpected but pleasant word, such as a place, plant, animal, sound or feeling, so the result is new, smooth to say and easy to spell.';

type Known = Pick<NameCandidate, 'name'> &
  Partial<
    Pick<
      NameCandidate,
      'id' | 'domainChecks' | 'organicCompetition' | 'favorited' | 'reaction'
    >
  >;
type Late = { kind: LateCheck; id: string; name: string };

/** At most `limit` tasks at once; a finished one hands its slot to the next in line. */
function pool(limit: number) {
  const waiting: Array<() => void> = [];
  let active = 0;
  return async (task: () => Promise<void>) => {
    if (active < limit) active += 1;
    else await new Promise<void>((resolve) => waiting.push(resolve));
    try {
      await task();
    } finally {
      const next = waiting.shift();
      if (next) next();
      else active -= 1;
    }
  };
}

/** What the person asked for wins over the search's own rule. */
export function searchRefinement(asked?: string, hasLikes = false): string {
  const rules = hasLikes ? FREE_NAMES : `${FREE_NAMES} ${FIRST_STYLE}`;
  return asked ? `${rules} Most important, even over every other rule: ${asked}` : rules;
}

/** The session title: the description, cut at a word. */
export function searchTitle(description: string): string {
  const text = description.trim().replace(/\s+/g, ' ');
  if (text.length <= TITLE_MAX) return text;
  const space = text.lastIndexOf(' ', TITLE_MAX);
  return text.slice(0, space > 0 ? space : TITLE_MAX);
}

/**
 * Generates names in groups of 10, stores each group, then checks it while the
 * next group is being written. Resolves when every name has its first endings;
 * `rest` then runs the slow checks: the last endings and competition. `failed` means a group did not arrive.
 * Aborting the signal stops both.
 */
export async function runNameSearch(opts: {
  sessionId: string;
  whatItIs: string;
  title: string;
  existing: Known[];
  total: number;
  refinement?: string;
  signal: AbortSignal;
  /** New rows first, then the same rows again as each check returns. */
  onCandidates(list: NameCandidate[]): void;
  /** These slow checks are still to come, as `lateKey`s. */
  onLateQueued?(keys: string[]): void;
  /** One of them is done. Null when it failed. */
  onLateChecked?(kind: LateCheck, id: string, checked: NameCandidate | null): void;
}): Promise<{ failed: boolean; rest: Promise<void> }> {
  const { sessionId, signal, onCandidates } = opts;
  const added: { name: string }[] = [];
  const checks: Promise<void>[] = [];
  const first = pool(CHECKS_AT_ONCE);
  const taste = nameTaste(opts.existing);
  const later = { endings: pool(CHECKS_AT_ONCE), competition: pool(CHECKS_AT_ONCE) };
  let failed = false;
  const late: Late[] = [];
  const queueLate = (list: Late[]) => {
    late.push(...list);
    if (list.length) opts.onLateQueued?.(list.map((item) => lateKey(item.kind, item.id)));
  };
  // Slow checks of an earlier run that never arrived are sent again.
  queueLate(
    opts.existing.flatMap(({ id, name, domainChecks, organicCompetition }) => {
      if (!id || !domainChecks?.length) return [];
      const has = (tld: string) => domainChecks.some((item) => item.tld === tld);
      const missing: Late[] = [];
      if (!LATE_ENDINGS.every(has)) missing.push({ kind: 'endings', id, name });
      if (has('com') && !organicCompetition) missing.push({ kind: 'competition', id, name });
      return missing;
    }),
  );

  const check = (name: string) =>
    first(async () => {
      if (signal.aborted) return;
      try {
        const checked = await checkNameCandidate(sessionId, name, signal, FIRST_ENDINGS);
        if (!signal.aborted) onCandidates([checked]);
      } catch {
        // The name stays unchecked and reads Unknown (BR-NAME-02).
      }
    });

  const checkLate = ({ kind, id, name }: Late) =>
    later[kind](async () => {
      if (signal.aborted) return;
      let checked: NameCandidate | null = null;
      try {
        checked =
          kind === 'endings'
            ? await checkNameCandidate(sessionId, name, signal, LATE_ENDINGS)
            : await checkNameCompetition(sessionId, name, signal);
      } catch {
        // What it would have answered reads Unknown.
      }
      if (!signal.aborted) opts.onLateChecked?.(kind, id, checked);
    });

  try {
    for (let left = opts.total; left > 0 && !signal.aborted; left -= SEARCH_GROUP) {
      const count = Math.min(left, SEARCH_GROUP);
      const known = [...opts.existing, ...added];
      const result = await generateNameSuggestions(
        {
          sessionId,
          title: opts.title,
          namingGoal: DEFAULT_NAMING_GOAL,
          productDescription: { whatItIs: opts.whatItIs },
          count,
          avoid: sessionAvoidList(known),
          refinement: searchRefinement(opts.refinement, taste.liked.length > 0),
          ...taste,
        },
        signal,
      );
      if (signal.aborted) break;
      if (result.usedTools?.length) {
        failed = true;
        break;
      }
      // Filtered against every name of the search, not only the capped avoid list (BR-NAME-23).
      const names = dropAvoidedNames(
        result.suggestions.map((item) => item.name.trim()),
        known.map((item) => item.name),
      ).slice(0, count);
      if (!names.length) {
        failed = true;
        break;
      }
      const rows = names.map((name) => {
        const source = result.suggestions.find(
          (item) => normalizeNameKey(item.name) === normalizeNameKey(name),
        );
        return {
          name,
          rationale: source?.rationale ?? undefined,
          family: source?.family ?? undefined,
        };
      });
      const stored = await addNameCandidates(sessionId, rows, 'chatbot');
      added.push(...stored.candidates);
      queueLate(
        stored.candidates.flatMap(({ id, name }) => [
          { kind: 'endings' as const, id, name },
          { kind: 'competition' as const, id, name },
        ]),
      );
      onCandidates(stored.candidates);
      checks.push(...stored.candidates.map((item) => check(item.name)));
    }
  } catch {
    failed = !signal.aborted;
  }

  await Promise.all(checks);
  return { failed, rest: Promise.all(late.map(checkLate)).then(() => undefined) };
}
