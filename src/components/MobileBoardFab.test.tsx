import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useNavigate } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { getVisibleStatusColumns } from '../lib/tasks/taskStatus';
import type { BoardMobileStatusTabs, MobileShellModeTabs } from '../context/BoardMobileShellContext';

const leftoverStatusTabs: BoardMobileStatusTabs = {
  columns: getVisibleStatusColumns([]),
  activeStatus: 'todo',
  counts: { todo: 2 },
  onChange: () => {},
};

const leftoverModeTabs: MobileShellModeTabs = {
  items: [
    { id: 'explore', label: 'Explore' },
    { id: 'shortlist', label: 'Shortlist', count: 2 },
    { id: 'decision', label: 'Decision' },
  ],
  activeId: 'explore',
  onChange: () => {},
  ariaLabel: 'Name session modes',
};

const shellState = vi.hoisted(() => ({
  statusTabs: null as BoardMobileStatusTabs | null,
  modeTabs: null as MobileShellModeTabs | null,
  isAdmin: false,
}));

vi.mock('../hooks/useMediaQuery', () => ({
  SHELL_MOBILE_QUERY: '(max-width: 1023px)',
  useMediaQuery: () => true,
}));

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({
    logout: vi.fn(),
    isAdmin: shellState.isAdmin,
    user: null,
    isAuthenticated: true,
  }),
}));

vi.mock('../context/ChatContext', () => ({
  useChat: () => ({ setChatOpen: vi.fn() }),
}));

vi.mock('../context/ThemeContext', () => ({
  useTheme: () => ({ theme: 'dark', toggleTheme: vi.fn() }),
}));

vi.mock('../context/BoardMobileShellContext', () => ({
  useBoardMobileShell: () => ({
    actions: null,
    statusTabs: shellState.statusTabs,
    modeTabs: shellState.modeTabs,
  }),
}));

vi.mock('../hooks/usePwaInstall', () => ({
  usePwaInstall: () => ({
    canInstall: false,
    install: vi.fn(),
    isIos: false,
    isStandalone: true,
  }),
}));

vi.mock('../hooks/usePushNotifications', () => ({
  usePushNotifications: () => ({
    optedIn: false,
    enable: vi.fn(),
    disable: vi.fn(),
    loading: false,
  }),
}));

import { MobileBoardFab } from './MobileBoardFab';

afterEach(() => {
  shellState.statusTabs = null;
  shellState.modeTabs = null;
  shellState.isAdmin = false;
  cleanup();
});

describe('MobileBoardFab logout order', () => {
  it('puts Logout first in the dial DOM so column-reverse paints it last', async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={['/board']}>
        <MobileBoardFab />
      </MemoryRouter>,
    );

    await user.click(screen.getByRole('button', { name: 'Open actions' }));

    const items = screen.getAllByRole('menuitem');
    expect(items[0]).toHaveAttribute('aria-label', 'Logout');
    expect(items[items.length - 1]).not.toHaveAttribute('aria-label', 'Logout');
  });
});

describe('MobileBoardFab Navigate labels', () => {
  it('pins All tasks on the main dial and groups Navigate', async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={['/organizations']}>
        <Routes>
          <Route path="/organizations" element={<div>Organizations page</div>} />
          <Route path="/board" element={<div>All tasks page</div>} />
        </Routes>
        <MobileBoardFab />
      </MemoryRouter>,
    );

    await user.click(screen.getByRole('button', { name: 'Open actions' }));
    const main = screen.getAllByRole('menuitem');
    expect(main[0]).toHaveAttribute('aria-label', 'Logout');
    expect(main[1]).toHaveAttribute('aria-label', 'All tasks');

    await user.click(screen.getByRole('menuitem', { name: 'All tasks' }));
    expect(screen.getByText('All tasks page')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Open actions' }));
    await user.click(screen.getByRole('menuitem', { name: 'Navigate' }));
    expect(screen.getAllByRole('menuitem').map((item) => item.textContent?.trim())).toEqual([
      'Back',
      'Ideas',
      'Organizations',
      'News',
      'Make',
      'Devices',
    ]);
    expect(screen.queryByRole('menuitem', { name: 'Operate' })).not.toBeInTheDocument();

    await user.click(screen.getByRole('menuitem', { name: 'Make' }));
    expect(screen.getAllByRole('menuitem').map((item) => item.textContent?.trim())).toEqual([
      'Back',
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
    ]);

    await user.click(screen.getByRole('menuitem', { name: 'Back' }));
    await user.click(screen.getByRole('menuitem', { name: 'Devices' }));
    expect(screen.getAllByRole('menuitem').map((item) => item.textContent?.trim())).toEqual([
      'Back',
      'Computer chats',
      'Devices',
      'Download',
    ]);
  });

  it('shows Operate for an administrator and hides Machines', async () => {
    shellState.isAdmin = true;
    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={['/board']}>
        <MobileBoardFab />
      </MemoryRouter>,
    );

    await user.click(screen.getByRole('button', { name: 'Open actions' }));
    await user.click(screen.getByRole('menuitem', { name: 'Navigate' }));
    expect(screen.getAllByRole('menuitem').map((item) => item.textContent?.trim())).toEqual([
      'Back',
      'Goals',
      'Ideas',
      'Organizations',
      'News',
      'Make',
      'Devices',
      'Operate',
    ]);

    await user.click(screen.getByRole('menuitem', { name: 'Devices' }));
    expect(screen.getAllByRole('menuitem').map((item) => item.textContent?.trim())).toEqual([
      'Back',
      'Computer chats',
      'Devices',
      'Download',
    ]);

    await user.click(screen.getByRole('menuitem', { name: 'Back' }));
    await user.click(screen.getByRole('menuitem', { name: 'Operate' }));
    expect(screen.getAllByRole('menuitem').map((item) => item.textContent?.trim())).toEqual([
      'Back',
      'Analytics',
      'Metrics',
      'Cloud',
      'Logs',
      'Users',
    ]);
  });
});

