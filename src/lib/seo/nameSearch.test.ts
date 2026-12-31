import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { NameCandidate } from '../../types/name-session';
import { runNameSearch, searchTitle } from './nameSearch';

const generateNameSuggestions = vi.hoisted(() => vi.fn());
const addNameCandidates = vi.hoisted(() => vi.fn());
const checkNameCandidate = vi.hoisted(() => vi.fn());

vi.mock('../api/chat', () => ({ generateNameSuggestions }));
vi.mock('../api/names', () => ({ addNameCandidates, checkNameCandidate }));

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
  });

  it('asks twice for 10 and avoids the first group the second time', async () => {
    await expect(search()).resolves.toEqual({ failed: false });
    expect(generateNameSuggestions.mock.calls.map(([request]) => request.count)).toEqual([10, 10]);
    expect(generateNameSuggestions.mock.calls[1][0].avoid).toEqual(
      suggestions(0).suggestions.map((row) => row.name),
    );
    expect(checkNameCandidate).toHaveBeenCalledTimes(20);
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
    ).resolves.toEqual({ failed: true });
    expect(seen.size).toBe(10);
  });

  it('adds nothing when generation used tools or returned no new name', async () => {
    generateNameSuggestions.mockReset();
    generateNameSuggestions.mockResolvedValueOnce({ ...suggestions(0), usedTools: ['web'] });
    await expect(search()).resolves.toEqual({ failed: true });
    generateNameSuggestions.mockResolvedValueOnce(suggestions(0));
    await expect(
      search({ existing: suggestions(0).suggestions }),
    ).resolves.toEqual({ failed: true });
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
    await expect(done).resolves.toEqual({ failed: false });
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
    await search();
    expect(peak).toBe(4);
  });
});

describe('searchTitle', () => {
  it('cuts at the last word within 60 characters', () => {
    expect(searchTitle('  An app  ')).toBe('An app');
    expect(searchTitle(`${'word '.repeat(20)}`)).toBe('word '.repeat(12).trim());
    expect(searchTitle('x'.repeat(70))).toBe('x'.repeat(60));
  });
});
