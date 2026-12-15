import { useCallback, useEffect, useState } from 'react';
import {
  createDesignVersion,
  fetchDesignVersion,
  fetchDesignVersions,
} from '../../lib/api/design';
import { userMessage, WEB_ERROR } from '../../lib/errors/messages';
import type { DesignVersion, DesignVersionSummary } from '../../types/design';

/** Versions of one page; only loads while the History panel is open. */
export function useDesignHistory(orgId: string, projectId: string, pageId: string | null, open: boolean) {
  const [versions, setVersions] = useState<DesignVersionSummary[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<DesignVersion | null>(null);
  const [saving, setSaving] = useState(false);

  const refresh = useCallback(async () => {
    if (!pageId) return;
    setLoading(true);
    try {
      setVersions(await fetchDesignVersions(orgId, projectId, pageId));
      setError(null);
    } catch (err) {
      setError(userMessage(err, WEB_ERROR.LOAD, { thing: 'the history' }));
    } finally {
      setLoading(false);
    }
  }, [orgId, projectId, pageId]);

  useEffect(() => {
    setPreview(null);
    if (open) void refresh();
  }, [open, pageId, refresh]);

  const select = useCallback(
    async (id: string) => {
      if (!pageId) return;
      try {
        setPreview(await fetchDesignVersion(orgId, projectId, pageId, id));
        setError(null);
      } catch (err) {
        setError(userMessage(err, WEB_ERROR.LOAD, { thing: 'this version' }));
      }
    },
    [orgId, projectId, pageId],
  );

  const save = useCallback(
    async (name: string) => {
      if (!pageId) return;
      setSaving(true);
      try {
        await createDesignVersion(orgId, projectId, pageId, { name, auto: false });
        await refresh();
      } catch (err) {
        setError(userMessage(err, WEB_ERROR.SAVE, { thing: 'the version' }));
        throw err;
      } finally {
        setSaving(false);
      }
    },
    [orgId, projectId, pageId, refresh],
  );

  return { versions, loading, error, preview, saving, select, save, refresh, clearPreview: () => setPreview(null) };
}
