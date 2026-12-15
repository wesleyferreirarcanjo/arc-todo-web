import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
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
import {
  CaretDownIcon,
  CaretRightIcon,
  HideIcon,
  LockIcon,
  ShowIcon,
  ToolBoardIcon,
  ToolEllipseIcon,
  ToolComponentIcon,
  ToolGroupIcon,
  ToolImageIcon,
  ToolPenIcon,
  BoolUnionIcon,
  ToolRectIcon,
  ToolTextIcon,
  UnlockIcon,
} from '../icons';

type DropPos = 'before' | 'inside' | 'after';

interface Row {
  node: DesignNode;
  parentId: string | null;
  /** Index in the parent's children array (z-order, last is on top). */
  index: number;
  depth: number;
  siblings: number;
}

const TYPE_ICON = {
  board: ToolBoardIcon,
  rect: ToolRectIcon,
  ellipse: ToolEllipseIcon,
  text: ToolTextIcon,
  image: ToolImageIcon,
  group: ToolGroupIcon,
  path: ToolPenIcon,
  bool: BoolUnionIcon,
  instance: ToolComponentIcon,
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
  const Icon = isComponent ? ToolComponentIcon : TYPE_ICON[node.type];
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
      style={{ paddingLeft: 6 + row.depth * 14 }}
      data-layer-row={node.id}
    >
      {container ? (
        <button
          type="button"
          className="design-layer-caret"
          aria-label={expanded ? `Collapse ${node.name}` : `Expand ${node.name}`}
          aria-expanded={expanded}
          onClick={onToggleExpand}
        >
          {expanded ? <CaretDownIcon className="arc-icon" /> : <CaretRightIcon className="arc-icon" />}
        </button>
      ) : (
        <span className="design-layer-caret" aria-hidden="true" />
      )}
      {renaming ? (
        <input
          ref={input}
          className="design-inline-input"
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
        <button
          type="button"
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
          <Icon className="arc-icon" />
          <span className="design-layer-name">{node.name}</span>
        </button>
      )}
      {!readOnly && (
        <>
          <button
            type="button"
            className="design-layer-toggle"
            aria-label={node.visible ? `Hide ${node.name}` : `Show ${node.name}`}
            aria-pressed={!node.visible}
            onClick={() => onToggle('visible')}
          >
            {node.visible ? <ShowIcon className="arc-icon" /> : <HideIcon className="arc-icon" />}
          </button>
          {!inner && (
          <button
            type="button"
            className="design-layer-toggle"
            aria-label={node.locked ? `Unlock ${node.name}` : `Lock ${node.name}`}
            aria-pressed={node.locked}
            onClick={() => onToggle('locked')}
          >
            {node.locked ? <LockIcon className="arc-icon" /> : <UnlockIcon className="arc-icon" />}
          </button>
          )}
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

  function onKeyNav(e: KeyboardEvent<HTMLElement>) {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    const buttons = [...(listRef.current?.querySelectorAll<HTMLElement>('.design-layer-main') ?? [])];
    const at = buttons.indexOf(e.currentTarget);
    const next = buttons[at + (e.key === 'ArrowDown' ? 1 : -1)];
    if (next) {
      e.preventDefault();
      next.focus();
    }
  }

  return (
    <section className="design-panel design-layers" aria-label="Layers">
      <header className="design-panel-head">
        <h2>Layers</h2>
      </header>
      <DndContext sensors={sensors} onDragMove={onDragMove} onDragEnd={onDragEnd} onDragCancel={() => setHint(null)}>
        <div ref={listRef} className="design-layer-list" role="group" aria-label="Layer tree">
          {rows.length === 0 && <p className="design-panel-empty">No layers yet.</p>}
          {rows.map((row) => (
            <LayerRow
              key={row.node.id}
              row={row}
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
              onKeyNav={onKeyNav}
            />
          ))}
        </div>
      </DndContext>
    </section>
  );
}
