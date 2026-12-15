import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, Navigate, useParams, useSearchParams } from 'react-router-dom';
import { BoardViewer } from '../components/designSystem/BoardViewer';
import { DesignCanvas } from '../components/designSystem/DesignCanvas';
import { ChoiceGroup } from '../components/ChoiceGroup';
import { ErrorAlert } from '../components/ErrorAlert';
import { ApiError } from '../lib/api/client';
import {
  fetchDesignBoard,
  fetchDesignBoards,
  fetchDesignComments,
  fetchDesignSystem,
  upsertDesignSystem,
} from '../lib/api/designSystem';
import { catalogMessage, userMessage, WEB_ERROR } from '../lib/errors/messages';
import type {
  DesignBoard,
  DesignBoardSummary,
  DesignSystem,
} from '../types/designSystem';

const ACL_PROJECT = 'ERR-ARC-ACL-02';

type PageFilter = 'all' | 'live' | 'planned';

const FILTER_OPTIONS = [
  { value: 'all', label: 'All' },
  { value: 'live', label: 'Live' },
  { value: 'planned', label: 'Planned' },
];

export function ProjectDesignSystemPage() {
  const { orgId, projectId } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const [design, setDesign] = useState<DesignSystem | null>(null);
  const [summaries, setSummaries] = useState<DesignBoardSummary[]>([]);
  const [loaded, setLoaded] = useState<Record<string, DesignBoard>>({});
  const [openCounts, setOpenCounts] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(true);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [errorCode, setErrorCode] = useState<string | undefined>();
  const [forbidden, setForbidden] = useState(false);
  const [creating, setCreating] = useState(false);
  const [filter, setFilter] = useState<PageFilter>('all');
  const pending = useRef(new Set<string>());
  const openerRef = useRef<string | null>(null);

  const load = useCallback(async () => {
    if (!orgId || !projectId) return;
    setLoading(true);
    setReady(false);
    setError(null);
    setErrorCode(undefined);
    setForbidden(false);
    try {
      const system = await fetchDesignSystem(orgId, projectId);
      setDesign(system);
      if (!system) {
        setSummaries([]);
        return;
      }
      const [boards, openComments] = await Promise.all([
        fetchDesignBoards(orgId, projectId),
        fetchDesignComments(orgId, projectId, { status: 'open' }),
      ]);
      const counts: Record<string, number> = {};
      for (const comment of openComments) {
        const key = `${comment.board_id}:${comment.breakpoint}`;
        counts[key] = (counts[key] ?? 0) + 1;
      }
      const components = await Promise.all(
        boards
          .filter((board) => board.kind === 'component')
          .map((board) => fetchDesignBoard(orgId, projectId, board.id)),
      );
      pending.current = new Set();
      setSummaries(boards);
      setOpenCounts(counts);
      setLoaded(Object.fromEntries(components.map((board) => [board.id, board])));
      setReady(true);
    } catch (err) {
      if (err instanceof ApiError && (err.status === 403 || err.status === 404)) {
        setForbidden(true);
      } else {
        setError(userMessage(err, WEB_ERROR.LOAD, { thing: 'this design system' }));
        setErrorCode(WEB_ERROR.LOAD);
      }
    } finally {
      setLoading(false);
    }
  }, [orgId, projectId]);

  useEffect(() => {
    void load();
  }, [load]);

  // Standalone shell has no Layout, so this page owns the document title.
  useEffect(() => {
    document.title = `${design?.title ?? 'Design system'} · Arc Todo`;
    return () => {
      document.title = 'Arc Todo';
    };
  }, [design?.title]);

  const needBoard = useCallback(
    (boardId: string) => {
      if (!orgId || !projectId || pending.current.has(boardId)) return;
      pending.current.add(boardId);
      fetchDesignBoard(orgId, projectId, boardId)
        .then((board) => setLoaded((prev) => ({ ...prev, [board.id]: board })))
        .catch(() => pending.current.delete(boardId));
    },
    [orgId, projectId],
  );

  const components = useMemo(
    () => summaries.filter((board) => board.kind === 'component'),
    [summaries],
  );
  const pages = useMemo(
    () =>
      summaries.filter(
        (board) =>
          board.kind === 'page' && (filter === 'all' || board.status === filter),
      ),
    [summaries, filter],
  );
  const componentBoards = useMemo(
    () =>
      components
        .map((summary) => loaded[summary.id])
        .filter((board): board is DesignBoard => Boolean(board)),
    [components, loaded],
  );

  const viewerSlug = searchParams.get('board');
  const widthParam = Number(searchParams.get('w'));
  const viewerWidth =
    design && design.breakpoints.includes(widthParam)
      ? widthParam
      : (design?.breakpoints[0] ?? 375);

  const openViewer = useCallback(
    (slug: string, width: number) => {
      openerRef.current = `${slug}:${width}`;
      setSearchParams({ board: slug, w: String(width) });
    },
    [setSearchParams],
  );

  const navigateViewer = useCallback(
    (slug: string, width: number) => {
      setSearchParams({ board: slug, w: String(width) });
    },
    [setSearchParams],
  );

  const closeViewer = useCallback(() => {
    setSearchParams({});
  }, [setSearchParams]);

  // Focus returns to the board that opened the viewer.
  const wasOpen = useRef(false);
  useEffect(() => {
    if (viewerSlug) {
      wasOpen.current = true;
      return;
    }
    if (!wasOpen.current) return;
    wasOpen.current = false;
    const key = openerRef.current;
    if (!key) return;
    document
      .querySelector<HTMLElement>(`[data-board-open="${CSS.escape(key)}"]`)
      ?.focus();
  }, [viewerSlug]);

  const handleBoardChanged = useCallback((board: DesignBoard) => {
    setLoaded((prev) => ({ ...prev, [board.id]: board }));
    setSummaries((prev) =>
      prev.map((item) =>
        item.id === board.id ? { ...item, updated_at: board.updated_at } : item,
      ),
    );
  }, []);

  async function handleCreate() {
    if (!orgId || !projectId) return;
    setCreating(true);
    setError(null);
    try {
      await upsertDesignSystem(orgId, projectId, {});
      await load();
    } catch (err) {
      setError(userMessage(err, WEB_ERROR.CREATE, { thing: 'this design system' }));
      setErrorCode(WEB_ERROR.CREATE);
    } finally {
      setCreating(false);
    }
  }

  if (!orgId || !projectId) {
    return <Navigate to="/organizations" replace />;
  }

  if (forbidden) {
    return (
      <div className="page-shell">
        <header className="page-header">
          <h1>Design system</h1>
          <ErrorAlert code={ACL_PROJECT}>{catalogMessage(ACL_PROJECT)}</ErrorAlert>
          <div className="page-links">
            <Link to="/organizations" className="text-link">
              Back to organizations
            </Link>
          </div>
        </header>
      </div>
    );
  }

  const viewerOpen = Boolean(viewerSlug && design && ready);

  return (
    <div className="diagram-editor-page ds-page">
      <header className="diagram-editor-header">
        <div className="diagram-editor-header-main">
          <Link to="/design-systems" className="text-link">
            Back to design systems
          </Link>
          <h1 className="wireframe-preview-title">
            {design?.title ?? 'Design system'}
          </h1>
        </div>
        {design && (
          <div className="diagram-editor-header-actions">
            <ChoiceGroup
              name="ds-page-filter"
              label="Show pages"
              value={filter}
              options={FILTER_OPTIONS}
              onChange={(value) => setFilter(value as PageFilter)}
            />
          </div>
        )}
      </header>

      <main className="ds-main" {...(viewerOpen ? { inert: true } : {})}>
        {loading && <p className="status-message">Loading design system...</p>}
        {error && <ErrorAlert code={errorCode}>{error}</ErrorAlert>}

        {!loading && !error && !design && (
          <div className="diagrams-empty">
            <p className="status-message">
              This project has no design system yet.
            </p>
            <button
              type="button"
              className="btn btn-primary"
              disabled={creating}
              onClick={() => void handleCreate()}
            >
              {creating ? 'Creating...' : 'New design system'}
            </button>
          </div>
        )}

        {design && ready && (
          <DesignCanvas
            design={design}
            components={components}
            pages={pages}
            loaded={loaded}
            componentBoards={componentBoards}
            openCounts={openCounts}
            onNeedBoard={needBoard}
            onOpen={openViewer}
          />
        )}
      </main>

      {viewerOpen && design && viewerSlug && (
        <BoardViewer
          key={viewerSlug}
          orgId={orgId}
          projectId={projectId}
          design={design}
          boards={summaries}
          componentBoards={componentBoards}
          slug={viewerSlug}
          width={viewerWidth}
          onNavigate={navigateViewer}
          onWidthChange={(width) => navigateViewer(viewerSlug, width)}
          onClose={closeViewer}
          onBoardChanged={handleBoardChanged}
        />
      )}
    </div>
  );
}
