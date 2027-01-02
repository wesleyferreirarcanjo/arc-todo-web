import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Badge } from 'arc-frontend/react';
import type { IdeaCard as Idea } from '../../lib/api/ideas';
import { MainDrawing } from '../discussion/MainDrawing';

/** Without a write for this long the card no longer says that an AI works. */
export const RESEARCH_MS = 2 * 60_000;

const count = (n: number, one: string, many = one) => (n > 0 ? `${n} ${n === 1 ? one : many}` : '');

/** Milliseconds since the AI last wrote, while that is recent. Counts on by itself and then ends. */
export function useResearching(at: string | null): number | null {
  const [, tick] = useState(0);
  const ago = at ? Math.max(0, Date.now() - Date.parse(at)) : Infinity;
  const recent = ago < RESEARCH_MS;
  useEffect(() => {
    if (!recent) return undefined;
    const timer = setInterval(() => tick((n) => n + 1), 1000);
    return () => clearInterval(timer);
  }, [recent, at]);
  return recent ? ago : null;
}

/** "20 s ago", from the milliseconds since the AI wrote. */
export function ago(ms: number) {
  const seconds = Math.floor(ms / 1000);
  return `${seconds < 60 ? `${seconds} s` : `${Math.floor(seconds / 60)} min`} ago`;
}

export function IdeaCard({ idea }: { idea: Idea }) {
  const quiet = useResearching(idea.working_at);
  /** What the card showed first: a later version is marked for a moment. */
  const first = useRef(idea.updated_at);
  const { counts } = idea;
  const line = [
    count(counts.for, 'for'),
    count(counts.against, 'against'),
    count(counts.sources, 'source', 'sources'),
  ].filter(Boolean).join(' · ');
  return (
    <article className="idea-card" data-idea={idea.id}>
      <MainDrawing
        small
        blocks={idea.page.blocks}
        answers={idea.page.answers}
        place={{ orgId: idea.organization_id, projectId: idea.project_id }}
      />
      <div className="idea-card-text">
        <div className="idea-card-head">
          <span className="idea-card-project">{idea.project_name}</span>
          {counts.questions > 0 ? <Badge tone="warning">{count(counts.questions, 'question', 'questions')}</Badge> : null}
        </div>
        <h2>
          {/* Its ::after covers the card, so the whole card is this one link. */}
          <Link className="idea-card-link" to={`/ideas/${idea.id}`}>{idea.title}</Link>
        </h2>
        {idea.summary ? <p className="idea-card-summary">{idea.summary}</p> : null}
        {quiet !== null ? (
          <p className="idea-card-working">
            {idea.working_agent || 'AI'} is researching · {ago(quiet)}
          </p>
        ) : line ? (
          <p className="idea-card-counts">{line}</p>
        ) : null}
      </div>
      {idea.updated_at !== first.current ? <span key={idea.updated_at} className="idea-card-changed" aria-hidden /> : null}
    </article>
  );
}
