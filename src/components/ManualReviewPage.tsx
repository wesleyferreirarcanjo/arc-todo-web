import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { Button } from 'arc-frontend/react';
import { API_BASE_URL } from '../lib/api/client';
import { getToken } from '../lib/auth/tokenStorage';
import { useMotionTransition } from '../lib/motion/useMotionTransition';

type Review = {
  taskId: string; projectId: string; userId: string; revision: string; version: string;
  title: string; displayId: string; ready: boolean; origin: string; reason?: string;
};

const update = 'Install or update Arc Todo to version 0.17.12 or later, then reload this page and try again.';

export function ManualReviewPage({ taskId }: { taskId: string }) {
  const { fast } = useMotionTransition();
  const [row, setRow] = useState<Review>();
  const [message, setMessage] = useState('Checking review…');
  useEffect(() => {
    const abort = new AbortController();
    const token = getToken();
    if (!token) {
      setMessage('Sign in to Arc Todo, then reopen this link.');
      return;
    }
    if (!/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/.test(taskId)) {
      setMessage('Invalid review link.');
      return;
    }
    const changed = () => {
      if (getToken() !== token) {
        setRow(undefined);
        setMessage('Account changed. Refresh this page.');
      }
    };
    window.addEventListener('storage', changed);
    fetch(API_BASE_URL + '/qa-runs/manual-review/' + taskId, {
      cache: 'no-store', credentials: 'omit', redirect: 'error',
      signal: AbortSignal.any([abort.signal, AbortSignal.timeout(10000)]),
      headers: { Authorization: 'Bearer ' + token },
    }).then(async response => {
      if (!response.ok) {
        setMessage(response.status === 401 ? 'Sign in to Arc Todo, then reopen this link.' :
          response.status === 403 ? 'No review assigned to this account.' : 'Review unavailable. Refresh to retry.');
        return;
      }
      const data: Review = await response.json();
      if (abort.signal.aborted) return;
      if (getToken() !== token) return changed();
      if (!data.ready) return setMessage(data.reason || 'No pending review.');
      if (data.taskId !== taskId || data.origin !== location.origin || !data.version ||
          !data.projectId || !data.userId || data.revision !== 'fictional-inbox-v1') throw Error('Invalid review');
      setRow(data);
      setMessage('');
    }).catch(() => {
      if (!abort.signal.aborted) setMessage('Review unavailable. Refresh to retry.');
    });
    return () => {
      abort.abort();
      window.removeEventListener('storage', changed);
    };
  }, [taskId]);

  return <main className="login-page">
    <div className="login-stage">
      <article className="login-card" data-task-id={row?.taskId} data-project-id={row?.projectId}>
        <h1>Review inbox</h1>
        {row && <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={fast}>
          <h2>{row.displayId} · {row.title}</h2>
          <p className="subtitle">Fictional Inbox · 2 checks</p>
          <Button variant="primary" data-arc-review="manual" data-task-id={row.taskId}
            data-project-id={row.projectId} data-review-user={row.userId}
            data-revision={row.revision} data-version={row.version}
            onClick={event => setMessage(!event.isTrusted
              ? 'Click Review now yourself or focus the button and press Enter.'
              : event.currentTarget.dataset.reviewAccepted
                ? 'Continue in the extension. If the panel stays closed, open Arc Todo from your browser toolbar.'
                : update)}>
            Review now
          </Button>
        </motion.div>}
        <div role="status">
          <motion.p key={message} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={fast}
            className="subtitle">{message}</motion.p>
          {message === update && <a href="/download">Download the extension</a>}
        </div>
      </article>
    </div>
  </main>;
}
