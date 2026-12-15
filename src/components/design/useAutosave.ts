import { useCallback, useEffect, useRef, useState } from 'react';
import { DesignConflictError } from '../../lib/api/design';
import type { DesignConflict, DesignDoc, DesignSaveResult } from '../../types/design';

export type SaveStatus = 'saved' | 'saving' | 'unsaved' | 'error' | 'conflict';

const DEBOUNCE_MS = 1000;
const BACKOFF_MS = [2000, 5000, 10000, 30000];

interface UseAutosaveOptions {
  pageId: string | null;
  doc: DesignDoc;
  /** Sends the doc; rejects with `DesignConflictError` on a stale version. */
  save: (pageId: string, doc: DesignDoc, baseVersion: number) => Promise<DesignSaveResult>;
  enabled: boolean;
}

export interface Autosave {
  status: SaveStatus;
  conflict: DesignConflict | null;
  /** Marks a freshly loaded page as saved at `version`. */
  reset: (doc: DesignDoc, version: number) => void;
  /** Saves now; resolves when nothing is left to save or the save failed. */
  flush: () => Promise<void>;
  /** After a 409: overwrite with the local doc on top of the server version. */
  keepMine: () => void;
  /** Version the server holds for the loaded page, as far as this editor knows. */
  version: () => number;
  /** Shows the conflict banner for a 409 that came from another request (restore). */
  markConflict: (conflict: DesignConflict) => void;
}

export function useAutosave({ pageId, doc, save, enabled }: UseAutosaveOptions): Autosave {
  const [status, setStatus] = useState<SaveStatus>('saved');
  const [conflict, setConflict] = useState<DesignConflict | null>(null);
  const docRef = useRef(doc);
  docRef.current = doc;
  const savedDoc = useRef<DesignDoc>(doc);
  const version = useRef(1);
  const pageRef = useRef(pageId);
  pageRef.current = pageId;
  const timer = useRef<number | undefined>(undefined);
  const inflight = useRef<Promise<void> | null>(null);
  const attempt = useRef(0);
  const conflicted = useRef(false);

  const run = useCallback(async (): Promise<void> => {
    window.clearTimeout(timer.current);
    if (inflight.current) return inflight.current;
    const id = pageRef.current;
    if (!id || conflicted.current || docRef.current === savedDoc.current) return undefined;
    const sending = docRef.current;
    setStatus('saving');
    const job = (async () => {
      try {
        const result = await save(id, sending, version.current);
        if (pageRef.current !== id) return;
        version.current = result.version;
        savedDoc.current = sending;
        attempt.current = 0;
        setStatus(docRef.current === sending ? 'saved' : 'unsaved');
      } catch (err) {
        if (err instanceof DesignConflictError) {
          conflicted.current = true;
          setConflict(err.conflict);
          setStatus('conflict');
          return;
        }
        setStatus('error');
        const wait = BACKOFF_MS[Math.min(attempt.current, BACKOFF_MS.length - 1)];
        attempt.current += 1;
        timer.current = window.setTimeout(() => void run(), wait);
      }
    })();
    inflight.current = job;
    await job;
    inflight.current = null;
    // Edits made while this save was in flight go out right after it.
    if (docRef.current !== savedDoc.current && !conflicted.current && attempt.current === 0) {
      timer.current = window.setTimeout(() => void run(), DEBOUNCE_MS);
    }
    return undefined;
  }, [save]);

  useEffect(() => {
    if (!enabled || !pageId || conflicted.current) return undefined;
    if (doc === savedDoc.current) return undefined;
    setStatus((s) => (s === 'saving' || s === 'error' ? s : 'unsaved'));
    if (attempt.current > 0) return undefined; // a retry is already scheduled
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => void run(), DEBOUNCE_MS);
    return () => window.clearTimeout(timer.current);
  }, [doc, enabled, pageId, run]);

  useEffect(() => () => window.clearTimeout(timer.current), []);

  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => {
      if (docRef.current !== savedDoc.current) {
        e.preventDefault();
        e.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, []);

  const reset = useCallback((next: DesignDoc, nextVersion: number) => {
    window.clearTimeout(timer.current);
    savedDoc.current = next;
    version.current = nextVersion;
    attempt.current = 0;
    conflicted.current = false;
    inflight.current = null;
    setConflict(null);
    setStatus('saved');
  }, []);

  const flush = useCallback(async () => {
    if (inflight.current) await inflight.current;
    await run();
  }, [run]);

  const keepMine = useCallback(() => {
    if (!conflict) return;
    version.current = conflict.current_version;
    conflicted.current = false;
    setConflict(null);
    setStatus('unsaved');
    void run();
  }, [conflict, run]);

  const getVersion = useCallback(() => version.current, []);

  const markConflict = useCallback((next: DesignConflict) => {
    conflicted.current = true;
    setConflict(next);
    setStatus('conflict');
  }, []);

  return { status, conflict, reset, flush, keepMine, version: getVersion, markConflict };
}
