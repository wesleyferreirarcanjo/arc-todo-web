import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import type { AgentRun } from '../lib/api/agentRuns';
import { AgentRunPopover } from './AgentRunPopover';

const api = vi.hoisted(() => ({ sendAgentRunMessage: vi.fn() }));
vi.mock('../lib/api/agentRuns', () => api);

const run = (over: Partial<AgentRun> = {}): AgentRun => ({
  id: 'r1',
  agent_name: 'Codex',
  owner_name: 'wes',
  is_mine: true,
  last_tool: 'update_task',
  task_id: 't1',
  design_page_id: null,
  last_seen_at: new Date(Date.now() - 4000).toISOString(),
  pending: 0,
  last_delivered_at: null,
  ...over,
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.restoreAllMocks();
});

const open = () => fireEvent.click(screen.getByRole('button', { name: 'AI working' }));

it('sends a redirect and shows Sent, then Delivered once the agent picked it up', async () => {
  api.sendAgentRunMessage.mockResolvedValue({ id: 'm1' });
  const view = render(<AgentRunPopover run={run()} orgId="o1" projectId="p1" label="AI working" />);
  open();
  expect(screen.getByText('Last: update_task · 4s ago')).toBeTruthy();
  fireEvent.change(screen.getByLabelText('Redirect'), { target: { value: '  Use the blue token ' } });
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
  });
  expect(api.sendAgentRunMessage).toHaveBeenCalledWith('o1', 'p1', 'r1', 'redirect', 'Use the blue token');
  expect(screen.getByRole('status').textContent).toBe('Sent');
  view.rerender(
    <AgentRunPopover run={run({ last_delivered_at: '2026-12-19T10:00:00.000Z' })} orgId="o1" projectId="p1" label="AI working" />,
  );
  expect(screen.getByRole('status').textContent).toBe('Delivered');
});

it('sends Stop', async () => {
  api.sendAgentRunMessage.mockResolvedValue({ id: 'm2' });
  render(<AgentRunPopover run={run()} orgId="o1" projectId="p1" label="AI working" />);
  open();
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Stop' }));
  });
  expect(api.sendAgentRunMessage).toHaveBeenCalledWith('o1', 'p1', 'r1', 'stop', undefined);
});

it('asks for text instead of sending an empty redirect', () => {
  render(<AgentRunPopover run={run()} orgId="o1" projectId="p1" label="AI working" />);
  open();
  fireEvent.click(screen.getByRole('button', { name: 'Send' }));
  expect(api.sendAgentRunMessage).not.toHaveBeenCalled();
  expect(screen.getByText('Write what the agent should do instead.')).toBeTruthy();
  expect(screen.getByLabelText('Redirect').getAttribute('aria-invalid')).toBe('true');
});

it('shows only the info to people who do not own the agent', () => {
  render(<AgentRunPopover run={run({ is_mine: false })} orgId="o1" projectId="p1" label="AI working" />);
  open();
  expect(screen.getByText('Running as wes')).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Stop' })).toBeNull();
  expect(screen.queryByRole('button', { name: 'Send' })).toBeNull();
});

it('closes on Escape and returns focus to the trigger', () => {
  // jsdom cannot parse :popover-open, which the library asks for before it closes.
  const query = Element.prototype.querySelector;
  vi.spyOn(Element.prototype, 'querySelector').mockImplementation(function (this: Element, selector: string) {
    return selector === ':popover-open' ? null : query.call(this, selector);
  });
  render(<AgentRunPopover run={run()} orgId="o1" projectId="p1" label="AI working" />);
  open();
  fireEvent.keyDown(document, { key: 'Escape' });
  expect(screen.queryByLabelText('Redirect')).toBeNull();
  expect(document.activeElement).toBe(screen.getByRole('button', { name: 'AI working' }));
});
