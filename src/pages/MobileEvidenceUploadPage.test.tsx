import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MobileEvidenceUploadPage } from './MobileEvidenceUploadPage';

const ctx = { displayId: '#arc-845', taskTitle: 'Task', stepLabel: 'Open the QR popover', expiresAt: '2030-01-01T00:00:00Z' };

function renderPage(url: string) {
  render(
    <MemoryRouter initialEntries={[url]}>
      <MobileEvidenceUploadPage />
    </MemoryRouter>,
  );
}

describe('MobileEvidenceUploadPage', () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('shows the invalid state without a token and never calls the API', () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    renderPage('/qa/mobile-upload');
    expect(screen.getByText(/expired or is not valid/)).toBeTruthy();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('shows the invalid state on 401 without card details', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 401, json: async () => ({}) }));
    renderPage('/qa/mobile-upload?token=bad');
    expect(await screen.findByText('Link not valid')).toBeTruthy();
    expect(screen.queryByText('#arc-845')).toBeNull();
  });

  it('uploads the chosen file with the bearer token and shows confirmation', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({ ok: true, status: 200, json: async () => ctx })
      .mockResolvedValueOnce({ ok: true, status: 201, json: async () => ({ evidenceId: 'e1' }) });
    vi.stubGlobal('fetch', fetchMock);
    renderPage('/qa/mobile-upload?token=good');
    expect(await screen.findByText('#arc-845')).toBeTruthy();
    expect(screen.getByText('Open the QR popover')).toBeTruthy();
    await userEvent.upload(
      screen.getByLabelText('Photos or videos'),
      new File(['x'], 'shot.png', { type: 'image/png' }),
    );
    await userEvent.type(screen.getByLabelText('Motivo (optional)'), 'wrong color');
    await userEvent.click(screen.getByRole('button', { name: 'Send evidence' }));
    await waitFor(() => expect(screen.getByText('Evidence sent')).toBeTruthy());
    const [url, init] = fetchMock.mock.calls[1];
    expect(url).toContain('/mobile-evidence-upload/files');
    expect(init.headers.Authorization).toBe('Bearer good');
    expect((init.body as FormData).get('caption')).toBe('wrong color');
  });
});
