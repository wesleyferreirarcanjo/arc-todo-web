import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import { LiveRun } from './LiveRun';

it('holds a past click through new branch activity, hide, expand and reconnect without dispatch', async () => {
  const visit = {
    runId: 'checkout',
    seq: 1,
    branchId: 'a',
    persona: 'Guest',
    action: 'click',
    stepId: 'Pay',
    outcome: 'passed',
    before: 'masked',
    geometry: { width: 800, height: 500, x: 0.25, y: 0.9 },
    errors: [],
    at: 123,
  };
  const other = { ...visit, seq: 2, branchId: 'b', stepId: 'ZIP', before: null };
  let stream!: ReadableStreamDefaultController;
  const requests = vi.fn(async (url: string) => {
    if (url.includes('/stream'))
      return new Response(
        new ReadableStream({
          start(c) {
            stream = c;
          },
        }),
      );
    if (url.includes('/artifacts/'))
      return new Response('masked', { headers: { 'Content-Type': 'image/png' } });
    if (url.endsWith('/live'))
      return Response.json({ owner: true, mode: 'running', branchId: 'b', lastSeq: 1 });
    return Response.json({ lastSeq: 1, state: { branches: [], browser: 'remote' }, events: [visit] });
  });
  vi.stubGlobal('fetch', requests);
  URL.createObjectURL = () => 'blob:masked';
  URL.revokeObjectURL = vi.fn();
  const { unmount } = render(
    <MemoryRouter initialEntries={['/?view=live&run=checkout']}>
      <LiveRun projectId="p" mobile={false} />
    </MemoryRouter>,
  );
  try {
    fireEvent.click(await screen.findByText('Recorded actions'));
    fireEvent.click(await screen.findByRole('button', { name: /1 .*Pay/ }));
    stream.enqueue(
      new TextEncoder().encode('data: ' + JSON.stringify({ events: [other], lastSeq: 2 }) + '\n\n'),
    );
    await screen.findByRole('button', { name: /2 .*ZIP/ });
    fireEvent.click(screen.getByText('Close history'));
    fireEvent.click(screen.getByText('Mini player'));
    fireEvent.click(screen.getAllByText('Hide player')[0]);
    fireEvent.click(screen.getByText('Expand live'));
    stream.close();
    fireEvent.click(await screen.findByText('Reconnect'));
    await waitFor(() =>
      expect(requests.mock.calls.filter(([url]) => url.endsWith('/snapshot')).length).toBe(2),
    );
    const marker = (await screen.findAllByLabelText('Action position'))[0];
    expect(marker.style.left).toBe('25%');
    expect(marker.style.top).toBe('90%');
    expect(
      requests.mock.calls.every(([url]) => url.includes('/qa-runs/checkout/') && !url.endsWith('/control')),
    ).toBe(true);
  } finally {
    unmount();
    vi.unstubAllGlobals();
  }
});

it('starts the chosen revision only on submit and opens its returned run', async () => {
  const requests = vi.fn(async (url: string, options?: RequestInit) => {
    if (url.endsWith('/qa-runs')) return Response.json({ runIds: ['actual-run'] });
    if (url.endsWith('/live')) return Response.json({ owner: false, mode: 'running' });
    if (url.includes('revisions/'))
      return Response.json({
        id: 'rev',
        workflowId: 'wf',
        revision: 3,
        draft: { personaRefs: ['Guest'], journey: 'Guest checkout', environmentRef: 'Staging' },
      });
    return Response.json({ summaries: [] });
  });
  vi.stubGlobal('fetch', requests);
  const { unmount } = render(
    <MemoryRouter initialEntries={['/?view=live']}>
      <LiveRun projectId="p" workflow="wf" revision={3} mobile={false} />
    </MemoryRouter>,
  );
  try {
    const start = await screen.findByText('Start run');
    const writes = () => requests.mock.calls.filter(([, options]) => options?.method === 'POST');
    expect(writes()).toHaveLength(0);
    fireEvent.click(start);
    await waitFor(() =>
      expect(requests.mock.calls.some(([url]) => url.endsWith('/qa-runs/actual-run/live'))).toBe(true),
    );
    expect(writes()).toHaveLength(1);
    expect(JSON.parse(String(writes()[0][1]?.body))).toMatchObject({
      revisionRefs: ['rev'],
      environmentRef: 'Staging',
      personas: ['Guest'],
      requestId: expect.any(String),
    });
  } finally {
    unmount();
    vi.unstubAllGlobals();
  }
});

