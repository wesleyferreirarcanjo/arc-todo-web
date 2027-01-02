import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as discussions from '../lib/api/discussions';
import { ApiError } from '../lib/api/client';
import { streamGoals } from '../lib/api/goals';
import * as designs from '../lib/api/design';
import * as api from '../lib/api/ideas';
import { fetchProjectWireframe } from '../lib/api/wireframes';
import { IdeaPage } from './IdeaPage';
import { IdeasPage } from './IdeasPage';

vi.mock('../lib/api/ideas', () => ({
  fetchIdea: vi.fn(), fetchIdeas: vi.fn(), deleteIdea: vi.fn(), restoreIdea: vi.fn(),
  makeIdeaGoal: vi.fn(), combineIdeas: vi.fn(), addIdeaTurn: vi.fn(), fetchTalkText: vi.fn(),
}));
vi.mock('../lib/api/discussions', () => ({
  PAGE_KEY: 'page', fetchDiscussion: vi.fn(), fetchDiscussionById: vi.fn(), saveDiscussionAnswers: vi.fn(),
}));
vi.mock('../lib/api/design', () => ({ fetchDesignBoards: vi.fn(), fetchDesignBoardImage: vi.fn() }));
vi.mock('../lib/api/wireframes', () => ({ fetchProjectWireframe: vi.fn() }));
vi.mock('../lib/api/goals', () => ({
  streamGoals: vi.fn(),
  fetchGoalsSummary: () => Promise.resolve([]),
  fetchGoals: () => Promise.resolve({ items: [], next: null }),
}));
vi.mock('../lib/api/agentRuns', () => ({ fetchRecentRuns: () => Promise.resolve({ runs: [] }) }));
vi.mock('../hooks/useProjectStates', () => ({ useProjectStates: () => [{ projectId: 'p1', name: 'Arc Todo' }] }));

const ideas = vi.mocked(api);
const pages = vi.mocked(discussions);

const blocks: discussions.DiscussionBlock[] = [
  { id: 'draw', kind: 'flow', nodes: [{ id: 'a', label: 'One message' }], edges: [] } as discussions.DiscussionBlock,
  {
    id: 'time', kind: 'choice', question: 'When does it come?',
    options: [
      { id: 'all', label: 'At eight', recommended: true, html: '<h2>Eight</h2>' },
      { id: 'own', label: 'Own time', html: '<h2>Own</h2>' },
    ],
  },
];

const idea = (over: Partial<api.Idea> = {}): api.Idea => ({
  id: 'i1', organization_id: 'o1', project_id: 'p1', project_name: 'Arc Todo', title: 'One summary', summary: 'All that waits, in one message.',
  state: 'open', revision: 1, counts: { for: 1, against: 0, open: 0, sources: 0, questions: 1 },
  working_agent: 'Codex', working_at: null, comment_waits: false,
  created_at: '2026-01-01T10:00:00.000Z', updated_at: '2026-01-01T10:00:00.000Z',
  points: { for: ['Nothing waits unseen'], against: [], open: [] },
  findings: [{ id: 'f1', text: 'Nobody wants it on Sunday.', source_label: null, source_url: null, agent: 'Claude', guess: true }],
  turns: [{ id: 't0', author_kind: 'ai', author_name: 'Claude', role: 'builds', text: 'I suggest it.', created_at: '2026-01-01T09:00:00.000Z' }, { id: 't1', author_kind: 'person', author_name: 'Wesley', role: null, text: 'Tell me in the morning.', created_at: '2026-01-01T10:00:00.000Z' }],
  links: [], originals: [], combined_into_id: null, goal: null,
  page: { id: 'd1', revision: 1, state: 'open', blocks, answers: {}, summary: { answers: [], open: [], stale: [], unclear: [] } },
  ...over,
});

