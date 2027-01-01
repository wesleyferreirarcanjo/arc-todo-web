import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { readAppCss } from '../test/readAppCss';
import type { AnalyticsSummary } from '../types/analytics';

const fetchAnalyticsSummary = vi.hoisted(() => vi.fn());
const fetchAnalyticsBugFlags = vi.hoisted(() => vi.fn());
const fetchOrganizations = vi.hoisted(() => vi.fn());
const fetchProjects = vi.hoisted(() => vi.fn());

vi.mock('../lib/api/analytics', async () => {
  const actual = await vi.importActual<typeof import('../lib/api/analytics')>(
    '../lib/api/analytics',
  );
  return {
    ...actual,
    fetchAnalyticsSummary,
    fetchAnalyticsBugFlags,
  };
});

vi.mock('../lib/api/organizations', () => ({
  fetchOrganizations,
}));

vi.mock('../lib/api/projects', () => ({
  fetchProjects,
}));

vi.mock('recharts', async () => {
  const actual = await vi.importActual<typeof import('recharts')>('recharts');
  return {
    ...actual,
    ResponsiveContainer: ({ children }: { children: React.ReactNode }) => (
      <div style={{ width: 800, height: 248 }}>{children}</div>
    ),
  };
});

import { AnalyticsPage } from './AnalyticsPage';

const emptyDwell = { averageMs: null, sampleSize: 0 };

const summary: AnalyticsSummary = {
  period: {
    key: '30d',
    label: 'Last 30 days',
    from: '2026-07-26',
    to: '2026-08-25',
    previousLabel: 'Previous period (26 Jun 2026 – 25 Jul 2026)',
    compareFrom: '2026-06-26',
    compareTo: '2026-07-25',
  },
  growth: {
    tasksCreated: { current: 15, previous: 10, delta: 5, percent: 50 },
    tasksCompleted: { current: 8, previous: 4, delta: 4, percent: 100 },
    moves: { current: 40, previous: 40, delta: 0, percent: 0 },
    bugReports: { current: 2, previous: 5, delta: -3, percent: -60 },
  },
  tasksCreated: 15,
  tasksCompleted: 8,
  activeCount: 8,
  archivedCount: 1,
  byStatus: { todo: 3, in_progress: 2, dev_test: 1, qa_test: 1, done: 1 },
  openBugs: 2,
  bugReports: 2,
  moves: 40,
  averageMsToDone: 4 * 24 * 60 * 60 * 1000,
  sampleSize: 3,
  completionTimestampSource: 'cycle',
  averageMsToSolveBug: null,
  sampleSizeBugSolves: 0,
  averageMsInDevTest: 8 * 60 * 60 * 1000,
  sampleSizeDevTestDwells: 2,
  averageMsInQaTest: null,
  sampleSizeQaTestDwells: 0,
  testDurationSource: 'activity',
  dwellByStatus: {
    todo: { averageMs: 2 * 24 * 60 * 60 * 1000, sampleSize: 4 },
    in_progress: emptyDwell,
    dev_test: emptyDwell,
    qa_test: emptyDwell,
    done: emptyDwell,
  },
  longestStay: {
    status: 'todo',
    label: 'To Do',
    averageMs: 2 * 24 * 60 * 60 * 1000,
    sampleSize: 4,
  },
  checklistTasks: 5,
  checklistItemsTotal: 20,
  checklistItemsChecked: 12,
  checklistCompleteTasks: 2,
  checklistOpenBugs: 1,
  byPerson: [
    {
      userId: 'u1',
      username: 'wesley',
      tasksCreated: 4,
      tasksCompleted: 2,
      moves: 10,
      openBugs: 1,
      averageMsToDone: 4 * 24 * 60 * 60 * 1000,
      sampleSizeToDone: 2,
      averageMsInTest: null,
      sampleSizeTestDwells: 0,
    },
  ],
  lastInteractions: [
    {
      userId: 'u1',
      username: 'wesley',
      lastInteractedAt: '2026-08-27T10:00:00.000Z',
      action: 'task.status_changed',
      summary: 'Moved task "Navigate" from todo to in_progress',
      tasksLast24h: 3,
      checklistLast24h: 5,
      bugsLast24h: 1,
      tasksLast7d: 12,
      checklistLast7d: 20,
      bugsLast7d: 4,
    },
    {
      userId: 'u2',
      username: 'arthura',
      lastInteractedAt: null,
      action: null,
      summary: null,
      tasksLast24h: 0,
      checklistLast24h: 0,
      bugsLast24h: 0,
      tasksLast7d: 0,
      checklistLast7d: 0,
      bugsLast7d: 0,
    },
  ],
  trend: {
    granularity: 'day',
    buckets: [
      { date: '2026-07-26', tasksCreated: 1, tasksCompleted: 0, moves: 2, bugReports: 0 },
      { date: '2026-07-27', tasksCreated: 0, tasksCompleted: 1, moves: 1, bugReports: 1 },
    ],
  },
};

