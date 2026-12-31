import { handlePlatformLabel } from '../../components/names/labels';
import type { Availability, NameCandidate } from '../../types/name-session';
import { slugifyName } from '../names/catalog';
import { spokenBand, spokenClarity } from '../names/pronunciation';

export type Fact = { label: string; value: string; tone: 'good' | 'warn' | 'neutral' };

export const NAME_ENDINGS = ['com', 'com.br', 'app', 'io', 'dev', 'xyz'] as const;
const NETWORKS = ['instagram', 'facebook', 'tiktok', 'youtube', 'x'] as const;

const AVAILABILITY: Record<Availability, Omit<Fact, 'label'>> = {
  available: { value: 'Available', tone: 'good' },
  taken: { value: 'Taken', tone: 'neutral' },
  unknown: { value: 'Unknown', tone: 'warn' },
};

const SPOKEN = {
  clean: { value: 'Easy', tone: 'good' },
  awkward: { value: 'Fair', tone: 'warn' },
  hard: { value: 'Hard', tone: 'warn' },
} as const;

const domainCheck = (candidate: NameCandidate, tld: string) =>
  candidate.domainChecks?.find((check) => check.tld === tld);

export function domainHost(candidate: NameCandidate, tld: string): string {
  return domainCheck(candidate, tld)?.host ?? `${slugifyName(candidate.name)}.${tld}`;
}

/** The first available domain, in the order of the endings. */
export function bestDomain(candidate: NameCandidate): string | null {
  const tld = NAME_ENDINGS.find((item) => domainCheck(candidate, item)?.availability === 'available');
  return tld ? domainHost(candidate, tld) : null;
}

/** The one source of the words that details and compare print about a name. */
export function nameFacts(candidate: NameCandidate): {
  domains: Fact[];
  competition: Fact;
  portuguese: Fact;
  english: Fact;
  handles: Fact[];
} {
  const status = candidate.organicCompetition?.status;
  const clarity = spokenClarity(candidate.name);
  return {
    domains: NAME_ENDINGS.map((tld) => ({
      label: `.${tld}`,
      ...AVAILABILITY[domainCheck(candidate, tld)?.availability ?? 'unknown'],
    })),
    competition: {
      label: 'Search competition',
      ...(status === 'quiet'
        ? { value: 'Low', tone: 'good' }
        : status === 'crowded'
          ? { value: 'High', tone: 'warn' }
          : AVAILABILITY.unknown),
    },
    portuguese: { label: 'Say in Portuguese', ...SPOKEN[spokenBand(clarity.pt.score)] },
    english: { label: 'Say in English', ...SPOKEN[spokenBand(clarity.en.score)] },
    handles: NETWORKS.map((platform) => ({
      label: handlePlatformLabel(platform),
      ...AVAILABILITY[
        candidate.handleChecks?.find((check) => check.platform === platform)?.availability ??
          'unknown'
      ],
    })),
  };
}

/** "3 available, 2 unknown". Taken is what is left. */
export function handleSummary(handles: Fact[]): string {
  const available = handles.filter((fact) => fact.value === 'Available').length;
  const unknown = handles.filter((fact) => fact.value === 'Unknown').length;
  return unknown ? `${available} available, ${unknown} unknown` : `${available} available`;
}
