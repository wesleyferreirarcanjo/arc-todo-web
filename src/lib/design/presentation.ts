import { formatAnalyticsRelativeTime } from '../analytics/formatRelative';
import type { DesignPresentationLink } from '../../types/design';

/** Moves one item from `from` to `to`; an out-of-range index returns the list unchanged. */
export function moveSlide<T>(slides: T[], from: number, to: number): T[] {
  const inRange = (i: number) => Number.isInteger(i) && i >= 0 && i < slides.length;
  if (!inRange(from) || !inRange(to) || from === to) return slides;
  const next = slides.slice();
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item);
  return next;
}

const STATE_LABEL: Record<DesignPresentationLink['state'], string> = {
  active: 'Active',
  expired: 'Expired',
  revoked: 'Revoked',
  locked: 'Locked',
};

function day(iso: string): string {
  return new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
}

/** One line per link, e.g. `Active · expires 25 Dec · opened 3 times · last 2 hours ago`. */
export function linkLabel(link: DesignPresentationLink, now: number = Date.now()): string {
  const parts = [STATE_LABEL[link.state]];
  if (link.state === 'active' || link.state === 'locked') parts.push(`expires ${day(link.expires_at)}`);
  if (link.state === 'expired') parts[0] = `Expired ${day(link.expires_at)}`;
  parts.push(
    link.view_count === 0 ? 'not opened yet' : link.view_count === 1 ? 'opened once' : `opened ${link.view_count} times`,
  );
  if (link.view_count > 0 && link.last_viewed_at) {
    parts.push(`last ${formatAnalyticsRelativeTime(link.last_viewed_at, now).toLowerCase()}`);
  }
  return parts.join(' · ');
}

/** Address an outside viewer opens. */
export function presentUrl(token: string): string {
  return `${location.origin}/p/${token}`;
}
