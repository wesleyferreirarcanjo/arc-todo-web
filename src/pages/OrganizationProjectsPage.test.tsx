import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { WEB_ERROR } from '../lib/errors/messages';

const refreshProjects = vi.hoisted(() => vi.fn());
const fetchUsers = vi.hoisted(() => vi.fn());
const authState = vi.hoisted(() => ({ isAdmin: false }));
const workspaceState = vi.hoisted(() => ({
  projectsError: null as string | null,
  projects: [] as Array<Record<string, unknown>>,
}));

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({
    user: { id: 'user-1', username: 'wesley', isAdmin: authState.isAdmin },
    isAuthenticated: true,
    isAdmin: authState.isAdmin,
    logout: vi.fn(),
  }),
}));

vi.mock('../context/WorkspaceContext', () => ({
  useWorkspace: () => ({
    organizations: [
      {
        id: 'org-1',
        name: 'Acme',
        slug: 'acme',
        color: '#4862ce',
        createdAt: '2026-08-01T00:00:00.000Z',
        updatedAt: '2026-08-01T00:00:00.000Z',
      },
    ],
    projects: workspaceState.projects,
    currentOrgId: 'org-1',
    currentProjectId: null,
    currentOrganization: {
      id: 'org-1',
      name: 'Acme',
      slug: 'acme',
      color: '#4862ce',
      createdAt: '2026-08-01T00:00:00.000Z',
      updatedAt: '2026-08-01T00:00:00.000Z',
    },
    currentProject: null,
    loadingOrganizations: false,
    loadingProjects: false,
    projectsError: workspaceState.projectsError,
    refreshOrganizations: vi.fn(async () => undefined),
    refreshProjects,
  }),
}));

vi.mock('../lib/api/users', () => ({
  fetchUsers,
}));

import { OrganizationProjectsPage } from './OrganizationProjectsPage';

function renderPage() {
  return render(
    <MemoryRouter initialEntries={['/organizations/org-1']}>
      <Routes>
        <Route
          path="/organizations/:orgId"
          element={<OrganizationProjectsPage />}
        />
        <Route path="/organizations" element={<p>Organizations hub</p>} />
      </Routes>
    </MemoryRouter>,
  );
}

describe('OrganizationProjectsPage', () => {
  afterEach(() => {
    cleanup();
    authState.isAdmin = false;
    workspaceState.projectsError = null;
    workspaceState.projects = [];
    refreshProjects.mockReset();
    fetchUsers.mockReset();
  });

  it('stays on the page with an alert when projects fail to load', () => {
    workspaceState.projectsError =
      "Couldn't load this organization. Check your connection and try again.";
    fetchUsers.mockResolvedValue([]);

    renderPage();

    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent(
      "Couldn't load this organization. Check your connection and try again.",
    );
    expect(alert).toHaveAttribute('data-error-code', WEB_ERROR.LOAD);
    expect(
      screen.getByRole('heading', { level: 1, name: 'Acme' }),
    ).toBeInTheDocument();
    expect(screen.queryByText('Organizations hub')).not.toBeInTheDocument();
  });

  it('shows an alert when fetchUsers rejects', async () => {
    authState.isAdmin = true;
    refreshProjects.mockResolvedValue(undefined);
    fetchUsers.mockRejectedValue({ message: 'Internal Server Error' });

    const user = userEvent.setup();
    renderPage();
    await user.click(await screen.findByRole('button', { name: 'Filters' }));

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(
      "Couldn't load users. Check your connection and try again.",
    );
    expect(
      screen.getByRole('heading', { level: 1, name: 'Acme' }),
    ).toBeInTheDocument();
    expect(screen.queryByText('Organizations hub')).not.toBeInTheDocument();
  });

  it('opens the board from a project card and hides admin actions from members', async () => {
    const user = userEvent.setup();
    workspaceState.projects = [
      {
        id: 'proj-1',
        organizationId: 'org-1',
        name: 'Web',
        description: null,
        color: '#5ccfbb',
        createdAt: '2026-08-01T00:00:00.000Z',
        updatedAt: '2026-08-01T00:00:00.000Z',
      },
    ];
    renderPage();

    expect(
      screen.getByRole('link', { name: 'Open board: Web' }),
    ).toHaveAttribute('href', '/board?organizationId=org-1&projectId=proj-1');
    const more = screen.getByRole('button', { name: 'More pages: Web' });
    await user.click(more);
    expect(more).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('link', { name: 'QA info' })).toHaveAttribute(
      'href',
      '/organizations/org-1/projects/proj-1/qa-info',
    );
    expect(screen.queryByRole('button', { name: 'Edit Web' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Delete Web' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Filters' })).not.toBeInTheDocument();
  });
});
