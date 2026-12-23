import { userMessage, catalogMessage, WEB_ERROR } from '../lib/errors/messages';
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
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
import { useBoardMobileShell } from '../context/BoardMobileShellContext';
import { getProjectColor } from '../lib/color/entityColor';
import { distinctProjectCount, hubCountLabel } from '../lib/ui/hubCount';
import {
  createProjectDiagram,
  deleteProjectDiagram,
  fetchProjectDiagrams,
  updateProjectDiagram,
} from '../lib/api/diagrams';
import { fetchOrganizations } from '../lib/api/organizations';
import { fetchProjects } from '../lib/api/projects';
import { useDeferredDelete } from '../hooks/useDeferredDelete';
import type { ProjectDiagramSummary } from '../types/diagram';
import type { Organization } from '../types/organization';
import type { Project } from '../types/project';
import { focusAfterDelete } from '../lib/ui/focusAfterDelete';

interface HubDiagram {
  diagram: ProjectDiagramSummary;
  org: Organization;
  project: Project;
}

type DiagramSort = 'updated_desc' | 'updated_asc' | 'title_asc' | 'title_desc';

const SORT_OPTIONS: { value: DiagramSort; label: string }[] = [
  { value: 'updated_desc', label: 'Recently updated' },
  { value: 'updated_asc', label: 'Least recently updated' },
  { value: 'title_asc', label: 'Title (A-Z)' },
  { value: 'title_desc', label: 'Title (Z-A)' },
];

