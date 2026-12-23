import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { createRef } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createNode } from '../../lib/design/nodeDefaults';
import { CONNECT_PROMPT } from '../../lib/design/review';
import type { DesignDoc } from '../../types/design';
import { AgentStatus, ReviewTray, type ReviewTrayHandle } from './ReviewTray';
import { useDesignReview } from './useDesignReview';

const api = vi.hoisted(() => ({
  fetchDesignReview: vi.fn(),
  saveDesignReview: vi.fn(),
  inviteDesignReviewAgent: vi.fn(),
  sendDesignReviewRequest: vi.fn(),
  disconnectDesignReviewAgent: vi.fn(),
  sendDesignReviewOutcome: vi.fn(),
}));
vi.mock('../../lib/api/design', () => api);
const agentRuns = vi.hoisted(() => ({ useAgentRuns: vi.fn(() => [] as unknown[]) }));
vi.mock('../../hooks/useAgentRuns', () => agentRuns);

const text = (id: string, name: string) =>
  createNode('text', { id, name, text: { ...createNode('text').text!, content: name } });
const doc: DesignDoc = { schema: 1, nodes: [createNode('board', { id: 'b1', name: 'Home', children: [text('t1', 'Title'), text('t2', 'Body')] })] };

const pairing = (over: Record<string, unknown> = {}) => ({
  status: 'none',
  agent_name: null,
  expires_at: null,
  pending: 0,
  agent_state: null,
  agent_message: null,
  agent_message_at: null,
  ...over,
});
const paired = (over: Record<string, unknown> = {}) => pairing({ status: 'paired', agent_name: 'Claude Code', ...over });
const server = (p: ReturnType<typeof pairing>, proposals: unknown[] = []) => ({ revision: 1, state: null, pairing: p, proposals });

function Harness({ tray, onAccept = () => undefined }: { tray?: React.Ref<ReviewTrayHandle>; onAccept?: (d: DesignDoc) => void }) {
  const review = useDesignReview({ orgId: 'o1', projectId: 'p1', pageId: 'pg', enabled: true, base: doc });
  return (
    <ReviewTray ref={tray} review={review} page={{ id: 'pg', name: 'Home' }} version={3} base={doc} resolved={doc}
      selection={[]} onSelect={() => undefined} onCenter={() => undefined} onAccept={onAccept} compact={false} />
  );
}

async function mount(p: ReturnType<typeof pairing>, proposals: unknown[] = [], onAccept?: (d: DesignDoc) => void) {
  api.fetchDesignReview.mockResolvedValue(server(p, proposals));
  const tray = createRef<ReviewTrayHandle>();
  render(<Harness tray={tray} onAccept={onAccept} />);
  await waitFor(() => expect(api.fetchDesignReview).toHaveBeenCalled());
  await act(async () => undefined);
  return tray;
}

const pin = (tray: React.RefObject<ReviewTrayHandle | null>, id: string) => act(() => tray.current!.pin(id));
const button = (name: string | RegExp) => screen.getByRole('button', { name });
const primaries = () => document.querySelectorAll('.review-tray-head [data-variant="primary"], .review-tray-foot [data-variant="primary"]');

beforeEach(() => {
  api.saveDesignReview.mockResolvedValue({ revision: 2 });
  api.sendDesignReviewRequest.mockResolvedValue({ seq: 1 });
  api.sendDesignReviewOutcome.mockResolvedValue({ seq: 1, duplicate: false });
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.useRealTimers();
});

it('shows the empty state and explains why sending and copying are unavailable', async () => {
  await mount(paired());
  expect(screen.getByText('No pins yet')).toBeTruthy();
  const reason = screen.getByText('Click a layer on the design to pin it.');
  for (const name of ['Send to agent', 'Copy notes']) {
    const b = button(name) as HTMLButtonElement;
    expect(b.disabled).toBe(true);
    expect(b.getAttribute('aria-describedby')).toBe(reason.id);
  }
});

it('offers Connect agent as the only primary when no agent is connected', async () => {
  api.inviteDesignReviewAgent.mockResolvedValue({ code: 'AB12CD', expires_at: '2026-12-18T12:00:00Z' });
  await mount(pairing());
  expect(primaries()).toHaveLength(1);
  expect(primaries()[0].textContent).toBe('Connect agent');
  expect(screen.getByText('Off')).toBeTruthy();
  await act(async () => fireEvent.click(button('Connect agent')));
  expect(api.inviteDesignReviewAgent).toHaveBeenCalledTimes(1);
});

it('shows the code and copies the connect prompt once invited', async () => {
  const writeText = vi.fn().mockResolvedValue(undefined);
  Object.assign(navigator, { clipboard: { writeText } });
  api.inviteDesignReviewAgent.mockResolvedValue({ code: 'AB12CD', expires_at: '2026-12-18T12:00:00Z' });
  await mount(pairing());
  await act(async () => fireEvent.click(button('Connect agent')));
  expect(screen.getByText('AB12CD')).toBeTruthy();
  expect(screen.getByText(/Works once, until/)).toBeTruthy();
  expect(primaries()).toHaveLength(0);
  await act(async () => fireEvent.click(button('Copy prompt')));
  expect(writeText).toHaveBeenCalledWith(CONNECT_PROMPT('AB12CD', 'o1', 'p1'));
});

