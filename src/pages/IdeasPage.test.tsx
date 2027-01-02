import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, useLocation, useNavigate } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RESEARCH_MS } from '../components/ideas/IdeaCard';
import { streamGoals } from '../lib/api/goals';
import * as api from '../lib/api/ideas';
import { IdeasPage } from './IdeasPage';

vi.mock('../lib/api/ideas', () => ({ fetchIdeas: vi.fn(), deleteIdea: vi.fn(), restoreIdea: vi.fn(), fetchTalkText: vi.fn() }));
vi.mock('../lib/api/goals', () => ({
  streamGoals: vi.fn(),
  fetchGoalsSummary: () => Promise.resolve([]),
  fetchGoals: () => Promise.resolve({ items: [], next: null }),
}));
vi.mock('../lib/api/agentRuns', () => ({ fetchRecentRuns: () => Promise.resolve({ runs: [] }) }));
vi.mock('../hooks/useProjectStates', () => ({
  useProjectStates: () => [{ projectId: 'p1', name: 'Arc Todo' }, { projectId: 'p2', name: 'Post Infinito' }],
  loadProjectStates: () => Promise.resolve([]),
}));

const ideas = vi.mocked(api);
const idea = (id: string, over: Partial<api.IdeaCard> = {}): api.IdeaCard => ({
  id, organization_id: 'o1', project_id: 'p1', project_name: 'Arc Todo', title: `Idea ${id}`, summary: `About ${id}`,
  state: 'open', revision: 1, counts: { for: 3, against: 2, open: 0, sources: 4, questions: 0 },
  page: { id: `d${id}`, blocks: [], answers: {} }, working_agent: null, working_at: null,
  created_at: '2026-12-31T10:00:00.000Z', updated_at: '2026-12-31T10:00:00.000Z', ...over,
});
const first = idea('1', { counts: { for: 3, against: 2, open: 0, sources: 4, questions: 1 } });
const second = idea('2', { counts: { for: 0, against: 0, open: 0, sources: 1, questions: 0 } });

let send: (event: string, data?: unknown) => void;
const Address = () => {
  const location = useLocation();
  const navigate = useNavigate();
  return (
    <>
      <output aria-label="address">{location.pathname + location.search + (location.state ? ' +state' : '')}</output>
      <button onClick={() => navigate(-1)}>Back</button>
    </>
  );
};
const open = (entry: string | { pathname: string; state: unknown } = '/ideas') =>
  render(<MemoryRouter initialEntries={[entry]}><IdeasPage /><Address /></MemoryRouter>);
const card = async (title: string) => (await screen.findByRole('link', { name: title })).closest('article')!;
const changed = () => act(() => send('idea', { type: 'idea', projectId: 'p1', ideaId: 'x' }));

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  vi.mocked(streamGoals).mockImplementation((onEvent) => {
    send = onEvent;
    return () => undefined;
  });
  ideas.fetchIdeas.mockResolvedValue({ items: [first, second] });
  ideas.deleteIdea.mockResolvedValue(undefined);
});
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
  vi.restoreAllMocks();
});

