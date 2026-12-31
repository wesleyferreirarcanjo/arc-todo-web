import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ProtectedRoute } from '../components/ProtectedRoute';
import { RefreshControl } from '../components/skill-library/RefreshControl';
import { apiRequest } from '../lib/api/client';
import { SkillLibraryPage } from './SkillLibraryPage';

const auth = vi.hoisted(() => ({ user: { id: 'owner' }, isAuthenticated: true }));
vi.mock('../context/AuthContext', () => ({ useAuth: () => auth }));
vi.mock('../lib/api/client', async (original) => ({
  ...await original<typeof import('../lib/api/client')>(), apiRequest: vi.fn(),
}));
const request = vi.mocked(apiRequest);
const item = {
  id: 'abc', scope: 'mine', projectId: null, publisherId: 'owner', publisherName: 'Owner', revision: '1',
  provider: 'OpenAI', kind: 'skill', summary: 'Build screens.', name: 'example', repository: 'org/repo',
  tags: ['Design'], agentModes: { codex: 'auto', claude: 'manual', antigravity: 'missing' },
};
const results = {
  items: [item], total: 1, facets: { sources: { OpenAI: 1 }, tags: { Design: 1 }, kinds: { skill: 1 } },
  lastSuccessfulAt: null, partial: false, unavailableSources: [], nextCursor: null,
};

function open(path = '/skill-library', Refresh?: typeof RefreshControl) {
  const router = createMemoryRouter([
    { element: <ProtectedRoute />, children: [{
      path: '/skill-library/:entryId?', element: <SkillLibraryPage Refresh={Refresh} Detail={({ entryId }) => <p>Reading {entryId}</p>} />,
    }] },
    { path: '/login', element: <p>Sign in</p> },
  ], { initialEntries: [path] });
  render(<RouterProvider router={router} />);
  return router;
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  auth.isAuthenticated = true;
  auth.user.id = 'owner';
  request.mockReset();
});

