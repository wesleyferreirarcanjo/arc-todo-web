import { useCallback, useEffect, useRef, useState } from 'react';
import { Button } from 'arc-frontend/react';
import { ErrorAlert } from '../ErrorAlert';
import { userMessage, WEB_ERROR } from '../../lib/errors/messages';
import {
  addNameCandidates,
  setNameCandidateReaction,
  startNameBatch,
  updateNameSession,
} from '../../lib/api/names';
import { normalizeNameKey } from '../../lib/names/catalog';
import { emptyCandidate, exploreVariations } from '../../lib/names/variations';
import type {
  CandidateReaction,
  NameCandidate,
  ProjectNameSession,
} from '../../types/name-session';
import { NamesIcon } from '../icons';
import { BatchProgress } from './BatchProgress';
import { CandidateDeck } from './CandidateDeck';
import { CandidateDeckCard } from './CandidateDeckCard';
import { ReactionControls } from './ReactionControls';
import { VariationPicker } from './VariationPicker';

const NEEDS_AI_COPY =
  'Add names — type them here, generate with AI, or paste suggestions from another chatbot.';

type UndoEntry = {
  id: string;
  previous: CandidateReaction | undefined;
  index: number;
};

function isBatched(candidate: NameCandidate): boolean {
  return (
    typeof candidate.batchNumber === 'number' &&
    Number.isInteger(candidate.batchNumber)
  );
}

export function exploreDeck(session: ProjectNameSession): NameCandidate[] {
  const active = session.candidates.filter((item) => item.status !== 'rejected');
  const open = (session.batches ?? []).find((batch) => batch.status === 'open');
  const unevaluated = (item: NameCandidate) => !item.reaction;
  if (open) {
    const fromBatch = open.candidateIds
      .map((id) => active.find((item) => item.id === id))
      .filter((item): item is NameCandidate => Boolean(item));
    const extra = active.filter(
      (item) =>
        unevaluated(item) &&
        isBatched(item) &&
        !fromBatch.some((card) => card.id === item.id),
    );
    return extra.length ? [...fromBatch, ...extra] : fromBatch;
  }
  // Liked/loved/passed stay off this deck (Shortlist / Rejected). Including them
  // made Undo/Remove of one name look like the whole shortlist returned to Explore.
  const waiting = active.filter((item) => !isBatched(item) && unevaluated(item));
  const extra = active.filter((item) => isBatched(item) && unevaluated(item));
  return extra.length ? [...waiting, ...extra] : waiting;
}

export function unbatchedActive(session: ProjectNameSession): NameCandidate[] {
  return session.candidates.filter(
    (item) => item.status !== 'rejected' && !isBatched(item),
  );
}

function firstOpenIndex(cards: NameCandidate[]): number {
  const first = cards.findIndex((item) => !item.reaction);
  return first >= 0 ? first : cards.length;
}

function speakName(name: string): boolean {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
    return false;
  }
  const Utterance = window.SpeechSynthesisUtterance;
  if (typeof Utterance !== 'function') return false;
  window.speechSynthesis.speak(new Utterance(name));
  return true;
}

function typingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return (
    tag === 'INPUT' ||
    tag === 'TEXTAREA' ||
    tag === 'SELECT' ||
    target.isContentEditable
  );
}

