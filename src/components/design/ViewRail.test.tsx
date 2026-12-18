import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';
import { ViewRail } from './ViewRail';

afterEach(cleanup);

it('holds the page browser and lists boards, marking the viewed board', () => {
  const onBoard = vi.fn();
  render(
    <MemoryRouter>
      <ViewRail pages={<section aria-label="Pages">tree</section>} boards={[{ id: 'x', name: 'Home · 1440', w: 1440, h: 900 }]}
        currentBoardId="x" onBoard={onBoard} />
    </MemoryRouter>,
  );
  expect(screen.getByRole('link', { name: 'Back to designs' })).toBeTruthy();
  expect(screen.getByRole('region', { name: 'Pages' }).textContent).toBe('tree');
  const row = screen.getByRole('button');
  expect(row.getAttribute('aria-current')).toBe('true');
  expect(row.textContent).toContain('1440 × 900');
  expect(row.textContent).toContain('Viewing');
  fireEvent.click(row);
  expect(onBoard).toHaveBeenCalledWith('x');
});

it('marks only the viewed board as current, the contract the current-row style keys on', () => {
  render(
    <MemoryRouter>
      <ViewRail pages={null} boards={[{ id: 'a', name: 'Delete task · 375', w: 375, h: 812 }, { id: 'b', name: 'Delete task · 1440', w: 1440, h: 900 }]}
        currentBoardId="a" onBoard={vi.fn()} />
    </MemoryRouter>,
  );
  const [first, second] = screen.getAllByRole('button');
  expect(first).toHaveAttribute('aria-current', 'true');
  expect(first).toHaveTextContent('Viewing');
  expect(second).not.toHaveAttribute('aria-current');
  expect(second).not.toHaveTextContent('Viewing');
});
