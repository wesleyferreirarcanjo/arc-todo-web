import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BoardMobileShellProvider } from '../context/BoardMobileShellContext';
import type { BoardCycle } from '../types/boardCycle';

const mediaState = vi.hoisted(() => ({ mobile: false, assisted: false as boolean | undefined }));
const createProjectTask = vi.hoisted(() => vi.fn());
const fetchProject = vi.hoisted(() => vi.fn());
vi.mock('../lib/api/projects', () => ({ fetchProject, fetchAssignableUsers: async () => [] }));
const fetchAllTasks = vi.hoisted(() => vi.fn(async () => []));
const fetchQaQueue = vi.hoisted(() =>
  vi.fn(async () => ({ projectId: null, organizationId: null, items: [] })),
);
const fetchCurrentBoardCycle = vi.hoisted(() => vi.fn());
const fetchBoardCycleHistory = vi.hoisted(() =>
  vi.fn(async () => ({ cycles: [] })),
);

vi.mock('../hooks/useMediaQuery', () => ({
  BOARD_MOBILE_QUERY: '(max-width: 1023px)',
  SHELL_MOBILE_QUERY: '(max-width: 1023px)',
  useMediaQuery: () => mediaState.mobile,
}));

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({
    user: { id: 'user-1', username: 'wesley', isAdmin: true },
    isAuthenticated: true,
    isAdmin: true,
    logout: vi.fn(),
  }),
}));

vi.mock('../context/WorkspaceContext', () => ({
  useWorkspace: () => ({
    organizations: [
      {
        id: 'org-1',
        name: 'Personal',
        slug: 'personal',
        color: '#4862ce',
        createdAt: '2026-08-01T00:00:00.000Z',
        updatedAt: '2026-08-01T00:00:00.000Z',
      },
    ],
    projects: [
      {
        id: 'proj-1',
        organizationId: 'org-1',
        name: 'arc-todo',
        assistedEnabled: mediaState.assisted,
        description: null,
        color: '#4862ce',
        createdAt: '2026-08-01T00:00:00.000Z',
        updatedAt: '2026-08-01T00:00:00.000Z',
      },
    ],
    refreshProjects: vi.fn(async () => undefined),
    loadingOrganizations: false,
    loadingProjects: false,
  }),
}));

vi.mock('../lib/api/todos', () => ({
  fetchAllTasks,
  resolveTaskByIdentifier: vi.fn(),
  createProjectTask,
  deleteProjectTask: vi.fn(),
  updateProjectTask: vi.fn(),
}));

vi.mock('../lib/api/qaQueue', () => ({
  fetchQaQueue,
  addQaQueueItems: vi.fn(),
  removeQaQueueItem: vi.fn(),
  reorderQaQueue: vi.fn(),
  clearQaQueue: vi.fn(),
}));

vi.mock('../lib/api/boardCycles', () => ({
  fetchCurrentBoardCycle,
  fetchBoardCycleHistory,
  advanceBoardCycle: vi.fn(),
}));

vi.mock('../components/QuickTaskCreate', () => ({
  QuickTaskCreate: () => <button type="button">New task</button>,
}));

vi.mock('../components/TaskImportExportMenu', () => ({
  TaskImportExportMenu: () => <button type="button">Import / Export</button>,
}));

vi.mock('../components/UnifiedTaskBoard', () => ({
  UnifiedTaskBoard: () => <div data-testid="unified-board" />,
}));

vi.mock('../components/TaskBoard', () => ({
  TaskBoard: () => <div data-testid="task-board" />,
}));

import { AllTasksBoardPage } from './AllTasksBoardPage';

const cycle: BoardCycle = {
  id: 'cycle-active',
  organizationId: 'org-1',
  projectId: 'proj-1',
  startDate: '2026-08-10',
  endDate: '2026-08-16',
  status: 'active',
  closedAt: null,
  createdAt: '2026-08-10T00:00:00.000Z',
  updatedAt: '2026-08-10T00:00:00.000Z',
};

function renderBoard(path = '/board') {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <BoardMobileShellProvider>
        <Routes>
          <Route path="/board" element={<AllTasksBoardPage />} />
        </Routes>
      </BoardMobileShellProvider>
    </MemoryRouter>,
  );
}