export function ExploreMode(props: {
  session: ProjectNameSession;
  sessionId: string;
  onSession: (session: ProjectNameSession) => void;
  onGoToShortlist: () => void;
}) {
  const { session } = props;
  const deck = exploreDeck(session);
  const waiting = unbatchedActive(session);
  const [index, setIndex] = useState(() => firstOpenIndex(deck));
  const [undoStack, setUndoStack] = useState<UndoEntry[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [speechUnsupported, setSpeechUnsupported] = useState(false);
  const [variationOpen, setVariationOpen] = useState(false);
  const [variationBusy, setVariationBusy] = useState(false);
  const [startingBatch, setStartingBatch] = useState(false);
  const writeChain = useRef(Promise.resolve());
  const indexRef = useRef(index);
  const reactLock = useRef(false);
  const sessionRef = useRef(session);
  sessionRef.current = session;
  // Reactions still in flight; a resolving PUT returns a snapshot taken before
  // later optimistic patches, so applyServerSession overlays these back on.
  const pendingReactions = useRef(
    new Map<string, CandidateReaction | undefined>(),
  );
  const deckKey = (session.batches ?? []).find((batch) => batch.status === 'open')
    ?.number ?? 'waiting';
  const [seenDeckKey, setSeenDeckKey] = useState(deckKey);
  if (seenDeckKey !== deckKey) {
    setSeenDeckKey(deckKey);
    const nextIndex = firstOpenIndex(deck);
    setIndex(nextIndex);
    indexRef.current = nextIndex;
    setUndoStack([]);
    setError(null);
  }
  indexRef.current = index;

  const current = index < deck.length ? deck[index] : undefined;
  const survivors = session.candidates.filter(
    (item) => item.reaction === 'liked' || item.reaction === 'loved',
  );
  const hasActive = session.candidates.some((item) => item.status !== 'rejected');
  const exhausted =
    hasActive &&
    ((deck.length > 0 && index >= deck.length) ||
      (deck.length === 0 && !current));
  const champion = session.recommendedCandidateId
    ? session.candidates.find((item) => item.id === session.recommendedCandidateId)
        ?.name ?? null
    : null;

  function emit(next: ProjectNameSession) {
    sessionRef.current = next;
    props.onSession(next);
  }

  function withCandidateReaction(
    item: NameCandidate,
    reaction: CandidateReaction | undefined,
  ): NameCandidate {
    if (reaction) {
      return {
        ...item,
        reaction,
        reactedAt: item.reactedAt ?? new Date().toISOString(),
      };
    }
    const { reaction: _ignored, reactedAt: _at, ...rest } = item;
    return rest;
  }

  function patchLocal(
    id: string,
    reaction: CandidateReaction | undefined,
  ) {
    const base = sessionRef.current;
    emit({
      ...base,
      candidates: base.candidates.map((item) =>
        item.id === id ? withCandidateReaction(item, reaction) : item,
      ),
    });
  }

  function applyServerSession(updated: ProjectNameSession) {
    if (!pendingReactions.current.size) {
      emit(updated);
      return;
    }
    emit({
      ...updated,
      candidates: updated.candidates.map((item) =>
        pendingReactions.current.has(item.id)
          ? withCandidateReaction(item, pendingReactions.current.get(item.id))
          : item,
      ),
    });
  }

  function enqueue(work: () => Promise<void>) {
    writeChain.current = writeChain.current.then(work, work);
    return writeChain.current;
  }

  const persistReaction = useCallback(
    (id: string, reaction: CandidateReaction | null) =>
      setNameCandidateReaction(props.sessionId, id, { reaction }),
    [props.sessionId],
  );

  function react(reaction: CandidateReaction) {
    if (reactLock.current) return;
    const fromIndex = indexRef.current;
    const card = deck[fromIndex];
    if (!card || fromIndex >= deck.length) return;
    reactLock.current = true;
    queueMicrotask(() => {
      reactLock.current = false;
    });
    const id = card.id;
    const previous = card.reaction;
    setError(null);
    pendingReactions.current.set(id, reaction);
    patchLocal(id, reaction);
    setUndoStack((stack) => [...stack, { id, previous, index: fromIndex }]);
    const nextDeck = exploreDeck(sessionRef.current);
    // Open-batch cards stay in the deck after a reaction, so step forward.
    // Unbatched likes/passes leave the deck; the next unevaluated occupies this slot.
    const nextIndex = nextDeck.some((item) => item.id === id)
      ? fromIndex + 1
      : firstOpenIndex(nextDeck);
    indexRef.current = nextIndex;
    setIndex(nextIndex);
    void enqueue(async () => {
      try {
        const updated = await persistReaction(id, reaction);
        pendingReactions.current.delete(id);
        applyServerSession(updated);
      } catch (err) {
        pendingReactions.current.delete(id);
        patchLocal(id, previous);
        const restoredDeck = exploreDeck(sessionRef.current);
        const restoredIndex = restoredDeck.findIndex((item) => item.id === id);
        indexRef.current = restoredIndex >= 0 ? restoredIndex : fromIndex;
        setIndex(indexRef.current);
        setUndoStack((stack) =>
          stack[stack.length - 1]?.id === id ? stack.slice(0, -1) : stack,
        );
        setError(userMessage(err, WEB_ERROR.SAVE, { thing: 'this reaction' }));
      }
    });
  }

  function undo() {
    const entry = undoStack[undoStack.length - 1];
    if (!entry) return;
    setError(null);
    setUndoStack((stack) => stack.slice(0, -1));
    patchLocal(entry.id, undefined);
    pendingReactions.current.set(entry.id, undefined);
    const restoredDeck = exploreDeck(sessionRef.current);
    const restoredIndex = restoredDeck.findIndex((item) => item.id === entry.id);
    indexRef.current = restoredIndex >= 0 ? restoredIndex : entry.index;
    setIndex(indexRef.current);
    void enqueue(async () => {
      try {
        const updated = await persistReaction(entry.id, null);
        pendingReactions.current.delete(entry.id);
        applyServerSession(updated);
      } catch (err) {
        pendingReactions.current.delete(entry.id);
        patchLocal(entry.id, entry.previous);
        const failedDeck = exploreDeck(sessionRef.current);
        const failedIndex = failedDeck.findIndex((item) => item.id === entry.id);
        indexRef.current = failedIndex >= 0 ? failedIndex : entry.index;
        setIndex(indexRef.current);
        setUndoStack((stack) => [...stack, entry]);
        setError(userMessage(err, WEB_ERROR.SAVE, { thing: 'this undo' }));
      }
    });
  }

  function hear(name: string) {
    if (!speakName(name)) setSpeechUnsupported(true);
  }

  function addVariation(name: string) {
    if (!current) return;
    const originId = current.id;
    const originIndex = index;
    setVariationBusy(true);
    setError(null);
    void enqueue(async () => {
      try {
        const { candidates: added } = await addNameCandidates(props.sessionId, [
            {
              name,
              family: current.family ?? undefined,
              rationale: `Variation of ${current.name}`,
            },
          ], 'human');
        const created = added[0];
        if (!created) return;
        const others = sessionRef.current.candidates.filter(
          (item) =>
            normalizeNameKey(item.name) !== normalizeNameKey(created.name),
        );
        const linked: NameCandidate = {
          ...created,
          ...emptyCandidate(created.name),
          id: created.id,
          name: created.name,
          derivedFromCandidateId: originId,
          family: current.family ?? created.family,
          rationale: created.rationale || `Variation of ${current.name}`,
        };
        const updated = await updateNameSession(props.sessionId, { candidates: [...others, linked] });
        applyServerSession(updated);
        const nextDeck = exploreDeck(updated);
        const kept = nextDeck.findIndex((item) => item.id === originId);
        setIndex(kept >= 0 ? kept : originIndex);
        setVariationOpen(false);
      } catch (err) {
        setError(userMessage(err, WEB_ERROR.SAVE, { thing: 'this variation' }));
      } finally {
        setVariationBusy(false);
      }
    });
  }

  function startBatch() {
    const ids = unbatchedActive(sessionRef.current)
      .slice(0, 20)
      .map((item) => item.id);
    if (ids.length < 10) return;
    setStartingBatch(true);
    setError(null);
    void enqueue(async () => {
      try {
        const updated = await startNameBatch(props.sessionId, { candidateIds: ids });
        applyServerSession(updated);
        setUndoStack([]);
      } catch (err) {
        setError(userMessage(err, WEB_ERROR.SAVE, { thing: 'this batch' }));
      } finally {
        setStartingBatch(false);
      }
    });
  }

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (variationOpen) return;
      if (typingTarget(event.target)) return;
      if (event.key === ' ' || event.code === 'Space') return;
      if (event.key === 'ArrowLeft') {
        event.preventDefault();
        react('passed');
        return;
      }
      if (event.key === 'ArrowUp') {
        event.preventDefault();
        react('liked');
        return;
      }
      if (event.key === 'ArrowRight') {
        event.preventDefault();
        react('loved');
        return;
      }
      if (event.key === 'h' || event.key === 'H') {
        event.preventDefault();
        const card = deck[indexRef.current];
        if (card) hear(card.name);
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  if (session.candidates.filter((item) => item.status !== 'rejected').length === 0) {
    return (
      <div className="diagrams-empty">
        <span className="hub-empty-glyph" aria-hidden="true">
          <NamesIcon className="arc-icon-empty" />
        </span>
        <p className="names-empty status-message">{NEEDS_AI_COPY}</p>
      </div>
    );
  }

  const remaining = Math.max(0, deck.length - Math.min(index, deck.length));
  const openBatch = (session.batches ?? []).some(
    (batch) => batch.status === 'open',
  );
  const variations = current
    ? exploreVariations(current.name).filter(
        (name) =>
          !session.candidates.some(
            (item) => normalizeNameKey(item.name) === normalizeNameKey(name),
          ),
      )
    : [];

  return (
    <div className="names-explore-layout">
      <BatchProgress
        position={deck.length === 0 ? 0 : Math.min(index + 1, deck.length)}
        total={deck.length}
        remaining={remaining}
        championName={champion}
        canManage={session.canManageFeedback}
        unbatchedCount={waiting.length}
        hasOpenBatch={openBatch}
        starting={startingBatch}
        onStartBatch={() => void startBatch()}
      />
      <div className="names-explore-main">
        {error ? <ErrorAlert>{error}</ErrorAlert> : null}
        {exhausted ? (
          <div className="names-explore-exhausted">
            <p>You have gone through this batch.</p>
            {survivors.length > 0 ? (
              <ul className="names-explore-survivors">
                {survivors.map((item) => (
                  <li key={item.id}>{item.name}</li>
                ))}
              </ul>
            ) : (
              <p>Nothing kept from this batch. Revisit names, add more, or open favorites.</p>
            )}
            <Button
              variant="primary"
              onClick={props.onGoToShortlist}
            >
              Open Shortlist
            </Button>
          </div>
        ) : current ? (
          <>
            <CandidateDeck
              stacked={index < deck.length - 1}
              onPass={() => react('passed')}
              onLike={() => react('liked')}
            >
              <CandidateDeckCard
                candidate={current}
                namingGoal={session.namingGoal}
                position={index + 1}
                total={deck.length}
                speechUnsupported={speechUnsupported}
                onHear={() => hear(current.name)}
                onMoreLikeThis={() => setVariationOpen(true)}
              />
            </CandidateDeck>
            <ReactionControls
              canUndo={undoStack.length > 0}
              onUndo={undo}
              onPass={() => react('passed')}
              onLike={() => react('liked')}
              onLove={() => react('loved')}
            />
          </>
        ) : (
          <div className="diagrams-empty">
            <span className="hub-empty-glyph" aria-hidden="true">
              <NamesIcon className="arc-icon-empty" />
            </span>
            <p className="names-empty status-message">No names in this batch yet.</p>
          </div>
        )}
      </div>
      <VariationPicker
        open={variationOpen}
        sourceName={current?.name ?? ''}
        variations={variations}
        busy={variationBusy}
        onPick={(name) => void addVariation(name)}
        onClose={() => setVariationOpen(false)}
      />
    </div>
  );
}
