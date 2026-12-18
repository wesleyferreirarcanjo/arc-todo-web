import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { DesignPageBrowser } from './DesignPageBrowser';

afterEach(cleanup);
const folders = ['Flow', 'Account', 'Payment'].map((name, i) => ({
  id: name, parent_id: ['Flow', 'Account'][i - 1] ?? null, name, sort_order: i,
}));
const pages = ['Cart', 'Receipt'].map((name, i) => ({
  id: name, name, kind: 'screen' as const, sort_order: i, version: 1, design_id: 'design',
  created_at: '', updated_at: '2026-01-10T12:00:00', folder_id: 'Payment', tag_ids: ['green'],
  task_ids: ['task'], open_comment_count: i,
}));
const props = { folders, pages, tags: [{ id: 'green', name: 'Ready', color: '#008800' }],
  currentId: null, onSelect: vi.fn() };

it('reveals ancestors for combined filters and restores collapse without navigation', () => {
  render(<DesignPageBrowser {...props} />);
  expect(screen.queryByText('Cart')).toBeNull();
  fireEvent.change(screen.getByLabelText('Search pages'), { target: { value: 'aCCouNt' } });
  expect(screen.getByText('Cart')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Filters' }));
  fireEvent.click(screen.getByLabelText('Unresolved comments'));
  expect(screen.queryByText('Cart')).toBeNull();
  expect(screen.getByText('Receipt')).toBeTruthy();
  fireEvent.click(screen.getByText('Clear all'));
  expect(screen.queryByText('Receipt')).toBeNull();
  expect(props.onSelect).not.toHaveBeenCalled();
  expect(screen.queryByTitle('New folder')).toBeNull();
});

const actions = { onAdd: vi.fn(), onRename: vi.fn(), onDelete: vi.fn(), onOrganize: vi.fn() };

it('moves among siblings, cancels a drag, and forbids dropping into a descendant', async () => {
  render(<DesignPageBrowser {...props} actions={actions} currentId="Cart" />);
  const cart = screen.getByLabelText('Cart');
  fireEvent.keyDown(cart, { key: 'ArrowDown', altKey: true });
  expect(actions.onOrganize).toHaveBeenCalledWith({
    action: 'organize_pages', page_ids: ['Cart'], folder_id: 'Payment', before_page_id: undefined,
  });
  await screen.findByText('Moved');
  fireEvent.dragStart(cart.closest('li')!);
  fireEvent.keyDown(cart, { key: 'Escape' });
  fireEvent.drop(screen.getByLabelText('Receipt').closest('li')!);
  fireEvent.dragStart(screen.getByLabelText('Flow').closest('li')!);
  fireEvent.drop(screen.getByLabelText('Account').closest('li')!);
  expect(actions.onOrganize).toHaveBeenCalledTimes(1);
  actions.onOrganize.mockClear();
});

it('drags checked screens together in tree order and skips selected drop anchors', async () => {
  render(<DesignPageBrowser {...props} actions={actions} currentId="Cart" />);
  fireEvent.click(screen.getByLabelText('Select Receipt'));
  fireEvent.click(screen.getByLabelText('Select Cart'));
  fireEvent.dragStart(screen.getByLabelText('Receipt').closest('li')!);
  fireEvent.drop(screen.getByLabelText('Cart').closest('li')!);
  expect(actions.onOrganize).not.toHaveBeenCalled();
  fireEvent.drop(screen.getByLabelText('Flow').closest('li')!);
  expect(actions.onOrganize).toHaveBeenCalledWith({
    action: 'organize_pages', page_ids: ['Cart', 'Receipt'], folder_id: 'Flow', before_page_id: undefined,
  });
  await screen.findByText('Moved');
  actions.onOrganize.mockClear();
});

it('retains hidden selection and retries only the matching visible pages after a failed write', async () => {
  actions.onOrganize.mockRejectedValueOnce(new Error('Save failed'));
  render(<DesignPageBrowser {...props} actions={actions} currentId="Cart" />);
  fireEvent.click(screen.getByLabelText('Select Cart'));
  fireEvent.click(screen.getByLabelText('Select Receipt'));
  fireEvent.click(screen.getByLabelText('Account'));
  expect(screen.queryByText('Organize')).toBeNull();
  fireEvent.click(screen.getByLabelText('Account'));
  expect(screen.getByText('2 selected')).toBeTruthy();
  fireEvent.change(screen.getByLabelText('Search pages'), { target: { value: 'Cart' } });
  fireEvent.click(screen.getByText('Organize'));
  fireEvent.click(screen.getByText('Move here'));
  expect(await screen.findByRole('alert')).toBeTruthy();
  expect(screen.getByLabelText('Select Cart')).toBeChecked();
  fireEvent.click(screen.getByText('Move here'));
  expect(actions.onOrganize).toHaveBeenCalledTimes(2);
  expect(actions.onOrganize).toHaveBeenLastCalledWith({ action: 'organize_pages', page_ids: ['Cart'], folder_id: null });
  await screen.findByText('Changes saved');
  expect(props.onSelect).not.toHaveBeenCalled();
});

it('copies exact identifiers and exposes a selectable fallback when permission fails', async () => {
  const writeText = vi.fn().mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error('Denied'));
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
  try {
    render(<DesignPageBrowser {...props} currentId="Cart" allowCopy />);
    fireEvent.click(screen.getByLabelText('Options for Cart'));
    fireEvent.click(screen.getAllByText('Copy page ID')[0]);
    expect(await screen.findByText('Copied')).toBeTruthy();
    expect(writeText).toHaveBeenCalledWith('Cart');
    fireEvent.click(screen.getByLabelText('Options for Receipt'));
    fireEvent.click(screen.getByText('Copy page ID'));
    expect(await screen.findByDisplayValue('Receipt')).toHaveAttribute('readonly');
  } finally {
    Reflect.deleteProperty(navigator, 'clipboard');
  }
});