describe('AnalyticsPage copy', () => {
  afterEach(() => {
    cleanup();
  });

  it('names the window clock versus the board-now clock', async () => {
    fetchOrganizations.mockResolvedValue([]);
    fetchProjects.mockResolvedValue([]);
    fetchAnalyticsSummary.mockResolvedValue(summary);
    fetchAnalyticsBugFlags.mockResolvedValue({
      items: [
        {
          id: 'f1',
          taskId: 't1',
          displayId: '#arc-296',
          title: 'Corrigir Navigate a partir de All tasks (tela não carrega)',
          primary: 'REAL_DEFECT',
          secondary: ['regression', 'not_deployed'],
          motivo: 'URL goes to /diagrams but the screen stays on All tasks',
          evidence: 'image.png',
          taskScore: 7,
          flagScore: 9,
          createdAt: '2026-08-18T16:08:00.000Z',
          createdById: 'u1',
        },
      ],
    });

    render(
      <MemoryRouter initialEntries={['/analytics']}>
        <AnalyticsPage />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'New tasks' })).toBeInTheDocument();
    });

    expect(screen.getAllByText('In this window').length).toBeGreaterThan(1);
    expect(screen.getByRole('heading', { name: 'Column moves' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Tasks completed' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Bugs flagged' })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'Completed' })).toBeInTheDocument();
    expect(screen.getByText('5 more +50%')).toBeInTheDocument();
    expect(screen.getByText('3 fewer −60%')).toBeInTheDocument();
    expect(screen.queryByText(/good|bad|success|danger/i)).not.toBeInTheDocument();
    expect(document.querySelector('.analytics-delta.is-up')).toBeTruthy();
    expect(document.querySelector('.analytics-delta.is-down')).toBeTruthy();
    expect(document.querySelector('.analytics-delta.is-success')).toBeNull();
    expect(document.querySelector('.analytics-delta.is-danger')).toBeNull();
    expect(
      screen.getByRole('img', { name: '12 of 20 checklist items checked' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'Right now' })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'Open bugs' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Grok bug flags' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Last interaction' })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'What they did' })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'Last 24 hours' })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'Last 7 days' })).toBeInTheDocument();
    expect(screen.getAllByRole('columnheader', { name: 'Tasks' })).toHaveLength(2);
    expect(screen.getAllByRole('columnheader', { name: 'Checklist' })).toHaveLength(2);
    expect(screen.getAllByRole('columnheader', { name: 'Bug flags' })).toHaveLength(2);
    expect(screen.getByText('Never')).toBeInTheDocument();
    const lastTable = screen.getByRole('table', {
      name: /Last recorded interaction/,
    });
    expect(within(lastTable).getByText('3')).toBeInTheDocument();
    expect(within(lastTable).getByText('5')).toBeInTheDocument();
    expect(within(lastTable).getByText('1')).toBeInTheDocument();
    expect(within(lastTable).getByText('12')).toBeInTheDocument();
    expect(within(lastTable).getByText('20')).toBeInTheDocument();
    expect(within(lastTable).getByText('4')).toBeInTheDocument();
    expect(screen.getByText('Moved task "Navigate" from todo to in_progress')).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'When' })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'Motivo' })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'Task score' })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'Flag score' })).toBeInTheDocument();
    expect(screen.getByText('7/10')).toBeInTheDocument();
    expect(screen.getByText('9/10')).toBeInTheDocument();
    expect(screen.getByText('#arc-296')).toBeInTheDocument();
    expect(screen.getByText('REAL_DEFECT')).toBeInTheDocument();
    expect(screen.getByText('regression')).toBeInTheDocument();
    expect(document.querySelector('.analytics-page td[data-label]')).toBeTruthy();
  });

  it('shows a visible loading status with the skeleton', () => {
    fetchOrganizations.mockResolvedValue([]);
    fetchProjects.mockResolvedValue([]);
    fetchAnalyticsSummary.mockReturnValue(new Promise(() => {}));
    fetchAnalyticsBugFlags.mockReturnValue(new Promise(() => {}));

    render(
      <MemoryRouter initialEntries={['/analytics']}>
        <AnalyticsPage />
      </MemoryRouter>,
    );

    const loading = screen.getByText('Loading analytics...');
    expect(loading).toHaveClass('status-message');
    expect(loading).not.toHaveClass('sr-only');
    expect(document.querySelector('.analytics-skeleton')).toBeTruthy();
  });

  it('shows filter-miss status and Clear resets to last 30 days', async () => {
    fetchOrganizations.mockResolvedValue([]);
    fetchProjects.mockResolvedValue([]);
    fetchAnalyticsSummary.mockResolvedValue({
      ...summary,
      byPerson: [],
      lastInteractions: [],
    });
    fetchAnalyticsBugFlags.mockResolvedValue({ items: [] });

    render(
      <MemoryRouter initialEntries={['/analytics?organizationId=org-1&period=7d']}>
        <AnalyticsPage />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'By person' })).toBeInTheDocument();
    });

    const miss = screen.getAllByRole('status');
    expect(miss.some((node) => /0 people match these filters/i.test(node.textContent ?? ''))).toBe(
      true,
    );
    expect(screen.getAllByRole('button', { name: 'Clear' }).length).toBeGreaterThan(0);

    fireEvent.click(screen.getAllByRole('button', { name: 'Clear' })[0]);

    await waitFor(() => {
      const period = screen.getByRole('group', { name: 'Time window' });
      expect(within(period).getByRole('radio', { name: 'Last 30 days' })).toBeChecked();
    });
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    expect(
      screen.getByText(
        'No person activity in this view yet. Assign or move tasks in this window, then people show up here.',
      ),
    ).toBeInTheDocument();
  });

  it('stacks analytics tables as cards only at 1023 and below', () => {
    const css = readAppCss();
    const pageWrap = css.indexOf('.analytics-page .analytics-table-wrap {');
    expect(pageWrap).toBeGreaterThan(-1);
    const pageWrapRule = css.slice(pageWrap, css.indexOf('}', pageWrap) + 1);
    expect(pageWrapRule).toContain('overflow-x: visible');
    expect(pageWrapRule).not.toContain('overflow-x: auto');

    const stackLabel = css.indexOf('.analytics-page .analytics-table td::before {');
    expect(stackLabel).toBeGreaterThan(-1);
    expect(css.slice(stackLabel, css.indexOf('}', stackLabel) + 1)).toContain(
      'content: attr(data-label)',
    );
    const mediaStart = css.lastIndexOf('@media (max-width: 1023px)', stackLabel);
    expect(mediaStart).toBeGreaterThan(-1);
    expect(css.slice(mediaStart, stackLabel)).not.toContain('@media (min-width');

    const mobileWrap = css.lastIndexOf('.analytics-page .analytics-table-wrap {');
    expect(mobileWrap).toBeGreaterThan(pageWrap);
    expect(css.slice(mobileWrap, css.indexOf('}', mobileWrap) + 1)).toContain('overflow-x: auto');
  });

  it('keeps Filters closed with period chips outside the panel', async () => {
    fetchOrganizations.mockResolvedValue([]);
    fetchProjects.mockResolvedValue([]);
    fetchAnalyticsSummary.mockResolvedValue(summary);
    fetchAnalyticsBugFlags.mockResolvedValue({ items: [] });
    const user = userEvent.setup();

    render(
      <MemoryRouter initialEntries={['/analytics']}>
        <AnalyticsPage />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Analytics' })).toBeInTheDocument();
    });

    const filters = screen.getByRole('button', { name: 'Filters' });
    expect(filters).toHaveAttribute('aria-expanded', 'false');
    expect(filters).not.toHaveAttribute('aria-controls');
    expect(screen.queryByRole('region', { name: 'Filters' })).not.toBeInTheDocument();
    expect(screen.queryByText('Organization')).not.toBeInTheDocument();
    expect(screen.queryByText('Project')).not.toBeInTheDocument();
    expect(screen.queryByText('Dates and comparison')).not.toBeInTheDocument();

    const periodGroup = screen.getByRole('group', { name: 'Time window' });
    expect(periodGroup).toContainElement(screen.getByRole('radio', { name: 'Last 7 days' }));
    expect(periodGroup).toContainElement(screen.getByRole('radio', { name: 'Last 30 days' }));
    expect(periodGroup).toContainElement(screen.getByRole('radio', { name: 'Last 90 days' }));
    expect(periodGroup).toContainElement(screen.getByRole('radio', { name: 'All time' }));
    expect(periodGroup).toContainElement(screen.getByRole('radio', { name: 'Custom range' }));
    expect(screen.getByRole('radio', { name: 'Last 30 days' })).toBeChecked();

    const toolbar = document.querySelector('.board-chrome-toolbar');
    expect(toolbar).toContainElement(filters);
    expect(toolbar).toContainElement(periodGroup);

    await user.click(filters);

    expect(filters).toHaveAttribute('aria-expanded', 'true');
    expect(filters).toHaveAttribute('aria-controls', 'board-chrome-panel');
    const panel = screen.getByRole('region', { name: 'Filters' });
    expect(panel).toContainElement(screen.getByText('Organization'));
    expect(panel).toContainElement(screen.getByText('Project'));
    expect(panel).toContainElement(screen.getByText('Dates and comparison'));
    expect(panel).not.toContainElement(screen.getByRole('radio', { name: 'Last 30 days' }));
  });

  it('badges Filters when org, project, or custom dates are active', async () => {
    fetchOrganizations.mockResolvedValue([]);
    fetchProjects.mockResolvedValue([]);
    fetchAnalyticsSummary.mockResolvedValue(summary);
    fetchAnalyticsBugFlags.mockResolvedValue({ items: [] });

    render(
      <MemoryRouter
        initialEntries={[
          '/analytics?organizationId=org-1&projectId=proj-1&period=custom&from=2026-07-01&to=2026-07-31',
        ]}
      >
        <AnalyticsPage />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Filters' })).toBeInTheDocument();
    });

    expect(document.querySelector('.board-chrome-count')).toHaveTextContent('3');
    expect(screen.getByRole('radio', { name: 'Custom range' })).toBeChecked();
    expect(screen.queryByLabelText('From')).not.toBeInTheDocument();
  });
});

