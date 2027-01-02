import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Button } from 'arc-frontend/react';
import { fetchGoalDiscussion, type GoalDiscussion } from '../../../lib/api/goalWindow';
import { isQuestion, visibleBlocks } from '../../../lib/discussions/visible';
import { NowPiece, type NowProps } from '../NowPiece';

export function Discuss({ goal, orgId, save }: NowProps) {
  const [page, setPage] = useState<GoalDiscussion | null>(null);
  const [copied, setCopied] = useState('');

  useEffect(() => {
    let cancelled = false;
    const load = () => {
      fetchGoalDiscussion(orgId, goal.projectId, goal.id)
        .then((found) => {
          if (!cancelled) setPage(found);
        })
        .catch((error: unknown) => console.error('Could not load the discussion', error));
    };
    load();
    // Answers given on the page are read when the person comes back.
    window.addEventListener('focus', load);
    return () => {
      cancelled = true;
      window.removeEventListener('focus', load);
    };
  }, [orgId, goal.projectId, goal.id]);

  const questions = page ? visibleBlocks(page.blocks, page.answers).filter(isQuestion) : [];
  const open = questions.filter((q) => {
    const answer = page?.answers[q.id];
    return answer?.value === undefined || answer.stale || answer.unclear;
  });
  const left = open.length;
  const title = !questions.length ? 'Talk it through' : left ? `${left} to answer` : 'All answered';

  async function copy() {
    if (!page) return;
    try {
      await navigator.clipboard.writeText(page.copy_text);
      setCopied('Answers copied. Paste them in your AI');
    } catch (error) {
      console.error('Could not copy the answers', error);
      setCopied('Could not copy');
    }
  }

  return (
    <NowPiece
      eyebrow="Discuss"
      title={title}
      actions={
        <>
          <p className="goal-soft goal-window-hint">
            {copied || (left ? `Answer ${left === 1 ? 'it' : `all ${left}`} to go on` : '')}
          </p>
          {page ? (
            <Button icon="copy" onClick={() => void copy()}>
              Copy answers for the AI
            </Button>
          ) : null}
          <Button
            variant={left ? 'secondary' : 'primary'}
            icon="arrow-right"
            aria-disabled={left > 0 || undefined}
            onClick={() => (left ? undefined : void save({ stage: 'ready' }))}
          >
            Move to Ready
          </Button>
        </>
      }
    >
      {left ? (
        <ul className="goal-plain">
          {open.map((q) => (
            <li key={q.id}>{q.question ?? q.title}</li>
          ))}
        </ul>
      ) : null}
      {page ? (
        <Link
          className="goal-window-link"
          to={`/discuss/${encodeURIComponent(page.id)}?org=${encodeURIComponent(orgId)}&project=${encodeURIComponent(goal.projectId)}`}
        >
          Open the page
        </Link>
      ) : null}
    </NowPiece>
  );
}
