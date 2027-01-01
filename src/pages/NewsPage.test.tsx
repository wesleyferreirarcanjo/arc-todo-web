import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Link, MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as api from '../lib/api/news';
import { NewsPage } from './NewsPage';

vi.mock('../lib/api/news', async (original) => ({
  placeOf: (await original<typeof import('../lib/api/news')>()).placeOf,
  fetchNews: vi.fn(),
  fetchNewsCount: vi.fn(),
  markNewsSeen: vi.fn(),
  takeDownNews: vi.fn(),
  putBackNews: vi.fn(),
  createNotice: vi.fn(),
  updateNews: vi.fn(),
}));
vi.mock('../hooks/useProjectStates', () => ({
  useProjectStates: () => [{ projectId: 'p1', name: 'Arc Todo' }, { projectId: 'p2', name: 'Post Infinito' }],
}));

const news = vi.mocked(api);
const SINCE = '2026-12-31T00:00:00.000Z';
const today = new Date();
const yesterday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1, 12);

const entry = (id: string, over: Partial<api.NewsEntry> = {}): api.NewsEntry => ({
  id, projectId: 'p1', projectName: 'Arc Todo', projectColor: '#8877aa', kind: 'change', title: `Title ${id}`, body: 'Text',
  important: false, authorName: null, goalUrl: '/goals?goal=arc-1', publishedAt: today.toISOString(), editedAt: null,
  isNew: false, canEdit: false, ...over,
});
const first = entry('1', { isNew: true, canEdit: true });
const notice = entry('2', { kind: 'notice', goalUrl: null, authorName: 'wesley', important: true, isNew: true });
const old = entry('3', { publishedAt: yesterday.toISOString() });
const answer = (entries: api.NewsEntry[], more = false) => ({ since: SINCE, more, entries });

const open = () => render(<MemoryRouter><NewsPage /></MemoryRouter>);
const card = (title: string) => screen.findByRole('article', { name: title });
async function takeDown(title: string) {
  const user = userEvent.setup();
  await user.click(within(await card(title)).getByRole('button', { name: `More for ${title}` }));
  await user.click(screen.getByText('Take down'));
  return user;
}

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  news.fetchNews.mockResolvedValue(answer([first, notice, old]));
  news.fetchNewsCount.mockResolvedValue({ count: 2 });
  news.markNewsSeen.mockResolvedValue({ count: 0 });
  news.takeDownNews.mockResolvedValue(first);
  news.putBackNews.mockResolvedValue(first);
});
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
  vi.restoreAllMocks();
});

