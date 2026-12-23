import { usePwaInstall } from '../hooks/usePwaInstall';
import { usePushNotifications } from '../hooks/usePushNotifications';
import { NavRow } from 'arc-frontend/react';

export function PwaControls() {
  const { canInstall, install, isIos, isStandalone } = usePwaInstall();
  const { optedIn, loading, enable, disable } = usePushNotifications();

  const showIosHint = isIos && !isStandalone;

  return (
    <>
      {canInstall ? (
        <NavRow icon="install" label="Install app" onClick={() => void install()} />
      ) : null}

      {showIosHint ? (
        <NavRow
          icon="install"
          label="Install (iOS)"
          aria-label="How to install on iOS"
          onClick={() => {
            window.alert(
              'To install Arc Todo on iOS: tap Share, then Add to Home Screen.',
            );
          }}
        />
      ) : null}

      <NavRow
        icon="bell"
        label={optedIn ? 'Disable alerts' : 'Enable alerts'}
        aria-label={optedIn ? 'Disable notifications' : 'Enable notifications'}
        disabled={loading}
        onClick={() => void (optedIn ? disable() : enable())}
      />
    </>
  );
}
