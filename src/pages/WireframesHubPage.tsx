import { userMessage, catalogMessage, WEB_ERROR } from '../lib/errors/messages';
import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Button,
  ConfirmDialog,
  Dialog,
  Field,
  Icon,
  Notice,
  Select,
  Toast,
} from 'arc-frontend/react';
import { PageFiltersToolbar } from '../components/PageFiltersToolbar';
import { WireframeCardPreview } from '../components/WireframeCardPreview';
import { WireframeMarkupBlock } from '../components/WireframeMarkupBlock';
import { useRegisterBoardMobileActions } from '../context/BoardMobileShellContext';
import { useDeferredDelete } from '../hooks/useDeferredDelete';
import { getProjectColor } from '../lib/color/entityColor';
import { distinctProjectCount, hubCountLabel } from '../lib/ui/hubCount';
import { fetchProjectDiagrams } from '../lib/api/diagrams';
import {
  createProjectWireframe,
  deleteProjectWireframe,
  fetchProjectWireframes,
  updateProjectWireframe,
} from '../lib/api/wireframes';
import { fetchOrganizations } from '../lib/api/organizations';
import { fetchProjects } from '../lib/api/projects';
import type { ProjectDiagramSummary } from '../types/diagram';
import type { ProjectWireframeSummary } from '../types/wireframe';
import type { Organization } from '../types/organization';
import type { Project } from '../types/project';
import { focusAfterDelete } from '../lib/ui/focusAfterDelete';

interface HubWireframe {
  wireframe: ProjectWireframeSummary;
  org: Organization;
  project: Project;
  diagrams: ProjectDiagramSummary[];
}

type WireframeSort = 'updated_desc' | 'updated_asc' | 'title_asc' | 'title_desc';

const SORT_OPTIONS: { value: WireframeSort; label: string }[] = [
  { value: 'updated_desc', label: 'Recently updated' },
  { value: 'updated_asc', label: 'Least recently updated' },
  { value: 'title_asc', label: 'Title (A-Z)' },
  { value: 'title_desc', label: 'Title (Z-A)' },
];

function sortHubWireframes(
  items: HubWireframe[],
  sort: WireframeSort,
): HubWireframe[] {
  const sorted = [...items];
  sorted.sort((a, b) => {
    switch (sort) {
      case 'title_asc':
        return a.wireframe.title.localeCompare(b.wireframe.title, undefined, {
          sensitivity: 'base',
        });
      case 'title_desc':
        return b.wireframe.title.localeCompare(a.wireframe.title, undefined, {
          sensitivity: 'base',
        });
      case 'updated_asc':
        return (
          Date.parse(a.wireframe.updatedAt) - Date.parse(b.wireframe.updatedAt)
        );
      case 'updated_desc':
      default:
        return (
          Date.parse(b.wireframe.updatedAt) - Date.parse(a.wireframe.updatedAt)
        );
    }
  });
  return sorted;
}

function formatUpdatedAt(value: string): string {
  try {
    return new Date(value).toLocaleString();
  } catch {
    return value;
  }
}

