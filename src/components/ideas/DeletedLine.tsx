import { useState, type FormEvent } from 'react';
import { Button, Input } from 'arc-frontend/react';
import { deleteIdea, restoreIdea } from '../../lib/api/ideas';
import { userMessage, WEB_ERROR } from '../../lib/errors/messages';

/** The idea page opens `/ideas` with `state: { deleted }` after it deleted one. */
export interface DeletedIdea {
  id: string;
  title: string;
  projectId: string;
  orgId: string;
}

/** Stands above the cards until the person leaves the page. */
export function DeletedLine({ idea, onUndone }: { idea: DeletedIdea; onUndone: () => void }) {
  const [step, setStep] = useState<'closed' | 'open' | 'saved'>('closed');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');

  async function run(work: () => Promise<unknown>, done: () => void) {
    setBusy(true);
    setProblem('');
    try {
      await work();
      done();
    } catch (error) {
      console.error('Could not change a deleted idea', error);
      setProblem(userMessage(error, WEB_ERROR.SAVE, { thing: 'this idea' }));
    } finally {
      setBusy(false);
    }
  }

  function save(event: FormEvent) {
    event.preventDefault();
    if (!reason.trim()) return;
    void run(() => deleteIdea(idea, idea.id, reason.trim()), () => setStep('saved'));
  }

  return (
    <div className="idea-deleted">
      <div className="idea-deleted-row">
        <p role="status">Deleted: {idea.title}</p>
        {step === 'closed' ? (
          <Button variant="quiet" onClick={() => setStep('open')}>Add reason</Button>
        ) : null}
        {step === 'saved' ? <span className="idea-deleted-saved" role="status">Reason saved</span> : null}
        <Button
          variant="quiet"
          autoFocus
          disabled={busy}
          aria-label={`Undo: put ${idea.title} back`}
          onClick={() => void run(() => restoreIdea(idea, idea.id), onUndone)}
        >
          Undo
        </Button>
      </div>
      {step === 'open' ? (
        <form className="idea-deleted-reason" onSubmit={save}>
          <Input
            aria-label="Reason, optional"
            placeholder="Why? The AI reads this"
            maxLength={500}
            autoFocus
            value={reason}
            onChange={(event) => setReason(event.target.value)}
          />
          <Button type="submit" busy={busy}>Save</Button>
        </form>
      ) : null}
      {problem ? <p className="idea-deleted-problem" role="alert">{problem}</p> : null}
    </div>
  );
}
