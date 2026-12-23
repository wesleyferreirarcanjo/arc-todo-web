import { userMessage, catalogMessage, WEB_ERROR } from '../lib/errors/messages';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
import { VideoCard } from '../components/videos/VideoCard';
import { useBoardMobileShell } from '../context/BoardMobileShellContext';
import { ApiError, triggerBrowserDownload } from '../lib/api/client';
import { getProjectColor } from '../lib/color/entityColor';
import { distinctProjectCount, hubCountLabel } from '../lib/ui/hubCount';
import {
  createProjectVideo,
  deleteProjectVideo,
  downloadProjectVideoFile,
  fetchProjectVideos,
  updateProjectVideo,
} from '../lib/api/videos';
import { fetchOrganizations } from '../lib/api/organizations';
import { fetchProjects } from '../lib/api/projects';
import { useDeferredDelete } from '../hooks/useDeferredDelete';
import { usePageTitle } from '../hooks/useDocumentChrome';
import type { ProjectVideoSummary } from '../types/video';
import type { Organization } from '../types/organization';
import type { Project } from '../types/project';
import { focusAfterDelete } from '../lib/ui/focusAfterDelete';

interface HubVideo {
  video: ProjectVideoSummary;
  org: Organization;
  project: Project;
}

type VideoSort = 'updated_desc' | 'updated_asc' | 'title_asc' | 'title_desc';

const SORT_OPTIONS: { value: VideoSort; label: string }[] = [
  { value: 'updated_desc', label: 'Recently updated' },
  { value: 'updated_asc', label: 'Least recently updated' },
  { value: 'title_asc', label: 'Title (A-Z)' },
  { value: 'title_desc', label: 'Title (Z-A)' },
];

function sortHubVideos(items: HubVideo[], sort: VideoSort): HubVideo[] {
  const sorted = [...items];
  sorted.sort((a, b) => {
    switch (sort) {
      case 'title_asc':
        return a.video.title.localeCompare(b.video.title, undefined, {
          sensitivity: 'base',
        });
      case 'title_desc':
        return b.video.title.localeCompare(a.video.title, undefined, {
          sensitivity: 'base',
        });
      case 'updated_asc':
        return Date.parse(a.video.updatedAt) - Date.parse(b.video.updatedAt);
      case 'updated_desc':
      default:
        return Date.parse(b.video.updatedAt) - Date.parse(a.video.updatedAt);
    }
  });
  return sorted;
}

function codeOf(err: unknown, fallback: string): string {
  if (err instanceof ApiError && err.code) return err.code;
  if (err instanceof TypeError) return WEB_ERROR.NET;
  return fallback;
}

