import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Button, Icon, Notice } from 'arc-frontend/react';
import {
  authorizeMachineConnect,
  getMachineConnectStatus,
  type MachineConnectStatus,
} from '../lib/api/machines';
import { userMessage, WEB_ERROR } from '../lib/errors/messages';

const CALLBACK = 'arc-windows://connect/callback';
const POLL_INTERVAL_MS = 1_000;
const POLL_TIMEOUT_MS = 60_000;

type ConnectPhase = 'idle' | 'authorizing' | 'waiting' | 'connected' | 'timeout';

/** Accept only the fixed callback with `code` and `state`. */
export function machineCallbackTarget(callbackUrl: string): string {
  let url: URL;
  try {
    url = new URL(callbackUrl);
  } catch {
    throw new Error('The machine did not return a usable callback.');
  }
  const fixed = `${url.protocol}//${url.host}${url.pathname}`;
  if (fixed !== CALLBACK) {
    throw new Error('The machine callback did not match the expected link.');
  }
  const code = url.searchParams.get('code');
  const state = url.searchParams.get('state');
  if (!code || !state) {
    throw new Error('The machine callback is missing the connect code.');
  }
  for (const key of url.searchParams.keys()) {
    if (key !== 'code' && key !== 'state') {
      throw new Error('The machine callback included an unexpected value.');
    }
  }
  return url.toString();
}

export function ConnectMachinePage() {
  const [params] = useSearchParams();
  const state = params.get('state') ?? '';
  const codeChallenge = params.get('code_challenge') ?? '';
  const name = params.get('name')?.trim() || undefined;
  const installId = params.get('install_id')?.trim() || undefined;
  const displayName = name || 'this PC';
  const ready =
    /^[A-Za-z0-9_-]{16,128}$/.test(state) &&
    /^[A-Za-z0-9_-]{43,128}$/.test(codeChallenge);

  const [phase, setPhase] = useState<ConnectPhase>('idle');
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [connected, setConnected] = useState<MachineConnectStatus | null>(null);
  const [error, setError] = useState<string | null>(
    ready
      ? null
      : 'This connection link is incomplete. Start it again from the PC.',
  );
  const [errorCode, setErrorCode] = useState<string | undefined>();
  const continueRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    document.title = 'Connect this machine · Arc Todo';
    return () => {
      document.title = 'Arc Todo';
    };
  }, []);

  // Disabled-while-busy drops focus to body; a retryable error or timeout hands it back.
  useEffect(() => {
    if ((error || phase === 'timeout') && ready) {
      continueRef.current?.focus();
    }
  }, [error, phase, ready]);

  // Token exchange links the PC before its relay socket is online.
  useEffect(() => {
    if (phase !== 'waiting' || !sessionId) return;

    let cancelled = false;
    let inFlight = false;

    const timeoutId = window.setTimeout(() => {
      if (cancelled) return;
      cancelled = true;
      window.clearInterval(intervalId);
      setPhase('timeout');
    }, POLL_TIMEOUT_MS);

    const intervalId = window.setInterval(() => {
      if (cancelled || inFlight) return;
      inFlight = true;
      void getMachineConnectStatus(sessionId)
        .then((res) => {
          if (cancelled) return;
          if (res.status === 'connected') {
            setConnected(res);
            if (!res.online) return;
            cancelled = true;
            window.clearInterval(intervalId);
            window.clearTimeout(timeoutId);
            setPhase('connected');
          }
        })
        .catch(() => {
          // Transient poll failure; keep polling until the 60 s timeout.
        })
        .finally(() => {
          inFlight = false;
        });
    }, POLL_INTERVAL_MS);

    return () => {
      cancelled = true;
      window.clearInterval(intervalId);
      window.clearTimeout(timeoutId);
    };
  }, [phase, sessionId]);

  async function continueToMachine() {
    setPhase('authorizing');
    setSessionId(null);
    setConnected(null);
    setError(null);
    setErrorCode(undefined);
    try {
      const result = await authorizeMachineConnect({
        state,
        codeChallenge,
        name,
        ...(installId ? { installId } : {}),
      });
      const target = machineCallbackTarget(result.callbackUrl);
      window.location.assign(target);
      if (result.sessionId) {
        setSessionId(result.sessionId);
        setPhase('waiting');
      } else {
        setPhase('idle');
      }
    } catch (err) {
      // ponytail: userMessage echoes non-generic Error.message, so ENOENT leaks.
      // Catalog client-side failures; API errors still go through userMessage.
      // Upgrade: treat filesystem/stack fragments as generic in userMessage.
      setError(
        userMessage(
          err && typeof err === 'object' && 'status' in err ? err : {},
          WEB_ERROR.LOAD,
          { thing: 'this machine' },
        ),
      );
      setErrorCode(WEB_ERROR.LOAD);
      setPhase('idle');
    }
  }

  const remoteLine = connected
    ? connected.remoteEnabled
      ? 'Remote control is on'
      : connected.relinked
        ? 'Remote control is off. Turn it on in Devices.'
        : 'Remote control is off'
    : null;

  return (
    <main className="login-page">
      <div className="login-stage">
        <div className="login-card">
          <Icon name="brand" className="login-mark" />
          <h1>Connect this machine</h1>

          {phase === 'waiting' ? (
            <div
              key="waiting"
              className="connect-machine-state connect-machine-waiting"
              aria-live="polite"
              aria-busy="true"
            >
              <span className="connect-machine-spinner" aria-hidden="true" />
              <p className="status-message">
                {connected
                  ? `${connected.name} is linked. Waiting for Arc Windows to come online…`
                  : `Waiting for ${displayName} to finish connecting…`}
              </p>
            </div>
          ) : phase === 'connected' && connected ? (
            <div
              key="connected"
              className="connect-machine-state connect-machine-done"
              aria-live="polite"
            >
              <p className="connect-machine-success">
                <Icon name="check" className="connect-machine-check" />
                <span>{connected.name} is connected</span>
              </p>
              <p className="subtitle">{remoteLine}</p>
              <Link className="arc-btn" to="/devices">
                Open Devices
              </Link>
            </div>
          ) : (
            <div key="before" className="connect-machine-state">
              {name ? (
                <p className="connect-machine-name">
                  <strong>{name}</strong>
                </p>
              ) : null}
              <p className="subtitle">
                Reconnects this PC if it was connected before.
              </p>
              {phase === 'timeout' ? (
                <Notice
                  tone="danger"
                  title={connected
                    ? `${connected.name} is linked. Open Arc Windows to check the connection and pause setting.`
                    : `${displayName} did not finish connecting. Open the Arc Windows tray and choose Connect this machine… again.`}
                />
              ) : null}
              {error && <Notice tone="danger" title={error} data-error-code={errorCode} />}
              {phase === 'authorizing' ? (
                <p
                  className="status-message"
                  aria-live="polite"
                  aria-busy="true"
                >
                  Connecting…
                </p>
              ) : null}
              <Button
                ref={continueRef}
                variant="primary"
                autoFocus={ready}
                busy={phase === 'authorizing'}
                disabled={!ready || phase === 'authorizing'}
                onClick={() => void continueToMachine()}
              >
                {phase === 'authorizing'
                  ? 'Connecting…'
                  : 'Connect this machine'}
              </Button>
            </div>
          )}
        </div>
      </div>
    </main>
  );
}