it('keeps compact actions on the active branch and names them from the pinned revision', async () => {
  const steps = ['Continue to payment', 'Check ZIP'].map((target, id) => ({
    id: String(id),
    screenId: 'Delivery',
    target,
    outcome: { expected: [] },
  }));
  const state = {
    workflowId: 'wf',
    revision: 1,
    revisionId: 'rev',
    environmentRef: 'Staging',
    branches: [{ id: 'a', stepId: '0', status: 'running' }],
  };
  const events = steps.map((step, i) => ({
    runId: 'checkout',
    seq: i + 1,
    branchId: i ? 'b' : 'a',
    stepId: step.id,
    before: 'masked',
  }));
  vi.stubGlobal('fetch', async (url: string) => {
    if (url.includes('/stream')) return new Response(new ReadableStream());
    if (url.includes('/artifacts/')) return new Response(null, { headers: { 'Content-Type': 'image/png' } });
    if (url.endsWith('/live'))
      return Response.json({ owner: true, mode: 'running', branchId: 'a', lastSeq: 2 });
    if (url.endsWith('/impact')) return Response.json({ changes: [] });
    if (url.includes('revisions/'))
      return Response.json({ id: 'rev', draft: { steps, screens: [], edges: [] } });
    return Response.json({ state, lastSeq: 2, events });
  });
  const { unmount, container } = render(
    <MemoryRouter initialEntries={['/?view=live&run=checkout&player=mini']}>
      <LiveRun projectId="p" mobile={false} />
    </MemoryRouter>,
  );
  try {
    await waitFor(() =>
      expect(container.querySelector('.wf-actions button')?.textContent).toContain('Continue to payment'),
    );
    expect(container.querySelectorAll('.wf-actions button')).toHaveLength(1);
  } finally {
    unmount();
    vi.unstubAllGlobals();
  }
});

it('pins the chosen revision and pauses only future runs', async () => {
  const draft = { journey: 'Payment', environmentRef: 'env', personaRefs: ['Guest'], steps: [] };
  const schedule = { id: 's', origin: 'https://test.example', personas: ['Guest'], revisionRefs: ['rev'],
    timeZone: 'UTC', cadence: 'daily', nextDueAt: '2099-01-01T00:00:00Z', outcomes: ['stopped'], runIds: ['r'] };
  const writes: unknown[] = [];
  vi.stubGlobal('fetch', async (url: string, options: RequestInit) => {
    if (url.includes('/revisions/')) return Response.json({ id: 'rev', workflowId: 'w', revision: 2, draft });
    if (url.includes('/workflows?')) return Response.json({ summaries: [] });
    if (options.body) {
      writes.push([url.split('/qa-runs/')[1], options.method, JSON.parse(String(options.body))]);
      const enabled = options.method === 'POST';
      return Response.json({ ...schedule, enabled, status: enabled ? 'queued' : 'paused' });
    }
    return Response.json({ enabled: true, admin: true, origin: schedule.origin, schedules: [] });
  });
  const { unmount } = render(<MemoryRouter><LiveRun projectId="p" workflow="w" revision={2} mobile /></MemoryRouter>);
  try {
    fireEvent.click(await screen.findByText('Schedule run'));
    fireEvent.change(await screen.findByLabelText('First run'), { target: { value: '2099-01-01T00:00' } });
    fireEvent.change(screen.getByLabelText('Time zone'), { target: { value: 'UTC' } });
    fireEvent.change(screen.getByLabelText('Repeat'), { target: { value: 'daily' } });
    fireEvent.click(screen.getByText('Enable schedule'));
    fireEvent.click(await screen.findByText('Pause schedule'));
    await screen.findByText('Resume schedule');
    expect(writes).toEqual([
      ['schedules', 'POST', { revisionRefs: ['rev'], personas: ['Guest'], environmentRef: 'env',
        enabled: true, cadence: 'daily', timeZone: 'UTC', nextDueAt: '2099-01-01T00:00:00.000Z' }],
      ['schedules/s', 'PATCH', { enabled: false }],
    ]);
  } finally {
    unmount();
    vi.unstubAllGlobals();
  }
});

it('keeps disabled, active and blocked schedules readable without allowing changes', async () => {
  const schedules = ['disabled', 'active', 'blocked'].map(status => ({
    id: status, status, cadence: 'weekly', revisionRefs: ['rev'], personas: ['Guest'], outcomes: [],
    reason: status === 'blocked' ? 'Owner access revoked.' : null, runIds: status === 'active' ? ['r'] : [],
    nextDueAt: '2099-01-01T00:00:00Z', timeZone: 'UTC', enabled: true,
  }));
  vi.stubGlobal('fetch', async () => Response.json({ enabled: true, admin: false, schedules }));
  const { unmount } = render(<MemoryRouter><LiveRun projectId="p" mobile={false} /></MemoryRouter>);
  try {
    fireEvent.click(screen.getByText('Schedule run'));
    await screen.findByText(/Owner access revoked/);
    expect(screen.getByText(/weekly · disabled/)).toBeTruthy();
    expect(screen.getByText(/weekly · active/)).toBeTruthy();
    expect(screen.getByText('Open run')).toBeTruthy();
    expect(screen.queryByText('Pause schedule')).toBeNull();
    expect(screen.queryByText('Enable schedule')).toBeNull();
  } finally {
    unmount();
    vi.unstubAllGlobals();
  }
});
