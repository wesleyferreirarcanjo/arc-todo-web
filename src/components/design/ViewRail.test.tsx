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
