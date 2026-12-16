import { useMemo, useRef, useState } from 'react';
import { fullName } from '../../lib/design/components';
import type { DesignComponent } from '../../types/design';
import { Button } from '../Button';
import { ToolComponentIcon } from '../icons';
import { COMPONENT_DRAG_TYPE } from './Canvas';

interface AssetsPanelProps {
  components: DesignComponent[];
  readOnly: boolean;
  onPlace: (componentId: string) => void;
  onRename: (componentId: string, fullName: string) => void;
  onShowMain: (componentId: string) => void;
}

function AssetRow({
  c,
  readOnly,
  onPlace,
  onRename,
  onShowMain,
}: { c: DesignComponent } & Omit<AssetsPanelProps, 'components'>) {
  const [renaming, setRenaming] = useState(false);
  const [name, setName] = useState(c.name);
  const input = useRef<HTMLInputElement>(null);
  const deleted = Boolean(c.deleted_at);

  function finish() {
    const next = name.trim();
    if (next && next !== c.name) onRename(c.id, c.path ? `${c.path} / ${next}` : next);
    setRenaming(false);
  }

  return (
    <li
      className={`design-asset-row${deleted ? ' is-deleted' : ''}`}
      draggable={!readOnly && !deleted && !renaming}
      onDragStart={(e) => {
        e.dataTransfer.setData(COMPONENT_DRAG_TYPE, c.id);
        e.dataTransfer.effectAllowed = 'copy';
      }}
    >
      <ToolComponentIcon className="arc-icon" />
      {renaming ? (
        <input
          ref={input}
          autoFocus
          className="design-inline-input"
          aria-label="Component name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          onBlur={finish}
          onKeyDown={(e) => {
            if (e.key === 'Enter') finish();
            if (e.key === 'Escape') setRenaming(false);
          }}
        />
      ) : (
        <button
          type="button"
          className="design-asset-name"
          title={deleted ? 'Main component deleted' : 'Double-click to rename'}
          onDoubleClick={() => {
            if (readOnly) return;
            setName(c.name);
            setRenaming(true);
          }}
          onKeyDown={(e) => {
            if (e.key === 'F2' && !readOnly) {
              setName(c.name);
              setRenaming(true);
            }
          }}
        >
          {c.name}
          {deleted && <span className="design-asset-flag"> (deleted)</span>}
        </button>
      )}
      {!readOnly && !deleted && (
        <Button size="sm" variant="secondary" onClick={() => onPlace(c.id)} aria-label={`Place ${fullName(c)}`}>
          Place
        </Button>
      )}
      {!deleted && (
        <Button size="sm" variant="secondary" onClick={() => onShowMain(c.id)} aria-label={`Show main component of ${fullName(c)}`}>
          Show
        </Button>
      )}
    </li>
  );
}

export function AssetsPanel({ components, readOnly, onPlace, onRename, onShowMain }: AssetsPanelProps) {
  const [query, setQuery] = useState('');
  const groups = useMemo(() => {
    const q = query.trim().toLowerCase();
    const map = new Map<string, DesignComponent[]>();
    for (const c of components) {
      if (c.deleted_at && !q) continue;
      if (q && !fullName(c).toLowerCase().includes(q)) continue;
      map.set(c.path, [...(map.get(c.path) ?? []), c]);
    }
    return [...map.entries()].sort(([a], [b]) => a.localeCompare(b));
  }, [components, query]);

  return (
    <section className="design-panel design-assets" aria-label="Assets">
      <div className="design-assets-search">
        <input
          type="search"
          aria-label="Search components"
          placeholder="Search components"
          autoComplete="off"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </div>
      {components.length === 0 && (
        <p className="design-panel-empty">No components yet. Select layers and press Ctrl+K.</p>
      )}
      {components.length > 0 && groups.length === 0 && <p className="design-panel-empty">No match.</p>}
      <div className="design-asset-list">
        {groups.map(([path, list]) => (
          <div key={path || '_'} role="group" aria-label={path || 'Components'}>
            {path && <h3 className="design-asset-path">{path}</h3>}
            <ul>
              {list.map((c) => (
                <AssetRow key={c.id} c={c} readOnly={readOnly} onPlace={onPlace} onRename={onRename} onShowMain={onShowMain} />
              ))}
            </ul>
          </div>
        ))}
      </div>
    </section>
  );
}
