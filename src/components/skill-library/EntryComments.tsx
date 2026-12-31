import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Badge, Button, Notice, Textarea } from 'arc-frontend/react';
import { listComments, postComment, type SkillComment } from '../../lib/api/skillComments';
import { userMessage, WEB_ERROR } from '../../lib/errors/messages';
import type { LibraryDetail } from '../../lib/api/skillLibrary';

export function EntryComments({ entry, composing, open, close, posted, onPosted }: {
  entry: LibraryDetail;
  composing: boolean;
  posted: boolean;
  onPosted: () => void;
  open: () => void;
  close: () => void;
}) {
  const [comments, setComments] = useState<SkillComment[]>();
  const [draft, setDraft] = useState('');
  const [error, setError] = useState('');
  const [saveError, setSaveError] = useState('');
  const [reload, setReload] = useState(0);
  const [saving, setSaving] = useState(false);
  const pending = useRef<AbortController | null>(null);
  const field = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    const controller = new AbortController();
    setError('');
    listComments(entry.id, controller.signal).then(rows => {
      if (!controller.signal.aborted) setComments(rows);
    }).catch(err => {
      if (!controller.signal.aborted) setError(userMessage(err, WEB_ERROR.LOAD, { thing: 'comments' }));
    });
    return () => controller.abort();
  }, [entry.id, reload]);
  useEffect(() => () => pending.current?.abort(), []);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (pending.current) return;
    if (!draft.trim()) {
      setSaveError('Write a comment before posting.');
      field.current?.focus();
      return;
    }
    const controller = new AbortController();
    pending.current = controller;
    setSaving(true);
    setSaveError('');
    try {
      const saved = await postComment(entry.id, draft.trim(), controller.signal);
      if (controller.signal.aborted) return;
      setDraft('');
      setComments(rows => [...(rows ?? []), saved]);
      setReload(n => n + 1);
      onPosted();
    } catch (err) {
      if (!controller.signal.aborted) setSaveError(userMessage(err, WEB_ERROR.SAVE, { thing: 'the comment' }));
    } finally {
      pending.current = null;
      if (!controller.signal.aborted) setSaving(false);
    }
  }

  if (posted) return <section className="skill-panel skill-compose skill-posted">
    <h2>Comments ({comments?.length})</h2>
    <Badge tone="success" role="status">Posted</Badge>
    {comments?.slice(-1).map(comment => <div key={comment.id}>
      <strong>{comment.authorName}</strong> · <time dateTime={comment.createdAt}>{new Date(comment.createdAt).toLocaleString()}</time>
      <p>{comment.body}</p>
    </div>)}
    <footer><Button variant="primary" onClick={close}>Back to {entry.kind}</Button></footer>
  </section>;

  if (composing) return <form className="skill-panel skill-compose" onSubmit={submit}>
    <h2><label htmlFor="skill-comment">Add a comment</label></h2>
    <Textarea id="skill-comment" autoFocus ref={field} value={draft} maxLength={8000}
      readOnly={saving} aria-invalid={!!saveError && !draft.trim()} aria-describedby="comment-visibility"
      onChange={event => { setDraft(event.target.value); setSaveError(''); }} />
    <p id="comment-visibility">{entry.scope === 'mine' ? 'Only you can see this comment.'
      : 'Project members can see this comment.'}</p>
    {saveError && <Notice tone="danger" title={saveError} />}
    <footer><Button disabled={saving} variant="quiet" onClick={close}>Cancel</Button>
      <Button type="submit" variant="primary" busy={saving}>Post comment</Button></footer>
  </form>;

  return <section className="skill-panel skill-row skill-comments">
    <div>
      <h2>Comments</h2>
      {error ? <Notice tone="danger" title={error}><Button onClick={() => setReload(n => n + 1)}>Try again</Button></Notice>
        : !comments ? <p role="status">Loading comments...</p>
        : !comments.length ? <p>Start a discussion about {entry.name}.</p>
        : <ol aria-live="polite">{comments.map(comment => <li key={comment.id}>
          <strong>{comment.authorName}</strong> · <time dateTime={comment.createdAt}>{new Date(comment.createdAt).toLocaleString()}</time>
          <p>{comment.body}</p>
        </li>)}</ol>}
    </div>
    <Button onClick={open}>Add comment</Button>
  </section>;
}
