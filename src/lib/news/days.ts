import type { NewsEntry } from '../api/news';

const startOf = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate());

/** Today, Yesterday, "December 30", and the year when it is another one. In the person's own time. */
export function dayLabel(date: Date, now: Date): string {
  // Rounded, because a day has 23 or 25 hours when the clock changes.
  const days = Math.round((startOf(now).getTime() - startOf(date).getTime()) / 86_400_000);
  if (days <= 0) return 'Today';
  if (days === 1) return 'Yesterday';
  return date.toLocaleDateString('en-US', {
    month: 'long',
    day: 'numeric',
    ...(date.getFullYear() === now.getFullYear() ? {} : { year: 'numeric' }),
  });
}

/** Entries come newest first, so each day is one run of them. */
export function byDay(entries: NewsEntry[], now: Date): { day: string; entries: NewsEntry[] }[] {
  const days: { day: string; entries: NewsEntry[] }[] = [];
  for (const entry of entries) {
    const day = dayLabel(new Date(entry.publishedAt), now);
    const last = days[days.length - 1];
    if (last?.day === day) last.entries.push(entry);
    else days.push({ day, entries: [entry] });
  }
  return days;
}

/**
 * The list with entries it no longer has, each in its place by date. An entry older than the
 * last one shown waits for its page, unless the list is complete.
 */
export function withTakenDown(entries: NewsEntry[], missing: NewsEntry[], complete: boolean): NewsEntry[] {
  const last = entries[entries.length - 1];
  const added = missing.filter(
    (entry) =>
      !entries.some((old) => old.id === entry.id) && (complete || !last || entry.publishedAt >= last.publishedAt),
  );
  if (!added.length) return entries;
  return [...entries, ...added].sort((a, b) => b.publishedAt.localeCompare(a.publishedAt) || b.id.localeCompare(a.id));
}
