import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { NameCandidate } from '../../types/name-session';
import { runNameSearch, searchRefinement, searchTitle } from './nameSearch';

const generateNameSuggestions = vi.hoisted(() => vi.fn());
const addNameCandidates = vi.hoisted(() => vi.fn());
const checkNameCandidate = vi.hoisted(() => vi.fn());
const checkNameCompetition = vi.hoisted(() => vi.fn());

vi.mock('../api/chat', () => ({ generateNameSuggestions }));
vi.mock('../api/names', () => ({
  addNameCandidates,
  checkNameCandidate,
  checkNameCompetition,
}));

const suggestions = (from: number, count = 10) => ({
  suggestions: Array.from({ length: count }, (_, i) => ({ name: `Name${from + i}` })),
  usedTools: [],
});

const candidate = (name: string) =>
  ({ id: name, name, domainChecks: [] }) as unknown as NameCandidate;

function search(patch: Partial<Parameters<typeof runNameSearch>[0]> = {}) {
  return runNameSearch({
    sessionId: 's1',
    whatItIs: 'Late payment reminders',
    title: 'Late payment reminders',
    existing: [],
    total: 20,
    signal: new AbortController().signal,
    onCandidates: () => undefined,
    ...patch,
  });
}

describe('runNameSearch', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    generateNameSuggestions
      .mockResolvedValueOnce(suggestions(0))
      .mockResolvedValueOnce(suggestions(10));
    addNameCandidates.mockImplementation(async (_id, rows: { name: string }[]) => ({
      candidates: rows.map((row) => candidate(row.name)),
    }));
    checkNameCandidate.mockImplementation(async (_id, name: string) => candidate(name));
    checkNameCompetition.mockImplementation(async (_id, name: string) => candidate(name));
  });

  it('asks twice for 10 and avoids the first group the second time', async () => {
    await expect(search()).resolves.toMatchObject({ failed: false });
    expect(generateNameSuggestions.mock.calls.map(([request]) => request.count)).toEqual([10, 10]);
    expect(generateNameSuggestions.mock.calls[1][0].avoid).toEqual(
      suggestions(0).suggestions.map((row) => row.name),
    );
    expect(checkNameCandidate.mock.calls.filter((call) => !call[3].includes('app'))).toHaveLength(20);
  });

  it('starts checks before the second group arrives', async () => {
    let release: (value: unknown) => void = () => undefined;
    generateNameSuggestions.mockReset();
    generateNameSuggestions
      .mockResolvedValueOnce(suggestions(0))
      .mockImplementationOnce(() => new Promise((resolve) => (release = resolve)));
    const done = search();
    await vi.waitFor(() => expect(checkNameCandidate).toHaveBeenCalledTimes(10));
    release(suggestions(10));
    await done;
  });

  it('keeps the first group when the second fails', async () => {
    generateNameSuggestions.mockReset();
    generateNameSuggestions
      .mockResolvedValueOnce(suggestions(0))
      .mockRejectedValueOnce(new Error('down'));
    const seen = new Set<string>();
    await expect(
      search({ onCandidates: (list) => list.forEach((row) => seen.add(row.name)) }),
    ).resolves.toMatchObject({ failed: true });
    expect(seen.size).toBe(10);
  });

  it('adds nothing when generation used tools or returned no new name', async () => {
    generateNameSuggestions.mockReset();
    generateNameSuggestions.mockResolvedValueOnce({ ...suggestions(0), usedTools: ['web'] });
    await expect(search()).resolves.toMatchObject({ failed: true });
    generateNameSuggestions.mockResolvedValueOnce(suggestions(0));
    await expect(
      search({ existing: suggestions(0).suggestions }),
    ).resolves.toMatchObject({ failed: true });
    expect(addNameCandidates).not.toHaveBeenCalled();
  });

  it('sends no further check after Stop', async () => {
    const controller = new AbortController();
    const releases: Array<() => void> = [];
    checkNameCandidate.mockImplementation(
      (_id, name: string) =>
        new Promise((resolve) => releases.push(() => resolve(candidate(name)))),
    );
    const done = search({ total: 10, signal: controller.signal });
    await vi.waitFor(() => expect(releases).toHaveLength(4));
    controller.abort();
    releases.forEach((release) => release());
    await expect(done).resolves.toMatchObject({ failed: false });
    await (await done).rest;
    expect(checkNameCandidate).toHaveBeenCalledTimes(4);
  });

  it('runs at most 4 checks at once', async () => {
    let active = 0;
    let peak = 0;
    checkNameCandidate.mockImplementation(async (_id, name: string) => {
      peak = Math.max(peak, ++active);
      await new Promise((resolve) => setTimeout(resolve, 1));
      active -= 1;
      return candidate(name);
    });
    await (await search()).rest;
    expect(peak).toBe(4);
    expect(checkNameCandidate).toHaveBeenCalledTimes(40);
  });

  const endings = () => checkNameCandidate.mock.calls.map((call) => call[3].join());

  it('asks for .app and .dev only after every other ending has settled', async () => {
    const releases: Array<() => void> = [];
    checkNameCandidate.mockImplementation(
      (_id, name: string) =>
        new Promise((resolve) => releases.push(() => resolve(candidate(name)))),
    );
    const done = search({ total: 10 });
    for (let index = 0; index < 9; index += 1) {
      await vi.waitFor(() => expect(releases.length).toBeGreaterThan(index));
      releases[index]();
    }
    await vi.waitFor(() => expect(releases).toHaveLength(10));
    expect(new Set(endings())).toEqual(new Set(['com,com.br,io,xyz']));
    releases[9]();
    // The search is over while the slow endings are still unanswered.
    const { rest } = await done;
    await vi.waitFor(() => expect(releases).toHaveLength(14));
    expect(endings().slice(10)).toEqual(Array(4).fill('app,dev'));
    for (let index = 10; index < 20; index += 1) {
      await vi.waitFor(() => expect(releases.length).toBeGreaterThan(index));
      releases[index]();
    }
    await rest;
  });

  it('sends no further .app and .dev check once aborted', async () => {
    const controller = new AbortController();
    const releases: Array<() => void> = [];
    checkNameCandidate.mockImplementation((_id, name: string, _signal, asked: string[]) =>
      asked.includes('app')
        ? new Promise((resolve) => releases.push(() => resolve(candidate(name))))
        : Promise.resolve(candidate(name)),
    );
    checkNameCompetition.mockImplementation(
      (_id, name: string) =>
        new Promise((resolve) => releases.push(() => resolve(candidate(name)))),
    );
    const onLateChecked = vi.fn();
    const { rest } = await search({ total: 10, signal: controller.signal, onLateChecked });
    await vi.waitFor(() => expect(releases).toHaveLength(8));
    controller.abort();
    releases.forEach((release) => release());
    await rest;
    expect(checkNameCandidate).toHaveBeenCalledTimes(14);
    expect(checkNameCompetition).toHaveBeenCalledTimes(4);
    expect(onLateChecked).not.toHaveBeenCalled();
  });

  it('asks for competition after the domains, without waiting for .app and .dev', async () => {
    let domains = 0;
    checkNameCandidate.mockImplementation((_id, name: string, _signal, asked: string[]) => {
      if (asked.includes('app')) return new Promise(() => undefined);
      domains += 1;
      return Promise.resolve(candidate(name));
    });
    checkNameCompetition.mockImplementation(async (_id, name: string) => {
      expect(domains).toBe(10);
      if (name === 'Name3') throw new Error('down');
      return candidate(name);
    });
    const onLateQueued = vi.fn();
    const onLateChecked = vi.fn();
    await search({ total: 10, onLateQueued, onLateChecked });
    await vi.waitFor(() => expect(onLateChecked).toHaveBeenCalledTimes(10));
    expect(onLateQueued.mock.calls[0][0]).toHaveLength(20);
    expect(onLateChecked).toHaveBeenCalledWith('competition', 'Name0', candidate('Name0'));
    expect(onLateChecked).toHaveBeenCalledWith('competition', 'Name3', null);
  });

  it('sends what the person liked and disliked, and lets that style lead', async () => {
    await search({
      total: 10,
      existing: [
        { name: 'Quittanza', favorited: true },
        { name: 'Owedmoss', reaction: 'passed' },
        { name: 'Unmarked' },
      ],
    });
    const [request] = generateNameSuggestions.mock.calls[0];
    expect(request).toMatchObject({ liked: ['Quittanza'], disliked: ['Owedmoss'] });
    expect(request.refinement).toBe(searchRefinement(undefined, true));
    expect(request.refinement).not.toContain('Blend');
    expect(searchRefinement()).toContain('Blend');
  });

  it('sends the rule for free names with every group', async () => {
    await search({ refinement: 'Use invented words only.' });
    const sent = generateNameSuggestions.mock.calls.map(([request]) => request.refinement);
    expect(sent).toEqual(Array(2).fill(searchRefinement('Use invented words only.')));
    expect(sent[0]).toContain(searchRefinement());
    expect(sent[0]).toContain('Use invented words only.');
  });

  it('covers names whose slow checks were cut short in an earlier run', async () => {
    const com = { tld: 'com', availability: 'taken' } as NameCandidate['domainChecks'][number];
    const { rest } = await search({
      total: 10,
      existing: [{ ...candidate('Old'), domainChecks: [com] }],
    });
    await rest;
    const late = checkNameCandidate.mock.calls.filter((call) => call[3].includes('app'));
    expect(late.map((call) => call[1])).toContain('Old');
    expect(late).toHaveLength(11);
    expect(checkNameCompetition.mock.calls.map((call) => call[1])).toContain('Old');
  });
});

describe('searchTitle', () => {
  it('cuts at the last word within 60 characters', () => {
    expect(searchTitle('  An app  ')).toBe('An app');
    expect(searchTitle(`${'word '.repeat(20)}`)).toBe('word '.repeat(12).trim());
    expect(searchTitle('x'.repeat(70))).toBe('x'.repeat(60));
  });
});
