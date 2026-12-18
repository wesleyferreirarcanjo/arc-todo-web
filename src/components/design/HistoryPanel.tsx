import { useId, useState } from 'react';
import type { DesignVersionSummary } from '../../types/design';
import { Button } from '../Button';
import { formatWhen } from './CommentThread';

interface HistoryPanelProps {
  versions: DesignVersionSummary[];
  loading: boolean;
  error: string | null;
  selectedId: string | null;
  saving: boolean;
  onSelect: (id: string) => void;
  onSave: (name: string) => Promise<void>;
}

export function HistoryPanel({ versions, loading, error, selectedId, saving, onSelect, onSave }: HistoryPanelProps) {
  const [naming, setNaming] = useState(false);
  const [name, setName] = useState('');
  const fieldId = useId();

  return (
    <aside className="design-panel design-props design-panel-swap" aria-label="History">
      <header className="design-panel-head">
        <h2>History</h2>
        {!naming && (
          <Button
            size="sm"
            variant="secondary"
            onClick={() => {
              setName(`Version ${formatWhen(new Date().toISOString())}`);
              setNaming(true);
            }}
          >
            Save version
          </Button>
        )}
      </header>
      <div className="design-props-body">
        {naming && (
          <form
            className="design-comment-form design-section"
            onSubmit={(e) => {
              e.preventDefault();
              void onSave(name.trim()).then(() => setNaming(false));
            }}
          >
            <label htmlFor={fieldId}>Version name</label>
            <input id={fieldId} value={name} autoFocus onChange={(e) => setName(e.target.value)} />
            <div className="design-comment-actions">
              <Button size="sm" type="submit" disabled={saving || !name.trim()}>
                Save
              </Button>
              <Button size="sm" variant="secondary" onClick={() => setNaming(false)}>
                Cancel
              </Button>
            </div>
          </form>
        )}
        {error && (
          <p className="design-panel-error" role="alert">
            {error}
          </p>
        )}
        {loading && <p className="design-panel-empty">Loading versions...</p>}
        {!loading && versions.length === 0 && !error && (
          <p className="design-panel-empty">No versions yet. Edits are saved here automatically.</p>
        )}
        <ul className="design-comment-list" aria-busy={loading}>
          {versions.map((v) => (
            <li key={v.id}>
              <button
                type="button"
                className="design-comment-row"
                aria-current={v.id === selectedId ? 'true' : undefined}
                onClick={() => onSelect(v.id)}
              >
                <strong>{v.name ?? 'Autosaved'}</strong>
                <span>
                  {v.agent_name ?? v.author_name ?? 'Unknown'}{v.task_ref && ` · ${v.task_ref}`} · {formatWhen(v.created_at)}
                </span>
              </button>
            </li>
          ))}
        </ul>
      </div>
    </aside>
  );
}

/** Bar above the canvas while an older version is shown. */
export function HistoryPreviewBar({ name, restoring, onRestore, onBack }: {
  name: string | null; restoring: boolean; onRestore: () => void; onBack: () => void;
}) {
  return (
    <div className="design-preview-bar" role="status">
      <span>Viewing {name ?? 'Autosaved version'}</span>
      <Button size="sm" disabled={restoring} onClick={onRestore}>
        {restoring ? 'Restoring...' : 'Restore this version'}
      </Button>
      <Button size="sm" variant="secondary" onClick={onBack}>
        Back to current
      </Button>
    </div>
  );
}
