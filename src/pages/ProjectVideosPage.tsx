import { userMessage, catalogMessage, WEB_ERROR } from '../lib/errors/messages';
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { Link, Navigate, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { tutorials } from '../lib/videos/exporter';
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
import { WorkspaceEyebrow } from '../components/WorkspaceChrome';
import { useWorkspace } from '../context/WorkspaceContext';
import { ApiError, triggerBrowserDownload } from '../lib/api/client';
import { projectTasksHref } from '../lib/board/boardShellPath';
import { getProjectColor } from '../lib/color/entityColor';
import {
  createProjectVideo,
  deleteProjectVideo,
  downloadProjectVideoFile,
  fetchProjectVideos,
  updateProjectVideo,
} from '../lib/api/videos';
import { useDeferredDelete } from '../hooks/useDeferredDelete';
import { usePageTitle } from '../hooks/useDocumentChrome';
import { SHELL_MOBILE_QUERY, useMediaQuery } from '../hooks/useMediaQuery';
import type { ProjectVideoSummary } from '../types/video';
import { focusAfterDelete } from '../lib/ui/focusAfterDelete';

type VideoSort = 'updated_desc' | 'updated_asc' | 'title_asc' | 'title_desc';

const SORT_OPTIONS: { value: VideoSort; label: string }[] = [
  { value: 'updated_desc', label: 'Recently updated' },
  { value: 'updated_asc', label: 'Least recently updated' },
  { value: 'title_asc', label: 'Title (A-Z)' },
  { value: 'title_desc', label: 'Title (Z-A)' },
];

const FORBIDDEN_CODE = 'ERR-ARC-ACL-02';
const FORBIDDEN_COPY =
  'You do not have access to this project. Ask an administrator to add you.';

function sortVideos<T extends {title:string;updatedAt:string}>(
  videos: T[],
  sort: VideoSort,
): T[] {
  const sorted = [...videos];
  sorted.sort((a, b) => {
    switch (sort) {
      case 'title_asc':
        return a.title.localeCompare(b.title, undefined, {
          sensitivity: 'base',
        });
      case 'title_desc':
        return b.title.localeCompare(a.title, undefined, {
          sensitivity: 'base',
        });
      case 'updated_asc':
        return Date.parse(a.updatedAt) - Date.parse(b.updatedAt);
      case 'updated_desc':
      default:
        return Date.parse(b.updatedAt) - Date.parse(a.updatedAt);
    }
  });
  return sorted;
}

function codeOf(err: unknown, fallback: string): string {
  if (err instanceof ApiError && err.code) return err.code;
  if (err instanceof TypeError) return WEB_ERROR.NET;
  return fallback;
}

interface TutorialSummary {
  tutorialId: string;
  title: string;
  locale: string;
  product: string;
  revision: number;
  waiting: number;
  fresh: boolean;
  updatedAt: string;
}

function TutorialList({project,query,sort}: {project:string;query:string;sort:VideoSort}) {
  const [items,setItems] = useState<TutorialSummary[]>();
  const [error,setError] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      let cursor: string | null = '0';
      const rows: TutorialSummary[] = [];
      while (cursor) {
        const page: {items:TutorialSummary[];next:string|null} = await tutorials(project,'list',{cursor},controller.signal);
        rows.push(...page.items);
        cursor = page.next;
      }
      setItems(rows);
    }
    void load().catch(() => { if (!controller.signal.aborted) setError(true); });
    return () => controller.abort();
  },[project]);
  if (error) return <Notice tone="danger" title="Could not load tutorials. Refresh to retry." />;
  if (!items) return <p role="status">Loading tutorials…</p>;
  const filtered = sortVideos(items.filter(t => t.title.toLowerCase().includes(query.trim().toLowerCase())),sort);
  if (!filtered.length) return <p role="status">{items.length ? 'No matching tutorials.' : 'No tutorials yet.'}</p>;
  return <ul className="diagrams-grid tutorial-list">
    {filtered.map(t => <li key={t.tutorialId} className="diagram-card entity-card">
      <div className="diagram-card-body">
        <h2 className="diagram-card-title">
          {t.fresh ? <Link to={`tutorial-${t.tutorialId}?revision=${t.revision}`}>{t.title}</Link> : t.title}
        </h2>
        <p className="diagram-card-meta">{t.product} · {t.locale} · {
          !t.fresh ? 'Refresh sources' : t.waiting ? 'Waiting for narration' : 'Narration ready'
        }</p>
      </div>
    </li>)}
  </ul>;
}

