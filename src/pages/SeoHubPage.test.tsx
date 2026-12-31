import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NameResults } from '../components/seo/NameResults';
import type { NameCandidate, ProjectNameSession } from '../types/name-session';
import { ApiError } from '../lib/api/client';
import { SeoHubPage } from './SeoHubPage';

const names = vi.hoisted(() => ({
  createNameSession: vi.fn(),
  fetchNameSession: vi.fn(),
  fetchNameSessions: vi.fn(),
  setNameCandidateFavorite: vi.fn(),
  setNameCandidateReaction: vi.fn(),
  addNameCandidates: vi.fn(),
  checkNameCandidate: vi.fn(),
  checkNameCompetition: vi.fn(),
  checkNameHandles: vi.fn(),
  recommendNameCandidate: vi.fn(),
}));
const generateNameSuggestions = vi.hoisted(() => vi.fn());
const fetchAllSeoSites = vi.hoisted(() => vi.fn());

vi.mock('../lib/api/names', async () => {
  const actual = await vi.importActual<typeof import('../lib/api/names')>('../lib/api/names');
  return { ...actual, ...names };
});
vi.mock('../lib/api/chat', () => ({ generateNameSuggestions }));
vi.mock('../lib/api/seo', () => ({ fetchAllSeoSites, createSeoSite: vi.fn() }));

const candidate = (name: string, com?: 'available' | 'taken') =>
  ({
    id: `id-${name}`,
    name,
    domainChecks: com ? [{ tld: 'com', availability: com }] : [],
  }) as unknown as NameCandidate;

const session = (candidates: NameCandidate[]) =>
  ({
    id: 's1',
    title: 'Late payment app',
    productDescription: { whatItIs: 'Late payment app' },
    candidates,
  }) as unknown as ProjectNameSession;

function Where() {
  return <output data-testid="where">{useLocation().search}</output>;
}

function renderPage(path = '/seo') {
  render(
    <MemoryRouter initialEntries={[path]}>
      <SeoHubPage />
      <Where />
    </MemoryRouter>,
  );
}

const field = () => screen.getByRole('textbox', { name: 'What does the business do?' });

