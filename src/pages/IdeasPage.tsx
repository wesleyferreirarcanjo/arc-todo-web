import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { Button, EmptyState, Select } from 'arc-frontend/react';
import { DeletedLine, type DeletedIdea } from '../components/ideas/DeletedLine';
import { IdeaCard } from '../components/ideas/IdeaCard';
import { TalkWindow } from '../components/ideas/TalkWindow';
import { useIdeaChanges } from '../hooks/useGoalsLive';
import { useProjectStates } from '../hooks/useProjectStates';
import { fetchIdeas, type IdeaCard as Idea } from '../lib/api/ideas';

/** Events that come close together are read once. */
export const IDEA_READ_MS = 200;

export function IdeasPage() {
  const projects = useProjectStates();
  const location = useLocation();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const projectId = params.get('project') ?? '';
  const [ideas, setIdeas] = useState<Idea[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [talking, setTalking] = useState(false);
  const arrived = (location.state as { deleted?: DeletedIdea } | null)?.deleted;
  const [deleted, setDeleted] = useState(arrived ?? null);
  /** The card that takes the focus once it is drawn: an Undo took its button away. */
  const focusNext = useRef<string | null>(null);
  const asked = useRef(0);
  const answered = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const read = useCallback(async () => {
    const mine = ++asked.current;
    setLoading(true);
    try {
      const { items } = await fetchIdeas();
      // An older answer never overwrites a newer one.
      if (mine < answered.current) return;
      answered.current = mine;
      setIdeas(items);
      setFailed(false);
    } catch (error) {
      console.error('Could not load ideas', error);
      // A list already on screen stays; the next change or reconnect reads again.
      if (mine > answered.current) setFailed(true);
    } finally {
      if (mine === asked.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void read();
    return () => {
      clearTimeout(timer.current);
      timer.current = undefined;
    };
  }, [read]);

  useIdeaChanges(() => {
    timer.current ??= setTimeout(() => {
      timer.current = undefined;
      void read();
    }, IDEA_READ_MS);
  });

  // Kept here and taken out of the history, so that a reload does not bring the line back.
  useEffect(() => {
    if (!arrived) return;
    setDeleted(arrived);
    navigate({ pathname: location.pathname, search: location.search }, { replace: true, state: null });
  }, [arrived, location.pathname, location.search, navigate]);

  // A card that moves up in the list must not lose the focus.
  const focused = document.activeElement as HTMLElement | null;
  useLayoutEffect(() => {
    const next = focusNext.current && document.querySelector<HTMLElement>(`[data-idea="${focusNext.current}"] a`);
    if (next) {
      focusNext.current = null;
      next.focus();
    } else if (focused && focused !== document.body && focused.isConnected && document.activeElement !== focused) {
      focused.focus({ preventScroll: true });
    }
    // Only a new list moves cards.
  }, [ideas]); // eslint-disable-line react-hooks/exhaustive-deps

  function undone() {
    focusNext.current = deleted?.id ?? null;
    setDeleted(null);
    void read();
  }

  const shown = (ideas ?? []).filter((idea) => !projectId || idea.project_id === projectId);
  const waiting = shown.filter((idea) => idea.counts.questions > 0).length;
  const projectName = projects?.find((row) => row.projectId === projectId)?.name;

  // With no idea at all, the empty state holds the one button.
  const none = ideas?.length === 0 && !projectId;
  const talk = (variant?: 'primary') => (
    <Button variant={variant} icon={variant && 'chat'} onClick={() => setTalking(true)}>
      Talk about an idea
    </Button>
  );

  return (
    <div className="page-shell ideas-page">
      <header className="page-header page-header-with-actions">
        <div>
          <h1>Ideas</h1>
          {shown.length > 0 ? (
            <p className="ideas-count">
              {shown.length} {shown.length === 1 ? 'idea' : 'ideas'}
              {waiting > 0 ? `, ${waiting} ${waiting === 1 ? 'waits' : 'wait'} for your answer` : ''}
            </p>
          ) : null}
        </div>
        {none ? null : talk('primary')}
      </header>

      {ideas && (ideas.length > 0 || projectId) ? (
        <div className="ideas-filters">
          <Select
            aria-label="Project"
            options={[
              { value: '', label: 'All projects' },
              ...(projects ?? []).map((row) => ({ value: row.projectId, label: row.name })),
            ]}
            value={projectId}
            onSelect={(value) => setParams(value ? { project: value } : {})}
          />
        </div>
      ) : null}

      {deleted && !ideas?.some((idea) => idea.id === deleted.id) ? (
        <DeletedLine key={deleted.id} idea={deleted} onUndone={undone} />
      ) : null}

      {!ideas && !failed ? (
        <p className="status-message" role="status">
          Loading ideas...
        </p>
      ) : null}

      {!ideas && failed ? (
        <EmptyState
          role="alert"
          className="ideas-message"
          title="Ideas did not load"
          body="Check your connection, then try again."
          action={
            <Button busy={loading} onClick={() => void read()}>
              Try again
            </Button>
          }
        />
      ) : null}

      {ideas && shown.length === 0 ? (
        projectId ? (
          <EmptyState
            role="status"
            className="ideas-message"
            title={`No ideas in ${projectName ?? 'this project'}`}
            action={<Button onClick={() => setParams({})}>All projects</Button>}
          />
        ) : (
          <EmptyState
            className="ideas-message"
            title="No ideas yet"
            body="Tell your AI about something cool. The idea shows here."
            action={talk()}
          />
        )
      ) : null}

      {shown.length > 0 ? (
        <ul className="ideas-grid">
          {shown.map((idea) => (
            <li key={idea.id}>
              <IdeaCard idea={idea} />
            </li>
          ))}
        </ul>
      ) : null}

      <TalkWindow open={talking} onClose={() => setTalking(false)} projectId={projectId || undefined} />
    </div>
  );
}
