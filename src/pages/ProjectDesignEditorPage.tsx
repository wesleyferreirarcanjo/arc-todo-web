import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { Link, Navigate, useParams } from 'react-router-dom';
import { Canvas, type CanvasHandle, type DesignTool } from '../components/design/Canvas';
import { CommentsLayer, pinPosition, type PinPoint } from '../components/design/CommentsLayer';
import { CommentsPanel } from '../components/design/CommentsPanel';
import { ConflictBanner } from '../components/design/ConflictBanner';
import { HistoryPanel, HistoryPreviewBar } from '../components/design/HistoryPanel';
import { LayersPanel } from '../components/design/LayersPanel';
import { AssetsPanel } from '../components/design/AssetsPanel';
import { fetchProjectTasks } from '../lib/api/todos';
import { PagesPanel } from '../components/design/PagesPanel';
import { PropertiesPanel } from '../components/design/PropertiesPanel';
import { ReviewPins, ReviewTray, type ReviewTrayHandle } from '../components/design/ReviewTray';
import { DesignPreview } from '../components/design/DesignPreview';
import { NeedsChanges, usePageSignOff } from '../components/design/ReviewStatus';
import { ChecksList } from '../components/design/ChecksList';
import { useDesignChecks } from '../components/design/useDesignChecks';
import { PresentDialog } from '../components/design/PresentDialog';
import { FindPageDialog, useRecentPages } from '../components/design/FindPageDialog';
import { folderPath } from '../lib/design/findPages';
import { DesignEditorHeader, ViewLabelActions } from '../components/design/DesignEditorHeader';
import { MotionTimeline } from '../components/design/MotionTimeline';
import { Toolbar } from '../components/design/Toolbar';
import { useAutosave } from '../components/design/useAutosave';
import { useDesignComments } from '../components/design/useDesignComments';
import { useDesignHistory } from '../components/design/useDesignHistory';
import { useDesignReview } from '../components/design/useDesignReview';
import { useDesignShortcuts } from '../components/design/useDesignShortcuts';
import { pageToOpen, useDesignLocation } from '../components/design/useDesignLocation';
import { BoardList, useBoardNav } from '../components/design/BoardList';
import { DesignViewer, useTrayOpen } from '../components/design/DesignViewer';
import { useDesignChanges } from '../components/design/useDesignChanges';
import { ChangeBanner } from '../components/design/ChangeBanner';
import { ViewRail } from '../components/design/ViewRail';
import { Button, ConfirmDialog, EmptyState, Notice, Tabs } from 'arc-frontend/react';
import { useAuth } from '../context/AuthContext';
import { SHELL_MOBILE_QUERY, useMediaQuery } from '../hooks/useMediaQuery';
import { ApiError } from '../lib/api/client';
import {
  createDesignPage,
  createDesignVersion,
  DesignConflictError,
  deleteDesignPage,
  fetchDesign,
  fetchDesignComponents,
  fetchDesignPage,
  fetchDesignPages,
  fetchDesignOrganization,
  organizeDesign,
  restoreDesignVersion,
  saveDesignDoc,
  updateDesignComponent,
  updateDesignPage,
  uploadDesignAsset,
  uploadDesignFont,
  upsertDesign,
} from '../lib/api/design';
import {
  CYCLE_MESSAGE,
  collectMains,
  createInstanceNode,
  docHasCycle,
  fullName,
  mergeComponents,
  overridePatch,
  renameInTree,
  resolveDoc,
  splitName,
  wouldCreateCycle,
} from '../lib/design/components';
import {
  editorReducer,
  indexDoc,
  initialEditorState,
  type EditorAction,
  type NodePatch,
} from '../lib/design/editorReducer';
import { withContent } from '../lib/design/effects';
import { fontFromFileName, useDesignFonts } from '../lib/design/fonts';
import { unionRect } from '../lib/design/geometry';
import { defaultFlex } from '../lib/design/layout';
import { createNode, newId } from '../lib/design/nodeDefaults';
import { catalogMessage, userMessage, WEB_ERROR } from '../lib/errors/messages';
import type {
  Design,
  DesignBoolOp,
  DesignComponent,
  DesignDoc,
  DesignNode,
  DesignPageSummary,
  DesignOrganization,
  DesignOrganizationAction,
} from '../types/design';

const ACL_PROJECT = 'ERR-ARC-ACL-02';
const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'];
const IMAGE_ERROR = 'Only PNG, JPEG, WebP or GIF images can be added.';
const GUARDED = new Set<EditorAction['type']>(['add', 'paste', 'duplicate', 'reorder', 'swap', 'duplicateBoardAtSize', 'replaceDoc']);

