import { useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { flushSync } from 'react-dom';
import {
  DndContext,
  PointerSensor,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragMoveEvent,
} from '@dnd-kit/core';
import type { DesignDoc, DesignNode } from '../../types/design';
import { GroupLabel, Icon, IconButton, Input, Pressable } from 'arc-frontend/react';

type DropPos = 'before' | 'inside' | 'after';

interface Row {
  node: DesignNode;
  parentId: string | null;
  /** Index in the parent's children array (z-order, last is on top). */
  index: number;
  depth: number;
  siblings: number;
}

/** Height of `.design-layer-row` in design-pages.css; the two must match. */
const ROW_H = 29;
/** Rows mounted past each edge, so scrolling and tabbing never reach a gap. */
const OVERSCAN = 10;

const TYPE_ICON = {
  board: 'tool-board',
  rect: 'tool-rect',
  ellipse: 'tool-ellipse',
  text: 'type',
  image: 'image',
  group: 'states',
  path: 'design',
  bool: 'bool-union',
  instance: 'tool-component',
} as const;

interface LayersPanelProps {
  doc: DesignDoc;
  selection: string[];
  readOnly: boolean;
  onSelect: (ids: string[]) => void;
  onRename: (id: string, name: string) => void;
  onToggle: (id: string, key: 'visible' | 'locked') => void;
  onReorder: (id: string, parentId: string | null, index: number) => void;
}

function LayerRow({
  row,
  top,
  selected,
  expanded,
  hint,
  readOnly,
  onToggleExpand,
  onClick,
  onRename,
  onToggle,
  onKeyNav,
}: {
  row: Row;
  top: number;
  selected: boolean;
  expanded: boolean;
  hint: DropPos | null;
  readOnly: boolean;
  onToggleExpand: () => void;
  onClick: (additive: boolean) => void;
  onRename: (name: string) => void;
  onToggle: (key: 'visible' | 'locked') => void;
  onKeyNav: (e: KeyboardEvent<HTMLElement>) => void;
}) {
  const { node } = row;
  const inner = Boolean(node.view?.inner);
  const drag = useDraggable({ id: node.id, disabled: readOnly || inner });
  const drop = useDroppable({ id: node.id });
  const [renaming, setRenaming] = useState(false);
  const [name, setName] = useState(node.name);
  const input = useRef<HTMLInputElement>(null);
  const isComponent = Boolean(node.mainComponentId || (node.view?.instanceOf && !inner));
  const icon = isComponent ? 'tool-component' : TYPE_ICON[node.type];
  const container = node.type === 'board' || node.type === 'group' || node.type === 'bool';

  useEffect(() => {
    if (renaming) {
      input.current?.focus();
      input.current?.select();
    }
  }, [renaming]);

  function finishRename() {
    const next = name.trim();
    if (next && next !== node.name) onRename(next);
    setRenaming(false);
  }

  return (
    <div
      ref={(el) => {
        drag.setNodeRef(el);
        drop.setNodeRef(el);
      }}
      className={`design-layer-row${selected ? ' is-selected' : ''}${node.visible ? '' : ' is-hidden'}${
        drag.isDragging ? ' is-dragging' : ''
      }${hint ? ` is-drop-${hint}` : ''}${node.view?.instanceOf ? ' is-copy' : ''}${node.mainComponentId ? ' is-main' : ''}`}
      style={{ top, paddingLeft: 6 + row.depth * 14 }}
      data-layer-row={node.id}
    >
      {container ? (
        <IconButton size="xs" variant="quiet" icon={expanded ? 'chevron-down' : 'chevron-right'}
          label={expanded ? `Collapse ${node.name}` : `Expand ${node.name}`} aria-expanded={expanded} onClick={onToggleExpand} />
      ) : (
        <span className="design-layer-caret" aria-hidden="true" />
      )}
      {renaming ? (
        <Input
          ref={input}
          size="sm"
          aria-label="Layer name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          onBlur={finishRename}
          onKeyDown={(e) => {
            if (e.key === 'Enter') finishRename();
            if (e.key === 'Escape') setRenaming(false);
          }}
        />
      ) : (
        <Pressable
          className="design-layer-main"
          {...drag.attributes}
          {...drag.listeners}
          aria-pressed={selected}
          aria-keyshortcuts="F2"
          tabIndex={0}
          onClick={(e) => onClick(e.shiftKey || e.metaKey || e.ctrlKey)}
          onDoubleClick={() => {
            if (readOnly || inner) return;
            setName(node.name);
            setRenaming(true);
          }}
          onKeyDown={(e) => {
            if (e.key === 'F2' && !readOnly && !inner) {
              setName(node.name);
              setRenaming(true);
              return;
            }
            onKeyNav(e);
          }}
        >
          <Icon name={icon} />
          <span className="design-layer-name">{node.name}</span>
        </Pressable>
      )}
      {!readOnly && (
        <>
          <IconButton size="xs" variant="quiet" icon={node.visible ? 'eye' : 'eye-off'}
            label={node.visible ? `Hide ${node.name}` : `Show ${node.name}`} aria-pressed={!node.visible} onClick={() => onToggle('visible')} />
          {!inner && <IconButton size="xs" variant="quiet" icon={node.locked ? 'lock' : 'unlock'}
            label={node.locked ? `Unlock ${node.name}` : `Lock ${node.name}`} aria-pressed={node.locked} onClick={() => onToggle('locked')} />}
        </>
      )}
    </div>
  );
}

export function LayersPanel({ doc, selection, readOnly, onSelect, onRename, onToggle, onReorder }: LayersPanelProps) {
  const [collapsed, setCollapsed] = useState<Set<string>>(() => new Set());
  const [hint, setHint] = useState<{ id: string; pos: DropPos } | null>(null);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }));
  const listRef = useRef<HTMLDivElement>(null);

  const rows = useMemo(() => {
    const out: Row[] = [];
    const walk = (nodes: DesignNode[], parentId: string | null, depth: number) => {
      // Topmost layer first, like Penpot.
      for (let i = nodes.length - 1; i >= 0; i -= 1) {
        const node = nodes[i];
        out.push({ node, parentId, index: i, depth, siblings: nodes.length });
        if (node.children && !collapsed.has(node.id)) walk(node.children, node.id, depth + 1);
      }
    };
    walk(doc.nodes, null, 0);
    return out;
  }, [doc.nodes, collapsed]);

  // A component copy brings every hidden icon glyph with it, so a small page can have tens of
  // thousands of rows. Only the rows in view are mounted, plus the one being focused or dragged.
  const [view, setView] = useState({ first: 0, count: 0 });
  const [pinned, setPinned] = useState<string | null>(null);

  function updateView() {
    const el = listRef.current;
    if (!el) return;
    const first = Math.floor(el.scrollTop / ROW_H);
    const count = Math.ceil(el.clientHeight / ROW_H) + 1;
    setView((prev) => (prev.first === first && prev.count === count ? prev : { first, count }));
  }

  useLayoutEffect(() => {
    updateView();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(updateView);
    observer.observe(listRef.current!);
    return () => observer.disconnect();
  }, []);

  const start = Math.max(0, view.first - OVERSCAN);
  const end = view.first + view.count + OVERSCAN;
  const mounted = rows.flatMap((row, at) => ((at >= start && at < end) || row.node.id === pinned ? [{ row, at }] : []));

  function dropPosition(e: DragMoveEvent | DragEndEvent): DropPos | null {
    const over = e.over;
    const start = e.activatorEvent as PointerEvent;
    if (!over || !('clientY' in start)) return null;
    const y = start.clientY + e.delta.y;
    const ratio = (y - over.rect.top) / Math.max(1, over.rect.height);
    const target = rows.find((r) => r.node.id === over.id);
    const container = target?.node.type === 'board' || target?.node.type === 'group';
    if (container) return ratio < 0.25 ? 'before' : ratio > 0.75 ? 'after' : 'inside';
    return ratio < 0.5 ? 'before' : 'after';
  }

  function onDragMove(e: DragMoveEvent) {
    const pos = dropPosition(e);
    setHint(e.over && pos && e.over.id !== e.active.id ? { id: String(e.over.id), pos } : null);
  }

  function onDragEnd(e: DragEndEvent) {
    const pos = dropPosition(e);
    setHint(null);
    if (!e.over || !pos || e.over.id === e.active.id) return;
    const target = rows.find((r) => r.node.id === e.over!.id);
    if (!target) return;
    const id = String(e.active.id);
    if (pos === 'inside') {
      onReorder(id, target.node.id, target.node.children?.length ?? 0);
    } else {
      // "before" is visually above, which is later in the children array.
      onReorder(id, target.parentId, pos === 'before' ? target.index + 1 : target.index);
    }
  }

  function onKeyNav(e: KeyboardEvent<HTMLElement>, at: number) {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    const next = rows[at + (e.key === 'ArrowDown' ? 1 : -1)]?.node.id;
    if (!next) return;
    e.preventDefault();
    // The next row may be out of view and not mounted yet; focusing it scrolls it in.
    flushSync(() => setPinned(next));
    [...listRef.current!.querySelectorAll<HTMLElement>('[data-layer-row]')]
      .find((el) => el.dataset.layerRow === next)
      ?.querySelector<HTMLElement>('.design-layer-main')
      ?.focus();
  }

  return (
    <section className="design-layers" aria-label="Layers">
      <GroupLabel text="Layers" />
      <DndContext sensors={sensors} onDragStart={(e) => setPinned(String(e.active.id))} onDragMove={onDragMove} onDragEnd={onDragEnd} onDragCancel={() => setHint(null)}>
        <div ref={listRef} className="design-layer-list" role="group" aria-label="Layer tree" onScroll={updateView}
          onFocus={(e) => setPinned(e.target.closest<HTMLElement>('[data-layer-row]')?.dataset.layerRow ?? null)}>
          {rows.length === 0 && <p className="design-panel-empty">No layers yet.</p>}
          <div className="design-layer-rows" style={{ height: rows.length * ROW_H }}>
            {mounted.map(({ row, at }) => (
              <LayerRow
                key={row.node.id}
                row={row}
                top={at * ROW_H}
                selected={selection.includes(row.node.id)}
                expanded={!collapsed.has(row.node.id)}
                hint={hint?.id === row.node.id ? hint.pos : null}
                readOnly={readOnly}
                onToggleExpand={() =>
                  setCollapsed((prev) => {
                    const next = new Set(prev);
                    if (next.has(row.node.id)) next.delete(row.node.id);
                    else next.add(row.node.id);
                    return next;
                  })
                }
                onClick={(additive) =>
                  onSelect(
                    additive
                      ? selection.includes(row.node.id)
                        ? selection.filter((s) => s !== row.node.id)
                        : [...selection, row.node.id]
                      : [row.node.id],
                  )
                }
                onRename={(name) => onRename(row.node.id, name)}
                onToggle={(key) => onToggle(row.node.id, key)}
                onKeyNav={(e) => onKeyNav(e, at)}
              />
            ))}
          </div>
        </div>
      </DndContext>
    </section>
  );
}
