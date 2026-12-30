import { createContext, useContext, useEffect, useRef, useState, type ReactNode, type SyntheticEvent } from 'react';
import { Button } from 'arc-frontend/react';
import { motion } from 'framer-motion';
import { API_BASE_URL } from '../lib/api/client';
import { getToken } from '../lib/auth/tokenStorage';
import { useMotionTransition } from '../lib/motion/useMotionTransition';
import { verificationEnabled } from '../lib/verification';
import type { Task } from '../types/todo';
import { protectedProject } from './BoardVerification';

type Row = {
  taskId: string; projectId: string; revision: string; displayId: string;
  readiness: string; pinned: boolean; skipped: boolean; deferred: boolean;
  decisions: { decisionId: string }[];
};
type Page = { version: string; items: Row[]; nextOffset: number | null };
type Change = { action: 'pin' | 'unpin'; taskId: string; projectId: string; revision: string; expectedVersion: string };
const stop = (event: SyntheticEvent) => event.stopPropagation();

// Keep an expired rehearsal session on the board. The general API client redirects on 401.
async function inbox(token: string, change?: Change) {
  const items: Row[] = [];
  let version = '';
  for (;;) {
    if (getToken() !== token) throw Error('Account changed');
    const write = !items.length && change;
    const response = await fetch(API_BASE_URL + '/qa-runs/review-inbox' + (write ? '' : '?offset=' + items.length), {
      cache: 'no-store', credentials: 'omit', redirect: 'error', signal: AbortSignal.timeout(10000),
      headers: { Authorization: 'Bearer ' + token, ...(write && { 'Content-Type': 'application/json' }) },
      ...(write && { method: 'PUT', body: JSON.stringify(write) }),
    });
    if (!response.ok) throw Error('Review unavailable');
    const page: Page = await response.json();
    if (token !== getToken() || !page.version || (version && page.version !== version)) throw Error('Stale review');
    version = page.version;
    items.push(...page.items);
    if (page.nextOffset === null) return { items, version };
    if (!page.items.length || page.nextOffset !== items.length) throw Error('Invalid review page');
  }
}

const Board = createContext<{
  page?: Awaited<ReturnType<typeof inbox>>; userId: string; update: (change?: Change) => Promise<void>;
} | undefined>(undefined);

export function ReviewBoard({ userId, children }: { userId?: string; children: ReactNode }) {
  const [page, setPage] = useState<Awaited<ReturnType<typeof inbox>>>();
  const serial = useRef(0);
  const token = verificationEnabled() && userId && location.origin === 'http://localhost:5173' &&
    API_BASE_URL === 'http://localhost:3000' && getToken();
  async function update(change?: Change) {
    if (!token) return;
    const id = ++serial.current;
    const result = await inbox(token, change);
    if (id === serial.current || (change && getToken() === token)) {
      ++serial.current;
      setPage(result);
    }
  }
  useEffect(() => {
    setPage(undefined);
    if (!token) return;
    const refresh = () => void update().catch(() => setPage(undefined));
    refresh();
    const timer = window.setInterval(refresh, 60000);
    window.addEventListener('focus', refresh);
    window.addEventListener('storage', refresh);
    return () => {
      ++serial.current;
      window.clearInterval(timer);
      window.removeEventListener('focus', refresh);
      window.removeEventListener('storage', refresh);
    };
  }, [token, userId]);
  return <Board.Provider value={userId && token ? { page, userId, update } : undefined}>{children}</Board.Provider>;
}

export function ReviewActions({ task, revision }: { task: Task; revision: string }) {
  const { fast } = useMotionTransition();
  const [busy, setBusy] = useState(false);
  const [message, notify] = useState('');
  const board = useContext(Board);
  if (!board?.page || task.parentTaskId || task.isBug || task.metadata?.reviewOnly ||
      protectedProject(task.projectId, task.displayId?.replace(/^#|-[0-9]+$/g, '')) ||
      !['dev_test', 'qa_test'].includes(task.status)) return null;
  const { page, userId } = board;
  const row = page.items.find(item => item.taskId === task.id && item.projectId === task.projectId && item.revision === revision);
  if (!row || row.readiness !== 'ready' || row.deferred || row.skipped || !row.decisions[0]) return null;

  const toggle = async () => {
    if (busy) return;
    setBusy(true);
    notify('');
    try {
      await board.update({ taskId: task.id, projectId: task.projectId, revision: row.revision,
        action: row.pinned ? 'unpin' : 'pin', expectedVersion: page.version });
    } catch {
      notify('Queue changed or unavailable. Refresh and try again.');
      await board.update().catch(() => notify('Reconnect and refresh the board.'));
    } finally { setBusy(false); }
  };
  return <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={fast}
    className="tasks-page-actions"
    onPointerDown={stop} onPointerUp={stop} onClick={stop} onKeyDown={stop} onDoubleClick={stop}>
    <Button size="sm" variant="primary" disabled={busy} aria-label={'Review now ' + row.displayId}
      data-arc-review="1" data-task-id={task.id} data-project-id={task.projectId} data-review-user={userId}
      data-revision={row.revision} data-version={page.version} data-decision-id={row.decisions[0].decisionId}
      onClick={event => {
        if (event.detail <= 1) notify(event.currentTarget.dataset.reviewAccepted ? 'Open the extension to continue.' : 'install');
      }}>
      Review now
    </Button>
    <Button size="sm" disabled={busy} pressed={row.pinned} onClick={event => { if (event.detail <= 1) void toggle(); }}
      aria-label={(row.pinned ? 'Queued · Undo for ' : '+ Queue ') + row.displayId}>
      <motion.span key={String(row.pinned)} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={fast}>
        {row.pinned ? 'Queued' : '+ Queue'}
      </motion.span>
    </Button>
    {message && <span role="status">{message === 'install'
      ? <a href="/download" target="_blank" rel="noopener noreferrer">Install or update the extension, then retry</a>
      : message}</span>}
  </motion.div>;
}