export function VideosHubPage() {
  usePageTitle('Videos');
  const navigate = useNavigate();
  const { registerActions } = useBoardMobileShell();
  const [organizations, setOrganizations] = useState<Organization[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [items, setItems] = useState<HubVideo[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [errorCode, setErrorCode] = useState<string | undefined>();
  const [orgFilter, setOrgFilter] = useState('');
  const [projectFilter, setProjectFilter] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [sort, setSort] = useState<VideoSort>('updated_desc');
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [createOrgId, setCreateOrgId] = useState('');
  const [createProjectId, setCreateProjectId] = useState('');
  const [newTitle, setNewTitle] = useState('');
  const [createError, setCreateError] = useState<string | null>(null);
  const [createErrorCode, setCreateErrorCode] = useState<string | undefined>();
  const [creating, setCreating] = useState(false);
  const [renameTarget, setRenameTarget] = useState<HubVideo | null>(null);
  const [renameTitle, setRenameTitle] = useState('');
  const [renameError, setRenameError] = useState<string | null>(null);
  const [renameErrorCode, setRenameErrorCode] = useState<string | undefined>();
  const [renaming, setRenaming] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<HubVideo | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const deleteTargetRef = useRef<HubVideo | null>(null);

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
        const videosByProject = await Promise.all(
          projectEntries.map(async ({ org, project }) => {
            const videos = await fetchProjectVideos(org.id, project.id);
            return videos.map((video) => ({ video, org, project }));
          }),
        );
        if (!cancelled) {
          setOrganizations(orgs);
          setProjects(projectEntries.map((entry) => entry.project));
          setItems(videosByProject.flat());
        }
      } catch (err) {
        if (!cancelled) {
          setError(userMessage(err, WEB_ERROR.LOAD, { thing: 'videos' }));
          setErrorCode(codeOf(err, WEB_ERROR.LOAD));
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
    const filtered = items.filter(({ video, org, project }) => {
      if (orgFilter && org.id !== orgFilter) return false;
      if (projectFilter && project.id !== projectFilter) return false;
      if (query && !video.title.toLowerCase().includes(query)) return false;
      return true;
    });
    return sortHubVideos(filtered, sort);
  }, [items, orgFilter, projectFilter, searchQuery, sort]);

  const searchActive = Boolean(searchQuery.trim());
  const filtersActive = searchActive || Boolean(orgFilter) || Boolean(projectFilter);
  const activeFilterCount =
    Number(searchActive) + Number(Boolean(orgFilter)) + Number(Boolean(projectFilter));

  const canCreate = organizations.length > 0 && projects.length > 0;

  useEffect(() => {
    if (items.length === 0) {
      registerActions(null);
      return () => registerActions(null);
    }
    registerActions({
      // ponytail: FAB Filter requires BoardMobileShellActions.onCreated; hub does not create from the dial. Register openFilters alone when the shell allows it.
      onCreated: async () => {},
      openFilters: () => setMobileFiltersOpen(true),
    });
    return () => registerActions(null);
  }, [items.length, registerActions]);

  const commitDelete = useCallback(async () => {
    const target = deleteTargetRef.current;
    if (!target) return;
    setDeleting(true);
    try {
      await deleteProjectVideo(target.org.id, target.project.id, target.video.id);
      setItems((prev) =>
        prev.filter((item) => item.video.id !== target.video.id),
      );
    } catch (err) {
      setError(userMessage(err, WEB_ERROR.DELETE, { thing: 'this video' }));
      setErrorCode(codeOf(err, WEB_ERROR.DELETE));
    } finally {
      deleteTargetRef.current = null;
      setDeleting(false);
    }
  }, []);

  const deferredDelete = useDeferredDelete(commitDelete);

  function requestVideoDelete(item: HubVideo) {
    deleteTargetRef.current = item;
    setDeleteTarget(item);
    deferredDelete.requestDelete();
  }

  function clearPendingDelete() {
    deleteTargetRef.current = null;
  }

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
      setCreateError(catalogMessage(WEB_ERROR.VAL_VIDEO));
      setCreateErrorCode(WEB_ERROR.VAL_VIDEO);
      return;
    }

    setCreating(true);
    setCreateError(null);
    setCreateErrorCode(undefined);
    try {
      const created = await createProjectVideo(createOrgId, createProjectId, {
        title,
      });
      setCreateOpen(false);
      setNewTitle('');
      navigate(
        `/organizations/${createOrgId}/projects/${createProjectId}/videos/${created.id}`,
      );
    } catch (err) {
      setCreateError(userMessage(err, WEB_ERROR.CREATE, { thing: 'this video' }));
      setCreateErrorCode(codeOf(err, WEB_ERROR.CREATE));
    } finally {
      setCreating(false);
    }
  }

  async function handleRename() {
    if (!renameTarget) return;
    const title = renameTitle.trim();
    if (!title) {
      setRenameError(catalogMessage(WEB_ERROR.VAL_VIDEO));
      setRenameErrorCode(WEB_ERROR.VAL_VIDEO);
      return;
    }

    setRenaming(true);
    setRenameError(null);
    setRenameErrorCode(undefined);
    try {
      const updated = await updateProjectVideo(
        renameTarget.org.id,
        renameTarget.project.id,
        renameTarget.video.id,
        { title },
      );
      setItems((prev) =>
        prev.map((item) =>
          item.video.id === updated.id
            ? {
                ...item,
                video: {
                  ...item.video,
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
      setRenameError(userMessage(err, WEB_ERROR.RENAME, { thing: 'this video' }));
      setRenameErrorCode(codeOf(err, WEB_ERROR.RENAME));
    } finally {
      setRenaming(false);
    }
  }

  async function handleDownloadExport(item: HubVideo) {
    setDownloadingId(item.video.id);
    try {
      const { blob, filename } = await downloadProjectVideoFile(
        item.org.id,
        item.project.id,
        item.video.id,
        'export',
      );
      triggerBrowserDownload(blob, filename);
    } catch (err) {
      setError(
        userMessage(err, WEB_ERROR.LOAD, { thing: 'the exported video' }),
      );
      setErrorCode(codeOf(err, WEB_ERROR.LOAD));
    } finally {
      setDownloadingId(null);
    }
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
        aria-label="Filter videos by title"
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
        onSelect={(value) => setSort(value as VideoSort)}
        options={SORT_OPTIONS}
      />
    </>
  );

  return (
    <div className="page-shell diagrams-hub-page hub-page">
      <header className="page-header">
        <h1>Videos</h1>
        {!loading && !error && items.length > 0 && (
          <p className="page-subtitle">
            {hubCountLabel(items.length, 'video', distinctProjectCount(items))}
          </p>
        )}
      </header>

      {loading && <p className="status-message">Loading videos…</p>}
      {error && <Notice tone="danger" title={error} data-error-code={errorCode} />}

      {!loading && !error && items.length === 0 && (
        <div className="diagrams-empty">
          <span className="hub-empty-glyph" aria-hidden="true">
            <Icon name="videos" />
          </span>
          <p className="status-message">
            No videos yet.{' '}
            {canCreate ? (
              'Create the first video.'
            ) : (
              <>
                <Link to="/organizations" className="text-link">
                  Open a project
                </Link>{' '}
                and create the first video.
              </>
            )}
          </p>
          {canCreate && (
            <Button
              variant="primary"
              onClick={openCreate}
            >
              New video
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
            panel={filterPanel}
            mobileOverlayOpen={mobileFiltersOpen}
            onMobileOverlayOpenChange={setMobileFiltersOpen}
            showToggleOnMobile
          >
            {canCreate && (
              <Button variant="primary" onClick={openCreate}>
                New video
              </Button>
            )}
          </PageFiltersToolbar>

          {filtersActive ? (
            <p className="status-message board-search-status" role="status">
              {visibleItems.length === 0
                ? 'No videos match these filters.'
                : `${visibleItems.length} matching video${visibleItems.length === 1 ? '' : 's'}${
                    items.length !== visibleItems.length
                      ? ` in ${items.length} loaded`
                      : ''
                  }.`}
            </p>
          ) : null}

          {visibleItems.length === 0 ? (
            <div className="diagrams-empty">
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
                const { video, org, project } = item;
                const editorPath = `/organizations/${org.id}/projects/${project.id}/videos/${video.id}`;
                return (
                  <VideoCard
                    key={video.id}
                    video={video}
                    editorPath={editorPath}
                    orgName={org.name}
                    projectName={project.name}
                    accentColor={getProjectColor(project)}
                    downloadingExport={downloadingId === video.id}
                    onRename={() => {
                      setRenameTarget(item);
                      setRenameTitle(video.title);
                      setRenameError(null);
                      setRenameErrorCode(undefined);
                    }}
                    onDelete={() => requestVideoDelete(item)}
                    onDownloadExport={
                      video.hasExport
                        ? () => void handleDownloadExport(item)
                        : undefined
                    }
                  />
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
        title="New video"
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
              {creating ? 'Creating…' : 'Create'}
            </Button>
          </>
        }
      >
        <label className="form-field">
          <span>Organization</span>
          <Select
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
        </label>
        <label className="form-field">
          <span>Project</span>
          <Select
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
        </label>
        <Field
          label="Name"
          value={newTitle}
          onChange={(event) => setNewTitle(event.target.value)}
          placeholder="e.g. Onboarding walkthrough"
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
        title="Rename video"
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
              {renaming ? 'Saving…' : 'Save'}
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
        open={deferredDelete.confirmOpen}
        title="Delete video"
        description={`Delete "${deleteTarget?.video.title ?? 'this video'}"? This cannot be undone.`}
        confirmLabel="Delete"
        danger
        returnFocus={focusAfterDelete}
        busy={deleting}
        onConfirm={deferredDelete.confirm}
        onCancel={() => {
          deferredDelete.cancel();
          clearPendingDelete();
        }}
      />

      <Toast
        open={deferredDelete.toastOpen}
        message="Video deleted"
        actionLabel="Undo"
        onAction={() => {
          deferredDelete.undo();
          clearPendingDelete();
        }}
        onDismiss={deferredDelete.dismiss}
      />
    </div>
  );
}
