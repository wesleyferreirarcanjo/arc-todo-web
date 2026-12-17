import { forwardRef } from 'react';
import type { ProductBody, ProductCase, ProductIndexItem } from '../../types/product';
import { childrenOf, KIND_LABELS } from './ProductMap';
import { EvidenceBadge, GlossaryText, SourceExcerpt, type GlossaryEntry } from './ProductReference';

const PROSE_FIELDS: Array<[keyof ProductBody, string]> = [
  ['purpose', 'Purpose'],
  ['why', 'Why it exists'],
  ['how', 'How it works'],
  ['behavior', 'Behavior'],
  ['explanation', 'Technical explanation'],
];

const REFERENCE_KINDS = new Set(['rule', 'okf']);

// A case names its rule by record id or by business-rule id (`BR-VOICE-02`, the title prefix).
function findRule(byId: Map<string, ProductIndexItem>, ruleId: string) {
  const direct = byId.get(ruleId);
  if (direct) return direct;
  for (const item of byId.values()) {
    if (item.kind === 'rule' && (item.title === ruleId || item.title.startsWith(`${ruleId}:`))) return item;
  }
  return undefined;
}

function CaseCompare({
  cases,
  selectedId,
  onSelect,
  byId,
  onOpenReference,
}: {
  cases: ProductCase[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  byId: Map<string, ProductIndexItem>;
  onOpenReference: (id: string) => void;
}) {
  const normal = cases.find((c) => c.normal) ?? cases[0];
  const current = cases.find((c) => c.id === selectedId) ?? normal;
  const names = Array.from(
    new Set([...Object.keys(normal.conditions), ...Object.keys(current.conditions)]),
  );
  const rule = current.rule_id ? findRule(byId, current.rule_id) : undefined;
  return (
    <section className="product-cases" aria-labelledby="product-cases-title">
      <h3 id="product-cases-title">Compare outcomes</h3>
      <div className="product-case-picks" role="group" aria-label="Example conditions">
        {cases.map((c) => (
          <button
            key={c.id}
            type="button"
            className="btn btn-secondary btn-sm"
            aria-pressed={c.id === current.id}
            onClick={() => onSelect(c.id)}
          >
            {c.label}
          </button>
        ))}
      </div>
      <div className="product-case-result" aria-live="polite" key={current.id}>
        <table className="product-case-table">
          <caption className="sr-only">Conditions for {current.label}</caption>
          <thead>
            <tr>
              <th scope="col">Condition</th>
              <th scope="col">Value</th>
            </tr>
          </thead>
          <tbody>
            {names.map((name) => {
              const value = current.conditions[name] ?? 'Not set';
              const changed = current !== normal && value !== (normal.conditions[name] ?? 'Not set');
              return (
                <tr key={name} className={changed ? 'is-changed' : undefined}>
                  <th scope="row">{name}</th>
                  <td>
                    {value}
                    {changed ? <span className="product-changed"> Changed</span> : null}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <dl className="product-case-outcome">
          <dt>Decision</dt>
          <dd>{current.decision}</dd>
          <dt>Result</dt>
          <dd className="product-case-value">{current.outcome}</dd>
          {current.limit ? (
            <>
              <dt>Limit</dt>
              <dd>{current.limit}</dd>
            </>
          ) : null}
        </dl>
        {rule ? (
          <button type="button" className="text-link" onClick={() => onOpenReference(rule.id)}>
            Read {rule.title}
          </button>
        ) : current.rule_id ? (
          <p className="product-meta">Rule {current.rule_id} is not in this Product yet.</p>
        ) : null}
      </div>
    </section>
  );
}

export interface FeatureDetailProps {
  record: ProductIndexItem;
  body?: ProductBody;
  bodyError: boolean;
  image?: ProductBody;
  glossary: GlossaryEntry[];
  records: ProductIndexItem[];
  byId: Map<string, ProductIndexItem>;
  selectedCase: string | null;
  onSelectCase: (id: string) => void;
  onOpen: (id: string) => void;
  onOpenReference: (id: string) => void;
  onRetryBody: () => void;
}

export const FeatureDetail = forwardRef<HTMLHeadingElement, FeatureDetailProps>(
  function FeatureDetail(
    {
      record,
      body,
      bodyError,
      image,
      glossary,
      records,
      byId,
      selectedCase,
      onSelectCase,
      onOpen,
      onOpenReference,
      onRetryBody,
    },
    headingRef,
  ) {
    const children = childrenOf(records, record.id);
    const linked = record.links
      .map((link) => ({ link, target: byId.get(link.to) }))
      .filter((entry): entry is { link: (typeof record.links)[number]; target: ProductIndexItem } =>
        Boolean(entry.target),
      );
    const dependencies = linked.filter(
      ({ link, target }) =>
        (link.type === 'depends_on' || link.type === 'uses' || link.type === 'related') &&
        !REFERENCE_KINDS.has(target.kind),
    );
    const sources = linked.filter(
      ({ target }) => REFERENCE_KINDS.has(target.kind) || target.kind === 'implementation',
    );
    const engineering = Array.from(
      new Map(
        [
          ...children.filter((c) => c.kind === 'technical_concept' || c.kind === 'implementation'),
          ...linked
            .filter(({ target }) => target.kind === 'technical_concept')
            .map(({ target }) => target),
        ].map((item) => [item.id, item]),
      ).values(),
    );
    const features = children.filter(
      (c) => c.kind !== 'technical_concept' && c.kind !== 'implementation',
    );
    const open = (target: ProductIndexItem) =>
      REFERENCE_KINDS.has(target.kind) ? onOpenReference(target.id) : onOpen(target.id);
    const prose = (text: string) => <GlossaryText text={text} glossary={glossary} />;
    const showsImage = record.kind === 'module' || record.kind === 'feature';

    return (
      <article className="product-detail" aria-labelledby="product-record-title">
        <div className="product-main">
          <header className="product-record-head">
            <span className="product-kind">{KIND_LABELS[record.kind]}</span>
            <h2 id="product-record-title" ref={headingRef} tabIndex={-1}>
              {record.title}
            </h2>
            {body ? <EvidenceBadge status={body.evidence} /> : null}
            {record.summary ? <p className="product-summary">{prose(record.summary)}</p> : null}
          </header>

          {bodyError ? (
            <div className="product-inline-error" role="alert">
              <p>Couldn&apos;t load this explanation.</p>
              <button type="button" className="btn btn-secondary btn-sm" onClick={onRetryBody}>
                Try again
              </button>
            </div>
          ) : body === undefined ? (
            <p className="status-message" aria-busy="true">
              Loading explanation...
            </p>
          ) : (
            <>
              {showsImage ? (
                image?.data_base64 && image.mime ? (
                  <figure className="product-image">
                    <img
                      src={`data:${image.mime};base64,${image.data_base64}`}
                      alt={image.alt ?? ''}
                    />
                    <figcaption>
                      <EvidenceBadge status={image.evidence} /> {image.alt}
                    </figcaption>
                  </figure>
                ) : body.image_id && !image ? (
                  <div className="product-image is-missing" aria-busy="true">
                    Loading image...
                  </div>
                ) : (
                  <div className="product-image is-missing">No illustration yet</div>
                )
              ) : null}

              {PROSE_FIELDS.map(([field, label]) => {
                const text = body[field];
                if (typeof text !== 'string' || !text) return null;
                return (
                  <section key={field} className="product-prose">
                    <h3>{label}</h3>
                    <p>{prose(text)}</p>
                  </section>
                );
              })}

              {body.cases && body.cases.length > 0 ? (
                <CaseCompare
                  cases={body.cases}
                  selectedId={selectedCase}
                  onSelect={onSelectCase}
                  byId={byId}
                  onOpenReference={onOpenReference}
                />
              ) : null}

              {record.kind === 'implementation' ? (
                <section className="product-prose" aria-label="Source">
                  <SourceExcerpt
                    source={body.source}
                    revision={body.source_revision}
                    evidence={body.evidence}
                  />
                  {body.source?.explanation ? <p>{prose(body.source.explanation)}</p> : null}
                </section>
              ) : null}
            </>
          )}

          {features.length > 0 ? (
            <section className="product-prose">
              <h3>{record.kind === 'module' ? 'Features' : 'Contains'}</h3>
              <ul className="product-child-list">
                {features.map((child) => (
                  <li key={child.id}>
                    <button
                      type="button"
                      className="product-node-title"
                      data-record-id={child.id}
                      onClick={() => onOpen(child.id)}
                    >
                      {child.title}
                    </button>
                    {child.summary ? <p className="product-summary">{child.summary}</p> : null}
                  </li>
                ))}
              </ul>
            </section>
          ) : null}

          {engineering.length > 0 ? (
            <section className="product-prose product-engineering">
              <h3>Engineering</h3>
              <ul className="product-child-list">
                {engineering.map((item) => (
                  <li key={item.id}>
                    <span className="product-kind">{KIND_LABELS[item.kind]}</span>
                    <button
                      type="button"
                      className="product-node-title"
                      data-record-id={item.id}
                      onClick={() => onOpen(item.id)}
                    >
                      {item.kind === 'implementation' ? `Inspect code: ${item.title}` : item.title}
                    </button>
                    {item.summary ? <p className="product-summary">{item.summary}</p> : null}
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
        </div>

        <aside className="product-side" aria-label="Context">
          <section>
            <h3>Dependencies</h3>
            {dependencies.length > 0 ? (
              <ul className="product-link-list">
                {dependencies.map(({ link, target }) => (
                  <li key={`${link.type}-${target.id}`}>
                    <button
                      type="button"
                      className="text-link"
                      data-record-id={target.id}
                      onClick={() => open(target)}
                    >
                      {target.title}
                    </button>
                    <span className="product-meta">{link.reason}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="product-meta">None recorded.</p>
            )}
          </section>
          <section>
            <h3>Limitations</h3>
            {body?.limitations && body.limitations.length > 0 ? (
              <ul className="product-limits">
                {body.limitations.map((limit) => (
                  <li key={limit}>{prose(limit)}</li>
                ))}
              </ul>
            ) : (
              <p className="product-meta">{body ? 'None recorded.' : '…'}</p>
            )}
          </section>
          <section>
            <h3>Sources</h3>
            {sources.length > 0 ? (
              <ul className="product-link-list">
                {sources.map(({ link, target }) => (
                  <li key={`${link.type}-${target.id}`}>
                    <span className="product-kind">{KIND_LABELS[target.kind]}</span>
                    <button
                      type="button"
                      className="text-link"
                      data-record-id={target.id}
                      onClick={() => open(target)}
                    >
                      {target.kind === 'implementation' ? `Inspect code: ${target.title}` : target.title}
                    </button>
                    <span className="product-meta">{link.reason}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="product-meta">No linked sources yet.</p>
            )}
          </section>
        </aside>
      </article>
    );
  },
);