it('combines inclusive local days with folder, tag and linked task facets', () => {
  render(<DesignPageBrowser {...props} tasks={[{ id: 'task', title: 'Confirm order' }]} />);
  fireEvent.click(screen.getByRole('button', { name: 'Filters' }));
  fireEvent.click(screen.getByLabelText('Flow', { selector: 'input' }));
  fireEvent.click(screen.getByLabelText('Ready', { selector: 'input' }));
  fireEvent.click(screen.getByLabelText('Confirm order'));
  fireEvent.change(screen.getByLabelText('Edited from'), { target: { value: '2026-01-10' } });
  fireEvent.change(screen.getByLabelText('Through'), { target: { value: '2026-01-10' } });
  expect(screen.getByText('Receipt')).toBeTruthy();
  fireEvent.change(screen.getByLabelText('Through'), { target: { value: '2026-01-09' } });
  expect(screen.getByText('No matching pages')).toBeTruthy();
});

it('filters rows by review state and badges reviewed pages', () => {
  const reviewed = [
    { ...pages[0], folder_id: null, version: 3, review_status: 'approved' as const, reviewed_version: 2 },
    { ...pages[1], folder_id: null, review_status: 'changes_requested' as const },
  ];
  render(<DesignPageBrowser {...props} pages={reviewed} />);
  expect(screen.getByText('Changed since approval')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Filters' }));
  fireEvent.click(screen.getByLabelText('Needs changes'));
  expect(screen.queryByLabelText('Cart')).toBeNull();
  expect(screen.getByLabelText('Receipt')).toBeTruthy();
  fireEvent.click(screen.getByLabelText('Changed since approval'));
  expect(screen.getByLabelText('Cart')).toBeTruthy();
  expect(screen.queryByLabelText('Receipt')).toBeNull();
});

it('opens Find a page from Search pages when onFind is set', () => {
  const onFind = vi.fn();
  const { container } = render(<DesignPageBrowser {...props} onFind={onFind} />);
  expect(container.querySelector('input[type="search"]')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Search pages' }));
  expect(onFind).toHaveBeenCalled();
  cleanup();
  render(<DesignPageBrowser {...props} />);
  expect(screen.getByRole('searchbox', { name: 'Search pages' })).toBeTruthy();
});

it('marks the collapsed folder that holds the open page and opens it when the page changes', () => {
  const { rerender } = render(<DesignPageBrowser {...props} currentId="Cart" />);
  fireEvent.click(screen.getByLabelText('Flow'));
  expect(screen.getByLabelText('Flow').closest('li')).toHaveAttribute('data-has-current');
  expect(screen.getByLabelText('Contains the open page')).toBeTruthy();
  rerender(<DesignPageBrowser {...props} currentId="Receipt" />);
  expect(screen.getByLabelText('Flow').closest('li')).not.toHaveAttribute('data-has-current');
  expect(screen.getByLabelText('Receipt')).toHaveAttribute('aria-current', 'page');
});
