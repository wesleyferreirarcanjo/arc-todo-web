import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';
import { apiRequest } from '../../lib/api/client';
import { EntryDetails } from './EntryDetails';
import { AgentAccess, mode } from './AgentAccess';

vi.mock('../../lib/api/client', () => ({ apiRequest: vi.fn() }));
const api = vi.mocked(apiRequest);
const entry = {
  scope: 'mine', id: 'a', revision: '1', projectId: null, kind: 'skill', name: 'sample', provider: 'Mine', tags: ['Design'],
  summary: 'Design a page', repository: 'org/catalog', filePath: 'skills/sample/SKILL.md',
  instructions: '<script>bad()</script> ![image](https://bad.test) [run](javascript:bad)', excerpt: true,
  links: [{ id: 'b', name: 'inspect', kind: 'tool' }],
  agentModes: { codex: 'auto', claude: 'manual', antigravity: 'unverified' },
};
const backTo = '/skill-library?q=design';
const detail = <MemoryRouter initialEntries={['/skill-library/a?q=design']}>
  <EntryDetails entryId="a" scope="mine" backTo={backTo} />
</MemoryRouter>;
const click = async (name: string) => fireEvent.click(await screen.findByRole('button', { name }));

afterEach(() => { cleanup(); vi.resetAllMocks(); });

it('does not infer a uniform mode from partial evidence', () => {
  expect(mode({ ...entry, agentModes: { codex: 'auto', claude: 'auto', antigravity: 'missing' } })).toBe('missing');
  expect(mode({ ...entry, agentModes: { codex: 'manual', claude: 'missing', antigravity: 'unverified' } })).toBe('unverified');
  expect(mode({ ...entry, agentModes: undefined })).toBe('unverified');
});

it('compares independent policies, preserves filters on links, and renders excerpts safely', async () => {
  api.mockResolvedValueOnce(entry).mockResolvedValue([]);
  const { container } = render(detail);
  expect(await screen.findByText('Varies')).toBeInTheDocument();
  for (const label of ['Codex', 'Claude Code', 'Antigravity', 'Auto', 'Manual', 'Unverified'])
    expect(screen.getByText(label)).toBeInTheDocument();
  expect(screen.getByRole('link', { name: /inspect/ })).toHaveAttribute('href', '/skill-library/b?q=design');
  await click('View SKILL.md');
  expect(screen.getByText('Excerpt')).toBeInTheDocument();
  expect(container.querySelector('script, img, a[href^="javascript:"]')).toBeNull();
  await click('Back to skill');
  expect(screen.getByRole('button', { name: 'View SKILL.md' })).toHaveFocus();
});

it('copies only on request, with opt-in attribution and selectable text on refusal', async () => {
  const writeText = vi.fn().mockRejectedValueOnce(new Error()).mockResolvedValueOnce(undefined);
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
  api.mockResolvedValueOnce(entry).mockResolvedValue([]);
  render(detail);
  await click('Copy for AI');
  fireEvent.change(screen.getByLabelText('Your request'), { target: { value: 'Build search' } });
  expect(writeText).not.toHaveBeenCalled();
  await click('Copy prompt');
  const preview = await screen.findByLabelText('Prompt preview');
  expect(preview).toHaveFocus();
  expect(writeText.mock.calls[0][0]).not.toContain('org/catalog');
  fireEvent.click(screen.getByLabelText('Include source'));
  await click('Copy prompt');
  expect(await screen.findByRole('heading', { name: 'Prompt copied' })).toBeVisible();
  expect(writeText.mock.calls[1][0]).toContain('org/catalog');
  expect(writeText.mock.calls[1][0]).toContain('Build search');
  await click('Back to skill');
  expect(screen.getByRole('button', { name: 'Copy for AI' })).toHaveFocus();
});

it('keeps failed drafts, rejects whitespace and reloads persisted comments', async () => {
  api.mockResolvedValueOnce(entry).mockResolvedValueOnce([]).mockRejectedValueOnce(new Error())
    .mockResolvedValueOnce({}).mockResolvedValue([{ id: 'c', authorName: 'Alex', body: 'Hello', createdAt: '2026-12-31T00:00:00Z' }]);
  render(detail);
  await click('Comment');
  const input = screen.getByLabelText('Add a comment');
  fireEvent.change(input, { target: { value: '   ' } });
  await click('Post comment');
  expect(api).toHaveBeenCalledTimes(2);
  fireEvent.change(input, { target: { value: 'Hello' } });
  await click('Post comment');
  expect(await screen.findByRole('alert')).toBeInTheDocument();
  expect(input).toHaveValue('Hello');
  await click('Post comment');
  expect(await screen.findByText('Alex')).toBeInTheDocument();
  expect(screen.getByText('Posted')).toBeVisible();
  expect(screen.getByText('Hello')).toBeInTheDocument();
  await click('Back to skill');
  expect(await screen.findByText('Hello')).toBeVisible();
  expect(api).toHaveBeenCalledWith('/skill-library/entries/a/comments', expect.objectContaining({ method: 'POST', body: { body: 'Hello' } }));
});

it('clears drafts and hides local paths and settings when scope changes', async () => {
  api.mockResolvedValueOnce(entry).mockResolvedValueOnce([]).mockResolvedValueOnce({
    ...entry, id: 'b', scope: 'project', projectId: 'p', publisherName: 'Alex', instructions: undefined, name: 'shared',
  }).mockResolvedValue([]);
  const { rerender } = render(detail);
  await click('Comment');
  fireEvent.change(screen.getByLabelText('Add a comment'), { target: { value: 'private' } });
  rerender(<MemoryRouter><EntryDetails entryId="b" scope="project" projectId="p" backTo={backTo} /></MemoryRouter>);
  expect(await screen.findByText('shared')).toBeInTheDocument();
  expect(screen.queryByText('Varies')).toBeNull();
  expect(screen.queryByText(entry.filePath)).toBeNull();
  expect(screen.queryByRole('button', { name: 'View SKILL.md' })).toBeNull();
  await click('Comment');
  expect(screen.getByLabelText('Add a comment')).toHaveValue('');
  expect(api).toHaveBeenCalledWith('/skill-library/entries/b/comments', expect.anything());
  fireEvent.keyDown(screen.getByLabelText('Add a comment'), { key: 'Escape' });
  expect(screen.getByRole('button', { name: 'Comment' })).toHaveFocus();
});

it('keeps unverified and disabled skills separate from active choices', async () => {
  api.mockResolvedValue({ items: ['agent-only', 'off', 'missing', 'unverified'].map(mode => ({
    ...entry, name: mode, id: mode, agentModes: { codex: mode, claude: mode, antigravity: mode },
  })), total: 4 });
  render(<MemoryRouter><AgentAccess scope="mine" backTo={backTo} /></MemoryRouter>);
  expect(await screen.findByText('Check status')).toBeVisible();
  await click('Codex');
  expect(screen.getByRole('button', { name: 'Codex' })).toHaveAttribute('aria-pressed', 'true');
  for (const label of ['Off', 'Missing', 'Unverified']) {
    fireEvent.click(screen.getByText(label.toLowerCase()));
    expect(await screen.findByText('Mine · ' + label)).toBeVisible();
  }
  expect(api).toHaveBeenCalledTimes(1);
});
