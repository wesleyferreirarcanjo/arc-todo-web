import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';
import { Investigation } from './Investigation';
import { viewportPreset } from './ViewportSettings';

afterEach(() => vi.unstubAllGlobals());

function Address() {
  return <output>{useLocation().search}</output>;
}

it('pins a clipped step, shows missing widths and rejects stale approvals', async () => {
  const widths = [767, 768, 769];
  const events = widths.map((width, seq) => ({
    runId: 'r', seq: seq + 1, stepId: 'Cart', persona: 'Guest', outcome: 'passed',
    viewport: { width }, after: 'frame',
    layout: { status: seq === 1 ? 'failed' : 'changed', digest: 'hash', baselineRevision: 3,
      findings: seq === 1 ? [{ kind: 'clipped', target: 'control-1', expected: 44, actual: 32 }] : [] },
  }));
  const post = vi.fn();
  vi.stubGlobal('fetch', async (url: string, options: RequestInit) => {
    if (url.endsWith('/snapshot')) return Response.json({
      events, state: { viewportPlan: { widths, skipped: [] }, workflowId: 'w', revision: 1, revisionId: 'v' },
    });
    if (url.endsWith('/findings')) return Response.json([]);
    if (url.includes('/artifacts/')) return Response.json({}, { status: 403 });
    if (options.method === 'POST') {
      post(url, options.body);
      return Response.json({}, { status: 409 });
    }
    return Response.json({ id: 'v', draft: { steps: [{ id: 'Pay' }, { id: 'Cart' }] } });
  });
  const view = render(<MemoryRouter initialEntries={['/?run=r&step=Cart&width=768']}>
    <Investigation projectId="p" /><Address />
  </MemoryRouter>);
  try {
    await screen.findByText(/clipped.*measured 32/);
    await screen.findByText(/Image expired or unavailable/);
    expect(screen.queryByText('Replace reference')).toBeNull();
    fireEvent.click(screen.getByLabelText('Pay, 768 px, Missing'));
    screen.getByText(/No result/);
    fireEvent.click(screen.getByLabelText('Cart, 768 px, failed'));
    fireEvent.click(screen.getByRole('combobox', { name: 'Width' }));
    fireEvent.click(screen.getByRole('option', { name: '769 px', hidden: true }));
    screen.getByText(/run=r&step=Cart&width=769/);
    fireEvent.click(screen.getByText('Replace reference'));
    await screen.findByText(/Reference changed/);
    expect(post).toHaveBeenCalledWith(expect.stringContaining('/qa-runs/r/baselines/3'), '{"expectedRevision":3}');
  } finally { view.unmount(); }
});

it('sorts and de-duplicates widths and rejects invalid presets', () => {
  expect(viewportPreset('768, 320, 768', true)).toEqual({ widths: [320, 768], discover: true });
  expect(viewportPreset('0, 768', false)).toBeUndefined();
  expect(viewportPreset('4097', false)).toBeUndefined();
});
