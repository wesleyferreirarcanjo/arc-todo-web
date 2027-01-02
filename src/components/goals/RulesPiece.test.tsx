import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import type { Goal, Learned } from '../../lib/api/goals';
import { AgreedPiece, RulesPiece } from './RulesPiece';

const goal = (over: Partial<Goal>) =>
  ({ jobs: [{ id: 'j', displayId: '#arc-2', title: 'Take the payment' }], ...over }) as Goal;
const note = (id: string, over: Partial<Learned>): Learned => ({
  id, op: 'add', rule: null, before: null, text: id, state: 'checked', ...over,
});
const under = (heading: string) => within(screen.getByRole('heading', { name: heading }).parentElement!);

afterEach(cleanup);

it('says who keeps each agreed point', () => {
  render(
    <AgreedPiece
      goal={goal({
        agreement: [
          { text: 'An extra photo costs R$ 10', owner: 'person' },
          { text: 'The name is extra photo', owner: 'lead' },
          { text: 'The price is for one photo', owner: '#arc-2' },
        ],
      })}
    />,
  );
  expect(screen.getAllByRole('listitem').map((row) => row.textContent)).toEqual([
    'An extra photo costs R$ 10Decided by you',
    'The name is extra photoDecided by the lead agent',
    'The price is for one photoKept by: Take the payment',
  ]);
});

it('shows new, changed and removed rules, marks the unchecked ones and leaves out the refused', () => {
  render(
    <RulesPiece
      goal={goal({
        learned: [
          note('Pix takes seconds', { state: 'unchecked' }),
          note('c', { op: 'change', before: 'Pay by link', text: 'Pay in the gallery' }),
          note('r', { op: 'remove', before: 'Ask by e-mail', text: 'The gallery does it' }),
          note('Wrong idea', { state: 'refused' }),
        ],
      })}
    />,
  );
  expect(under('New').getByRole('listitem')).toHaveTextContent('Pix takes secondsNot checked');
  expect(under('Changed').getByRole('listitem').textContent).toBe('BeforePay by linkNowPay in the gallery');
  expect(under('Removed').getByRole('listitem').textContent).toBe('Ask by e-mailThe gallery does it');
  expect(screen.queryByText('Wrong idea')).toBeNull();
});

it('draws nothing without them, also for an older API', () => {
  const { container } = render(
    <>
      {[goal({}), goal({ agreement: [], learned: [note('x', { state: 'refused' })] })].map((empty, i) => (
        <div key={i}>
          <AgreedPiece goal={empty} />
          <RulesPiece goal={empty} />
        </div>
      ))}
    </>,
  );
  expect(container.textContent).toBe('');
});

it('starts a long list with five rows', () => {
  render(<RulesPiece goal={goal({ learned: Array.from({ length: 7 }, (_, i) => note(`Rule ${i}`, {})) })} />);
  expect(screen.getAllByRole('listitem')).toHaveLength(5);
  fireEvent.click(screen.getByRole('button', { name: 'Show all 7' }));
  expect(screen.getAllByRole('listitem')).toHaveLength(7);
});
