import { Button, Panel } from 'arc-frontend/react';
import { useEffect, useRef } from 'react';
import type { NameSearch } from '../../hooks/useNameSearch';
import { domainHost, NAME_ENDINGS, nameFacts, type Fact } from '../../lib/seo/nameFacts';
import type { NameCandidate } from '../../types/name-session';
import { ChooseError } from './ChooseError';
import { FactList } from './FactList';

export function NameDetails(props: {
  candidate: NameCandidate;
  search: NameSearch;
  /** A running search has this name queued. */
  queued: boolean;
  onClose(): void;
  onChosen(): void;
}) {
  const { candidate, search } = props;
  const session = search.session!;
  const facts = nameFacts(candidate, search.late.has(candidate.id));
  const checking = props.queued || search.pending.has(`domains:${candidate.id}`);
  const handlesKey = `handles:${candidate.id}`;
  const closeRef = useRef(props.onClose);
  closeRef.current = props.onClose;

  const wait = (fact: Fact, pending: boolean): Fact =>
    pending ? { label: fact.label, value: 'Checking...', tone: 'neutral' } : fact;
  const domains = facts.domains.map((fact, index) =>
    wait({ ...fact, label: domainHost(candidate, NAME_ENDINGS[index]) }, checking),
  );
  const others = [
    wait(facts.competition, checking),
    facts.portuguese,
    facts.english,
    ...(candidate.favorited
      ? facts.handles.map((fact) => wait(fact, search.pending.has(handlesKey)))
      : []),
  ];

  useEffect(() => {
    const escape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      if (document.querySelector('dialog[open]')) return;
      closeRef.current();
    };
    document.addEventListener('keydown', escape);
    return () => document.removeEventListener('keydown', escape);
  }, []);

  return (
    <div className="seo-details-slot">
      <Panel
        className="seo-details"
        variant="floating"
        title={candidate.name}
        focusTitle
        closeLabel="Close details"
        onClose={props.onClose}
      >
        {candidate.rationale && <p>{candidate.rationale}</p>}
        <div className="seo-details-actions">
          {session.canManageFeedback && (
            <Button
              className="seo-details-choose"
              variant="primary"
              busy={search.choosing}
              onClick={() => {
                void search.choose(candidate).then((saved) => saved && props.onChosen());
              }}
            >
              Choose name
            </Button>
          )}
          <Button pressed={candidate.favorited === true} onClick={() => search.toggleHeart(candidate)}>
            {candidate.favorited ? 'Kept' : 'Keep'}
          </Button>
        </div>
        <ChooseError error={search.chooseError} sessionId={session.id} />
        <FactList facts={domains} />
        <FactList facts={others} />
        {!candidate.favorited && <p>Keep this name to check social handles.</p>}
        {candidate.favorited && search.handleFailed.has(handlesKey) && (
          <Button onClick={() => search.retryHandles(candidate)}>Try again</Button>
        )}
      </Panel>
    </div>
  );
}
