import '../../styles/design-find.css';
import { Fragment, useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { MagnifyingGlass } from '@phosphor-icons/react';
import { REVIEW_STATE_LABEL, reviewStateOf } from '../../lib/design/changes';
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

function Name({ name, ranges }: { name: string; ranges: FoundPage['ranges'] }) {
  const parts = [];
  let at = 0;
  for (const [s, e] of ranges) {
    if (s > at) parts.push(name.slice(at, s));
    parts.push(<mark key={s}>{name.slice(s, e)}</mark>);
    at = e;
  }
  parts.push(name.slice(at));
  return <span className="design-find-name">{parts}</span>;
}

/**
 * Find a page (Design viewer · Find page dialog): opened from Search pages or `/`. An editable
 * combobox with list autocomplete (WAI-ARIA APG); focus stays in the input, arrows move the
 * active option, Enter opens it, Esc closes and the browser returns focus to the opener.
 */
export function FindPageDialog({ open, pages, folders, currentId, recentIds, onSelect, onClose }: {
  open: boolean; pages: DesignPageSummary[]; folders: DesignFolder[]; currentId: string | null;
  recentIds: string[]; onSelect: (id: string) => void; onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const listId = useId();

  useEffect(() => {
    const el = dialog.current;
    if (!el) return;
    if (open && !el.open) {
      setQuery('');
      setActive(0);
      el.showModal();
      input.current?.focus();
    } else if (!open && el.open) el.close();
  }, [open]);

  const found = findPages(pages, folders, query);
  const byId = new Map(found.map((r) => [r.page.id, r]));
  const recent = query.trim() ? [] : recentIds.map((id) => byId.get(id)).filter((r) => r !== undefined).slice(0, RECENT_SHOWN);
  const groups = recent.length ? [{ key: 'r', label: 'Recent', items: recent }, { key: 'a', label: 'All pages', items: found }]
    : [{ key: 'a', label: '', items: found }];
  const options = groups.flatMap((g) => g.items.map((r) => ({ id: `${listId}-${g.key}-${r.page.id}`, found: r })));
  const index = Math.min(active, options.length - 1);
  const current = options[index];

  useEffect(() => {
    if (current) document.getElementById(current.id)?.scrollIntoView?.({ block: 'nearest' });
  }, [current?.id]);

  function pick(id: string) {
    onSelect(id);
    onClose();
  }

  function onKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    const n = options.length;
    const move = { ArrowDown: index + 1, ArrowUp: index - 1, Home: 0, End: n - 1 }[e.key];
    if (move !== undefined && n) {
      e.preventDefault();
      setActive((move + n) % n);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (current) pick(current.found.page.id);
    }
  }

  const count = found.length;
  return (
    <dialog ref={dialog} className="design-find" aria-label="Find a page" onClose={onClose}
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="design-find-field">
        <MagnifyingGlass aria-hidden className="design-find-icon" />
        <input ref={input} type="text" role="combobox" aria-expanded="true" aria-controls={listId} aria-autocomplete="list"
          aria-activedescendant={current?.id} aria-label="Search pages" autoComplete="off" spellCheck={false}
          value={query} onChange={(e) => { setQuery(e.target.value); setActive(0); }} onKeyDown={onKeyDown} />
        <kbd aria-hidden>Esc</kbd>
      </div>
      <p className="design-find-count" role="status">{count} {count === 1 ? 'page' : 'pages'}</p>
      {count ? (
        <ul id={listId} className="design-find-list" role="listbox" aria-label="Pages">
          {groups.map((g) => (
            <Fragment key={g.key}>
              {g.label && <li role="presentation" className="design-find-group">{g.label}</li>}
              {g.items.map((r) => {
                const id = `${listId}-${g.key}-${r.page.id}`;
                const state = reviewStateOf(r.page);
                const meta = r.page.id === currentId ? 'Open now' : state !== 'none' ? REVIEW_STATE_LABEL[state] : null;
                return (
                  <li key={id} id={id} role="option" aria-selected={id === current?.id} className="design-find-option"
                    onPointerMove={() => setActive(options.findIndex((o) => o.id === id))}
                    onMouseDown={(e) => e.preventDefault()} onClick={() => pick(r.page.id)}>
                    <span className="design-find-text">
                      <Name name={r.page.name} ranges={r.ranges} />
                      {r.path.length > 0 && <span className="design-find-path">{r.path.join(' / ')}</span>}
                    </span>
                    {meta && <span className="design-find-meta" data-state={r.page.id === currentId ? 'open' : state}>{meta}</span>}
                  </li>
                );
              })}
            </Fragment>
          ))}
        </ul>
      ) : <p className="design-find-empty">No matching pages</p>}
      <p className="design-find-hint">Arrow keys to move · Enter to open · Esc to close</p>
    </dialog>
  );
}
