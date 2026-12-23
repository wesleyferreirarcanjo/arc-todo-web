import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import { EvidenceSettings } from './EvidenceSettings';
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

it('pins both sides of a failed attempt and clears the frame on an expired retry', async () => {
  const step = {
    runId: 'checkout',
    stepId: 'Pay',
    branchId: 'a',
    outcome: 'failed',
    errors: [],
    elapsedMs: 125,
  };
  const events = [
    { ...step, seq: 1, attemptId: 'first', before: 'one', after: 'two' },
    { ...step, seq: 2, attemptId: 'retry', captureReason: 'expired' },
  ];
  vi.stubGlobal('fetch', async (url: string) => {
    if (url.endsWith('/live')) return Response.json({ owner: true, branchId: 'a' });
    if (url.includes('/artifacts/')) return new Response(url, { headers: { 'Content-Type': 'image/png' } });
    return Response.json({ events, lastSeq: 2, state: { branches: [{ id: 'a', status: 'failed' }] } });
  });
  let n = 0;
  URL.createObjectURL = () => 'blob:' + ++n;
  URL.revokeObjectURL = vi.fn();
  const { unmount } = render(
    <MemoryRouter initialEntries={['/?run=checkout&visit=1']}>
      <LiveRun projectId="p" mobile={false} />
    </MemoryRouter>,
  );
  try {
    const before = await screen.findByAltText('Before action');
    fireEvent.click(screen.getByRole('button', { name: 'After' }));
    expect(before.isConnected).toBe(false);
    const after = await screen.findByAltText('After action');
    expect(after.getAttribute('src')).not.toBe(before.getAttribute('src'));
    fireEvent.click(screen.getByText('Mini player'));
    expect(await screen.findByAltText('After action')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Next visit' }));
    expect(screen.queryByAltText('After action')).toBeNull();
    expect(screen.getByText('Image expired')).toBeTruthy();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith(after.getAttribute('src'));
  } finally {
    unmount();
    vi.unstubAllGlobals();
  }
});

const auth = vi.hoisted(() => ({ isAdmin: false }));
vi.mock('../../context/AuthContext', () => ({ useAuth: () => auth }));

it('shows read-only storage to project members and preserves settings across failed saves', async () => {
  const policy = { mode: 'all', retentionDays: 30, maxBytes: null, usedBytes: 2 };
  const requests = vi.fn(async (url: string, options?: RequestInit) => {
    expect(url).toContain('/projects/p/qa-runs/evidence-policy');
    if (options?.method === 'PUT') return Response.json({}, { status: 403 });
    return Response.json(policy);
  });
  vi.stubGlobal('fetch', requests);
  const { unmount, rerender } = render(<EvidenceSettings project="p" />);
  try {
    fireEvent.click(screen.getByText('Capture'));
    const limit = (await screen.findByLabelText('Storage limit (bytes)')) as HTMLInputElement;
    expect(limit.matches(':disabled')).toBe(true);
    expect(screen.queryByText('Save settings')).toBeNull();
    auth.isAdmin = true;
    rerender(<EvidenceSettings project="p" />);
    fireEvent.click(screen.getByLabelText('Failures only'));
    fireEvent.change(limit, { target: { value: '12345' } });
    fireEvent.click(screen.getByText('Save settings'));
    await screen.findByText(/Could not save/);
    expect(limit.value).toBe('12345');
    expect(JSON.parse(String(requests.mock.calls[1][1]?.body))).toEqual({
      mode: 'failures',
      retentionDays: 30,
      maxBytes: 12345,
    });
  } finally {
    auth.isAdmin = false;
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
    for (const [field, option] of [['Time zone', 'UTC'], ['Repeat', 'Daily']]) {
      fireEvent.click(screen.getByRole('combobox', { name: field }));
      fireEvent.click(screen.getByRole('option', { name: option, hidden: true }));
    }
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

it('reports passed steps and the running step to the map beside the panel', async () => {
  const visit = (seq: number, stepId: string, outcome: string) =>
    ({ runId: 'run', seq, branchId: 'a', stepId, outcome, errors: [], persona: 'Guest', action: 'click', at: seq });
  const events = [visit(1, 'bag', 'passed'), visit(2, 'delivery', 'passed'), visit(3, 'payment', 'running')];
  vi.stubGlobal('fetch', async (url: string) => {
    if (url.includes('/stream')) return new Response(new ReadableStream());
    if (url.endsWith('/live')) return Response.json({ owner: true, mode: 'running', branchId: 'a', lastSeq: 3 });
    return Response.json({ lastSeq: 3, events, state: { branches: [{ id: 'a', stepId: 'payment', status: 'running' }] } });
  });
  const onProgress = vi.fn();
  const { unmount } = render(
    <MemoryRouter initialEntries={['/?view=live&run=run']}>
      <LiveRun projectId="p" mobile={false} onProgress={onProgress} />
    </MemoryRouter>,
  );
  try {
    await waitFor(() => expect(onProgress).toHaveBeenLastCalledWith({
      activeStepId: 'payment', passedStepIds: ['bag', 'delivery'], failedStepId: undefined,
    }));
  } finally {
    unmount();
    vi.unstubAllGlobals();
  }
  expect(onProgress).toHaveBeenLastCalledWith();
});
