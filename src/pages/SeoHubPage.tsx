import { ErrorAlert } from '../components/ErrorAlert';
import { catalogMessage, userMessage, WEB_ERROR } from '../lib/errors/messages';
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { Modal } from '../components/Modal';
import { PageFiltersToolbar } from '../components/PageFiltersToolbar';
import { Select } from '../components/Select';
import { UndoToast } from '../components/UndoToast';
import { SeoIcon } from '../components/icons';
import { useRegisterBoardMobileActions } from '../context/BoardMobileShellContext';
import { fetchOrganizations } from '../lib/api/organizations';
import { fetchProjects } from '../lib/api/projects';
import { createSeoSite, deleteSeoSite, fetchProjectSeoSites } from '../lib/api/seo';
import { getProjectColor } from '../lib/color/entityColor';
import { hubCountLabel } from '../lib/ui/hubCount';
import { useDeferredDelete } from '../hooks/useDeferredDelete';
import type { Organization } from '../types/organization';
import type { Project } from '../types/project';
import type { SeoSite } from '../types/seo';

interface HubSite {
  site: SeoSite;
  org: Organization;
  project: Project;
}

export function SeoHubPage() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const searchQuery = searchParams.get('q') ?? '';
  const [organizations, setOrganizations] = useState<Organization[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [items, setItems] = useState<HubSite[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [createOrgId, setCreateOrgId] = useState('');
  const [createProjectId, setCreateProjectId] = useState('');
  const [hostname, setHostname] = useState('');
  const [createError, setCreateError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<HubSite | null>(null);
  const [deleting, setDeleting] = useState(false);
  const deleteTargetRef = useRef<HubSite | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      setError(null);
      try {
        const orgs = await fetchOrganizations();
        const projectsByOrg = await Promise.all(
          orgs.map(async (org) => {
            const orgProjects = await fetchProjects(org.id);
            return orgProjects.map((project) => ({ org, project }));
          }),
        );
        const projectEntries = projectsByOrg.flat();
        const sitesByProject = await Promise.all(
          projectEntries.map(async ({ org, project }) => {
            const sites = await fetchProjectSeoSites(org.id, project.id);
            return sites.map((site) => ({ site, org, project }));
          }),
        );
        if (!cancelled) {
          setOrganizations(orgs);
          setProjects(projectEntries.map((entry) => entry.project));
          setItems(sitesByProject.flat());
        }
      } catch (err) {
        if (!cancelled) setError(userMessage(err, WEB_ERROR.LOAD, { thing: 'SEO sites' }));
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, []);

  const createProjectOptions = useMemo(
    () =>
      createOrgId
        ? projects.filter((project) => project.organizationId === createOrgId)
        : [],
    [projects, createOrgId],
  );

  const visibleItems = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    if (!query) return items;
    return items.filter((item) => {
      const title = (item.site.title || item.site.hostname).toLowerCase();
      return title.includes(query);
    });
  }, [items, searchQuery]);

  const canCreate = organizations.length > 0 && projects.length > 0;
  const searchActive = Boolean(searchQuery.trim());

  useRegisterBoardMobileActions(
    !loading && !error && items.length > 0
      ? {
          // ponytail: FAB Filter requires BoardMobileShellActions.onCreated; hub create stays on the header button.
          onCreated: async () => undefined,
          openFilters: () => setMobileFiltersOpen(true),
        }
      : null,
  );

  const commitDelete = useCallback(async () => {
    const row = deleteTargetRef.current;
    if (!row) return;
    setDeleting(true);
    try {
      await deleteSeoSite(row.org.id, row.project.id, row.site.id);
      setItems((prev) => prev.filter((item) => item.site.id !== row.site.id));
    } catch (err) {
      setError(userMessage(err, WEB_ERROR.DELETE, { thing: 'this SEO site' }));
    } finally {
      deleteTargetRef.current = null;
      setDeleteTarget(null);
      setDeleting(false);
    }
  }, []);

  const deferredDelete = useDeferredDelete(commitDelete);

  function setSearchQuery(value: string) {
    setSearchParams(
      (current) => {
        const next = new URLSearchParams(current);
        if (value) next.set('q', value);
        else next.delete('q');
        return next;
      },
      { replace: true },
    );
  }

  function openCreate() {
    const defaultOrg = organizations.length === 1 ? organizations[0].id : '';
    const projectsForOrg = defaultOrg
      ? projects.filter((project) => project.organizationId === defaultOrg)
      : [];
    setCreateOrgId(defaultOrg);
    setCreateProjectId(projectsForOrg.length === 1 ? projectsForOrg[0].id : '');
    setHostname('');
    setCreateError(null);
    setCreateOpen(true);
  }

  async function handleCreate() {
    if (!createOrgId) {
      setCreateError(catalogMessage(WEB_ERROR.VAL_ORG));
      return;
    }
    if (!createProjectId) {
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
      const created = await createSeoSite(createOrgId, createProjectId, {
        hostname: address,
      });
      setCreateOpen(false);
      navigate(
        `/organizations/${createOrgId}/projects/${createProjectId}/seo/${created.id}`,
      );
    } catch (err) {
      setCreateError(userMessage(err, WEB_ERROR.CREATE, { thing: 'this SEO site' }));
    } finally {
      setCreating(false);
    }
  }

  function requestHubDelete(row: HubSite) {
    deleteTargetRef.current = row;
    setDeleteTarget(row);
    deferredDelete.requestDelete();
  }

  const filterPanel = (
    <>
      <label className="board-filter-field board-filter-search">
        Search
        <input
          type="search"
          value={searchQuery}
          onChange={(event) => setSearchQuery(event.target.value)}
          placeholder="Filter by title"
          aria-label="Filter SEO sites by title"
        />
      </label>
    </>
  );

  return (
    <div className="page-shell seo-hub-page hub-page">
      <header className="page-header">
        <h1>SEO</h1>
        {!loading && !error && items.length > 0 && (
          <p className="page-subtitle">{hubCountLabel(items.length, 'site')}</p>
        )}
      </header>

      {loading && <p className="status-message">Loading SEO sites...</p>}
      {error && <ErrorAlert>{error}</ErrorAlert>}

      {!loading && !error && items.length === 0 && (
        <div className="diagrams-empty">
          <span className="hub-empty-glyph" aria-hidden="true">
            <SeoIcon className="arc-icon-empty" />
          </span>
          <p className="status-message">
            {canCreate ? (
              'No SEO sites yet. Add a public site address to run an audit.'
            ) : (
              <>
                Join an organization to add a site, or{' '}
                <Link to="/organizations" className="text-link">
                  open a project
                </Link>{' '}
                you already belong to.
              </>
            )}
          </p>
          {canCreate && (
            <button type="button" className="btn btn-primary" onClick={openCreate}>
              New SEO site
            </button>
          )}
        </div>
      )}

      {!loading && !error && items.length > 0 && (
        <>
          <PageFiltersToolbar
            open={filtersOpen}
            onOpenChange={setFiltersOpen}
            activeFilterCount={searchActive ? 1 : 0}
            panel={filterPanel}
            mobileOverlayOpen={mobileFiltersOpen}
            onMobileOverlayOpenChange={setMobileFiltersOpen}
            showToggleOnMobile
          >
            {canCreate && (
              <button type="button" className="btn btn-primary" onClick={openCreate}>
                New SEO site
              </button>
            )}
          </PageFiltersToolbar>

          {visibleItems.length === 0 ? (
            <div className="diagrams-empty" role="status">
              <p className="status-message">
                No SEO sites match these filters. {visibleItems.length} of {items.length}
              </p>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setSearchQuery('')}
              >
                Clear filters
              </button>
            </div>
          ) : (
            <div className="names-session-list-wrap">
              <ul className="names-session-list">
                {visibleItems.map((item) => (
                  <li
                    key={item.site.id}
                    className="names-session-row entity-card"
                    style={{ '--entity-accent': getProjectColor(item.project) } as CSSProperties}
                  >
                    <div className="names-session-row-main">
                      <h2 className="names-session-row-title">
                        <Link
                          to={`/organizations/${item.org.id}/projects/${item.project.id}/seo/${item.site.id}`}
                        >
                          {item.site.title || item.site.hostname}
                        </Link>
                      </h2>
                      <p className="names-session-row-meta">
                        {item.site.hostname} · {item.org.name} · {item.project.name}
                        {item.site.gscConnected ? ' · Search Console connected' : ''}
                      </p>
                      <span className="hub-card-open" aria-hidden="true">
                        Open site audit
                      </span>
                    </div>
                    <div className="names-session-row-actions">
                      <button
                        type="button"
                        className="btn btn-quiet btn-sm"
                        onClick={() => requestHubDelete(item)}
                      >
                        Delete
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </>
      )}

      <Modal
        open={createOpen}
        onClose={() => (creating ? undefined : setCreateOpen(false))}
        title="New SEO site"
        titleId="new-seo-site-title"
      >
        <div className="names-create-form">
          <div className="form-field">
            <span>Organization</span>
            <Select
              aria-label="Organization"
              value={createOrgId}
              onChange={(value) => {
                setCreateOrgId(value);
                setCreateProjectId('');
              }}
              options={[
                { value: '', label: 'Select organization' },
                ...organizations.map((org) => ({ value: org.id, label: org.name })),
              ]}
            />
          </div>
          <div className="form-field">
            <span>Project</span>
            <Select
              aria-label="Project"
              value={createProjectId}
              onChange={setCreateProjectId}
              disabled={!createOrgId}
              options={[
                { value: '', label: 'Select project' },
                ...createProjectOptions.map((project) => ({
                  value: project.id,
                  label: project.name,
                })),
              ]}
            />
          </div>
          <label className="form-field">
            <span>Site address</span>
            <input
              type="text"
              value={hostname}
              onChange={(event) => setHostname(event.target.value)}
              placeholder="example.com"
              autoFocus
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault();
                  void handleCreate();
                }
              }}
            />
          </label>
          {createError && <ErrorAlert>{createError}</ErrorAlert>}
          <div className="hub-actions">
            <button
              type="button"
              className="btn btn-primary"
              disabled={creating}
              onClick={() => void handleCreate()}
            >
              {creating ? 'Creating...' : 'Create'}
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              disabled={creating}
              onClick={() => setCreateOpen(false)}
            >
              Cancel
            </button>
          </div>
        </div>
      </Modal>

      <ConfirmDialog
        open={deferredDelete.confirmOpen}
        title="Delete SEO site"
        description={`Delete "${deleteTarget?.site.hostname ?? 'this site'}"? This cannot be undone.`}
        confirmLabel="Delete"
        variant="danger"
        loading={deleting}
        onConfirm={() => void deferredDelete.confirm()}
        onCancel={() => {
          deferredDelete.cancel();
          deleteTargetRef.current = null;
          setDeleteTarget(null);
        }}
      />

      <UndoToast
        open={deferredDelete.toastOpen}
        message="SEO site deleted"
        onUndo={() => {
          deferredDelete.undo();
          deleteTargetRef.current = null;
          setDeleteTarget(null);
        }}
        onDismiss={() => {
          void deferredDelete.dismiss();
        }}
      />
    </div>
  );
}
