import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { ApiError } from '../../lib/api/client';
import {
  disconnectDesignReviewAgent,
  fetchDesignReview,
  inviteDesignReviewAgent,
  saveDesignReview,
  sendDesignReviewOutcome,
  sendDesignReviewRequest,
  type DesignReviewInboxItem,
  type DesignReviewPairing,
} from '../../lib/api/design';
import { newId } from '../../lib/design/nodeDefaults';
import {
  checkOps,
  initialReview,
  newBranch,
  projectReview,
  reviewReducer,
  reviveReview,
  withIds,
  type DesignOp,
  type ReviewAction,
  type ReviewChange,
  type ReviewState,
} from '../../lib/design/review';
import type { DesignDoc } from '../../types/design';

const SAVE_DELAY_MS = 600;
const POLL_MS = 4000;
const CONTINUOUS_DELAY_MS = 1200;
const NO_PAIRING: DesignReviewPairing = {
  status: 'none',
  agent_name: null,
  expires_at: null,
  pending: 0,
  agent_state: null,
  agent_message: null,
  agent_message_at: null,
};

interface Options {
  orgId: string;
  projectId: string;
  pageId: string | null;
  /** Review panel open: load, save and poll only then. */
  enabled: boolean;
  base: DesignDoc;
}

/**
 * Agent replies become separate alternatives so several answers can be compared side by side.
 * The newest one is shown on the canvas once, when it arrives; after that the person's
 * Original/Draft choice stands (each proposal is imported only once, tracked by `lastSeq`).
 */
function importProposals(state: ReviewState, items: DesignReviewInboxItem[]): ReviewState {
  let next = state;
  for (const item of items.filter((i) => i.seq > state.lastSeq).sort((a, b) => a.seq - b.seq)) {
    if (checkOps(item.ops)) continue; // The API validated it; a bad stored row is skipped, never applied.
    const change: ReviewChange = {
      id: item.proposal_id,
      label: item.label,
      source: 'agent',
      agent: item.agent ?? undefined,
      ops: withIds(item.ops as DesignOp[]),
      enabled: true,
      baseVersion: item.base_version,
      scope: 'instance',
      requestId: item.request_id ?? undefined,
    };
    const branch = newBranch(`${item.agent ?? 'Agent'}: ${item.label}`.slice(0, 60), null, [change]);
    next = { ...next, branches: [...next.branches, branch], activeId: branch.id, view: 'draft', lastSeq: Math.max(next.lastSeq, item.seq) };
  }
  return next;
}

/**
 * Private review session for the open page: proposals, pins and pairing. State is saved per
 * owner on the API (never into the page doc); the editor only changes when the designer accepts.
 */
