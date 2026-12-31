import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { GoalMovePage } from './GoalMovePage';

const state = vi.hoisted(() => ({
  goalsSince: null as string | null, cardsBefore: 84, goalsAfter: 83, toBring: 0, importId: 'i',
  missing: [{ taskId: 't', displayId: '#arc-9', title: 'Held card', why: 'An agent is working on it' }],
}));
vi.mock('../lib/api/goalSwitch', () => ({
  fetchSwitchState: vi.fn(async () => ({ ...state })),
  previewImport: vi.fn(async () => ({ cards: 90, goals: 40, jobs: 50, archived: 3, waitingForCheck: 0, unclear: [], unclearTotal: 0, changed: 0 })),
  runImport: vi.fn(),
  switchGoals: vi.fn(),
  undoImport: vi.fn(),
}));
vi.mock('../hooks/useProjectStates', () => {
  const rows = [{ projectId: 'p', organizationId: 'o', name: 'Arc', acronym: 'arc', color: null, goalsSince: null, broughtOver: true }];
  return { useProjectStates: () => rows, loadProjectStates: vi.fn(async () => rows) };
});

afterEach(cleanup);

const openArc = async () => {
  render(
    <MemoryRouter>
      <GoalMovePage />
    </MemoryRouter>,
  );
  await userEvent.click(screen.getByRole('button', { name: 'Open Arc' }));
  return screen.findByRole('button', { name: 'Use goals in this project' });
};

describe('moving a project', () => {
  it('keeps the switch off and lists the missing cards when the counts differ', async () => {
    const button = await openArc();
    expect(button).toHaveProperty('disabled', true);
    expect(screen.getByText('Brought over, not switched')).toBeTruthy();
    expect(screen.getByText('Open cards before').nextSibling?.textContent).toBe('84');
    expect(screen.getByText('Open goals now').nextSibling?.textContent).toBe('83');
    expect(screen.getByRole('link', { name: '#arc-9' })).toBeTruthy();
  });

  it('turns it on when the counts are equal', async () => {
    Object.assign(state, { goalsAfter: 84, missing: [] });
    expect(await openArc()).toHaveProperty('disabled', false);
  });
});
