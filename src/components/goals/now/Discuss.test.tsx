import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';
import type { GoalDiscussion } from '../../../lib/api/goalWindow';
import { NowFooter, type NowProps } from '../NowPiece';
import { Discuss } from './Discuss';

const api = vi.hoisted(() => ({ fetchGoalDiscussion: vi.fn() }));
vi.mock('../../../lib/api/goalWindow', () => api);

const options = [{ id: 'yes', label: 'Yes' }, { id: 'no', label: 'No' }];
const blocks: GoalDiscussion['blocks'] = [
  { id: 'late', kind: 'choice', question: 'Send late posts?', options },
  { id: 'how', kind: 'choice', question: 'How late?', when: { late: ['yes'] }, options },
  { id: 'tell', kind: 'several', question: 'Tell who?', options },
  { id: 'posts', kind: 'amount', question: 'How many?', min: 0, max: 9, step: 1 },
];

async function open(answers: GoalDiscussion['answers']) {
  api.fetchGoalDiscussion.mockResolvedValue({ id: 'd', blocks, answers, copy_text: '' });
  const props = { goal: { id: 'g', projectId: 'p' }, orgId: 'o', save: vi.fn() } as unknown as NowProps;
  render(<MemoryRouter><NowFooter value={document.body}><Discuss {...props} /></NowFooter></MemoryRouter>);
  await screen.findByRole('link', { name: 'Open the page' });
}

afterEach(cleanup);

it('does not wait for a question the page does not show', async () => {
  await open({ late: { value: 'no' }, tell: { value: [] }, posts: { value: 0 } });
  expect(screen.getByText('All answered')).toBeInTheDocument();
  expect(screen.queryByText('How late?')).toBeNull();
  expect(screen.getByRole('button', { name: 'Move to Ready' })).not.toHaveAttribute('aria-disabled');
});

it('waits for every question the page shows, also several picks and an amount', async () => {
  await open({ late: { value: 'yes' } });
  expect(screen.getByText('3 to answer')).toBeInTheDocument();
  for (const question of ['How late?', 'Tell who?', 'How many?']) expect(screen.getByText(question)).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Move to Ready' })).toHaveAttribute('aria-disabled', 'true');
});
