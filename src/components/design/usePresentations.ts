import { useCallback, useEffect, useRef, useState } from 'react';
import {
  buildPresentation,
  createPresentation,
  createPresentationLink,
  downloadPresentationPdf,
  fetchDesignPage,
  fetchPresentation,
  fetchPresentationLinks,
  fetchPresentations,
  revokePresentationLink,
  updatePresentation,
} from '../../lib/api/design';
import { ApiError } from '../../lib/api/client';
import type {
  DesignPresentation,
  DesignPresentationLink,
  DesignPresentationLinkSecret,
  DesignPresentationSlide,
  DesignPresentationSummary,
} from '../../types/design';

export interface PresentBoard {
  id: string;
  name: string;
  w: number;
  h: number;
}

export interface PresentPage {
  id: string;
  name: string;
  /** Top-level boards; loaded on open when the caller does not pass them. */
  boards?: PresentBoard[];
}

export type PresentSaveStatus = 'saved' | 'saving' | 'error';

const SAVE_DELAY_MS = 500;
export const RENDER_UNAVAILABLE = 'Slides cannot be created right now. Try again later.';

function message(error: unknown, fallback: string): string {
  if (error instanceof ApiError && error.status === 503) return RENDER_UNAVAILABLE;
  return error instanceof Error && error.message ? error.message : fallback;
}

/**
 * Loads the top-level boards of every page while the dialog is open.
 * ponytail: one page fetch per page on open; fine for tens of pages. Upgrade
 * path: a boards-only endpoint if designs grow to hundreds of pages.
 */
export function useBoardCatalog(orgId: string, projectId: string, pages: PresentPage[], open: boolean) {
  const [catalog, setCatalog] = useState<PresentPage[]>(pages);
  const [error, setError] = useState<string | null>(null);
  // Autosave hands a new array on every save; refetch only when the page set changes.
  const pagesKey = pages.map((p) => `${p.id}:${p.name}:${p.boards ? 1 : 0}`).join('|');
  const pagesRef = useRef(pages);
  pagesRef.current = pages;

  useEffect(() => {
    if (!open) return;
    const pages = pagesRef.current;
    let alive = true;
    setCatalog(pages);
    setError(null);
    Promise.all(
      pages.map(async (page) => {
        if (page.boards) return page;
        const { doc } = await fetchDesignPage(orgId, projectId, page.id);
        const boards = doc.nodes
          .filter((n) => n.type === 'board')
          .map(({ id, name, w, h }) => ({ id, name, w, h }));
        return { ...page, boards };
      }),
    ).then(
      (loaded) => { if (alive) setCatalog(loaded); },
      (err) => { if (alive) setError(message(err, 'Boards could not be loaded.')); },
    );
    return () => { alive = false; };
  }, [orgId, projectId, pagesKey, open]);

  return { catalog, error };
}

