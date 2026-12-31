import { Button, Icon, IconButton, Pressable } from 'arc-frontend/react';
import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { isDisliked, isKept } from '../../lib/names/taste';
import { LATE_ENDINGS, lateKey, type LateChecks } from '../../lib/seo/nameFacts';
import { hubCountLabel } from '../../lib/ui/hubCount';
import type { NameCandidate, OrganicStatus } from '../../types/name-session';

const TLDS = ['com', 'com.br', 'app', 'io'] as const;

const AVAILABILITY = { available: 'Available', taken: 'Taken', unknown: 'Unknown' } as const;

const COMPETITION: Record<OrganicStatus | 'pending', string> = {
  pending: 'Checking',
  quiet: 'Low',
  crowded: 'High',
  unknown: 'Unknown',
};

export const REFINEMENTS = [
  { label: 'Shorter', refinement: 'Use names with at most 7 letters.' },
  { label: 'In Portuguese', refinement: 'Use names that come from Portuguese words.' },
  { label: 'Made-up words', refinement: 'Use invented words only.' },
  { label: 'Add more names', refinement: undefined },
];

type Filter = 'all' | 'com' | 'com.br' | 'disliked';

export function availabilityOf(candidate: NameCandidate, tld: string) {
  return candidate.domainChecks?.find((check) => check.tld === tld)?.availability ?? 'unknown';
}