describe('NewsPage', () => {
  it('shows entries by day, with what each one is and where it leads', async () => {
    open();
    const now = within(await screen.findByRole('region', { name: 'Today' }));
    expect(now.getAllByRole('article')).toHaveLength(2);
    expect(within(screen.getByRole('region', { name: 'Yesterday' })).getAllByRole('article')).toHaveLength(1);
    expect(screen.getByText('2 new since your last visit')).toBeVisible();
    expect(within(await card('Title 1')).getByRole('link', { name: 'See the goal' })).toHaveAttribute('href', '/goals?goal=arc-1');
    const second = within(await card('Title 2'));
    for (const text of ['Notice', 'Important', 'New', 'From wesley']) expect(second.getByText(text)).toBeVisible();
    expect(second.queryByRole('button')).toBeNull();
  });

  it('saves the visit once and keeps its start for every later question', async () => {
    open();
    await card('Title 1');
    await userEvent.click(screen.getByRole('radio', { name: 'Notices' }));
    await waitFor(() => expect(news.fetchNews).toHaveBeenLastCalledWith({ kind: 'notice', projectId: '', before: undefined, since: SINCE }));
    expect(news.markNewsSeen).toHaveBeenCalledExactlyOnceWith(first.publishedAt);
    expect(news.fetchNewsCount).toHaveBeenCalledOnce();
  });

  it('offers to clear a choice without a result', async () => {
    open();
    await card('Title 1');
    news.fetchNews.mockResolvedValueOnce(answer([]));
    await userEvent.click(screen.getByRole('radio', { name: 'Notices' }));
    await screen.findByText('No news matches this choice.');
    await userEvent.click(screen.getByRole('button', { name: 'Clear filters' }));
    expect(await card('Title 1')).toBeVisible();
  });

  it('takes an entry down and brings it back in the same place', async () => {
    open();
    const user = await takeDown('Title 1');
    expect(await screen.findByText('Change taken down')).toBeVisible();
    expect(news.takeDownNews).toHaveBeenCalledWith('1');
    const undo = screen.getByRole('button', { name: /^Undo/ });
    await waitFor(() => expect(undo).toHaveFocus());
    await user.click(undo);
    expect(news.putBackNews).toHaveBeenCalledWith('1');
    expect(screen.getAllByRole('article')[0]).toHaveAccessibleName('Title 1');
  });

  it('keeps the line with Undo through another choice', async () => {
    open();
    await takeDown('Title 1');
    await screen.findByText('Change taken down');
    news.fetchNews.mockResolvedValue(answer([notice]));
    await userEvent.click(screen.getByRole('radio', { name: 'Notices' }));
    await waitFor(() => expect(screen.queryByText('Change taken down')).toBeNull());
    news.fetchNews.mockResolvedValue(answer([notice, old]));
    await userEvent.click(screen.getByRole('radio', { name: 'All' }));
    await screen.findByText('Change taken down');
    await userEvent.click(screen.getByRole('button', { name: /^Undo/ }));
    expect(await card('Title 1')).toHaveFocus();
  });

  it('shows the list when only the number fails', async () => {
    news.fetchNewsCount.mockRejectedValue(new Error('offline'));
    open();
    expect(await card('Title 1')).toBeVisible();
    expect(news.markNewsSeen).toHaveBeenCalledOnce();
  });

  it('reads again when News is pressed while it is open', async () => {
    render(<MemoryRouter initialEntries={['/news']}><Link to="/news">Menu</Link><NewsPage /></MemoryRouter>);
    await card('Title 1');
    news.fetchNews.mockResolvedValue(answer([entry('9'), first]));
    await userEvent.click(screen.getByRole('link', { name: 'Menu' }));
    expect(await card('Title 9')).toBeVisible();
    expect(news.markNewsSeen).toHaveBeenCalledTimes(2);
  });

  it('puts the card back when it cannot be taken down', async () => {
    news.takeDownNews.mockRejectedValue(new Error('offline'));
    open();
    await takeDown('Title 1');
    expect(await screen.findByRole('alert')).toBeVisible();
    expect(await card('Title 1')).toBeVisible();
  });

  it('puts a new notice on top, also when the filter would hide it, and goes to it', async () => {
    const made = entry('9', { kind: 'notice', title: 'Offline on Sunday' });
    news.createNotice.mockResolvedValue(made);
    open();
    await card('Title 1');
    await userEvent.click(screen.getByRole('radio', { name: 'Changes' }));
    news.fetchNews.mockResolvedValue(answer([made, first]));
    await userEvent.click(screen.getByRole('button', { name: 'Write a notice' }));
    await userEvent.type(screen.getByLabelText('Title'), 'Offline on Sunday');
    await userEvent.type(screen.getByLabelText('Text'), 'Text');
    await userEvent.click(screen.getByRole('button', { name: 'Publish' }));
    await waitFor(async () => expect(await card('Offline on Sunday')).toHaveFocus());
    expect(screen.getAllByRole('article')[0]).toHaveAccessibleName('Offline on Sunday');
    expect(screen.getByRole('radio', { name: 'All' })).toBeChecked();
  });

  it('keeps an edited entry where it stands', async () => {
    const mine = entry('2', { kind: 'notice', canEdit: true });
    news.fetchNews.mockResolvedValue(answer([first, mine]));
    news.updateNews.mockResolvedValue({ ...mine, title: 'Title 2b' });
    open();
    await userEvent.click(within(await card('Title 2')).getByRole('button', { name: 'More for Title 2' }));
    await userEvent.click(within(await card('Title 2')).getByText('Edit'));
    await userEvent.type(screen.getByLabelText('Title'), 'b');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(async () => expect(await card('Title 2b')).toHaveFocus());
    expect(screen.getAllByRole('article')[1]).toHaveAccessibleName('Title 2b');
  });

  it('adds older entries under the list and goes to the first of them', async () => {
    news.fetchNews.mockResolvedValueOnce(answer([first], true)).mockResolvedValueOnce(answer([old]));
    open();
    await userEvent.click(await screen.findByRole('button', { name: 'Show older' }));
    await waitFor(async () => expect(await card('Title 3')).toHaveFocus());
    expect(news.fetchNews).toHaveBeenLastCalledWith(expect.objectContaining({ before: `${first.publishedAt}_1`, since: SINCE }));
    expect(screen.queryByRole('button', { name: 'Show older' })).toBeNull();
  });

  it('says that News did not load, and loads it on Try again', async () => {
    news.fetchNews.mockRejectedValueOnce(new Error('offline'));
    open();
    await screen.findByText('News did not load');
    expect(screen.queryByText('No news yet')).toBeNull();
    expect(news.markNewsSeen).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await card('Title 1')).toBeVisible();
  });

  it('keeps the focus on Try again when News fails once more', async () => {
    let fail = (_: Error): void => undefined;
    news.fetchNews
      .mockRejectedValueOnce(new Error('offline'))
      .mockReturnValueOnce(new Promise((_, reject) => { fail = reject; }));
    open();
    await userEvent.click(await screen.findByRole('button', { name: 'Try again' }));
    const retry = screen.getByRole('button', { name: 'Try again' });
    expect(retry).toHaveFocus();
    expect(retry).toHaveAttribute('aria-busy', 'true');
    fail(new Error('offline'));
    await waitFor(() => expect(retry).not.toHaveAttribute('aria-busy'));
    expect(retry).toBeInTheDocument();
    expect(retry).toHaveFocus();
    await userEvent.click(retry);
    await waitFor(async () => expect(await card('Title 1')).toHaveFocus());
    expect(screen.queryByText('News did not load')).toBeNull();
  });

  it('says what will show here when there is nothing yet', async () => {
    news.fetchNews.mockResolvedValue(answer([]));
    open();
    await screen.findByText('No news yet');
    expect(news.markNewsSeen).not.toHaveBeenCalled();
  });
});
