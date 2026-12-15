import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { Link, Navigate, useParams } from 'react-router-dom';
import { Canvas, type CanvasHandle, type DesignTool } from '../components/design/Canvas';
import { ConflictBanner } from '../components/design/ConflictBanner';
import { LayersPanel } from '../components/design/LayersPanel';
import { PagesPanel } from '../components/design/PagesPanel';
import { PropertiesPanel } from '../components/design/PropertiesPanel';
import { SaveIndicator } from '../components/design/SaveIndicator';
import { Toolbar } from '../components/design/Toolbar';
import { useAutosave } from '../components/design/useAutosave';
import { useDesignShortcuts } from '../components/design/useDesignShortcuts';
import { Button } from '../components/Button';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { ErrorAlert } from '../components/ErrorAlert';
import { RedoIcon, UndoIcon } from '../components/icons';
import { SHELL_MOBILE_QUERY, useMediaQuery } from '../hooks/useMediaQuery';
import { ApiError } from '../lib/api/client';
import {
  createDesignPage,
  deleteDesignPage,
  fetchDesign,
  fetchDesignPage,
  fetchDesignPages,
  saveDesignDoc,
  updateDesignPage,
  uploadDesignAsset,
  upsertDesign,
} from '../lib/api/design';
import {
  editorReducer,
  indexDoc,
  initialEditorState,
  type NodePatch,
} from '../lib/design/editorReducer';
import { unionRect } from '../lib/design/geometry';
import { defaultFlex } from '../lib/design/layout';
import { createNode } from '../lib/design/nodeDefaults';
import { catalogMessage, userMessage, WEB_ERROR } from '../lib/errors/messages';
import type { Design, DesignBoolOp, DesignNode, DesignPageSummary } from '../types/design';

const ACL_PROJECT = 'ERR-ARC-ACL-02';
const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'];
const IMAGE_ERROR = 'Only PNG, JPEG, WebP or GIF images can be added.';

