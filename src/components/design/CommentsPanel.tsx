import { useState } from 'react';
import type { DesignCommentThread } from '../../types/design';
import { Button, Field, ListRow, Notice, Panel, Segmented } from 'arc-frontend/react';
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
  onClose: () => void;
}

export function CommentsPanel(props: CommentsPanelProps) {
  const { threads, selectedId, hasDraft, userId, busy, error, onSelect } = props;
  const [filter, setFilter] = useState<'open' | 'resolved'>('open');
  const [draft, setDraft] = useState('');
  const selected = threads.find((t) => t.id === selectedId) ?? null;
  const shown = threads.filter((t) => t.status === filter);

  return (
    <Panel className="design-side design-panel-swap" role="complementary" title="Comments"
      onClose={props.onClose} closeLabel="Close comments">
      <div className="design-stack">
        <Segmented className="design-panel-tabs" label="Show" value={filter}
          options={[{ value: 'open', label: 'Open' }, { value: 'resolved', label: 'Resolved' }]}
          onSelect={(f) => {
            setFilter(f as 'open' | 'resolved');
            onSelect(null);
          }} />
        {error && <Notice tone="danger" title={error} />}
        {hasDraft && (
          <form
            className="design-stack"
            onSubmit={(e) => {
              e.preventDefault();
              void props.onPost(draft).then(() => setDraft(''));
            }}
          >
            <Field as="textarea" size="sm" label="New comment" autoFocus rows={3} value={draft} onChange={(e) => setDraft(e.target.value)} />
            <div className="design-chips">
              <Button variant="primary" size="sm" type="submit" disabled={busy || !draft.trim()}>
                Post
              </Button>
              <Button size="sm" variant="quiet" onClick={props.onCancelDraft}>
                Cancel
              </Button>
            </div>
          </form>
        )}
        {selected ? (
          <section className="design-stack" aria-label="Thread">
            <Button size="sm" variant="quiet" icon="arrow-left" className="design-start" onClick={() => onSelect(null)}>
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
          <ul className="design-page-list">
            {shown.map((t) => (
              <li key={t.id}>
                <ListRow title={t.author_name ?? 'Unknown'} detail={t.body.slice(0, 80)} inset="none"
                  meta={t.replies.length > 0 ? `${t.replies.length} replies` : undefined} onClick={() => onSelect(t.id)} />
              </li>
            ))}
          </ul>
        )}
      </div>
    </Panel>
  );
}
