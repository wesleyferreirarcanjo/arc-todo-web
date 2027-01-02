import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { catalogMessage, WEB_ERROR } from '../lib/errors/messages';
import { ProtectedRoute } from '../components/ProtectedRoute';
import { DesktopConnectPage, desktopCallbackTarget, liveCallbackTarget } from './DesktopConnectPage';
import { LoginPage } from './LoginPage';

const authorizeDesktop = vi.hoisted(() => vi.fn());

const auth = vi.hoisted(() => ({ isAuthenticated: false }));

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({ isAuthenticated: auth.isAuthenticated, loginWithGoogle: vi.fn() }),
}));

vi.mock('../lib/api/client', () => ({
  authorizeDesktop,
  ApiError: class ApiError extends Error {
    status: number;
    constructor(message: string, status: number) {
      super(message);
      this.status = status;
    }
  },
}));

const state = 'state-value-0123456789';
const challenge = 'a'.repeat(43);
const livePath = `/desktop/connect?state=${state}&code_challenge=${challenge}&for=live`;
const liveCallback = `https://hub.example.com/live/callback?code=one-time-code&state=${state}`;

const at = (path: string) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <DesktopConnectPage />
    </MemoryRouter>,
  );

describe('DesktopConnectPage', () => {
  afterEach(() => {
    cleanup();
    authorizeDesktop.mockReset();
    sessionStorage.clear();
    auth.isAuthenticated = false;
    vi.unstubAllGlobals();
  });

  it('accepts only the live page callback with our own state', () => {
    expect(liveCallbackTarget(liveCallback, state)).toBe(liveCallback);
    for (const host of ['localhost:8080', '127.0.0.1:8080']) {
      const local = `http://${host}/live/callback?code=c&state=${state}`;
      expect(liveCallbackTarget(local, state)).toBe(local);
    }
    const query = `code=c&state=${state}`;
    for (const bad of [
      'not a url',
      `http://hub.example.com/live/callback?${query}`,
      `http://localhost.example.com/live/callback?${query}`,
      `arc-ide://localhost/live/callback?${query}`,
      `https://hub.example.com/live/callback/?${query}`,
      `https://hub.example.com/x/live/callback?${query}`,
      `https://user@hub.example.com/live/callback?${query}`,
      `https://:pass@hub.example.com/live/callback?${query}`,
      `https://hub.example.com/live/callback?${query}#`,
      `https://hub.example.com/live/callback?${query}&token=x`,
      `https://hub.example.com/live/callback?${query}&code=d`,
      `https://hub.example.com/live/callback?state=${state}`,
      'https://hub.example.com/live/callback?code=c&state=another-state-0123456789',
    ]) {
      expect(() => liveCallbackTarget(bad, state), bad).toThrow();
    }
  });

  it('asks before opening the live chat, then hands over the Hub callback', async () => {
    const user = userEvent.setup();
    const assign = vi.fn();
    vi.stubGlobal('location', { ...window.location, assign });
    authorizeDesktop.mockResolvedValue({ callbackUrl: liveCallback });
    at(livePath);

    expect(screen.getByRole('heading', { name: 'Open your live chat' })).toBeInTheDocument();
    expect(
      screen.getByText('Continue only if you just pressed Sign in on your live chat.'),
    ).toBeInTheDocument();
    expect(authorizeDesktop).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: 'Continue' }));
    expect(authorizeDesktop).toHaveBeenCalledWith({
      state,
      codeChallenge: challenge,
      target: 'live',
    });
    expect(assign).toHaveBeenCalledWith(liveCallback);
    expect(sessionStorage.getItem('arc-desktop-connect')).toBeNull();
  });

  it('refuses an unknown for value', () => {
    at(`/desktop/connect?state=${state}&code_challenge=${challenge}&for=other`);
    expect(screen.getByRole('button', { name: 'Continue to Arc IDE' })).toBeDisabled();
  });

  it('comes back with its parameters after the login page', () => {
    const app = (path: string) => (
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route element={<ProtectedRoute />}>
            <Route path="/desktop/connect" element={<DesktopConnectPage />} />
          </Route>
        </Routes>
      </MemoryRouter>
    );
    const view = render(app(livePath));
    auth.isAuthenticated = true;
    view.rerender(app(livePath));
    expect(screen.getByRole('heading', { name: 'Open your live chat' })).toBeInTheDocument();
    view.unmount();

    // An expired session: a full reload at /login, with only sessionStorage left.
    render(app('/login'));
    expect(screen.getByRole('button', { name: 'Continue' })).toBeEnabled();
  });

  it('rejects a callback that carries a credential', () => {
    expect(() =>
      desktopCallbackTarget(
        'arc-ide://arc-todo/callback?code=abc&state=state-value-0123456789&accessToken=secret',
      ),
    ).toThrow(/unexpected/);
    expect(() => desktopCallbackTarget('https://example.com/callback?code=abc&state=state-value-0123456789')).toThrow(
      /expected link/,
    );
  });

  it('exposes a main landmark, names the view, and focuses Continue', () => {
    render(
      <MemoryRouter initialEntries={[`/desktop/connect?state=${state}&code_challenge=${challenge}`]}>
        <DesktopConnectPage />
      </MemoryRouter>,
    );

    expect(screen.getByRole('main')).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { name: 'Connect Arc IDE' }),
    ).toBeInTheDocument();
    expect(document.title).toBe('Connect Arc IDE · Arc Todo');
    expect(
      screen.getByRole('button', { name: 'Continue to Arc IDE' }),
    ).toHaveFocus();
  });

  it('asks before opening Arc IDE and hands off only the callback', async () => {
    const user = userEvent.setup();
    const assign = vi.fn();
    vi.stubGlobal('location', { ...window.location, assign });
    authorizeDesktop.mockResolvedValue({
      callbackUrl: `arc-ide://arc-todo/callback?code=one-time-code&state=${state}`,
    });

    render(
      <MemoryRouter initialEntries={[`/desktop/connect?state=${state}&code_challenge=${challenge}`]}>
        <DesktopConnectPage />
      </MemoryRouter>,
    );

    await user.click(screen.getByRole('button', { name: 'Continue to Arc IDE' }));
    expect(authorizeDesktop).toHaveBeenCalledWith({ state, codeChallenge: challenge });
    expect(assign).toHaveBeenCalledWith(
      `arc-ide://arc-todo/callback?code=one-time-code&state=${state}`,
    );
    vi.unstubAllGlobals();
  });

  it('does not offer continue when the link is incomplete', () => {
    render(
      <MemoryRouter initialEntries={['/desktop/connect']}>
        <DesktopConnectPage />
      </MemoryRouter>,
    );
    expect(screen.getByRole('button', { name: 'Continue to Arc IDE' })).toBeDisabled();
    expect(screen.getByText(/incomplete/)).toBeInTheDocument();
  });

  it('shows catalog load copy instead of a raw authorize error and a polite busy status', async () => {
    const user = userEvent.setup();
    let rejectAuth!: (reason: Error) => void;
    authorizeDesktop.mockImplementation(
      () =>
        new Promise((_, reject) => {
          rejectAuth = reject;
        }),
    );

    render(
      <MemoryRouter initialEntries={[`/desktop/connect?state=${state}&code_challenge=${challenge}`]}>
        <DesktopConnectPage />
      </MemoryRouter>,
    );

    await user.click(screen.getByRole('button', { name: 'Continue to Arc IDE' }));
    const status = screen.getByText('Opening Arc IDE…');
    expect(status).toHaveClass('status-message');
    expect(status).toHaveAttribute('aria-live', 'polite');
    expect(screen.getByRole('button', { name: 'Continue to Arc IDE' })).toBeDisabled();

    rejectAuth(new Error('ENOENT secret'));
    expect(
      await screen.findByText(catalogMessage(WEB_ERROR.LOAD, { thing: 'Arc IDE' })),
    ).toBeInTheDocument();
    expect(screen.queryByText('ENOENT secret')).not.toBeInTheDocument();
  });
});
