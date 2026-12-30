import { useEffect, useState, type CSSProperties } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Badge, Button, EmptyState, Field, IconButton, Notice, Select } from 'arc-frontend/react';
import { PageFiltersToolbar } from '../components/PageFiltersToolbar';
import { SHELL_MOBILE_QUERY, useMediaQuery } from '../hooks/useMediaQuery';
import { ApiError } from '../lib/api/client';
import { contents, type Chapter } from '../lib/api/documentation';
import { fetchOrganizations } from '../lib/api/organizations';
import { fetchProductMaps } from '../lib/api/product';
import { fetchProjects } from '../lib/api/projects';
import { getProjectColor } from '../lib/color/entityColor';
import { distinctProjectCount, hubCountLabel } from '../lib/ui/hubCount';
import { userMessage, WEB_ERROR } from '../lib/errors/messages';
import type { Organization } from '../types/organization';
import type { ProductMapSummary } from '../types/product';
import type { Project } from '../types/project';

interface HubProduct {
  org: Organization;
  project: Project;
  map: ProductMapSummary;
  manual?: ReturnType<typeof summarizeManual>;
}

function summarizeManual(chapters: Chapter[], revision: number) {
  const total = chapters.length;
  const approved = chapters.filter(chapter => chapter.status === 'approved').length;
  const needsReview = total - approved;
  const locales = [...new Set(chapters.map(chapter => chapter.locale))]
    .map(locale => locale.length === 2 ? locale.toUpperCase() : locale).join(', ');
  return {
    total, approved, needsReview, locales, revision,
    detail: total ? `${approved}/${total} approved · ${locales} · Rev ${revision}` : 'No chapters drafted yet',
    badgeTone: !total ? 'neutral' : needsReview ? 'warning' : 'success',
    badgeLabel: !total ? 'Not drafted' : needsReview ? `${needsReview} needs review` : 'PDF ready',
  } as const;
}

async function manualSummary(projectId: string, mapId: string) {
  try {
    const { chapters, revision } = await contents(projectId, mapId);
    return summarizeManual(chapters, revision);
  } catch (err) {
    if (err instanceof ApiError && (err.status === 403 || err.status === 404)) {
      return summarizeManual([], 0);
    }
    console.warn('Could not load manual progress', projectId, mapId, err);
    return undefined;
  }
}

