import { useEffect, useLayoutEffect, useRef, useState, type ComponentType, type RefObject } from 'react';
import { Link, useLocation, useParams, useSearchParams } from 'react-router-dom';
import { Badge, Button, ConfirmDialog, IconButton, Notice, SearchField, Select, type SelectOption } from 'arc-frontend/react';
import { useAuth } from '../context/AuthContext';
import { SHELL_MOBILE_QUERY, useMediaQuery } from '../hooks/useMediaQuery';
import { fetchOrganizations } from '../lib/api/organizations';
import { fetchProjects } from '../lib/api/projects';
import {
  getEntry, listEntries, shareEntry, type LibraryAgent, type LibraryDetail, type LibraryEntry,
  type LibraryFilters, type LibraryResults, type LibraryScope,
} from '../lib/api/skillLibrary';
import { agents, labels, mode as invocationMode } from '../components/skill-library/AgentAccess';
import { userMessage, WEB_ERROR } from '../lib/errors/messages';

type LibraryViews = {
  Detail?: ComponentType<LibraryScope & { entryId: string; backTo: string }>;
  Agents?: ComponentType<LibraryScope & { backTo: string }>;
  Refresh?: ComponentType<{ onRefresh: () => void }>;
};

const tabs = { skills: 'Skills', servers: 'MCP servers', tools: 'Tools', agents: 'Agents' };

function cardSummary(entry: LibraryEntry) {
  if (entry.summary !== entry.name) return entry.summary;
  if (entry.scope === 'mine' && entry.kind === 'skill' && entry.agentModes) {
    const modes = (Object.keys(agents) as LibraryAgent[])
      .filter(key => entry.agentModes?.[key] && entry.agentModes[key] !== 'missing')
      .map(key => agents[key] + ' · ' + labels[invocationMode(entry, key)]);
    if (modes.length) return modes.join(', ');
  }
  return 'No description available.';
}

function ProjectPicker({ value, onSelect }: { value: string; onSelect: (id: string) => void }) {
  const [options, setOptions] = useState<SelectOption[]>();
  const [error, setError] = useState('');
  useEffect(() => {
    let cancelled = false;
    fetchOrganizations().then(orgs => Promise.all(orgs.map(async org =>
      (await fetchProjects(org.id)).map(project => ({ value: project.id, label: project.name, group: org.name })),
    ))).then(groups => {
      if (!cancelled) setOptions(groups.flat());
    }).catch(err => {
      if (!cancelled) setError(userMessage(err, WEB_ERROR.LOAD, { thing: 'projects' }));
    });
    return () => { cancelled = true; };
  }, []);
  return <Select label="Project" hideLabel placeholder={options ? 'Choose project' : 'Loading projects...'}
    className="library-picker" options={options ?? []} value={value} onSelect={onSelect}
    error={error || (options?.length === 0 ? 'No projects available.' : undefined)} />;
}

function ShareDialog({ entry, close }: { entry: LibraryEntry; close: (shared?: boolean) => void }) {
  const [detail, setDetail] = useState<LibraryDetail>();
  const [project, setProject] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    getEntry(entry.id, { scope: 'mine' }, controller.signal).then(result => {
      if (!controller.signal.aborted) setDetail(result);
    }).catch(err => {
      if (!controller.signal.aborted) setError(userMessage(err, WEB_ERROR.LOAD, { thing: 'the preview' }));
    });
    return () => controller.abort();
  }, [entry.id]);

  async function share() {
    if (!detail || !project || busy) return;
    setBusy(true);
    setError('');
    try {
      await shareEntry(entry.id, project);
      close(true);
    } catch (err) {
      setError(userMessage(err, WEB_ERROR.SAVE, { thing: 'the shared entry' }));
      setBusy(false);
    }
  }

  return (
    <ConfirmDialog open title={`Share ${entry.name}?`} confirmLabel="Share to project"
      confirmDisabled={!project || !detail} busy={busy} onConfirm={share} onCancel={() => close()}>
      <div className="library-preview">
        <ProjectPicker value={project} onSelect={setProject} />
        {detail ? <>
          <p>Project members will see this copy under your name.</p>
          <strong>{detail.name} · {detail.provider}</strong>
          <p>{detail.kind} · {detail.revision}</p>
          <p>{detail.summary}</p>
          {detail.repository && <p>{detail.repository}</p>}
          {detail.tags.length > 0 && <p>{detail.tags.join(' · ')}</p>}
          {detail.instructions && <p>{detail.instructions}</p>}
          {detail.usage && <p>{detail.usage}</p>}
        </> : !error && <p role="status">Loading preview...</p>}
        {error && <p role="alert">{error}</p>}
      </div>
    </ConfirmDialog>
  );
}

