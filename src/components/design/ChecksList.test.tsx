import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { ChecksList } from './ChecksList';
import type { DesignChecks } from './useDesignChecks';

afterEach(cleanup);
const region = { x: 10, y: 20, w: 100, h: 40 };
const finding = (message: string, count = 1) =>
  ({ code: 'text-truncated' as const, severity: 'error' as const, count, nodeIds: ['n'], message, region });
const checks = (over: Partial<DesignChecks>): DesignChecks => ({ status: 'ready', groups: [], total: 0, run: vi.fn(), ...over });

function open() {
  const details = document.querySelector('details')!;
  details.open = true;
  fireEvent(details, new Event('toggle'));
}

it('runs once when first opened, then groups findings by board and picks in page coordinates', () => {
  const idle = checks({ status: 'idle' });
  const { rerender } = render(<ChecksList checks={idle} onPick={vi.fn()} />);
  expect(idle.run).not.toHaveBeenCalled();
  open();
  expect(idle.run).toHaveBeenCalledTimes(1);
  const onPick = vi.fn();
  rerender(<ChecksList onPick={onPick} checks={checks({
    total: 3,
    groups: [{ boardId: 'b1', boardName: 'Designs · 1440', x: 500, y: 0, findings: [finding('Title is cut off', 2), finding('Low contrast')] }],
  })} />);
  expect(screen.getByRole('list', { name: /Designs · 1440/ })).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: /Title is cut off/ }));
  expect(onPick).toHaveBeenCalledWith('b1', { x: 510, y: 20, w: 100, h: 40 });
});

it('shows the empty sentence and a retry on error', () => {
  const { rerender } = render(<ChecksList checks={checks({})} onPick={vi.fn()} />);
  expect(screen.getByText('No layout problems found.')).toBeTruthy();
  const failed = checks({ status: 'error' });
  rerender(<ChecksList checks={failed} onPick={vi.fn()} />);
  expect(screen.getByRole('alert').textContent).toBe('Could not run the checks. Try again.');
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
  expect(failed.run).toHaveBeenCalled();
});