describe('IdeasPage', () => {
  it('shows each idea as one link, with its counts and what waits', async () => {
    open();
    const one = within(await card('Idea 1'));
    for (const text of ['Arc Todo', 'About 1', '3 for · 2 against · 4 sources', '1 question', 'The drawing comes next']) {
      expect(one.getByText(text)).toBeInTheDocument();
    }
    expect(one.getAllByRole('link')).toHaveLength(1);
    expect(one.getByRole('link')).toHaveAttribute('href', '/ideas/1');
    expect(within(await card('Idea 2')).getByText('1 source')).toBeVisible();
    expect(screen.getByText('2 ideas, 1 waits for your answer')).toBeVisible();
  });

  it('keeps the project filter in the address, and Back returns', async () => {
    const user = userEvent.setup();
    open();
    await card('Idea 1');
    await user.click(screen.getByRole('combobox', { name: 'Project' }));
    await user.click(screen.getByRole('option', { name: 'Post Infinito' }));
    expect(screen.getByLabelText('address')).toHaveTextContent('/ideas?project=p2');
    expect(screen.getByText('No ideas in Post Infinito')).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Back' }));
    expect(await card('Idea 1')).toBeVisible();
    expect(screen.getByLabelText('address')).toHaveTextContent(/^\/ideas$/);
  });

  it('offers all projects when the filtered one is empty', async () => {
    open('/ideas?project=p2');
    await userEvent.click(await screen.findByRole('button', { name: 'All projects' }));
    expect(await card('Idea 1')).toBeVisible();
  });

  it('says when there is no idea yet', async () => {
    ideas.fetchIdeas.mockResolvedValue({ items: [] });
    open();
    expect(await screen.findByText('No ideas yet')).toBeVisible();
    expect(screen.queryByRole('combobox', { name: 'Project' })).toBeNull();
  });

  it('opens the talk window from the header with the project of the filter', async () => {
    open('/ideas?project=p2');
    await userEvent.click(await screen.findByRole('button', { name: 'Talk about an idea' }));
    const window_ = within(screen.getByRole('dialog', { name: 'Talk about an idea' }));
    expect(window_.getByRole('combobox', { name: 'Project' })).toHaveTextContent('Post Infinito');
  });

  it('has one button for it when there is no idea, in the empty state', async () => {
    ideas.fetchIdeas.mockResolvedValue({ items: [] });
    open();
    await screen.findByText('No ideas yet');
    await userEvent.click(screen.getByRole('button', { name: 'Talk about an idea' }));
    expect(screen.getByRole('dialog', { name: 'Talk about an idea' })).toBeVisible();
  });

  it('says that it did not load, and tries again', async () => {
    ideas.fetchIdeas.mockRejectedValueOnce(new TypeError('offline'));
    open();
    await userEvent.click(await screen.findByRole('button', { name: 'Try again' }));
    expect(await card('Idea 1')).toBeVisible();
  });

  it('reads once for events close together, adds and changes cards, and keeps the focus', async () => {
    open();
    const link = await screen.findByRole('link', { name: 'Idea 1' });
    link.focus();
    ideas.fetchIdeas.mockResolvedValue({
      items: [idea('3'), idea('2', { title: 'Renamed', updated_at: '2026-12-31T11:00:00.000Z' }), first],
    });
    changed();
    changed();
    changed();
    expect(await card('Idea 3')).toBeVisible();
    expect((await card('Renamed')).querySelector('.idea-card-changed')).not.toBeNull();
    expect(link).toHaveFocus();
    expect(ideas.fetchIdeas).toHaveBeenCalledTimes(2);
  });

  it('never lets an older answer replace a newer one', async () => {
    open();
    await card('Idea 1');
    let late: (value: { items: api.IdeaCard[] }) => void = () => undefined;
    ideas.fetchIdeas.mockReturnValueOnce(new Promise((resolve) => (late = resolve)));
    changed();
    await waitFor(() => expect(ideas.fetchIdeas).toHaveBeenCalledTimes(2));
    ideas.fetchIdeas.mockResolvedValueOnce({ items: [idea('new')] });
    changed();
    await card('Idea new');
    await act(async () => late({ items: [idea('old')] }));
    expect(screen.queryByRole('link', { name: 'Idea old' })).toBeNull();
    expect(screen.getByRole('link', { name: 'Idea new' })).toBeVisible();
  });

  it('says that an AI is researching, until it has been quiet for two minutes', async () => {
    const at = new Date(Date.now() - RESEARCH_MS + 1500).toISOString();
    ideas.fetchIdeas.mockResolvedValue({ items: [idea('1', { working_agent: 'Claude', working_at: at })] });
    open();
    const one = within(await card('Idea 1'));
    expect(one.getByText(/Claude is researching · 1 min ago/)).toBeVisible();
    expect(one.queryByText(/3 for/)).toBeNull();
    await waitFor(() => expect(one.queryByText(/researching/)).toBeNull(), { timeout: 4000 });
    expect(one.getByText('3 for · 2 against · 4 sources')).toBeVisible();
  });

  const deleted = { id: '9', title: 'Gone', projectId: 'p1', orgId: 'o1' };
  const arrive = () => open({ pathname: '/ideas', state: { deleted } });

  it('keeps the line of a deleted idea, takes a reason, and leaves the history clean', async () => {
    const user = userEvent.setup();
    arrive();
    expect(await screen.findByText('Deleted: Gone')).toBeVisible();
    await waitFor(() => expect(screen.getByLabelText('address')).toHaveTextContent(/^\/ideas$/));
    await user.click(screen.getByRole('button', { name: 'Add reason' }));
    await user.type(screen.getByRole('textbox', { name: 'Reason, optional' }), 'Too big{Enter}');
    expect(await screen.findByText('Reason saved')).toBeVisible();
    expect(ideas.deleteIdea).toHaveBeenCalledWith(deleted, '9', 'Too big');
  });

  it('brings the idea back with Undo, and keeps the line when that fails', async () => {
    const user = userEvent.setup();
    ideas.restoreIdea.mockRejectedValueOnce(new TypeError('offline')).mockResolvedValue({} as api.Idea);
    arrive();
    const undo = await screen.findByRole('button', { name: 'Undo: put Gone back' });
    await user.click(undo);
    expect(await screen.findByRole('alert')).toBeVisible();
    expect(screen.getByText('Deleted: Gone')).toBeVisible();
    ideas.fetchIdeas.mockResolvedValue({ items: [first, idea('9', { title: 'Gone' })] });
    await user.click(undo);
    await waitFor(() => expect(screen.getByRole('link', { name: 'Gone' })).toHaveFocus());
    expect(screen.queryByText('Deleted: Gone')).toBeNull();
    expect(ideas.restoreIdea).toHaveBeenLastCalledWith(deleted, '9');
  });

  it('reads again when the connection comes back', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      let end: () => void = () => undefined;
      vi.mocked(streamGoals).mockImplementation((onEvent, onEnd) => {
        send = onEvent;
        end = onEnd;
        return () => undefined;
      });
      open();
      await card('Idea 1');
      act(() => end());
      await act(() => vi.advanceTimersByTimeAsync(5_000));
      ideas.fetchIdeas.mockResolvedValue({ items: [idea('after')] });
      act(() => send('heartbeat'));
      expect(await card('Idea after')).toBeVisible();
    } finally {
      vi.useRealTimers();
    }
  });
});
