import { useEffect, useRef, useState, type DragEvent, type KeyboardEvent } from 'react';
import type { DesignPageSummary } from '../../types/design';
import { Button } from '../Button';
import { MoreVerticalIcon, NewTaskIcon } from '../icons';

interface PagesPanelProps {
  pages: DesignPageSummary[];
  currentId: string | null;
  readOnly: boolean;
  /** Open comment threads per page id. */
  commentCounts?: Record<string, number>;
  onSelect: (id: string) => void;
  onAdd: (name: string) => void;
  onRename: (id: string, name: string) => void;
  onDelete: (page: DesignPageSummary) => void;
  /** Moves a page to `toIndex` in the full list (Components stays first). */
  onReorder: (id: string, toIndex: number) => void;
}

export function PagesPanel({
  pages,
  currentId,
  readOnly,
  commentCounts,
  onSelect,
  onAdd,
  onRename,
  onDelete,
  onReorder,
}: PagesPanelProps) {
  const [adding, setAdding] = useState(false);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [draftName, setDraftName] = useState('');
  const [dragId, setDragId] = useState<string | null>(null);
  const [dropIndex, setDropIndex] = useState<number | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (adding || renamingId) {
      inputRef.current?.focus();
      inputRef.current?.select();
    }
  }, [adding, renamingId]);

  function startAdd() {
    const n = pages.filter((p) => p.kind === 'screen').length + 1;
    setDraftName(`Page ${n}`);
    setRenamingId(null);
    setAdding(true);
  }

  function commit() {
    const name = draftName.trim();
    if (adding && name) onAdd(name);
    if (renamingId && name) onRename(renamingId, name);
    setAdding(false);
    setRenamingId(null);
  }

  function onNameKey(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Enter') commit();
    if (e.key === 'Escape') {
      setAdding(false);
      setRenamingId(null);
    }
  }

  function onRowKey(e: KeyboardEvent<HTMLButtonElement>, page: DesignPageSummary, index: number) {
    if (readOnly || page.kind === 'components' || !e.altKey) return;
    if (e.key === 'ArrowUp' && index > 1) {
      e.preventDefault();
      onReorder(page.id, index - 1);
    } else if (e.key === 'ArrowDown' && index < pages.length - 1) {
      e.preventDefault();
      onReorder(page.id, index + 1);
    }
  }

  function onDragOver(e: DragEvent<HTMLLIElement>, index: number) {
    if (!dragId || index === 0) return;
    e.preventDefault();
    setDropIndex(index);
  }

  function onDrop() {
    if (dragId && dropIndex !== null) onReorder(dragId, dropIndex);
    setDragId(null);
    setDropIndex(null);
  }

  return (
    <section className="design-panel design-pages" aria-label="Pages">
      <header className="design-panel-head">
        <h2>Pages</h2>
        {!readOnly && (
          <Button size="sm" variant="secondary" onClick={startAdd} title="Add page">
            <NewTaskIcon className="arc-icon" />
            <span className="sr-only">Add page</span>
          </Button>
        )}
      </header>
      <ul className="design-page-list">
        {pages.map((page, index) => (
          <li
            key={page.id}
            className={`design-page-row${page.id === currentId ? ' is-current' : ''}${
              dropIndex === index && dragId !== page.id ? ' is-drop' : ''
            }`}
            draggable={!readOnly && page.kind !== 'components' && renamingId !== page.id}
            onDragStart={() => setDragId(page.id)}
            onDragOver={(e) => onDragOver(e, index)}
            onDrop={onDrop}
            onDragEnd={() => {
              setDragId(null);
              setDropIndex(null);
            }}
          >
            {renamingId === page.id ? (
              <input
                ref={inputRef}
                className="design-inline-input"
                aria-label="Page name"
                value={draftName}
                onChange={(e) => setDraftName(e.target.value)}
                onKeyDown={onNameKey}
                onBlur={commit}
              />
            ) : (
              <button
                type="button"
                className="design-page-main"
                aria-current={page.id === currentId ? 'page' : undefined}
                aria-keyshortcuts={page.kind === 'screen' && !readOnly ? 'Alt+ArrowUp Alt+ArrowDown' : undefined}
                onClick={() => onSelect(page.id)}
                onDoubleClick={() => {
                  if (readOnly) return;
                  setDraftName(page.name);
                  setRenamingId(page.id);
                }}
                onKeyDown={(e) => onRowKey(e, page, index)}
              >
                {page.name}
                {(commentCounts?.[page.id] ?? 0) > 0 && (
                  <span className="design-page-badge" aria-label={`${commentCounts?.[page.id]} open comments`}>
                    {commentCounts?.[page.id]}
                  </span>
                )}
              </button>
            )}
            {!readOnly && renamingId !== page.id && (
              <details
                className="design-menu"
                onBlur={(e) => {
                  if (!e.currentTarget.contains(e.relatedTarget as Node | null)) e.currentTarget.open = false;
                }}
              >
                <summary aria-label={`Options for ${page.name}`}>
                  <MoreVerticalIcon className="arc-icon" />
                </summary>
                <div className="design-menu-list">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.currentTarget.closest('details')!.open = false;
                      setDraftName(page.name);
                      setRenamingId(page.id);
                    }}
                  >
                    Rename
                  </button>
                  {page.kind === 'screen' && (
                    <button
                      type="button"
                      className="is-danger"
                      onClick={(e) => {
                        e.currentTarget.closest('details')!.open = false;
                        onDelete(page);
                      }}
                    >
                      Delete
                    </button>
                  )}
                </div>
              </details>
            )}
          </li>
        ))}
        {adding && (
          <li className="design-page-row">
            <input
              ref={inputRef}
              className="design-inline-input"
              aria-label="New page name"
              value={draftName}
              onChange={(e) => setDraftName(e.target.value)}
              onKeyDown={onNameKey}
              onBlur={commit}
            />
          </li>
        )}
      </ul>
    </section>
  );
}
