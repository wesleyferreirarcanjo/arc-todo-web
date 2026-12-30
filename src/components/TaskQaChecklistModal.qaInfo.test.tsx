import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import type { Task } from '../types/todo';

vi.mock('../lib/api/todos', () => ({
  fetchTaskEvidence: vi.fn(async () => []),
  fetchTaskLogs: vi.fn(async () => []),
  downloadTaskEvidence: vi.fn(),
  downloadTaskLog: vi.fn(),
  uploadTaskEvidence: vi.fn(),
  updateProjectTask: vi.fn(),
  createProjectTask: vi.fn(),
}));

vi.mock('../lib/api/qaInfo', () => ({
  fetchProjectQaInfo: vi.fn(async () => ({
    id: null,
    projectId: 'proj-1',
    environments: [],
    users: [],
    notes: null,
    updatedById: null,
    createdAt: null,
    updatedAt: null,
  })),
  updateProjectQaInfo: vi.fn(),
}));

import { TaskQaChecklistModal } from './TaskQaChecklistModal';
import { VerificationBoards } from './BoardVerification';
import { approvedPage, stepPage } from '../lib/tasks/assisted';

const task: Task = {
  id: '11111111-1111-1111-1111-111111111111',
  title: 'Parent with checklist QA info',
  description: '## Overview\nChecklist QA info parent.',
  businessDescription: '## Overview\nChecklist QA info parent.',
  planCodeDescription: null,
  testDescription: '## O que verificar\n- [ ] First check',
  status: 'qa_test',
  criticity: 'medium',
  dueDate: null,
  projectId: 'proj-1',
  taskNumber: 646,
  displayId: '#arc-646',
  category: 'coding',
  metadata: {},
  qaChecklistState: {
    checkedItemIds: [],
    buggedItemIds: [],
    buggedItemNotes: {},
    improvementTasks: [],
    improvementItemTasks: {},
  },
  qaChecklistProgress: { done: 0, total: 1 },
  createdAt: '2026-08-01T00:00:00.000Z',
  updatedAt: '2026-08-01T00:00:00.000Z',
};

function renderModal(open = true) {
  return render(
    <MemoryRouter>
      <TaskQaChecklistModal
        open={open}
        onClose={() => {}}
        task={task}
        organizationId="org-1"
        projectId="proj-1"
      />
    </MemoryRouter>,
  );
}

describe('TaskQaChecklistModal QA info', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    cleanup();
  });

  it('names the open checklist with the task title', () => {
    renderModal();

    expect(
      screen.getByRole('dialog', { name: 'Parent with checklist QA info' }),
    ).toBeTruthy();
    expect(
      screen.getByRole('heading', { name: 'Parent with checklist QA info' }),
    ).toBeTruthy();
    expect(screen.getByText('#arc-646')).toBeTruthy();
    expect(screen.getByText('Checklist de QA')).toBeTruthy();
  });

  it('shows the original step and its expected result with a deliberate page link', async () => {
    const testDescription = '[Abrir a Inbox](https://qa.example.test/inbox)\nPrepare a sessão.\n\n## O que verificar\n' +
      '- [ ] **Prioridade visual** — Ao abrir a lista, qual conversa você atenderia primeiro? Esperado: você consegue apontar a conversa e explicar qual sinal visual ajudou na escolha.\n' +
      '- [ ] Open https://qa.example.test/team?id=2#top → Team visible';
    render(<MemoryRouter>
      <VerificationBoards.Provider value={{ 'proj-1': { manualView: true, assistedOrg: 'org-1' } }}>
        <TaskQaChecklistModal open onClose={() => {}} task={{ ...task, testDescription }}
          organizationId="org-1" projectId="proj-1" />
      </VerificationBoards.Provider>
    </MemoryRouter>);
    const links = await screen.findAllByRole('link', { name: 'Open page · qa.example.test' });
    expect(links.map(link => link.getAttribute('href'))).toEqual([
      'https://qa.example.test/inbox', 'https://qa.example.test/team?id=2#top',
    ]);
    expect(links[0]).toHaveAttribute('rel', 'noopener noreferrer');
    expect(screen.getByText(/1. Prioridade visual/)).toBeVisible();
    expect(screen.getByText(/Expected · você consegue/)).toBeVisible();
    expect(screen.getByText('Expected · Team visible')).toBeVisible();
    expect(screen.getAllByText('Pending')).toHaveLength(2);
  });

  it('never guesses a destination or falls back past an unsafe step', () => {
    const description = '## Onde testar\nhttps://qa.example.test/inbox\n## O que verificar\n- Open';
    const page = stepPage('Open', description);
    expect(page?.pathname).toBe('/inbox');
    expect(approvedPage(page)).toBeNull();
    expect(approvedPage(page, ['https://other.test'])).toBeNull();
    expect(approvedPage(page, ['https://qa.example.test/stage'])).toEqual(page);
    expect(stepPage('Open https://qa.example.test/inbox. Expected: List loads', description)?.pathname).toBe('/inbox');
    expect(stepPage('[Open](https://qa.example.test/a.)', description)?.pathname).toBe('/a.');
    for (const step of ['https://a.test https://b.test', 'http://a.test', 'https://user@a.test',
      'javascript:alert(1)', 'https://a.test/%0A', 'https://a.test/\\bad', 'https://', 'https://a.test/%zz']) {
      expect(stepPage(step, description)).toBeNull();
    }
  });

  it('starts closed, toggles the compact editor, and resets when the window closes', async () => {
    const user = userEvent.setup();
    const view = renderModal();

    expect(screen.getByRole('link', { name: 'Open full page' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'QA info' })).toHaveAttribute(
      'aria-expanded',
      'false',
    );
    expect(screen.queryByRole('heading', { name: 'Environments' })).toBeNull();
    expect(screen.getByText('First check')).toBeTruthy();

    await user.click(screen.getByRole('button', { name: 'QA info' }));
    expect(screen.getByRole('heading', { name: 'Environments' })).toBeTruthy();
    expect(screen.getAllByText(/Saved for this whole project/)).toHaveLength(1);

    await user.click(screen.getByRole('button', { name: 'QA info' }));
    expect(screen.queryByRole('heading', { name: 'Environments' })).toBeNull();
    expect(screen.getByRole('link', { name: 'Open full page' })).toBeTruthy();

    await user.click(screen.getByRole('button', { name: 'QA info' }));
    expect(screen.getByRole('heading', { name: 'Environments' })).toBeTruthy();

    view.rerender(
      <MemoryRouter>
        <TaskQaChecklistModal
          open={false}
          onClose={() => {}}
          task={task}
          organizationId="org-1"
          projectId="proj-1"
        />
      </MemoryRouter>,
    );
    view.rerender(
      <MemoryRouter>
        <TaskQaChecklistModal
          open
          onClose={() => {}}
          task={task}
          organizationId="org-1"
          projectId="proj-1"
        />
      </MemoryRouter>,
    );

    expect(screen.getByRole('button', { name: 'QA info' })).toHaveAttribute(
      'aria-expanded',
      'false',
    );
    expect(screen.queryByRole('heading', { name: 'Environments' })).toBeNull();
  });
});
