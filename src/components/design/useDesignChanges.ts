import { useEffect, useMemo, useRef, useState } from 'react';
import { fetchDesignVersion, fetchDesignVersions, markDesignPageSeen } from '../../lib/api/design';
import { changedBoardIds, isPageChanged, pickBeforeVersion } from '../../lib/design/changes';
import type { DesignDoc, DesignPageSummary } from '../../types/design';

export type ChangeSide = 'before' | 'after';
export interface ChangeAuthor { name: string | null; task: string | null; at: string }

const NONE = new Set<string>();

/**
 * Changes on the open page since this person's own last visit (BR-DESIGN-18). The seen version is
 * captured when the visit starts and the page is marked seen only when the person leaves it (page
 * switch, View/Edit switch, unmount, tab hidden), so markers stay for the whole visit.
 * Before is View-only, so it never overlaps a review draft (Edit-only).
 */
export function useDesignChanges({ orgId, projectId, page, version, doc, mode, onSeen }: {
  orgId: string;
  projectId: string;
  /** The open page's summary; null while nothing is loaded. */
  page: DesignPageSummary | null;
  /** Version of the doc on screen. */
  version: number;
  doc: DesignDoc;
  /** Only View shows changes; switching mode ends the visit. */
  mode: 'view' | 'edit';
  onSeen: (pageId: string, seenVersion: number) => void;
}) {
  const pageId = page?.id ?? null;
  const [visit, setVisit] = useState<{ pageId: string; seen: number | null } | null>(null);
  const [before, setBefore] = useState<DesignDoc | null>(null);
  const [side, setSide] = useState<ChangeSide>('after');
  /** Highest version this tab has sent per page; failed sends stay here and retry on the next leave. */
  const sent = useRef(new Map<string, number>());
  const failed = useRef(new Set<string>());
  /** A leave waits one task so a StrictMode re-run of the same visit cancels it instead of ending the visit. */
  const pendingLeave = useRef<{ key: string; timer: ReturnType<typeof setTimeout> } | null>(null);
  const latest = useRef({ page, version, onSeen });
  useEffect(() => {
    latest.current = { page, version, onSeen };
  });

  useEffect(() => {
    if (!pageId) return;
    const key = `${pageId}:${mode}`;
    if (pendingLeave.current?.key === key) clearTimeout(pendingLeave.current.timer);
    else {
      const known = latest.current.page?.seen_version ?? null;
      const local = sent.current.get(pageId);
      setVisit({ pageId, seen: local != null && (known == null || local > known) ? local : known });
      setSide('after');
      setBefore(null);
    }
    pendingLeave.current = null;

    const send = (id: string, v: number) => {
      if (!failed.current.has(id) && (sent.current.get(id) ?? -1) >= v) return;
      sent.current.set(id, Math.max(sent.current.get(id) ?? -1, v));
      failed.current.delete(id);
      markDesignPageSeen(orgId, projectId, id, v)
        .then((r) => latest.current.onSeen(id, r.seen_version))
        .catch((err: unknown) => {
          failed.current.add(id);
          console.warn('Design: page not marked as seen', err);
        });
    };
    const leave = () => {
      for (const id of [...failed.current]) if (id !== pageId) send(id, sent.current.get(id)!);
      send(pageId, latest.current.version);
    };
    const onHide = () => {
      if (document.visibilityState === 'hidden') leave();
    };
    document.addEventListener('visibilitychange', onHide);
    return () => {
      document.removeEventListener('visibilitychange', onHide);
      pendingLeave.current = { key, timer: setTimeout(leave, 0) };
    };
  }, [orgId, projectId, pageId, mode]);

  const seen = visit?.pageId === pageId ? visit.seen : null;
  const changed = mode === 'view' && page !== null && isPageChanged({ version, seen_version: seen });

  // Loads the newest version the person had already seen, once per visit.
  useEffect(() => {
    if (!changed || !pageId || seen == null) return;
    let live = true;
    fetchDesignVersions(orgId, projectId, pageId)
      .then((versions) => {
        const id = pickBeforeVersion(versions, seen);
        return id ? fetchDesignVersion(orgId, projectId, pageId, id) : null;
      })
      .then((v) => {
        if (live && v) setBefore(v.doc);
      })
      .catch((err: unknown) => console.warn('Design: earlier version not loaded', err));
    return () => {
      live = false;
    };
  }, [orgId, projectId, pageId, changed, seen]);

  const boardIds = useMemo(() => (changed && before ? changedBoardIds(before, doc) : NONE), [changed, before, doc]);
  const by: ChangeAuthor | null = changed && page
    ? { name: page.updated_by_agent ?? page.updated_by_name ?? null, task: page.updated_task_ref ?? null, at: page.updated_at }
    : null;
  const shownBefore = changed ? before : null;

  return {
    changed,
    changedBoardIds: boardIds,
    before: shownBefore,
    by,
    side: shownBefore ? side : 'after' as ChangeSide,
    setSide,
  };
}
