import type { DesignPageSummary } from '../../types/design';

export type ReviewState = 'none' | 'approved' | 'changes_requested' | 'changed_since_approval';

export const REVIEW_STATE_LABEL: Record<ReviewState, string> = {
  none: 'Not reviewed',
  approved: 'Approved',
  changes_requested: 'Needs changes',
  changed_since_approval: 'Changed since approval',
};

export const REVIEW_STATE_TONE: Record<ReviewState, string> = {
  none: 'badge-neutral',
  approved: 'badge-success',
  changes_requested: 'badge-danger',
  changed_since_approval: 'badge-warning',
};

type Reviewed = Pick<DesignPageSummary, 'version' | 'review_status' | 'reviewed_version'>;

/** Review state shown to reviewers: an approval goes stale once the page is saved past the approved version. */
export function reviewStateOf(page: Reviewed): ReviewState {
  const status = page.review_status ?? 'none';
  if (status === 'approved' && page.version > (page.reviewed_version ?? 0)) return 'changed_since_approval';
  return status;
}
