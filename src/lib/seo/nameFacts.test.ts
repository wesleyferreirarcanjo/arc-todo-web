import { describe, expect, it } from 'vitest';
import type { NameCandidate } from '../../types/name-session';
import { bestDomain, domainHost, handleSummary, lateKey, nameFacts } from './nameFacts';

const candidate = (patch: Partial<NameCandidate> = {}) =>
  ({ id: '1', name: 'Cobrito', domainChecks: [], ...patch }) as NameCandidate;

const check = (tld: string, availability: 'available' | 'taken' | 'unknown') =>
  ({ tld, availability, host: `cobrito.${tld}` }) as NameCandidate['domainChecks'][number];

describe('nameFacts', () => {
  it('lists six endings in a fixed order, Unknown when a check is missing', () => {
    const { domains } = nameFacts(
      candidate({ domainChecks: [check('io', 'taken'), check('com', 'available')] }),
    );
    expect(domains.map((fact) => fact.label)).toEqual([
      '.com', '.com.br', '.app', '.io', '.dev', '.xyz',
    ]);
    expect(domains.map((fact) => [fact.value, fact.tone])).toEqual([
      ['Available', 'good'],
      ['Unknown', 'warn'],
      ['Unknown', 'warn'],
      ['Taken', 'neutral'],
      ['Unknown', 'warn'],
      ['Unknown', 'warn'],
    ]);
  });

  it('names competition Low, High or Unknown', () => {
    const value = (status?: 'quiet' | 'crowded' | 'unknown') =>
      nameFacts(
        candidate(status ? { organicCompetition: { status } as NameCandidate['organicCompetition'] } : {}),
      ).competition.value;
    expect([value('quiet'), value('crowded'), value('unknown'), value()]).toEqual([
      'Low', 'High', 'Unknown', 'Unknown',
    ]);
  });

  it('reads Checking only for the slow check that is still on its way', () => {
    const read = (late: string[], patch: Partial<NameCandidate> = {}) => {
      const facts = nameFacts(candidate(patch), new Set(late));
      return [facts.domains[2].value, facts.competition.value];
    };
    expect(read([lateKey('endings', '1')])).toEqual(['Checking', 'Unknown']);
    expect(read([lateKey('competition', '1')])).toEqual(['Unknown', 'Checking']);
    expect(read([lateKey('competition', '2')])).toEqual(['Unknown', 'Unknown']);
    expect(
      read([lateKey('competition', '1')], {
        organicCompetition: { status: 'quiet' } as NameCandidate['organicCompetition'],
      }),
    ).toEqual(['Unknown', 'Low']);
  });

  it('keeps Portuguese and English apart and maps the spoken bands', () => {
    expect(nameFacts(candidate()).portuguese.value).toBe('Easy');
    expect(nameFacts(candidate({ name: 'Thrashkwy' })).portuguese.value).toBe('Hard');
    expect(nameFacts(candidate({ name: 'Kayo' })).portuguese).toMatchObject({
      label: 'Say in Portuguese',
    });
  });

  it('shows five networks, Unknown when missing', () => {
    const { handles } = nameFacts(
      candidate({
        handleChecks: [
          { platform: 'x', availability: 'available' },
          { platform: 'tiktok', availability: 'taken' },
        ] as NameCandidate['handleChecks'],
      }),
    );
    expect(handles.map((fact) => `${fact.label}:${fact.value}`)).toEqual([
      'Instagram:Unknown', 'Facebook:Unknown', 'TikTok:Taken', 'YouTube:Unknown', 'X:Available',
    ]);
    expect(handleSummary(handles)).toBe('1 available, 3 unknown');
  });

  it('picks the first available domain', () => {
    const name = candidate({
      domainChecks: [check('app', 'available'), check('com.br', 'available'), check('com', 'taken')],
    });
    expect(bestDomain(name)).toBe('cobrito.com.br');
    expect(bestDomain(candidate())).toBeNull();
    expect(domainHost(candidate({ name: 'Café Já' }), 'com')).toBe('cafeja.com');
  });
});
