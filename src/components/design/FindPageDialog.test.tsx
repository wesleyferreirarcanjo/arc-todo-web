import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { DesignFolder, DesignPageSummary } from '../../types/design';
import { FindPageDialog } from './FindPageDialog';

const folders: DesignFolder[] = [{ id: 'bt', name: 'Board and tasks', parent_id: null, sort_order: 0 }];
const page = (id: string, name: string, extra: Partial<DesignPageSummary> = {}) =>
  ({ id, name, folder_id: 'bt', sort_order: 0, kind: 'screen', design_id: 'd', created_at: '', updated_at: '', tag_ids: [], task_ids: [], open_comment_count: 0, version: 1, ...extra }) as DesignPageSummary;
const pages = [
  page('a', 'New · Delete task', { sort_order: 0 }),
  page('b', 'Web — Delete project', { sort_order: 1, review_status: 'approved', reviewed_version: 1 } as Partial<DesignPageSummary>),
  page('c', 'Board', { sort_order: 2 }),
];

function setup(props: Partial<Parameters<typeof FindPageDialog>[0]> = {}) {
  const onSelect = vi.fn();
  const onClose = vi.fn();
  render(<FindPageDialog open pages={pages} folders={folders} currentId="a" recentIds={['b', 'a']}
    onSelect={onSelect} onClose={onClose} {...props} />);
  return { onSelect, onClose, input: screen.getByRole('combobox', { name: 'Search pages' }) };
}

afterEach(cleanup);

describe('FindPageDialog', () => {
  it('lists recent pages first when the search is empty', () => {
    const { input } = setup();
    expect(input).toHaveFocus();
    const list = screen.getByRole('listbox');
    expect(list.textContent).toMatch(/^Recent.*All pages/);
    const options = screen.getAllByRole('option');
    expect(options[0]).toHaveTextContent('Web — Delete project');
    expect(options[1]).toHaveTextContent('New · Delete task');
    expect(options[2]).toHaveTextContent('New · Delete task');
  });

  it('narrows as you type, highlights matches and marks the open page', () => {
    const { input } = setup();
    fireEvent.change(input, { target: { value: 'delete' } });
    expect(screen.getByRole('status')).toHaveTextContent('2 pages');
    const options = screen.getAllByRole('option');
    expect(options).toHaveLength(2);
    expect(options[0]).toHaveAttribute('aria-selected', 'true');
    expect(input).toHaveAttribute('aria-activedescendant', options[0].id);
    expect(options[0].querySelector('mark')).toHaveTextContent('Delete');
    expect(options[0]).toHaveTextContent('Open now');
    expect(options[0]).toHaveTextContent('Board and tasks');
    expect(options[1]).toHaveTextContent('Approved');
  });

  it('opens the highlighted page with the arrow keys and Enter', () => {
    const { input, onSelect, onClose } = setup();
    fireEvent.change(input, { target: { value: 'delete' } });
    fireEvent.keyDown(input, { key: 'ArrowDown' });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(onSelect).toHaveBeenCalledWith('b');
    expect(onClose).toHaveBeenCalled();
  });

  it('wraps around and opens a clicked page', () => {
    const { input, onSelect } = setup();
    fireEvent.change(input, { target: { value: 'delete' } });
    fireEvent.keyDown(input, { key: 'ArrowUp' });
    expect(screen.getAllByRole('option')[1]).toHaveAttribute('aria-selected', 'true');
    fireEvent.click(screen.getAllByRole('option')[0]);
    expect(onSelect).toHaveBeenCalledWith('a');
  });

  it('says so when nothing matches and Enter does nothing', () => {
    const { input, onSelect } = setup();
    fireEvent.change(input, { target: { value: 'zzzz' } });
    expect(screen.getByText('No matching pages')).toBeInTheDocument();
    expect(screen.getByText('0 pages')).toHaveAttribute('role', 'status');
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(onSelect).not.toHaveBeenCalled();
  });
});
