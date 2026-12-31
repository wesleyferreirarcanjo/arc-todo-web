import type { NameCandidate } from '../../types/name-session';
import { generateNameSuggestions } from '../api/chat';
import { addNameCandidates, checkNameCandidate } from '../api/names';
import { DEFAULT_NAMING_GOAL, normalizeNameKey } from '../names/catalog';
import { dropAvoidedNames, sessionAvoidList } from '../names/wave';

export const SEARCH_GROUP = 10;
const CHECKS_AT_ONCE = 4;
const TITLE_MAX = 60;

/** The session title: the description, cut at a word. */
export function searchTitle(description: string): string {
  const text = description.trim().replace(/\s+/g, ' ');
  if (text.length <= TITLE_MAX) return text;
  const space = text.lastIndexOf(' ', TITLE_MAX);
  return text.slice(0, space > 0 ? space : TITLE_MAX);
}

/**
 * Generates names in groups of 10, stores each group, then checks it while the
 * next group is being written. `failed` means a group did not arrive.
 */
export async function runNameSearch(opts: {
  sessionId: string;
  whatItIs: string;
  title: string;
  existing: { name: string }[];
  total: number;
  refinement?: string;
  signal: AbortSignal;
  /** New rows first, then the same rows again as each check returns. */
  onCandidates(list: NameCandidate[]): void;
}): Promise<{ failed: boolean }> {
  const { sessionId, signal, onCandidates } = opts;
  const added: { name: string }[] = [];
  const checks: Promise<void>[] = [];
  const waiting: Array<() => void> = [];
  let active = 0;
  let failed = false;

  async function check(name: string) {
    // A finished check hands its slot straight to the next one in line.
    if (active < CHECKS_AT_ONCE) active += 1;
    else await new Promise<void>((resolve) => waiting.push(resolve));
    try {
      if (signal.aborted) return;
      const checked = await checkNameCandidate(sessionId, name, signal);
      if (!signal.aborted) onCandidates([checked]);
    } catch {
      // The name stays unchecked and reads Unknown (BR-NAME-02).
    } finally {
      const next = waiting.shift();
      if (next) next();
      else active -= 1;
    }
  }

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
      onCandidates(stored.candidates);
      checks.push(...stored.candidates.map((item) => check(item.name)));
    }
  } catch {
    failed = !signal.aborted;
  }

  await Promise.all(checks);
  return { failed };
}
