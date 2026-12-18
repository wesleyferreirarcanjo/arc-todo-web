import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { ChangeBanner } from './ChangeBanner';

afterEach(cleanup);
const by = { name: 'Claude Code', task: '#arc-1055', at: new Date().toISOString() };

it('names who changed the page and the task', () => {
  render(<ChangeBanner by={by} canCompare side="after" onSide={vi.fn()} />);
  expect(screen.getByRole('status').textContent).toContain('Changed by Claude Code · #arc-1055');
  expect(screen.getByRole('radio', { name: 'After' })).toBeChecked();
});

it('hides Before / After when there is no earlier state', () => {
  render(<ChangeBanner by={by} canCompare={false} side="after" onSide={vi.fn()} />);
  expect(screen.queryByRole('radiogroup')).toBeNull();
});

it('switches to Before', () => {
  const onSide = vi.fn();
  render(<ChangeBanner by={by} canCompare side="after" onSide={onSide} />);
  fireEvent.click(screen.getByRole('radio', { name: 'Before' }));
  expect(onSide).toHaveBeenCalledWith('before');
});
