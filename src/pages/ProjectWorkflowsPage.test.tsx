import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';
import { apiRequest } from '../lib/api/client';
import ProjectWorkflowsPage from './ProjectWorkflowsPage';

vi.mock('../lib/api/client', async (original) => ({ ...(await original<object>()), apiRequest: vi.fn() }));
vi.mock('../context/WorkspaceContext', () => ({
  useWorkspace: () => ({ projects: [{ id: 'forma', name: 'Forma' }], projectsError: null }),
}));
vi.mock('../hooks/useMediaQuery', () => ({ SHELL_MOBILE_QUERY: '', useMediaQuery: () => false }));
afterEach(cleanup);

const summary = { workflowId: 'guest', revision: 4, name: 'Guest checkout', module: 'Checkout', lastResult: 'failed' };
const map = {
  groups: [{ workflowId: 'guest', revision: 4, title: 'Guest checkout', module: 'Checkout', entryId: 'bag' }],
  states: [
    { id: 'bag', screenId: 'bag', title: 'Shopping bag', coverage: 'fresh', stepIds: ['s1'] },
    { id: 'delivery', screenId: 'delivery', title: 'Delivery', coverage: 'failed', stepIds: ['s2', 's3'] },
  ],
  edges: [{ from: 'bag', to: 'delivery', label: 'Checkout', count: 1, authored: true }],
};
const revision = { workflowId: 'guest', revision: 4, draft: { journey: 'Guest checkout', screens: [], steps: [], edges: [] } };
vi.mocked(apiRequest).mockImplementation(async (path: string) =>
  path.includes('/workflows/map') ? map
    : path.includes('/revisions/') ? revision
      : { summaries: [summary], moduleCounts: [], nextCursor: null });

const open = (search: string) => render(
  <MemoryRouter initialEntries={['/organizations/o1/projects/forma/workflows' + search]}>
    <Routes><Route path="/organizations/:orgId/projects/:projectId/workflows" element={<ProjectWorkflowsPage />} /></Routes>
  </MemoryRouter>);

it('opens an old library link on the map with the workflow list beside it', async () => {
  open('?view=library&workflow=guest&revision=4');
  expect(screen.getByRole('heading', { level: 1, name: 'Workflows' })).toBeInTheDocument();
  expect(screen.getByRole('heading', { name: 'Workflow list' })).toBeInTheDocument();
  expect(await screen.findByRole('button', { name: /Guest checkout/ })).toHaveAttribute('aria-current', 'true');
  expect(screen.queryByText(/Explorer|Open library/)).toBeNull();
});

it('moves focus to the path heading when a workflow is picked', async () => {
  open('');
  await userEvent.click(await screen.findByRole('button', { name: /Guest checkout/ }));
  const heading = await screen.findByRole('heading', { level: 2, name: 'Guest checkout' });
  await waitFor(() => expect(document.activeElement).toBe(heading));
  expect(screen.getByRole('button', { name: 'Run workflow' })).toBeInTheDocument();
});
