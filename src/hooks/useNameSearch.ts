import { useEffect, useRef, useState } from 'react';
import { ApiError } from '../lib/api/client';
import {
  checkNameCandidate,
  checkNameHandles,
  createNameSession,
  createNameSessionBasics,
  fetchNameSession,
  recommendNameCandidate,
  setNameCandidateFavorite,
} from '../lib/api/names';
import { userMessage, WEB_ERROR } from '../lib/errors/messages';
import { mergeCheckedCandidates } from '../lib/names/wave';
import { BELOW_TOP_REASON_MESSAGE, ERR_ARC_NAME_24 } from '../lib/names/winnerReason';
import { lateKey, type LateCheck, type LateChecks } from '../lib/seo/nameFacts';
import { runNameSearch, SEARCH_GROUP, searchTitle } from '../lib/seo/nameSearch';
import { nameSummary } from '../lib/seo/nameSummary';
import { hubCountLabel } from '../lib/ui/hubCount';
import type { NameCandidate, ProjectNameSession } from '../types/name-session';

const SEARCH_SIZE = 20;

type Run = { total: number; before: ReadonlySet<string> };
/** `create`: the names did not load because no search was started. */
type Failed = { total: number; refinement?: string; create?: boolean };
export type ChooseError = { message: string; needsReason: boolean };
/** `domains:<id>` or `handles:<id>`. */
export type Probes = ReadonlySet<string>;

function without(set: Probes, key: string): Probes {
  const next = new Set(set);
  next.delete(key);
  return next;
}

