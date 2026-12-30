import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { Link, Navigate, useLocation, useNavigationType, useParams, useSearchParams } from 'react-router-dom';
import { Button, Dialog, EmptyState, Field, Notice } from 'arc-frontend/react';
import { WorkspaceEyebrow } from '../components/WorkspaceChrome';
import { verificationEnabled } from '../lib/verification';
import { ProductTour } from '../components/product/ProductTour';
import { getStoredUser } from '../lib/auth/tokenStorage';
import { FeatureDetail } from '../components/product/FeatureDetail';
import { ProductList, ProductMap, pathOf } from '../components/product/ProductMap';
import { ReferenceDialog, type GlossaryEntry } from '../components/product/ProductReference';
import { useWorkspace } from '../context/WorkspaceContext';
import { useDocumentChrome } from '../hooks/useDocumentChrome';
import { ApiError } from '../lib/api/client';
import { fetchProductBodies, fetchProductIndex, searchProduct } from '../lib/api/product';
import { projectTasksHref } from '../lib/board/boardShellPath';
import { getProjectColor } from '../lib/color/entityColor';
import { catalogMessage, userMessage, WEB_ERROR } from '../lib/errors/messages';
import type { ProductBody, ProductIndexItem } from '../types/product';

const FORBIDDEN_CODE = 'ERR-ARC-ACL-02';
const NAV_KEY = 'arc-todo:product-nav:';

type CachedBody = { hash: string; body: ProductBody };

/** Where the reader was on an entry, so Back lands on the same place. */
function rememberPlace(locationKey: string, focusId: string | null) {
  try {
    sessionStorage.setItem(
      NAV_KEY + locationKey,
      JSON.stringify({ scrollY: window.scrollY, focusId }),
    );
  } catch {
    // Storage full or blocked: Back still works, only scroll and focus are lost.
  }
}

