/** A discussion page as it is read and answered: saved answers, unsent ones on top, and polling. */
import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError } from '../../lib/api/client';
import {
  fetchDiscussion, fetchDiscussionById, PAGE_KEY, saveDiscussionAnswers,
  type Answer, type AnswerInput, type AnswerPatch, type Discussion, type DiscussionPlace,
} from '../../lib/api/discussions';
import { userMessage, WEB_ERROR } from '../../lib/errors/messages';

const SAVE_DELAY = 600;
// ponytail: another device's answer arrives by polling; a live stream would replace this.
const POLL = 5000;
const storageKey = (id: string) => `arc-todo-discussion:${id}`;

function readPending(id: string): AnswerPatch {
  try {
    return JSON.parse(localStorage.getItem(storageKey(id)) ?? '{}') as AnswerPatch;
  } catch {
    return {};
  }
}

function writePending(id: string, pending: AnswerPatch) {
  try {
    if (Object.keys(pending).length) localStorage.setItem(storageKey(id), JSON.stringify(pending));
    else localStorage.removeItem(storageKey(id));
  } catch {
    // Storage is blocked: unsent answers live only while the page is open.
  }
}

/** The saved answers with the unsent ones on top. */
function overlay(answers: Record<string, Answer>, pending: AnswerPatch): Record<string, Answer> {
  const merged = { ...answers };
  for (const [blockId, next] of Object.entries(pending)) {
    if (next) merged[blockId] = next;
    else delete merged[blockId];
  }
  return merged;
}

export function useDiscussion(id: string, queryOrg: string | null, queryProject: string | null) {
  const [place, setPlace] = useState<DiscussionPlace | null>(null);
  const [server, setServer] = useState<Discussion | null>(null);
  const [pending, setPending] = useState<AnswerPatch>(() => readPending(id));
  const [error, setError] = useState<string | null>(null);
  /** A next page was written while this one is open. */
  const [arrived, setArrived] = useState(false);
  const [unsent, setUnsent] = useState<'offline' | 'refused' | null>(null);
  const pendingRef = useRef(pending);
  const serverRef = useRef(server);
  const placeRef = useRef(place);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const sending = useRef<Promise<void>>(Promise.resolve());
  // A read that started before the latest save must not bring old answers back.
  const generation = useRef(0);

  const keep = useCallback((next: AnswerPatch) => {
    pendingRef.current = next;
    writePending(id, next);
    setPending(next);
  }, [id]);

  const show = useCallback((next: Discussion) => {
    serverRef.current = next;
    setServer(next);
  }, []);

  const reload = useCallback(async () => {
    const mine = ++generation.current;
    try {
      let at = placeRef.current;
      if (!at && queryOrg && queryProject) at = { orgId: queryOrg, projectId: queryProject };
      const next = at ? await fetchDiscussion(at, id) : await fetchDiscussionById(id);
      if (!placeRef.current) {
        at ??= { orgId: next.organization_id, projectId: next.project_id };
        placeRef.current = at;
        setPlace(at);
      }
      if (mine !== generation.current) return;
      if (serverRef.current && (next.pages?.length ?? 1) > (serverRef.current.pages?.length ?? 1)) setArrived(true);
      show(next);
      // An unsent answer for a part the page no longer has would be refused with all the others.
      const ids = new Set([PAGE_KEY, ...next.blocks.map((b) => b.id)]);
      const kept = Object.entries(pendingRef.current).filter(([blockId]) => ids.has(blockId));
      if (kept.length !== Object.keys(pendingRef.current).length) keep(Object.fromEntries(kept));
      setError(null);
    } catch (err) {
      if (!serverRef.current) setError(userMessage(err, WEB_ERROR.LOAD, { thing: 'this page' }));
    }
  }, [id, keep, queryOrg, queryProject, show]);

  const send = useCallback(async (keepalive = false) => {
    const at = placeRef.current;
    const snapshot = pendingRef.current;
    if (!at || !Object.keys(snapshot).length) return;
    try {
      await saveDiscussionAnswers(at, id, snapshot, keepalive);
    } catch (err) {
      // The answers stay and the next poll or `online` sends them again.
      setUnsent(err instanceof ApiError ? 'refused' : 'offline');
      return;
    }
    setUnsent(null);
    generation.current += 1;
    if (serverRef.current) show({ ...serverRef.current, answers: overlay(serverRef.current.answers, snapshot) });
    keep(Object.fromEntries(Object.entries(pendingRef.current).filter(([key, value]) => snapshot[key] !== value)));
    await reload();
  }, [id, keep, reload, show]);

  const flush = useCallback(() => {
    clearTimeout(timer.current);
    timer.current = undefined;
    sending.current = sending.current.then(() => send());
    return sending.current;
  }, [send]);

  const answer = useCallback((blockId: string, next: AnswerInput | null) => {
    keep({ ...pendingRef.current, [blockId]: next && { value: next.value, comment: next.comment, unclear: next.unclear } });
    clearTimeout(timer.current);
    timer.current = setTimeout(() => void flush(), SAVE_DELAY);
  }, [flush, keep]);

  useEffect(() => {
    void reload().then(flush);
    const sync = () => {
      if (document.visibilityState === 'hidden' || timer.current) return;
      void (Object.keys(pendingRef.current).length && placeRef.current ? flush() : reload());
    };
    // The page is closing: send once more, past the life of the page.
    const close = () => void send(true);
    const poll = setInterval(sync, POLL);
    window.addEventListener('online', sync);
    window.addEventListener('pagehide', close);
    document.addEventListener('visibilitychange', sync);
    return () => {
      clearInterval(poll);
      clearTimeout(timer.current);
      timer.current = undefined;
      window.removeEventListener('online', sync);
      window.removeEventListener('pagehide', close);
      document.removeEventListener('visibilitychange', sync);
      close();
    };
  }, [flush, reload, send]);

  const discussion = server && { ...server, answers: overlay(server.answers, pending) };
  return { place, discussion, error, arrived, unsent, answer, flush, reload, latest: () => serverRef.current };
}