describe('AllTasksBoardPage chrome', () => {
  beforeEach(() => {
    localStorage.clear();
    mediaState.mobile = false;
    mediaState.assisted = false;
    createProjectTask.mockReset();
    fetchProject.mockReset();
    fetchAllTasks.mockResolvedValue([]);
    fetchQaQueue.mockResolvedValue({
      projectId: null,
      organizationId: null,
      items: [],
    });
    fetchCurrentBoardCycle.mockResolvedValue({
      cycle,
      tasks: [],
      autoClosesOn: '2026-08-16',
    });
    fetchBoardCycleHistory.mockResolvedValue({ cycles: [] });
  });

  afterEach(() => {
    cleanup();
  });

  it('uses the focused workspace project for column names even when the cycle is empty', async () => {
    mediaState.assisted = true;
    renderBoard('/board?organizationId=org-1&projectId=proj-1');
    await userEvent.click(await screen.findByRole('button', { name: 'Assisted view' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Filters' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Columns' }));
    expect(await screen.findByText('Verification')).toBeVisible();
    expect(screen.getByText('Human Review')).toBeVisible();
    expect(screen.queryByText('Dev Test')).toBeNull();
  });

  it('uses a scoped fallback on mobile and waits for Save task before creating the example', async () => {
    mediaState.assisted = undefined;
    mediaState.mobile = true;
    fetchProject.mockResolvedValue({ id: 'proj-1', organizationId: 'org-1', name: 'Sample', assistedEnabled: true });
    renderBoard('/board?organizationId=org-1&projectId=proj-1');
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Assisted view' }));
    expect(fetchProject).toHaveBeenCalledExactlyOnceWith('org-1', 'proj-1');
    await user.click(await screen.findByRole('button', { name: 'Create example' }));
    expect(screen.getByDisplayValue('Example: review a saved draft')).toBeVisible();
    expect(screen.getByDisplayValue(/Save a draft and reopen/)).toBeVisible();
    expect(createProjectTask).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Save task' }));
    expect(createProjectTask).toHaveBeenCalledExactlyOnceWith('org-1', 'proj-1', expect.objectContaining({
      status: 'qa_test', testDescription: expect.stringContaining('The draft should stay private.'),
    }));
    await user.click(await screen.findByRole('button', { name: 'Classic view' }));
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Create example' })).toBeNull());
  });

  it('keeps chips and a closed Filters button on one desktop toolbar, without cycle chrome', async () => {
    renderBoard();

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'All tasks' })).toBeInTheDocument();
    });

    const toolbar = document.querySelector('.board-chrome-toolbar');
    expect(toolbar).toBeInTheDocument();
    const actions = document.querySelector('.board-chrome-actions');
    const tabs = document.querySelector('.board-chrome-toolbar .board-quick-filters');
    expect(actions).toBeInTheDocument();
    expect(tabs).toBeInTheDocument();
    expect(actions).toContainElement(screen.getByRole('button', { name: 'Filters' }));
    expect(actions).toContainElement(screen.getByRole('link', { name: 'QA extension' }));
    expect(screen.getByRole('button', { name: 'Filters' }).nextElementSibling).toBe(
      screen.getByRole('link', { name: 'QA extension' }),
    );
    expect(tabs).toContainElement(screen.getByRole('button', { name: 'All' }));
    expect(tabs).toContainElement(screen.getByRole('button', { name: 'My Tasks' }));
    expect(tabs).toContainElement(screen.getByRole('button', { name: 'Due Today' }));
    expect(tabs).toContainElement(screen.getByRole('button', { name: 'Overdue' }));
    expect(actions).not.toContainElement(screen.getByRole('button', { name: 'All' }));

    expect(screen.getByRole('button', { name: 'Filters' })).toHaveAttribute(
      'aria-expanded',
      'false',
    );
    expect(document.querySelector('details.board-filters-disclosure')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Filter tasks by title or ID')).not.toBeInTheDocument();
    const header = document.querySelector('.page-header');
    expect(header).toContainElement(screen.getByRole('radio', { name: 'Board' }));
    expect(header).toContainElement(screen.getByRole('button', { name: 'New task' }));
    expect(screen.getByText('0 open tasks in 0 projects')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Weekly cycle' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Sprint history' })).not.toBeInTheDocument();
  });

  it('keeps chips on the tabbed board and shows Filters beside the view toggle row', async () => {
    mediaState.mobile = true;
    renderBoard();

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'All tasks' })).toBeInTheDocument();
    });

    const toolbar = document.querySelector('.board-chrome-toolbar');
    const tabs = document.querySelector('.board-chrome-toolbar .board-quick-filters');
    const actions = document.querySelector('.board-chrome-actions');
    expect(toolbar).toContainElement(screen.getByRole('button', { name: 'All' }));
    expect(tabs).toContainElement(screen.getByRole('button', { name: 'All' }));
    expect(actions).toBeInTheDocument();
    expect(actions).toContainElement(screen.getByRole('link', { name: 'QA extension' }));
    expect(actions).toContainElement(screen.getByRole('button', { name: 'Filters' }));
    expect(screen.getByRole('radio', { name: 'Board' })).toBeChecked();
    expect(screen.queryByRole('button', { name: 'New task' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Weekly cycle' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Sprint history' })).not.toBeInTheDocument();
  });

  it('puts Weekly cycle and Sprint history on the same toolbar when a project is focused', async () => {
    const user = userEvent.setup();
    renderBoard('/board?organizationId=org-1&projectId=proj-1');

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Weekly cycle' })).toBeInTheDocument();
    });

    expect(screen.queryByRole('button', { name: 'Assisted view' })).toBeNull();
    expect(fetchProject).not.toHaveBeenCalled();
    const toolbar = document.querySelector('.board-chrome-toolbar');
    const actions = document.querySelector('.board-chrome-actions');
    const tabs = document.querySelector('.board-chrome-toolbar .board-quick-filters');
    expect(toolbar).toContainElement(screen.getByRole('button', { name: 'All' }));
    expect(actions).toBeInTheDocument();
    expect(tabs).toContainElement(screen.getByRole('button', { name: 'All' }));
    expect(actions).toContainElement(screen.getByRole('button', { name: 'Filters' }));
    expect(actions).toContainElement(screen.getByRole('link', { name: 'QA extension' }));
    expect(screen.getByRole('button', { name: 'Filters' }).nextElementSibling).toBe(
      screen.getByRole('link', { name: 'QA extension' }),
    );
    expect(actions).toContainElement(screen.getByRole('button', { name: 'Weekly cycle' }));
    expect(actions).toContainElement(screen.getByRole('button', { name: 'Sprint history' }));
    expect(tabs).not.toContainElement(screen.getByRole('button', { name: 'Filters' }));

    expect(screen.getByRole('button', { name: 'Weekly cycle' })).toHaveAttribute(
      'aria-expanded',
      'false',
    );
    expect(screen.getByRole('button', { name: 'Sprint history' })).toHaveAttribute(
      'aria-expanded',
      'false',
    );
    expect(screen.queryByRole('heading', { name: 'Weekly cycle' })).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Close early and start next week' }),
    ).not.toBeInTheDocument();
    expect(screen.queryByText(/No closed cycles yet/i)).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Sprint history' }));
    expect(screen.getByRole('button', { name: 'Sprint history' })).toHaveAttribute(
      'aria-expanded',
      'true',
    );
    await waitFor(() => {
      expect(screen.getByText(/No closed cycles yet/i)).toBeInTheDocument();
    });
  });

  it('puts the QA extension count immediately after Filters', async () => {
    fetchQaQueue.mockResolvedValue({
      projectId: 'proj-1',
      organizationId: 'org-1',
      items: [
        {
          id: 'q1',
          taskId: 't1',
          position: 0,
          displayId: '#arc-1',
          title: 'Queued',
          status: 'qa_test',
        },
        {
          id: 'q2',
          taskId: 't2',
          position: 1,
          displayId: '#arc-2',
          title: 'Queued two',
          status: 'todo',
        },
      ],
    });
    renderBoard();

    await waitFor(() => {
      expect(screen.getByRole('link', { name: 'QA extension, 2 cards' })).toBeInTheDocument();
    });
    const actions = document.querySelector('.board-chrome-actions');
    const qa = screen.getByRole('link', { name: 'QA extension, 2 cards' });
    expect(actions).toContainElement(screen.getByRole('button', { name: 'Filters' }));
    expect(actions).toContainElement(qa);
    expect(screen.getByRole('button', { name: 'Filters' }).nextElementSibling).toBe(qa);
    expect(qa).toHaveTextContent('2');
    expect(qa).toHaveAttribute('href', '/download');
    expect(qa).not.toHaveAttribute('aria-expanded');
    expect(qa).not.toHaveAttribute('aria-controls');
    expect(document.getElementById('board-qa-queue-panel')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Add all parents' })).not.toBeInTheDocument();
  });

  it('does not reveal a QA extension board panel', async () => {
    fetchQaQueue.mockResolvedValue({
      projectId: 'proj-1',
      organizationId: 'org-1',
      items: [
        {
          id: 'q1',
          taskId: '11111111-1111-1111-1111-111111111111',
          position: 0,
          displayId: '#arc-1',
          title: 'Queued',
          status: 'qa_test',
        },
      ],
    });
    renderBoard();

    const qa = await screen.findByRole('link', { name: 'QA extension, 1 card' });
    expect(qa).toHaveAttribute('href', '/download');
    expect(qa).not.toHaveAttribute('aria-expanded');
    expect(document.getElementById('board-qa-queue-panel')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Add all parents' })).not.toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'QA extension' })).not.toBeInTheDocument();
    expect(document.querySelector('.has-qa-extension')).not.toBeInTheDocument();
  });
});