export function usePresentations(orgId: string, projectId: string, open: boolean) {
  const [list, setList] = useState<DesignPresentationSummary[] | null>(null);
  const [listError, setListError] = useState<string | null>(null);
  const [current, setCurrent] = useState<DesignPresentation | null>(null);
  const [links, setLinks] = useState<DesignPresentationLink[]>([]);
  const [save, setSave] = useState<{ status: PresentSaveStatus; error?: string }>({ status: 'saved' });
  const [building, setBuilding] = useState(false);
  const [buildError, setBuildError] = useState<string | null>(null);
  const pending = useRef<{ id: string; patch: { title?: string; slides?: DesignPresentationSlide[] } } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const currentId = useRef<string | null>(null);
  currentId.current = current?.id ?? null;

  const loadList = useCallback(async () => {
    setListError(null);
    try {
      setList(await fetchPresentations(orgId, projectId));
    } catch (err) {
      setListError(message(err, 'Presentations could not be loaded.'));
    }
  }, [orgId, projectId]);

  useEffect(() => {
    if (open) void loadList();
  }, [open, loadList]);

  /** Sends the pending patch now. The typed text stays local on failure. */
  const flush = useCallback(async (): Promise<boolean> => {
    clearTimeout(timer.current);
    const job = pending.current;
    if (!job) return true;
    pending.current = null;
    setSave({ status: 'saving' });
    try {
      const saved = await updatePresentation(orgId, projectId, job.id, job.patch);
      setCurrent((prev) => prev && prev.id === saved.id
        ? { ...prev, stale: saved.stale, built_at: saved.built_at, built_slide_count: saved.built_slide_count }
        : prev);
      setSave({ status: pending.current ? 'saving' : 'saved' });
      return true;
    } catch (err) {
      // Keep the patch so Retry resends it, merged under any newer edits.
      // Edits made during the request landed in `pending` after we cleared it.
      const newer = pending.current as typeof job | null;
      pending.current = { id: job.id, patch: { ...job.patch, ...newer?.patch } };
      setSave({ status: 'error', error: message(err, 'Changes could not be saved.') });
      return false;
    }
  }, [orgId, projectId]);

  const edit = useCallback((patch: { title?: string; slides?: DesignPresentationSlide[] }) => {
    const id = currentId.current;
    if (!id) return;
    pending.current = { id, patch: { ...pending.current?.patch, ...patch } };
    setCurrent((prev) => prev && { ...prev, ...patch, stale: prev.stale || !!patch.slides });
    setSave({ status: 'saving' });
    clearTimeout(timer.current);
    timer.current = setTimeout(() => void flush(), SAVE_DELAY_MS);
  }, [flush]);

  useEffect(() => () => clearTimeout(timer.current), []);

  const openPresentation = useCallback(async (id: string) => {
    const [deck, deckLinks] = await Promise.all([
      fetchPresentation(orgId, projectId, id),
      fetchPresentationLinks(orgId, projectId, id),
    ]);
    setBuildError(null);
    setSave({ status: 'saved' });
    setCurrent(deck);
    setLinks(deckLinks);
  }, [orgId, projectId]);

  const closePresentation = useCallback(async () => {
    await flush();
    setCurrent(null);
    setLinks([]);
    void loadList();
  }, [flush, loadList]);

  const create = useCallback(async (title: string) => {
    const deck = await createPresentation(orgId, projectId, title);
    setCurrent({ ...deck, slides: deck.slides ?? [], warnings: deck.warnings ?? [] });
    setLinks([]);
    setSave({ status: 'saved' });
  }, [orgId, projectId]);

  const build = useCallback(async () => {
    if (!current || building) return;
    setBuilding(true);
    setBuildError(null);
    try {
      if (!(await flush())) return;
      const result = await buildPresentation(orgId, projectId, current.id);
      setCurrent((prev) => prev && {
        ...prev,
        built_at: result.built_at,
        built_slide_count: result.slide_count,
        warnings: result.warnings,
        stale: !!pending.current,
      });
    } catch (err) {
      setBuildError(message(err, 'The presentation could not be updated.'));
    } finally {
      setBuilding(false);
    }
  }, [current, building, flush, orgId, projectId]);

  const downloadPdf = useCallback(
    () => downloadPresentationPdf(orgId, projectId, current!.id, current!.title),
    [orgId, projectId, current],
  );

  const createLink = useCallback(async (input: { expires_in_days: number; allow_pdf: boolean }): Promise<DesignPresentationLinkSecret> => {
    const secret = await createPresentationLink(orgId, projectId, current!.id, input);
    setLinks(await fetchPresentationLinks(orgId, projectId, current!.id));
    return secret;
  }, [orgId, projectId, current]);

  const revoke = useCallback(async (linkId: string) => {
    await revokePresentationLink(orgId, projectId, current!.id, linkId);
    setLinks((prev) => prev.map((l) => (l.id === linkId ? { ...l, state: 'revoked' } : l)));
  }, [orgId, projectId, current]);

  return {
    list, listError, loadList,
    current, links, save, flush, edit,
    openPresentation, closePresentation, create,
    building, buildError, build, downloadPdf,
    createLink, revoke,
  };
}

export type PresentationsApi = ReturnType<typeof usePresentations>;
