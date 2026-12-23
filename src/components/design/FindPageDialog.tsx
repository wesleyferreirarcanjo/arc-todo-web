import { useEffect, useState } from 'react';
import { Palette } from 'arc-frontend/react';
import type { PaletteItem } from 'arc-frontend/react';
import { REVIEW_STATE_LABEL, REVIEW_STATE_TONE, reviewStateOf } from '../../lib/design/changes';
import { findPages, type FoundPage } from '../../lib/design/findPages';
import type { DesignFolder, DesignPageSummary } from '../../types/design';

const RECENT_MAX = 8;
const RECENT_SHOWN = 5;

/** Pages opened in this design, most recent first; kept per design in localStorage. */
export function useRecentPages(designId: string | undefined, pageId: string | null) {
  const [recent, setRecent] = useState<string[]>([]);
  useEffect(() => {
    if (!designId || !pageId) return;
    const key = `arc.design.recent.${designId}`;
    let ids: string[] = [];
    try {
      const saved: unknown = JSON.parse(localStorage.getItem(key) ?? '[]');
      if (Array.isArray(saved)) ids = saved.filter((id): id is string => typeof id === 'string');
    } catch { /* Unreadable entry: start a fresh list. */ }
    const next = [pageId, ...ids.filter((id) => id !== pageId)].slice(0, RECENT_MAX);
    try {
      localStorage.setItem(key, JSON.stringify(next));
    } catch { /* Storage full or blocked: recents still work for this visit. */ }
    setRecent(next);
  }, [designId, pageId]);
  return recent;
}

/** Find a page (Design viewer · Find page dialog): opened from Search pages or `/`. */
export function FindPageDialog({ open, pages, folders, currentId, recentIds, onSelect, onClose }: {
  open: boolean; pages: DesignPageSummary[]; folders: DesignFolder[]; currentId: string | null;
  recentIds: string[]; onSelect: (id: string) => void; onClose: () => void;
}) {
  const [query, setQuery] = useState('');
  useEffect(() => {
    if (open) setQuery('');
  }, [open]);

  const found = open ? findPages(pages, folders, query) : [];
  const recent = query.trim() ? [] : recentIds.map((id) => found.find((r) => r.page.id === id))
    .filter((r) => r !== undefined).slice(0, RECENT_SHOWN);
  const toItem = (key: string, { page, path, ranges }: FoundPage, group?: string): PaletteItem => {
    const state = reviewStateOf(page);
    const tone = REVIEW_STATE_TONE[state];
    return {
      id: `${key}:${page.id}`, label: page.name, ranges, group, detail: path.join(' / ') || undefined,
      ...(page.id === currentId ? { meta: 'Open now', metaTone: 'info' }
        : state !== 'none' && { meta: REVIEW_STATE_LABEL[state], metaTone: tone === 'neutral' || tone === 'attention' ? undefined : tone }),
    };
  };
  return <Palette open={open} onClose={onClose} label="Search pages" query={query} onQuery={setQuery}
    items={[...recent.map((r) => toItem('r', r, 'Recent')), ...found.map((r) => toItem('a', r, recent.length ? 'All pages' : undefined))]}
    onSelect={(id) => { onSelect(id.slice(2)); onClose(); }}
    status={`${found.length} ${found.length === 1 ? 'page' : 'pages'}`} emptyText="No matching pages"
    hint="Arrow keys to move · Enter to open · Esc to close" />;
}
