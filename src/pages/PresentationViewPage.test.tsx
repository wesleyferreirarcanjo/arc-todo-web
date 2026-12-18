import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PresentationViewPage } from './PresentationViewPage';

const SLIDES = [
  { n: 1, w: 1440, h: 900, caption: 'Home' },
  { n: 2, w: 1440, h: 900, caption: 'Checkout' },
  { n: 3, w: 375, h: 2400, caption: null },
];

type Handler = (url: string, init?: RequestInit) => Response;

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

let handler: Handler;
const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) =>
  Promise.resolve(handler(String(input), init)),
);

function okHandler(overrides: Partial<Record<string, Handler>> = {}): Handler {
  return (url, init) => {
    const path = new URL(url).pathname;
    for (const [suffix, fn] of Object.entries(overrides)) {
      if (path.endsWith(suffix) && fn) return fn(url, init);
    }
    if (path.endsWith('/unlock')) {
      const { password } = JSON.parse(String(init?.body)) as { password: string };
      return password === 'right'
        ? json(200, { access: 'acc', title: 'Client review', slide_count: 3, allow_pdf: false, expires_at: '2027-01-01' })
        : json(401, { message: 'That password is not right.' });
    }
    if (path.endsWith('/slides')) return json(200, SLIDES);
    if (/\/slides\/\d+$/.test(path)) return new Response(new Blob(['png']), { status: 200 });
    return json(404, { message: 'This presentation is not available.' });
  };
}

function renderPage() {
  return render(
    <MemoryRouter initialEntries={['/p/tok123']}>
      <Routes>
        <Route path="/p/:token" element={<PresentationViewPage />} />
      </Routes>
    </MemoryRouter>,
  );
}

async function unlock() {
  await userEvent.type(screen.getByLabelText('Password'), 'right');
  await userEvent.click(screen.getByRole('button', { name: 'Open presentation' }));
}

beforeEach(() => {
  sessionStorage.clear();
  fetchMock.mockClear();
  vi.stubGlobal('fetch', fetchMock);
  let id = 0;
  URL.createObjectURL = vi.fn(() => `blob:slide-${++id}`);
  URL.revokeObjectURL = vi.fn();
  Object.defineProperty(navigator, 'language', { value: 'en-US', configurable: true });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('PresentationViewPage', () => {
  it('shows the inline error and keeps the typed password', async () => {
    handler = okHandler();
    renderPage();
    const field = screen.getByLabelText('Password');
    await userEvent.type(field, 'wrong');
    await userEvent.click(screen.getByRole('button', { name: 'Open presentation' }));
    expect(await screen.findByText('That password is not right.')).toBeInTheDocument();
    expect(field).toHaveValue('wrong');
    expect(field).toHaveAttribute('aria-invalid', 'true');
  });

  it('unlocks, shows slide 1 of 3, and ArrowRight moves to slide 2', async () => {
    handler = okHandler();
    renderPage();
    await unlock();
    expect(await screen.findByRole('heading', { name: 'Client review' })).toBeInTheDocument();
    expect(await screen.findByText('1 / 3')).toBeInTheDocument();
    expect(await screen.findByAltText('Home')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Previous' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Download PDF' })).not.toBeInTheDocument();
    expect(sessionStorage.getItem('arc-present:tok123')).toContain('"access":"acc"');
    expect(localStorage.length).toBe(0);

    fireEvent.keyDown(window, { key: 'ArrowRight' });
    expect(await screen.findByText('2 / 3')).toBeInTheDocument();
    expect(await screen.findByAltText('Checkout')).toBeInTheDocument();

    fireEvent.keyDown(window, { key: 'End' });
    expect(await screen.findByText('3 / 3')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Next' })).not.toBeInTheDocument();

    for (const [input] of fetchMock.mock.calls) {
      expect(new URL(String(input)).pathname.startsWith('/public/presentations/')).toBe(true);
    }
  });

  it('shows the not-available sentence when a slide answers 404', async () => {
    handler = okHandler({ '/slides/1': () => json(404, { message: 'gone' }) });
    renderPage();
    await unlock();
    expect(await screen.findByText('This presentation is not available.')).toBeInTheDocument();
    expect(screen.queryByLabelText('Password')).not.toBeInTheDocument();
    expect(sessionStorage.getItem('arc-present:tok123')).toBeNull();
  });

  it('returns to the password with a notice when the session ends', async () => {
    handler = okHandler({ '/slides': () => json(401, { message: 'expired' }) });
    renderPage();
    await unlock();
    await waitFor(() =>
      expect(screen.getByText('Your session ended. Enter the password again.')).toBeInTheDocument(),
    );
    expect(screen.getByLabelText('Password')).toBeInTheDocument();
  });

  it('shows the lockout message on 429', async () => {
    handler = okHandler({ '/unlock': () => json(429, { message: 'locked' }) });
    renderPage();
    await unlock();
    expect(await screen.findByText('Too many attempts. Try again in 15 minutes.')).toBeInTheDocument();
  });
});
