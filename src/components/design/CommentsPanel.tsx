import { useEffect, useId, useRef, useState } from 'react';
import type { DesignCommentThread } from '../../types/design';
import { Button } from '../Button';
import { CommentThread } from './CommentThread';

interface CommentsPanelProps {
  /** Threads of the current page. */
  threads: DesignCommentThread[];
  selectedId: string | null;
  hasDraft: boolean;
  userId: string | null;
  busy: boolean;
  error: string | null;
  onSelect: (id: string | null) => void;
  onPost: (body: string) => Promise<void>;
  onCancelDraft: () => void;
  onReply: (id: string, body: string) => Promise<void>;
  onSetStatus: (id: string, status: 'open' | 'resolved') => Promise<void>;
  onEdit: (id: string, body: string) => Promise<void>;
}

export function CommentsPanel(props: CommentsPanelProps) {
  const { threads, selectedId, hasDraft, userId, busy, error, onSelect } = props;
  const [filter, setFilter] = useState<'open' | 'resolved'>('open');
  const [draft, setDraft] = useState('');
  const fieldId = useId();
  const field = useRef<HTMLTextAreaElement>(null);
  const selected = threads.find((t) => t.id === selectedId) ?? null;
  const shown = threads.filter((t) => t.status === filter);

  useEffect(() => {
    if (hasDraft) field.current?.focus();
  }, [hasDraft]);

  return (
    <aside className="design-panel design-props design-panel-swap" aria-label="Comments">
      <header className="design-panel-head">
        <h2>Comments</h2>
        <div className="design-tabs" role="group" aria-label="Show">
          {(['open', 'resolved'] as const).map((f) => (
            <button
              key={f}
              type="button"
              className="design-tab"
              aria-pressed={filter === f}
              onClick={() => {
                setFilter(f);
                onSelect(null);
              }}
            >
              {f === 'open' ? 'Open' : 'Resolved'}
            </button>
          ))}
        </div>
      </header>
      <div className="design-props-body">
        {error && (
          <p className="design-panel-error" role="alert">
            {error}
          </p>
        )}
        {hasDraft && (
          <form
            className="design-comment-form design-section"
            onSubmit={(e) => {
              e.preventDefault();
              void props.onPost(draft).then(() => setDraft(''));
            }}
          >
            <label htmlFor={fieldId}>New comment</label>
            <textarea id={fieldId} ref={field} rows={3} value={draft} onChange={(e) => setDraft(e.target.value)} />
            <div className="design-comment-actions">
              <Button size="sm" type="submit" disabled={busy || !draft.trim()}>
                Post
              </Button>
              <Button size="sm" variant="secondary" onClick={props.onCancelDraft}>
                Cancel
              </Button>
            </div>
          </form>
        )}
        {selected ? (
          <section className="design-section" aria-label="Thread">
            <Button size="sm" variant="secondary" onClick={() => onSelect(null)}>
              All comments
            </Button>
            <CommentThread
              thread={selected}
              userId={userId}
              busy={busy}
              onReply={(body) => props.onReply(selected.id, body)}
              onSetStatus={(status) => props.onSetStatus(selected.id, status)}
              onEdit={props.onEdit}
            />
          </section>
        ) : shown.length === 0 && !hasDraft ? (
          <p className="design-panel-empty">
            {filter === 'open' ? 'No open comments. Click the canvas to add one.' : 'No resolved comments.'}
          </p>
        ) : (
          <ul className="design-comment-list">
            {shown.map((t) => (
              <li key={t.id}>
                <button type="button" className="design-comment-row" onClick={() => onSelect(t.id)}>
                  <strong>{t.author_name ?? 'Unknown'}</strong>
                  <span>{t.body.slice(0, 80)}</span>
                  {t.replies.length > 0 && <small>{t.replies.length} replies</small>}
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </aside>
  );
}