function readPlace(locationKey: string): { scrollY: number; focusId: string | null } | null {
  try {
    const raw = sessionStorage.getItem(NAV_KEY + locationKey);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function ProjectProductPage() {
  const { orgId, projectId, mapId } = useParams();
  const location = useLocation();
  const navigationType = useNavigationType();
  const [searchParams, setSearchParams] = useSearchParams();
  const { currentProject } = useWorkspace();
  useDocumentChrome('Product');

  const view = searchParams.get('view') === 'list' ? 'list' : 'map';
  const query = searchParams.get('q') ?? '';
  const selectedId = searchParams.get('id');
  const selectedCase = searchParams.get('case');

  const [records, setRecords] = useState<ProductIndexItem[]>([]);
  const [revision, setRevision] = useState(0);
  const [mapName, setMapName] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [forbidden, setForbidden] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const [bodies, setBodies] = useState<Record<string, CachedBody>>({});
  const [bodyErrors, setBodyErrors] = useState<Set<string>>(new Set());
  const [matchIds, setMatchIds] = useState<string[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [refStack, setRefStack] = useState<string[]>([]);
  const [extendOpen, setExtendOpen] = useState(false);
  const [extendText, setExtendText] = useState('');
  const [copied, setCopied] = useState(false);
  const headingRef = useRef<HTMLHeadingElement>(null);
  /** Bumps on every project switch; late responses from older projects are dropped. */
  const scopeRef = useRef(0);

  const byId = useMemo(() => new Map(records.map((r) => [r.id, r])), [records]);
  const selected = selectedId ? byId.get(selectedId) : undefined;
  const accent = currentProject ? getProjectColor(currentProject) : undefined;

  useEffect(() => {
    if (!orgId || !projectId || !mapId) return;
    const scope = ++scopeRef.current;
    const controller = new AbortController();
    setLoading(true);
    setError(null);
    setForbidden(false);
    fetchProductIndex(orgId, projectId, mapId, controller.signal)
      .then((data) => {
        if (scope !== scopeRef.current) return;
        setRevision(data.revision);
        setRecords(data.items);
        setMapName(data.name);
        // Keep cached bodies only while their record is unchanged.
        const hashes = new Map(data.items.map((item) => [item.id, item.hash]));
        setBodies((prev) =>
          Object.fromEntries(Object.entries(prev).filter(([id, c]) => hashes.get(id) === c.hash)),
        );
      })
      .catch((err) => {
        if (scope !== scopeRef.current || controller.signal.aborted) return;
        if (err instanceof ApiError && (err.status === 403 || err.status === 404)) {
          setForbidden(true);
        } else {
          setError(userMessage(err, WEB_ERROR.LOAD, { thing: 'the Product map' }));
        }
      })
      .finally(() => {
        if (scope === scopeRef.current) setLoading(false);
      });
    return () => controller.abort();
  }, [orgId, projectId, mapId, reloadKey]);

  // A different map starts empty: nothing from the previous one stays on screen.
  useEffect(() => {
    setRecords([]);
    setMapName(null);
    setBodies({});
    setBodyErrors(new Set());
    setMatchIds(null);
    setRefStack([]);
  }, [orgId, projectId, mapId]);

  useEffect(() => {
    const q = query.trim();
    if (!orgId || !projectId || !mapId || !q) {
      setMatchIds(null);
      setSearching(false);
      setSearchError(null);
      return;
    }
    const scope = scopeRef.current;
    const controller = new AbortController();
    setSearching(true);
    const timer = window.setTimeout(() => {
      searchProduct(orgId, projectId, mapId, q, controller.signal)
        .then((ids) => {
          if (scope !== scopeRef.current) return;
          setMatchIds(ids);
          setSearchError(null);
        })
        .catch((err) => {
          if (controller.signal.aborted || scope !== scopeRef.current) return;
          setSearchError(userMessage(err, WEB_ERROR.LOAD, { thing: 'search results' }));
        })
        .finally(() => {
          if (!controller.signal.aborted) setSearching(false);
        });
    }, 250);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [orgId, projectId, mapId, query]);

  const loadBodies = useCallback(
    async (ids: string[]) => {
      if (!orgId || !projectId || !mapId) return;
      const missing = ids.filter((id) => {
        const item = byId.get(id);
        return item && bodies[id]?.hash !== item.hash;
      });
      if (missing.length === 0) return;
      const scope = scopeRef.current;
      try {
        const loaded = await fetchProductBodies(orgId, projectId, mapId, missing);
        if (scope !== scopeRef.current) return;
        setBodies((prev) => {
          const next = { ...prev };
          for (const [id, body] of Object.entries(loaded)) {
            const item = byId.get(id);
            if (item) next[id] = { hash: item.hash, body };
          }
          return next;
        });
        setBodyErrors((prev) => {
          const next = new Set(prev);
          missing.forEach((id) => next.delete(id));
          return next;
        });
      } catch {
        if (scope !== scopeRef.current) return;
        setBodyErrors((prev) => new Set([...prev, ...missing]));
      }
    },
    [orgId, projectId, mapId, byId, bodies],
  );

  const glossaryIds = useMemo(
    () =>
      selected
        ? selected.links
            .filter((l) => l.type === 'glossary' && byId.get(l.to)?.kind === 'glossary')
            .map((l) => l.to)
        : [],
    [selected, byId],
  );
  const selectedBody = selected ? bodies[selected.id]?.body : undefined;
  const imageId = selectedBody?.image_id;

  useEffect(() => {
    if (selected) void loadBodies([selected.id, ...glossaryIds]);
    // Body fetch follows the selection and the index, not the cache it fills.
  }, [selected, glossaryIds]);

  useEffect(() => {
    if (imageId && byId.has(imageId)) void loadBodies([imageId]);
  }, [imageId, byId]);

  const glossary: GlossaryEntry[] = glossaryIds
    .map((id) => bodies[id]?.body)
    .filter((b): b is ProductBody => Boolean(b?.term && b.definition))
    .map((b) => ({ term: b.term!, definition: b.definition! }));

  // Back restores scroll and the control the reader used; a new record moves focus to its title.
  useLayoutEffect(() => {
    if (loading) return;
    if (navigationType === 'POP') {
      const place = readPlace(location.key);
      if (!place) return;
      window.scrollTo(0, place.scrollY);
      if (place.focusId) {
        document
          .querySelector<HTMLElement>(`[data-record-id="${CSS.escape(place.focusId)}"]`)
          ?.focus({ preventScroll: true });
      }
    } else if (navigationType === 'PUSH' && selected) {
      headingRef.current?.focus({ preventScroll: true });
      window.scrollTo(0, 0);
    }
    // Only a location change should move focus.
  }, [location.key, loading]);

  /** push adds a history entry; returnFocusId names the control Back should focus again. */
  function updateParams(
    changes: Record<string, string | null>,
    push: boolean,
    returnFocusId: string | null = null,
  ) {
    const next = new URLSearchParams(searchParams);
    for (const [key, value] of Object.entries(changes)) {
      if (value) next.set(key, value);
      else next.delete(key);
    }
    if (push) rememberPlace(location.key, returnFocusId);
    setSearchParams(next, { replace: !push });
  }

  const openRecord = (id: string) => {
    setRefStack([]);
    // Search stays on the previous entry, so Back returns to the results.
    updateParams({ id, case: null, q: null }, true, id);
  };
  const openReference = (id: string) => {
    void loadBodies([id]);
    setRefStack((stack) => [...stack, id]);
  };

  if (!orgId || !projectId || !mapId) {
    return <Navigate to="/organizations" replace />;
  }

  if (forbidden) {
    return (
      <div className="page-shell">
        <header className="page-header">
          <h1>Product</h1>
          <Notice tone="danger" title={catalogMessage(FORBIDDEN_CODE)} data-error-code={FORBIDDEN_CODE} />
          <div className="page-links">
            <Link to="/organizations" className="text-link">
              Back to organizations
            </Link>
          </div>
        </header>
      </div>
    );
  }

  const reader = verificationEnabled() && getStoredUser()?.id;
  const projectLabel = currentProject?.acronym || currentProject?.name || 'this project';
  const extendPrompt = `Use the arc-todo-product skill to extend the Product map "${mapId}" of project ${projectLabel}${
    selected ? ` under "${selected.title}" (${selected.id})` : ''
  }: ${extendText.trim() || '<what should readers understand?>'}`;
  const path = selected ? pathOf(byId, selected.id) : [];
  const searchActive = Boolean(query.trim());
  const visibleMatches = (matchIds ?? [])
    .map((id) => byId.get(id))
    .filter((item): item is ProductIndexItem => Boolean(item));

  async function copyPrompt() {
    try {
      await navigator.clipboard.writeText(extendPrompt);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }

  return (
    <div
      className="page-shell product-page"
      style={accent ? ({ '--entity-accent': accent } as CSSProperties) : undefined}
    >
      <header className="page-header">
        <WorkspaceEyebrow />
        <h1>{mapName ?? mapId}</h1>
        <div className="page-links">
          <Link to={`/organizations/${orgId}/projects/${projectId}/product`} className="text-link">
            All {currentProject?.name ?? 'project'} maps
          </Link>
          <Link to={projectTasksHref(orgId, projectId)} className="text-link">
            Back to board
          </Link>
        </div>
      </header>

      <div className="product-toolbar">
        <nav className="product-trail" aria-label="Product path">
          {selected ? (
            <>
              <Button
                variant="link"
                size="sm"
                onClick={() => updateParams({ id: null, case: null }, true)}
              >
                Product
              </Button>
              {path.slice(0, -1).map((step) => (
                <span key={step.id} className="product-trail-step">
                  <span aria-hidden="true">/</span>
                  <Button variant="link" size="sm" onClick={() => openRecord(step.id)}>
                    {step.title}
                  </Button>
                </span>
              ))}
              <span className="product-trail-step">
                <span aria-hidden="true">/</span>
                <span aria-current="page">{selected.title}</span>
              </span>
            </>
          ) : (
            <span aria-current="page">Product</span>
          )}
        </nav>
        <Field
          label="Search"
          className="board-filter-field board-filter-search product-search"
          type="search"
          value={query}
          onChange={(event) => updateParams({ q: event.target.value || null }, false)}
          placeholder="Features, rules, terms, limits"
        />
        <div className="product-view-toggle" role="group" aria-label="Layout">
          {(['map', 'list'] as const).map((value) => (
            <Button
              key={value}
              size="sm"
              aria-pressed={view === value}
              onClick={() => updateParams({ view: value === 'map' ? null : value, id: null }, true)}
            >
              {value === 'map' ? 'Map' : 'List'}
            </Button>
          ))}
        </div>
        <Button size="sm" onClick={() => setExtendOpen(true)}>
          Extend map
        </Button>
      </div>

      {reader && !loading && !error && revision > 0 && !selectedId && !searchActive &&
        currentProject?.id === projectId && currentProject.organizationId === orgId &&
        currentProject.acronym?.trim() && currentProject.acronym.trim().toLowerCase() !== 'arj' && (
          <ProductTour key={JSON.stringify([reader, projectId, mapId, revision])}
            user={reader} org={orgId} project={projectId} map={mapId} revision={revision} records={records} />
        )}

      {loading && records.length === 0 ? (
        <p className="status-message" aria-busy="true">
          Loading Product...
        </p>
      ) : null}

      {error ? (
        <Notice
          tone="danger"
          title={error}
          actions={
            <Button size="sm" onClick={() => setReloadKey((k) => k + 1)}>
              Try again
            </Button>
          }
        />
      ) : null}

      <div className="product-stage" aria-busy={loading}>
        {!loading && !error && records.length === 0 ? (
          <EmptyState
            icon="product"
            title="No Product map yet"
            level={2}
            body="Describe what readers should understand, then run the prompt with the arc-todo-product skill."
            action={
              <Button variant="primary" onClick={() => setExtendOpen(true)}>
                Extend map
              </Button>
            }
          />
        ) : null}

        {searchActive && records.length > 0 ? (
          <section className="product-view" aria-label="Search results" key={`search-${query}`}>
            <p className="status-message" role="status">
              {searching
                ? 'Searching...'
                : searchError
                  ? searchError
                  : visibleMatches.length === 0
                    ? 'No matches.'
                    : `${visibleMatches.length} match${visibleMatches.length === 1 ? '' : 'es'}.`}
            </p>
            {!searching && visibleMatches.length > 0 ? (
              <ProductList items={visibleMatches} byId={byId} onOpen={openRecord} />
            ) : null}
            {!searching && visibleMatches.length === 0 ? (
              <Button size="sm" onClick={() => updateParams({ q: null }, false)}>
                Clear search
              </Button>
            ) : null}
          </section>
        ) : null}

        {!searchActive && selected ? (
          <div className="product-view" key={`record-${selected.id}`}>
            <FeatureDetail
              ref={headingRef}
              record={selected}
              body={selectedBody}
              bodyError={bodyErrors.has(selected.id)}
              image={imageId ? bodies[imageId]?.body : undefined}
              glossary={glossary}
              records={records}
              byId={byId}
              selectedCase={selectedCase}
              onSelectCase={(id) => updateParams({ case: id }, false)}
              onOpen={openRecord}
              onOpenReference={openReference}
              onRetryBody={() => void loadBodies([selected.id])}
            />
          </div>
        ) : null}

        {!searchActive && !selected && selectedId && records.length > 0 ? (
          <Notice
            tone="warning"
            role="alert"
            title="This part of the map is no longer in the Product."
            actions={
              <Button size="sm" onClick={() => updateParams({ id: null }, true)}>
                Show the map
              </Button>
            }
          />
        ) : null}

        {!searchActive && !selectedId && records.length > 0 ? (
          <div className="product-view" key={`view-${view}`}>
            {view === 'map' ? (
              <ProductMap records={records} byId={byId} onOpen={openRecord} />
            ) : (
              <ProductList items={records} byId={byId} onOpen={openRecord} />
            )}
          </div>
        ) : null}
      </div>

      <ReferenceDialog
        stack={refStack}
        records={byId}
        bodies={Object.fromEntries(Object.entries(bodies).map(([id, c]) => [id, c.body]))}
        accentColor={accent}
        onOpen={openReference}
        onBack={() => setRefStack((stack) => stack.slice(0, -1))}
        onClose={() => setRefStack([])}
        onNavigate={openRecord}
      />

      <Dialog
        open={extendOpen}
        onClose={() => setExtendOpen(false)}
        title="Extend map"
        accentColor={accent}
      >
        <div className="names-create-form">
          <Field
            label="What should readers understand?"
            as="textarea"
            value={extendText}
            onChange={(event) => setExtendText(event.target.value)}
            rows={3}
            data-autofocus
          />
          <Field
            label="Prompt for your agent"
            as="textarea"
            value={extendPrompt} readOnly rows={4}
          />
          {copied ? (
            <p className="status-message" role="status">
              Copied
            </p>
          ) : null}
          <div className="hub-actions">
            <Button variant="primary" onClick={() => void copyPrompt()}>
              Copy prompt
            </Button>
            <Button
              onClick={() => {
                setExtendOpen(false);
                setReloadKey((k) => k + 1);
              }}
            >
              Refresh map
            </Button>
          </div>
        </div>
      </Dialog>
    </div>
  );
}