describe('Skill library', () => {
  it('reveals more server actions and searches tags independently of the catalog', async () => {
    const user = userEvent.setup();
    const tags = ['Tasks', 'Design', 'Testing', 'Check layouts', 'Design screens', 'Create tasks'];
    request.mockResolvedValue({
      ...results, items: [{ ...item, kind: 'server', tags }],
      facets: { ...results.facets, tags: Object.fromEntries(tags.map(tag => [tag, 1])) },
    });
    const router = open('/skill-library?tab=servers&q=arc');
    const card = within(await screen.findByRole('listitem'));
    expect(card.queryByRole('button', { name: 'Create tasks' })).toBeNull();
    await user.click(card.getByRole('button', { name: /more tags/ }));
    await user.click(card.getByRole('button', { name: 'Create tasks' }));
    expect(new URLSearchParams(router.state.location.search).get('tags')).toBe('Create tasks');
    await user.click(screen.getByRole('button', { name: 'Filters' }));
    const filters = within(screen.getByRole('region', { name: 'Filters' }));
    await user.type(filters.getByRole('searchbox'), 'LAY');
    expect(filters.getByRole('button', { name: 'Check layouts 1' })).toBeVisible();
    expect(filters.queryByRole('button', { name: 'Design 1' })).toBeNull();
    expect(filters.getByRole('button', { name: 'Create tasks 1', pressed: true })).toBeVisible();
    expect(new URLSearchParams(router.state.location.search).get('q')).toBe('arc');
  });

  it('filters by either server topic, combines tags and removes one without losing the search', async () => {
    const user = userEvent.setup();
    request.mockResolvedValue({
      ...results, items: [{ ...item, kind: 'server', summary: 'Manage cards', tags: ['Tasks', 'Design'] }],
      facets: { sources: {}, tags: { Tasks: 1, Design: 1 }, kinds: { server: 1 } },
    });
    const router = open('/skill-library?tab=servers&q=arc');
    const card = within(await screen.findByRole('listitem'));
    expect(card.getByText('Manage cards')).toBeVisible();
    await user.click(card.getByRole('button', { name: 'Design' }));
    await user.click(card.getByRole('button', { name: 'Tasks' }));
    expect(new URLSearchParams(router.state.location.search).get('tags')).toBe('Design,Tasks');
    expect(card.getByRole('button', { name: 'Design' })).toHaveAttribute('aria-pressed', 'true');
    await user.click(screen.getByRole('button', { name: 'Design ×' }));
    expect(router.state.location.search).toBe('?tab=servers&q=arc&tags=Tasks');
    await user.click(screen.getByRole('button', { name: 'Filters' }));
    expect(screen.getByRole('button', { name: 'Tasks 1', pressed: true })).toBeVisible();
  });

  it.each([false, true])('refreshes Mine with Filters closed (mobile %s)', async mobile => {
    vi.stubGlobal('matchMedia', () => ({ matches: mobile, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
    request.mockImplementation(async path => {
      if (path === '/skill-library/refresh/devices') return [{ id: 'pc', name: 'Desk' }];
      if (path === '/skill-library/refresh') return { status: 'succeeded' };
      return results;
    });
    open('/skill-library', RefreshControl);
    await screen.findByRole('listitem');
    expect(screen.getByRole('button', { name: 'Filters' })).toHaveAttribute('aria-expanded', 'false');
    await userEvent.click(screen.getByRole('button', { name: 'Refresh' }));
    expect(await screen.findByText('Library updated')).toBeVisible();
    expect(request.mock.calls.filter(([path]) => path.startsWith('/skill-library/entries'))).toHaveLength(2);
  });

  it('opens the phone scope controls with Filters and keeps the project picker reachable', async () => {
    vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
    request.mockImplementation(async path => path === '/organizations' ? [] :
      { ...results, items: [{ ...item, summary: item.name }] });
    open();
    expect(await screen.findByText('Codex · Auto, Claude Code · Manual')).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Project' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Filters' }));
    fireEvent.click(screen.getByRole('button', { name: 'Project and agent options' }));
    fireEvent.click(screen.getByRole('button', { name: 'Project' }));
    expect(await screen.findByRole('combobox')).toBeVisible();
  });

  it('lists servers without applying private skill invocation filters', async () => {
    request.mockResolvedValue({ ...results, items: [{ ...item, kind: 'server', name: 'OpenAI' }] });
    open('/skill-library?tab=servers&agent=codex');
    expect(await screen.findByRole('link', { name: 'OpenAI' })).toBeVisible();
    expect(request.mock.calls[0][0]).toBe('/skill-library/entries?scope=mine&kind=server');
    expect(screen.queryByText('Varies')).toBeNull();
  });

  it('opens both tool pages from the scoped directory and loads arguments on demand', async () => {
    const user = userEvent.setup();
    const rows = Array.from({ length: 121 }, (_, i) => ({
      ...item, scope: 'project', projectId: 'p', id: String(i), name: 'lookup' + i, provider: 'example', kind: 'tool',
    }));
    request.mockImplementation(async path => {
      const url = new URL(path, 'http://test');
      expect(url.searchParams.get('projectId')).toBe('p');
      expect(url.searchParams.get('scope')).toBe('project');
      if (url.pathname.endsWith('/120')) return { ...rows[120], usage: 'lookup120(id)' };
      if (url.searchParams.get('kind') === 'server') return { ...results, items: [{ ...item, kind: 'server' }] };
      if (!url.searchParams.get('source')) return { ...results, facets: { sources: { example: 121 } } };
      if (url.searchParams.has('cursor')) return { ...results, items: rows.slice(50) };
      return { ...results, items: rows.slice(0, 50), nextCursor: 'second' };
    });
    open('/skill-library?tab=directory&scope=project&projectId=p');
    await user.click(await screen.findByRole('link', { name: 'example' }));
    expect(await screen.findByText('example · 120 tools · 1 of 2')).toBeVisible();
    await user.click(screen.getAllByRole('button', { name: /Next tools/ })[0]);
    expect(await screen.findByText('example · 1 tool · 2 of 2')).toBeVisible();
    await user.click(screen.getByText('lookup120'));
    expect(await screen.findByText('lookup120(id)')).toBeVisible();
    expect(screen.getByRole('link', { name: 'Open tool' })).toHaveAttribute('href', expect.stringContaining('projectId=p'));
  });

  it('requires sign-in even for a direct link', async () => {
    auth.isAuthenticated = false;
    open('/skill-library/abc?scope=project&projectId=private');
    expect(await screen.findByText('Sign in')).toBeVisible();
    expect(request).not.toHaveBeenCalled();
  });

  it('combines filters, clears no matches and restores the URL on Back', async () => {
    const user = userEvent.setup();
    request.mockResolvedValueOnce({ ...results, items: [], total: 0 }).mockResolvedValue(results);
    const router = open('/skill-library?scope=mine&tab=skills&q=build&tags=Design,Writing&source=OpenAI&agent=claude');
    expect(await screen.findByText('No matching skills')).toBeVisible();
    expect(Object.fromEntries(new URL(request.mock.calls[0][0], 'http://test').searchParams)).toEqual({
      scope: 'mine', kind: 'skill', q: 'build', tags: 'Design,Writing', source: 'OpenAI', agent: 'claude',
    });
    await user.click(screen.getByRole('button', { name: 'Clear filters' }));
    expect(await screen.findByText('Varies')).toBeVisible();
    expect(router.state.location.search).toBe('?scope=mine&tab=skills');
    await user.click(screen.getByRole('link', { name: 'example' }));
    expect(screen.getByText('Reading abc')).toBeVisible();
    await act(() => router.navigate(-1));
    expect(await screen.findByTitle('org/repo')).toBeVisible();
    expect(router.state.location.search).toBe('?scope=mine&tab=skills');
  });

  it('rejects late responses across project and account changes, and never falls back to Mine', async () => {
    let release!: (data: unknown) => void;
    request.mockReturnValueOnce(new Promise(resolve => { release = resolve; })).mockResolvedValue({
      ...results, items: [{ ...item, name: 'Shared', scope: 'project', projectId: 'p2', agentModes: undefined }],
    });
    const router = open();
    const signal = request.mock.calls[0][1]?.signal;
    await act(() => router.navigate('/skill-library?scope=project&projectId=p2'));
    expect(await screen.findByText('Shared')).toBeVisible();
    expect(signal?.aborted).toBe(true);
    await act(async () => release(results));
    expect(screen.queryByText('example')).toBeNull();
    expect(screen.queryByRole('button', { name: /Share .* to project/ })).toBeNull();
    auth.user.id = 'other';
    request.mockRejectedValue(new Error('Access denied'));
    await act(() => router.navigate('/skill-library?scope=project&projectId=p3'));
    expect(screen.queryByText('Shared')).toBeNull();
    expect(await screen.findByRole('button', { name: 'Try again' })).toBeVisible();
    await act(() => router.navigate('/skill-library/abc?scope=project'));
    expect(screen.queryByText('Reading abc')).toBeNull();
  });

  it('paginates and discards the old cursor on a new search', async () => {
    request.mockResolvedValueOnce({ ...results, nextCursor: 'next' })
      .mockResolvedValueOnce({ ...results, items: [{ ...item, id: 'two', name: 'Second' }] })
      .mockResolvedValue(results);
    open();
    fireEvent.click(await screen.findByRole('button', { name: 'Load more' }));
    expect(await screen.findByText('Second')).toBeVisible();
    expect(request.mock.calls[1][0]).toContain('cursor=next');
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'repo' } });
    await waitFor(() => expect(request.mock.calls.at(-1)?.[0]).toContain('q=repo'));
    expect(request.mock.calls.at(-1)?.[0]).not.toContain('cursor');
    expect(screen.queryByText('Second')).toBeNull();
  });

  it('previews only safe content, confirms the destination and reports denial', async () => {
    const user = userEvent.setup();
    request.mockImplementation(async (path) => {
      if (path === '/organizations') return [{ id: 'org', name: 'Org' }];
      if (path === '/organizations/org/projects') return [{ id: 'p', name: 'Project A' }];
      if (path.endsWith('/share')) throw new Error('Denied');
      if (path.includes('/abc?')) return { ...item, instructions: 'Draft the screen.', filePath: 'private', links: [] };
      return results;
    });
    open();
    await user.click(await screen.findByRole('button', { name: 'Share example to project' }));
    const dialog = within(await screen.findByRole('dialog'));
    expect(await dialog.findByText('Draft the screen.')).toBeVisible();
    expect(dialog.queryByText(/private|Varies/)).toBeNull();
    await user.click(dialog.getByRole('combobox'));
    await user.click(await screen.findByRole('option', { name: /Project A/ }));
    expect(request.mock.calls.some(([url]) => url.endsWith('/share'))).toBe(false);
    await user.click(dialog.getByRole('button', { name: 'Share to project' }));
    expect(await dialog.findByRole('alert')).toBeVisible();
    expect(request).toHaveBeenLastCalledWith('/skill-library/entries/abc/share', {
      method: 'POST', body: { projectId: 'p' },
    });
  });
});
