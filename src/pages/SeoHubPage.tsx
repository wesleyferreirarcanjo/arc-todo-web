import { Button, Dialog, Field, GroupLabel, ListRow, Notice, Select } from 'arc-frontend/react';
import { useEffect, useMemo, useRef, useState, type MouseEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { NameFinder } from '../components/seo/NameFinder';
import { availabilityOf, NameResults } from '../components/seo/NameResults';
import {
  createNameSession,
  createNameSessionBasics,
  fetchNameSession,
  fetchNameSessions,
  setNameCandidateFavorite,
} from '../lib/api/names';
import { fetchOrganizations } from '../lib/api/organizations';
import { fetchProjects } from '../lib/api/projects';
import { createSeoSite, fetchAllSeoSites } from '../lib/api/seo';
import { catalogMessage, userMessage, WEB_ERROR } from '../lib/errors/messages';
import { mergeCheckedCandidates } from '../lib/names/wave';
import { runNameSearch, SEARCH_GROUP, searchTitle } from '../lib/seo/nameSearch';
import { hubCountLabel } from '../lib/ui/hubCount';
import type { NameCandidate, ProjectNameSession, ProjectNameSessionSummary } from '../types/name-session';
import type { Organization } from '../types/organization';
import type { Project } from '../types/project';
import type { SeoHubSite } from '../types/seo';

/**
 * Name details, Compare and "Check a name I have" arrive with #arc-1298. Set to
 * true to show the three controls that open them.
 */
const NAME_TOOLS_READY: boolean = false;

const SEARCH_SIZE = 20;

type Run = { total: number; before: ReadonlySet<string> };

export function SeoHubPage() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const sessionId = searchParams.get('session');

  const [draft, setDraft] = useState('');
  const [blank, setBlank] = useState(false);
  const [session, setSession] = useState<ProjectNameSession | null>(null);
  const [candidates, setCandidates] = useState<NameCandidate[]>([]);
  const [run, setRun] = useState<Run | null>(null);
  /** What to ask for again after names did not arrive. `create`: no search was started. */
  const [failed, setFailed] = useState<{
    total: number;
    refinement?: string;
    create?: boolean;
  } | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [heartError, setHeartError] = useState<string | null>(null);
  const [announcement, setAnnouncement] = useState('');
  const [sites, setSites] = useState<SeoHubSite[] | null>(null);
  const [sitesError, setSitesError] = useState<string | null>(null);
  const [recents, setRecents] = useState<ProjectNameSessionSummary[]>([]);
  const [recentsError, setRecentsError] = useState<string | null>(null);

  const inputRef = useRef<HTMLTextAreaElement>(null);
  const actionRef = useRef<HTMLButtonElement>(null);
  /** The session already on screen, so writing it to the URL does not reload it. */
  const shownRef = useRef<string | null>(null);
  const runRef = useRef<AbortController | null>(null);
  const candidatesRef = useRef<NameCandidate[]>([]);
  const heartQueue = useRef<Promise<unknown>>(Promise.resolve());
  const heartWanted = useRef(new Map<string, boolean>());
  const heartSaved = useRef(new Map<string, boolean>());

  function replaceCandidates(next: NameCandidate[]) {
    candidatesRef.current = next;
    setCandidates(next);
  }

  function show(next: ProjectNameSession | null) {
    shownRef.current = next?.id ?? null;
    setSession(next);
    replaceCandidates(next?.candidates ?? []);
  }

  useEffect(() => () => runRef.current?.abort(), []);

  useEffect(() => {
    if (sessionId && shownRef.current === sessionId) return;
    runRef.current?.abort();
    runRef.current = null;
    show(null);
    setRun(null);
    setFailed(null);
    setLoadError(null);
    setHeartError(null);
    setBlank(false);
    setDraft('');
    setAnnouncement('');
    if (!sessionId) return;
    let cancelled = false;
    fetchNameSession(sessionId)
      .then((loaded) => {
        if (cancelled) return;
        show(loaded);
        setDraft(loaded.productDescription.whatItIs ?? '');
      })
      .catch((err) => {
        if (!cancelled) setLoadError(userMessage(err, WEB_ERROR.LOAD, { thing: 'these names' }));
      });
    return () => {
      cancelled = true;
    };
  }, [sessionId]);

  function startController() {
    runRef.current?.abort();
    const controller = new AbortController();
    runRef.current = controller;
    setFailed(null);
    setLoadError(null);
    setAnnouncement('');
    return controller;
  }

  function receive(list: NameCandidate[]) {
    const current = candidatesRef.current;
    const byId = new Map(current.map((item) => [item.id, item]));
    const fresh = list.filter((item) => !byId.has(item.id));
    // Hearts belong to this page: a check that returns late must not undo one.
    const updates = list
      .filter((item) => byId.has(item.id))
      .map((item) => ({ ...item, favorited: byId.get(item.id)?.favorited }));
    replaceCandidates([...mergeCheckedCandidates(current, updates), ...fresh]);
    if (fresh.length) {
      setAnnouncement(
        `${hubCountLabel(candidatesRef.current.length, 'name')} found. Checking domains.`,
      );
    }
  }

  async function search(
    target: ProjectNameSession,
    total: number,
    refinement: string | undefined,
    controller: AbortController,
  ) {
    const existing = candidatesRef.current;
    setRun({ total, before: new Set(existing.map((item) => item.id)) });
    const result = await runNameSearch({
      sessionId: target.id,
      whatItIs: target.productDescription.whatItIs || target.title,
      title: target.title,
      existing,
      total,
      refinement,
      signal: controller.signal,
      onCandidates: (list) => {
        if (runRef.current === controller) receive(list);
      },
    });
    if (runRef.current !== controller || controller.signal.aborted) return;
    setRun(null);
    const all = candidatesRef.current;
    if (result.failed) {
      setFailed({ total: all.length ? SEARCH_GROUP : total, refinement });
    }
    setAnnouncement(all.length ? summary(all) : '');
  }

  async function searchAgain(total: number, refinement?: string) {
    if (!session) return;
    const controller = startController();
    // The pressed control goes away while names arrive; Stop takes the focus.
    actionRef.current?.focus();
    await search(session, total, refinement, controller);
  }

  async function createAndSearch(text: string) {
    const controller = startController();
    setRun({ total: SEARCH_SIZE, before: new Set(candidatesRef.current.map((item) => item.id)) });
    try {
      const created = await createNameSession(createNameSessionBasics(searchTitle(text), text));
      if (controller.signal.aborted) return;
      const loaded = await fetchNameSession(created.id);
      if (controller.signal.aborted) return;
      show(loaded);
      setSearchParams({ session: loaded.id });
      await search(loaded, SEARCH_SIZE, undefined, controller);
    } catch {
      if (controller.signal.aborted) return;
      setRun(null);
      setFailed({ total: SEARCH_SIZE, create: true });
    }
  }

  function submit() {
    const text = draft.trim();
    setBlank(!text);
    if (!text) {
      inputRef.current?.focus();
      return;
    }
    if (session && text === (session.productDescription.whatItIs ?? '').trim()) {
      void searchAgain(candidates.length ? SEARCH_GROUP : SEARCH_SIZE);
    } else {
      void createAndSearch(text);
    }
  }

  function stop() {
    runRef.current?.abort();
    setRun(null);
    setAnnouncement(
      candidatesRef.current.length ? `Stopped. ${summary(candidatesRef.current)}` : 'Stopped.',
    );
  }

  function setFavorite(id: string, favorited: boolean) {
    replaceCandidates(
      candidatesRef.current.map((item) => (item.id === id ? { ...item, favorited } : item)),
    );
  }

  function toggleHeart(candidate: NameCandidate) {
    if (!session) return;
    const target = session.id;
    const { id } = candidate;
    const favorited = candidate.favorited !== true;
    if (!heartSaved.current.has(id)) heartSaved.current.set(id, !favorited);
    heartWanted.current.set(id, favorited);
    setHeartError(null);
    setFavorite(id, favorited);
    // One at a time, so the server ends on the last press.
    heartQueue.current = heartQueue.current.then(async () => {
      try {
        await setNameCandidateFavorite(target, id, { favorited });
        heartSaved.current.set(id, favorited);
        if (heartWanted.current.get(id) === favorited) heartSaved.current.delete(id);
      } catch (err) {
        if (heartWanted.current.get(id) !== favorited) return;
        setFavorite(id, heartSaved.current.get(id) === true);
        heartSaved.current.delete(id);
        setHeartError(userMessage(err, WEB_ERROR.SAVE, { thing: `the heart on ${candidate.name}` }));
      }
    });
  }

  const running = run !== null;
  const atStart = !sessionId && !running && !failed;
  const failedEmpty = failed !== null && candidates.length === 0;
  const arrived = run ? candidates.filter((item) => !run.before.has(item.id)) : [];
  const checking = new Set(
    arrived.filter((item) => !item.domainChecks?.length).map((item) => item.id),
  );

  // Start-page lists. One request each, and a failure stays in its own section.
  useEffect(() => {
    if (sessionId) return;
    let cancelled = false;
    setSitesError(null);
    setRecentsError(null);
    fetchAllSeoSites()
      .then((list) => !cancelled && setSites(list))
      .catch((err) => {
        if (!cancelled) setSitesError(userMessage(err, WEB_ERROR.LOAD, { thing: 'your sites' }));
      });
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
  }, [sessionId]);

  const subtitle = running
    ? `${hubCountLabel(candidates.length, 'name')}, ${candidates.filter((item) => item.domainChecks?.length).length} checked`
    : failedEmpty
      ? 'No names found'
      : session
        ? summary(candidates)
        : atStart && sites?.length
          ? hubCountLabel(sites.length, 'site')
          : null;

  function openName(candidateId: string) {
    setSearchParams((current) => {
      const next = new URLSearchParams(current);
      next.set('name', candidateId);
      return next;
    });
  }

  /** A list row is a real link that the router follows. */
  function rowLink(to: string) {
    return {
      href: to,
      onClick: (event: MouseEvent) => {
        if (event.metaKey || event.ctrlKey || event.shiftKey) return;
        event.preventDefault();
        navigate(to);
      },
    };
  }

  return (
    <div className="page-shell seo-hub-page hub-page">
      <header className="page-header">
        <h1>SEO</h1>
        {subtitle && <p className="page-subtitle">{subtitle}</p>}
      </header>

      <NameFinder
        value={draft}
        action={running ? 'stop' : failedEmpty ? 'retry' : 'find'}
        primary={!running && (failedEmpty || candidates.length === 0)}
        invalid={blank}
        inputRef={inputRef}
        actionRef={actionRef}
        onChange={(value) => {
          setDraft(value);
          if (value.trim()) setBlank(false);
        }}
        onSubmit={submit}
        onStop={stop}
      />

      <p className="sr-only" role="status">
        {announcement}
      </p>

      {sessionId && !session && !loadError && <p className="status-message">Loading names...</p>}
      {loadError && <Notice tone="danger" title={loadError} />}
      {heartError && <Notice tone="danger" title={heartError} />}
      {failedEmpty && (
        <p className="seo-finder-error" role="alert">
          The names did not load. Try again in a moment.
        </p>
      )}
      {failed && !failedEmpty && (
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
                failed.create ? submit() : void searchAgain(failed.total, failed.refinement)
              }
            >
              Try again
            </Button>
          }
        />
      )}

      {session && (
        <NameResults
          candidates={candidates}
          checking={checking}
          running={running}
          remaining={run ? run.total - arrived.length : 0}
          onRefine={(refinement) => void searchAgain(SEARCH_GROUP, refinement)}
          onHeart={toggleHeart}
          onOpen={NAME_TOOLS_READY ? openName : undefined}
          compareHref={NAME_TOOLS_READY ? `/seo?session=${session.id}&view=compare` : undefined}
        />
      )}
      {!session && running && (
        <p className="seo-more">Finding {hubCountLabel(run.total, 'name')}...</p>
      )}

      {atStart && (
        <>
          {NAME_TOOLS_READY && (
            <Link className="text-link seo-check-link" to="/seo?view=check">
              Check a name I have
            </Link>
          )}
          <div className="seo-start">
            {(recents.length > 0 || recentsError) && (
              <section aria-label="Recent names">
                <GroupLabel text="Recent names" />
                {recentsError && <Notice tone="danger" title={recentsError} />}
                <ul>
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
            <YourSites sites={sites} error={sitesError} rowLink={rowLink} />
          </div>
        </>
      )}
    </div>
  );
}