let send: (event: string, data?: unknown) => void;
const Address = () => <output aria-label="address">{useLocation().pathname}</output>;
const open = () => render(
  <MemoryRouter initialEntries={['/ideas/i1']}>
    <Routes>
      <Route path="/ideas" element={<IdeasPage />} />
      <Route path="/ideas/:id" element={<IdeaPage />} />
    </Routes>
    <Address />
  </MemoryRouter>,
);
const press = (name: string | RegExp) => userEvent.click(screen.getByRole('button', { name }));

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  vi.mocked(streamGoals).mockImplementation((onEvent) => {
    send = onEvent;
    return () => undefined;
  });
  ideas.fetchIdea.mockResolvedValue(idea());
  pages.fetchDiscussion.mockResolvedValue({
    id: 'd1', state: 'open', blocks, answers: {}, task_ids: [], organization_id: 'o1', project_id: 'p1',
  } as unknown as discussions.Discussion);
  pages.saveDiscussionAnswers.mockResolvedValue(undefined as never);
});
afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.resetAllMocks();
  vi.restoreAllMocks();
});

describe('IdeaPage', () => {
  it('shows the idea and says what is a guess', async () => {
    open();
    expect(await screen.findByRole('heading', { level: 1, name: 'One summary' })).toBeVisible();
    expect(screen.getByText('Arc Todo, from your talk with Claude on 1 Jan')).toBeVisible();
    expect(screen.getByText("Claude's own guess, no source")).toBeVisible();
    expect(screen.getByText('Nothing waits unseen')).toBeVisible();
    expect(screen.getByText('All that waits, in one message.')).toBeVisible();
    // Codex wrote last, but Claude found it.
    expect(screen.getByRole('heading', { name: 'What Claude found' })).toBeVisible();
  });

  it('makes one goal for a double press, then opens it', async () => {
    let done: (value: Awaited<ReturnType<typeof api.makeIdeaGoal>>) => void = () => undefined;
    ideas.makeIdeaGoal.mockReturnValue(new Promise((resolve) => (done = resolve)));
    open();
    await userEvent.dblClick(await screen.findByRole('button', { name: 'Make it a goal' }));
    expect(ideas.makeIdeaGoal).toHaveBeenCalledTimes(1);
    const goal = { id: 'g', display_id: '#arc-7' };
    await act(async () => done({ goal, idea: idea({ state: 'goal', goal }) }));
    expect(screen.getByRole('link', { name: 'Open the goal' })).toHaveAttribute('href', '/goals?goal=arc-7');
    for (const name of ['Delete', 'Combine', 'Add']) expect(screen.queryByRole('button', { name })).toBeNull();
  });

  it('deletes with one press, and Undo brings the idea back on the Ideas page', async () => {
    ideas.deleteIdea.mockResolvedValue(undefined);
    ideas.restoreIdea.mockResolvedValue(idea());
    ideas.fetchIdeas.mockResolvedValue({ items: [] });
    open();
    await userEvent.click(await screen.findByRole('button', { name: 'Delete' }));
    expect(await screen.findByText('Deleted: One summary')).toBeVisible();
    expect(screen.getByLabelText('address')).toHaveTextContent(/^\/ideas$/);
    await press('Undo: put One summary back');
    await waitFor(() => expect(screen.queryByText('Deleted: One summary')).toBeNull());
    expect(ideas.restoreIdea).toHaveBeenCalledWith(expect.objectContaining({ orgId: 'o1', projectId: 'p1' }), 'i1');
  });

  it('combines with another idea of the project and goes to the new one', async () => {
    ideas.fetchIdeas.mockResolvedValue({ items: [idea(), idea({ id: 'i2', title: 'Say it while walking' })] });
    ideas.combineIdeas.mockResolvedValue(idea({ id: 'i3' }));
    open();
    await userEvent.click(await screen.findByRole('button', { name: 'Combine' }));
    await userEvent.type(await screen.findByLabelText('Name of the new idea'), 'Both');
    ideas.fetchIdea.mockResolvedValue(idea({ id: 'i3', title: 'Both', originals: [{ id: 'i1', title: 'One summary', summary: '' }] }));
    const dialog = screen.getByRole('dialog', { hidden: true });
    await userEvent.click(within(dialog).getByRole('button', { name: 'Combine', hidden: true }));
    expect(ideas.combineIdeas).toHaveBeenCalledWith({ orgId: 'o1', projectId: 'p1' }, ['i1', 'i2'], 'Both');
    expect(await screen.findByRole('heading', { level: 1, name: 'Both' })).toBeVisible();
    expect(screen.getByRole('link', { name: 'One summary' })).toHaveAttribute('href', '/ideas/i1');
  });

  it('shows a turn that arrives by the stream, and keeps what is typed and the open talk', async () => {
    open();
    await userEvent.click(await screen.findByRole('button', { name: 'Show the whole talk' }));
    await userEvent.type(screen.getByLabelText('Add to the talk'), 'And weekends?');
    ideas.fetchIdea.mockResolvedValue(idea({
      turns: [...idea().turns, { id: 't2', author_kind: 'ai', author_name: 'Codex', role: 'doubts', text: 'Too late.', created_at: '' }],
    }));
    act(() => send('idea', { type: 'idea', projectId: 'p1', ideaId: 'i1' }));
    expect(await screen.findByText('Codex, looking for problems')).toBeVisible();
    expect(screen.getByLabelText('Add to the talk')).toHaveValue('And weekends?');
    expect(screen.getByRole('button', { name: 'Hide the whole talk' })).toHaveAttribute('aria-expanded', 'true');
  });

  it('keeps the text when adding to the talk fails', async () => {
    ideas.addIdeaTurn.mockRejectedValue(new TypeError('offline'));
    open();
    await userEvent.type(await screen.findByLabelText('Add to the talk'), 'Keep me');
    await press('Add');
    expect(await screen.findByRole('alert')).toBeVisible();
    expect(screen.getByLabelText('Add to the talk')).toHaveValue('Keep me');
  });

  it('changes the drawing as soon as an option is pressed', async () => {
    open();
    const radio = await screen.findByRole('radio', { name: 'Own time' });
    const drawing = () => document.querySelector('.idea-drawing')!;
    expect(drawing().querySelector('iframe')).toBeNull();
    await userEvent.click(radio);
    await waitFor(() => expect(drawing().querySelector('iframe')?.getAttribute('title')).toBe('Own time'));
  });

  it('asks for a missing wireframe with a text that names the idea', async () => {
    const write = vi.fn().mockResolvedValue(undefined);
    const user = userEvent.setup();
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: write } });
    open();
    await user.click(await screen.findByRole('radio', { name: 'Wireframe' }));
    expect(screen.getByText('No wireframe yet')).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Copy the wireframe request' }));
    const text = write.mock.calls[0][0] as string;
    expect(text).toMatch(/^Use the arc-todo-wireframe skill:/);
    expect(text).toContain('get_idea(idea_id="i1")');
    expect(text).toContain('pass idea_id="i1"');
    expect(screen.getByText('Paste it into your AI')).toBeVisible();
  });

  it('shows the wireframe itself, and loads it again after a failure', async () => {
    const url = '/organizations/o1/projects/p2/wireframes/w1';
    ideas.fetchIdea.mockResolvedValue(idea({ links: [{ kind: 'wireframe', ref_id: 'w1', title: 'Search box', url }] }));
    vi.mocked(fetchProjectWireframe).mockRejectedValueOnce(new TypeError('offline')).mockResolvedValue({ html: '<h1>Hi</h1>' } as never);
    open();
    await userEvent.click(await screen.findByRole('radio', { name: 'Wireframe' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Try again' }));
    const frame = await screen.findByTitle('Search box');
    expect(frame).toHaveAttribute('srcdoc', '<h1>Hi</h1>');
    expect(frame).toHaveAttribute('sandbox', 'allow-scripts');
    expect(fetchProjectWireframe).toHaveBeenCalledWith('o1', 'p2', 'w1');
    expect(screen.getByRole('link', { name: 'Open the wireframe' })).toHaveAttribute('href', url);
  });

  it('shows one design screen large, the others small, and keeps the screen when the size changes', async () => {
    const url = '/organizations/o1/projects/p2/design?page=d1';
    ideas.fetchIdea.mockResolvedValue(idea({ links: [
      { kind: 'design', ref_id: 'd1', title: 'App', url },
      { kind: 'design', ref_id: 'gone', title: 'Gone', url },
    ] }));
    vi.mocked(designs.fetchDesignBoards).mockImplementation(async (_o, _p, page) => {
      if (page === 'gone') throw new ApiError('gone', 404);
      return [
        { id: 'a', name: 'Search · 1440', width: 1440, height: 900 }, { id: 'b', name: 'Search · 1440 · Empty', width: 1440, height: 900 },
        { id: 'c', name: 'Search · 375', width: 375, height: 812 }, { id: 'd', name: 'Search · 375 · Empty', width: 375, height: 812 },
      ];
    });
    vi.mocked(designs.fetchDesignBoardImage).mockImplementation(async (_o, _p, _page, board) => `data:image/png;base64,${board}`);
    open();
    await userEvent.click(await screen.findByRole('radio', { name: 'Design' }));
    expect(await screen.findByRole('img', { name: 'Search' })).toHaveAttribute('src', 'data:image/png;base64,a');
    await userEvent.click(screen.getByRole('button', { name: 'Search · Empty' }));
    expect(await screen.findByRole('img', { name: 'Search · Empty' })).toHaveAttribute('src', 'data:image/png;base64,b');
    await userEvent.click(screen.getByRole('radio', { name: 'Phone' }));
    expect(await screen.findByRole('img', { name: 'Search · Empty' })).toHaveAttribute('src', 'data:image/png;base64,d');
    expect(screen.getByRole('link', { name: 'Open the design' })).toHaveAttribute('href', `${url}&board=d`);
    await waitFor(() => expect(designs.fetchDesignBoardImage).toHaveBeenCalledTimes(4));
  });

  it('gives the text for the AI that answers a comment', async () => {
    ideas.fetchIdea.mockResolvedValue(idea({ comment_waits: true }));
    ideas.fetchTalkText.mockResolvedValue({ text: 'answer me' });
    open();
    await userEvent.click(await screen.findByRole('button', { name: 'Ask the AI to answer' }));
    await userEvent.click(screen.getByRole('button', { name: 'Copy the text', hidden: true }));
    expect(ideas.fetchTalkText).toHaveBeenCalledWith({ orgId: 'o1', projectId: 'p1' }, { tool: 'claude_code', idea_id: 'i1', go_on: true });
  });

  it('gives the text for a second AI on this idea', async () => {
    ideas.fetchTalkText.mockResolvedValue({ text: 'look for what is wrong' });
    open();
    await userEvent.click(await screen.findByRole('button', { name: 'Show the whole talk' }));
    await press('Ask a second AI');
    await userEvent.click(screen.getByRole('button', { name: 'Copy the text', hidden: true }));
    expect(ideas.fetchTalkText).toHaveBeenCalledWith({ orgId: 'o1', projectId: 'p1' }, { tool: 'claude_code', idea_id: 'i1' });
  });

  it('shows only the talk and Delete while nothing else exists', async () => {
    ideas.fetchIdea.mockResolvedValue(idea({
      working_at: new Date(Date.now() - 20_000).toISOString(),
      points: { for: [], against: [], open: [] },
      page: { ...idea().page, blocks: [] },
    }));
    pages.fetchDiscussion.mockResolvedValue({ id: 'd1', state: 'open', blocks: [], answers: {} } as unknown as discussions.Discussion);
    open();
    expect(await screen.findByText(/Codex is researching · 2\d s ago/)).toBeVisible();
    expect(screen.getByText('The drawing comes next')).toBeVisible();
    expect(screen.getByText('Tell me in the morning.')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Delete' })).toBeVisible();
    for (const name of ['Combine', 'Make it a goal', 'Show the whole talk']) expect(screen.queryByRole('button', { name })).toBeNull();
  });

  it('says that the idea was deleted while it was open', async () => {
    open();
    await screen.findByRole('heading', { level: 1, name: 'One summary' });
    ideas.fetchIdea.mockRejectedValue(new ApiError('gone', 404));
    act(() => send('idea', { type: 'idea', projectId: 'p1', ideaId: 'i1' }));
    expect(await screen.findByText('This idea was deleted')).toBeVisible();
    expect(screen.getByRole('link', { name: 'All ideas' })).toHaveAttribute('href', '/ideas');
  });
});
