import { Button, EmptyState } from 'arc-frontend/react';
import type { NameSearch } from '../../hooks/useNameSearch';
import { isKept } from '../../lib/names/taste';
import { useMediaQuery } from '../../hooks/useMediaQuery';
import { domainHost, handleSummary, nameFacts, type Fact } from '../../lib/seo/nameFacts';
import type { NameCandidate } from '../../types/name-session';
import { ChooseError } from './ChooseError';
import { FactList } from './FactList';

/** The endings that fit side by side. Details lists all six. */
const COMPARED = 4;

export function NameCompare(props: {
  search: NameSearch;
  onBack(): void;
  onChosen(): void;
}) {
  const { search } = props;
  const session = search.session!;
  const phone = useMediaQuery('(max-width: 640px)');
  const kept = search.candidates.filter(isKept);

  if (!kept.length) {
    return (
      <EmptyState
        title="No kept names"
        action={<Button onClick={props.onBack}>Back to names</Button>}
      />
    );
  }

  const choose = (candidate: NameCandidate) =>
    void search.choose(candidate).then((saved) => saved && props.onChosen());

  /** Domains, competition, both languages, then how many social handles are free. */
  function factsOf(candidate: NameCandidate): Fact[] {
    const facts = nameFacts(candidate, search.late);
    const checking = search.pending.has(`handles:${candidate.id}`);
    const free = facts.handles.filter((fact) => fact.value === 'Available').length;
    return [
      ...facts.domains.slice(0, COMPARED),
      facts.competition,
      facts.portuguese,
      facts.english,
      {
        label: phone ? 'Social handles available' : 'Social handles',
        value: checking
          ? 'Checking...'
          : phone
            ? `${free} of ${facts.handles.length}`
            : handleSummary(facts.handles),
        tone: 'neutral',
      },
    ];
  }

  const retry = (candidate: NameCandidate) =>
    search.handleFailed.has(`handles:${candidate.id}`) && (
      <Button variant="quiet" onClick={() => search.retryHandles(candidate)}>
        Try again<span className="sr-only"> for {candidate.name}</span>
      </Button>
    );

  const columns = kept.map((candidate) => ({ candidate, facts: factsOf(candidate) }));

  return (
    <>
      <ChooseError error={search.chooseError} sessionId={session.id} />
      {phone ? (
        <div className="seo-compare-scroll">
          <table className="seo-compare-table" style={{ minWidth: `${kept.length * 6.5}rem` }}>
            <thead>
              <tr>
                {kept.map((candidate) => (
                  <th key={candidate.id} scope="col">
                    <span className="seo-name">{candidate.name}</span>
                    {session.canManageFeedback && (
                      <Button
                        className="seo-compare-choose"
                        aria-label={`Choose ${candidate.name}`}
                        busy={search.choosing}
                        onClick={() => choose(candidate)}
                      >
                        Choose
                      </Button>
                    )}
                    {retry(candidate)}
                  </th>
                ))}
              </tr>
            </thead>
            {columns[0].facts.map((row, index) => (
              <tbody key={row.label}>
                <tr>
                  <th scope="rowgroup" colSpan={kept.length}>
                    <span>{row.label}</span>
                  </th>
                </tr>
                <tr>
                  {columns.map(({ candidate, facts }) => (
                    <td key={candidate.id} data-tone={facts[index].tone}>
                      {facts[index].value}
                    </td>
                  ))}
                </tr>
              </tbody>
            ))}
          </table>
        </div>
      ) : (
        <div className="seo-compare-cards">
          {columns.map(({ candidate, facts }) => (
            <article key={candidate.id} aria-label={candidate.name}>
              <h2>{candidate.name}</h2>
              <p>{candidate.rationale}</p>
              {session.canManageFeedback && (
                <Button busy={search.choosing} onClick={() => choose(candidate)}>
                  Choose {candidate.name}
                </Button>
              )}
              <FactList
                facts={facts.slice(0, COMPARED).map((fact) => ({
                  ...fact,
                  label: domainHost(candidate, fact.label.slice(1)),
                }))}
              />
              <FactList facts={facts.slice(COMPARED)} />
              {retry(candidate)}
            </article>
          ))}
        </div>
      )}
      <p>These checks do not cover trademarks.</p>
    </>
  );
}
