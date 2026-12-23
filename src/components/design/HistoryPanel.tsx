import { useState } from 'react';
import type { DesignVersionSummary } from '../../types/design';
import { Button, Field, ListRow, Notice, Panel } from 'arc-frontend/react';
import { formatWhen } from './CommentThread';

interface HistoryPanelProps {
  versions: DesignVersionSummary[];
  loading: boolean;
  error: string | null;
  selectedId: string | null;
  saving: boolean;
  onSelect: (id: string) => void;
  onSave: (name: string) => Promise<void>;
  onClose: () => void;
}

export function HistoryPanel({ versions, loading, error, selectedId, saving, onSelect, onSave, onClose }: HistoryPanelProps) {
  const [naming, setNaming] = useState(false);
  const [name, setName] = useState('');

  return (
    <Panel className="design-side design-panel-swap" role="complementary" title="History" onClose={onClose} closeLabel="Close history"
      actions={!naming && (
        <Button
          size="sm"
          className="design-panel-action"
          onClick={() => {
            setName(`Version ${formatWhen(new Date().toISOString())}`);
            setNaming(true);
          }}
        >
          Save version
        </Button>
      )}>
      <div className="design-stack">
        {naming && (
          <form
            className="design-stack"
            onSubmit={(e) => {
              e.preventDefault();
              void onSave(name.trim()).then(() => setNaming(false));
            }}
          >
            <Field size="sm" label="Version name" value={name} autoFocus onChange={(e) => setName(e.target.value)} />
            <div className="design-chips">
              <Button variant="primary" size="sm" type="submit" disabled={saving || !name.trim()}>
                Save
              </Button>
              <Button size="sm" variant="quiet" onClick={() => setNaming(false)}>
                Cancel
              </Button>
            </div>
          </form>
        )}
        {error && <Notice tone="danger" title={error} />}
        {loading && <p className="design-panel-empty">Loading versions...</p>}
        {!loading && versions.length === 0 && !error && (
          <p className="design-panel-empty">No versions yet. Edits are saved here automatically.</p>
        )}
        <ul className="design-page-list" aria-busy={loading}>
          {versions.map((v) => (
            <li key={v.id}>
              <ListRow title={v.name ?? 'Autosaved'} inset="sm" selected={v.id === selectedId} onClick={() => onSelect(v.id)}
                detail={[v.agent_name ?? v.author_name ?? 'Unknown', v.task_ref, formatWhen(v.created_at)].filter(Boolean).join(' · ')} />
            </li>
          ))}
        </ul>
      </div>
    </Panel>
  );
}

/** Bar above the canvas while an older version is shown. */
export function HistoryPreviewBar({ name, restoring, onRestore, onBack }: {
  name: string | null; restoring: boolean; onRestore: () => void; onBack: () => void;
}) {
  return (
    <div className="design-preview-bar" role="status">
      <span>Viewing {name ?? 'Autosaved version'}</span>
      <Button variant="primary" size="sm" disabled={restoring} onClick={onRestore}>
        {restoring ? 'Restoring...' : 'Restore this version'}
      </Button>
      <Button size="sm" variant="quiet" onClick={onBack}>
        Back to current
      </Button>
    </div>
  );
}