function sortHubDiagrams(items: HubDiagram[], sort: DiagramSort): HubDiagram[] {
  const sorted = [...items];
  sorted.sort((a, b) => {
    switch (sort) {
      case 'title_asc':
        return a.diagram.title.localeCompare(b.diagram.title, undefined, {
          sensitivity: 'base',
        });
      case 'title_desc':
        return b.diagram.title.localeCompare(a.diagram.title, undefined, {
          sensitivity: 'base',
        });
      case 'updated_asc':
        return Date.parse(a.diagram.updatedAt) - Date.parse(b.diagram.updatedAt);
      case 'updated_desc':
      default:
        return Date.parse(b.diagram.updatedAt) - Date.parse(a.diagram.updatedAt);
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

export function DiagramsHubPage() {
  const navigate = useNavigate();
  const { registerActions } = useBoardMobileShell();
  const [organizations, setOrganizations] = useState<Organization[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [items, setItems] = useState<HubDiagram[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [errorCode, setErrorCode] = useState<string | undefined>();
  const [orgFilter, setOrgFilter] = useState('');
  const [projectFilter, setProjectFilter] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [sort, setSort] = useState<DiagramSort>('updated_desc');
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [createOrgId, setCreateOrgId] = useState('');
  const [createProjectId, setCreateProjectId] = useState('');
  const [newTitle, setNewTitle] = useState('');
  const [createError, setCreateError] = useState<string | null>(null);
  const [createErrorCode, setCreateErrorCode] = useState<string | undefined>();
  const [creating, setCreating] = useState(false);
  const [renameTarget, setRenameTarget] = useState<HubDiagram | null>(null);
  const [renameTitle, setRenameTitle] = useState('');
  const [renameError, setRenameError] = useState<string | null>(null);
  const [renameErrorCode, setRenameErrorCode] = useState<string | undefined>();
  const [renaming, setRenaming] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<HubDiagram | null>(null);
  const [deleting, setDeleting] = useState(false);
  const deleteTargetRef = useRef<HubDiagram | null>(null);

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
        const diagramsByProject = await Promise.all(
          projectEntries.map(async ({ org, project }) => {
            const diagrams = await fetchProjectDiagrams(org.id, project.id);
            return diagrams.map((diagram) => ({ diagram, org, project }));
          }),
        );
        if (!cancelled) {
          setOrganizations(orgs);
          setProjects(projectEntries.map((entry) => entry.project));
          setItems(diagramsByProject.flat());
        }
      } catch (err) {
        if (!cancelled) {
          setError(userMessage(err, WEB_ERROR.LOAD, { thing: 'diagrams' }));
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
    () => (orgFilter ? projects.filter((project) => project.organizationId === orgFilter) : projects),
    [projects, orgFilter],
  );

  const visibleItems = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    const filtered = items.filter(({ diagram, org, project }) => {
      if (diagram.wireframeId) return false;
      if (orgFilter && org.id !== orgFilter) return false;
      if (projectFilter && project.id !== projectFilter) return false;
      if (query && !diagram.title.toLowerCase().includes(query)) return false;
      return true;
    });
    return sortHubDiagrams(filtered, sort);
  }, [items, orgFilter, projectFilter, searchQuery, sort]);

  const canvasCount = useMemo(
    () => items.filter(({ diagram }) => !diagram.wireframeId).length,
    [items],
  );

  const createProjectOptions = useMemo(
    () =>
      createOrgId
        ? projects.filter((project) => project.organizationId === createOrgId)
        : [],
    [projects, createOrgId],
  );

  const canCreate = organizations.length > 0 && projects.length > 0;

  const activeFilterCount =
    Number(Boolean(searchQuery.trim())) +
    Number(Boolean(orgFilter)) +
    Number(Boolean(projectFilter)) +
    Number(sort !== 'updated_desc');

  useEffect(() => {
    if (canvasCount === 0) {
      registerActions(null);
      return () => registerActions(null);
    }
    registerActions({
      // ponytail: FAB Filter requires BoardMobileShellActions.onCreated; hub does not create from the dial. Register openFilters alone when the shell allows it.
      onCreated: async () => {},
      openFilters: () => setMobileFiltersOpen(true),
    });
    return () => registerActions(null);
  }, [canvasCount, registerActions]);

  const commitDelete = useCallback(async () => {
    const row = deleteTargetRef.current;
    if (!row) return;
    setDeleting(true);
    try {
      await deleteProjectDiagram(row.org.id, row.project.id, row.diagram.id);
      setItems((prev) => prev.filter((item) => item.diagram.id !== row.diagram.id));
    } catch (err) {
      setError(userMessage(err, WEB_ERROR.DELETE, { thing: 'this diagram' }));
      setErrorCode(WEB_ERROR.DELETE);
    } finally {
      deleteTargetRef.current = null;
      setDeleting(false);
    }
  }, []);

  const deferredDelete = useDeferredDelete(commitDelete);

  function handleOrgFilterChange(value: string) {
    setOrgFilter(value);
    setProjectFilter('');
  }

  function clearFilters() {
    setOrgFilter('');
    setProjectFilter('');
    setSearchQuery('');
    setSort('updated_desc');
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
      setCreateError(catalogMessage(WEB_ERROR.VAL_DIAGRAM));
      setCreateErrorCode(WEB_ERROR.VAL_DIAGRAM);
      return;
    }

    setCreating(true);
    setCreateError(null);
    setCreateErrorCode(undefined);
    try {
      const created = await createProjectDiagram(createOrgId, createProjectId, {
        title,
      });
      setCreateOpen(false);
      setNewTitle('');
      navigate(
        `/organizations/${createOrgId}/projects/${createProjectId}/diagrams/${created.id}`,
      );
    } catch (err) {
      setCreateError(userMessage(err, WEB_ERROR.CREATE, { thing: 'this diagram' }));
      setCreateErrorCode(WEB_ERROR.CREATE);
    } finally {
      setCreating(false);
    }
  }

  async function handleRename() {
    const row = renameTarget;
    if (!row) return;
    const title = renameTitle.trim();
    if (!title) {
      setRenameError(catalogMessage(WEB_ERROR.VAL_DIAGRAM));
      setRenameErrorCode(WEB_ERROR.VAL_DIAGRAM);
      return;
    }

    setRenaming(true);
    setRenameError(null);
    setRenameErrorCode(undefined);
    try {
      const updated = await updateProjectDiagram(
        row.org.id,
        row.project.id,
        row.diagram.id,
        { title },
      );
      setItems((prev) =>
        prev.map((item) =>
          item.diagram.id === updated.id
            ? {
                ...item,
                diagram: {
                  ...item.diagram,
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
      setRenameError(userMessage(err, WEB_ERROR.RENAME, { thing: 'this diagram' }));
      setRenameErrorCode(WEB_ERROR.RENAME);
    } finally {
      setRenaming(false);
    }
  }

  function requestHubDelete(row: HubDiagram) {
    deleteTargetRef.current = row;
    setDeleteTarget(row);
    deferredDelete.requestDelete();
  }

  const filterPanel = (
    <>
      <Field
        className="board-filter-field board-filter-search"
        label="Search"
        type="search"
        value={searchQuery}
        onChange={(event) => setSearchQuery(event.target.value)}
        placeholder="Filter by title"
        aria-label="Filter diagrams by title"
      />
      <Select
        className="board-filter-field"
        label="Organization"
        value={orgFilter}
        placeholder="All organizations"
        onSelect={handleOrgFilterChange}
        options={[
          { value: '', label: 'All organizations' },
          ...organizations.map((org) => ({ value: org.id, label: org.name })),
        ]}
      />
      <Select
        className="board-filter-field"
        label="Project"
        value={projectFilter}
        placeholder="All projects"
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
        onSelect={(value) => setSort(value as DiagramSort)}
        options={SORT_OPTIONS}
      />
    </>
  );

  return (
    <div className="page-shell diagrams-hub-page hub-page">
      <header className="page-header">
        <h1>Diagrams</h1>
        {!loading && !error && canvasCount > 0 && (
          <p className="page-subtitle">
            {hubCountLabel(
              canvasCount,
              'diagram',
              distinctProjectCount(items.filter(({ diagram }) => !diagram.wireframeId)),
            )}
          </p>
        )}
      </header>

      {loading && <p className="status-message">Loading diagrams...</p>}
      {error && <Notice tone="danger" title={error} data-error-code={errorCode} />}

      {!loading && !error && canvasCount === 0 && (
        <div className="diagrams-empty">
          <span className="hub-empty-glyph" aria-hidden="true">
            <Icon name="diagrams" />
          </span>
          <p className="status-message">
            No diagrams yet.{' '}
            {canCreate ? (
              'Create the first whiteboard.'
            ) : (
              <>
                <Link to="/organizations" className="text-link">
                  Open a project
                </Link>{' '}
                and create the first whiteboard.
              </>
            )}
          </p>
          {canCreate && (
            <Button
              variant="primary"
              onClick={openCreate}
            >
              New diagram
            </Button>
          )}
        </div>
      )}

      {!loading && !error && canvasCount > 0 && (
        <>
          <PageFiltersToolbar
            open={filtersOpen}
            onOpenChange={setFiltersOpen}
            activeFilterCount={activeFilterCount}
            panel={filterPanel}
            mobileOverlayOpen={mobileFiltersOpen}
            onMobileOverlayOpenChange={setMobileFiltersOpen}
            showToggleOnMobile
          >
            {canCreate && (
              <Button variant="primary" onClick={openCreate}>
                New diagram
              </Button>
            )}
          </PageFiltersToolbar>

          {visibleItems.length === 0 ? (
            <div className="diagrams-empty" role="status">
              <p className="status-message">
                No diagrams match these filters. {visibleItems.length} of {canvasCount}
              </p>
              <Button
                onClick={clearFilters}
              >
                Clear filters
              </Button>
            </div>
          ) : (
            <ul className="diagrams-grid">
              {visibleItems.map((row) => {
                const { diagram, org, project } = row;
                const editorPath = `/organizations/${org.id}/projects/${project.id}/diagrams/${diagram.id}`;
                const accentColor = getProjectColor(project);
                return (
                  <li
                    key={diagram.id}
                    className="diagram-card entity-card"
                    style={{ '--entity-accent': accentColor } as CSSProperties}
                  >
                    <div className="diagram-card-body">
                      <h2 className="diagram-card-title">
                        <Link to={editorPath}>{diagram.title}</Link>
                      </h2>
                      <p className="diagram-card-meta">
                        {org.name} · {project.name} · Updated{' '}
                        {formatUpdatedAt(diagram.updatedAt)}
                      </p>
                      <div className="diagram-card-actions">
                        <span className="hub-card-open" aria-hidden="true">
                          Open diagram
                        </span>
                        <Button
                          variant="quiet" size="sm"
                          onClick={() => {
                            setRenameTarget(row);
                            setRenameTitle(diagram.title);
                            setRenameError(null);
                            setRenameErrorCode(undefined);
                          }}
                        >
                          Rename
                        </Button>
                        <Button
                          variant="quiet" size="sm"
                          onClick={() => requestHubDelete(row)}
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
        title="New diagram"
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
          placeholder="e.g. Architecture"
          data-autofocus
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault();
              void handleCreate();
            }
          }}
        />
        {createError && <Notice tone="danger" title={createError} data-error-code={createErrorCode} />}
      </Dialog>

      <Dialog
        open={Boolean(renameTarget)}
        onClose={() => setRenameTarget(null)}
        dismissible={!renaming}
        title="Rename diagram"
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
        {renameError && <Notice tone="danger" title={renameError} data-error-code={renameErrorCode} />}
      </Dialog>

      <ConfirmDialog
        open={deferredDelete.confirmOpen}
        title="Delete diagram"
        description={`Delete "${deleteTarget?.diagram.title ?? 'this diagram'}"? This cannot be undone.`}
        confirmLabel="Delete"
        danger
        returnFocus={focusAfterDelete}
        busy={deleting}
        onConfirm={() => void deferredDelete.confirm()}
        onCancel={() => {
          deferredDelete.cancel();
          deleteTargetRef.current = null;
        }}
      />

      <Toast
        open={deferredDelete.toastOpen}
        message="Diagram deleted"
        actionLabel="Undo"
        onAction={() => {
          deferredDelete.undo();
          deleteTargetRef.current = null;
        }}
        onDismiss={() => {
          void deferredDelete.dismiss();
        }}
      />
    </div>
  );
}
