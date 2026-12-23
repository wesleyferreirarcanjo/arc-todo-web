import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { ReviewStatus } from './ReviewStatus';

// jsdom cannot parse :popover-open, which the popover asks for on Escape. No popover is nested here.
const query = Element.prototype.querySelector;
Element.prototype.querySelector = function (this: Element, selector: string) {
  return selector === ':popover-open' ? null : query.call(this, selector);
} as typeof query;

afterEach(cleanup);
const page = { version: 2, review_status: 'none' as const, review_note: null, reviewed_version: null };

it('approves once while the save is pending and keeps the old state when it fails', async () => {
  let reject!: (err: Error) => void;
  const onChange = vi.fn(() => new Promise<void>((_, r) => { reject = r; }));
  render(<ReviewStatus page={page} onChange={onChange} />);
  expect(screen.getByText('Not reviewed')).toBeTruthy();
  const approve = screen.getByRole('button', { name: 'Approve' });
  expect(approve.dataset.variant).toBeUndefined();
  fireEvent.click(approve);
  expect(approve.getAttribute('aria-busy')).toBe('true');
  fireEvent.click(approve);
  expect(onChange).toHaveBeenCalledTimes(1);
  expect(onChange).toHaveBeenCalledWith('approved', undefined);
  await act(async () => reject(new Error('offline')));
  expect(screen.getByRole('alert')).toBeTruthy();
  expect(screen.getByText('Not reviewed')).toBeTruthy();
});

it('saves a Needs changes note from the popover and closes on Escape with focus back on the button', async () => {
  const onChange = vi.fn(() => Promise.resolve());
  render(<ReviewStatus page={page} onChange={onChange} />);
  const trigger = screen.getByRole('button', { name: 'Needs changes' });
  fireEvent.click(trigger);
  const note = screen.getByLabelText('Note (optional)');
  fireEvent.keyDown(note, { key: 'Escape' });
  expect(screen.queryByLabelText('Note (optional)')).toBeNull();
  expect(document.activeElement).toBe(trigger);
  fireEvent.click(trigger);
  fireEvent.change(screen.getByLabelText('Note (optional)'), { target: { value: 'Title is cut off' } });
  await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Save' })));
  expect(onChange).toHaveBeenCalledWith('changes_requested', 'Title is cut off');
  expect(screen.queryByLabelText('Note (optional)')).toBeNull();
});

it('offers Undo approval on an approved page and shows a stale approval as changed', () => {
  const onChange = vi.fn(() => Promise.resolve());
  const { rerender } = render(<ReviewStatus page={{ ...page, review_status: 'approved', reviewed_version: 2 }} onChange={onChange} />);
  fireEvent.click(screen.getByRole('button', { name: 'Undo approval' }));
  expect(onChange).toHaveBeenCalledWith('none', undefined);
  rerender(<ReviewStatus page={{ ...page, version: 3, review_status: 'approved', reviewed_version: 2 }} onChange={onChange} />);
  expect(screen.getByText('Changed since approval')).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Approve' })).toBeTruthy();
});
