import { expect, it } from 'vitest';
import { reviewStateOf } from './changes';

it('derives the four review states', () => {
  expect(reviewStateOf({ version: 3 })).toBe('none');
  expect(reviewStateOf({ version: 3, review_status: 'approved', reviewed_version: 3 })).toBe('approved');
  expect(reviewStateOf({ version: 4, review_status: 'approved', reviewed_version: 3 })).toBe('changed_since_approval');
  expect(reviewStateOf({ version: 4, review_status: 'changes_requested', reviewed_version: 3 })).toBe('changes_requested');
});
