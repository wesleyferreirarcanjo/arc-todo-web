import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';

const authState = vi.hoisted(() => ({
  isAdmin: false,
}));

const media = vi.hoisted(() => ({
  mobile: false,
}));

const workspace = vi.hoisted(() => ({
  organizations: [] as { id: string; name: string; color: string }[],
  projects: [] as { id: string; name: string; color: string }[],
  currentOrgId: null as string | null,
  currentProjectId: null as string | null,
  currentOrganization: null as { id: string; name: string; color: string } | null,
  currentProject: null as { id: string; name: string; color: string } | null,
}));

vi.mock('../hooks/useDocumentChrome', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('../hooks/useDocumentChrome')>();
  return { ...actual, useDocumentChrome: () => undefined };
});

vi.mock('../hooks/useMediaQuery', () => ({
  SHELL_MOBILE_QUERY: '(max-width: 1023px)',
  useMediaQuery: () => media.mobile,
}));

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({
    logout: vi.fn(),
    isAdmin: authState.isAdmin,
    user: { id: 'user-1' },
    isAuthenticated: true,
  }),
}));

vi.mock('../context/WorkspaceContext', () => ({
  useWorkspace: () => workspace,
}));

vi.mock('../context/ChatContext', () => ({
  ChatProvider: ({ children }: { children: unknown }) => children,
  useChat: () => ({ setChatOpen: vi.fn() }),
}));

const news = vi.hoisted(() => ({ count: 0 }));
vi.mock('../hooks/useNewsCount', () => ({ useNewsCount: () => news.count }));

vi.mock('./ChatWidget', () => ({ ChatWidget: () => null }));
vi.mock('./MobileBoardFab', () => ({ MobileBoardFab: () => null }));
vi.mock('./PwaControls', () => ({ PwaControls: () => null }));
vi.mock('./OfflineBanner', () => ({ OfflineBanner: () => null }));
vi.mock('./SmartCopyBasketTray', () => ({ SmartCopyBasketTray: () => null }));
vi.mock('./ThemeToggle', () => ({ ThemeToggle: () => null }));

import { Layout } from './Layout';

function OutletProbe() {
  const location = useLocation();
  return <div data-testid="outlet-path">{location.pathname}</div>;
}

function mainNav() {
  return screen.getByRole('navigation', { name: 'Main navigation' });
}

function navLinkLabels() {
  return within(mainNav())
    .getAllByRole('link')
    .map((node) => node.textContent);
}

afterEach(() => {
  cleanup();
  authState.isAdmin = false;
  media.mobile = false;
  news.count = 0;
  workspace.organizations = [];
  workspace.projects = [];
  workspace.currentOrgId = null;
  workspace.currentProjectId = null;
  workspace.currentOrganization = null;
  workspace.currentProject = null;
});

function renderLayout(path = '/board') {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route element={<Layout />}>
          <Route path="*" element={<OutletProbe />} />
        </Route>
      </Routes>
    </MemoryRouter>,
  );
}

const ADMIN_ONLY = ['Analytics', 'Metrics', 'Cloud', 'Logs', 'Users'];

describe('Layout sidebar identity', () => {
  it('stays on the plain frame on All tasks without a focused project', () => {
    renderLayout();
    const sidebar = mainNav().closest('aside');
    expect(sidebar).toHaveClass('sidebar');
    expect(sidebar).not.toHaveClass('has-accent');
  });

  it('uses the project color when org and project board filters are set', () => {
    workspace.organizations = [
      { id: 'org-1', name: 'Personal', color: '#c45c26' },
    ];
    workspace.projects = [
      { id: 'proj-1', name: 'arc-todo', color: '#4a7c59' },
    ];

    renderLayout('/board?organizationId=org-1&projectId=proj-1');
    const sidebar = mainNav().closest('aside');
    expect(sidebar).toHaveClass('has-accent');
    expect(sidebar).toHaveStyle({ '--entity-accent': '#4a7c59' });
  });

  it('uses the project color when a nested hub has a focused project', () => {
    workspace.currentOrgId = 'org-1';
    workspace.currentProjectId = 'proj-1';
    workspace.currentOrganization = {
      id: 'org-1',
      name: 'Personal',
      color: '#c45c26',
    };
    workspace.currentProject = {
      id: 'proj-1',
      name: 'arc-todo',
      color: '#4a7c59',
    };

    renderLayout();
    const sidebar = mainNav().closest('aside');
    expect(sidebar).toHaveClass('has-accent');
    expect(sidebar).toHaveStyle({ '--entity-accent': '#4a7c59' });
  });
});