describe('SeoHubPage name finder', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    fetchAllSeoSites.mockResolvedValue([]);
    names.fetchNameSessions.mockResolvedValue([]);
    names.setNameCandidateFavorite.mockResolvedValue({});
    names.checkNameCompetition.mockRejectedValue(new Error('down'));
  });
  afterEach(cleanup);

  it('asks what the business does and starts nothing when blank', async () => {
    renderPage();
    await userEvent.click(screen.getByRole('button', { name: 'Find names' }));
    expect(screen.getByRole('alert').textContent).toBe('Say what the business does to continue.');
    expect(document.activeElement).toBe(field());
    expect(names.createNameSession).not.toHaveBeenCalled();
  });

  it('restores names and hearts from the URL without generating or checking', async () => {
    names.fetchNameSession.mockResolvedValue(
      session([
        candidate('Vencia', 'available'),
        { ...candidate('Quitado'), favorited: true },
      ]),
    );
    renderPage('/seo?session=s1');
    await screen.findByText('Vencia');
    expect(screen.getByText('2 names, 1 with .com available')).toBeTruthy();
    const row = screen.getByRole('rowheader', { name: /Quitado/ }).closest('tr') as HTMLElement;
    expect(within(row).getAllByText('Unknown')).toHaveLength(5);
    expect(
      screen.getByRole('button', { name: 'Keep Quitado' }).getAttribute('aria-pressed'),
    ).toBe('true');
    expect(screen.getByRole('region', { name: 'Kept names' }).textContent).toContain('1 kept');
    expect(generateNameSuggestions).not.toHaveBeenCalled();
    expect(names.checkNameCandidate).not.toHaveBeenCalled();
    expect(names.fetchNameSessions).not.toHaveBeenCalled();
    // One kept name opens; there is nothing to compare it with.
    expect(screen.queryByRole('link', { name: 'Compare' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Open name' })).toBeTruthy();
  });

  it('rolls a heart back when it cannot be saved', async () => {
    names.fetchNameSession.mockResolvedValue(session([candidate('Vencia')]));
    names.setNameCandidateFavorite.mockRejectedValue(new Error('Not saved'));
    renderPage('/seo?session=s1');
    const heart = await screen.findByRole('button', { name: 'Keep Vencia' });
    await userEvent.click(heart);
    await screen.findByText('Not saved');
    expect(heart.getAttribute('aria-pressed')).toBe('false');
    expect(screen.queryByRole('region', { name: 'Kept names' })).toBeNull();
  });

  it('takes a disliked name off the list, and follows the marks when asked for more', async () => {
    names.fetchNameSession.mockResolvedValue(
      session([
        { ...candidate('Vencia', 'available'), favorited: true },
        candidate('Quitado'),
        candidate('Owedmoss'),
      ]),
    );
    names.setNameCandidateReaction.mockResolvedValue({});
    generateNameSuggestions.mockResolvedValue({ suggestions: [], usedTools: [] });
    renderPage('/seo?session=s1');
    await userEvent.click(await screen.findByRole('button', { name: 'Dislike Quitado' }));
    expect(screen.queryByText('Quitado')).toBeNull();
    expect(screen.getByText('2 names, 1 with .com available')).toBeTruthy();
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Dislike Owedmoss' }));

    // Disliking a kept name takes it out of the kept names too.
    await userEvent.click(screen.getByRole('button', { name: 'Dislike Vencia' }));
    expect(screen.queryByRole('region', { name: 'Kept names' })).toBeNull();
    await waitFor(() =>
      expect(names.setNameCandidateReaction.mock.calls.map((call) => call.slice(1))).toEqual([
        ['id-Quitado', { reaction: 'passed' }],
        ['id-Vencia', { reaction: 'passed' }],
      ]),
    );
    expect(names.setNameCandidateFavorite).toHaveBeenCalledWith('s1', 'id-Vencia', {
      favorited: false,
    });

    // A heart brings a disliked name back.
    await userEvent.click(screen.getByRole('button', { name: 'Disliked 2' }));
    await userEvent.click(screen.getByRole('button', { name: 'Keep Vencia' }));
    await userEvent.click(screen.getByRole('button', { name: 'All 2' }));
    expect(screen.getByRole('rowheader', { name: /Vencia/ })).toBeTruthy();
    await waitFor(() =>
      expect(names.setNameCandidateReaction).toHaveBeenLastCalledWith('s1', 'id-Vencia', {
        reaction: null,
      }),
    );

    await userEvent.click(screen.getByRole('button', { name: 'Add more names' }));
    await waitFor(() => expect(generateNameSuggestions).toHaveBeenCalled());
    expect(generateNameSuggestions.mock.calls[0][0]).toMatchObject({
      liked: ['Vencia'],
      disliked: ['Quitado'],
    });
  });

  it('puts a disliked name back when the dislike cannot be saved', async () => {
    names.fetchNameSession.mockResolvedValue(
      session([{ ...candidate('Vencia'), favorited: true }]),
    );
    names.setNameCandidateReaction.mockRejectedValue(new Error('Not saved'));
    renderPage('/seo?session=s1');
    await userEvent.click(await screen.findByRole('button', { name: 'Dislike Vencia' }));
    await screen.findByText('Not saved');
    // The heart was already taken back on the server, so it stays off here too.
    expect(screen.getByRole('button', { name: 'Keep Vencia' }).getAttribute('aria-pressed')).toBe(
      'false',
    );
  });

  it('creates a search from one sentence and keeps the first names when the rest fail', async () => {
    names.createNameSession.mockResolvedValue({ id: 's1' });
    names.fetchNameSession.mockResolvedValue(session([]));
    names.addNameCandidates.mockImplementation(async (_id, rows: { name: string }[]) => ({
      candidates: rows.map((row) => candidate(row.name)),
    }));
    names.checkNameCandidate.mockImplementation(async (_id, name: string) =>
      candidate(name, 'available'),
    );
    generateNameSuggestions
      .mockResolvedValueOnce({ suggestions: [{ name: 'Vencia' }], usedTools: [] })
      .mockRejectedValueOnce(new Error('down'));
    renderPage();
    await userEvent.type(field(), 'Late payment app{Enter}');
    await screen.findByText('10 more names did not load.');
    expect(screen.getByText('Vencia')).toBeTruthy();
    // The router updates the URL in a transition, which can land after the message.
    await waitFor(() => expect(screen.getByTestId('where').textContent).toBe('?session=s1'));
    expect(screen.getByRole('button', { name: '.com available 1' })).toBeTruthy();

    generateNameSuggestions.mockResolvedValueOnce({
      suggestions: [{ name: 'Cobrito' }],
      usedTools: [],
    });
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await screen.findByText('Cobrito');
    expect(screen.queryByText('10 more names did not load.')).toBeNull();
    expect(names.createNameSession).toHaveBeenCalledTimes(1);
  });

  it('keeps the sentence and offers Try again when nothing could be generated', async () => {
    names.createNameSession.mockRejectedValue(new Error('down'));
    renderPage();
    await userEvent.type(field(), 'Late payment app{Enter}');
    await screen.findByText('The names did not load. Try again in a moment.');
    expect((field() as HTMLTextAreaElement).value).toBe('Late payment app');
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
    expect(screen.getByText('No names found')).toBeTruthy();
  });

  it('shows Stop while names arrive and stops without losing the screen', async () => {
    names.createNameSession.mockResolvedValue({ id: 's1' });
    names.fetchNameSession.mockResolvedValue(session([]));
    generateNameSuggestions.mockReturnValue(new Promise(() => undefined));
    renderPage();
    await userEvent.type(field(), 'Late payment app{Enter}');
    await screen.findByText('Finding 20 names...');
    await userEvent.click(screen.getByRole('button', { name: 'Stop' }));
    expect(generateNameSuggestions.mock.calls[0][1].aborted).toBe(true);
    expect(screen.getByRole('button', { name: 'Find names' })).toBeTruthy();
    expect(screen.getByText('Stopped.').getAttribute('role')).toBe('status');
  });

  it('keeps the finder usable when the sites request fails', async () => {
    fetchAllSeoSites.mockRejectedValue(new Error('Sites are down'));
    names.fetchNameSessions.mockResolvedValue([
      {
        id: 's2',
        title: 'Guild calendar',
        mine: true,
        candidateCount: 40,
        keptCount: 6,
        recommendedName: null,
        updatedAt: '2026-12-30',
      },
    ]);
    renderPage();
    await screen.findByText('Sites are down');
    expect(screen.getByRole('link', { name: /Guild calendar/ }).getAttribute('href')).toBe(
      '/seo?session=s2',
    );
    expect(screen.getByText('40 names, 6 kept')).toBeTruthy();
    expect((screen.getByRole('button', { name: 'Find names' }) as HTMLButtonElement).disabled).toBe(
      false,
    );
    await waitFor(() => expect(fetchAllSeoSites).toHaveBeenCalledTimes(1));
    expect(names.fetchNameSessions).toHaveBeenCalledTimes(1);
  });

  it('opens a name by its id', async () => {
    const onOpen = vi.fn();
    render(
      <MemoryRouter>
        <NameResults
          candidates={[candidate('Vencia')]}
          checking={new Set()}
          running={false}
          remaining={0}
          onRefine={() => undefined}
          onHeart={() => undefined}
          onOpen={onOpen}
          compareHref="/seo?session=s1&view=compare"
        />
      </MemoryRouter>,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Vencia' }));
    expect(onOpen).toHaveBeenCalledWith('id-Vencia');
  });
});

const checked = (name: string, patch: Partial<NameCandidate> = {}) => ({
  ...candidate(name, 'available'),
  ...patch,
});

const owned = (candidates: NameCandidate[], patch: Partial<ProjectNameSession> = {}) => ({
  ...session(candidates),
  canManageFeedback: true,
  recommendedCandidateId: null,
  ...patch,
});

describe('SeoHubPage details, compare and choice', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    fetchAllSeoSites.mockResolvedValue([]);
    names.fetchNameSessions.mockResolvedValue([]);
    names.setNameCandidateFavorite.mockResolvedValue({});
    names.checkNameHandles.mockImplementation(async (_id, name: string) =>
      checked(name, {
        handleChecks: [{ platform: 'x', availability: 'available' }] as NameCandidate['handleChecks'],
      }),
    );
  });
  afterEach(cleanup);

  it('opens details from the URL and returns focus to the row on close', async () => {
    names.fetchNameSession.mockResolvedValue(owned([checked('Vencia')]));
    renderPage('/seo?session=s1&name=id-Vencia');
    const heading = await screen.findByRole('heading', { name: 'Vencia' });
    await waitFor(() => expect(document.activeElement).toBe(heading));
    expect(screen.getByText('vencia.com.br')).toBeTruthy();
    expect(screen.getByText('Keep this name to check social handles.')).toBeTruthy();
    expect(names.checkNameHandles).not.toHaveBeenCalled();
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('heading', { name: 'Vencia' })).toBeNull();
    expect(screen.getByTestId('where').textContent).toBe('?session=s1');
    expect(document.activeElement).toBe(screen.getByRole('button', { name: /^Vencia/ }));
  });

  it('checks an unchecked name once, and handles only after the heart is saved', async () => {
    let saved: () => void = () => undefined;
    names.setNameCandidateFavorite.mockImplementation(
      () => new Promise<void>((resolve) => (saved = () => resolve())),
    );
    names.checkNameCandidate.mockImplementation(async () => checked('Vencia'));
    names.fetchNameSession.mockResolvedValue(owned([candidate('Vencia')]));
    renderPage('/seo?session=s1&name=id-Vencia');
    await screen.findByRole('heading', { name: 'Vencia' });
    await waitFor(() => expect(names.checkNameCandidate).toHaveBeenCalledTimes(1));
    await userEvent.click(screen.getByRole('button', { name: 'Keep' }));
    expect(names.checkNameHandles).not.toHaveBeenCalled();
    saved();
    await waitFor(() => expect(names.checkNameHandles).toHaveBeenCalledTimes(1));
    expect(await screen.findByText('Instagram')).toBeTruthy();
  });

  it('keeps the domains when the handle check fails and offers Try again', async () => {
    names.checkNameHandles.mockRejectedValueOnce(new Error('down'));
    names.fetchNameSession.mockResolvedValue(owned([checked('Vencia', { favorited: true })]));
    renderPage('/seo?session=s1&name=id-Vencia');
    const retry = await screen.findByRole('button', { name: 'Try again' });
    const panel = retry.closest('section') as HTMLElement;
    expect(within(panel).getAllByText('Available')).toHaveLength(1);
    expect(within(panel).getByText('Instagram').nextSibling?.textContent).toBe('Unknown');
    await userEvent.click(retry);
    await waitFor(() =>
      expect(within(panel).getByText('X').nextSibling?.textContent).toBe('Available'),
    );
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
  });

  it('shows no Choose button to someone who cannot decide', async () => {
    names.fetchNameSession.mockResolvedValue(
      owned(
        [checked('Vencia', { favorited: true }), checked('Cobrito', { favorited: true })],
        { canManageFeedback: false },
      ),
    );
    renderPage('/seo?session=s1&view=compare');
    await screen.findByRole('heading', { name: 'Compare names' });
    await waitFor(() => expect(screen.getAllByText('1 available, 4 unknown')).toHaveLength(2));
    expect(screen.getByText('2 kept')).toBeTruthy();
    expect(screen.getByText('These checks do not cover trademarks.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Choose/ })).toBeNull();
  });

  it('chooses a name from Compare and shows the chosen view', async () => {
    const kept = [checked('Vencia', { favorited: true }), checked('Cobrito', { favorited: true })];
    names.fetchNameSession.mockResolvedValue(owned(kept));
    names.recommendNameCandidate.mockResolvedValue(
      owned(kept, { recommendedCandidateId: 'id-Cobrito' }),
    );
    renderPage('/seo?session=s1&view=compare');
    await userEvent.click(await screen.findByRole('button', { name: 'Choose Cobrito' }));
    const heading = await screen.findByRole('heading', { name: 'Name chosen' });
    await waitFor(() => expect(document.activeElement).toBe(heading));
    expect(screen.getByTestId('where').textContent).toBe('?session=s1');
  });

  it('shows the chosen name after a reload, and the list again through Change name', async () => {
    names.fetchNameSession.mockResolvedValue(
      owned([checked('Cobrito')], { recommendedCandidateId: 'id-Cobrito' }),
    );
    // setup() gives jsdom a clipboard.
    const user = userEvent.setup();
    renderPage('/seo?session=s1');
    await screen.findByRole('heading', { name: 'Name chosen' });
    expect(screen.getByText('cobrito.com is available')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Copy cobrito.com' })).toBeTruthy();
    expect(screen.getByText('1 name is in Names')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Copy name' }));
    expect(await screen.findByText('Copied')).toBeTruthy();
    vi.spyOn(navigator.clipboard, 'writeText').mockRejectedValueOnce(new Error('blocked'));
    await user.click(screen.getByRole('button', { name: 'Copy cobrito.com' }));
    expect(await screen.findByText(/Copying was blocked/)).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Change name' }));
    expect(screen.getByTestId('where').textContent).toBe('?session=s1&view=list');
    expect(screen.getByRole('button', { name: /^Cobrito/ })).toBeTruthy();
  });

  it('sends a refused choice to Names', async () => {
    names.fetchNameSession.mockResolvedValue(owned([checked('Vencia')]));
    names.recommendNameCandidate.mockRejectedValue(
      new ApiError('refused', 400, 'ERR-ARC-NAME-24'),
    );
    renderPage('/seo?session=s1&name=id-Vencia');
    await userEvent.click(await screen.findByRole('button', { name: 'Choose name' }));
    const link = await screen.findByRole('link', { name: 'Choose in Names' });
    expect(link.getAttribute('href')).toBe('/names/s1');
  });

  it('checks a name the person has without asking about the business', async () => {
    names.createNameSession.mockResolvedValue({ id: 's1' });
    names.checkNameCandidate.mockResolvedValue(checked('Cobrito'));
    names.fetchNameSession.mockResolvedValue(
      owned([checked('Cobrito')], { productDescription: {} }),
    );
    renderPage('/seo?view=check');
    const input = screen.getByRole('textbox', { name: 'Which name do you have?' });
    await userEvent.click(screen.getByRole('button', { name: 'Check name' }));
    expect(screen.getByRole('alert').textContent).toBe('Enter a name to continue.');
    expect(names.createNameSession).not.toHaveBeenCalled();
    await userEvent.type(input, 'Cobrito{Enter}');
    await screen.findByRole('heading', { name: 'Cobrito' });
    expect(names.createNameSession.mock.calls[0][0]).toMatchObject({
      title: 'Cobrito',
      productDescription: {},
    });
    expect(screen.getByTestId('where').textContent).toBe('?session=s1&name=id-Cobrito');
    expect(screen.queryByRole('button', { name: 'Add more names' })).toBeNull();
  });
});

describe('SeoHubPage slow endings', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    fetchAllSeoSites.mockResolvedValue([]);
    names.fetchNameSessions.mockResolvedValue([]);
    names.setNameCandidateFavorite.mockResolvedValue({});
    names.checkNameHandles.mockReturnValue(new Promise(() => undefined));
    names.createNameSession.mockResolvedValue({ id: 's1' });
    names.fetchNameSession.mockResolvedValue(owned([]));
    names.addNameCandidates.mockImplementation(async (_id, rows: { name: string }[]) => ({
      candidates: rows.map((row) => candidate(row.name)),
    }));
    generateNameSuggestions
      .mockResolvedValueOnce({ suggestions: [{ name: 'Vencia' }], usedTools: [] })
      .mockResolvedValueOnce({ suggestions: [{ name: 'Cobrito' }], usedTools: [] });
  });
  afterEach(cleanup);

  it('is finished before .app answers, and keeps a heart made meanwhile', async () => {
    const releases: Array<() => void> = [];
    names.checkNameCandidate.mockImplementation((_id, name: string, _signal, asked: string[]) => {
      const first = checked(name);
      if (!asked.includes('app')) return Promise.resolve(first);
      return new Promise((resolve) =>
        releases.push(() =>
          // An older copy of the name: no heart.
          resolve({
            ...first,
            favorited: false,
            domainChecks: [...first.domainChecks, { tld: 'app', availability: 'taken' }],
          }),
        ),
      );
    });
    const rivals: Array<() => void> = [];
    names.checkNameCompetition.mockImplementation(
      (_id, name: string) =>
        new Promise((resolve) =>
          // Read before .app was stored.
          rivals.push(() =>
            resolve({ ...checked(name), organicCompetition: { status: 'quiet' } }),
          ),
        ),
    );
    renderPage();
    await userEvent.type(field(), 'Late payment app{Enter}');
    await screen.findByRole('button', { name: 'All 2' });
    expect(screen.queryByRole('button', { name: 'Stop' })).toBeNull();
    const row = () => screen.getByRole('rowheader', { name: /Vencia/ }).closest('tr')!;
    // .app, and competition, which shares no answer with it.
    expect(within(row()).getAllByText('Checking')).toHaveLength(2);

    await userEvent.click(screen.getByRole('button', { name: 'Keep Vencia' }));
    await waitFor(() => expect(releases).toHaveLength(2));
    releases.forEach((release) => release());
    await waitFor(() => expect(within(row()).getByText('Taken')).toBeTruthy());
    expect(within(row()).getAllByText('Checking')).toHaveLength(1);
    rivals.forEach((release) => release());
    await waitFor(() => expect(within(row()).getByText('Low')).toBeTruthy());
    expect(within(row()).getByText('Taken')).toBeTruthy();
    expect(within(row()).queryByText('Checking')).toBeNull();
    expect(screen.getByRole('button', { name: 'Keep Vencia' }).getAttribute('aria-pressed')).toBe(
      'true',
    );
    // Hearting does not stop the slow checks.
    expect((names.checkNameCandidate.mock.calls.at(-1)![2] as AbortSignal).aborted).toBe(false);
  });

  it('stops the slow checks when the person leaves', async () => {
    names.checkNameCandidate.mockImplementation((_id, name: string, _signal, asked: string[]) =>
      asked.includes('app') ? new Promise(() => undefined) : Promise.resolve(checked(name)),
    );
    renderPage();
    await userEvent.type(field(), 'Late payment app{Enter}');
    await screen.findByRole('button', { name: 'All 2' });
    await waitFor(() => expect(names.checkNameCandidate).toHaveBeenCalledTimes(4));
    const signal = names.checkNameCandidate.mock.calls.at(-1)![2] as AbortSignal;
    expect(signal.aborted).toBe(false);
    cleanup();
    expect(signal.aborted).toBe(true);
  });
});
