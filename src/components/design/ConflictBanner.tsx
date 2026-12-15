import type { DesignConflict } from '../../types/design';
import { Button } from '../Button';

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
    <div className="design-conflict" role="alert">
      <div className="design-conflict-text">
        <strong>This page changed somewhere else.</strong>
        <span>{when ? `${who} at ${when}.` : `${who}.`}</span>
      </div>
      <div className="design-conflict-actions">
        <Button size="sm" variant="secondary" onClick={onReload}>
          Reload
        </Button>
        <Button size="sm" variant="primary" onClick={onKeepMine}>
          Keep mine
        </Button>
      </div>
    </div>
  );
}
