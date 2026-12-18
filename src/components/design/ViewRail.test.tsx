import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';
import type { DesignPageSummary } from '../../types/design';
import { ViewRail } from './ViewRail';

afterEach(cleanup);
const page = (id: string, name: string, sort_order: number, kind: DesignPageSummary['kind'] = 'screen') => ({
  design_id: 'd', created_at: '', folder_id: null, tag_ids: [], task_ids: [], open_comment_count: 0,
  id, name, kind, sort_order, version: 2, updated_at: new Date().toISOString(), seen_version: 2,
}) as DesignPageSummary;

it('lists pages (components first) and boards, marking the open page and the viewed board', () => {
  const onPage = vi.fn();
  const onBoard = vi.fn();
  render(
    <MemoryRouter>
      <ViewRail pages={[page('b', 'Checkout', 2), page('a', 'Home', 1), page('c', 'Components', 9, 'components')]} currentPageId="a"
        onPage={onPage} boards={[{ id: 'x', name: 'Home · 1440', w: 1440, h: 900 }]} currentBoardId="x" onBoard={onBoard} />
    </MemoryRouter>,
  );
  expect(screen.getByRole('link', { name: 'Back to designs' })).toBeTruthy();
  const rows = screen.getAllByRole('button');
  expect(rows.map((r) => r.querySelector('.list-row-title')!.textContent)).toEqual(['Components', 'Home', 'Checkout', 'Home · 1440']);
  expect(rows[1].getAttribute('aria-current')).toBe('page');
  expect(rows[1].textContent).toContain('1 board');
  expect(rows[1].textContent).toContain('Open');
  expect(rows[3].getAttribute('aria-current')).toBe('true');
  expect(rows[3].textContent).toContain('1440 × 900');
  expect(rows[3].textContent).toContain('Viewing');
  fireEvent.click(rows[2]);
  expect(onPage).toHaveBeenCalledWith('b');
  fireEvent.click(rows[3]);
  expect(onBoard).toHaveBeenCalledWith('x');
});
