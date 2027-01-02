/** The page of one idea (#arc-1424): read it, answer it, and decide what becomes of it. */
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Button, EmptyState } from 'arc-frontend/react';
import { useDiscussion } from '../components/discussion/useDiscussion';
import { ago, useResearching } from '../components/ideas/IdeaCard';
import { IdeaActions } from '../components/ideas/IdeaActions';
import { IdeaFindings } from '../components/ideas/IdeaFindings';
import { IdeaQuestions } from '../components/ideas/IdeaQuestions';
import { IdeaStage } from '../components/ideas/IdeaStage';
import { AddToTalk, IdeaTalk } from '../components/ideas/IdeaTalk';
import { useIdeaChanges } from '../hooks/useGoalsLive';
import { SHELL_MOBILE_QUERY, useMediaQuery } from '../hooks/useMediaQuery';
import { ApiError } from '../lib/api/client';
import { fetchIdea, type Idea } from '../lib/api/ideas';
import { IDEA_READ_MS } from './IdeasPage';

export function IdeaPage() {
  const { id = '' } = useParams();
  return <IdeaReader key={id} id={id} />;
}

/** Reads the idea, and reads it again when it changes. */
function IdeaReader({ id }: { id: string }) {
  const [idea, setIdea] = useState<Idea | null>(null);
  const [problem, setProblem] = useState<'failed' | 'missing' | null>(null);
  const [loading, setLoading] = useState(true);
  /** Counts what arrived after the first read, so the page of questions reads again too. */
  const [version, setVersion] = useState(0);
  const asked = useRef(0);
  const answered = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  /** The page is going away: a deleted idea must not be reported as gone first. */
  const leaving = useRef(false);

  const put = useCallback((next: Idea) => {
    answered.current = ++asked.current;
    setIdea(next);
    setProblem(null);
    setVersion((n) => n + 1);
  }, []);

  const read = useCallback(async () => {
    const mine = ++asked.current;
    setLoading(true);
    try {
      const next = await fetchIdea(id);
      // An older answer never overwrites a newer one.
      if (mine < answered.current || leaving.current) return;
      answered.current = mine;
      setIdea(next);
      setProblem(null);
      setVersion((n) => n + 1);
    } catch (error) {
      console.error('Could not load the idea', error);
      if (mine < answered.current || leaving.current) return;
      if (error instanceof ApiError && error.status === 404) {
        answered.current = mine;
        setProblem('missing');
      } else {
        // What is on screen stays; the next change or reconnect reads again.
        setProblem((old) => old ?? 'failed');
      }
    } finally {
      if (mine === asked.current) setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    void read();
    return () => {
      clearTimeout(timer.current);
      timer.current = undefined;
    };
  }, [read]);

  useIdeaChanges((change) => {
    if (change && change.ideaId !== id) return;
    timer.current ??= setTimeout(() => {
      timer.current = undefined;
      void read();
    }, IDEA_READ_MS);
  });

  const title = idea?.title;
  useEffect(() => {
    document.title = `${title ?? 'Idea'} · Arc Todo`;
    return () => { document.title = 'Arc Todo'; };
  }, [title]);

  const back = <Link className="arc-btn" to="/ideas"><span className="arc-btn-content">All ideas</span></Link>;

  if (problem === 'missing') {
    return (
      <div className="page-shell idea-page">
        <EmptyState role="alert" className="ideas-message" title={idea ? 'This idea was deleted' : 'Idea not found'} action={back} />
      </div>
    );
  }
  if (!idea) {
    return (
      <div className="page-shell idea-page">
        {problem === 'failed' ? (
          <EmptyState role="alert" className="ideas-message" title="The idea did not load" body="Check your connection, then try again."
            action={<Button busy={loading} onClick={() => void read()}>Try again</Button>} />
        ) : (
          <p className="status-message" role="status">Loading idea...</p>
        )}
      </div>
    );
  }
  return <IdeaView idea={idea} version={version} put={put} leaving={leaving} />;
}

/** "today", "yesterday" or "on 3 Dec". */
function dayOf(iso: string) {
  const at = new Date(iso);
  const days = Math.round((new Date().setHours(0, 0, 0, 0) - new Date(iso).setHours(0, 0, 0, 0)) / 86_400_000);
  if (days <= 0) return 'today';
  if (days === 1) return 'yesterday';
  return `on ${at.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}`;
}

interface ViewProps {
  idea: Idea;
  version: number;
  put: (idea: Idea) => void;
  leaving: { current: boolean };
}

function IdeaView({ idea, version, put, leaving }: ViewProps) {
  const place = { orgId: idea.organization_id, projectId: idea.project_id };
  const page = useDiscussion(idea.page.id, place.orgId, place.projectId);
  const { reload } = page;
  const phone = useMediaQuery(SHELL_MOBILE_QUERY);
  /** The question pressed last: the drawing follows it. */
  const [pressed, setPressed] = useState<string>();
  const [talkOpen, setTalkOpen] = useState(false);

  // The first version is what the hook reads by itself.
  useEffect(() => {
    if (version > 1) void reload();
  }, [version, reload]);

  const blocks = page.discussion?.blocks ?? idea.page.blocks;
  const answers = page.discussion?.answers ?? idea.page.answers;
  const open = idea.state === 'open';
  const quiet = useResearching(idea.working_at);
  const researching = open && quiet !== null;
  const { points } = idea;
  /** Nothing but the talk yet: nothing to decide but to delete it. */
  const bare = researching && !blocks.length && !points.for.length && !points.against.length && !points.open.length;
  /** Who researched: the last AI that builds the idea, not the one that doubts it. */
  const builder = [...idea.turns].reverse().find((t) => t.author_kind === 'ai' && t.role !== 'doubts')?.author_name
    ?? idea.findings.find((f) => f.agent)?.agent ?? idea.working_agent;

  const from = builder
    ? `${idea.project_name}, from your talk with ${builder} ${researching ? 'now' : dayOf(idea.working_at ?? idea.created_at)}`
    : `${idea.project_name}, ${dayOf(idea.created_at)}`;
  const actions = <IdeaActions idea={idea} bare={bare} put={put} leaving={leaving} />;

  return (
    <div className="page-shell idea-page">
      <header className="page-header idea-head">
        <div className="idea-title">
          <Link className="idea-back" to="/ideas">Ideas</Link>
          <h1>{idea.title}</h1>
          <p className="idea-from">{from}</p>
          {idea.summary && <p className="idea-summary">{idea.summary}</p>}
          {idea.originals.length > 0 && (
            <p className="idea-made-from">
              Made from {idea.originals.map((one) => <Link key={one.id} to={`/ideas/${one.id}`}>{one.title}</Link>)}
            </p>
          )}
          {idea.state === 'combined' && idea.combined_into_id && (
            <p className="idea-made-from">
              Combined into another idea. <Link to={`/ideas/${idea.combined_into_id}`}>Open that idea</Link>
            </p>
          )}
        </div>
        {!phone && actions}
      </header>

      {researching && (
        <p className="idea-card-working idea-working">
          {idea.working_agent || 'AI'} is researching · {ago(quiet!)}
        </p>
      )}

      <div className="idea-columns">
        <div className="idea-main">
          <IdeaStage idea={idea} blocks={blocks} answers={answers} pressed={pressed} bare={bare} />
          <div className="idea-discuss">
            {!bare && <IdeaQuestions idea={idea} page={page} onPress={setPressed} />}
            <IdeaTalk idea={idea} open={bare || talkOpen} fixed={bare} onToggle={() => setTalkOpen((v) => !v)} />
          </div>
        </div>
        <aside className="idea-side">
          <IdeaFindings findings={idea.findings} agent={builder} />
          {open && !bare && <AddToTalk idea={idea} put={put} onAdded={() => setTalkOpen(true)} />}
        </aside>
      </div>

      {phone && actions}
    </div>
  );
}
