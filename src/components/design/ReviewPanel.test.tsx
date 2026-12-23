import { act, cleanup, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createNode } from '../../lib/design/nodeDefaults';
import type { DesignDoc } from '../../types/design';
import { ReviewTray } from './ReviewTray';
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

/** Live paste sits in a fold of the tray's More fold. */
const openPaste = () => ['More', 'Live paste'].forEach((name) => fireEvent.click(screen.getByRole('button', { name })));

const text = createNode('text', { id: 't1', name: 'Title', text: { ...createNode('text').text!, content: 'Hello' } });
const doc: DesignDoc = { schema: 1, nodes: [createNode('board', { id: 'b1', name: 'Home', children: [text] })] };

function Harness({ selection, onAccept }: { selection: string[]; onAccept: (d: DesignDoc) => void }) {
  const review = useDesignReview({ orgId: 'o', projectId: 'p', pageId: 'pg', enabled: true, base: doc });
  return (
    <ReviewTray
      review={review}
      page={{ id: 'pg', name: 'Home' }}
      version={3}
      base={doc}
      resolved={doc}
      selection={selection}
      onSelect={() => undefined}
      onCenter={() => undefined}
      onAccept={onAccept}
      compact={false}
    />
  );
}

beforeEach(() => {
  api.fetchDesignReview.mockResolvedValue({
    revision: 1,
    state: null,
    pairing: {
      status: 'none',
      agent_name: null,
      expires_at: null,
      pending: 0,
      agent_state: null,
      agent_message: null,
      agent_message_at: null,
    },
    proposals: [],
  });
  api.saveDesignReview.mockResolvedValue({ revision: 2 });
  api.sendDesignReviewOutcome.mockResolvedValue({ seq: 1, duplicate: false });
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

it('adds a pasted proposal to the draft and commits only on Accept', async () => {
  const onAccept = vi.fn();
  render(<Harness selection={[]} onAccept={onAccept} />);
  await waitFor(() => expect(api.fetchDesignReview).toHaveBeenCalled());
  openPaste();
  const proposal = { arcDesignProposal: 1, baseVersion: 3, label: 'New title', ops: [{ op: 'update', id: 't1', patch: { text: { content: 'Welcome' } } }] };
  fireEvent.change(screen.getByLabelText('Agent reply or HTML and CSS'), { target: { value: JSON.stringify(proposal) } });
  fireEvent.click(screen.getByRole('button', { name: 'Add to draft' }));
  expect(screen.getByText('New title')).toBeTruthy();
  expect(onAccept).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: /^Accept/ }));
  expect(onAccept).toHaveBeenCalledTimes(1);
  const accepted = onAccept.mock.calls[0][0] as DesignDoc;
  expect(accepted.nodes[0].children?.[0].text?.content).toBe('Welcome');
  expect(doc.nodes[0].children?.[0].text?.content).toBe('Hello');
  expect(api.sendDesignReviewOutcome).not.toHaveBeenCalled();
});

it('reports Accept and Reject of agent proposals back to the agent', async () => {
  const item = (seq: number, id: string) => ({
    seq,
    proposal_id: id,
    request_id: null,
    label: `Change ${seq}`,
    agent: 'Claude Code',
    base_version: 3,
    ops: [{ op: 'update', id: 't1', patch: { name: 'Renamed' } }],
    created_at: '',
  });
  api.fetchDesignReview.mockResolvedValue({
    revision: 1,
    state: null,
    pairing: {
      status: 'paired',
      agent_name: 'Claude Code',
      expires_at: null,
      pending: 0,
      agent_state: 'working',
      agent_message: 'Reading the board',
      agent_message_at: '2026-12-18T00:00:00Z',
    },
    proposals: [item(1, 'p-accept'), item(2, 'p-reject')],
  });
  const { result } = renderHook(() =>
    useDesignReview({ orgId: 'o', projectId: 'p', pageId: 'pg', enabled: true, base: doc }),
  );
  await waitFor(() => expect(result.current.state.lastSeq).toBe(2));
  expect(result.current.pairing.agent_message).toBe('Reading the board');
  act(() => result.current.dispatch({ type: 'accepted', changeIds: ['p-accept'] }));
  act(() => result.current.dispatch({ type: 'reject', changeId: 'p-reject' }));
  act(() => result.current.dispatch({ type: 'reject', changeId: 'not-an-agent-change' }));
  expect(api.sendDesignReviewOutcome.mock.calls).toEqual([
    ['o', 'p', 'pg', 'p-accept', 'accepted'],
    ['o', 'p', 'pg', 'p-reject', 'rejected'],
  ]);
});

it('shows a paste error inline and keeps the input', async () => {
  render(<Harness selection={[]} onAccept={() => undefined} />);
  await waitFor(() => expect(api.fetchDesignReview).toHaveBeenCalled());
  openPaste();
  const input = screen.getByLabelText('Agent reply or HTML and CSS') as HTMLTextAreaElement;
  fireEvent.change(input, { target: { value: '{"arcDesignProposal":1,"ops":[{"op":"nope"}]}' } });
  fireEvent.click(screen.getByRole('button', { name: 'Add to draft' }));
  expect(screen.getByRole('alert').textContent).toMatch(/unknown change/);
  expect(input.value).toContain('nope');
});