function summary(candidates: NameCandidate[]) {
  const free = candidates.filter((item) => availabilityOf(item, 'com') === 'available').length;
  return `${hubCountLabel(candidates.length, 'name')}, ${free} with .com available`;
}

function YourSites(props: {
  sites: SeoHubSite[] | null;
  error: string | null;
  rowLink(to: string): { href: string; onClick(event: MouseEvent): void };
}) {
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [organizations, setOrganizations] = useState<Organization[]>([]);
  const [projects, setProjects] = useState<Project[] | null>(null);
  const [orgId, setOrgId] = useState('');
  const [projectId, setProjectId] = useState('');
  const [hostname, setHostname] = useState('');
  const [createError, setCreateError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  const projectOptions = useMemo(
    () => (projects ?? []).filter((project) => project.organizationId === orgId),
    [projects, orgId],
  );

  function chooseOrg(value: string, all: Project[]) {
    const own = all.filter((project) => project.organizationId === value);
    setOrgId(value);
    setProjectId(own.length === 1 ? own[0].id : '');
  }

  // Organizations and projects are read on demand, to keep the page at one request per list.
  async function openCreate() {
    setOpen(true);
    setHostname('');
    setCreateError(null);
    setOrgId('');
    setProjectId('');
    try {
      const orgs = await fetchOrganizations();
      const all = (await Promise.all(orgs.map((org) => fetchProjects(org.id)))).flat();
      setOrganizations(orgs);
      setProjects(all);
      if (orgs.length === 1) chooseOrg(orgs[0].id, all);
    } catch (err) {
      setCreateError(userMessage(err, WEB_ERROR.LOAD, { thing: 'your projects' }));
    }
  }

  async function handleCreate() {
    if (!orgId) {
      setCreateError(catalogMessage(WEB_ERROR.VAL_ORG));
      return;
    }
    if (!projectId) {
      setCreateError(catalogMessage(WEB_ERROR.VAL_PROJECT));
      return;
    }
    const address = hostname.trim();
    if (!address) {
      setCreateError(catalogMessage('ERR-ARC-SEO-01'));
      return;
    }
    setCreating(true);
    setCreateError(null);
    try {
      const created = await createSeoSite(orgId, projectId, { hostname: address });
      setOpen(false);
      navigate(`/organizations/${orgId}/projects/${projectId}/seo/${created.id}`);
    } catch (err) {
      setCreateError(userMessage(err, WEB_ERROR.CREATE, { thing: 'this SEO site' }));
    } finally {
      setCreating(false);
    }
  }

  return (
    <section aria-label="Your sites">
      <GroupLabel
        text="Your sites"
        actions={<Button onClick={() => void openCreate()}>New site</Button>}
      />
      {props.error && <Notice tone="danger" title={props.error} />}
      {!props.error && props.sites === null && <p className="status-message">Loading sites...</p>}
      {props.sites?.length === 0 && <p className="status-message">No SEO sites yet.</p>}
      <ul>
        {props.sites?.map((site) => (
          <li key={site.id}>
            <ListRow
              title={site.title || site.hostname}
              detail={`${site.organizationName} / ${site.projectName}`}
              meta="Open audit"
              metaTone="link"
              {...props.rowLink(
                `/organizations/${site.organizationId}/projects/${site.projectId}/seo/${site.id}`,
              )}
            />
          </li>
        ))}
      </ul>

      <Dialog
        open={open}
        onClose={() => (creating ? undefined : setOpen(false))}
        title="New SEO site"
      >
        <div className="names-create-form">
          {projects?.length === 0 && (
            <p>
              <Link to="/organizations" className="text-link">
                Open a project
              </Link>{' '}
              first.
            </p>
          )}
          <Select
            label="Organization"
            aria-label="Organization"
            value={orgId}
            onSelect={(value) => chooseOrg(value, projects ?? [])}
            options={[
              { value: '', label: 'Select organization' },
              ...organizations.map((org) => ({ value: org.id, label: org.name })),
            ]}
          />
          <Select
            label="Project"
            aria-label="Project"
            value={projectId}
            onSelect={setProjectId}
            disabled={!orgId}
            options={[
              { value: '', label: 'Select project' },
              ...projectOptions.map((project) => ({ value: project.id, label: project.name })),
            ]}
          />
          <Field
            label="Site address"
            value={hostname}
            onChange={(event) => setHostname(event.target.value)}
            placeholder="example.com"
            data-autofocus
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault();
                void handleCreate();
              }
            }}
          />
          {createError && <Notice tone="danger" title={createError} />}
          <div className="hub-actions">
            <Button variant="primary" disabled={creating} onClick={() => void handleCreate()}>
              {creating ? 'Creating...' : 'Create'}
            </Button>
            <Button disabled={creating} onClick={() => setOpen(false)}>
              Cancel
            </Button>
          </div>
        </div>
      </Dialog>
    </section>
  );
}
