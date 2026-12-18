import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { motion } from 'framer-motion';
import { ArrowDown, ArrowUp } from '@phosphor-icons/react';
import { fetchPresentationSlideUrl } from '../../lib/api/design';
import { moveSlide } from '../../lib/design/presentation';
import { useMotionTransition } from '../../lib/motion/useMotionTransition';
import type { DesignPresentationSlide } from '../../types/design';
import { Button } from '../Button';
import { TrashIcon } from '../icons';
import type { PresentPage } from './usePresentations';

const DRAG_THRESHOLD_PX = 4;

export const slideKey = (s: Pick<DesignPresentationSlide, 'page_id' | 'board_id'>) => `${s.page_id}/${s.board_id}`;

export function slideName(slide: DesignPresentationSlide, catalog: PresentPage[]): string {
  const page = catalog.find((p) => p.id === slide.page_id);
  const board = page?.boards?.find((b) => b.id === slide.board_id);
  if (!page) return 'Page removed';
  if (!page.boards) return page.name;
  return board ? `${page.name} · ${board.name}` : `${page.name} · Board removed`;
}

interface ImageSource {
  orgId: string;
  projectId: string;
  presentationId: string;
  /** Built time; null when the deck has no fresh build to show. */
  builtAt: string | null;
}

/** A built slide image, or a neutral placeholder naming the board. */
export function SlideImage({ source, n, label, className }: { source: ImageSource; n: number; label: string; className: string }) {
  const [url, setUrl] = useState<string | null>(null);
  const { orgId, projectId, presentationId, builtAt } = source;

  useEffect(() => {
    setUrl(null);
    if (!builtAt) return;
    let alive = true;
    let objectUrl: string | null = null;
    fetchPresentationSlideUrl(orgId, projectId, presentationId, n).then(
      (next) => {
        objectUrl = next;
        if (alive) setUrl(next);
        else URL.revokeObjectURL(next);
      },
      // The placeholder stays; the next build retries.
      () => undefined,
    );
    return () => {
      alive = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [orgId, projectId, presentationId, builtAt, n]);

  return url
    ? <img className={className} src={url} alt={label} />
    : <span className={`${className} is-placeholder`}>{label}</span>;
}

interface SlidesProps {
  slides: DesignPresentationSlide[];
  catalog: PresentPage[];
  source: ImageSource;
  selected: number;
  onSelect: (index: number) => void;
  onChange: (slides: DesignPresentationSlide[]) => void;
}

export function PresentationSlides({ slides, catalog, source, selected, onSelect, onChange }: SlidesProps) {
  const { fast, reducedMotion } = useMotionTransition();
  const listRef = useRef<HTMLOListElement>(null);
  const drag = useRef<{ from: number; startY: number; active: boolean } | null>(null);
  const suppressClick = useRef(false);
  const [dragging, setDragging] = useState<number | null>(null);
  const [dropAt, setDropAt] = useState<number | null>(null);
  const [announcement, setAnnouncement] = useState('');
  const [focusKey, setFocusKey] = useState<string | null>(null);

  useEffect(() => {
    if (!focusKey) return;
    listRef.current
      ?.querySelector<HTMLElement>(`[data-slide-key="${CSS.escape(focusKey)}"] .present-slide-main`)
      ?.focus();
    setFocusKey(null);
  }, [focusKey]);

  function move(from: number, to: number) {
    const next = moveSlide(slides, from, to);
    if (next === slides) return;
    onChange(next);
    if (selected === from) onSelect(to);
    setFocusKey(slideKey(slides[from]));
    setAnnouncement(`Slide moved to position ${to + 1} of ${slides.length}`);
  }

  function remove(index: number) {
    const next = slides.filter((_, i) => i !== index);
    onChange(next);
    onSelect(Math.min(selected, Math.max(0, next.length - 1)));
    const neighbour = next[index] ?? next[index - 1];
    if (neighbour) setFocusKey(slideKey(neighbour));
    setAnnouncement(`Slide removed. ${next.length} slides left`);
  }

  function cancelDrag() {
    drag.current = null;
    setDragging(null);
    setDropAt(null);
  }

  // Escape cancels a drag without closing the dialog: capture runs before the Modal's handler.
  useEffect(() => {
    if (dragging === null) return;
    function onKey(event: KeyboardEvent) {
      if (event.key !== 'Escape') return;
      event.stopPropagation();
      suppressClick.current = true;
      cancelDrag();
      setAnnouncement('Move cancelled');
    }
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [dragging]);

  function onPointerDown(event: ReactPointerEvent<HTMLButtonElement>, index: number) {
    if (event.button !== 0) return;
    drag.current = { from: index, startY: event.clientY, active: false };
    event.currentTarget.setPointerCapture?.(event.pointerId);
  }

  function onPointerMove(event: ReactPointerEvent<HTMLButtonElement>) {
    const state = drag.current;
    if (!state) return;
    if (!state.active) {
      if (Math.abs(event.clientY - state.startY) < DRAG_THRESHOLD_PX) return;
      state.active = true;
      setDragging(state.from);
    }
    const rows = Array.from(listRef.current?.querySelectorAll<HTMLElement>('[data-slide-key]') ?? []);
    setDropAt(rows.filter((row) => {
      const rect = row.getBoundingClientRect();
      return rect.top + rect.height / 2 < event.clientY;
    }).length);
  }

  function onPointerUp() {
    const state = drag.current;
    if (state?.active) {
      suppressClick.current = true;
      if (dropAt !== null) move(state.from, dropAt > state.from ? dropAt - 1 : dropAt);
    }
    cancelDrag();
  }

  if (slides.length === 0) {
    return <p className="status-message present-slides-empty">No slides yet</p>;
  }

  return (
    <>
      <ol className="present-slides" ref={listRef} aria-label="Slides">
        {slides.map((slide, index) => {
          const key = slideKey(slide);
          const name = slideName(slide, catalog);
          const dropClass = dropAt === index && dragging !== null ? ' is-drop-before'
            : dropAt === slides.length && index === slides.length - 1 && dragging !== null ? ' is-drop-after' : '';
          return (
            <motion.li key={key} data-slide-key={key} layout={reducedMotion ? false : 'position'} transition={fast}
              className={`present-slide${index === selected ? ' is-selected' : ''}${dragging === index ? ' is-dragging' : ''}${dropClass}`}>
              <button type="button" className="present-slide-main" aria-pressed={index === selected}
                aria-label={`Slide ${index + 1}: ${name}`} aria-keyshortcuts="Alt+ArrowUp Alt+ArrowDown"
                onClick={() => {
                  if (suppressClick.current) { suppressClick.current = false; return; }
                  onSelect(index);
                }}
                onPointerDown={(e) => onPointerDown(e, index)} onPointerMove={onPointerMove}
                onPointerUp={onPointerUp} onPointerCancel={cancelDrag}
                onKeyDown={(e) => {
                  if (!e.altKey || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return;
                  e.preventDefault();
                  move(index, index + (e.key === 'ArrowUp' ? -1 : 1));
                }}>
                <span className="present-slide-n">{index + 1}</span>
                <SlideImage className="present-thumb" source={source} n={index + 1} label={name} />
                <span className="present-slide-name">{name}</span>
              </button>
              <label className="present-caption">
                Caption
                <input value={slide.caption} maxLength={280}
                  onChange={(e) => onChange(slides.map((s, i) => (i === index ? { ...s, caption: e.target.value } : s)))} />
              </label>
              <div className="present-slide-tools">
                <button type="button" className="icon-btn icon-btn-quiet" disabled={index === 0}
                  aria-label={`Move slide ${index + 1} up`} title="Move up (Alt+Arrow Up)" onClick={() => move(index, index - 1)}>
                  <ArrowUp className="icon-btn-glyph" weight="duotone" aria-hidden />
                </button>
                <button type="button" className="icon-btn icon-btn-quiet" disabled={index === slides.length - 1}
                  aria-label={`Move slide ${index + 1} down`} title="Move down (Alt+Arrow Down)" onClick={() => move(index, index + 1)}>
                  <ArrowDown className="icon-btn-glyph" weight="duotone" aria-hidden />
                </button>
                <button type="button" className="icon-btn icon-btn-quiet" aria-label={`Remove slide ${index + 1}`}
                  title="Remove slide" onClick={() => remove(index)}>
                  <TrashIcon className="icon-btn-glyph" />
                </button>
              </div>
            </motion.li>
          );
        })}
      </ol>
      <p className="sr-only" aria-live="polite">{announcement}</p>
    </>
  );
}

/** Pages grouped, boards as checkboxes; the widest board of each page is marked Suggested. */
export function SlidePicker({ catalog, error, slides, onAdd, onCancel }: {
  catalog: PresentPage[];
  error: string | null;
  slides: DesignPresentationSlide[];
  onAdd: (slides: DesignPresentationSlide[]) => void;
  onCancel: () => void;
}) {
  const [picked, setPicked] = useState<string[]>([]);
  const inDeck = new Set(slides.map(slideKey));
  const loading = catalog.some((p) => !p.boards);

  function add() {
    const order = catalog.flatMap((p) => (p.boards ?? []).map((b) => slideKey({ page_id: p.id, board_id: b.id })));
    onAdd(order.filter((k) => picked.includes(k)).map((k) => {
      const [page_id, board_id] = k.split('/');
      return { page_id, board_id, caption: '' };
    }));
  }

  return (
    <div className="present-picker" role="group" aria-label="Add slides">
      {error && <p className="alert alert-error" role="alert">{error}</p>}
      {loading && !error && <p className="status-message" role="status">Loading boards…</p>}
      {catalog.map((page) => {
        const boards = [...(page.boards ?? [])].sort((a, b) => b.w - a.w);
        if (!page.boards) return null;
        return (
          <fieldset key={page.id} className="present-picker-page">
            <legend>{page.name}</legend>
            {boards.length === 0 && <p className="status-message">No boards</p>}
            {boards.map((board, i) => {
              const key = slideKey({ page_id: page.id, board_id: board.id });
              const added = inDeck.has(key);
              return (
                <label key={board.id} className="checkbox-field">
                  <input type="checkbox" disabled={added} checked={added || picked.includes(key)}
                    onChange={(e) => setPicked((prev) => (e.target.checked ? [...prev, key] : prev.filter((k) => k !== key)))} />
                  <span>{board.name}</span>
                  <span className="present-meta">{Math.round(board.w)} × {Math.round(board.h)}</span>
                  {added ? <span className="present-meta">Added</span>
                    : i === 0 && boards.length > 1 && <span className="present-badge">Suggested</span>}
                </label>
              );
            })}
          </fieldset>
        );
      })}
      <div className="present-actions">
        <Button variant="secondary" size="sm" disabled={picked.length === 0} onClick={add}>
          {picked.length === 1 ? 'Add 1 slide' : `Add ${picked.length} slides`}
        </Button>
        <Button variant="quiet" size="sm" onClick={onCancel}>Cancel</Button>
      </div>
    </div>
  );
}
