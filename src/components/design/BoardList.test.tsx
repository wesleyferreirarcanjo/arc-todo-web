import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { BoardList } from './BoardList';

afterEach(cleanup);
const two = [
  { id: 'a', name: 'Home', w: 1440, h: 1024 },
  { id: 'b', name: 'Checkout', w: 390, h: 844 },
];

it('renders one row per board in doc order and marks the current one', () => {
  render(<BoardList boards={two} currentId="b" onPick={vi.fn()} />);
  const rows = screen.getAllByRole('button');
  expect(rows.map((r) => r.textContent)).toEqual(['Home1440 × 1024', 'Checkout390 × 844']);
  expect(rows[0].getAttribute('aria-current')).toBeNull();
  expect(rows[1].getAttribute('aria-current')).toBe('true');
  expect(screen.getByRole('navigation', { name: 'Boards' })).toBeTruthy();
});

it('calls onPick with the clicked board id', () => {
  const onPick = vi.fn();
  render(<BoardList boards={two} currentId={null} onPick={onPick} />);
  fireEvent.click(screen.getByText('Checkout'));
  expect(onPick).toHaveBeenCalledWith('b');
});

it('says when the page has no boards', () => {
  render(<BoardList boards={[]} currentId={null} onPick={vi.fn()} />);
  expect(screen.getByText('This page has no boards.')).toBeTruthy();
  expect(screen.queryByRole('searchbox')).toBeNull();
});

it('adds a case-insensitive filter past 15 boards', () => {
  const many = Array.from({ length: 16 }, (_, i) => ({ id: `${i}`, name: i === 7 ? 'Settings' : `Screen ${i}`, w: 100, h: 100 }));
  const { rerender } = render(<BoardList boards={many.slice(0, 15)} currentId={null} onPick={vi.fn()} />);
  expect(screen.queryByRole('searchbox')).toBeNull();
  rerender(<BoardList boards={many} currentId={null} onPick={vi.fn()} />);
  fireEvent.change(screen.getByRole('searchbox', { name: 'Filter boards' }), { target: { value: 'sETT' } });
  expect(screen.getAllByRole('button').map((r) => r.textContent)).toEqual(['Settings100 × 100']);
});
