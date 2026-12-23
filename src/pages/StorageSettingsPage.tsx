import { userMessage, WEB_ERROR } from '../lib/errors/messages';
import { useCallback, useEffect, useState } from 'react';
import { Button, EmptyState, Notice, StatTile } from 'arc-frontend/react';
import { ChatbotSettingsNav } from '../components/ChatbotSettingsNav';
import { SettingsPageShell } from '../components/SettingsPageShell';
import { SHELL_MOBILE_QUERY, useMediaQuery } from '../hooks/useMediaQuery';
import { fetchEvidenceStorageUsage } from '../lib/api/storage';
import type { EvidenceStorageUsage } from '../types/storage';

export const STORAGE_EMPTY =
  'No evidence files yet. Attach images or videos on a task checklist and they will appear here.';

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) {
    return '0 B';
  }
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let value = bytes;
  let unitIndex = 0;
  while (value >= 1024 && unitIndex < units.length - 1) {
    value /= 1024;
    unitIndex += 1;
  }
  const digits = value >= 100 || unitIndex === 0 ? 0 : value >= 10 ? 1 : 2;
  return `${value.toFixed(digits)} ${units[unitIndex]}`;
}

/** Cloudflare decimal GB (1e9), so 10000000000 bytes reads "10 GB". */
function formatDecimalGb(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) {
    return '0 GB';
  }
  const gb = bytes / 1e9;
  if (Number.isInteger(gb) || gb >= 10) {
    return `${gb.toFixed(0)} GB`;
  }
  return `${parseFloat(gb.toFixed(2))} GB`;
}

export function StorageSettingsPage() {
  const isPhone = useMediaQuery(SHELL_MOBILE_QUERY);
  const [usage, setUsage] = useState<EvidenceStorageUsage | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadUsage = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchEvidenceStorageUsage();
      setUsage(data);
    } catch (err) {
      setError(
        userMessage(err, WEB_ERROR.LOAD, { thing: 'storage usage' }),
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadUsage();
  }, [loadUsage]);

  const retentionDays = usage?.retentionDays ?? 30;

  const refresh = (
    <Button onClick={() => void loadUsage()} disabled={loading}>
      Refresh
    </Button>
  );

  return (
    <SettingsPageShell
      title="Storage"
      subtitle="Task evidence (QA images and videos) storage across the system. Admin only."
      actions={isPhone ? undefined : refresh}
    >
      <ChatbotSettingsNav />

      {error ? <Notice tone="danger" title={error} /> : null}

      {loading && !usage ? (
        <p className="status-message" role="status">
          Loading storage usage…
        </p>
      ) : null}

      {usage && usage.fileCount === 0 ? (
        <EmptyState
          icon="storage"
          title={STORAGE_EMPTY}
        />
      ) : null}

      {usage && usage.fileCount > 0 ? (
        <div className="settings-stat-grid">
          <StatTile
            label="Files"
            value={usage.fileCount.toLocaleString()}
          />
          <StatTile
            label="Cloudflare"
            value={`${formatDecimalGb(usage.cloudflareBytes)} of 10 GB`}
            detail={`${usage.cloudflareBytes.toLocaleString()} bytes`}
          />
          <StatTile
            label="Still on the server"
            value={formatBytes(usage.serverMediaBytes)}
            detail={`${usage.serverMediaBytes.toLocaleString()} bytes`}
          />
        </div>
      ) : null}

      {usage ? (
        <p className="settings-note">
          Evidence older than {retentionDays} day
          {retentionDays === 1 ? '' : 's'} is deleted automatically. Recent
          uploads remain available until they reach that age.
        </p>
      ) : null}

      {isPhone ? refresh : null}
    </SettingsPageShell>
  );
}
