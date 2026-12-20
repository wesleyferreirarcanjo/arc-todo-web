import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';
import { apiRequest } from '../lib/api/client';
import { WorkflowsHubPage } from './WorkflowsHubPage';

vi.mock('../lib/api/client', async (original) => ({ ...(await original<object>()), apiRequest: vi.fn() }));
vi.mock('../context/WorkspaceContext', () => ({
  useWorkspace: () => ({ organizations: [{ id: 'org', name: 'Studio' }], loadingOrganizations: false, organizationsError: null }),
}));
vi.mock('../lib/api/projects', () => ({
  fetchProjects: async () => [
    { id: 'a', name: 'Alpha', organizationId: 'org' },
    { id: 'b', name: 'Beta', organizationId: 'org' },
  ],
}));
const request = vi.mocked(apiRequest);
afterEach(() => {
  cleanup();
  request.mockReset();
});
const entry = (workflowId: string, name: string, projects: string[]) => ({
  workflowId, name, module: 'Checkout', revision: 2, revisionId: 'r-' + workflowId, publishedRevision: null, changed: null,
  projects: projects.map(id => ({ id, name: id === 'a' ? 'Alpha' : 'Beta', organizationId: 'org' })),
});
const renderHub = () => render(<MemoryRouter><WorkflowsHubPage /></MemoryRouter>);

it('shows only accessible projects under the organization and opens the complete map', async () => {
  request.mockResolvedValue({ workflows: [entry('w', 'Shared checkout', ['a'])], canManage: false });
  renderHub();
  expect(await screen.findByRole('heading', { name: 'Studio' })).toBeInTheDocument();
  expect(screen.queryByText('Shared checkout')).toBeNull();
  expect(screen.getByRole('link', { name: 'Alpha' })).toHaveAttribute(
    'href', '/organizations/org/projects/a/workflows');
  expect(screen.getByText('1 workflow')).toBeInTheDocument();
  expect(screen.queryByText('Beta')).toBeNull();
  expect(screen.queryByRole('button', { name: /New workflow|Projects for/ })).toBeNull();
});

it('lets the owner see unlinked workflows, open each linked project and replace links', async () => {
  const library = { workflows: [entry('w', 'Shared checkout', ['a', 'b']), entry('u', 'Draft journey', [])], canManage: true };
  request.mockImplementation(async (path, init) => {
    if (path === '/workflows/u/projects') {
      expect(init?.body).toEqual({ projectIds: ['b'] });
      library.workflows[1] = entry('u', 'Draft journey', ['b']);
      return library.workflows[1];
    }
    return structuredClone(library);
  });
  const user = userEvent.setup();
  renderHub();
  await screen.findByRole('link', { name: 'Alpha' });
  expect(screen.queryByText('Draft journey')).toBeNull();
  for (const [id, name] of [['a', 'Alpha'], ['b', 'Beta']]) {
    const project = screen.getByRole('link', { name });
    const path = '/organizations/org/projects/' + id + '/workflows';
    expect(project).toHaveAttribute('href', path);
    expect(within(project.closest('li')!).getByText('1 workflow')).toBeInTheDocument();
  }
  expect(screen.getByText('2 projects')).toBeInTheDocument();
  expect(screen.queryByText('Shared checkout')).toBeNull();
  await user.click(screen.getByRole('button', { name: 'Manage links' }));
  expect(screen.getByText('Not linked to a project')).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Projects for Draft journey' }));
  await user.click(await screen.findByRole('checkbox', { name: 'Beta' }));
  await user.click(screen.getByRole('button', { name: 'Save projects' }));
  const beta = screen.getByRole('link', { name: 'Beta' }).closest('li')!;
  expect(await within(beta).findByText('2 workflows')).toBeInTheDocument();
  expect(screen.getAllByRole('heading', { name: 'Beta' })).toHaveLength(1);
  expect(screen.queryByText('Not linked to a project')).toBeNull();
});

it('keeps the dialog and picks when the server rejects new links', async () => {
  request.mockImplementation(async (path) => {
    if (path === '/workflows') return { workflows: [entry('w', 'Shared checkout', ['a'])], canManage: true };
    throw new Error('rejected');
  });
  const user = userEvent.setup();
  renderHub();
  await user.click(await screen.findByRole('button', { name: 'Manage links' }));
  await user.click(screen.getByRole('button', { name: 'Projects for Shared checkout' }));
  await user.click(await screen.findByRole('checkbox', { name: 'Beta' }));
  await user.click(screen.getByRole('button', { name: 'Save projects' }));
  expect(await screen.findByRole('alert')).toBeInTheDocument();
  expect(screen.getByRole('checkbox', { name: 'Beta' })).toBeChecked();
  expect(screen.getByRole('checkbox', { name: 'Alpha' })).toBeChecked();
});

it('creates a standalone workflow with no project selected', async () => {
  const library = { workflows: [] as ReturnType<typeof entry>[], canManage: true };
  request.mockImplementation(async (path, init) => {
    if (init?.method === 'POST') {
      const body = init.body as { draft: { journey: string }; projectIds: string[] };
      expect(body.projectIds).toEqual([]);
      library.workflows.push(entry('n', body.draft.journey, []));
      return library.workflows[0];
    }
    return structuredClone(library);
  });
  const user = userEvent.setup();
  renderHub();
  expect(await screen.findByText('No workflows yet.')).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'New workflow' }));
  await user.type(screen.getByRole('textbox', { name: 'Name' }), 'Guest checkout');
  await user.type(screen.getByRole('textbox', { name: 'Module' }), 'Orders');
  await user.click(screen.getByRole('button', { name: 'Create workflow' }));
  await user.click(await screen.findByRole('button', { name: 'Manage links' }));
  expect(screen.getByText('Guest checkout')).toBeInTheDocument();
  expect(screen.getByText('Not linked to a project')).toBeInTheDocument();
});
