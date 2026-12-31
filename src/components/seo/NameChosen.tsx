import { Button, ListRow, Notice } from 'arc-frontend/react';
import { useState } from 'react';
import { useRowLink } from '../../hooks/useRowLink';
import { bestDomain, domainHost } from '../../lib/seo/nameFacts';
import type { NameCandidate } from '../../types/name-session';
import { NewSiteDialog } from './NewSiteDialog';

export function NameChosen(props: {
  sessionId: string;
  candidate: NameCandidate;
  nameCount: number;
  onChange(): void;
}) {
  const { candidate } = props;
  const rowLink = useRowLink();
  const [copied, setCopied] = useState<'done' | 'refused' | null>(null);
  const [adding, setAdding] = useState(false);
  const best = bestDomain(candidate);
  const domain = best ?? domainHost(candidate, 'com');
  const free = ['com', 'com.br']
    .filter((tld) =>
      candidate.domainChecks?.some((check) => check.tld === tld && check.availability === 'available'),
    )
    .map((tld) => domainHost(candidate, tld));

  async function copy(text: string) {
    setCopied(null);
    try {
      await navigator.clipboard.writeText(text);
      setCopied('done');
    } catch {
      setCopied('refused');
    }
  }

  return (
    <>
      <div className="seo-chosen">
        <h2>{candidate.name}</h2>
        {free.length > 0 && (
          <p className="seo-chosen-free">
            {free.join(' and ')} {free.length > 1 ? 'are' : 'is'} available
          </p>
        )}
        <div className="seo-chosen-actions">
          <Button variant="primary" onClick={() => void copy(candidate.name)}>
            Copy name
          </Button>
          {best && <Button onClick={() => void copy(best)}>Copy {best}</Button>}
          <Button variant="quiet" onClick={props.onChange}>
            Change name
          </Button>
        </div>
        <p role="status">{copied === 'done' ? 'Copied' : ''}</p>
        {copied === 'refused' && (
          <Notice tone="danger" title="Copying was blocked. Select the name and copy it." />
        )}
      </div>
      <p>Register the domain soon and check trademarks before you launch.</p>
      <ul className="seo-rows">
        <li>
          <ListRow
            title={`Site live at ${domain}?`}
            detail="Add it to run an SEO audit"
            meta="Add site"
            metaTone="link"
            onClick={() => setAdding(true)}
          />
        </li>
        <li>
          <ListRow
            title="Saved names"
            detail={
              props.nameCount === 1
                ? '1 name is in Names'
                : `All ${props.nameCount} are in Names`
            }
            meta="Open"
            metaTone="link"
            {...rowLink(`/names/${props.sessionId}`)}
          />
        </li>
      </ul>
      <NewSiteDialog open={adding} domain={domain} onClose={() => setAdding(false)} />
    </>
  );
}