type ListPosition = { search: string; top: number; count: number };

export function SkillLibraryPage({ Detail, Agents, Refresh }: LibraryViews) {
  const { user } = useAuth();
  const { entryId } = useParams();
  const { search } = useLocation();
  const [params] = useSearchParams();
  const position = useRef<ListPosition | null>(null);
  const projectId = params.get('projectId') || undefined;
  const scope: LibraryScope = params.get('scope') === 'project' ? { scope: 'project', projectId } : { scope: 'mine' };
  const key = JSON.stringify([user?.id, scope]);
  const backTo = '/skill-library' + search;
  const skills = new URLSearchParams(params);
  skills.set('tab', 'skills');
  const canOpen = scope.scope === 'mine' || !!projectId;
  if (!user) return null;

  return (
    <div className="page-shell skill-library" key={key}>
      {entryId && Detail && canOpen ? (
        <Detail key={entryId} {...scope} entryId={entryId} backTo={backTo} />
      ) : params.get('tab') === 'agents' && Agents && canOpen ? (
        <Agents {...scope} backTo={`/skill-library?${skills}`} />
      ) : (
        <Catalog scope={scope} position={position} Refresh={Refresh} />
      )}
    </div>
  );
}

function Catalog({ scope, position, Refresh }: {
  scope: LibraryScope;
  position: RefObject<ListPosition | null>;
  Refresh: LibraryViews['Refresh'];
}) {
  const [params, setParams] = useSearchParams();
  const { search } = useLocation();
  const mobile = useMediaQuery(SHELL_MOBILE_QUERY);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const toggle = useRef<HTMLButtonElement>(null);
  const [page, setPage] = useState<LibraryResults>();
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  const [more, setMore] = useState<{ search: string; cursor: string }>();
  const cursor = more?.search === search ? more.cursor : undefined;
  const [loading, setLoading] = useState(false);
  const [sharing, setSharing] = useState<LibraryEntry>();
  const [shared, setShared] = useState('');
  const mine = scope.scope === 'mine';
  const ready = mine || !!scope.projectId;
  const tab = params.get('tab');
  const kind = tab === 'servers' ? 'server' : tab === 'tools' ? 'tool' : 'skill';
  const noun = kind === 'server' ? 'MCP server' : kind;
  const query = params.get('q') ?? '';
  const source = params.get('source') ?? '';
  const tags = params.get('tags')?.split(',').filter(Boolean) ?? [];
  const agent = mine && kind === 'skill' && Object.keys(agents).includes(params.get('agent') ?? '') ? params.get('agent') as LibraryAgent : undefined;
  const filtered = !!(query || source || tags.length || agent);
  const restore = useRef(position.current?.search === search ? position.current : null);
  const count = useRef(0);

  useLayoutEffect(() => {
    if (restore.current?.search !== search) restore.current = null;
    return () => { position.current = { search, top: window.scrollY, count: count.current }; };
  }, [position, search]);

  useLayoutEffect(() => {
    count.current = page?.items.length ?? 0;
    if (!page || !restore.current) return;
    if (page.nextCursor && count.current < restore.current.count) {
      setMore({ search, cursor: page.nextCursor });
    } else {
      if (restore.current.top) window.scrollTo(0, restore.current.top);
      restore.current = null;
    }
  }, [page]);

  useEffect(() => {
    if (!ready) return;
    const controller = new AbortController();
    const filters: LibraryFilters = { ...scope, kind, q: query, source, tags, agent, cursor };
    setLoading(true);
    setError('');
    listEntries(filters, controller.signal).then(result => {
      if (controller.signal.aborted) return;
      setPage(previous => cursor && previous ? { ...result, items: [...previous.items, ...result.items] } : result);
    }).catch(err => {
      if (controller.signal.aborted) return;
      setPage(undefined);
      setError(userMessage(err, WEB_ERROR.LOAD, { thing: 'the library' }));
    }).finally(() => {
      if (!controller.signal.aborted) setLoading(false);
    });
    return () => controller.abort();
  }, [search, cursor, retry, ready]);

  function change(values: Record<string, string | undefined>, replace = false) {
    const next = new URLSearchParams(params);
    for (const [key, value] of Object.entries(values)) {
      if (value) next.set(key, value);
      else next.delete(key);
    }
    setMore(undefined);
    setParams(next, { replace });
  }

  function reload() {
    setMore(undefined);
    setRetry(n => n + 1);
  }
  function clear() {
    change({ q: '', tags: '', source: '', agent: '' });
  }
  function toggleTag(tag: string) {
    change({ tags: (tags.includes(tag) ? tags.filter(item => item !== tag) : [...tags, tag]).join(',') });
  }
  function done() {
    setFiltersOpen(false);
    toggle.current?.focus();
  }
  const sources = Object.keys(page?.facets.sources ?? {});
  const knownTags = Object.keys(page?.facets.tags ?? {});
  const total = page?.total ?? 0;
  const chips = filtered ? <>
    {source && <Button pressed onClick={() => change({ source: '' })}>{source} ×</Button>}
    {tags.map(tag => <Button key={tag} pressed onClick={() => toggleTag(tag)}>{tag} ×</Button>)}
    {agent && <Button pressed onClick={() => change({ agent: '' })}>{agents[agent]} ×</Button>}
  </> : <>
    {sources.slice(0, 2).map(value => <Button key={value} aria-label={`Source ${value}`}
      onClick={() => change({ source: value })}>{value}</Button>)}
    {knownTags[0] && <Button onClick={() => toggleTag(knownTags[0])}>{knownTags[0]}</Button>}
  </>;
  const filterButton = { ref: toggle, 'aria-expanded': filtersOpen, 'aria-controls': 'library-filters',
    onClick: () => setFiltersOpen(!filtersOpen) };

  return <>
    <div className="library-heading">
      <header className="page-header">
        <h1>Skill library</h1>
        <p className="page-subtitle" role="status">
          {page ? <>{total} {noun}{total !== 1 && 's'}
            {!filtered && !filtersOpen && sources.length > 0 && ` from ${sources.length} source${sources.length !== 1 ? 's' : ''}`}</>
            : !ready ? 'Choose a project' : loading ? 'Loading library...' : null}
        </p>
      </header>
      {mobile && <IconButton {...filterButton} label={filtersOpen ? 'Close filters' : 'Filters'}
        icon={filtersOpen ? 'close' : 'filter'} size="lg" />}
      <div className="library-controls" hidden={mobile && mine && !filtersOpen && (filtered || page?.total !== 0)}>
        <Button variant="quiet" pressed={mine} onClick={() => !mine && setParams({ scope: 'mine' })}>Mine</Button>
        <Button variant="quiet" pressed={!mine} onClick={() => mine && setParams({ scope: 'project' })}>Project</Button>
        {!mine && <ProjectPicker value={scope.projectId ?? ''} onSelect={id => setParams({ scope: 'project', projectId: id })} />}
        {!mine && <span>Only entries shared with this project</span>}
        {mine && Refresh && <Refresh onRefresh={reload} />}
        {page?.lastSuccessfulAt && <time dateTime={page.lastSuccessfulAt}>
          Last updated {new Date(page.lastSuccessfulAt).toLocaleString()}
        </time>}
      </div>
    </div>
    {ready && <>
      <div className="library-toolbar">
        <div className="library-tabs" role="group" aria-label="Library sections">
          {Object.entries(tabs).map(([id, label]) => <Button key={id} variant="quiet"
            pressed={id === kind + 's'} onClick={() => change({ tab: id })}>{label}</Button>)}
        </div>
        <SearchField size="lg" label="Search skills, MCPs or tools" value={query}
          onChange={event => change({ q: event.target.value }, true)} />
        {!mobile && <Button {...filterButton} pressed={filtersOpen}>{filtersOpen ? 'Close' : 'Filters'}</Button>}
      </div>
      {filtersOpen ? (
        <section id="library-filters" aria-label="Filters" className="library-filters">
          <div>
            <h2>Source</h2>
            <div className="library-choices">
              <Button pressed={!source} onClick={() => change({ source: '' })}>All</Button>
              {sources.map(value => <Button key={value} pressed={value === source}
                onClick={() => change({ source: value === source ? '' : value })}>{value}</Button>)}
            </div>
          </div>
          <div>
            <h2>{kind === 'skill' ? 'Skill tags' : 'Tags'}</h2>
            <div className="library-choices library-tags">
              {knownTags.map(tag => <Button key={tag} pressed={tags.includes(tag)} onClick={() => toggleTag(tag)}>{tag}</Button>)}
            </div>
          </div>
          <footer className="library-choices">
            <Button variant="quiet" onClick={clear}>Clear filters</Button>
            {mine && kind === 'skill' && <Select label="Agent" hideLabel value={agent ?? ''} onSelect={value => change({ agent: value })}
              options={[{ value: '', label: 'All agents' }, ...Object.entries(agents).map(([value, label]) => ({ value, label }))]} />}
            <Button variant="primary" onClick={done}>Done</Button>
          </footer>
        </section>
      ) : (filtered || kind === 'skill') && <div className="library-choices library-chips">{chips}</div>}

      {page?.partial && <Notice tone="warning" title="Some sources are unavailable">
        {page.unavailableSources.join(', ')}
      </Notice>}
      {shared && <p role="status">Shared {shared}</p>}
      {error && <Notice tone="danger" title={error} data-error-code={WEB_ERROR.LOAD}>
        <Button onClick={reload}>Try again</Button>
      </Notice>}
      {page && !page.items.length && !loading && (
        <section className="library-empty">
          <h2>{filtered ? `No matching ${noun}s` : `No ${noun}s yet`}</h2>
          <p>{filtered ? 'Remove a filter or change your search to see more.'
            : mine ? 'Refresh the library from a paired computer.' : 'Share an entry from Mine to add it here.'}</p>
          {filtered && <Button variant="primary" onClick={clear}>Clear filters</Button>}
        </section>
      )}
      {page && page.items.length > 0 && (
        <ul className="diagrams-grid library-grid" aria-busy={loading}>
          {page.items.map(entry => {
            const mode = labels[invocationMode(entry)];
            const compare = new URLSearchParams(params);
            compare.set('tab', 'agents');
            return (
              <li key={entry.id} className="diagram-card entity-card">
                <div className="diagram-card-body">
                  <header className="manual-card-header">
                    <h2 className="diagram-card-title">
                      <Link to={`/skill-library/${encodeURIComponent(entry.id)}${search}`}>{entry.name}</Link>
                    </h2>
                    {entry.provider !== entry.name && <Badge className="library-source" tone={entry.provider === 'Mine' ? 'success' : 'info'}>
                      {entry.provider === 'Mine' && !mine ? entry.publisherName : entry.provider}
                    </Badge>}
                  </header>
                  <p className="diagram-card-meta">{cardSummary(entry)}</p>
                  {entry.repository && <p className="diagram-card-meta">{entry.repository}</p>}
                  <footer className="diagram-card-actions">
                    <span className="hub-card-open" aria-hidden="true">Open {entry.kind}</span>
                    {mine && entry.kind === 'skill' && (
                      <Link className="manual-review-link" aria-label={`${mode} · Compare agents for ${entry.name}`}
                        to={`/skill-library?${compare}`}>
                        <Badge className="library-mode" tone={mode === 'Auto' ? 'success' : mode === 'Manual' || mode === 'Varies' ? 'warning' : 'neutral'}>
                          {mode}
                        </Badge>
                      </Link>
                    )}
                    {mine && entry.scope === 'mine' && <IconButton icon="send" variant="quiet" size="xs"
                      label={`Share ${entry.name} to project`} onClick={() => setSharing(entry)} />}
                    {entry.tags.slice(0, 1).map(tag => <Badge className="library-tag" key={tag}
                      title={entry.tags.join(', ')}>{tag}</Badge>)}
                  </footer>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {page?.nextCursor && <Button busy={loading} onClick={() => setMore({ search, cursor: page.nextCursor! })}>Load more</Button>}
      {sharing && <ShareDialog entry={sharing} close={success => {
        if (success) setShared(sharing.name);
        setSharing(undefined);
      }} />}
    </>}
  </>;
}
