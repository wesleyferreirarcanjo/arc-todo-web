/** What a person decides about an idea: delete it, combine it, or make it a goal. */
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Button, Dialog, Field, Select } from 'arc-frontend/react';
import { combineIdeas, deleteIdea, fetchIdeas, makeIdeaGoal, type Idea, type IdeaCard } from '../../lib/api/ideas';
import { userMessage, WEB_ERROR } from '../../lib/errors/messages';
import { SHELL_MOBILE_QUERY, useMediaQuery } from '../../hooks/useMediaQuery';

interface Props {
  idea: Idea;
  /** Nothing but the talk yet. */
  bare: boolean;
  put: (idea: Idea) => void;
  leaving: { current: boolean };
}

const address = (displayId: string) => `/goals?goal=${encodeURIComponent(displayId.replace(/^#/, ''))}`;

export function IdeaActions({ idea, bare, put, leaving }: Props) {
  const navigate = useNavigate();
  const phone = useMediaQuery(SHELL_MOBILE_QUERY);
  const place = { orgId: idea.organization_id, projectId: idea.project_id };
  /** Said at once, before a render: a second press must not send a second request. */
  const sending = useRef(false);
  const [busy, setBusy] = useState<'goal' | 'delete' | null>(null);
  const [problem, setProblem] = useState('');
  const [combining, setCombining] = useState(false);

  async function send(what: 'goal' | 'delete', work: () => Promise<void>, failed: string) {
    if (sending.current) return;
    sending.current = true;
    setBusy(what);
    setProblem('');
    try {
      await work();
    } catch (error) {
      leaving.current = false;
      console.error('Could not decide about the idea', error);
      setProblem(userMessage(error, failed, { thing: what === 'goal' ? 'the goal' : 'this idea' }));
    }
    sending.current = false;
    setBusy(null);
  }

  const makeGoal = () => send('goal', async () => put((await makeIdeaGoal(place, idea.id)).idea), WEB_ERROR.CREATE);
  const remove = () => send('delete', async () => {
    leaving.current = true;
    await deleteIdea(place, idea.id);
    navigate('/ideas', { state: { deleted: { id: idea.id, title: idea.title, ...place } } });
  }, WEB_ERROR.DELETE);

  if (idea.state === 'goal') {
    return idea.goal ? (
      <div className="idea-actions">
        <Link className="arc-btn idea-enter" data-variant="primary" to={address(idea.goal.display_id)}>
          <span className="arc-btn-content">Open the goal</span>
        </Link>
      </div>
    ) : null;
  }
  if (idea.state !== 'open') return null;

  const buttons = [
    <Button key="delete" variant="quiet-danger" busy={busy === 'delete'} disabled={busy === 'goal'} onClick={() => void remove()}>
      Delete
    </Button>,
    !bare && <Button key="combine" disabled={busy !== null} onClick={() => setCombining(true)}>Combine</Button>,
    !bare && (
      <Button key="goal" variant="primary" icon="check" disabled={busy !== null} onClick={() => void makeGoal()}>
        Make it a goal
      </Button>
    ),
  ];
  return (
    <div className="idea-actions">
      {/* On a phone the main action comes first; on a wide screen it ends the row. */}
      {phone ? buttons.reverse() : buttons}
      {problem && <p className="idea-problem" role="alert">{problem}</p>}
      {combining && <CombineDialog idea={idea} onClose={() => setCombining(false)} />}
    </div>
  );
}

function CombineDialog({ idea, onClose }: { idea: Idea; onClose: () => void }) {
  const navigate = useNavigate();
  const [others, setOthers] = useState<IdeaCard[] | null>(null);
  const [chosen, setChosen] = useState('');
  const [title, setTitle] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');

  useEffect(() => {
    let stopped = false;
    fetchIdeas(idea.project_id).then(
      ({ items }) => {
        if (stopped) return;
        const rest = items.filter((one) => one.id !== idea.id);
        setOthers(rest);
        setChosen(rest[0]?.id ?? '');
      },
      (error: unknown) => {
        console.error('Could not read the other ideas', error);
        if (!stopped) setProblem(userMessage(error, WEB_ERROR.LOAD, { thing: 'the other ideas' }));
      },
    );
    return () => { stopped = true; };
  }, [idea.id, idea.project_id]);

  async function combine(event: FormEvent) {
    event.preventDefault();
    if (busy || !chosen || !title.trim()) return;
    setBusy(true);
    setProblem('');
    try {
      const place = { orgId: idea.organization_id, projectId: idea.project_id };
      const next = await combineIdeas(place, [idea.id, chosen], title.trim());
      navigate(`/ideas/${next.id}`);
    } catch (error) {
      console.error('Could not combine the ideas', error);
      setProblem(userMessage(error, WEB_ERROR.SAVE, { thing: 'the new idea' }));
      setBusy(false);
    }
  }

  const none = others?.length === 0;
  return (
    <Dialog
      open
      onClose={onClose}
      title="Combine two ideas"
      dismissible={!busy}
      footer={
        <>
          <Button onClick={onClose} disabled={busy}>{none ? 'Close' : 'Cancel'}</Button>
          {!none && (
            <Button variant="primary" type="submit" form="idea-combine" busy={busy} disabled={!chosen || !title.trim()}>
              Combine
            </Button>
          )}
        </>
      }
    >
      {none ? (
        <p>There is no other idea in {idea.project_name} to combine with.</p>
      ) : others ? (
        <form id="idea-combine" className="idea-combine" onSubmit={(event) => void combine(event)}>
          <Select
            label="Combine this idea with"
            options={others.map((one) => ({ value: one.id, label: one.title }))}
            value={chosen}
            onSelect={setChosen}
          />
          <Field label="Name of the new idea" maxLength={200} value={title} data-autofocus
            onChange={(event) => setTitle(event.target.value)} />
          <p className="idea-quiet">Both ideas stay readable inside the new one.</p>
        </form>
      ) : !problem ? (
        <p className="status-message" role="status">Loading ideas...</p>
      ) : null}
      {problem && <p className="idea-problem" role="alert">{problem}</p>}
    </Dialog>
  );
}
