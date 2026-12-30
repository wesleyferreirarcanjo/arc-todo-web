import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ProductTour } from './ProductTour';

const policy = vi.hoisted(() => vi.fn());
const manual = vi.hoisted(() => vi.fn());
const chapter = { id: 'c', topic: 'journeys', title: 'Buying', audience: 'buyer', status: 'approved', gaps: [], locale: 'en' };
vi.mock('../../lib/api/client', () => ({ apiRequest: policy }));
vi.mock('../../lib/auth/tokenStorage', () => ({ getStoredUser: () => ({ id: 'reader' }) }));
vi.mock('../../lib/api/users', () => ({ fetchMe: async () => ({ id: 'reader' }) }));
vi.mock('../../lib/api/documentation', () => ({
  contents: manual,
  readChapter: async () => ({ ...chapter, body: { verifiedAt: 'today', text: 'Choose a book.', sources: ['product:cart'],
    steps: [{ action: 'Add a book', result: 'One item' }] } }),
}));
vi.mock('../../lib/api/product', () => ({
  fetchProductMaps: async () => [{ id: 'shop', revision: 5 }],
  fetchProductBodies: async () => ({
    cart: { evidence: 'unknown', why: 'Unverified text' },
    a: { evidence: 'verified', ref: 'release:A', source_revision: 'v1', text: 'First' },
    b: { evidence: 'verified', ref: 'release:B', source_revision: 'v2', text: 'Second' },
    c: { evidence: 'illustrative', ref: 'release:C', source_revision: 'v3', text: 'Draft' },
  }),
}));

function mount() {
  policy.mockResolvedValue({ epoch: 1, mode: 'assisted', stopped: false, available: true });
  manual.mockResolvedValue({ revision: 3, chapters: [chapter] });
  render(<MemoryRouter><ProductTour project="p" map="shop" org="o" user="reader" revision={5}
    records={['cart', 'a', 'b', 'c'].map(id => ({ id, kind: id === 'cart' ? 'feature' : 'okf',
      hash: id, parentId: null, title: id, summary: '', links: [{ to: 'cart', type: 'related', reason: 'change' }] }))} /></MemoryRouter>);
}
beforeEach(() => { vi.stubEnv('VITE_VERIFICATION_REHEARSAL', '1'); });
afterEach(() => { vi.unstubAllEnvs(); });
afterEach(() => { cleanup(); localStorage.clear(); vi.clearAllMocks(); });

it('keeps skipped verified releases grouped by capability after reopening', async () => {
  mount();
  fireEvent.click(await screen.findByText('What’s new'));
  expect(await screen.findByText('First')).toBeTruthy();
  expect(screen.queryByText('Draft')).toBeNull();
  fireEvent.click(screen.getAllByText('Mark viewed')[1]);
  cleanup();
  mount();
  fireEvent.click(await screen.findByText('What’s new'));
  expect(await screen.findByText('First')).toBeTruthy();
  expect(screen.queryByText('Second')).toBeNull();
});

it('serves only approved material and blocks the next step after permission changes', async () => {
  mount();
  fireEvent.click(await screen.findByText('Understand my product'));
  fireEvent.click(await screen.findByText('Show me'));
  const marker = document.querySelector('[data-arc-tour]')!;
  async function read() {
    const nonce = crypto.randomUUID();
    const result = new Promise<string>(resolve => marker.addEventListener(nonce,
      event => resolve((event as CustomEvent).detail), { once: true }));
    marker.dispatchEvent(new CustomEvent('arc-tour-read', { detail: nonce }));
    return result;
  }
  expect(JSON.parse(await read())).toMatchObject({ role: 'buyer', purpose: 'Choose a book.', steps: [{ result: 'One item' }] });
  policy.mockResolvedValue({ epoch: 2, mode: 'classic', stopped: false, available: true });
  await act(async () => { expect(await read()).toBe(''); });
  expect(screen.getByRole('alert')).toBeTruthy();
  expect(manual).toHaveBeenCalledTimes(2);
});

it('does not request tours or expose ideas in Classic', () => {
  vi.stubEnv('VITE_VERIFICATION_REHEARSAL', undefined);
  mount();
  expect(policy).not.toHaveBeenCalled();
  expect(screen.queryByLabelText('Product tours')).toBeNull();
});