describe('Layout flat sidebar', () => {
  it('lists every admin destination flat under Make, Devices and Operate', () => {
    authState.isAdmin = true;
    renderLayout('/board');
    const nav = mainNav();
    for (const label of ['Make', 'Devices', 'Operate']) {
      expect(within(nav).getByRole('group', { name: label })).toBeInTheDocument();
      expect(within(nav).queryByRole('button', { name: label })).not.toBeInTheDocument();
    }
    expect(within(nav).queryAllByRole('button')).toHaveLength(0);
    expect(navLinkLabels()).toEqual([
      'All tasks',
      'Goals',
      'Ideas',
      'Organizations',
      'News',
      'Diagrams',
      'Wireframes',
      'Design',
      'Videos',
      'Names',
      'SEO',
      'Product',
      'Documentation',
      'Workflows',
      'Skill library',
      'Computer chats',
      'Devices',
      'Download',
      ...ADMIN_ONLY,
    ]);
    const make = within(nav).getByRole('group', { name: 'Make' });
    expect(within(make).getByRole('link', { name: 'Diagrams' })).toHaveAttribute(
      'href',
      '/diagrams',
    );
    const operate = within(nav).getByRole('group', { name: 'Operate' });
    expect(within(operate).getByRole('link', { name: 'Users' })).toHaveAttribute(
      'href',
      '/admin/users',
    );
  });

  it('hides Operate and Users from a project member, and keeps only Agent models in Settings', async () => {
    renderLayout('/board');
    const nav = mainNav();
    expect(within(nav).getByRole('group', { name: 'Make' })).toBeInTheDocument();
    expect(within(nav).getByRole('group', { name: 'Devices' })).toBeInTheDocument();
    expect(within(nav).queryByRole('group', { name: 'Operate' })).not.toBeInTheDocument();
    for (const label of ADMIN_ONLY) {
      expect(screen.queryByRole('link', { name: label })).not.toBeInTheDocument();
    }
    const trigger = screen.getByRole('button', { name: 'Settings' });
    await userEvent.click(trigger);
    const menu = within(document.getElementById(trigger.getAttribute('aria-controls')!)!);
    const links = menu.getAllByRole('link', { hidden: true });
    expect(links.map((link) => link.getAttribute('href'))).toEqual(['/settings/agent-models']);
  });

  it('marks only the current destination with aria-current', () => {
    renderLayout('/diagrams');
    const current = within(mainNav())
      .getAllByRole('link')
      .filter((link) => link.getAttribute('aria-current') === 'page');
    expect(current.map((link) => link.textContent)).toEqual(['Diagrams']);
  });

  it('keeps All tasks current on the board', () => {
    renderLayout('/board');
    expect(screen.getByRole('link', { name: 'All tasks' })).toHaveAttribute(
      'aria-current',
      'page',
    );
  });

  it('keeps Diagrams current on a project hub', () => {
    renderLayout('/organizations/org-1/projects/proj-1/diagrams');
    expect(screen.getByRole('link', { name: 'Diagrams' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(screen.getByRole('link', { name: 'Organizations' })).not.toHaveAttribute(
      'aria-current',
    );
  });

  it('keeps Download current on the evidence lab', () => {
    renderLayout('/download/extension-lab');
    expect(screen.getByRole('link', { name: 'Download' })).toHaveAttribute(
      'aria-current',
      'page',
    );
  });

  it('keeps Cloud current for an administrator', () => {
    authState.isAdmin = true;
    renderLayout('/cloud');
    expect(screen.getByRole('link', { name: 'Cloud' })).toHaveAttribute(
      'aria-current',
      'page',
    );
  });

  it('opens the admin Settings menu from the sidebar footer', async () => {
    const user = userEvent.setup();
    authState.isAdmin = true;
    renderLayout('/board');
    const trigger = screen.getByRole('button', { name: 'Settings' });
    await user.click(trigger);
    expect(trigger).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('link', { name: 'MCP Tools' })).toHaveAttribute(
      'href',
      '/settings/mcp-tools',
    );
    await user.keyboard('{Escape}');
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
    expect(trigger).toHaveFocus();
  });
});

describe('Layout number of new News entries', () => {
  it('shows the number and the dot beside News, and neither without news', () => {
    news.count = 3;
    renderLayout('/board');
    const row = within(mainNav()).getByRole('link', { name: 'News, 3 new' });
    expect(row).toHaveTextContent('News3');
    expect(row.querySelector('.arc-dot')).not.toBeNull();

    cleanup();
    news.count = 0;
    renderLayout('/board');
    const plain = within(mainNav()).getByRole('link', { name: 'News' });
    expect(plain).toHaveTextContent(/^News$/);
    expect(plain.querySelector('.arc-dot')).toBeNull();
  });

  it('says the number on the phone menu button, and stops counting at 99', () => {
    media.mobile = true;
    news.count = 120;
    renderLayout('/board');
    expect(screen.getByRole('button', { name: 'Open menu, 120 new in News' })).toBeInTheDocument();
    expect(screen.getByText('99+')).toHaveAttribute('aria-hidden', 'true');
  });
});

describe('Layout page density', () => {
  it('uses board density on All tasks', () => {
    renderLayout('/board');
    const content = document.querySelector('.content-area');
    expect(content).toHaveClass('is-board-page');
    expect(content).not.toHaveClass('is-tight-page');
  });

  it('applies tight page density on list hubs', () => {
    for (const path of ['/diagrams', '/videos', '/names', '/seo', '/organizations']) {
      cleanup();
      renderLayout(path);
      const content = document.querySelector('.content-area');
      expect(content).toHaveClass('is-tight-page');
      expect(content).not.toHaveClass('is-board-page');
    }
  });

  it('applies tight page density on Analytics, Metrics and Users', () => {
    authState.isAdmin = true;
    for (const path of ['/analytics', '/metrics', '/admin/users']) {
      cleanup();
      renderLayout(path);
      const content = document.querySelector('.content-area');
      expect(content).toHaveClass('is-tight-page');
      expect(content).not.toHaveClass('is-board-page');
    }
  });
});

describe('Layout phone Navigate', () => {
  it('opens Navigate from Menu, navigates and closes it', async () => {
    const user = userEvent.setup();
    media.mobile = true;
    renderLayout('/board');
    expect(screen.queryByRole('navigation', { name: 'Main navigation' })).toBeNull();

    const menu = screen.getByRole('button', { name: 'Open menu' });
    await user.click(menu);
    const dialog = screen.getByRole('dialog', { name: 'Navigate' });
    expect(dialog).toHaveAttribute('open');
    expect(within(dialog).getByRole('group', { name: 'Make' })).toBeInTheDocument();
    expect(within(dialog).getByRole('link', { name: 'Skill library' })).toHaveAttribute('href', '/skill-library');

    await user.click(within(dialog).getByRole('link', { name: 'Videos' }));
    expect(screen.getByTestId('outlet-path')).toHaveTextContent('/videos');
    expect(dialog).not.toHaveAttribute('open');
    expect(document.getElementById('app-main')).toHaveFocus();
  });

  it('returns focus to Menu on Escape and on Close menu', async () => {
    const user = userEvent.setup();
    media.mobile = true;
    renderLayout('/board');
    const menu = screen.getByRole('button', { name: 'Open menu' });

    await user.click(menu);
    const dialog = screen.getByRole('dialog', { name: 'Navigate' });
    expect(within(dialog).getByRole('button', { name: 'Close menu' })).toHaveFocus();
    await user.keyboard('{Escape}');
    expect(dialog).not.toHaveAttribute('open');
    expect(menu).toHaveFocus();

    await user.click(menu);
    await user.click(within(dialog).getByRole('button', { name: 'Close menu' }));
    expect(dialog).not.toHaveAttribute('open');
    expect(menu).toHaveFocus();
  });

  it('hides admin destinations from a member in Navigate', async () => {
    const user = userEvent.setup();
    media.mobile = true;
    renderLayout('/board');
    await user.click(screen.getByRole('button', { name: 'Open menu' }));
    const dialog = screen.getByRole('dialog', { name: 'Navigate' });
    for (const label of ADMIN_ONLY) {
      expect(within(dialog).queryByRole('link', { name: label })).not.toBeInTheDocument();
    }
  });
});
