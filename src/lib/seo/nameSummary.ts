import type { NameCandidate } from '../../types/name-session';
import { hubCountLabel } from '../ui/hubCount';

/** "20 names, 13 with .com available". */
export function nameSummary(candidates: NameCandidate[]): string {
  const free = candidates.filter((item) =>
    item.domainChecks?.some((check) => check.tld === 'com' && check.availability === 'available'),
  ).length;
  return `${hubCountLabel(candidates.length, 'name')}, ${free} with .com available`;
}
