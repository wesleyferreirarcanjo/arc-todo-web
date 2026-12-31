import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NameResults } from '../components/seo/NameResults';
import type { NameCandidate, ProjectNameSession } from '../types/name-session';
import { SeoHubPage } from './SeoHubPage';

const names = vi.hoisted(() => ({
  createNameSession: vi.fn(),
  fetchNameSession: vi.fn(),
  fetchNameSessions: vi.fn(),
  setNameCandidateFavorite: vi.fn(),
  addNameCandidates: vi.fn(),
  checkNameCandidate: vi.fn(),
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
    // #arc-1298 switches these on.
    expect(screen.queryByRole('link', { name: 'Compare' })).toBeNull();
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
    expect(screen.getByTestId('where').textContent).toBe('?session=s1');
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

  it('opens a name by its id once details exist', async () => {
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
        />
      </MemoryRouter>,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Vencia' }));
    expect(onOpen).toHaveBeenCalledWith('id-Vencia');
  });
});
