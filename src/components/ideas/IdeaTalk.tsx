/** The talk about the idea, and what a person adds to it. */
import { useState, type FormEvent } from 'react';
import { Button, Field } from 'arc-frontend/react';
import { addIdeaTurn, type Idea, type IdeaTurn } from '../../lib/api/ideas';
import { userMessage, WEB_ERROR } from '../../lib/errors/messages';

interface TalkProps {
  turns: IdeaTurn[];
  open: boolean;
  /** Always open: the talk is all there is yet. */
  fixed: boolean;
  onToggle: () => void;
}

export function IdeaTalk({ turns, open, fixed, onToggle }: TalkProps) {
  if (!turns.length) return null;
  return (
    <section className="idea-talk" aria-label="The talk">
      {fixed ? (
        <h2>The talk</h2>
      ) : (
        <Button iconEnd={open ? 'chevron-up' : 'chevron-down'} aria-expanded={open} aria-controls="idea-talk" onClick={onToggle}>
          {open ? 'Hide the whole talk' : 'Show the whole talk'}
        </Button>
      )}
      <div id="idea-talk" className="idea-talk-fold" data-open={open} inert={!open}>
        <div>
          <ol>
            {turns.map((turn) => (
              <li key={turn.id}>
                <b>{turn.role === 'doubts' ? `${turn.author_name}, looking for problems` : turn.author_name}</b>
                <p>{turn.text}</p>
              </li>
            ))}
          </ol>
          {/* #arc-1447: "Ask a second AI" opens the talk window for this idea. */}
        </div>
      </div>
    </section>
  );
}

export function AddToTalk({ idea, put, onAdded }: { idea: Idea; put: (idea: Idea) => void; onAdded: () => void }) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');

  async function add(event: FormEvent) {
    event.preventDefault();
    const sent = text;
    if (busy || !sent.trim()) return;
    setBusy(true);
    setProblem('');
    try {
      put(await addIdeaTurn({ orgId: idea.organization_id, projectId: idea.project_id }, idea.id, sent.trim()));
      // What was typed meanwhile stays.
      setText((now) => (now === sent ? '' : now));
      onAdded();
    } catch (error) {
      console.error('Could not add to the talk', error);
      setProblem(userMessage(error, WEB_ERROR.SAVE, { thing: 'your words' }));
    }
    setBusy(false);
  }

  return (
    <form className="idea-add" onSubmit={(event) => void add(event)}>
      <Field as="textarea" label="Add to the talk" placeholder="The AI answers in its next round" rows={3} maxLength={4000}
        value={text} onChange={(event) => setText(event.target.value)} />
      <Button type="submit" busy={busy}>Add</Button>
      {problem && <p className="idea-problem" role="alert">{problem}</p>}
    </form>
  );
}