const LEFT_TABS = [{ id: 'layers', label: 'Layers' }, { id: 'assets', label: 'Assets' }];

export function ProjectDesignEditorPage() {
  const { orgId, projectId } = useParams();
  const readOnly = useMediaQuery(SHELL_MOBILE_QUERY);
  const { page: wanted, board: urlBoard, mode: urlMode, set: setLocation } = useDesignLocation();
  // Below 1024px the page is always View; Edit is reachable only on larger screens (BR-DESIGN-05).
  const edit = !readOnly && urlMode === 'edit';
  const [trayOpen, setTrayOpen] = useTrayOpen();
  const [design, setDesign] = useState<Design | null>(null);
  const fontsReady = useDesignFonts(orgId, projectId, design?.fonts);
  const [pages, setPages] = useState<DesignPageSummary[]>([]);
  const [organization, setOrganization] = useState<DesignOrganization>({ folders: [], tags: [] });
  const [tasks, setTasks] = useState<Awaited<ReturnType<typeof fetchProjectTasks>>>([]);
  /** Page whose doc is loaded in the editor; the URL `page` is the requested one. */
  const [pageId, setPageId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [errorCode, setErrorCode] = useState<string | undefined>();
  const [forbidden, setForbidden] = useState(false);
  const [creating, setCreating] = useState(false);
  const [editor, rawDispatch] = useReducer(editorReducer, undefined, () => initialEditorState());
  const [serverComps, setServerComps] = useState<DesignComponent[]>([]);
  const [leftTab, setLeftTab] = useState<'layers' | 'assets'>('layers');
  const [notice, setNotice] = useState<string | null>(null);
  const [tool, setTool] = useState<DesignTool>('select');
  const [zoom, setZoom] = useState(1);
  const [playing, setPlaying] = useState(false);
  const [presenting, setPresenting] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [imageMessage, setImageMessage] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<DesignPageSummary | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [panel, setPanel] = useState<'edit' | 'comments' | 'history' | 'review'>('edit');
  const [draftPin, setDraftPin] = useState<PinPoint | null>(null);
  const [threadId, setThreadId] = useState<string | null>(null);
  const [restoring, setRestoring] = useState(false);
  const { user } = useAuth();
  const canvasRef = useRef<CanvasHandle>(null);
  const trayRef = useRef<ReviewTrayHandle>(null);
  const pickerRef = useRef<(() => void) | null>(null);
  const clipboard = useRef<{ nodes: DesignNode[]; parentId: string | null; x: number; y: number } | null>(null);
  const newTextId = useRef<string | null>(null);
  const editingRef = useRef<string | null>(null);
  editingRef.current = editingId;

  const refreshComponents = useCallback(async () => {
    if (!orgId || !projectId) return;
    try {
      setServerComps(await fetchDesignComponents(orgId, projectId));
    } catch {
      // Keep the last known list; the next save or page open retries.
    }
  }, [orgId, projectId]);

  const save = useCallback(
    async (id: string, doc: Parameters<typeof saveDesignDoc>[3], version: number) => {
      const result = await saveDesignDoc(orgId ?? '', projectId ?? '', id, doc, version);
      // The person's own saves never mark the page as changed for them.
      setPages((prev) => prev.map((p) => p.id === id ? { ...p, updated_at: result.updated_at, version: result.version,
        seen_version: p.seen_version != null && p.seen_version >= p.version ? result.version : p.seen_version } : p));
      // The server keeps at most one automatic version per 10 minutes; failures never block editing.
      createDesignVersion(orgId ?? '', projectId ?? '', id, { auto: true }).catch((err: unknown) =>
        console.warn('Design: automatic version not saved', err),
      );
      void refreshComponents();
      return result;
    },
    [orgId, projectId, refreshComponents],
  );
  const autosave = useAutosave({ pageId, doc: editor.doc, save, enabled: edit });

  const index = useMemo(() => indexDoc(editor.doc), [editor.doc]);
  const liveMains = useMemo(() => collectMains(editor.doc.nodes), [editor.doc]);
  const componentMap = useMemo(() => mergeComponents(serverComps, liveMains, pageId), [serverComps, liveMains, pageId]);
  const resolvedDoc = useMemo(() => resolveDoc(editor.doc, componentMap, liveMains), [editor.doc, componentMap, liveMains]);
  const resolvedIndex = useMemo(() => indexDoc(resolvedDoc), [resolvedDoc]);
  const selected = useMemo(
    () => editor.selection.map((id) => resolvedIndex.get(id)?.node).filter((n): n is DesignNode => Boolean(n)),
    [editor.selection, resolvedIndex],
  );

  /** Refuses edits that would make a component contain a copy of itself (BR-DESIGN-08). */
  const dispatch = useCallback(
    (action: EditorAction) => {
      if (GUARDED.has(action.type) && liveMains.size > 0) {
        const next = editorReducer(editor, action);
        if (next.doc !== editor.doc && docHasCycle(next.doc, componentMap)) {
          setNotice(CYCLE_MESSAGE);
          return;
        }
      }
      setNotice(null);
      rawDispatch(action);
    },
    [editor, liveMains, componentMap],
  );
  const currentPage = pages.find((p) => p.id === pageId) ?? null;
  const [finding, setFinding] = useState(false);
  const recentPages = useRecentPages(design?.id, pageId);
  /** Board that owns motion for the selection: the selected board, else its nearest board ancestor. */
  const motionBoard = useMemo(() => {
    for (let id: string | undefined = editor.selection[0]?.split('/')[0]; id;) {
      const entry = index.get(id);
      if (!entry) return null;
      if (entry.node.type === 'board') return entry.node;
      id = entry.parentId ?? undefined;
    }
    return null;
  }, [editor.selection, index]);

  const comments = useDesignComments(orgId ?? '', projectId ?? '');
  const history = useDesignHistory(orgId ?? '', projectId ?? '', pageId, panel === 'history');
  const commentsMode = panel === 'comments';
  const previewing = panel === 'history' && history.preview !== null;
  const pageThreads = useMemo(
    () => comments.threads.filter((t) => t.page_id === pageId),
    [comments.threads, pageId],
  );
  const commentCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const t of comments.threads) {
      if (t.status === 'open') counts[t.page_id] = (counts[t.page_id] ?? 0) + 1;
    }
    return counts;
  }, [comments.threads]);
  const browserPages = comments.threads.length
    ? pages.map((p) => ({ ...p, open_comment_count: commentCounts[p.id] ?? 0 })) : pages;
  const signOff = usePageSignOff(orgId, projectId, pageId, setPages);
  const checks = useDesignChecks(orgId, projectId, pageId, editor.doc.nodes, autosave.version());
  const review = useDesignReview({ orgId: orgId ?? '', projectId: projectId ?? '', pageId, enabled: !edit || panel === 'review', base: editor.doc });
  // Review drafts are projected for display only; editor.doc and autosave never see them until Accept.
  // Set only while a draft exists, so the canvas cross-fade runs on Original/Draft switches alone.
  const hasAgentChanges = review.branch.changes.some((c) => c.enabled);
  const reviewDraft = (!edit || panel === 'review') && review.state.view === 'draft' && review.projection.doc !== editor.doc;
  const changes = useDesignChanges({ orgId: orgId ?? '', projectId: projectId ?? '', page: currentPage, version: autosave.version(),
    doc: editor.doc, mode: edit ? 'edit' : 'view', onSeen: (id, seen_version) => setPages((prev) => prev.map((p) => p.id === id ? { ...p, seen_version } : p)) });
  const olderDoc = history.preview?.doc ?? (changes.side === 'before' ? changes.before : null);
  const shownEditor = useMemo(
    () => (olderDoc ? { ...editor, doc: olderDoc, selection: [] } : reviewDraft ? { ...editor, doc: review.projection.doc } : editor),
    [editor, olderDoc, reviewDraft, review.projection.doc],
  );
  const reviewIndex = useMemo(
    () => (reviewDraft ? indexDoc(review.projection.doc) : resolvedIndex),
    [reviewDraft, review.projection.doc, resolvedIndex],
  );
  const { refresh: refreshComments } = comments;
  useEffect(() => {
    if (design) void refreshComments();
  }, [design, refreshComments]);
  useEffect(() => {
    setThreadId(null);
    setDraftPin(null);
  }, [pageId]);

  const fail = useCallback((err: unknown, code: string, thing: string) => {
    if (err instanceof ApiError && err.code === ACL_PROJECT) {
      setForbidden(true);
      return;
    }
    setError(userMessage(err, code, { thing }));
    setErrorCode(code);
  }, []);

  const opening = useRef<string | null>(null);
  /** Loads a page into the editor; `fromUrl` means the URL already names it (reload, Back). */
  const openPage = useCallback(
    async (id: string, fromUrl = false) => {
      if (!orgId || !projectId) return;
      opening.current = id;
      if (!fromUrl) setLocation({ page: id });
      try {
        await autosave.flush();
        const page = await fetchDesignPage(orgId, projectId, id);
        setEditingId(null);
        setTool('select');
        dispatch({ type: 'load', doc: page.doc });
        autosave.reset(page.doc, page.version);
        setPageId(id);
        void refreshComponents();
      } catch (err) {
        fail(err, WEB_ERROR.LOAD, 'this page');
      } finally {
        if (opening.current === id) opening.current = null;
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [orgId, projectId, autosave.flush, autosave.reset, fail, refreshComponents, setLocation],
  );

  // The URL names the page: open it, or fall back to the first screen when it is missing or gone.
  useEffect(() => {
    if (loading) return;
    const next = pageToOpen(wanted, pageId, opening.current, pages);
    if (next && 'open' in next) void openPage(next.open, true);
    else if (next) setLocation({ page: next.fallback }, { replace: true });
  }, [loading, pages, wanted, pageId, openPage, setLocation]);

  // Leaving Edit saves pending changes and closes edit-only modes (history preview, comment pins).
  useEffect(() => {
    if (edit) return;
    void autosave.flush();
    history.clearPreview();
    setPanel('edit');
    setDraftPin(null);
    setThreadId(null);
    setTool('select');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [edit]);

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
        const [list, groups] = await Promise.all([
          fetchDesignPages(orgId, projectId), fetchDesignOrganization(orgId, projectId),
        ]);
        setOrganization(groups);
        fetchProjectTasks(orgId, projectId).then(setTasks).catch((err) =>
          setNotice(userMessage(err, WEB_ERROR.LOAD, { thing: 'project tasks' })),
        );
        setPages(list);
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
    const page = await createDesignPage(orgId, projectId, name);
    setPages((prev) => [...prev, page]);
    await openPage(page.id);
  }

  async function renamePage(id: string, name: string) {
    if (!orgId || !projectId) return;
    const updated = await updateDesignPage(orgId, projectId, id, { name });
    setPages((prev) => prev.map((p) => (p.id === id ? updated : p)));
  }

  async function organize(input: DesignOrganizationAction) {
    if (!orgId || !projectId || !edit) return;
    const { pages: list, folders, tags } = await organizeDesign(orgId, projectId, input);
    setPages(list);
    setOrganization({ folders, tags });
  }

  async function confirmDelete() {
    if (!orgId || !projectId || !deleting) return;
    setDeleteBusy(true);
    try {
      await deleteDesignPage(orgId, projectId, deleting.id);
      const rest = pages.filter((p) => p.id !== deleting.id);
      setPages(rest);
      setDeleting(null);
      requestAnimationFrame(() =>
        document.querySelector<HTMLElement>('[data-page-key][aria-current]')?.focus(),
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

  /** Edits on a copy's content become overrides; a copy's own box stays a direct edit. */
  const update = useCallback(
    (ids: string[], patch: NodePatch) => {
      const direct: string[] = [];
      for (const id of ids) {
        const node = resolvedIndex.get(id)?.node;
        if (!node?.view) {
          direct.push(id);
          continue;
        }
        const p = typeof patch === 'function' ? patch(node) : patch;
        const slash = id.indexOf('/');
        if (slash >= 0) {
          const op = overridePatch(node, p);
          if (Object.keys(op).length > 0) {
            dispatch({ type: 'setOverride', id: id.slice(0, slash), key: id.slice(slash + 1), patch: op });
          }
          continue;
        }
        const { fill, stroke, text, image, ...own } = p;
        const op = overridePatch(node, { fill, stroke, text, image });
        if (Object.keys(own).length > 0) dispatch({ type: 'update', id, patch: own });
        if (Object.keys(op).length > 0 && node.view.rootKey) {
          dispatch({ type: 'setOverride', id, key: node.view.rootKey, patch: op });
        }
      }
      if (direct.length > 0) dispatch({ type: 'updateMany', ids: direct, patch });
    },
    [resolvedIndex, dispatch],
  );

  function togglePanel(next: 'comments' | 'history' | 'review') {
    setDraftPin(null);
    setThreadId(null);
    history.clearPreview();
    setTool('select');
    setPanel((cur) => (cur === next ? 'edit' : next));
  }

  async function restoreVersion() {
    if (!orgId || !projectId || !pageId || !history.preview) return;
    setRestoring(true);
    try {
      await autosave.flush();
      await restoreDesignVersion(orgId, projectId, pageId, history.preview.id, autosave.version());
      const page = await fetchDesignPage(orgId, projectId, pageId);
      dispatch({ type: 'load', doc: page.doc });
      autosave.reset(page.doc, page.version);
      history.clearPreview();
      await history.refresh();
    } catch (err) {
      if (err instanceof DesignConflictError) autosave.markConflict(err.conflict);
      else fail(err, WEB_ERROR.SAVE, 'this page');
    } finally {
      setRestoring(false);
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
    if (id.includes('/')) {
      setEditingId(null);
      update([id], (n) => (n.text ? { text: withContent(n.text, content) } : {}));
      return;
    }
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
      patch: (n) => (n.text ? { text: withContent(n.text, content) } : {}),
    });
  }, [focusCanvas, update]);

  async function addImage(file: File) {
    if (!orgId || !projectId || !edit) return;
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

  async function addFont(file: File): Promise<string> {
    const font = await uploadDesignFont(orgId!, projectId!, file, fontFromFileName(file.name));
    setDesign((d) => d && { ...d, fonts: [...(d.fonts ?? []).filter((f) => f.id !== font.id), font] });
    return font.family;
  }

  const createComponent = () => {
    const ids = editor.selection.filter((id) => !id.includes('/'));
    if (ids.length > 0 && edit) dispatch({ type: 'createComponent', ids, componentId: newId() });
  };

  const detach = (id: string) => {
    const node = resolvedIndex.get(id)?.node;
    if (node?.view?.instanceOf && !node.view.inner) dispatch({ type: 'detach', id, resolved: node });
  };

  const place = (componentId: string, at?: { x: number; y: number }, parentId?: string | null) => {
    const comp = componentMap.get(componentId);
    if (!comp || comp.deleted_at || !edit) return;
    const spot = at
      ? { parentId: parentId ?? null, x: at.x, y: at.y }
      : (() => {
          const p = canvasRef.current?.getPlacement() ?? { parentId: null, x: 0, y: 0 };
          return { parentId: p.parentId, x: p.x - comp.tree.w / 2, y: p.y - comp.tree.h / 2 };
        })();
    dispatch({
      type: 'add',
      node: createInstanceNode(comp, { x: Math.round(spot.x), y: Math.round(spot.y) }),
      parentId: spot.parentId,
    });
  };

  const showMain = async (componentId: string) => {
    const comp = componentMap.get(componentId);
    if (!comp?.main_node_id || comp.deleted_at) return;
    if (comp.main_page_id && comp.main_page_id !== pageId) await openPage(comp.main_page_id);
    setLeftTab('layers');
    dispatch({ type: 'select', ids: [comp.main_node_id] });
  };

  /** Edits another page's doc through the normal save path (version-checked), then refreshes components. */
  const editOtherPage = async (targetId: string, edit: (doc: DesignDoc) => DesignDoc) => {
    if (!orgId || !projectId) return;
    try {
      const page = await fetchDesignPage(orgId, projectId, targetId);
      await saveDesignDoc(orgId, projectId, targetId, edit(page.doc), page.version);
      await refreshComponents();
    } catch (err) {
      fail(err, WEB_ERROR.SAVE, 'that page');
    }
  };

  const restoreMain = async (componentId: string) => {
    const comp = serverComps.find((c) => c.id === componentId);
    if (!comp) return;
    if (wouldCreateCycle(componentId, comp.tree, componentMap)) {
      setNotice(CYCLE_MESSAGE);
      return;
    }
    const home = pages.some((p) => p.id === comp.main_page_id) ? comp.main_page_id : null;
    if (home && home !== pageId) {
      await editOtherPage(home, (doc) => ({ ...doc, nodes: [...doc.nodes, comp.tree] }));
    } else {
      dispatch({ type: 'add', node: comp.tree, parentId: null });
    }
  };

  const renameComponent = async (componentId: string, name: string) => {
    const comp = componentMap.get(componentId);
    if (!comp || !orgId || !projectId) return;
    const live = liveMains.get(componentId);
    if (live) {
      dispatch({ type: 'update', id: live.id, patch: { name } });
    } else if (comp.main_page_id && comp.main_node_id && !comp.deleted_at) {
      const nodeId = comp.main_node_id;
      await editOtherPage(comp.main_page_id, (doc) => ({ ...doc, nodes: renameInTree(doc.nodes, nodeId, name) }));
    } else {
      try {
        await updateDesignComponent(orgId, projectId, componentId, splitName(name));
        await refreshComponents();
      } catch (err) {
        fail(err, WEB_ERROR.SAVE, 'this component');
      }
    }
  };

  const resetCopy = (id: string) => {
    const slash = id.indexOf('/');
    if (slash < 0) dispatch({ type: 'resetOverrides', id });
    else dispatch({ type: 'resetOverrides', id: id.slice(0, slash), key: id.slice(slash + 1) });
  };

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

  const boardNav = useBoardNav({ nodes: editor.doc.nodes, pageId, mode: edit ? 'edit' : 'view', canvas: canvasRef,
    board: urlBoard, setBoard: (board, opts) => setLocation({ board }, opts) });
  // View shows one board at a time (Design viewer board): the URL's board, else the page's first.
  const viewBoardId = edit ? null : boardNav.currentId ?? boardNav.boards[0]?.id ?? null;
  const canvasEditor = useMemo(
    () => (viewBoardId ? { ...shownEditor, doc: { ...shownEditor.doc, nodes: shownEditor.doc.nodes.filter((n) => n.id === viewBoardId) } } : shownEditor),
    [shownEditor, viewBoardId],
  );

  useDesignShortcuts({
    enabled: !playing && edit && Boolean(pageId) && !editingId,
    locked: panel !== 'edit',
    toggleComments: () => togglePanel('comments'),
    hasSelection: editor.selection.length > 0,
    setTool,
    pickImage: () => pickerRef.current?.(),
    group: () => editor.selection.length > 0 && dispatch({ type: 'group', ids: editor.selection }),
    ungroup: () => dispatch({ type: 'ungroup', id: editor.selection[0] }),
    createComponent,
    detach: () => editor.selection[0] && detach(editor.selection[0]),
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
      if (panel === 'comments') {
        togglePanel('comments');
        return;
      }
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
    boardsEnabled: !playing && Boolean(pageId) && !editingId && (!edit || panel === 'edit'),
    stepBoard: boardNav.step,
    findPage: () => { if (!playing) setFinding(true); },
  });

  if (!orgId || !projectId) return <Navigate to="/organizations" replace />;

  if (forbidden) {
    return (
      <div className="page-shell">
        <header className="page-header">
          <h1>Design</h1>
          <Notice tone="danger" title={catalogMessage(ACL_PROJECT)} data-error-code={ACL_PROJECT} />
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

  const currentBoardName = boardNav.boards.find((b) => b.id === (viewBoardId ?? boardNav.currentId))?.name ?? null;
  const banner = changes.by && <ChangeBanner by={changes.by} canCompare={changes.before !== null} side={changes.side} onSide={changes.setSide} />;
  const canPreview = !previewing && editor.doc.nodes.some((n) => n.visible && (n.type === 'board' || n.type === 'instance'));
  const header = (
    <DesignEditorHeader title={design?.title ?? 'Design'} designId={design?.id} ready={ready} readOnly={readOnly} edit={edit}
      onMode={(mode) => setLocation({ mode })} currentPage={currentPage} onSignOff={signOff} review={review} orgId={orgId} projectId={projectId}
      canPreview={canPreview}
      onPreview={() => setPlaying(true)} onPresent={() => setPresenting(true)}
      canUndo={editor.past.length > 0} canRedo={editor.future.length > 0}
      onUndo={() => dispatch({ type: 'undo' })} onRedo={() => dispatch({ type: 'redo' })}
      canvas={canvasRef} zoom={zoom} saveStatus={autosave.status} location={{ page: currentPage?.name ?? 'Page', path: folderPath(organization.folders, currentPage?.folder_id ?? null) }} />
  );
  const pagesPanel = <PagesPanel pages={browserPages} {...organization} tasks={tasks} currentId={pageId} readOnly={!edit}
    onSelect={(id) => void openPage(id)} onFind={() => setFinding(true)} onAdd={addPage} onRename={renamePage} onDelete={setDeleting} onOrganize={organize} />;
  const boardList = <BoardList boards={boardNav.boards} currentId={boardNav.currentId} onPick={boardNav.pick} changedIds={changes.changedBoardIds} />;
  const canvas = (
    <>
      {edit && banner}
      {previewing && history.preview && <HistoryPreviewBar name={history.preview.name} restoring={restoring}
        onRestore={() => void restoreVersion()} onBack={history.clearPreview} />}
      <Canvas
        ref={canvasRef}
        editor={canvasEditor}
        dispatch={dispatch}
        tool={tool}
        onToolChange={setTool}
        readOnly={!edit || previewing || reviewDraft}
        fontsReady={fontsReady}
        commentsMode={commentsMode}
        onCommentPoint={(pin) => {
          setThreadId(null);
          setDraftPin(pin);
        }}
        overlay={
          commentsMode ? (
            <CommentsLayer
              threads={pageThreads.filter((t) => t.status === 'open' || t.id === threadId)}
              index={index}
              selectedId={threadId}
              draft={draftPin}
              onSelect={(id) => {
                setDraftPin(null);
                setThreadId(id);
              }}
            />
          ) : panel === 'review' || !edit ? <ReviewPins review={review} index={reviewIndex} /> : null
        }
        onPick={edit ? undefined : (id) => {
          // View: clicking a layer pins it and focuses its note; an empty click only clears the selection.
          dispatch({ type: 'select', ids: id ? [id] : [] });
          if (!id) return;
          setTrayOpen(true);
          requestAnimationFrame(() => trayRef.current?.pin(id));
        }}
        orgId={orgId}
        projectId={projectId}
        editingId={editingId}
        onEditText={startEdit}
        onTextCommit={commitText}
        fitKey={pageId ?? ''}
        onZoomChange={setZoom}
        components={componentMap}
        liveMains={liveMains}
        onDropComponent={(id, at, parentId) => place(id, at, parentId)}
      />
    </>
  );

  const tray = pageId && (
    <ReviewTray ref={trayRef} review={review} page={{ id: pageId, name: currentPage?.name ?? 'Page' }} version={autosave.version()}
      base={editor.doc} resolved={resolvedDoc} selection={editor.selection} onSelect={(ids) => dispatch({ type: 'select', ids })}
      onCenter={(x, y) => canvasRef.current?.centerOn(x, y)} onAccept={(doc) => dispatch({ type: 'replaceDoc', doc })}
      onCollapse={edit ? () => togglePanel('review') : () => setTrayOpen(false)} compact={readOnly} view={!edit}>
      {readOnly && currentPage && <NeedsChanges page={currentPage} onChange={signOff} />}
      <ChecksList checks={checks} onPick={(board, r) => { setLocation({ board }); canvasRef.current?.centerOn(r.x + r.w / 2, r.y + r.h / 2); }} />
    </ReviewTray>
  );

  return (
    <div className={`design-editor-page ${ready ? 'arc-frame' : 'design-editor-plain'}`} data-review-view={hasAgentChanges ? (reviewDraft ? 'draft' : 'original') : undefined}>
      {ready && !edit ? <DesignViewer header={header} banner={banner} canvas={canvas} tray={tray} trayOpen={trayOpen} onTrayOpen={setTrayOpen}
        label={currentBoardName ?? currentPage?.name ?? 'Page'} zoom={zoom} canvasRef={canvasRef}
        labelActions={<ViewLabelActions currentPage={currentPage} onSignOff={signOff} onPresent={() => setPresenting(true)}
          onPreview={() => setPlaying(true)} canPreview={canPreview} compact={readOnly} />}
        rail={<ViewRail pages={pagesPanel} boards={boardNav.boards}
          currentBoardId={viewBoardId} onBoard={boardNav.pick} changedBoardIds={changes.changedBoardIds} />} /> : header}
      {autosave.conflict && (
        <ConflictBanner conflict={autosave.conflict} onReload={() => void reloadFromServer()} onKeepMine={autosave.keepMine} />
      )}

      {loading && <p className="status-message design-status">Loading design...</p>}
      {error && (
        <div className="design-status">
          <Notice tone="danger" title={error} data-error-code={errorCode} />
        </div>
      )}

      {!loading && !error && !design && (
        <EmptyState icon="design" title="This project has no design yet." action={
          <Button variant="primary" busy={creating} onClick={() => void handleCreate()}>New design</Button>
        } />
      )}

      {ready && (
        <DesignPreview pageId={pageId!} pages={browserPages} {...organization} tasks={tasks}
          open={playing} onClose={() => setPlaying(false)} orgId={orgId ?? ''} projectId={projectId ?? ''}
          doc={editor.doc} selectedId={editor.selection[0]} components={componentMap} liveMains={liveMains}
          motionPresets={editor.doc.motionPresets} />
      )}
      {ready && <FindPageDialog open={finding} pages={browserPages} folders={organization.folders} currentId={pageId}
        recentIds={recentPages} onSelect={(id) => void openPage(id)} onClose={() => setFinding(false)} />}
      {ready && <PresentDialog open={presenting} onClose={() => setPresenting(false)} orgId={orgId} projectId={projectId} pages={pages} />}
      {ready && edit && (
        <div className="design-editor-body">
          <div className="design-left">
            {pagesPanel}
            {boardList}
            <Tabs label="Left panel" idBase="design-left" className="design-left-tabs" tabs={LEFT_TABS} selected={leftTab}
              onSelect={(tab) => setLeftTab(tab === 'assets' ? 'assets' : 'layers')} />
            <div className="design-left-panel" role="tabpanel" id={`design-left-${leftTab}-panel`} aria-labelledby={`design-left-${leftTab}`}>
              {leftTab === 'assets' && (
                <AssetsPanel
                  components={[...componentMap.values()].sort((a, b) => fullName(a).localeCompare(fullName(b)))}
                  readOnly={false}
                  onPlace={(id) => place(id)}
                  onRename={(id, name) => void renameComponent(id, name)}
                  onShowMain={(id) => void showMain(id)}
                />
              )}
              {leftTab === 'layers' && (
                <LayersPanel
                  doc={resolvedDoc}
                  selection={editor.selection}
                  readOnly={false}
                  onSelect={(ids) => dispatch({ type: 'select', ids })}
                  onRename={(id, name) => dispatch({ type: 'update', id, patch: { name } })}
                  onToggle={(id, key) => update([id], (n) => ({ [key]: !n[key] }))}
                  onReorder={(id, parentId, at) => dispatch({ type: 'reorder', id, parentId, index: at })}
                />
              )}
            </div>
          </div>
          <div className="arc-work-area design-work">
            <main className="design-center">
              <Toolbar
                tool={tool}
                onToolChange={setTool}
                onImageFile={(file) => void addImage(file)}
                onGroup={() => dispatch({ type: 'group', ids: editor.selection })}
                canGroup={selected.length > 0}
                onBoolean={booleanize}
                canBoolean={editor.selection.length >= 2}
                commentsMode={commentsMode}
                historyOpen={panel === 'history'}
                onToggleComments={() => togglePanel('comments')}
                onToggleHistory={() => togglePanel('history')}
                reviewOpen={panel === 'review'}
                onToggleReview={() => togglePanel('review')}
                message={editor.error ?? notice ?? imageMessage}
                pickerRef={pickerRef}
              />
              {canvas}
              {!previewing && motionBoard && (
                <MotionTimeline
                  key={motionBoard.id}
                  board={motionBoard}
                  selection={editor.selection}
                  presets={editor.doc.motionPresets}
                  onChange={(motion) => dispatch({ type: 'update', id: motionBoard.id, patch: { motion: motion.length ? motion : undefined } })}
                  onSelect={(ids) => dispatch({ type: 'select', ids })}
                />
              )}
            </main>
            {panel === 'edit' && (
              <PropertiesPanel
                nodes={selected}
                pageName={currentPage?.name ?? 'Page'}
                inspectItems={selected.map((node) => ({
                  node,
                  parent: index.get(node.id)?.parentId ? (index.get(index.get(node.id)!.parentId!)?.node ?? null) : null,
                }))}
                onUpdate={update}
                fonts={design?.fonts}
                onAddFont={addFont}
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
                component={{
                  canCreate: editor.selection.length > 0,
                  onCreate: createComponent,
                  swapOptions: [...componentMap.values()]
                    .filter((c) => !c.deleted_at)
                    .map((c) => ({ value: c.id, label: fullName(c) })),
                  onShowMain: (id) => void showMain(id),
                  onSwap: (id, componentId) => dispatch({ type: 'swap', id, componentId, components: componentMap }),
                  onReset: resetCopy,
                  onDetach: detach,
                  onRestore: (id) => void restoreMain(id),
                }}
              />
            )}
            {commentsMode && (
              <CommentsPanel
                onClose={() => { togglePanel('comments'); focusCanvas(); }}
                threads={pageThreads}
                selectedId={threadId}
                hasDraft={draftPin !== null}
                userId={user?.id ?? null}
                busy={comments.busy}
                error={comments.error}
                onSelect={(id) => {
                  setDraftPin(null);
                  setThreadId(id);
                  const thread = pageThreads.find((t) => t.id === id);
                  if (thread) {
                    const at = pinPosition(index, { boardId: thread.board_id, x: thread.x, y: thread.y });
                    canvasRef.current?.centerOn(at.x, at.y);
                  }
                }}
                onPost={async (body) => {
                  if (!pageId || !draftPin) return;
                  const created = await comments.post(pageId, draftPin, body);
                  setDraftPin(null);
                  setThreadId(created.id);
                }}
                onCancelDraft={() => setDraftPin(null)}
                onReply={comments.reply}
                onSetStatus={comments.setStatus}
                onEdit={comments.edit}
              />
            )}
            {panel === 'review' && (
              <aside className="design-side design-panel-swap design-review" aria-label="Review">{tray}</aside>
            )}
            {panel === 'history' && (
              <HistoryPanel
                onClose={() => { togglePanel('history'); focusCanvas(); }}
                versions={history.versions}
                loading={history.loading}
                error={history.error}
                selectedId={history.preview?.id ?? null}
                saving={history.saving}
                onSelect={(id) => void history.select(id)}
                onSave={history.save}
              />
            )}
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleting)}
        title="Delete page"
        description={`Delete page "${deleting?.name ?? ''}"? Everything on it will be removed.`}
        confirmLabel="Delete page"
        danger
        busy={deleteBusy}
        onConfirm={() => void confirmDelete()}
        onCancel={() => setDeleting(null)}
      />
    </div>
  );
}
