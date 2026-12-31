import { Button, Notice } from 'arc-frontend/react';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { CheckName } from '../components/seo/CheckName';
import { NameChosen } from '../components/seo/NameChosen';
import { NameCompare } from '../components/seo/NameCompare';
import { NameDetails } from '../components/seo/NameDetails';
import { NameFinder } from '../components/seo/NameFinder';
import { NameResults } from '../components/seo/NameResults';
import { SeoStart } from '../components/seo/SeoStart';
import { useMediaQuery } from '../hooks/useMediaQuery';
import { useNameSearch } from '../hooks/useNameSearch';
import { fetchAllSeoSites } from '../lib/api/seo';
import { userMessage, WEB_ERROR } from '../lib/errors/messages';
import { isDisliked, isKept } from '../lib/names/taste';
import { SEARCH_GROUP } from '../lib/seo/nameSearch';
import { nameSummary } from '../lib/seo/nameSummary';
import { hubCountLabel } from '../lib/ui/hubCount';
import type { SeoHubSite } from '../types/seo';

/**
 * One page driven by the URL: `/seo` asks for names, `?view=check` checks one,
 * `?session=` lists them (or shows the chosen one), `&name=` opens details,
 * `&view=compare` compares the kept names and `&view=list` shows the list again.
 */