describe('AnalyticsPage and goals', () => {
  afterEach(cleanup);

  const goals = {
    oldBoard: false,
    byStage: { backlog: 4, discuss: 1, ready: 2, running: 3, done: 6 },
    needsYou: 2,
    dwell: { notStarted: emptyDwell, running: { averageMs: 3_600_000, sampleSize: 1 }, done: emptyDwell },
    longestStay: { label: 'Running', averageMs: 3_600_000, sampleSize: 1 },
  };

  const show = async (value: AnalyticsSummary) => {
    fetchOrganizations.mockResolvedValue([]);
    fetchProjects.mockResolvedValue([]);
    fetchAnalyticsSummary.mockResolvedValue(value);
    fetchAnalyticsBugFlags.mockResolvedValue({ items: [] });
    render(
      <MemoryRouter initialEntries={['/analytics']}>
        <AnalyticsPage />
      </MemoryRouter>,
    );
    await screen.findByRole('heading', { name: 'Goals by stage' });
  };

  it('shows the five stages and needs you, with no status of the old board', async () => {
    await show({ ...summary, goals });
    const stages = within(screen.getByRole('list', { name: 'Goals in each stage now' })).getAllByRole('listitem');
    expect(stages.map((row) => row.textContent)).toEqual(['Backlog4', 'Discuss1', 'Ready2', 'Running3', 'Done6']);
    expect(screen.getByText('Needs you').parentElement?.textContent).toBe('Needs you2');
    expect(screen.queryByText(/Dev Test|QA Test|To Do/)).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Time in Running' })).toBeInTheDocument();
  });

  it('keeps the two kinds of project apart in one view', async () => {
    await show({ ...summary, goals: { ...goals, oldBoard: true } });
    expect(screen.getByRole('heading', { name: 'Tasks on the old board' })).toBeInTheDocument();
    expect(screen.getByRole('list', { name: 'Tasks in each column now' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Time in Dev Test' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Time in Running' })).toBeInTheDocument();
  });
});
