import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ErrorAlert } from '../ErrorAlert';
import { ChoiceGroup } from '../ChoiceGroup';
import {
  createDesignComment,
  fetchDesignBoard,
  fetchDesignComments,
  restoreDesignRevision,
  updateDesignComment,
} from '../../lib/api/designSystem';
import type {
  DesignBoard,
  DesignBoardSummary,
  DesignComment,
  DesignRevision,
  DesignSystem,
} from '../../types/designSystem';
import { BoardFrame } from './BoardFrame';
import { CommentsLayer } from './CommentsLayer';
import { HistoryPanel } from './HistoryPanel';

interface BoardViewerProps {
  orgId: string;
  projectId: string;
  design: DesignSystem;
  boards: DesignBoardSummary[];
  componentBoards: DesignBoard[];
  slug: string;
  width: number;
  onNavigate: (slug: string, width: number) => void;
  onWidthChange: (width: number) => void;
  onClose: () => void;
  onBoardChanged: (board: DesignBoard) => void;
}

export function BoardViewer({
  orgId,
  projectId,
  design,
  boards,
  componentBoards,
  slug,
  width,
  onNavigate,
  onWidthChange,
  onClose,
  onBoardChanged,
}: BoardViewerProps) {
  const summary = boards.find((item) => item.slug === slug);
  const boardId = summary?.id;
  const [board, setBoard] = useState<DesignBoard | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [comments, setComments] = useState<DesignComment[]>([]);
  const [commenting, setCommenting] = useState(false);
  const [showResolved, setShowResolved] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [preview, setPreview] = useState<DesignRevision | null>(null);
  const [restoring, setRestoring] = useState(false);
  const [restored, setRestored] = useState(false);
  const [height, setHeight] = useState(240);
  const [scale, setScale] = useState(1);
  const stageRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    closeRef.current?.focus();
  }, []);

  useEffect(() => {
    if (!boardId) return;
    let cancelled = false;
    setBoard(null);
    setError(null);
    setPreview(null);
    setComments([]);
    setCommenting(false);
    setHeight(240);
    Promise.all([
      fetchDesignBoard(orgId, projectId, boardId),
      fetchDesignComments(orgId, projectId, { boardId }),
    ])
      .then(([loadedBoard, loadedComments]) => {
        if (cancelled) return;
        setBoard(loadedBoard);
        setComments(loadedComments);
      })
      .catch(() => {
        if (!cancelled) setError('Could not load this board. Try again.');
      });
    return () => {
      cancelled = true;
    };
  }, [orgId, projectId, boardId]);

  // Escape closes the viewer unless a popover or form inside it handles it.
  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape' && !event.defaultPrevented) onClose();
    }
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  useEffect(() => {
    const stage = stageRef.current;
    if (!stage || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => {
      setScale(Math.min(1, (stage.clientWidth - 32) / width));
    });
    observer.observe(stage);
    return () => observer.disconnect();
  }, [width, board]);

  // Prototype links: a page link moves to that page at the same width.
  const frameRef = useRef<HTMLDivElement>(null);
  const [missingSlug, setMissingSlug] = useState<string | null>(null);
  useEffect(() => {
    setMissingSlug(null);
  }, [slug, width]);
  useEffect(() => {
    function onMessage(event: MessageEvent) {
      const frame = frameRef.current?.querySelector('iframe');
      if (!frame || event.source !== frame.contentWindow) return;
      const data = event.data as { type?: string; slug?: string } | null;
      if (data?.type !== 'arc-ds-navigate' || typeof data.slug !== 'string') return;
      const target = boards.find(
        (item) => item.kind === 'page' && item.slug === data.slug,
      );
      if (target) onNavigate(target.slug, width);
      else setMissingSlug(data.slug);
    }
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [boards, onNavigate, width]);

  const visibleComments = useMemo(
    () =>
      comments.filter(
        (item) =>
          item.breakpoint === width && (showResolved || item.status === 'open'),
      ),
    [comments, width, showResolved],
  );

  const handleCreate = useCallback(
    async (input: { x_pct: number; y_pct: number; body: string }) => {
      if (!boardId) return;
      const created = await createDesignComment(orgId, projectId, boardId, {
        breakpoint: width,
        ...input,
      });
      setComments((prev) => [...prev, created]);
    },
    [orgId, projectId, boardId, width],
  );

  const handleStatus = useCallback(
    async (
      comment: DesignComment,
      status: 'open' | 'resolved',
      note: string,
    ) => {
      const updated = await updateDesignComment(orgId, projectId, comment.id, {
        status,
        ...(status === 'resolved' && note ? { resolution_note: note } : {}),
      });
      setComments((prev) =>
        prev.map((item) => (item.id === updated.id ? updated : item)),
      );
    },
    [orgId, projectId],
  );

  async function handleRestore(revisionId: string) {
    if (!boardId) return;
    setRestoring(true);
    setError(null);
    try {
      const updated = await restoreDesignRevision(
        orgId,
        projectId,
        boardId,
        revisionId,
      );
      setBoard(updated);
      setPreview(null);
      onBoardChanged(updated);
      setRestored(true);
      window.setTimeout(() => setRestored(false), 3000);
    } catch {
      setError('Could not restore that version. Try again.');
    } finally {
      setRestoring(false);
    }
  }

  const shown = board && preview ? { ...board, html: preview.html } : board;

  return (
    <div
      className="ds-viewer"
      role="dialog"
      aria-modal="true"
      aria-label={summary ? `${summary.name} full screen` : 'Board viewer'}
    >
      <header className="ds-viewer-header">
        <button
          ref={closeRef}
          type="button"
          className="btn btn-secondary"
          onClick={onClose}
        >
          Close
        </button>
        <h2 className="ds-viewer-title">{summary?.name ?? slug}</h2>
        <ChoiceGroup
          name="ds-viewer-width"
          label="Width"
          value={String(width)}
          options={design.breakpoints.map((bp) => ({
            value: String(bp),
            label: `${bp}px`,
          }))}
          onChange={(value) => onWidthChange(Number(value))}
        />
        <div className="ds-viewer-actions">
          <button
            type="button"
            className="btn btn-secondary"
            aria-pressed={commenting}
            disabled={!board || Boolean(preview)}
            onClick={() => setCommenting((value) => !value)}
          >
            Comment
          </button>
          <label className="ds-inline-check">
            <input
              type="checkbox"
              checked={showResolved}
              onChange={(event) => setShowResolved(event.target.checked)}
            />
            Show resolved
          </label>
          <button
            type="button"
            className="btn btn-secondary"
            aria-pressed={historyOpen}
            disabled={!board}
            onClick={() => {
              setHistoryOpen((value) => !value);
              setPreview(null);
            }}
          >
            History
          </button>
        </div>
      </header>

      {preview && (
        <p className="ds-preview-banner" role="status">
          Previewing the version from {new Date(preview.created_at).toLocaleString()}.
          Pick Restore this version in History to keep it.
        </p>
      )}
      {error && <ErrorAlert>{error}</ErrorAlert>}

      <div className="ds-viewer-body">
        <div className="ds-viewer-stage" ref={stageRef}>
          {!summary && (
            <p className="status-message" role="alert">
              Page &quot;{slug}&quot; does not exist in this design system.
            </p>
          )}
          {summary && !board && !error && (
            <p className="status-message">Loading board...</p>
          )}
          {missingSlug && (
            <p className="status-message" role="alert">
              Page &quot;{missingSlug}&quot; does not exist in this design system.
            </p>
          )}
          {shown && (
            <div
              className="ds-viewer-frame-box"
              style={{ width: width * scale, height: height * scale }}
            >
              <div
                ref={frameRef}
                className="ds-viewer-frame"
                style={{
                  width,
                  height,
                  transform: `scale(${scale})`,
                }}
              >
                <BoardFrame
                  design={design}
                  board={shown}
                  components={componentBoards}
                  width={width}
                  prototype
                  title={`${shown.name} at ${width}px`}
                  onHeight={setHeight}
                />
              </div>
              {!preview && (
                <CommentsLayer
                  comments={visibleComments}
                  commenting={commenting}
                  onCreate={handleCreate}
                  onSetStatus={handleStatus}
                />
              )}
            </div>
          )}
        </div>
        {historyOpen && boardId && (
          <HistoryPanel
            orgId={orgId}
            projectId={projectId}
            boardId={boardId}
            version={board?.updated_at ?? ''}
            previewId={preview?.id ?? null}
            restoring={restoring}
            onPreview={setPreview}
            onRestore={(id) => void handleRestore(id)}
            onClose={() => {
              setHistoryOpen(false);
              setPreview(null);
            }}
          />
        )}
      </div>
      {restored && (
        <div className="undo-toast" role="status" aria-live="polite">
          <span className="undo-toast-message">Restored</span>
        </div>
      )}
    </div>
  );
}
