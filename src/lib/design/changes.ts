import type { Tone } from 'arc-frontend/react';
import type { DesignDoc, DesignPageSummary } from '../../types/design';

/** BR-DESIGN-18: changed since this person's own last visit; a page they never saw is not marked. */
export function isPageChanged(page: { version: number; seen_version?: number | null }): boolean {
  return page.seen_version != null && page.version > page.seen_version;
}

/** Top-level boards in `after` that are new, or whose content differs from the same board in `before`. */
export function changedBoardIds(before: DesignDoc, after: DesignDoc): Set<string> {
  const old = new Map(before.nodes.map((n) => [n.id, JSON.stringify(n)]));
  return new Set(
    after.nodes.filter((n) => n.type === 'board' && old.get(n.id) !== JSON.stringify(n)).map((n) => n.id),
  );
}

/** The newest version at or before what the person last saw; null when none is that old. */
export function pickBeforeVersion(versions: { id: string; page_version: number }[], seenVersion: number): string | null {
  let best: { id: string; page_version: number } | null = null;
  for (const v of versions) {
    if (v.page_version <= seenVersion && (!best || v.page_version > best.page_version)) best = v;
  }
  return best?.id ?? null;
}

export type ReviewState = 'none' | 'approved' | 'changes_requested' | 'changed_since_approval';

export const REVIEW_STATE_LABEL: Record<ReviewState, string> = {
  none: 'Not reviewed',
  approved: 'Approved',
  changes_requested: 'Needs changes',
  changed_since_approval: 'Changed since approval',
};

export const REVIEW_STATE_TONE: Record<ReviewState, Tone> = {
  none: 'neutral',
  approved: 'success',
  changes_requested: 'danger',
  changed_since_approval: 'warning',
};

type Reviewed = Pick<DesignPageSummary, 'version' | 'review_status' | 'reviewed_version'>;

/** Review state shown to reviewers: an approval goes stale once the page is saved past the approved version. */
export function reviewStateOf(page: Reviewed): ReviewState {
  const status = page.review_status ?? 'none';
  if (status === 'approved' && page.version > (page.reviewed_version ?? 0)) return 'changed_since_approval';
  return status;
}