export function NameResults(props: {
  candidates: NameCandidate[];
  /** Ids whose first check is still on the way. */
  checking: ReadonlySet<string>;
  late?: LateChecks;
  running: boolean;
  /** Names still to come in this run. */
  remaining: number;
  /** Absent for a search without a description: generation needs one (BR-NAME-09). */
  onRefine?(refinement?: string): void;
  onHeart(candidate: NameCandidate): void;
  onDislike(candidate: NameCandidate): void;
  onOpen(candidateId: string): void;
  compareHref: string;
  /** The details panel, over the right side of the list. */
  details?: ReactNode;
}) {
  const { running } = props;
  const candidates = props.candidates.filter((item) => !isDisliked(item));
  const disliked = props.candidates.filter(isDisliked);
  const [chosen, setFilter] = useState<Filter>('all');
  // New names must show while they arrive.
  const filter =
    running || (chosen === 'disliked' && !disliked.length) ? 'all' : chosen;
  const free = (tld: string) =>
    candidates.filter((item) => availabilityOf(item, tld) === 'available');
  const visible =
    filter === 'all' ? candidates : filter === 'disliked' ? disliked : free(filter);
  const kept = candidates.filter(isKept);
  const chips: { id: Filter; label: string }[] = [
    { id: 'all', label: `All ${candidates.length}` },
    { id: 'com', label: `.com available ${free('com').length}` },
    { id: 'com.br', label: `.com.br available ${free('com.br').length}` },
    ...(disliked.length
      ? [{ id: 'disliked' as const, label: `Disliked ${disliked.length}` }]
      : []),
  ];

  // A disliked name leaves the list, so the focus goes to the name that takes its place.
  const bodyRef = useRef<HTMLTableSectionElement>(null);
  const leftAt = useRef<number | null>(null);
  useLayoutEffect(() => {
    const index = leftAt.current;
    leftAt.current = null;
    if (index === null) return;
    const buttons = bodyRef.current?.querySelectorAll<HTMLElement>('.seo-dislike');
    buttons?.[Math.min(index, buttons.length - 1)]?.focus();
  }, [disliked.length]);

  return (
    <>
      <div className="seo-results">
        {props.details}
        {!running && props.candidates.length > 0 && (
          <div className="seo-chips">
            <div className="seo-chip-row" role="group" aria-label="Filter names">
              {chips.map((chip) => (
                <Button
                  key={chip.id}
                  className={chip.id === 'disliked' ? 'seo-chip-disliked' : undefined}
                  pressed={filter === chip.id}
                  onClick={() => setFilter(chip.id)}
                >
                  {chip.label}
                </Button>
              ))}
            </div>
            {props.onRefine && (
              <div className="seo-chip-row seo-refine" role="group" aria-label="More names">
                {REFINEMENTS.map((item) => (
                  <Button
                    key={item.label}
                    variant={item.refinement ? 'quiet' : 'secondary'}
                    onClick={() => {
                      setFilter('all');
                      props.onRefine?.(item.refinement);
                    }}
                  >
                    {item.label}
                  </Button>
                ))}
              </div>
            )}
          </div>
        )}

        {visible.length > 0 && (
          <div className="seo-names-scroll">
            <table className="seo-names-table">
              <thead>
                <tr>
                  <th scope="col">Name</th>
                  {TLDS.map((tld) => (
                    <th key={tld} scope="col">
                      .{tld}
                    </th>
                  ))}
                  <th scope="col">Competition</th>
                  <th scope="col">
                    <span className="sr-only">Like or dislike</span>
                  </th>
                </tr>
              </thead>
              <tbody ref={bodyRef}>
                {visible.map((item, index) => {
                  const competition =
                    item.organicCompetition?.status ??
                    (props.late?.has(lateKey('competition', item.id)) ? 'pending' : 'unknown');
                  const name = (
                    <span className="seo-name-text">
                      <span className="seo-name">{item.name}</span>
                      {item.rationale && <span className="seo-reason">{item.rationale}</span>}
                    </span>
                  );
                  return (
                    <tr key={item.id}>
                      <th scope="row" className="seo-name-cell">
                        <Pressable
                          className="seo-name-open"
                          data-name-open={item.id}
                          onClick={() => props.onOpen(item.id)}
                        >
                          {name}
                          <Icon name="chevron-right" />
                        </Pressable>
                      </th>
                      {props.checking.has(item.id) ? (
                        <td className="seo-checking" colSpan={TLDS.length + 1}>
                          Checking domains...
                        </td>
                      ) : (
                        <>
                          {TLDS.map((tld) => {
                            const pending =
                              props.late?.has(lateKey('endings', item.id)) === true &&
                              LATE_ENDINGS.includes(tld) &&
                              !item.domainChecks?.some((check) => check.tld === tld);
                            const availability = availabilityOf(item, tld);
                            return (
                              <td key={tld} className="seo-domain" data-tld={tld} data-state={pending ? 'pending' : availability}>
                                <span className="seo-phone-only">.{tld} </span>
                                <span className="seo-domain-state">
                                  {pending ? 'Checking' : AVAILABILITY[availability]}
                                </span>
                              </td>
                            );
                          })}
                          <td className="seo-competition" data-state={competition}>
                            {COMPETITION[competition]}
                            <span className="seo-phone-only"> competition</span>
                          </td>
                        </>
                      )}
                      <td className="seo-keep">
                        <IconButton
                          className="seo-heart"
                          variant="quiet"
                          icon="heart"
                          label={`Keep ${item.name}`}
                          pressed={item.favorited === true}
                          onClick={() => {
                            if (isDisliked(item)) leftAt.current = index;
                            props.onHeart(item);
                          }}
                        />
                        <IconButton
                          className="seo-dislike"
                          variant="quiet"
                          icon="close"
                          label={`Dislike ${item.name}`}
                          pressed={isDisliked(item)}
                          onClick={() => {
                            leftAt.current = index;
                            props.onDislike(item);
                          }}
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        {!running && props.candidates.length > 0 && visible.length === 0 && (
          <p className="status-message">
            {candidates.length ? `No names with .${filter} available.` : 'No names left.'}
          </p>
        )}

        {running && props.remaining > 0 && (
          <p className="seo-more">
            Finding {hubCountLabel(props.remaining, candidates.length ? 'more name' : 'name')}...
          </p>
        )}
      </div>

      {kept.length > 0 && (
        <div className="seo-kept-bar" role="region" aria-label="Kept names">
          <strong>{kept.length} kept</strong>
          <span className="seo-kept-names">{kept.map((item) => item.name).join(', ')}</span>
          {kept.length === 1 ? (
            <Button className="seo-compare" variant="primary" onClick={() => props.onOpen(kept[0].id)}>
              Open name
            </Button>
          ) : (
            <Link className="arc-btn seo-compare" data-variant="primary" to={props.compareHref}>
              Compare
            </Link>
          )}
        </div>
      )}
    </>
  );
}
