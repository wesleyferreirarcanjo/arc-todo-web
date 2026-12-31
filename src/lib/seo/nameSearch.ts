import type { NameCandidate } from '../../types/name-session';
import { generateNameSuggestions } from '../api/chat';
import { addNameCandidates, checkNameCandidate } from '../api/names';
import { DEFAULT_NAMING_GOAL, normalizeNameKey } from '../names/catalog';
import { dropAvoidedNames, sessionAvoidList } from '../names/wave';
import { LATE_ENDINGS, NAME_ENDINGS } from './nameFacts';

export const SEARCH_GROUP = 10;
const CHECKS_AT_ONCE = 4;
const TITLE_MAX = 60;
const FIRST_ENDINGS = NAME_ENDINGS.filter((tld) => !LATE_ENDINGS.includes(tld));

type Known = Pick<NameCandidate, 'name'> & Partial<Pick<NameCandidate, 'id' | 'domainChecks'>>;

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
 * `rest` then looks up the slow ones. `failed` means a group did not arrive.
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
  /** These names are still to get the slow endings. */
  onLateQueued?(ids: string[]): void;
  /** One of them is done. Null when its check failed. */
  onLateChecked?(id: string, checked: NameCandidate | null): void;
}): Promise<{ failed: boolean; rest: Promise<void> }> {
  const { sessionId, signal, onCandidates } = opts;
  const added: { name: string }[] = [];
  const checks: Promise<void>[] = [];
  const first = pool(CHECKS_AT_ONCE);
  const later = pool(CHECKS_AT_ONCE);
  let failed = false;
  // Names of an earlier run whose slow endings never arrived are looked up again.
  const late = opts.existing.filter(
    (item): item is Known & { id: string } =>
      Boolean(item.id && item.domainChecks?.length) &&
      LATE_ENDINGS.some((tld) => !item.domainChecks?.some((check) => check.tld === tld)),
  ) as { id: string; name: string }[];
  if (late.length) opts.onLateQueued?.(late.map((item) => item.id));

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

  const checkLate = ({ id, name }: { id: string; name: string }) =>
    later(async () => {
      if (signal.aborted) return;
      let checked: NameCandidate | null = null;
      try {
        checked = await checkNameCandidate(sessionId, name, signal, LATE_ENDINGS);
      } catch {
        // Those endings read Unknown.
      }
      if (!signal.aborted) opts.onLateChecked?.(id, checked);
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
          refinement: opts.refinement,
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
      late.push(...stored.candidates);
      opts.onLateQueued?.(stored.candidates.map((item) => item.id));
      onCandidates(stored.candidates);
      checks.push(...stored.candidates.map((item) => check(item.name)));
    }
  } catch {
    failed = !signal.aborted;
  }

  await Promise.all(checks);
  return { failed, rest: Promise.all(late.map(checkLate)).then(() => undefined) };
}
