import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../lib/api/client';

const fetchOrganizations = vi.hoisted(() => vi.fn());
const fetchProjects = vi.hoisted(() => vi.fn());
const fetchProductRevision = vi.hoisted(() => vi.fn());

vi.mock('../lib/api/organizations', () => ({ fetchOrganizations }));
vi.mock('../lib/api/projects', () => ({ fetchProjects }));
vi.mock('../lib/api/product', () => ({ fetchProductRevision }));

import { ProductHubPage } from './ProductHubPage';

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('ProductHubPage', () => {
  it('lists projects with a saved map first and skips ones the reader cannot open', async () => {
    fetchOrganizations.mockResolvedValue([{ id: 'org-1', name: 'Acme' }]);
    fetchProjects.mockResolvedValue([
      { id: 'p-a', name: 'Alpha', organizationId: 'org-1' },
      { id: 'p-b', name: 'Beta', organizationId: 'org-1' },
      { id: 'p-c', name: 'Closed', organizationId: 'org-1' },
    ]);
    fetchProductRevision.mockImplementation(async (_o: string, p: string) => {
      if (p === 'p-c') throw new ApiError('denied', 403, 'ERR-ARC-ACL-02');
      return p === 'p-b' ? 4 : 0;
    });
    render(
      <MemoryRouter>
        <ProductHubPage />
      </MemoryRouter>,
    );
    const links = await screen.findAllByRole('link', { name: /Alpha|Beta/ });
    expect(links.map((link) => link.textContent)).toEqual(['Beta', 'Alpha']);
    expect(links[0].getAttribute('href')).toBe('/organizations/org-1/projects/p-b/product');
    expect(screen.getByText('Map saved')).toBeTruthy();
    expect(screen.getByText('No map yet')).toBeTruthy();
    expect(screen.queryByText('Closed')).toBeNull();
  });
});
