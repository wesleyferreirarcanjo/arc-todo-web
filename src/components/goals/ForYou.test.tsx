import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { GoalCard, GoalProjectSummary } from '../../lib/api/goals';
import { ForYou } from './ForYou';

vi.mock('framer-motion', async (original) => ({
  ...(await original<typeof import('framer-motion')>()),
  useReducedMotion: () => true,
}));

const goal = (id: string, kind: 'decide' | 'approve', question: string) =>
  ({ id, displayId: `#pos-${id}`, title: `Goal ${id}`, projectId: 'p', need: { id, kind, question } }) as GoalCard;
const project = (needs: GoalCard[]) =>
  ({ projectId: 'p', name: 'Post Infinito', color: null, needs, blocks: [] }) as unknown as GoalProjectSummary;

afterEach(cleanup);

describe('ForYou', () => {
  it('lists only what needs the person, with the answer button on the card', () => {
    const openGoal = vi.fn();
    const needs = [goal('1', 'decide', 'Which day?'), goal('2', 'approve', 'Is the screen right?')];
    render(<ForYou projects={[project(needs)]} openGoal={openGoal} />);
    expect(screen.getAllByRole('listitem').map((item) => item.querySelector('h2')!.textContent)).toEqual([
      'Which day?',
      'Is the screen right?',
    ]);
    fireEvent.click(screen.getByRole('button', { name: 'Check it' }));
    expect(openGoal).toHaveBeenCalledWith(needs[1]);
    expect(screen.getByRole('button', { name: 'Decide' })).toBeInTheDocument();
  });

  it('says so when nothing needs the person', () => {
    render(<ForYou projects={[project([])]} openGoal={vi.fn()} />);
    expect(screen.getByText('Nothing needs you')).toBeInTheDocument();
  });
});
