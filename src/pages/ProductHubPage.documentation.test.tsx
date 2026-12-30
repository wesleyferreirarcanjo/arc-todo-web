import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../lib/api/client';
import { ProductHubPage } from './ProductHubPage';

const fetchProductMaps = vi.hoisted(() => vi.fn());
const contents = vi.hoisted(() => vi.fn());
const media = vi.hoisted(() => ({ mobile: false }));
vi.mock('../hooks/useMediaQuery', () => ({
  SHELL_MOBILE_QUERY: '(max-width: 1023px)',
  useMediaQuery: () => media.mobile,
}));
vi.mock('../lib/api/organizations', () => ({
  fetchOrganizations: async () => [{ id: 'arc', name: 'Arc' }, { id: 'other', name: 'Other' }],
}));
vi.mock('../lib/api/projects', () => ({
  fetchProjects: async (org: string) => org === 'arc'
    ? [{ id: 'web', name: 'Web' }, { id: 'app', name: 'Desktop' }]
    : [{ id: 'cloud', name: 'Cloud' }],
}));
vi.mock('../lib/api/product', () => ({ fetchProductMaps }));
vi.mock('../lib/api/documentation', () => ({ contents }));

function renderHub() {
  render(<MemoryRouter><ProductHubPage documentation /></MemoryRouter>);
}

afterEach(() => {
  cleanup();
  media.mobile = false;
  vi.resetAllMocks();
});

describe('Documentation hub', () => {
  it('shows manual readiness and keeps the review shortcut separate from the title link', async () => {
    fetchProductMaps.mockImplementation(async (_org, project) => {
      if (project === 'web') return [{ id: 'todo', name: 'Arc Todo' }];
      if (project === 'app') return [{ id: 'ide', name: 'Arc IDE' }];
      return [{ id: 'cloud', name: 'Arc Cloud' }];
    });
    contents.mockImplementation(async (_project, id) => {
      if (id === 'cloud') throw new ApiError('Not Found', 404);
      return {
        revision: 15,
        chapters: [
          { locale: 'en', status: 'approved' },
          { locale: 'pt-BR', status: id === 'todo' ? 'needs-review' : 'approved' },
        ],
      };
    });
    renderHub();
    expect(await screen.findByText(/3 manuals in 3 projects/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Arc Todo' })).toHaveAttribute('href', '/organizations/arc/projects/web/documentation/todo');
    expect(screen.getByRole('link', { name: '1 needs review' })).toHaveAttribute('href', '/organizations/arc/projects/web/documentation/todo?filter=needs-review');
    expect(screen.getByText('Arc · 1/2 approved · EN, pt-BR · Rev 15')).toBeInTheDocument();
    expect(screen.getByText('PDF ready')).toBeInTheDocument();
    expect(screen.getByText('Not drafted')).toBeInTheDocument();
    expect(screen.getByText('Other · No chapters drafted yet')).toBeInTheDocument();
  });

  it('filters by search, organization and project and clears a filter miss', async () => {
    const user = userEvent.setup();
    fetchProductMaps.mockImplementation(async (_org, id) => [{ id, name: id + ' manual' }]);
    contents.mockResolvedValue({ chapters: [], revision: 0 });
    renderHub();
    const filters = await screen.findByRole('button', { name: 'Filters' });
    expect(filters).toHaveAttribute('aria-expanded', 'false');
    await user.click(filters);
    const search = screen.getByRole('searchbox');
    await user.type(search, 'WEB');
    expect(screen.getAllByRole('link')).toHaveLength(1);
    await user.clear(search);
    expect(screen.getAllByRole('link')).toHaveLength(3);
    await user.click(screen.getByRole('combobox', { name: 'Organization' }));
    await user.click(screen.getByRole('option', { name: 'Arc' }));
    expect(screen.getAllByRole('link')).toHaveLength(2);
    await user.click(screen.getByRole('combobox', { name: 'Project' }));
    await user.click(screen.getByRole('option', { name: 'Desktop' }));
    expect(screen.getByRole('link')).toHaveTextContent('app manual');
    await user.type(search, 'none');
    await user.click(screen.getByRole('button', { name: 'Clear filters' }));
    expect(screen.getAllByRole('link')).toHaveLength(3);
  });

  it('opens the phone Filters sheet and marks the icon when filters are active', async () => {
    media.mobile = true;
    const user = userEvent.setup();
    fetchProductMaps.mockImplementation(async (_org, id) => [{ id, name: id }]);
    contents.mockResolvedValue({ chapters: [], revision: 0 });
    renderHub();
    const toggle = await screen.findByRole('button', { name: 'Filters' });
    expect(toggle).toHaveAttribute('aria-pressed', 'false');
    await user.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('dialog', { name: 'Filters' })).toBeInTheDocument();
    await user.type(screen.getByRole('searchbox'), 'web');
    await user.click(screen.getByRole('button', { name: 'Close' }));
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(toggle).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('link')).toHaveTextContent('web');
  });

  it('distinguishes unavailable progress from undrafted manuals', async () => {
    fetchProductMaps.mockImplementation(async (_org, id) => [{ id, name: id }]);
    contents.mockRejectedValueOnce(new Error('Offline')).mockResolvedValue({ chapters: [], revision: 0 });
    renderHub();
    expect(await screen.findByText('Status unavailable')).toBeInTheDocument();
    expect(screen.getAllByText('Not drafted')).toHaveLength(2);
  });

  it('uses manual copy when no manuals exist', async () => {
    fetchProductMaps.mockResolvedValue([]);
    renderHub();
    expect(await screen.findByText('No manuals yet.')).toBeInTheDocument();
    expect(screen.queryByText(/Product maps/)).not.toBeInTheDocument();
  });
});
