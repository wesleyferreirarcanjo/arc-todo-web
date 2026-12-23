import { useState } from 'react';
import type { DesignComment, DesignCommentThread } from '../../types/design';
import { Button, Field } from 'arc-frontend/react';

export const formatWhen = (value: string): string => {
  const d = new Date(value);
  return Number.isNaN(d.getTime())
    ? ''
    : d.toLocaleString([], { dateStyle: 'short', timeStyle: 'short' });
};

interface CommentThreadProps {
  thread: DesignCommentThread;
  userId: string | null;
  busy: boolean;
  onReply: (body: string) => Promise<void>;
  onSetStatus: (status: 'open' | 'resolved') => Promise<void>;
  onEdit: (id: string, body: string) => Promise<void>;
}

function Message({
  comment,
  own,
  busy,
  onEdit,
}: {
  comment: DesignComment;
  own: boolean;
  busy: boolean;
  onEdit: (id: string, body: string) => Promise<void>;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(comment.body);

  return (
    <li className="design-message">
      <p className="design-message-meta">
        <strong>{comment.author_name ?? 'Unknown'}</strong>
        <time dateTime={comment.created_at}>{formatWhen(comment.created_at)}</time>
      </p>
      {editing ? (
        <form
          className="design-stack"
          onSubmit={(e) => {
            e.preventDefault();
            void onEdit(comment.id, draft).then(() => setEditing(false));
          }}
        >
          <Field as="textarea" size="sm" label="Edit comment" hideLabel autoFocus value={draft} rows={3} onChange={(e) => setDraft(e.target.value)} />
          <div className="design-chips">
            <Button variant="primary" size="sm" type="submit" disabled={busy || !draft.trim()}>
              Save
            </Button>
            <Button size="sm" variant="quiet" onClick={() => setEditing(false)}>
              Cancel
            </Button>
          </div>
        </form>
      ) : (
        <>
          <p className="design-message-body">{comment.body}</p>
          {own && (
            <Button size="sm" variant="quiet" onClick={() => setEditing(true)}>
              Edit
            </Button>
          )}
        </>
      )}
    </li>
  );
}

export function CommentThread({ thread, userId, busy, onReply, onSetStatus, onEdit }: CommentThreadProps) {
  const [reply, setReply] = useState('');
  const resolved = thread.status === 'resolved';

  return (
    <div className="design-stack">
      <ul className="design-page-list">
        {[thread, ...thread.replies].map((c) => (
          <Message key={c.id} comment={c} own={Boolean(userId) && c.author_id === userId} busy={busy} onEdit={onEdit} />
        ))}
      </ul>
      {resolved && (
        <p className="design-hint">
          Resolved{thread.resolved_by_name ? ` by ${thread.resolved_by_name}` : ''}
        </p>
      )}
      <form
        className="design-stack"
        onSubmit={(e) => {
          e.preventDefault();
          void onReply(reply).then(() => setReply(''));
        }}
      >
        <Field as="textarea" size="sm" label="Reply" rows={2} value={reply} onChange={(e) => setReply(e.target.value)} />
        <div className="design-chips">
          <Button variant="primary" size="sm" type="submit" disabled={busy || !reply.trim()}>
            Reply
          </Button>
          <Button
            size="sm"
            disabled={busy}
            onClick={() => void onSetStatus(resolved ? 'open' : 'resolved')}
          >
            {resolved ? 'Reopen' : 'Resolve'}
          </Button>
        </div>
      </form>
    </div>
  );
}
