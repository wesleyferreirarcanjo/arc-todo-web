import { describe, expect, it } from 'vitest';
import type { DesignDoc, DesignNode } from '../../types/design';
import { changedBoardIds, isPageChanged, pickBeforeVersion, reviewStateOf } from './changes';

const board = (id: string, extra: Partial<DesignNode> = {}) =>
  ({ id, type: 'board', name: id, x: 0, y: 0, w: 100, h: 100, visible: true, children: [], ...extra }) as unknown as DesignNode;
const doc = (nodes: DesignNode[]) => ({ schema: 1, nodes }) as unknown as DesignDoc;

describe('isPageChanged', () => {
  it('marks only pages that moved past the seen version', () => {
    expect(isPageChanged({ version: 5, seen_version: 3 })).toBe(true);
    expect(isPageChanged({ version: 5, seen_version: 5 })).toBe(false);
    expect(isPageChanged({ version: 5, seen_version: null })).toBe(false);
  });
});

describe('changedBoardIds', () => {
  it('returns edited and new boards, and a nested change marks its top-level board', () => {
    const child = board('c1', { type: 'rect', name: 'old' } as Partial<DesignNode>);
    const before = doc([board('a'), board('b'), board('n', { children: [child] })]);
    const after = doc([
      board('a', { w: 200 }),
      board('b'),
      board('new'),
      board('n', { children: [{ ...child, name: 'renamed' }] }),
    ]);
    expect([...changedBoardIds(before, after)].sort()).toEqual(['a', 'n', 'new']);
  });
});

describe('pickBeforeVersion', () => {
  const versions = [{ id: 'a', page_version: 3 }, { id: 'b', page_version: 5 }, { id: 'c', page_version: 8 }];
  it('picks the newest version at or before the seen version', () => {
    expect(pickBeforeVersion(versions, 6)).toBe('b');
    expect(pickBeforeVersion(versions, 2)).toBeNull();
  });
});

it('derives the four review states', () => {
  expect(reviewStateOf({ version: 3 })).toBe('none');
  expect(reviewStateOf({ version: 3, review_status: 'approved', reviewed_version: 3 })).toBe('approved');
  expect(reviewStateOf({ version: 4, review_status: 'approved', reviewed_version: 3 })).toBe('changed_since_approval');
  expect(reviewStateOf({ version: 4, review_status: 'changes_requested', reviewed_version: 3 })).toBe('changes_requested');
});