/** The name search on screen: what was found, what is being checked, kept and chosen. */
export function useNameSearch(
  sessionId: string | null,
  onStarted: (sessionId: string) => void,
) {
  const [draft, setDraft] = useState('');
  const [blank, setBlank] = useState(false);
  const [session, setSession] = useState<ProjectNameSession | null>(null);
  const [candidates, setCandidates] = useState<NameCandidate[]>([]);
  const [run, setRun] = useState<Run | null>(null);
  const [failed, setFailed] = useState<Failed | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [heartError, setHeartError] = useState<string | null>(null);
  const [announcement, setAnnouncement] = useState('');
  const [pending, setPending] = useState<Probes>(new Set());
  const [handleFailed, setHandleFailed] = useState<Probes>(new Set());
  const [late, setLate] = useState<LateChecks>(new Set());
  const [choosing, setChoosing] = useState(false);
  const [chooseError, setChooseError] = useState<ChooseError | null>(null);

  const inputRef = useRef<HTMLTextAreaElement>(null);
  const actionRef = useRef<HTMLButtonElement>(null);
  /** The session already on screen, so writing it to the URL does not reload it. */
  const shownRef = useRef<string | null>(null);
  const runRef = useRef<AbortController | null>(null);
  const candidatesRef = useRef<NameCandidate[]>([]);
  const heartQueue = useRef<Promise<unknown>>(Promise.resolve());
  const heartWanted = useRef(new Map<string, boolean>());
  const heartSaved = useRef(new Map<string, boolean>());
  /** Checks already asked for on this session: each is sent once. */
  const askedRef = useRef(new Set<string>());

  /** Ends the search in flight, including the slow checks that follow it. */
  function halt() {
    runRef.current?.abort();
    setLate(new Set());
  }

  function replaceCandidates(next: NameCandidate[]) {
    candidatesRef.current = next;
    setCandidates(next);
  }

  function adopt(next: ProjectNameSession | null) {
    shownRef.current = next?.id ?? null;
    askedRef.current = new Set();
    setPending(new Set());
    setHandleFailed(new Set());
    setChooseError(null);
    setSession(next);
    replaceCandidates(next?.candidates ?? []);
  }

  useEffect(() => () => runRef.current?.abort(), []);

  useEffect(() => {
    if (sessionId && shownRef.current === sessionId) return;
    halt();
    runRef.current = null;
    adopt(null);
    setRun(null);
    setFailed(null);
    setLoadError(null);
    setHeartError(null);
    setBlank(false);
    setDraft('');
    setAnnouncement('');
    if (!sessionId) return;
    let cancelled = false;
    fetchNameSession(sessionId)
      .then((loaded) => {
        if (cancelled) return;
        adopt(loaded);
        setDraft(loaded.productDescription.whatItIs ?? '');
      })
      .catch((err) => {
        if (!cancelled) setLoadError(userMessage(err, WEB_ERROR.LOAD, { thing: 'these names' }));
      });
    return () => {
      cancelled = true;
    };
  }, [sessionId]);

  function startController() {
    halt();
    const controller = new AbortController();
    runRef.current = controller;
    setFailed(null);
    setLoadError(null);
    setAnnouncement('');
    return controller;
  }

  function receive(list: NameCandidate[]) {
    const current = candidatesRef.current;
    const byId = new Map(current.map((item) => [item.id, item]));
    const fresh = list.filter((item) => !byId.has(item.id));
    // Hearts belong to this page: a check that returns late must not undo one.
    // A domain check also answers with no handles, which must not erase known ones.
    const updates = list
      .filter((item) => byId.has(item.id))
      .map((item) => {
        const known = byId.get(item.id)!;
        return {
          ...item,
          favorited: known.favorited,
          handleChecks: item.handleChecks?.length ? item.handleChecks : known.handleChecks,
          organicCompetition: item.organicCompetition ?? known.organicCompetition,
        };
      });
    replaceCandidates([...mergeCheckedCandidates(current, updates), ...fresh]);
    if (fresh.length) {
      setAnnouncement(
        `${hubCountLabel(candidatesRef.current.length, 'name')} found. Checking domains.`,
      );
    }
  }

  async function search(
    target: ProjectNameSession,
    total: number,
    refinement: string | undefined,
    controller: AbortController,
  ) {
    const existing = candidatesRef.current;
    setRun({ total, before: new Set(existing.map((item) => item.id)) });
    const result = await runNameSearch({
      sessionId: target.id,
      whatItIs: target.productDescription.whatItIs || target.title,
      title: target.title,
      existing,
      total,
      refinement,
      signal: controller.signal,
      onCandidates: (list) => {
        if (runRef.current === controller) receive(list);
      },
      onLateQueued: (keys) => {
        if (runRef.current === controller && !controller.signal.aborted) {
          setLate((prev) => new Set([...prev, ...keys]));
        }
      },
      onLateChecked: (kind, id, checked) => {
        if (runRef.current !== controller) return;
        if (checked) receiveLate(kind, id, checked);
        setLate((prev) => without(prev, lateKey(kind, id)));
      },
    });
    if (runRef.current !== controller || controller.signal.aborted) return;
    setRun(null);
    const all = candidatesRef.current;
    if (result.failed) {
      setFailed({ total: all.length ? SEARCH_GROUP : total, refinement });
    }
    setAnnouncement(all.length ? nameSummary(all) : '');
  }

  /**
   * A slow answer may carry an older heart or an older answer of the other slow
   * check, so only what it was asked for is taken.
   */
  function receiveLate(kind: LateCheck, id: string, checked: NameCandidate) {
    const answer =
      kind === 'endings'
        ? { domainChecks: checked.domainChecks, takenEndingCount: checked.takenEndingCount }
        : {
            organicCompetition: checked.organicCompetition,
            domainHistory: checked.domainHistory,
            comIncumbency: checked.comIncumbency,
          };
    replaceCandidates(
      candidatesRef.current.map((item) => (item.id === id ? { ...item, ...answer } : item)),
    );
  }

  async function searchAgain(total: number, refinement?: string) {
    if (!session) return;
    const controller = startController();
    // The pressed control goes away while names arrive; Stop takes the focus.
    actionRef.current?.focus();
    await search(session, total, refinement, controller);
  }

  async function createAndSearch(text: string) {
    const controller = startController();
    setRun({ total: SEARCH_SIZE, before: new Set(candidatesRef.current.map((item) => item.id)) });
    try {
      const created = await createNameSession(createNameSessionBasics(searchTitle(text), text));
      if (controller.signal.aborted) return;
      const loaded = await fetchNameSession(created.id);
      if (controller.signal.aborted) return;
      adopt(loaded);
      onStarted(loaded.id);
      await search(loaded, SEARCH_SIZE, undefined, controller);
    } catch {
      if (controller.signal.aborted) return;
      setRun(null);
      setFailed({ total: SEARCH_SIZE, create: true });
    }
  }

  function submit() {
    const text = draft.trim();
    setBlank(!text);
    if (!text) {
      inputRef.current?.focus();
      return;
    }
    if (session && text === (session.productDescription.whatItIs ?? '').trim()) {
      void searchAgain(candidates.length ? SEARCH_GROUP : SEARCH_SIZE);
    } else {
      void createAndSearch(text);
    }
  }

  function stop() {
    halt();
    setRun(null);
    setAnnouncement(
      candidatesRef.current.length
        ? `Stopped. ${nameSummary(candidatesRef.current)}`
        : 'Stopped.',
    );
  }

  function changeDraft(value: string) {
    setDraft(value);
    if (value.trim()) setBlank(false);
  }

  function setFavorite(id: string, favorited: boolean) {
    replaceCandidates(
      candidatesRef.current.map((item) => (item.id === id ? { ...item, favorited } : item)),
    );
  }

  function toggleHeart(candidate: NameCandidate) {
    if (!session) return;
    const target = session.id;
    const { id } = candidate;
    const favorited = candidate.favorited !== true;
    if (!favorited) askedRef.current.delete(`handles:${id}`);
    if (!heartSaved.current.has(id)) heartSaved.current.set(id, !favorited);
    heartWanted.current.set(id, favorited);
    setHeartError(null);
    setFavorite(id, favorited);
    // One at a time, so the server ends on the last press.
    heartQueue.current = heartQueue.current.then(async () => {
      try {
        await setNameCandidateFavorite(target, id, { favorited });
        heartSaved.current.set(id, favorited);
        if (heartWanted.current.get(id) === favorited) heartSaved.current.delete(id);
      } catch (err) {
        if (heartWanted.current.get(id) !== favorited) return;
        setFavorite(id, heartSaved.current.get(id) === true);
        heartSaved.current.delete(id);
        setHeartError(userMessage(err, WEB_ERROR.SAVE, { thing: `the heart on ${candidate.name}` }));
      }
    });
  }

  /** Sends a check once, and keeps its key pending while it runs. */
  async function probe(key: string, send: (target: string) => Promise<NameCandidate | null>) {
    const target = shownRef.current;
    if (!target || askedRef.current.has(key)) return;
    askedRef.current.add(key);
    setHandleFailed((prev) => without(prev, key));
    setPending((prev) => new Set(prev).add(key));
    try {
      const checked = await send(target);
      if (checked && shownRef.current === target) receive([checked]);
    } catch {
      // Unchecked reads Unknown (BR-NAME-02); handles also offer Try again.
      if (shownRef.current === target && key.startsWith('handles:')) {
        setHandleFailed((prev) => new Set(prev).add(key));
      }
    } finally {
      setPending((prev) => without(prev, key));
    }
  }

  function ensureDomains(candidate: NameCandidate) {
    // A running search already has its own names queued.
    if (candidate.domainChecks?.length || (run && !run.before.has(candidate.id))) return;
    void probe(`domains:${candidate.id}`, (target) =>
      checkNameCandidate(target, candidate.name),
    );
  }

  function ensureHandles(candidate: NameCandidate) {
    if (!candidate.favorited || candidate.handleChecks?.length) return;
    const key = `handles:${candidate.id}`;
    void probe(key, async (target) => {
      // The API only checks names it already knows are kept.
      await heartQueue.current;
      const current = candidatesRef.current.find((item) => item.id === candidate.id);
      if (!current?.favorited) {
        askedRef.current.delete(key);
        return null;
      }
      return checkNameHandles(target, candidate.name);
    });
  }

  function retryHandles(candidate: NameCandidate) {
    const key = `handles:${candidate.id}`;
    askedRef.current.delete(key);
    ensureHandles(candidate);
  }

  /** True when the choice was saved. */
  async function choose(candidate: NameCandidate) {
    if (!session) return false;
    const target = session.id;
    setChooseError(null);
    setChoosing(true);
    try {
      await heartQueue.current;
      const updated = await recommendNameCandidate(target, candidate.id);
      if (shownRef.current !== target) return false;
      setSession(updated);
      return true;
    } catch (err) {
      const needsReason = err instanceof ApiError && err.code === ERR_ARC_NAME_24;
      setChooseError({
        needsReason,
        message: needsReason
          ? BELOW_TOP_REASON_MESSAGE
          : userMessage(err, WEB_ERROR.SAVE, { thing: 'your choice' }),
      });
      return false;
    } finally {
      setChoosing(false);
    }
  }

  return {
    session,
    candidates,
    run,
    failed,
    loadError,
    heartError,
    announcement,
    draft,
    blank,
    inputRef,
    actionRef,
    pending,
    handleFailed,
    late,
    choosing,
    chooseError,
    adopt,
    changeDraft,
    submit,
    stop,
    searchAgain,
    toggleHeart,
    ensureDomains,
    ensureHandles,
    retryHandles,
    choose,
  };
}

export type NameSearch = ReturnType<typeof useNameSearch>;