it('sends pins to the paired agent once', async () => {
  const tray = await mount(paired());
  pin(tray, 't1');
  pin(tray, 't2');
  pin(tray, 't1');
  expect(screen.getAllByLabelText(/Note for pin/)).toHaveLength(2);
  await act(async () => fireEvent.click(button('Send to agent')));
  expect(api.sendDesignReviewRequest).toHaveBeenCalledTimes(1);
});

it('blocks a second send while the request is waiting', async () => {
  const tray = await mount(paired({ pending: 1 }));
  pin(tray, 't1');
  const send = button('Send to agent');
  expect(send.getAttribute('aria-busy')).toBe('true');
  await act(async () => fireEvent.click(send));
  expect(api.sendDesignReviewRequest).not.toHaveBeenCalled();
  expect(screen.getByText('Waiting for agent')).toBeTruthy();
});

it('renders the agent message as plain text in the live region', async () => {
  await mount(paired({ agent_state: 'working', agent_message: 'Reading the board <b>x</b>', agent_message_at: new Date().toISOString() }));
  const region = document.querySelector('.review-tray-agent')!;
  expect(region.getAttribute('aria-live')).toBe('polite');
  expect(region.textContent).toContain('Reading the board <b>x</b>');
  expect(region.querySelector('b')).toBeNull();
  expect(screen.getByText('Waiting for agent')).toBeTruthy();
});

it('shows an agent proposal as a draft and commits only on Accept', async () => {
  const onAccept = vi.fn();
  const proposal = {
    seq: 1, proposal_id: 'p-1', request_id: null, label: 'New title', agent: 'Claude Code', base_version: 3,
    ops: [{ op: 'update', id: 't1', patch: { name: 'Renamed' } }], created_at: '',
  };
  await mount(paired(), [proposal], onAccept);
  expect(screen.getByText('Draft shown')).toBeTruthy();
  const accept = button('Accept 1');
  expect(primaries()).toHaveLength(1);
  expect(primaries()[0]).toBe(accept);
  expect(onAccept).not.toHaveBeenCalled();
  fireEvent.click(accept);
  expect(onAccept).toHaveBeenCalledTimes(1);
});

it('says the agent disconnected when the connection ends while waiting', async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  await mount(paired({ pending: 1 }));
  api.fetchDesignReview.mockResolvedValue(server(pairing()));
  await act(async () => {
    await vi.advanceTimersByTimeAsync(4100);
  });
  expect(screen.getByRole('alert').textContent).toBe('The agent disconnected. Connect again to resend.');
  expect(primaries()[0].textContent).toBe('Connect agent');
});

it('keeps the pinned note when the clipboard refuses, and shows the notes to copy by hand', async () => {
  Object.assign(navigator, { clipboard: { writeText: vi.fn().mockRejectedValue(new Error('denied')) } });
  const tray = await mount(pairing());
  pin(tray, 't1');
  fireEvent.change(screen.getByLabelText('Note for pin 1'), { target: { value: 'Make it bolder' } });
  await act(async () => fireEvent.click(button('Copy notes')));
  const manual = screen.getByLabelText(/Copying was blocked/) as HTMLTextAreaElement;
  expect(manual.value).toContain('Make it bolder');
  expect(manual.value).toContain('"node_id": "t1"');
  expect((screen.getByLabelText('Note for pin 1') as HTMLInputElement).value).toBe('Make it bolder');
});

it('reads Copied for 1.5s after Copy notes succeeds', async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  Object.assign(navigator, { clipboard: { writeText: vi.fn().mockResolvedValue(undefined) } });
  const tray = await mount(pairing());
  pin(tray, 't1');
  await act(async () => fireEvent.click(button('Copy notes')));
  expect(button('Copied')).toBeTruthy();
  await act(async () => {
    await vi.advanceTimersByTimeAsync(1500);
  });
  expect(button('Copy notes')).toBeTruthy();
});

it('fades a removed pin row out before it leaves the list', async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  const tray = await mount(pairing());
  pin(tray, 't1');
  fireEvent.click(button('Remove pin 1'));
  expect(screen.getByLabelText('Note for pin 1').closest('li')!.dataset.state).toBe('removing');
  await act(async () => {
    await vi.advanceTimersByTimeAsync(200);
  });
  expect(screen.queryByLabelText('Note for pin 1')).toBeNull();
});

function StatusHarness() {
  const review = useDesignReview({ orgId: 'o1', projectId: 'p1', pageId: 'pg', enabled: true, base: doc });
  return <AgentStatus review={review} orgId="o1" projectId="p1" />;
}

it('shows AI working with the agent name while any MCP agent edits the design, paired or not', async () => {
  api.fetchDesignReview.mockResolvedValue(server(pairing()));
  agentRuns.useAgentRuns.mockReturnValue([
    { id: 'r1', agent_name: 'Codex', owner_name: 'wes', is_mine: true, last_tool: 'apply_design_ops', task_id: null,
      design_page_id: 'pg', last_seen_at: new Date().toISOString(), pending: 0, last_delivered_at: null },
  ]);
  render(<StatusHarness />);
  await act(async () => undefined);
  expect(screen.getByRole('button', { name: 'AI working · Codex' })).toBeTruthy();
  expect(screen.queryByText('No agent')).toBeNull();
  agentRuns.useAgentRuns.mockReturnValue([]);
});

it('shows No agent when no MCP agent is working on the design', async () => {
  api.fetchDesignReview.mockResolvedValue(server(pairing()));
  render(<StatusHarness />);
  await act(async () => undefined);
  expect(screen.getByRole('status').textContent).toBe('No agent');
});
