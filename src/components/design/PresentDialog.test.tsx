import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { DesignPresentation } from '../../types/design';
import { PresentDialog } from './PresentDialog';

const api = vi.hoisted(() => ({
  fetchDesignPage: vi.fn(),
  fetchPresentations: vi.fn(),
  createPresentation: vi.fn(),
  fetchPresentation: vi.fn(),
  updatePresentation: vi.fn(),
  deletePresentation: vi.fn(),
  buildPresentation: vi.fn(),
  fetchPresentationSlideUrl: vi.fn(),
  downloadPresentationPdf: vi.fn(),
  fetchPresentationLinks: vi.fn(),
  createPresentationLink: vi.fn(),
  revokePresentationLink: vi.fn(),
}));
vi.mock('../../lib/api/design', () => api);

const pages = [
  { id: 'p1', name: 'Home', boards: [{ id: 'b1', name: 'Desktop', w: 1440, h: 900 }] },
  { id: 'p2', name: 'Login', boards: [{ id: 'b2', name: 'Phone', w: 375, h: 812 }] },
  { id: 'p3', name: 'Pricing', boards: [{ id: 'b3', name: 'Desktop', w: 1440, h: 1200 }] },
];

const deck = (patch: Partial<DesignPresentation> = {}): DesignPresentation => ({
  id: 'd1',
  title: 'Client review',
  slides: [
    { page_id: 'p1', board_id: 'b1', caption: '' },
    { page_id: 'p2', board_id: 'b2', caption: '' },
    { page_id: 'p3', board_id: 'b3', caption: '' },
  ],
  built_at: '2026-12-18T10:00:00Z',
  built_slide_count: 3,
  stale: true,
  warnings: [],
  ...patch,
});

beforeEach(() => {
  api.fetchPresentations.mockResolvedValue([
    { id: 'd1', title: 'Client review', slide_count: 3, built_at: '2026-12-18T10:00:00Z', stale: true },
  ]);
  api.fetchPresentation.mockResolvedValue(deck());
  api.fetchPresentationLinks.mockResolvedValue([]);
  api.fetchPresentationSlideUrl.mockResolvedValue('blob:slide');
  api.updatePresentation.mockImplementation(async (_o, _p, _id, patch) => deck(patch));
  api.buildPresentation.mockResolvedValue({ built_at: '2026-12-18T12:00:00Z', slide_count: 3, warnings: [] });
  api.createPresentationLink.mockResolvedValue({
    id: 'l1', token: 'tok123', password: 'secret-pass-42', expires_at: '2026-12-25T12:00:00Z',
  });
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

async function openDeck() {
  render(<PresentDialog open onClose={() => undefined} orgId="o" projectId="p" pages={pages} />);
  fireEvent.click(await screen.findByRole('button', { name: /Client review/ }));
  await screen.findByRole('list', { name: 'Slides' });
}

it('offers Update presentation while stale and Create link once built', async () => {
  await openDeck();
  const update = screen.getByRole('button', { name: 'Update presentation' });
  expect(update.dataset.variant).toBe('primary');
  expect(screen.getByRole('button', { name: 'Create link' }).dataset.variant).toBeUndefined();

  fireEvent.click(update);
  await waitFor(() => expect(screen.queryByRole('button', { name: 'Update presentation' })).toBeNull());
  expect(api.buildPresentation).toHaveBeenCalledWith('o', 'p', 'd1');
  expect(screen.getByRole('button', { name: 'Create link' }).dataset.variant).toBe('primary');
});

it('shows the password once and drops it when the panel closes', async () => {
  api.fetchPresentation.mockResolvedValue(deck({ stale: false }));
  await openDeck();
  fireEvent.click(screen.getByRole('button', { name: 'Create link' }));
  fireEvent.click(screen.getByRole('button', { name: 'Create' }));

  expect(await screen.findByDisplayValue('secret-pass-42')).toBeTruthy();
  expect(screen.getByDisplayValue(`${location.origin}/p/tok123`)).toBeTruthy();
  expect(screen.getByText('The password is shown only now.')).toBeTruthy();
  expect(api.createPresentationLink).toHaveBeenCalledWith('o', 'p', 'd1', { expires_in_days: 7, allow_pdf: false });

  fireEvent.click(screen.getByRole('button', { name: 'Done' }));
  await waitFor(() => expect(screen.queryByDisplayValue('secret-pass-42')).toBeNull());
  expect(document.body.innerHTML).not.toContain('secret-pass-42');
});

it('moves the focused slide with Alt+ArrowDown', async () => {
  await openDeck();
  const list = screen.getByRole('list', { name: 'Slides' });
  const first = within(list).getByRole('button', { name: 'Slide 1: Home · Desktop' });
  first.focus();
  fireEvent.keyDown(first, { key: 'ArrowDown', altKey: true });

  const names = within(list).getAllByRole('button', { name: /^Slide \d:/ }).map((b) => b.getAttribute('aria-label'));
  expect(names).toEqual(['Slide 1: Login · Phone', 'Slide 2: Home · Desktop', 'Slide 3: Pricing · Desktop']);
  expect(screen.getByText('Slide moved to position 2 of 3')).toBeTruthy();
  await waitFor(() => expect(document.activeElement?.getAttribute('aria-label')).toBe('Slide 2: Home · Desktop'));
  await waitFor(() => expect(api.updatePresentation).toHaveBeenCalledWith('o', 'p', 'd1', {
    slides: [
      { page_id: 'p2', board_id: 'b2', caption: '' },
      { page_id: 'p1', board_id: 'b1', caption: '' },
      { page_id: 'p3', board_id: 'b3', caption: '' },
    ],
  }), { timeout: 2000 });
});

it('shows a thumbnail and the caption of every slide in the list', async () => {
  const built = deck({ stale: false });
  api.fetchPresentation.mockResolvedValue({ ...built, slides: built.slides.map((s, i) => ({ ...s, caption: `Caption ${i + 1}` })) });
  await openDeck();
  const list = screen.getByRole('list', { name: 'Slides' });
  await waitFor(() => expect(list.querySelectorAll('img.present-thumb')).toHaveLength(3));
  for (const n of [1, 2, 3]) expect(within(list).getByText(`Caption ${n}`)).toBeTruthy();
});