export function ProjectVideosPage() {
  const [params,setParams] = useSearchParams();
  const showTutorials = params.get('type') === 'tutorials';
  const { orgId, projectId } = useParams();
  const navigate = useNavigate();
  const { currentProject, currentOrganization } = useWorkspace();
  usePageTitle(
    currentProject ? `${currentProject.name} videos` : 'Videos',
  );
  const isMobileShell = useMediaQuery(SHELL_MOBILE_QUERY);
  const [videos, setVideos] = useState<ProjectVideoSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [errorCode, setErrorCode] = useState<string | undefined>();
  const [forbidden, setForbidden] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [createError, setCreateError] = useState<string | null>(null);
  const [createErrorCode, setCreateErrorCode] = useState<string | undefined>();
  const [creating, setCreating] = useState(false);
  const [renameTarget, setRenameTarget] =
    useState<ProjectVideoSummary | null>(null);
  const [renameTitle, setRenameTitle] = useState('');
  const [renameError, setRenameError] = useState<string | null>(null);
  const [renameErrorCode, setRenameErrorCode] = useState<string | undefined>();
  const [renaming, setRenaming] = useState(false);
  const [deleteTarget, setDeleteTarget] =
    useState<ProjectVideoSummary | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [sort, setSort] = useState<VideoSort>('updated_desc');
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);
  const deleteTargetRef = useRef<ProjectVideoSummary | null>(null);

  const loadVideos = useCallback(async () => {
    if (!orgId || !projectId) return;
    setLoading(true);
    setError(null);
    setErrorCode(undefined);
    setForbidden(false);
    try {
      const data = await fetchProjectVideos(orgId, projectId);
      setVideos(data);
    } catch (err) {
      if (err instanceof ApiError && (err.status === 403 || err.status === 404)) {
        setForbidden(true);
      } else {
        setError(userMessage(err, WEB_ERROR.LOAD, { thing: 'videos' }));
        setErrorCode(codeOf(err, WEB_ERROR.LOAD));
      }
    } finally {
      setLoading(false);
    }
  }, [orgId, projectId]);

  useEffect(() => {
    void loadVideos();
  }, [loadVideos]);

  const visibleVideos = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    const filtered = query
      ? videos.filter((video) => video.title.toLowerCase().includes(query))
      : videos;
    return sortVideos(filtered, sort);
  }, [videos, searchQuery, sort]);

  const searchActive = Boolean(searchQuery.trim());
  const activeFilterCount = searchActive ? 1 : 0;

  const commitDelete = useCallback(async () => {
    const target = deleteTargetRef.current;
    if (!orgId || !projectId || !target) return;
    setDeleting(true);
    try {
      await deleteProjectVideo(orgId, projectId, target.id);
      setVideos((prev) => prev.filter((video) => video.id !== target.id));
    } catch (err) {
      setError(userMessage(err, WEB_ERROR.DELETE, { thing: 'this video' }));
      setErrorCode(codeOf(err, WEB_ERROR.DELETE));
    } finally {
      deleteTargetRef.current = null;
      setDeleting(false);
    }
  }, [orgId, projectId]);

  const deferredDelete = useDeferredDelete(commitDelete);

  function requestVideoDelete(video: ProjectVideoSummary) {
    deleteTargetRef.current = video;
    setDeleteTarget(video);
    deferredDelete.requestDelete();
  }

  async function handleCreate() {
    if (!orgId || !projectId) return;
    const title = newTitle.trim();
    if (!title) {
      setCreateError(catalogMessage(WEB_ERROR.VAL_VIDEO));
      setCreateErrorCode(WEB_ERROR.VAL_VIDEO);
      return;
    }

    setCreating(true);
    setCreateError(null);
    setCreateErrorCode(undefined);
    try {
      const created = await createProjectVideo(orgId, projectId, { title });
      setCreateOpen(false);
      setNewTitle('');
      navigate(
        `/organizations/${orgId}/projects/${projectId}/videos/${created.id}`,
      );
    } catch (err) {
      setCreateError(userMessage(err, WEB_ERROR.CREATE, { thing: 'this video' }));
      setCreateErrorCode(codeOf(err, WEB_ERROR.CREATE));
    } finally {
      setCreating(false);
    }
  }

  async function handleRename() {
    if (!orgId || !projectId || !renameTarget) return;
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
        orgId,
        projectId,
        renameTarget.id,
        { title },
      );
      setVideos((prev) =>
        prev.map((video) =>
          video.id === updated.id
            ? {
                ...video,
                title: updated.title,
                updatedAt: updated.updatedAt,
              }
            : video,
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

  async function handleDownloadExport(video: ProjectVideoSummary) {
    if (!orgId || !projectId) return;
    setDownloadingId(video.id);
    try {
      const { blob, filename } = await downloadProjectVideoFile(
        orgId,
        projectId,
        video.id,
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

  if (!orgId || !projectId) {
    return <Navigate to="/organizations" replace />;
  }

  if (forbidden) {
    return (
      <div className="page-shell">
        <header className="page-header">
          <h1>Videos</h1>
          <Notice tone="danger" title={FORBIDDEN_COPY} data-error-code={FORBIDDEN_CODE} />
          <div className="page-links">
            <Link to="/organizations" className="text-link">
              Back to organizations
            </Link>
          </div>
        </header>
      </div>
    );
  }

  const filterPanel = (
    <>
      <div className="diagrams-filters">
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
          label="Sort by"
          value={sort}
          onSelect={(value) => setSort(value as VideoSort)}
          options={SORT_OPTIONS}
        />
      </div>
      {!showTutorials && <Button
        variant="primary"
        onClick={() => {
          setCreateOpen(true);
          setNewTitle('');
          setCreateError(null);
          setCreateErrorCode(undefined);
        }}
      >
        New video
      </Button>}
    </>
  );

  return (
    <div
      className="page-shell diagrams-page hub-page"
      style={
        currentProject
          ? ({ '--entity-accent': getProjectColor(currentProject) } as CSSProperties)
          : undefined
      }
    >
      <header className="page-header">
        <WorkspaceEyebrow />
        <h1>{currentProject?.name ?? 'Project'} videos</h1>
        <div className="page-links">
          <Button aria-pressed={showTutorials}
            onClick={() => setParams(showTutorials ? {} : {type:'tutorials'})}>
            Tutorials
          </Button>
          <Link
            to={projectTasksHref(orgId, projectId)}
            className="text-link"
          >
            Back to board
          </Link>
        </div>
      </header>

      {loading && <p className="status-message">Loading videos…</p>}
      {error && <Notice tone="danger" title={error} data-error-code={errorCode} />}

      {!showTutorials && !loading && !error && videos.length === 0 && (
        <div className="diagrams-empty">
          <span className="hub-empty-glyph" aria-hidden="true">
            <Icon name="videos" />
          </span>
          <p className="status-message">
            No videos yet. Create the first video for this project.
          </p>
          <Button
            variant="primary"
            onClick={() => {
              setCreateOpen(true);
              setNewTitle('');
              setCreateError(null);
              setCreateErrorCode(undefined);
            }}
          >
            New video
          </Button>
        </div>
      )}

      {!loading && !error && (videos.length > 0 || showTutorials) && (
        <PageFiltersToolbar
          open={filtersOpen}
          onOpenChange={setFiltersOpen}
          activeFilterCount={activeFilterCount}
          panel={filterPanel}
          mobileOverlayOpen={mobileFiltersOpen}
          onMobileOverlayOpenChange={setMobileFiltersOpen}
        >
          {isMobileShell ? (
            <Button
              className={`board-chrome-toggle${mobileFiltersOpen ? ' is-open' : ''}`}
              aria-expanded={mobileFiltersOpen}
              onClick={() => setMobileFiltersOpen(true)}
            >
              Filters
              {activeFilterCount > 0 ? (
                <span className="board-chrome-count" aria-hidden="true">
                  {activeFilterCount}
                </span>
              ) : null}
            </Button>
          ) : null}
        </PageFiltersToolbar>
      )}

      {showTutorials && !loading && !error && <TutorialList key={projectId} project={projectId} query={searchQuery} sort={sort} />}
      {!showTutorials && !loading && !error && videos.length > 0 && searchActive && (
        <p className="status-message board-search-status" role="status">
          {visibleVideos.length === 0
            ? 'No videos match your filters.'
            : `${visibleVideos.length} matching video${visibleVideos.length === 1 ? '' : 's'}${
                videos.length !== visibleVideos.length
                  ? ` in ${videos.length} loaded`
                  : ''
              }.`}
        </p>
      )}

      {!showTutorials && !loading && !error && videos.length > 0 && visibleVideos.length === 0 && (
        <div className="diagrams-empty">
          <Button
            onClick={() => setSearchQuery('')}
          >
            Clear filters
          </Button>
        </div>
      )}

      {!showTutorials && !loading && !error && visibleVideos.length > 0 && (
        <ul className="diagrams-grid">
          {visibleVideos.map((video) => {
            const editorPath = `/organizations/${orgId}/projects/${projectId}/videos/${video.id}`;
            return (
              <VideoCard
                key={video.id}
                video={video}
                editorPath={editorPath}
                orgName={currentOrganization?.name}
                projectName={currentProject?.name}
                accentColor={
                  currentProject ? getProjectColor(currentProject) : undefined
                }
                downloadingExport={downloadingId === video.id}
                onRename={() => {
                  setRenameTarget(video);
                  setRenameTitle(video.title);
                  setRenameError(null);
                  setRenameErrorCode(undefined);
                }}
                onDelete={() => requestVideoDelete(video)}
                onDownloadExport={
                  video.hasExport
                    ? () => void handleDownloadExport(video)
                    : undefined
                }
              />
            );
          })}
        </ul>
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
        description={`Delete "${deleteTarget?.title ?? 'this video'}"? This cannot be undone.`}
        confirmLabel="Delete"
        danger
        returnFocus={focusAfterDelete}
        busy={deleting}
        onConfirm={() => void deferredDelete.confirm()}
        onCancel={() => deferredDelete.undo()}
      />

      <Toast
        open={deferredDelete.toastOpen}
        message="Video deleted"
        actionLabel="Undo"
        onAction={() => deferredDelete.undo()}
        onDismiss={() => void deferredDelete.dismiss()}
      />
    </div>
  );
}
