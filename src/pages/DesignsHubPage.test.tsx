import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';
import { DesignsHubPage } from './DesignsHubPage';

vi.mock('../lib/api/organizations', () => ({ fetchOrganizations: async () => [{ id: 'org', name: 'Studio' }] }));
vi.mock('../lib/api/projects', () => ({ fetchProjects: async () => [{ id: 'a', name: 'Web' }, { id: 'b', name: 'App' }] }));
vi.mock('../lib/api/design', () => ({
  fetchDesign: async (_: string, id: string) => ({ id, title: id, updated_at: '2026-01-01' }),
  fetchDesignPages: async (_: string, id: string) => [
    { kind: 'components', updated_at: '2026-01-01' },
    { kind: 'screen', updated_at: id === 'b' ? '2026-02-01' : '2026-01-01', open_comment_count: id === 'b' ? 2 : 0 },
  ],
}));

afterEach(cleanup);

it('orders designs by the latest page edit and identifies the project and open threads', async () => {
  render(<MemoryRouter><DesignsHubPage /></MemoryRouter>);
  expect((await screen.findAllByRole('link')).map(a => a.textContent)).toEqual(['b', 'a']);
  expect(screen.getByText(/Studio.*App/)).toBeInTheDocument();
  expect(screen.getByText('2 open comments')).toBeInTheDocument();
  expect(screen.getAllByText(/1 page/)).toHaveLength(2);
});
