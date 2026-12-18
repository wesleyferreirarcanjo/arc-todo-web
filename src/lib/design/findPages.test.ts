import { describe, expect, it } from 'vitest';
import type { DesignFolder, DesignPageSummary } from '../../types/design';
import { findPages } from './findPages';

const folder = (id: string, name: string, parent_id: string | null, sort_order: number): DesignFolder =>
  ({ id, name, parent_id, sort_order });
const page = (id: string, name: string, folder_id: string | null, sort_order: number, kind: 'screen' | 'components' = 'screen') =>
  ({ id, name, folder_id, sort_order, kind, design_id: 'd', created_at: '', updated_at: '', tag_ids: [], task_ids: [], open_comment_count: 0, version: 1 }) as DesignPageSummary;

const folders = [
  folder('orig', 'Original', null, 1),
  folder('proj', 'Projects', 'orig', 0),
  folder('re', 'Redesign', null, 0),
  folder('bt', 'Board and tasks', 're', 0),
];
const pages = [
  page('wdp', 'Web — Delete project', 'proj', 0),
  page('list', 'New · Task list', 'bt', 2),
  page('del', 'New · Delete task', 'bt', 1),
  page('renew', 'Renewed flow', 'bt', 0),
  page('comp', 'Components', null, 0, 'components'),
];
const names = (query: string) => findPages(pages, folders, query).map((r) => r.page.name);

describe('findPages', () => {
  it('matches every word against folders and name, in tree order within a rank', () => {
    expect(names('delete')).toEqual(['New · Delete task', 'Web — Delete project']);
    const [only, ...rest] = findPages(pages, folders, 'redesign delete');
    expect(rest).toEqual([]);
    expect(only.page.name).toBe('New · Delete task');
    expect(only.path).toEqual(['Redesign', 'Board and tasks']);
  });

  it('ignores case and accents', () => {
    expect(names('DELÉTE')).toEqual(names('delete'));
  });

  it('returns highlight ranges on the original name', () => {
    expect(findPages(pages, folders, 'task')[0].ranges).toEqual([[13, 17]]);
    expect(findPages(pages, folders, 'delete task')[0].ranges).toEqual([[6, 12], [13, 17]]);
    expect(findPages([page('e', 'Édition', null, 0)], [], 'edit')[0].ranges).toEqual([[0, 4]]);
  });

  it('puts names that start with the query before names that only contain it', () => {
    expect(names('new')).toEqual(['New · Delete task', 'New · Task list', 'Renewed flow']);
  });

  it('lists every page in tree order for an empty query and nothing for no match', () => {
    const all = findPages(pages, folders, '  ');
    expect(all.map((r) => r.page.id)).toEqual(['comp', 'renew', 'del', 'list', 'wdp']);
    expect(all.every((r) => r.ranges.length === 0)).toBe(true);
    expect(findPages(pages, folders, 'zzzz')).toEqual([]);
  });
});