export function SeoHubPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const [params, setParams] = useSearchParams();
  const sessionId = params.get('session');
  const view = params.get('view');
  const nameId = params.get('name');
  const phone = useMediaQuery('(max-width: 640px)');

  const search = useNameSearch(sessionId, (id) => setParams({ session: id }));
  const { session, candidates, run, failed, loadError, heartError } = search;

  const [sites, setSites] = useState<SeoHubSite[] | null>(null);
  const [sitesError, setSitesError] = useState<string | null>(null);

  useEffect(() => {
    if (sessionId) return;
    let cancelled = false;
    setSitesError(null);
    fetchAllSeoSites()
      .then((list) => !cancelled && setSites(list))
      .catch((err) => {
        if (!cancelled) setSitesError(userMessage(err, WEB_ERROR.LOAD, { thing: 'your sites' }));
      });
    return () => {
      cancelled = true;
    };
  }, [sessionId]);

  const active = candidates.filter((item) => !isDisliked(item));
  const running = run !== null;
  const loading = Boolean(sessionId) && !session && !loadError;
  const chosen = candidates.find((item) => item.id === session?.recommendedCandidateId);
  const screen = loading
    ? 'loading'
    : session && view === 'compare'
      ? 'compare'
      : chosen && !view && !nameId
        ? 'chosen'
        : 'list';
  const open = screen === 'list' ? candidates.find((item) => item.id === nameId) : undefined;
  const arrived = run ? candidates.filter((item) => !run.before.has(item.id)) : [];
  const checking = new Set(
    arrived.filter((item) => !item.domainChecks?.length).map((item) => item.id),
  );
  const checkMode = !sessionId && view === 'check';
  const atStart = !sessionId && !running && !failed;
  const failedEmpty = failed !== null && candidates.length === 0;

  const listPath = session
    ? `/seo?session=${session.id}${session.recommendedCandidateId ? '&view=list' : ''}`
    : '/seo';
  const showChosen = () => session && navigate(`/seo?session=${session.id}`);

  // Each open view asks once for what it shows and does not know yet.
  const asking =
    screen === 'compare' ? candidates.filter(isKept) : open ? [open] : [];
  const askingKey = asking.map((item) => `${item.id}:${item.favorited === true}`).join();
  useEffect(() => {
    for (const item of asking) search.ensureHandles(item);
    if (open) search.ensureDomains(open);
  }, [askingKey]);

  // A new view takes the focus on its title, so it never falls to the page.
  const headingRef = useRef<HTMLHeadingElement>(null);
  const screenRef = useRef(screen);
  useEffect(() => {
    const previous = screenRef.current;
    screenRef.current = screen;
    if (previous !== screen && previous !== 'loading' && screen !== 'loading' && !open) {
      headingRef.current?.focus();
    }
  }, [screen]);

  // Closing details returns to the same place in the list.
  const openedRef = useRef<string | null>(null);
  const scrollRef = useRef<number | null>(null);
  const openId = open?.id ?? null;
  useLayoutEffect(() => {
    const previous = openedRef.current;
    openedRef.current = openId;
    if (openId || !previous) return;
    if (scrollRef.current !== null && phone) window.scrollTo(0, scrollRef.current);
    scrollRef.current = null;
    document
      .querySelector<HTMLElement>(`[data-name-open="${previous}"]`)
      ?.focus({ preventScroll: true });
  }, [openId]);

  function openName(id: string) {
    scrollRef.current = window.scrollY;
    setParams(
      (current) => {
        const next = new URLSearchParams(current);
        next.set('name', id);
        return next;
      },
      // Only the first name adds a history entry, so Back closes the panel.
      nameId ? { replace: true, state: location.state } : { state: { opened: true } },
    );
  }

  function closeName() {
    if ((location.state as { opened?: boolean } | null)?.opened) {
      navigate(-1);
      return;
    }
    setParams(
      (current) => {
        const next = new URLSearchParams(current);
        next.delete('name');
        return next;
      },
      { replace: true },
    );
  }

  const title =
    screen === 'compare' ? 'Compare names' : screen === 'chosen' ? 'Name chosen' : 'SEO';
  const subtitle =
    screen === 'compare'
      ? `${candidates.filter(isKept).length} kept`
      : screen === 'chosen'
        ? session?.title
        : running
          ? `${hubCountLabel(candidates.length, 'name')}, ${candidates.filter((item) => item.domainChecks?.length).length} checked`
          : failedEmpty
            ? 'No names found'
            : session
              ? nameSummary(active)
              : atStart && sites?.length
                ? hubCountLabel(sites.length, 'site')
                : null;
  const viewAction =
    screen === 'compare' ? (
      <Button onClick={() => navigate(listPath)}>Back to names</Button>
    ) : screen === 'chosen' ? (
      <Button className={phone ? 'seo-new-search' : undefined} onClick={() => navigate('/seo')}>
        New search
      </Button>
    ) : null;
  // On phones the chosen view ends with New search; elsewhere it sits by the title.
  const actionAtEnd = phone && screen === 'chosen';

  return (
    <div
      className={`page-shell seo-hub-page hub-page${open ? ' has-details' : ''}`}
      data-screen={screen}
    >
      <header className="page-header seo-header">
        <div>
          <h1 ref={headingRef} tabIndex={-1}>
            {title}
          </h1>
          {subtitle && <p className="page-subtitle">{subtitle}</p>}
        </div>
        {!actionAtEnd && viewAction}
      </header>

      <p className="sr-only" role="status">
        {search.announcement}
      </p>
      {loading && <p className="status-message">Loading names...</p>}
      {heartError && <Notice className="seo-heart-error" tone="danger" title={heartError} />}

      {screen === 'compare' && (
        <NameCompare search={search} onBack={() => navigate(listPath)} onChosen={showChosen} />
      )}

      {screen === 'chosen' && chosen && session && (
        <NameChosen
          sessionId={session.id}
          candidate={chosen}
          nameCount={candidates.length}
          onChange={() => navigate(`/seo?session=${session.id}&view=list`)}
        />
      )}
      {actionAtEnd && viewAction}

      {screen === 'list' && checkMode && (
        <CheckName
          onChecked={(checked, candidateId) => {
            search.adopt(checked);
            navigate(`/seo?session=${checked.id}&name=${candidateId}`);
          }}
        />
      )}

      {screen === 'list' && !checkMode && (
        <NameFinder
          value={search.draft}
          running={running}
          retry={failedEmpty}
          primary={!running && (failedEmpty || candidates.length === 0)}
          invalid={search.blank}
          inputRef={search.inputRef}
          actionRef={search.actionRef}
          onChange={search.changeDraft}
          onSubmit={search.submit}
          onStop={search.stop}
        />
      )}

      {screen === 'list' && loadError && <Notice tone="danger" title={loadError} />}
      {screen === 'list' && !checkMode && failedEmpty && (
        <p className="seo-finder-error" role="alert">
          The names did not load. Try again in a moment.
        </p>
      )}
      {screen === 'list' && !checkMode && failed && !failedEmpty && (
        <Notice
          tone="danger"
          title={
            failed.create
              ? 'The names did not load. Try again in a moment.'
              : `${failed.total} more names did not load.`
          }
          actions={
            <Button
              onClick={() =>
                failed.create
                  ? search.submit()
                  : void search.searchAgain(failed.total, failed.refinement)
              }
            >
              Try again
            </Button>
          }
        />
      )}

      {screen === 'list' && session && (
        <NameResults
          candidates={candidates}
          checking={checking}
          late={search.late}
          running={running}
          remaining={run ? run.total - arrived.length : 0}
          onRefine={
            session.productDescription.whatItIs
              ? (refinement) => void search.searchAgain(SEARCH_GROUP, refinement)
              : undefined
          }
          onHeart={search.toggleHeart}
          onDislike={search.toggleDislike}
          onOpen={openName}
          compareHref={`/seo?session=${session.id}&view=compare`}
          details={
            open && (
              <NameDetails
                key={open.id}
                candidate={open}
                search={search}
                queued={checking.has(open.id) && running}
                onClose={closeName}
                onChosen={showChosen}
              />
            )
          }
        />
      )}
      {screen === 'list' && !session && running && (
        <p className="seo-more">Finding {hubCountLabel(run.total, 'name')}...</p>
      )}

      {screen === 'list' && atStart && (
        <>
          {!checkMode && (
            <Link className="text-link seo-check-link" to="/seo?view=check">
              Check a name I have
            </Link>
          )}
          <SeoStart sites={sites} sitesError={sitesError} />
        </>
      )}
    </div>
  );
}