export function ProjectDesignEditorPage() {
  const { orgId, projectId } = useParams();
  const readOnly = useMediaQuery(SHELL_MOBILE_QUERY);
  const [design, setDesign] = useState<Design | null>(null);
  const [pages, setPages] = useState<DesignPageSummary[]>([]);
  const [pageId, setPageId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [errorCode, setErrorCode] = useState<string | undefined>();
  const [forbidden, setForbidden] = useState(false);
  const [creating, setCreating] = useState(false);
  const [editor, dispatch] = useReducer(editorReducer, undefined, () => initialEditorState());
  const [tool, setTool] = useState<DesignTool>('select');
  const [zoom, setZoom] = useState(1);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [imageMessage, setImageMessage] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<DesignPageSummary | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const canvasRef = useRef<CanvasHandle>(null);
  const pickerRef = useRef<(() => void) | null>(null);
  const clipboard = useRef<{ nodes: DesignNode[]; parentId: string | null; x: number; y: number } | null>(null);
  const newTextId = useRef<string | null>(null);
  const editingRef = useRef<string | null>(null);
  editingRef.current = editingId;

  const save = useCallback(
    (id: string, doc: Parameters<typeof saveDesignDoc>[3], version: number) =>
      saveDesignDoc(orgId ?? '', projectId ?? '', id, doc, version),
    [orgId, projectId],
  );
  const autosave = useAutosave({ pageId, doc: editor.doc, save, enabled: !readOnly });

  const index = useMemo(() => indexDoc(editor.doc), [editor.doc]);
  const selected = useMemo(
    () => editor.selection.map((id) => index.get(id)?.node).filter((n): n is DesignNode => Boolean(n)),
    [editor.selection, index],
  );
  const currentPage = pages.find((p) => p.id === pageId) ?? null;

  const fail = useCallback((err: unknown, code: string, thing: string) => {
    if (err instanceof ApiError && err.code === ACL_PROJECT) {
      setForbidden(true);
      return;
    }
    setError(userMessage(err, code, { thing }));
    setErrorCode(code);
  }, []);

  const openPage = useCallback(
    async (id: string) => {
      if (!orgId || !projectId) return;
      try {
        await autosave.flush();
        const page = await fetchDesignPage(orgId, projectId, id);
        setEditingId(null);
        setTool('select');
        dispatch({ type: 'load', doc: page.doc });
        autosave.reset(page.doc, page.version);
        setPageId(id);
      } catch (err) {
        fail(err, WEB_ERROR.LOAD, 'this page');
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [orgId, projectId, autosave.flush, autosave.reset, fail],
  );

  const load = useCallback(async () => {
    if (!orgId || !projectId) return;
    setLoading(true);
    setError(null);
    setErrorCode(undefined);
    setForbidden(false);
    try {
      const found = await fetchDesign(orgId, projectId);
      setDesign(found);
      if (found) {
        const list = await fetchDesignPages(orgId, projectId);
        setPages(list);
        const first = list.find((p) => p.kind === 'screen') ?? list[0];
        if (first) await openPage(first.id);
      }
    } catch (err) {
      fail(err, WEB_ERROR.LOAD, 'this design');
    } finally {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [orgId, projectId]);

  useEffect(() => {
    void load();
  }, [load]);

  async function handleCreate() {
    if (!orgId || !projectId) return;
    setCreating(true);
    setError(null);
    try {
      await upsertDesign(orgId, projectId, {});
      await load();
    } catch (err) {
      fail(err, WEB_ERROR.CREATE, 'this design');
    } finally {
      setCreating(false);
    }
  }

  async function addPage(name: string) {
    if (!orgId || !projectId) return;
    try {
      const page = await createDesignPage(orgId, projectId, name);
      setPages((prev) => [
        ...prev,
        { id: page.id, name: page.name, kind: page.kind, sort_order: page.sort_order, version: page.version, updated_at: page.updated_at },
      ]);
      await openPage(page.id);
    } catch (err) {
      fail(err, WEB_ERROR.CREATE, 'this page');
    }
  }

  async function renamePage(id: string, name: string) {
    if (!orgId || !projectId) return;
    try {
      const updated = await updateDesignPage(orgId, projectId, id, { name });
      setPages((prev) => prev.map((p) => (p.id === id ? { ...p, name: updated.name } : p)));
    } catch (err) {
      fail(err, WEB_ERROR.SAVE, 'this page');
    }
  }

  async function reorderPage(id: string, toIndex: number) {
    if (!orgId || !projectId) return;
    const from = pages.findIndex((p) => p.id === id);
    const to = Math.max(1, Math.min(toIndex, pages.length - 1));
    if (from < 1 || from === to) return;
    const next = [...pages];
    const [moved] = next.splice(from, 1);
    next.splice(to, 0, moved);
    setPages(next.map((p, i) => ({ ...p, sort_order: i })));
    try {
      for (let i = Math.min(from, to); i <= Math.max(from, to); i += 1) {
        await updateDesignPage(orgId, projectId, next[i].id, { sort_order: i });
      }
    } catch (err) {
      fail(err, WEB_ERROR.SAVE, 'the page order');
      setPages(await fetchDesignPages(orgId, projectId));
    }
  }

  async function confirmDelete() {
    if (!orgId || !projectId || !deleting) return;
    setDeleteBusy(true);
    try {
      await deleteDesignPage(orgId, projectId, deleting.id);
      const rest = pages.filter((p) => p.id !== deleting.id);
      setPages(rest);
      setDeleting(null);
      if (deleting.id === pageId) {
        const fallback = rest.find((p) => p.kind === 'screen') ?? rest[0];
        if (fallback) await openPage(fallback.id);
      }
      requestAnimationFrame(() =>
        document.querySelector<HTMLElement>('.design-page-main[aria-current]')?.focus(),
      );
    } catch (err) {
      setDeleting(null);
      fail(err, WEB_ERROR.DELETE, 'this page');
    } finally {
      setDeleteBusy(false);
    }
  }

  async function reloadFromServer() {
    if (!orgId || !projectId || !pageId) return;
    try {
      const page = await fetchDesignPage(orgId, projectId, pageId);
      dispatch({ type: 'load', doc: page.doc });
      autosave.reset(page.doc, page.version);
    } catch (err) {
      fail(err, WEB_ERROR.LOAD, 'this page');
    }
  }

  const startEdit = useCallback((id: string, isNew: boolean) => {
    newTextId.current = isNew ? id : null;
    setEditingId(id);
  }, []);

  const focusCanvas = useCallback(
    () => requestAnimationFrame(() => document.querySelector<HTMLElement>('.design-canvas')?.focus()),
    [],
  );

  const commitText = useCallback((id: string, content: string) => {
    if (editingRef.current !== id) return;
    focusCanvas();
    const isNew = newTextId.current === id;
    newTextId.current = null;
    setEditingId(null);
    if (content.trim() === '') {
      // A text that was never filled in leaves no trace in history.
      dispatch(isNew ? { type: 'undo' } : { type: 'delete', ids: [id] });
      return;
    }
    dispatch({
      type: 'update',
      id,
      amend: isNew,
      patch: (n) => (n.text ? { text: { ...n.text, content } } : {}),
    });
  }, [focusCanvas]);

  async function addImage(file: File) {
    if (!orgId || !projectId || readOnly) return;
    if (!IMAGE_TYPES.includes(file.type)) {
      setImageMessage(IMAGE_ERROR);
      return;
    }
    setImageMessage('Adding image…');
    try {
      const asset = await uploadDesignAsset(orgId, projectId, file);
      const place = canvasRef.current?.getPlacement() ?? { parentId: null, x: 0, y: 0, parentSize: null };
      let w = asset.width ?? 320;
      let h = asset.height ?? 240;
      if (place.parentSize) {
        const k = Math.min(1, place.parentSize.w / w, place.parentSize.h / h);
        w *= k;
        h *= k;
      }
      const node = createNode('image', {
        name: file.name.replace(/\.[^.]+$/, '') || 'Image',
        x: place.parentSize ? Math.max(0, place.x - w / 2) : place.x - w / 2,
        y: place.parentSize ? Math.max(0, place.y - h / 2) : place.y - h / 2,
        w: Math.round(w),
        h: Math.round(h),
        image: { assetId: asset.id, fit: 'fill' },
      });
      dispatch({ type: 'add', node, parentId: place.parentId });
      setImageMessage(null);
    } catch (err) {
      setImageMessage(err instanceof Error ? err.message : IMAGE_ERROR);
    }
  }

  const update = (ids: string[], patch: NodePatch) => dispatch({ type: 'updateMany', ids, patch });

  const shiftOrder = (delta: 1 | -1) => {
    for (const id of editor.selection) {
      const info = index.get(id);
      if (!info) continue;
      const siblings = info.parentId ? (index.get(info.parentId)?.node.children ?? []) : editor.doc.nodes;
      const at = siblings.findIndex((n) => n.id === id);
      const target = delta === 1 ? at + 2 : at - 1;
      if ((delta === 1 && at < siblings.length - 1) || (delta === -1 && at > 0)) {
        dispatch({ type: 'reorder', id, parentId: info.parentId, index: target });
      }
    }
  };

  const copy = () => {
    const first = index.get(editor.selection[0]);
    if (!first) return;
    const picked = editor.selection
      .map((id) => index.get(id))
      .filter((i) => i && i.parentId === first.parentId)
      .map((i) => i!.node);
    const box = unionRect(picked.map((n) => ({ x: n.x, y: n.y, w: n.w, h: n.h })));
    if (box) clipboard.current = { nodes: picked, parentId: first.parentId, x: box.x, y: box.y };
  };

  const paste = () => {
    const clip = clipboard.current;
    if (!clip) return;
    const parentId = clip.parentId && index.has(clip.parentId) ? clip.parentId : null;
    clip.x += 10;
    clip.y += 10;
    dispatch({ type: 'paste', nodes: clip.nodes, at: { x: clip.x, y: clip.y, parentId } });
  };

  const booleanize = (op: DesignBoolOp) => {
    if (editor.selection.length >= 2) dispatch({ type: 'booleanize', ids: editor.selection, op });
  };

  /** A lone board gets the layout itself; anything else is wrapped in a new flex board. */
  const addFlexLayout = () => {
    if (editor.selection.length === 0) return;
    const only = editor.selection.length === 1 ? index.get(editor.selection[0]) : undefined;
    if (only?.node.type === 'board') {
      if (!only.node.layout) dispatch({ type: 'setLayout', boardId: only.node.id, layout: defaultFlex() });
    } else {
      dispatch({ type: 'wrapInFlexLayout', ids: editor.selection });
    }
  };

  useDesignShortcuts({
    enabled: !readOnly && Boolean(pageId) && !editingId,
    hasSelection: editor.selection.length > 0,
    setTool,
    pickImage: () => pickerRef.current?.(),
    group: () => editor.selection.length > 0 && dispatch({ type: 'group', ids: editor.selection }),
    ungroup: () => dispatch({ type: 'ungroup', id: editor.selection[0] }),
    duplicate: () => dispatch({ type: 'duplicate', ids: editor.selection }),
    copy,
    paste,
    remove: () => {
      dispatch({ type: 'delete', ids: editor.selection });
      focusCanvas();
    },
    undo: () => dispatch({ type: 'undo' }),
    redo: () => dispatch({ type: 'redo' }),
    forward: () => shiftOrder(1),
    backward: () => shiftOrder(-1),
    nudge: (dx, dy) => dispatch({ type: 'move', ids: editor.selection, dx, dy }),
    escape: () => {
      if (canvasRef.current?.cancelGesture()) return;
      if (tool !== 'select') setTool('select');
      else dispatch({ type: 'select', ids: [] });
    },
    boolean: booleanize,
    editPath: () => {
      canvasRef.current?.editSelectedPath();
    },
    zoom100: () => canvasRef.current?.zoomTo100(),
    zoomFit: () => canvasRef.current?.fit(),
    addFlexLayout,
  });

  if (!orgId || !projectId) return <Navigate to="/organizations" replace />;

  if (forbidden) {
    return (
      <div className="page-shell">
        <header className="page-header">
          <h1>Design</h1>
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

  const ready = Boolean(design && pageId && !loading);
  const canGroup = selected.length > 0 && !readOnly;

  return (
    <div className={`design-editor-page${readOnly ? ' is-readonly' : ''}`}>
      <header className="design-editor-header">
        <div className="design-editor-title">
          <Link to="/designs" className="text-link">
            Back to designs
          </Link>
          <h1>{design?.title ?? 'Design'}</h1>
        </div>
        {ready && (
          <div className="design-editor-actions">
            {!readOnly && (
              <div className="design-header-group" role="group" aria-label="History">
                <Button size="sm" variant="secondary" disabled={editor.past.length === 0} onClick={() => dispatch({ type: 'undo' })} title="Undo (Ctrl+Z)">
                  <UndoIcon className="arc-icon" />
                  <span className="sr-only">Undo</span>
                </Button>
                <Button size="sm" variant="secondary" disabled={editor.future.length === 0} onClick={() => dispatch({ type: 'redo' })} title="Redo (Ctrl+Shift+Z)">
                  <RedoIcon className="arc-icon" />
                  <span className="sr-only">Redo</span>
                </Button>
              </div>
            )}
            <div className="design-header-group" role="group" aria-label="Zoom">
              <Button size="sm" variant="secondary" onClick={() => canvasRef.current?.zoomBy(1 / 1.25)}>
                −<span className="sr-only">Zoom out</span>
              </Button>
              <button type="button" className="design-zoom-value" onClick={() => canvasRef.current?.zoomTo100()} title="Zoom to 100% (Shift+0)">
                {Math.round(zoom * 100)}%
              </button>
              <Button size="sm" variant="secondary" onClick={() => canvasRef.current?.zoomBy(1.25)}>
                +<span className="sr-only">Zoom in</span>
              </Button>
              <Button size="sm" variant="secondary" onClick={() => canvasRef.current?.fit()} title="Zoom to fit (Shift+1)">
                Fit
              </Button>
            </div>
            {!readOnly && <SaveIndicator status={autosave.status} />}
          </div>
        )}
      </header>

      {readOnly && ready && (
        <p className="design-readonly-note" role="note">
          Editing needs a larger screen
        </p>
      )}
      {autosave.conflict && (
        <ConflictBanner conflict={autosave.conflict} onReload={() => void reloadFromServer()} onKeepMine={autosave.keepMine} />
      )}

      {loading && <p className="status-message design-status">Loading design...</p>}
      {error && (
        <div className="design-status">
          <ErrorAlert code={errorCode}>{error}</ErrorAlert>
        </div>
      )}

      {!loading && !error && !design && (
        <div className="diagrams-empty">
          <p className="status-message">This project has no design yet.</p>
          <Button disabled={creating} onClick={() => void handleCreate()}>
            {creating ? 'Creating...' : 'New design'}
          </Button>
        </div>
      )}

      {ready && (
        <div className="design-editor-body">
          <div className="design-left">
            <PagesPanel
              pages={pages}
              currentId={pageId}
              readOnly={readOnly}
              onSelect={(id) => void openPage(id)}
              onAdd={(name) => void addPage(name)}
              onRename={(id, name) => void renamePage(id, name)}
              onDelete={setDeleting}
              onReorder={(id, to) => void reorderPage(id, to)}
            />
            {!readOnly && (
              <LayersPanel
                doc={editor.doc}
                selection={editor.selection}
                readOnly={readOnly}
                onSelect={(ids) => dispatch({ type: 'select', ids })}
                onRename={(id, name) => dispatch({ type: 'update', id, patch: { name } })}
                onToggle={(id, key) =>
                  dispatch({ type: 'update', id, patch: (n) => ({ [key]: !n[key] }) })
                }
                onReorder={(id, parentId, at) => dispatch({ type: 'reorder', id, parentId, index: at })}
              />
            )}
          </div>
          <main className="design-center">
            {!readOnly && (
              <Toolbar
                tool={tool}
                onToolChange={setTool}
                onImageFile={(file) => void addImage(file)}
                onGroup={() => dispatch({ type: 'group', ids: editor.selection })}
                canGroup={canGroup}
                onBoolean={booleanize}
                canBoolean={editor.selection.length >= 2}
                message={editor.error ?? imageMessage}
                pickerRef={pickerRef}
              />
            )}
            <Canvas
              ref={canvasRef}
              editor={editor}
              dispatch={dispatch}
              tool={tool}
              onToolChange={setTool}
              readOnly={readOnly}
              orgId={orgId}
              projectId={projectId}
              editingId={editingId}
              onEditText={startEdit}
              onTextCommit={commitText}
              fitKey={pageId ?? ''}
              onZoomChange={setZoom}
            />
          </main>
          {!readOnly && (
            <PropertiesPanel
              nodes={selected}
              pageName={currentPage?.name ?? 'Page'}
              onUpdate={update}
              onBooleanOp={(id, op) => dispatch({ type: 'setBooleanOp', id, op })}
              onFlatten={(id) => dispatch({ type: 'flatten', id })}
              onDuplicateAtSize={(id, width) => dispatch({ type: 'duplicateBoardAtSize', boardId: id, width })}
              parentOf={(id) => {
                const parent = index.get(index.get(id)?.parentId ?? '');
                return parent?.node.type === 'board' ? parent.node : null;
              }}
              onAddFlex={addFlexLayout}
              onSetLayout={(boardId, layout) => dispatch({ type: 'setLayout', boardId, layout })}
              onSetLayoutItem={(id, patch) => dispatch({ type: 'setLayoutItem', id, patch })}
              onSetConstraints={(id, constraints) => dispatch({ type: 'setConstraints', id, constraints })}
            />
          )}
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleting)}
        title="Delete page"
        description={`Delete page "${deleting?.name ?? ''}"? Everything on it will be removed.`}
        confirmLabel="Delete page"
        variant="danger"
        loading={deleteBusy}
        onConfirm={() => void confirmDelete()}
        onCancel={() => setDeleting(null)}
      />
    </div>
  );
}
