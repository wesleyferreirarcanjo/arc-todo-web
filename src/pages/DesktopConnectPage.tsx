import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Button, Icon, Notice } from 'arc-frontend/react';
import { authorizeDesktop } from '../lib/api/client';
import { catalogMessage, WEB_ERROR } from '../lib/errors/messages';

const CALLBACK = 'arc-ide://arc-todo/callback';

/** Accept only the fixed callback with `code` and `state`. */
export function desktopCallbackTarget(callbackUrl: string): string {
  let url: URL;
  try {
    url = new URL(callbackUrl);
  } catch {
    throw new Error('Arc IDE did not return a usable callback.');
  }
  const fixed = `${url.protocol}//${url.host}${url.pathname}`;
  if (fixed !== CALLBACK) {
    throw new Error('Arc IDE callback did not match the expected link.');
  }
  const code = url.searchParams.get('code');
  const state = url.searchParams.get('state');
  if (!code || !state) {
    throw new Error('Arc IDE callback is missing the sign-in code.');
  }
  for (const key of url.searchParams.keys()) {
    if (key !== 'code' && key !== 'state') {
      throw new Error('Arc IDE callback included an unexpected value.');
    }
  }
  return url.toString();
}

/**
 * The Arc Hub live page callback: `/live/callback` with `code` and our own `state`,
 * over https (http only on this computer). The Hub's host comes from the API's settings.
 */
export function liveCallbackTarget(callbackUrl: string, state: string): string {
  const url = new URL(callbackUrl);
  const local = url.hostname === 'localhost' || url.hostname === '127.0.0.1';
  if (
    !(url.protocol === 'https:' || (url.protocol === 'http:' && local)) ||
    url.pathname !== '/live/callback' ||
    url.username ||
    url.password ||
    callbackUrl.includes('#') ||
    [...url.searchParams.keys()].sort().join() !== 'code,state' ||
    !url.searchParams.get('code') ||
    url.searchParams.get('state') !== state
  ) {
    throw new Error('Live chat callback did not match the expected link.');
  }
  return url.toString();
}

const IDE_COPY = {
  title: 'Connect Arc IDE',
  subtitle: 'Continue only if you just started this from Arc IDE on this computer.',
  action: 'Continue to Arc IDE',
  opening: 'Opening Arc IDE…',
  thing: 'Arc IDE',
  incomplete: 'This Arc IDE connection link is incomplete. Start it again from Arc IDE.',
};

const LIVE_COPY: typeof IDE_COPY = {
  title: 'Open your live chat',
  subtitle: 'Continue only if you just pressed Sign in on your live chat.',
  action: 'Continue',
  opening: 'Opening your live chat…',
  thing: 'your live chat',
  incomplete: 'This sign-in link is incomplete. Start it again from your live chat.',
};

export function DesktopConnectPage() {
  const [params] = useSearchParams();
  const target = params.get('for');
  const live = target === 'live';
  const copy = live ? LIVE_COPY : IDE_COPY;
  const state = params.get('state') ?? '';
  const codeChallenge = params.get('code_challenge') ?? '';
  const ready =
    (target === null || live) &&
    /^[A-Za-z0-9_-]{16,128}$/.test(state) &&
    /^[A-Za-z0-9_-]{43,128}$/.test(codeChallenge);
  const [error, setError] = useState<string | null>(ready ? null : copy.incomplete);
  const [busy, setBusy] = useState(false);
  const continueRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    document.title = `${copy.title} · Arc Todo`;
    return () => {
      document.title = 'Arc Todo';
    };
  }, [copy]);

  // An expired session reloads at /login without this address; LoginPage reads it back from here.
  useEffect(() => {
    if (live && ready) sessionStorage.setItem('arc-desktop-connect', `?${params}`);
  }, [live, ready, params]);

  // Disabled-while-busy drops focus to body; a retryable error hands it back.
  useEffect(() => {
    if (error && ready) continueRef.current?.focus();
  }, [error, ready]);

  async function continueToIde() {
    setBusy(true);
    setError(null);
    try {
      if (live) {
        const result = await authorizeDesktop({ state, codeChallenge, target: 'live' });
        const callback = liveCallbackTarget(result.callbackUrl, state);
        sessionStorage.removeItem('arc-desktop-connect');
        window.location.assign(callback);
      } else {
        const result = await authorizeDesktop({ state, codeChallenge });
        window.location.assign(desktopCallbackTarget(result.callbackUrl));
      }
    } catch {
      // ponytail: userMessage prefers Error.message, so ENOENT from authorizeDesktop would leak.
      // Pairing always uses the LOAD catalog; upgrade: treat errno-style copy as generic in userMessage.
      setError(catalogMessage(WEB_ERROR.LOAD, { thing: copy.thing }));
      setBusy(false);
    }
  }

  return (
    <main className="login-page">
      <div className="login-stage">
        <div className="login-card">
          <Icon name="brand" className="login-mark" />
          <h1>{copy.title}</h1>
          <p className="subtitle">{copy.subtitle}</p>
          {error && (
            <Notice
              tone="danger"
              title={error}
              data-error-code={ready ? WEB_ERROR.LOAD : undefined}
            />
          )}
          {busy ? (
            <p className="status-message" aria-live="polite">
              {copy.opening}
            </p>
          ) : null}
          <Button
            ref={continueRef}
            variant="primary"
            autoFocus={ready}
            busy={busy}
            disabled={!ready || busy}
            onClick={() => void continueToIde()}
          >
            {copy.action}
          </Button>
        </div>
      </div>
    </main>
  );
}