/** One card per Product map; with :projectId in the route, only that project's maps. */
export function ProductHubPage({ documentation = false }: { documentation?: boolean }) {
  const { projectId: onlyProjectId } = useParams();
  const mobile = useMediaQuery(SHELL_MOBILE_QUERY);
  const [items, setItems] = useState<HubProduct[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [orgFilter, setOrgFilter] = useState('');
  const [projectFilter, setProjectFilter] = useState('');

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      setError(null);
      try {
        const orgs = await fetchOrganizations();
        const entries = (
          await Promise.all(
            orgs.map(async (org) =>
              (await fetchProjects(org.id)).map((project) => ({ org, project })),
            ),
          )
        )
          .flat()
          .filter(({ project }) => !onlyProjectId || project.id === onlyProjectId);
        const found = await Promise.all(
          entries.map(async ({ org, project }) => {
            try {
              const maps = await fetchProductMaps(org.id, project.id);
              // ponytail: One index request per manual. Use a batch summary endpoint for large hubs.
              return Promise.all(maps.map(async (map) => ({
                org, project, map,
                manual: documentation ? await manualSummary(project.id, map.id) : undefined,
              })));
            } catch (err) {
              // A project the reader cannot open is left out, not shown as an error.
              if (err instanceof ApiError && (err.status === 403 || err.status === 404)) return [];
              throw err;
            }
          }),
        );
        if (!cancelled) {
          setItems(
            found
              .flat()
              .sort(
                (a, b) =>
                  a.project.name.localeCompare(b.project.name) || a.map.name.localeCompare(b.map.name),
              ),
          );
        }
      } catch (err) {
        if (!cancelled) setError(userMessage(err, WEB_ERROR.LOAD, { thing: documentation ? 'manuals' : 'Product maps' }));
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [onlyProjectId, documentation]);

  const query = search.trim().toLowerCase();
  const activeFilterCount = [query, orgFilter, projectFilter].filter(Boolean).length;
  const manuals = documentation ? items : [];
  const orgs = new Map(manuals.map(({ org }) => [org.id, org.name]));
  const scoped = orgFilter ? manuals.filter(({ org }) => org.id === orgFilter) : manuals;
  const projects = new Map(scoped.map(({ project }) => [project.id, project.name]));
  const visibleItems = documentation ? scoped.filter(({ project, map }) =>
    (!projectFilter || projectFilter === project.id) && map.name.toLowerCase().includes(query),
  ) : items;

  return (
    <div className="page-shell diagrams-hub-page hub-page">
      <header className="page-header">
        <h1>{documentation ? 'Documentation' : 'Product'}</h1>
        {!loading && !error && items.length > 0 && (
          <p className="page-subtitle">
            {hubCountLabel(items.length, documentation ? 'manual' : 'map', distinctProjectCount(items))}
            {documentation && <span className="manual-hub-hint"> · Review drafts and export private PDFs</span>}
          </p>
        )}
      </header>

      {loading && <p className="status-message">{documentation ? 'Loading manuals...' : 'Loading Product maps...'}</p>}
      {error && <Notice tone="danger" title={error} data-error-code={WEB_ERROR.LOAD} />}

      {!loading && !error && items.length === 0 && (
        <EmptyState
          icon={documentation ? 'document' : 'product'}
          title={documentation ? 'No manuals yet.' : 'No Product maps yet.'}
          body={documentation ? 'Ask an agent to draft a manual for your product.' : 'Ask an agent to map a product with the arc-todo-product skill.'}
        />
      )}

      {documentation && !loading && !error && items.length > 0 && (
        <PageFiltersToolbar
          open={filtersOpen}
          onOpenChange={setFiltersOpen}
          mobileOverlayOpen={mobileFiltersOpen}
          onMobileOverlayOpenChange={setMobileFiltersOpen}
          activeFilterCount={activeFilterCount}
          panel={<>
            <Field
              className="board-filter-field board-filter-search"
              label="Search"
              type="search"
              value={search}
              onChange={event => setSearch(event.target.value)}
              placeholder="Filter by manual title"
            />
            <Select
              className="board-filter-field"
              label="Organization"
              value={orgFilter}
              onSelect={value => { setOrgFilter(value); setProjectFilter(''); }}
              options={[
                { value: '', label: 'All organizations' },
                ...Array.from(orgs, ([value, label]) => ({ value, label })),
              ]}
            />
            <Select
              className="board-filter-field"
              label="Project"
              value={projectFilter}
              onSelect={setProjectFilter}
              options={[
                { value: '', label: 'All projects' },
                ...Array.from(projects, ([value, label]) => ({ value, label })),
              ]}
            />
          </>}
        >
          {mobile && (
            <IconButton
              className="manual-mobile-filter"
              icon="filter"
              label="Filters"
              aria-haspopup="dialog"
              aria-expanded={mobileFiltersOpen}
              pressed={activeFilterCount > 0}
              onClick={() => setMobileFiltersOpen(true)}
            />
          )}
        </PageFiltersToolbar>
      )}

      {!loading && !error && items.length > 0 && !visibleItems.length && (
        <div className="diagrams-empty" role="status">
          <p className="status-message">No manuals match these filters.</p>
          <Button onClick={() => { setSearch(''); setOrgFilter(''); setProjectFilter(''); }}>
            Clear filters
          </Button>
        </div>
      )}

      {!loading && !error && visibleItems.length > 0 && (
        <ul className="diagrams-grid">
          {visibleItems.map(({ org, project, map, manual }) => {
            const accent = getProjectColor(project);
            const path = `/organizations/${org.id}/projects/${project.id}/${documentation ? 'documentation' : 'product'}/${map.id}`;
            const title = <h2 className="diagram-card-title"><Link to={path}>{map.name}</Link></h2>;
            const badge = <Badge tone={manual?.badgeTone ?? 'neutral'}>{manual?.badgeLabel ?? 'Status unavailable'}</Badge>;
            return (
              <li
                key={`${project.id}/${map.id}`}
                className="diagram-card entity-card"
                style={{ '--entity-accent': accent } as CSSProperties}
              >
                <div className="diagram-card-body">
                  {documentation ? (
                    <header className="manual-card-header">
                      {title}
                      {manual?.needsReview ? (
                        <Link className="manual-review-link" to={`${path}?filter=needs-review`}>{badge}</Link>
                      ) : badge}
                    </header>
                  ) : title}
                  <p className="diagram-card-meta">
                    {org.name} · {documentation
                      ? manual?.detail ?? 'Open the manual to check progress'
                      : `${project.name} · Revision ${map.revision}`}
                  </p>
                  <span className="hub-card-open" aria-hidden="true">
                    {documentation ? 'Open manual' : 'Open map'}
                  </span>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
