import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import * as api from '../../lib/api/news';
import { NoticeDialog } from './NoticeDialog';

vi.mock('../../lib/api/news', () => ({ createNotice: vi.fn(), takeDownNews: vi.fn(), updateNews: vi.fn() }));

const news = vi.mocked(api);
const onClose = vi.fn();
const onSaved = vi.fn();
const change = { id: 'c1', kind: 'change', title: 'A change', body: 'Why' } as api.NewsEntry;
const made = { id: 'n1', kind: 'notice', title: 'Offline', body: 'On Sunday', projectId: 'p1', important: false } as api.NewsEntry;

const open = (entry?: api.NewsEntry) =>
  render(
    <NoticeDialog open entry={entry} projects={[{ projectId: 'p1', name: 'Arc Todo' }]} onClose={onClose} onSaved={onSaved} />,
  );
const title = () => screen.getByLabelText('Title');
const text = () => screen.getByLabelText('Text');
const press = (name: string) => userEvent.click(screen.getByRole('button', { name }));
async function write() {
  await userEvent.type(title(), 'Offline');
  await userEvent.type(text(), 'On Sunday');
}

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  news.createNotice.mockResolvedValue(made);
});
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
  vi.restoreAllMocks();
});

it('says what is missing beside the field, and keeps the rest', async () => {
  open();
  await press('Publish');
  expect(title()).toHaveAccessibleDescription('Write a title to publish');
  expect(text()).toHaveAccessibleDescription('Write a text to publish');
  expect(title()).toHaveFocus();
  await userEvent.type(title(), 'Offline');
  await press('Publish');
  expect(text()).toHaveFocus();
  expect(title()).toHaveValue('Offline');
  expect(news.createNotice).not.toHaveBeenCalled();
});

it('refuses a text that is too long instead of cutting it', async () => {
  open();
  await userEvent.click(title());
  await userEvent.paste('x'.repeat(121));
  await press('Publish');
  expect(title()).toHaveAccessibleDescription('Shorten the title to 120 characters');
  expect(title()).toHaveValue('x'.repeat(121));
});

it('sends one call for a double press, and cannot be closed while it runs', async () => {
  news.createNotice.mockReturnValue(new Promise(() => {}));
  open();
  await write();
  await userEvent.dblClick(screen.getByRole('button', { name: 'Publish' }));
  expect(news.createNotice).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({ projectId: 'p1', title: 'Offline', body: 'On Sunday', important: false }),
  );
  await userEvent.keyboard('{Escape}');
  expect(onClose).not.toHaveBeenCalled();
});

it('keeps the text after a failure and sends the same id again', async () => {
  news.createNotice.mockRejectedValueOnce(new Error('offline'));
  open();
  await write();
  await press('Publish');
  await screen.findByRole('alert');
  expect(text()).toHaveValue('On Sunday');
  await press('Publish');
  await waitFor(() => expect(onSaved).toHaveBeenCalledWith(made));
  const [one, two] = news.createNotice.mock.calls;
  expect(two[0].id).toBe(one[0].id);
  expect(news.updateNews).not.toHaveBeenCalled();
});

it('follows a choice changed after a lost answer', async () => {
  news.createNotice.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce(made).mockResolvedValueOnce({ ...made, id: 'n2', important: true });
  open();
  await write();
  await press('Publish');
  await screen.findByRole('alert');
  await userEvent.click(screen.getByRole('switch'));
  await press('Publish');
  await waitFor(() => expect(onSaved).toHaveBeenCalledWith(expect.objectContaining({ id: 'n2', important: true })));
  expect(news.takeDownNews).toHaveBeenCalledExactlyOnceWith('n1');
  const ids = news.createNotice.mock.calls.map(([sent]) => sent.id);
  expect(ids[1]).toBe(ids[0]);
  expect(ids[2]).not.toBe(ids[0]);
});

it('gives the focus back to its button after Discard', async () => {
  function Page() {
    const [isOpen, setOpen] = useState(false);
    return <><button onClick={() => setOpen(true)}>Write</button><NoticeDialog open={isOpen} projects={[]} onClose={() => setOpen(false)} onSaved={onSaved} /></>;
  }
  render(<Page />);
  await press('Write');
  await userEvent.type(title(), 'Offline');
  await press('Cancel');
  await press('Discard');
  expect(screen.getByRole('button', { name: 'Write' })).toHaveFocus();
});

it('asks before typed text is lost, and closes at once without any', async () => {
  const { unmount } = open();
  await press('Cancel');
  expect(onClose).toHaveBeenCalledOnce();
  unmount();
  onClose.mockClear();

  open();
  await userEvent.type(title(), 'Offline');
  await press('Cancel');
  expect(onClose).not.toHaveBeenCalled();
  await press('Keep writing');
  expect(title()).toHaveValue('Offline');
  await press('Cancel');
  await press('Discard');
  expect(onClose).toHaveBeenCalledOnce();
});

it('comes back on Keep writing when the browser closed it without asking', async () => {
  open();
  await write();
  const dialog = screen.getByRole<HTMLDialogElement>('dialog', { name: 'Write a notice' });
  for (const again of ['first', 'second']) {
    // What a browser does on repeated Escape.
    act(() => dialog.close());
    await waitFor(() => expect(screen.getByRole('button', { name: 'Keep writing' })).toBeVisible());
    expect(dialog.open, again).toBe(false);
    await press('Keep writing');
    expect(dialog.open, again).toBe(true);
    expect(dialog).toContainElement(document.activeElement as HTMLElement);
    expect([title(), text()].map((field) => (field as HTMLInputElement).value)).toEqual(['Offline', 'On Sunday']);
  }
  expect(onClose).not.toHaveBeenCalled();
});

it('edits title and text only, and a change may have no text', async () => {
  news.updateNews.mockResolvedValue({ ...change, body: '' });
  open(change);
  expect(screen.getByRole('dialog', { name: 'Edit change' })).toBeVisible();
  expect(screen.queryByText('Project')).toBeNull();
  expect(screen.queryByRole('switch')).toBeNull();
  await userEvent.clear(text());
  await press('Save');
  expect(news.updateNews).toHaveBeenCalledExactlyOnceWith('c1', { title: 'A change', body: '' });
  await waitFor(() => expect(onSaved).toHaveBeenCalled());
});
