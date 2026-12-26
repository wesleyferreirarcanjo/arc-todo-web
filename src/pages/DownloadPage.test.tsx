import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DownloadPage } from './DownloadPage';

describe('DownloadPage', () => {
  beforeEach(() => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ version: '0.1.0' }),
      }),
    );
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('offers only the versioned Windows setup beside intact browser downloads', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({
      ok: true,
      json: async () => ({ version: '0.1.0' }),
      text: async () => JSON.stringify({
        product: 'Arc Windows', arch: 'x64', version: '0.1.10', releasedAt: '2026-12-20T10:00:00Z',
        size: 45678, sha256: 'a'.repeat(64), file: 'arc-windows-0.1.10-setup.exe',
      }),
    })));
    render(<MemoryRouter><DownloadPage /></MemoryRouter>);
    expect(await screen.findByRole('link', { name: 'Download for Windows' }))
      .toHaveAttribute('href', '/arc-windows/arc-windows-0.1.10-setup.exe');
    expect(screen.getByText('Version 0.1.10')).toBeInTheDocument();
    expect(fetch).toHaveBeenCalledWith('/arc-windows/version.json',
      expect.objectContaining({ credentials: 'omit', redirect: 'error', cache: 'no-store' }));
  });

  it('shows Download heading, version, and both browser zips', async () => {
    render(
      <MemoryRouter>
        <DownloadPage />
      </MemoryRouter>,
    );

    expect(
      screen.getByRole('heading', { level: 1, name: 'Download' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: 'Download for Chrome/Edge' }),
    ).toHaveAttribute('href', '/extension/chromium.zip');
    expect(
      screen.getByRole('link', { name: 'Download for Firefox' }),
    ).toHaveAttribute('href', '/extension/firefox.zip');

    await waitFor(() => {
      expect(screen.getByText('Version 0.1.0')).toBeInTheDocument();
    });
    expect(
      screen.getByRole('heading', { name: 'Evidence lab' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: 'Open evidence lab' }),
    ).toHaveAttribute('href', '/download/extension-lab');
    expect(
      screen
        .getByRole('heading', { level: 1, name: 'Download' })
        .closest('.download-page'),
    ).toHaveClass('is-tight-page');
    expect(screen.queryByRole('button', { name: /filters/i })).not.toBeInTheDocument();
  });

  it('shows a load alert when version.json fails and keeps Evidence lab', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({ ok: false, json: async () => ({}) }),
    );

    render(
      <MemoryRouter>
        <DownloadPage />
      </MemoryRouter>,
    );

    expect(await screen.findByText(/Windows installer is unavailable/)).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Download for Windows' })).toBeNull();
    const alert = screen.getAllByRole('alert')[0];
    expect(alert).toHaveAttribute('data-error-code', 'ERR-ARC-WEB-05');
    expect(alert).toHaveTextContent("Couldn't load the extension version");
    expect(screen.queryByText(/Version /)).not.toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: 'Open evidence lab' }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        /In Firefox, open about:debugging, select This Firefox, then Load Temporary Add-on/,
      ),
    ).toBeInTheDocument();
  });
});
