import { useCallback, useState } from 'react';
import {
  createDesignComment,
  fetchDesignComments,
  patchDesignComment,
  replyDesignComment,
} from '../../lib/api/design';
import { userMessage, WEB_ERROR } from '../../lib/errors/messages';
import type { DesignCommentThread } from '../../types/design';
import type { PinPoint } from './CommentsLayer';

/** Comment threads of the whole design (all pages); the page filters by id. */
export function useDesignComments(orgId: string, projectId: string) {
  const [threads, setThreads] = useState<DesignCommentThread[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const refresh = useCallback(async () => {
    try {
      setThreads(await fetchDesignComments(orgId, projectId));
      setError(null);
    } catch (err) {
      setError(userMessage(err, WEB_ERROR.LOAD, { thing: 'the comments' }));
    }
  }, [orgId, projectId]);

  /** Runs a write, reloads the threads, and keeps the form text on failure. */
  const write = useCallback(
    async <T,>(job: () => Promise<T>): Promise<T> => {
      setBusy(true);
      try {
        const result = await job();
        await refresh();
        return result;
      } catch (err) {
        setError(userMessage(err, WEB_ERROR.SAVE, { thing: 'the comment' }));
        throw err;
      } finally {
        setBusy(false);
      }
    },
    [refresh],
  );

  return {
    threads,
    error,
    busy,
    refresh,
    post: (pageId: string, pin: PinPoint, body: string) =>
      write(() =>
        createDesignComment(orgId, projectId, {
          page_id: pageId,
          board_id: pin.boardId,
          x: pin.x,
          y: pin.y,
          body: body.trim(),
        }),
      ),
    reply: (id: string, body: string) =>
      write(() => replyDesignComment(orgId, projectId, id, body.trim())).then(() => undefined),
    setStatus: (id: string, status: 'open' | 'resolved') =>
      write(() => patchDesignComment(orgId, projectId, id, { status })).then(() => undefined),
    edit: (id: string, body: string) =>
      write(() => patchDesignComment(orgId, projectId, id, { body: body.trim() })).then(() => undefined),
  };
}
