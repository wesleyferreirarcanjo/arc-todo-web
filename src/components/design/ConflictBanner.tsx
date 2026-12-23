import type { DesignConflict } from '../../types/design';
import { Button, Notice } from 'arc-frontend/react';

function formatTime(value: string): string {
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

interface ConflictBannerProps {
  conflict: DesignConflict;
  onReload: () => void;
  onKeepMine: () => void;
}

export function ConflictBanner({ conflict, onReload, onKeepMine }: ConflictBannerProps) {
  const who = conflict.updated_by_name ? `${conflict.updated_by_name} saved` : 'Saved';
  const when = formatTime(conflict.updated_at);
  return (
    <Notice tone="warning" role="alert" className="design-conflict" title="This page changed somewhere else." actions={<>
      <Button size="sm" variant="primary" onClick={onKeepMine}>
        Keep mine
      </Button>
      <Button size="sm" onClick={onReload}>
        Reload
      </Button>
    </>}>
      {when ? `${who} at ${when}.` : `${who}.`}
    </Notice>
  );
}
