import { Button, GroupLabel, ListRow, Notice } from 'arc-frontend/react';
import { useEffect, useState } from 'react';
import { userMessage, WEB_ERROR } from '../../lib/errors/messages';
import { fetchNameSessions } from '../../lib/api/names';
import { hubCountLabel } from '../../lib/ui/hubCount';
import { useRowLink } from '../../hooks/useRowLink';
import type { ProjectNameSessionSummary } from '../../types/name-session';
import type { SeoHubSite } from '../../types/seo';
import { NewSiteDialog } from './NewSiteDialog';

/** Recent names and the person's sites, under the question. */
export function SeoStart(props: { sites: SeoHubSite[] | null; sitesError: string | null }) {
  const rowLink = useRowLink();
  const [adding, setAdding] = useState(false);
  const [recents, setRecents] = useState<ProjectNameSessionSummary[]>([]);
  const [recentsError, setRecentsError] = useState<string | null>(null);
  const { sites, sitesError } = props;

  useEffect(() => {
    let cancelled = false;
    fetchNameSessions()
      .then((list) => {
        if (cancelled) return;
        setRecents(
          list
            .filter((item) => item.mine)
            .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
            .slice(0, 3),
        );
      })
      .catch((err) => {
        if (!cancelled) {
          setRecentsError(userMessage(err, WEB_ERROR.LOAD, { thing: 'your recent names' }));
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <div className="seo-start">
      {(recents.length > 0 || recentsError) && (
        <section aria-label="Recent names">
          <GroupLabel className="seo-group" text="Recent names" />
          {recentsError && <Notice tone="danger" title={recentsError} />}
          <ul className="seo-rows">
            {recents.map((item) => (
              <li key={item.id}>
                <ListRow
                  title={item.title}
                  detail={
                    item.recommendedName
                      ? 'Name chosen'
                      : `${hubCountLabel(item.candidateCount, 'name')}, ${item.keptCount ?? 0} kept`
                  }
                  meta={item.recommendedName ? 'Open' : 'Continue'}
                  metaTone="link"
                  {...rowLink(
                    item.participationMode === 'team'
                      ? `/names/${item.id}`
                      : `/seo?session=${item.id}`,
                  )}
                />
              </li>
            ))}
          </ul>
        </section>
      )}

      <section aria-label="Your sites">
        <GroupLabel
          className="seo-group"
          text="Your sites"
          actions={<Button onClick={() => setAdding(true)}>New site</Button>}
        />
        {sitesError && <Notice tone="danger" title={sitesError} />}
        {!sitesError && sites === null && <p className="status-message">Loading sites...</p>}
        {sites?.length === 0 && <p className="status-message">No SEO sites yet.</p>}
        <ul className="seo-rows">
          {sites?.map((site) => (
            <li key={site.id}>
              <ListRow
                title={site.title || site.hostname}
                detail={`${site.organizationName} / ${site.projectName}`}
                meta="Open audit"
                metaTone="link"
                {...rowLink(
                  `/organizations/${site.organizationId}/projects/${site.projectId}/seo/${site.id}`,
                )}
              />
            </li>
          ))}
        </ul>
        <NewSiteDialog open={adding} onClose={() => setAdding(false)} />
      </section>
    </div>
  );
}
