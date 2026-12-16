import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { Modal } from '../Modal';
import type { EvidenceStatus, ProductBody, ProductIndexItem, ProductSource } from '../../types/product';

const EVIDENCE_LABELS: Record<EvidenceStatus, string> = {
  verified: 'Verified',
  illustrative: 'Example',
  stale: 'Outdated',
  unknown: 'Unverified',
};

/** Evidence always carries a text label; color only reinforces it. */
export function EvidenceBadge({ status }: { status?: EvidenceStatus }) {
  const value = status ?? 'unknown';
  return (
    <span className={`product-evidence is-${value}`}>{EVIDENCE_LABELS[value]}</span>
  );
}

export interface GlossaryEntry {
  term: string;
  definition: string;
}

function GlossaryTerm({ entry, children }: { entry: GlossaryEntry; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const tipId = useId();
  return (
    <span className="product-term-wrap">
      <button
        type="button"
        className="product-term"
        aria-expanded={open}
        aria-describedby={open ? tipId : undefined}
        onClick={() => setOpen((value) => !value)}
        onMouseEnter={() => setOpen(true)}
        onMouseLeave={() => setOpen(false)}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onKeyDown={(event) => {
          if (event.key === 'Escape' && open) {
            event.stopPropagation();
            setOpen(false);
          }
        }}
      >
        {children}
      </button>
      {open ? (
        <span role="tooltip" id={tipId} className="product-term-tip">
          <strong>{entry.term}</strong> {entry.definition}
        </span>
      ) : null}
    </span>
  );
}

const escapeRe = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Plain text with glossary terms turned into focusable definitions. Never renders HTML. */
export function GlossaryText({ text, glossary }: { text: string; glossary: GlossaryEntry[] }) {
  const terms = glossary.filter((entry) => entry.term.trim());
  if (terms.length === 0) return <>{text}</>;
  const byTerm = new Map(terms.map((entry) => [entry.term.toLowerCase(), entry]));
  const pattern = new RegExp(
    `\\b(${terms
      .map((entry) => escapeRe(entry.term))
      .sort((a, b) => b.length - a.length)
      .join('|')})\\b`,
    'gi',
  );
  const seen = new Set<string>();
  const parts: ReactNode[] = [];
  let last = 0;
  for (const match of text.matchAll(pattern)) {
    const key = match[0].toLowerCase();
    // Only the first use of each term gets a definition, so prose stays readable.
    if (seen.has(key)) continue;
    seen.add(key);
    const index = match.index ?? 0;
    parts.push(text.slice(last, index));
    parts.push(
      <GlossaryTerm key={`${key}-${index}`} entry={byTerm.get(key)!}>
        {match[0]}
      </GlossaryTerm>,
    );
    last = index + match[0].length;
  }
  parts.push(text.slice(last));
  return <>{parts}</>;
}

export function SourceExcerpt({
  source,
  revision,
  evidence,
}: {
  source?: ProductSource;
  revision?: string;
  evidence?: EvidenceStatus;
}) {
  if (!source) {
    return <p className="status-message">No source excerpt saved yet.</p>;
  }
  const highlight = new Set(source.highlight ?? []);
  return (
    <figure className="product-source">
      <figcaption className="product-source-head">
        <code>{source.path}</code>
        <span className="product-meta">
          {source.symbol ? `${source.symbol} · ` : ''}
          {revision ? `Revision ${revision}` : 'Revision unknown'}
        </span>
        <EvidenceBadge status={evidence} />
      </figcaption>
      <pre className="product-code" tabIndex={0} aria-label={`Source excerpt from ${source.path}`}>
        <code>
          {source.lines.map((line, offset) => {
            const number = source.start_line + offset;
            const key = highlight.has(number);
            return (
              <span key={number} className={`product-code-line${key ? ' is-key' : ''}`}>
                <span className="product-code-num" aria-hidden="true">
                  {number}
                </span>
                <span>{line || ' '}</span>
                {key ? <span className="sr-only"> (key line {number})</span> : null}
              </span>
            );
          })}
        </code>
      </pre>
    </figure>
  );
}

/**
 * Written rule and OKF text in the shared Modal. Links inside the dialog push
 * onto a stack so Back returns to the previous reference; Escape closes it.
 */
export function ReferenceDialog({
  stack,
  records,
  bodies,
  accentColor,
  onOpen,
  onBack,
  onClose,
  onNavigate,
}: {
  stack: string[];
  records: Map<string, ProductIndexItem>;
  bodies: Record<string, ProductBody | undefined>;
  accentColor?: string;
  onOpen: (id: string) => void;
  onBack: () => void;
  onClose: () => void;
  onNavigate: (id: string) => void;
}) {
  const currentId = stack[stack.length - 1];
  const record = currentId ? records.get(currentId) : undefined;
  const body = currentId ? bodies[currentId] : undefined;
  const [lastTitle, setLastTitle] = useState('Reference');
  useEffect(() => {
    if (record) setLastTitle(record.title);
  }, [record]);

  // Content swaps inside one dialog, so focus must be placed by hand or it falls to body.
  const backRef = useRef<HTMLButtonElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const previousRef = useRef<string[]>([]);
  useEffect(() => {
    const previous = previousRef.current;
    previousRef.current = stack;
    if (previous.length === 0 || stack.length === 0) return;
    if (stack.length > previous.length) {
      backRef.current?.focus();
    } else if (stack.length < previous.length) {
      const closed = previous[previous.length - 1];
      contentRef.current
        ?.querySelector<HTMLElement>(`[data-ref-id="${CSS.escape(closed)}"]`)
        ?.focus();
    }
  }, [stack]);

  return (
    <Modal
      open={stack.length > 0}
      onClose={onClose}
      title={record?.title ?? lastTitle}
      titleId="product-reference-title"
      className="product-reference-modal"
      accentColor={accentColor}
      eyebrow={record ? (record.kind === 'rule' ? 'Business rule' : 'OKF') : undefined}
    >
      {record ? (
        <div className="product-reference" key={record.id} ref={contentRef}>
          {stack.length > 1 ? (
            <button type="button" className="btn btn-secondary btn-sm" ref={backRef} onClick={onBack}>
              Back to {records.get(stack[stack.length - 2])?.title ?? 'previous'}
            </button>
          ) : null}
          {body?.ref ? <p className="product-meta">{body.ref}</p> : null}
          {body === undefined ? (
            <p className="status-message">Loading text...</p>
          ) : body.text ? (
            <p className="product-reference-text">{body.text}</p>
          ) : (
            <p className="status-message">No written text saved for this reference.</p>
          )}
          {body ? <EvidenceBadge status={body.evidence} /> : null}
          {record.links.length > 0 ? (
            <ul className="product-link-list">
              {record.links.map((link) => {
                const target = records.get(link.to);
                if (!target) return null;
                const inDialog = target.kind === 'rule' || target.kind === 'okf';
                return (
                  <li key={`${link.type}-${link.to}`}>
                    <button
                      type="button"
                      className="text-link"
                      data-ref-id={target.id}
                      onClick={() => (inDialog ? onOpen(target.id) : onNavigate(target.id))}
                    >
                      {target.title}
                    </button>
                    <span className="product-meta">{link.reason}</span>
                  </li>
                );
              })}
            </ul>
          ) : null}
        </div>
      ) : null}
    </Modal>
  );
}