export function WireframesHubPage() {
  const navigate = useNavigate();
  const [organizations, setOrganizations] = useState<Organization[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [items, setItems] = useState<HubWireframe[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [errorCode, setErrorCode] = useState<string | undefined>();
  const [orgFilter, setOrgFilter] = useState('');
  const [projectFilter, setProjectFilter] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [sort, setSort] = useState<WireframeSort>('updated_desc');
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [mobileOverlayOpen, setMobileOverlayOpen] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [createOrgId, setCreateOrgId] = useState('');
  const [createProjectId, setCreateProjectId] = useState('');
  const [newTitle, setNewTitle] = useState('');
  const [createError, setCreateError] = useState<string | null>(null);
  const [createErrorCode, setCreateErrorCode] = useState<string | undefined>();
  const [creating, setCreating] = useState(false);
  const [renameTarget, setRenameTarget] = useState<HubWireframe | null>(null);
  const [renameTitle, setRenameTitle] = useState('');
  const [renameError, setRenameError] = useState<string | null>(null);
  const [renameErrorCode, setRenameErrorCode] = useState<string | undefined>();
  const [renaming, setRenaming] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<HubWireframe | null>(null);
  const [deleting, setDeleting] = useState(false);
  const deleteTargetRef = useRef<HubWireframe | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function load() {
      setLoading(true);
      setError(null);
      setErrorCode(undefined);
      try {
        const orgs = await fetchOrganizations();
        const projectsByOrg = await Promise.all(
          orgs.map(async (org) => {
            const orgProjects = await fetchProjects(org.id);
            return orgProjects.map((project) => ({ org, project }));
          }),
        );
        const projectEntries = projectsByOrg.flat();
        const wireframesByProject = await Promise.all(
          projectEntries.map(async ({ org, project }) => {
            const [wireframes, diagrams] = await Promise.all([
              fetchProjectWireframes(org.id, project.id),
              fetchProjectDiagrams(org.id, project.id),
            ]);
            return wireframes.map((wireframe) => ({
              wireframe,
              org,
              project,
              diagrams: diagrams.filter(
                (diagram) => diagram.wireframeId === wireframe.id,
              ),
            }));
          }),
        );
        if (!cancelled) {
          setOrganizations(orgs);
          setProjects(projectEntries.map((entry) => entry.project));
          setItems(wireframesByProject.flat());
        }
      } catch (err) {
        if (!cancelled) {
          setError(userMessage(err, WEB_ERROR.LOAD, { thing: 'wireframes' }));
          setErrorCode(WEB_ERROR.LOAD);
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    void load();
    return () => {
      cancelled = true;
    };
  }, []);

  const projectOptions = useMemo(
    () =>
      orgFilter
        ? projects.filter((project) => project.organizationId === orgFilter)
        : projects,
    [projects, orgFilter],
  );

  const createProjectOptions = useMemo(
    () =>
      createOrgId
        ? projects.filter((project) => project.organizationId === createOrgId)
        : [],
    [projects, createOrgId],
  );

  const visibleItems = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    const filtered = items.filter(({ wireframe, org, project }) => {
      if (orgFilter && org.id !== orgFilter) return false;
      if (projectFilter && project.id !== projectFilter) return false;
      if (query && !wireframe.title.toLowerCase().includes(query)) return false;
      return true;
    });
    return sortHubWireframes(filtered, sort);
  }, [items, orgFilter, projectFilter, searchQuery, sort]);

  const canCreate = organizations.length > 0 && projects.length > 0;

  const activeFilterCount =
    Number(Boolean(searchQuery.trim())) +
    Number(Boolean(orgFilter)) +
    Number(Boolean(projectFilter)) +
    Number(sort !== 'updated_desc');

  useRegisterBoardMobileActions({
    onCreated: async () => undefined,
    openFilters: () => setMobileOverlayOpen(true),
  });

  const wireframeDelete = useDeferredDelete(async () => {
    const target = deleteTargetRef.current;
    if (!target) return;
    setDeleting(true);
    try {
      await deleteProjectWireframe(
        target.org.id,
        target.project.id,
        target.wireframe.id,
      );
      setItems((prev) =>
        prev.filter((item) => item.wireframe.id !== target.wireframe.id),
      );
      deleteTargetRef.current = null;
    } catch (err) {
      setError(userMessage(err, WEB_ERROR.DELETE, { thing: 'this wireframe' }));
      setErrorCode(WEB_ERROR.DELETE);
      deleteTargetRef.current = null;
    } finally {
      setDeleting(false);
    }
  });

  function handleOrgFilterChange(value: string) {
    setOrgFilter(value);
    setProjectFilter('');
  }

  function openCreate() {
    const defaultOrg =
      orgFilter || (organizations.length === 1 ? organizations[0].id : '');
    const projectsForOrg = defaultOrg
      ? projects.filter((project) => project.organizationId === defaultOrg)
      : [];
    const defaultProject =
      projectFilter &&
      projectsForOrg.some((project) => project.id === projectFilter)
        ? projectFilter
        : projectsForOrg.length === 1
          ? projectsForOrg[0].id
          : '';
    setCreateOrgId(defaultOrg);
    setCreateProjectId(defaultProject);
    setNewTitle('');
    setCreateError(null);
    setCreateErrorCode(undefined);
    setCreateOpen(true);
  }

  function handleCreateOrgChange(value: string) {
    setCreateOrgId(value);
    setCreateProjectId('');
  }

  async function handleCreate() {
    const title = newTitle.trim();
    if (!createOrgId) {
      setCreateError(catalogMessage(WEB_ERROR.VAL_ORG));
      setCreateErrorCode(WEB_ERROR.VAL_ORG);
      return;
    }
    if (!createProjectId) {
      setCreateError(catalogMessage(WEB_ERROR.VAL_PROJECT));
      setCreateErrorCode(WEB_ERROR.VAL_PROJECT);
      return;
    }
    if (!title) {
      setCreateError(catalogMessage(WEB_ERROR.VAL_WIREFRAME));
      setCreateErrorCode(WEB_ERROR.VAL_WIREFRAME);
      return;
    }

    setCreating(true);
    setCreateError(null);
    setCreateErrorCode(undefined);
    try {
      const created = await createProjectWireframe(
        createOrgId,
        createProjectId,
        { title },
      );
      setCreateOpen(false);
      setNewTitle('');
      navigate(
        `/organizations/${createOrgId}/projects/${createProjectId}/wireframes/${created.id}`,
      );
    } catch (err) {
      setCreateError(userMessage(err, WEB_ERROR.CREATE, { thing: 'this wireframe' }));
      setCreateErrorCode(WEB_ERROR.CREATE);
    } finally {
      setCreating(false);
    }
  }

  async function handleRename() {
    if (!renameTarget) return;
    const title = renameTitle.trim();
    if (!title) {
      setRenameError(catalogMessage(WEB_ERROR.VAL_WIREFRAME));
      setRenameErrorCode(WEB_ERROR.VAL_WIREFRAME);
      return;
    }

    setRenaming(true);
    setRenameError(null);
    setRenameErrorCode(undefined);
    try {
      const updated = await updateProjectWireframe(
        renameTarget.org.id,
        renameTarget.project.id,
        renameTarget.wireframe.id,
        { title },
      );
      setItems((prev) =>
        prev.map((item) =>
          item.wireframe.id === updated.id
            ? {
                ...item,
                wireframe: {
                  ...item.wireframe,
                  title: updated.title,
                  updatedAt: updated.updatedAt,
                },
              }
            : item,
        ),
      );
      setRenameTarget(null);
      setRenameTitle('');
    } catch (err) {
      setRenameError(userMessage(err, WEB_ERROR.RENAME, { thing: 'this wireframe' }));
      setRenameErrorCode(WEB_ERROR.RENAME);
    } finally {
      setRenaming(false);
    }
  }

  function requestWireframeDelete(item: HubWireframe) {
    deleteTargetRef.current = item;
    setDeleteTarget(item);
    wireframeDelete.requestDelete();
  }

  return (
    <div className="page-shell diagrams-hub-page hub-page">
      <header className="page-header">
        <h1>Wireframes</h1>
        {!loading && !error && items.length > 0 && (
          <p className="page-subtitle">
            {hubCountLabel(items.length, 'wireframe', distinctProjectCount(items))}
          </p>
        )}
      </header>

      {loading && <p className="status-message">Loading wireframes...</p>}
      {error && <Notice tone="danger" title={error} data-error-code={errorCode} />}

      {!loading && !error && items.length === 0 && (
        <div className="diagrams-empty">
          <span className="hub-empty-glyph" aria-hidden="true">
            <Icon name="wireframes" />
          </span>
          <p className="status-message">
            No wireframes yet.{' '}
            {canCreate ? (
              'Create the first prototype.'
            ) : (
              <>
                <Link to="/organizations" className="text-link">
                  Open a project
                </Link>{' '}
                and create the first prototype.
              </>
            )}
          </p>
          {canCreate && (
            <Button
              variant="primary"
              onClick={openCreate}
            >
              New wireframe
            </Button>
          )}
        </div>
      )}

      {!loading && !error && items.length > 0 && (
        <>
          <PageFiltersToolbar
            open={filtersOpen}
            onOpenChange={setFiltersOpen}
            activeFilterCount={activeFilterCount}
            mobileOverlayOpen={mobileOverlayOpen}
            onMobileOverlayOpenChange={setMobileOverlayOpen}
            panel={
              <>
                <Field
                  className="board-filter-field board-filter-search"
                  label="Search"
                  type="search"
                  value={searchQuery}
                  onChange={(event) => setSearchQuery(event.target.value)}
                  placeholder="Filter by title"
                  aria-label="Filter wireframes by title"
                />
                <Select
                  className="board-filter-field"
                  label="Organization"
                  value={orgFilter}
                  onSelect={handleOrgFilterChange}
                  options={[
                    { value: '', label: 'All organizations' },
                    ...organizations.map((org) => ({
                      value: org.id,
                      label: org.name,
                    })),
                  ]}
                />
                <Select
                  className="board-filter-field"
                  label="Project"
                  value={projectFilter}
                  onSelect={setProjectFilter}
                  options={[
                    { value: '', label: 'All projects' },
                    ...projectOptions.map((project) => ({
                      value: project.id,
                      label: project.name,
                    })),
                  ]}
                />
                <Select
                  className="board-filter-field"
                  label="Sort by"
                  value={sort}
                  onSelect={(value) => setSort(value as WireframeSort)}
                  options={SORT_OPTIONS}
                />
              </>
            }
            showToggleOnMobile
          >
            {canCreate && (
              <Button variant="primary" onClick={openCreate}>
                New wireframe
              </Button>
            )}
          </PageFiltersToolbar>

          {visibleItems.length === 0 ? (
            <div className="diagrams-empty" role="status">
              <p className="status-message board-search-status">
                No wireframes match these filters. 0 of {items.length}.
              </p>
              <Button
                onClick={() => {
                  setOrgFilter('');
                  setProjectFilter('');
                  setSearchQuery('');
                }}
              >
                Clear filters
              </Button>
            </div>
          ) : (
            <ul className="diagrams-grid">
              {visibleItems.map((item) => {
                const { wireframe, org, project, diagrams } = item;
                const previewPath = `/organizations/${org.id}/projects/${project.id}/wireframes/${wireframe.id}`;
                const accentColor = getProjectColor(project);
                return (
                  <li
                    key={wireframe.id}
                    className="diagram-card diagram-card--wireframe entity-card"
                    style={{ '--entity-accent': accentColor } as CSSProperties}
                  >
                    <WireframeCardPreview
                      orgId={org.id}
                      projectId={project.id}
                      previewPath={previewPath}
                      diagrams={diagrams}
                    />
                    <div className="diagram-card-body">
                      <h2 className="diagram-card-title">
                        <Link to={previewPath}>{wireframe.title}</Link>
                      </h2>
                      <p className="diagram-card-meta">
                        {org.name} · {project.name} · Updated{' '}
                        {formatUpdatedAt(wireframe.updatedAt)}
                      </p>
                      <WireframeMarkupBlock
                        orgId={org.id}
                        projectId={project.id}
                        wireframeId={wireframe.id}
                        wireframeTitle={wireframe.title}
                        diagrams={diagrams}
                        onDiagramsChange={() => {
                          void fetchProjectDiagrams(org.id, project.id).then(
                            (projectDiagrams) => {
                              setItems((prev) =>
                                prev.map((entry) =>
                                  entry.project.id === project.id
                                    ? {
                                        ...entry,
                                        diagrams: projectDiagrams.filter(
                                          (diagram) =>
                                            diagram.wireframeId ===
                                            entry.wireframe.id,
                                        ),
                                      }
                                    : entry,
                                ),
                              );
                            },
                          );
                        }}
                      />
                      <div className="diagram-card-actions">
                        <span className="hub-card-open" aria-hidden="true">
                          Open wireframe
                        </span>
                        <Button
                          variant="quiet" size="sm"
                          onClick={() => {
                            setRenameTarget(item);
                            setRenameTitle(wireframe.title);
                            setRenameError(null);
                            setRenameErrorCode(undefined);
                          }}
                        >
                          Rename
                        </Button>
                        <Button
                          variant="quiet" size="sm"
                          onClick={() => requestWireframeDelete(item)}
                        >
                          Delete
                        </Button>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </>
      )}

      <Dialog
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        dismissible={!creating}
        title="New wireframe"
        footer={
          <>
            <Button
              disabled={creating}
              onClick={() => setCreateOpen(false)}
            >
              Cancel
            </Button>
            <Button
              variant="primary"
              disabled={creating}
              onClick={() => void handleCreate()}
            >
              {creating ? 'Creating...' : 'Create'}
            </Button>
          </>
        }
      >
        <Select
          label="Organization"
          value={createOrgId}
          onSelect={handleCreateOrgChange}
          options={[
            { value: '', label: 'Select organization' },
            ...organizations.map((org) => ({
              value: org.id,
              label: org.name,
            })),
          ]}
        />
        <Select
          label="Project"
          value={createProjectId}
          onSelect={setCreateProjectId}
          disabled={!createOrgId}
          options={[
            { value: '', label: 'Select project' },
            ...createProjectOptions.map((project) => ({
              value: project.id,
              label: project.name,
            })),
          ]}
        />
        <Field
          label="Name"
          value={newTitle}
          onChange={(event) => setNewTitle(event.target.value)}
          placeholder="e.g. Checkout flow"
          data-autofocus
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault();
              void handleCreate();
            }
          }}
        />
        {createError && (
          <Notice tone="danger" title={createError} data-error-code={createErrorCode} />
        )}
      </Dialog>

      <Dialog
        open={Boolean(renameTarget)}
        onClose={() => setRenameTarget(null)}
        dismissible={!renaming}
        title="Rename wireframe"
        footer={
          <>
            <Button
              disabled={renaming}
              onClick={() => setRenameTarget(null)}
            >
              Cancel
            </Button>
            <Button
              variant="primary"
              disabled={renaming}
              onClick={() => void handleRename()}
            >
              {renaming ? 'Saving...' : 'Save'}
            </Button>
          </>
        }
      >
        <Field
          label="Name"
          value={renameTitle}
          onChange={(event) => setRenameTitle(event.target.value)}
          data-autofocus
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault();
              void handleRename();
            }
          }}
        />
        {renameError && (
          <Notice tone="danger" title={renameError} data-error-code={renameErrorCode} />
        )}
      </Dialog>

      <ConfirmDialog
        open={wireframeDelete.confirmOpen}
        title="Delete wireframe"
        description={`Delete "${deleteTarget?.wireframe.title ?? 'this wireframe'}"? This cannot be undone.`}
        confirmLabel="Delete"
        danger
        returnFocus={focusAfterDelete}
        busy={deleting}
        onConfirm={wireframeDelete.confirm}
        onCancel={() => {
          deleteTargetRef.current = null;
          wireframeDelete.cancel();
        }}
      />
      <Toast
        open={wireframeDelete.toastOpen}
        message="Wireframe deleted"
        actionLabel="Undo"
        onAction={() => {
          deleteTargetRef.current = null;
          wireframeDelete.undo();
        }}
        onDismiss={wireframeDelete.dismiss}
      />
    </div>
  );
}
