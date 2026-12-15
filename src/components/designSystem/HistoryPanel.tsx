import { useEffect, useState } from 'react';
import { ErrorAlert } from '../ErrorAlert';
import {
  fetchDesignRevision,
  fetchDesignRevisions,
} from '../../lib/api/designSystem';
import type {
  DesignRevision,
  DesignRevisionSummary,
} from '../../types/designSystem';

interface HistoryPanelProps {
  orgId: string;
  projectId: string;
  boardId: string;
  /** Bumps when the board changed (restore) so the list reloads. */
  version: string;
  previewId: string | null;
  restoring: boolean;
  onPreview: (revision: DesignRevision | null) => void;
  onRestore: (revisionId: string) => void;
  onClose: () => void;
}

function formatDate(value: string): string {
  try {
    return new Date(value).toLocaleString();
  } catch {
    return value;
  }
}

export function HistoryPanel({
  orgId,
  projectId,
  boardId,
  version,
  previewId,
  restoring,
  onPreview,
  onRestore,
  onClose,
}: HistoryPanelProps) {
  const [items, setItems] = useState<DesignRevisionSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loadingId, setLoadingId] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setItems(null);
    setError(null);
    fetchDesignRevisions(orgId, projectId, boardId)
      .then((data) => {
        if (!cancelled) setItems(data);
      })
      .catch(() => {
        if (!cancelled) setError('Could not load the history. Try again.');
      });
    return () => {
      cancelled = true;
    };
  }, [orgId, projectId, boardId, version]);

  async function select(item: DesignRevisionSummary) {
    if (previewId === item.id) {
      onPreview(null);
      return;
    }
    setLoadingId(item.id);
    setError(null);
    try {
      onPreview(await fetchDesignRevision(orgId, projectId, boardId, item.id));
    } catch {
      setError('Could not load that version. Try again.');
    } finally {
      setLoadingId(null);
    }
  }

  return (
    <aside className="ds-side-panel" aria-label="History">
      <div className="ds-side-panel-head">
        <h2>History</h2>
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={onClose}
        >
          Close history
        </button>
      </div>
      {error && <ErrorAlert>{error}</ErrorAlert>}
      {!items && !error && <p className="status-message">Loading history...</p>}
      {items && items.length === 0 && (
        <p className="status-message">
          No earlier versions yet. A version is kept each time this board is
          overwritten.
        </p>
      )}
      {items && items.length > 0 && (
        <ul className="ds-revision-list">
          {items.map((item) => {
            const selected = previewId === item.id;
            return (
              <li key={item.id}>
                <button
                  type="button"
                  className={`ds-revision${selected ? ' is-selected' : ''}`}
                  aria-pressed={selected}
                  disabled={loadingId === item.id}
                  onClick={() => void select(item)}
                >
                  <span>{formatDate(item.created_at)}</span>
                  <span className="ds-revision-author">
                    {item.author_name ?? 'Unknown author'}
                  </span>
                </button>
                {selected && (
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    disabled={restoring}
                    onClick={() => onRestore(item.id)}
                  >
                    {restoring ? 'Restoring...' : 'Restore this version'}
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </aside>
  );
}
