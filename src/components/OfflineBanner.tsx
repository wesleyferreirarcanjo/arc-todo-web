import { Button, Notice } from 'arc-frontend/react';
import { useOfflineStatus } from '../hooks/useOfflineStatus';

export function OfflineBanner() {
  const { offline, dismissed, dismiss } = useOfflineStatus();
  if (!offline || dismissed) return null;

  return (
    <Notice
      className="offline-banner"
      title="You&apos;re offline. The app shell still works, but changes won&apos;t save until you&apos;re back online."
      actions={
        <Button size="sm" onClick={dismiss}>
          Dismiss
        </Button>
      }
    />
  );
}
