import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../lib/api/client';

const fetchOrganizations = vi.hoisted(() => vi.fn());
const fetchProjects = vi.hoisted(() => vi.fn());
const fetchProductMaps = vi.hoisted(() => vi.fn());

vi.mock('../lib/api/organizations', () => ({ fetchOrganizations }));
vi.mock('../lib/api/projects', () => ({ fetchProjects }));
vi.mock('../lib/api/product', () => ({ fetchProductMaps }));

import { ProductHubPage } from './ProductHubPage';

const map = (id: string, name: string) => ({ id, name, revision: 2, updatedAt: '2026-12-16' });

function mockWorkspace() {
  fetchOrganizations.mockResolvedValue([{ id: 'org-1', name: 'Acme' }]);
  fetchProjects.mockResolvedValue([
    { id: 'p-a', name: 'Alpha', organizationId: 'org-1' },
    { id: 'p-b', name: 'Beta', organizationId: 'org-1' },
    { id: 'p-c', name: 'Closed', organizationId: 'org-1' },
  ]);
  fetchProductMaps.mockImplementation(async (_o: string, p: string) => {
    if (p === 'p-c') throw new ApiError('denied', 403, 'ERR-ARC-ACL-02');
    return p === 'p-a' ? [map('web', 'Alpha Web'), map('cloud', 'Alpha Cloud')] : [];
  });
}

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('ProductHubPage', () => {
  it('shows one card per map, never a card for a project without maps', async () => {
    mockWorkspace();
    render(
      <MemoryRouter>
        <ProductHubPage />
      </MemoryRouter>,
    );
    const links = await screen.findAllByRole('link', { name: /Alpha/ });
    expect(links.map((link) => link.textContent)).toEqual(['Alpha Cloud', 'Alpha Web']);
    expect(links[0].getAttribute('href')).toBe('/organizations/org-1/projects/p-a/product/cloud');
    expect(screen.queryByText('Beta')).toBeNull();
    expect(screen.queryByText('Closed')).toBeNull();
  });

  it('lists only the route project maps under a project', async () => {
    mockWorkspace();
    render(
      <MemoryRouter initialEntries={['/organizations/org-1/projects/p-b/product']}>
        <Routes>
          <Route path="/organizations/:orgId/projects/:projectId/product" element={<ProductHubPage />} />
        </Routes>
      </MemoryRouter>,
    );
    expect(await screen.findByText(/No Product maps yet/)).toBeTruthy();
    expect(fetchProductMaps).toHaveBeenCalledTimes(1);
    expect(fetchProductMaps).toHaveBeenCalledWith('org-1', 'p-b');
  });
});