export function useDesignReview({ orgId, projectId, pageId, enabled, base }: Options) {
  const [state, rawDispatch] = useReducer(reviewReducer, undefined, initialReview);
  const [pairing, setPairing] = useState<DesignReviewPairing>(NO_PAIRING);
  const [invite, setInvite] = useState<{ code: string; expires_at: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  /** Polite announcement for the tray, e.g. "Proposal ready". */
  const [announce, setAnnounce] = useState('');
  /** The connection ended while a request was waiting for the agent. */
  const [dropped, setDropped] = useState(false);
  const pairingRef = useRef(pairing);
  const revision = useRef(0);
  const offline = useRef(false);
  const lastSaved = useRef<string>('');
  const lastSent = useRef<string>('');
  const stateRef = useRef(state);
  stateRef.current = state;

  /** Accept and Reject of an agent proposal are reported back to the agent (#arc-1061). */
  const dispatch = useCallback(
    (action: ReviewAction) => {
      const ids =
        action.type === 'accepted' ? action.changeIds : action.type === 'reject' ? [action.changeId] : [];
      const kind = action.type === 'accepted' ? 'accepted' : 'rejected';
      const agentIds = new Set(
        stateRef.current.branches.flatMap((b) => b.changes).filter((c) => c.source === 'agent').map((c) => c.id),
      );
      rawDispatch(action);
      if (!pageId) return;
      for (const id of ids.filter((i) => agentIds.has(i))) {
        sendDesignReviewOutcome(orgId, projectId, pageId, id, kind).catch((err: unknown) =>
          console.warn('Design review: outcome not sent', err),
        );
      }
    },
    [orgId, projectId, pageId],
  );

  const branch = state.branches.find((b) => b.id === state.activeId) ?? state.branches[0];
  const projection = useMemo(() => projectReview(base, branch), [base, branch]);

  const applyServer = useCallback((proposals: DesignReviewInboxItem[], nextPairing: DesignReviewPairing) => {
    const prev = pairingRef.current;
    if (prev.status === 'paired' && nextPairing.status === 'none') {
      setDropped(prev.pending > 0 || prev.agent_state === 'working');
    } else if (nextPairing.status !== 'none') {
      setDropped(false);
    }
    pairingRef.current = nextPairing;
    setPairing(nextPairing);
    if (nextPairing.status !== 'invited') setInvite(null);
    if (proposals.some((p) => p.seq > stateRef.current.lastSeq)) {
      const next = importProposals(stateRef.current, proposals);
      if (next.branches.length > stateRef.current.branches.length) setAnnounce('Proposal ready');
      stateRef.current = next;
      rawDispatch({ type: 'replace', state: next });
    }
  }, []);

  // Load on open and on page switch. A missing review endpoint keeps the session in this tab only.
  useEffect(() => {
    if (!enabled || !pageId) return;
    let cancelled = false;
    setLoaded(false);
    setError(null);
    fetchDesignReview(orgId, projectId, pageId)
      .then((review) => {
        if (cancelled) return;
        offline.current = false;
        revision.current = review.revision;
        const restored = reviveReview(review.state);
        lastSaved.current = JSON.stringify(restored);
        rawDispatch({ type: 'replace', state: restored });
        stateRef.current = restored;
        applyServer(review.proposals, review.pairing);
        setLoaded(true);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        console.warn('Design review: session not loaded', err);
        offline.current = true;
        rawDispatch({ type: 'replace', state: initialReview() });
        setError("Review can't be saved right now. Proposals stay in this tab until you reload.");
        setLoaded(true);
      });
    return () => {
      cancelled = true;
    };
  }, [enabled, pageId, orgId, projectId, applyServer]);

  // Debounced private save with a revision check; another tab's newer save wins and is reloaded.
  useEffect(() => {
    if (!enabled || !pageId || !loaded || offline.current) return;
    const json = JSON.stringify(state);
    if (json === lastSaved.current) return;
    const timer = window.setTimeout(() => {
      saveDesignReview(orgId, projectId, pageId, state, revision.current)
        .then((r) => {
          revision.current = r.revision;
          lastSaved.current = json;
          setError(null);
        })
        .catch(async (err: unknown) => {
          if (err instanceof ApiError && err.status === 409) {
            const fresh = await fetchDesignReview(orgId, projectId, pageId);
            revision.current = fresh.revision;
            const restored = reviveReview(fresh.state);
            lastSaved.current = JSON.stringify(restored);
            rawDispatch({ type: 'replace', state: restored });
            setError('This review changed in another tab, so it was reloaded.');
            return;
          }
          console.warn('Design review: save failed', err);
          setError("Review changes aren't saved yet. They stay in this tab.");
        });
    }, SAVE_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [state, enabled, pageId, loaded, orgId, projectId]);

  // Poll for agent replies only while an agent is invited or paired.
  useEffect(() => {
    if (!enabled || !pageId || !loaded || pairing.status === 'none') return;
    const timer = window.setInterval(() => {
      fetchDesignReview(orgId, projectId, pageId)
        .then((r) => applyServer(r.proposals, r.pairing))
        .catch((err: unknown) => console.warn('Design review: poll failed', err));
    }, POLL_MS);
    return () => window.clearInterval(timer);
  }, [enabled, pageId, loaded, pairing.status, orgId, projectId, applyServer]);

  const connect = useCallback(async () => {
    try {
      const created = await inviteDesignReviewAgent(orgId, projectId);
      setInvite(created);
      const next: DesignReviewPairing = { ...NO_PAIRING, status: 'invited', expires_at: created.expires_at };
      pairingRef.current = next;
      setPairing(next);
      setDropped(false);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'The agent invitation could not be created.');
    }
  }, [orgId, projectId]);

  const disconnect = useCallback(async () => {
    try {
      await disconnectDesignReviewAgent(orgId, projectId);
      pairingRef.current = NO_PAIRING;
      setPairing(NO_PAIRING);
      setDropped(false);
      setInvite(null);
      lastSent.current = '';
    } catch (err) {
      setError(err instanceof Error ? err.message : 'The agent could not be disconnected.');
    }
  }, [orgId, projectId]);

  /** Sends the focused context to the paired agent; identical context is not resent. */
  const send = useCallback(
    async (context: unknown, force = true) => {
      if (!pageId || pairing.status !== 'paired') return false;
      const json = JSON.stringify(context);
      if (!force && json === lastSent.current) return false;
      try {
        await sendDesignReviewRequest(orgId, projectId, pageId, newId(), context);
        lastSent.current = json;
        setError(null);
        return true;
      } catch (err) {
        setError(err instanceof Error ? err.message : 'The request was not sent.');
        return false;
      }
    },
    [orgId, projectId, pageId, pairing.status],
  );

  return {
    orgId,
    projectId,
    announce,
    dropped,
    state,
    dispatch,
    branch,
    projection,
    pairing,
    invite,
    error,
    setError,
    connect,
    disconnect,
    send,
    continuousDelay: CONTINUOUS_DELAY_MS,
  };
}

export type DesignReviewApi = ReturnType<typeof useDesignReview>;