function FabWithNavigateButton() {
  const navigate = useNavigate();
  return (
    <>
      <button type="button" onClick={() => navigate('/organizations')}>
        go organizations
      </button>
      <MobileBoardFab />
    </>
  );
}

describe('MobileBoardFab route change', () => {
  it('closes the open dial when the path changes', async () => {
    const user = userEvent.setup();
    const { container } = render(
      <MemoryRouter initialEntries={['/organizations/org-1/projects/proj-1']}>
        <FabWithNavigateButton />
      </MemoryRouter>,
    );
    const ui = within(container);

    await user.click(ui.getByRole('button', { name: 'Open actions' }));
    expect(
      ui.getByRole('button', { name: 'Close actions' }),
    ).toBeInTheDocument();

    await user.click(ui.getByRole('button', { name: 'go organizations' }));

    expect(
      ui.getByRole('button', { name: 'Open actions' }),
    ).toBeInTheDocument();
    expect(ui.queryByRole('menuitem')).not.toBeInTheDocument();
  });
});

describe('MobileBoardFab Navigate from All tasks', () => {
  it('shows Diagrams and hides leftover status tabs on the same click', async () => {
    shellState.statusTabs = leftoverStatusTabs;
    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={['/board']}>
        <Routes>
          <Route path="/board" element={<div>All tasks page</div>} />
          <Route path="/diagrams" element={<div>Diagrams page</div>} />
        </Routes>
        <MobileBoardFab />
      </MemoryRouter>,
    );

    expect(screen.getByText('All tasks page')).toBeInTheDocument();
    expect(screen.getByRole('tablist', { name: 'Task status' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Open actions' }));
    await user.click(screen.getByRole('menuitem', { name: 'Navigate' }));
    await user.click(screen.getByRole('menuitem', { name: 'Make' }));
    await user.click(screen.getByRole('menuitem', { name: 'Diagrams' }));

    expect(screen.getByText('Diagrams page')).toBeInTheDocument();
    expect(screen.queryByText('All tasks page')).not.toBeInTheDocument();
    expect(
      screen.queryByRole('tablist', { name: 'Task status' }),
    ).not.toBeInTheDocument();
  });

  it('keeps All tasks visible when All tasks is chosen again', async () => {
    shellState.statusTabs = leftoverStatusTabs;
    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={['/board']}>
        <Routes>
          <Route path="/board" element={<div>All tasks page</div>} />
        </Routes>
        <MobileBoardFab />
      </MemoryRouter>,
    );

    await user.click(screen.getByRole('button', { name: 'Open actions' }));
    await user.click(screen.getByRole('menuitem', { name: 'All tasks' }));

    expect(screen.getByText('All tasks page')).toBeInTheDocument();
    expect(screen.getByRole('tablist', { name: 'Task status' })).toBeInTheDocument();
  });
});

describe('MobileBoardFab Names session bar', () => {
  it('keeps board status icon tabs and hides leftover Names modes on All tasks', () => {
    shellState.statusTabs = leftoverStatusTabs;
    shellState.modeTabs = leftoverModeTabs;
    render(
      <MemoryRouter initialEntries={['/board']}>
        <MobileBoardFab />
      </MemoryRouter>,
    );

    expect(screen.getByRole('tablist', { name: 'Task status' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Explore' })).not.toBeInTheDocument();
    expect(
      screen.queryByRole('navigation', { name: 'Name session modes' }),
    ).not.toBeInTheDocument();
  });

  it('shows Names mode tabs and hides leftover status tabs on a session', async () => {
    const onChange = vi.fn();
    shellState.statusTabs = leftoverStatusTabs;
    shellState.modeTabs = { ...leftoverModeTabs, onChange };
    const user = userEvent.setup();
    render(
      <MemoryRouter
        initialEntries={['/names/sess-1']}
      >
        <Routes>
          <Route
            path="/names/:sessionId"
            element={<div>Session page</div>}
          />
        </Routes>
        <MobileBoardFab />
      </MemoryRouter>,
    );

    expect(screen.getByText('Session page')).toBeInTheDocument();
    expect(
      screen.queryByRole('tablist', { name: 'Task status' }),
    ).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Explore' })).toHaveAttribute(
      'aria-current',
      'true',
    );
    await user.click(screen.getByRole('button', { name: /Shortlist/ }));
    expect(onChange).toHaveBeenCalledWith('shortlist');
    expect(screen.getByText('Session page')).toBeInTheDocument();
  });
});
