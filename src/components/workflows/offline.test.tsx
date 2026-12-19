import { expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { apiRequest } from '../../lib/api/client';
import Offline from './Offline';

vi.mock('../../lib/api/client', () => ({ apiRequest: vi.fn() }));
import { readiness, type Branch } from '../../lib/workflows/readiness';

const path: Branch = { persona: 'Valid ZIP', branchId: 'valid', steps: ['pay'], blockers: [], coverage: 'learned' };
it('only marks a learned path verified with clean offline replay evidence', () => {
  const verified = { ...path, coverage: 'verified' as const, replayRunId: 'fresh' };
  const replay = { mode: 'offline', clef: false, branches: [{ status: 'passed' }] };
  expect(readiness(path)).toBe('Learned');
  expect(readiness(verified)).toBe('Learned');
  expect(readiness(verified, replay)).toBe('Verified');
  expect(readiness(verified, { ...replay, branches: [{ status: 'failed' }] })).toBe('Needs review');
  expect(readiness({ ...path, coverage: 'untested', blockers: [{ stepId: 'pay', reason: 'AI decision required.' }] })).toBe('AI required');
  expect(readiness({ ...path, coverage: 'untested' })).toBe('Untested');
});

it('keeps Clef independent from the actor and opens the recorded changed warning', async () => {
  const group = { workflowId: 'checkout', revision: 4, title: 'Guest checkout', module: 'Shop', entryId: 'entry' };
  const user = userEvent.setup();
  const request = vi.mocked(apiRequest);
  request.mockImplementation(async url => {
    if (url.endsWith('/revisions/4')) return { id: 'r', draft: { steps: [], screens: [], setupRef: 'bag' } };
    if (url.endsWith('/readiness')) return { revisionId: 'r', branches: [
      { ...path, coverage: 'verified', replayRunId: 'good' },
      { ...path, persona: 'Short ZIP', branchId: 'short', replayRunId: 'changed' },
      { ...path, branchId: 'ai', persona: 'Decision', blockers: [{ stepId: 'pay', reason: 'AI decision required.' }] },
    ] };
    const failed = url.includes('/changed/');
    return {
      state: { revisionId: 'r', mode: url.includes('/guide/') ? 'assisted' : 'offline',
        browser: 'remote', clef: false, clefCalls: 0, branches: [{ status: failed ? 'failed' : 'passed' }] },
      events: failed ? [{ diagnosis: { findingId: 'warning', reason: 'text' } }] : [],
    };
  });
  function Search() { return <output>{useLocation().search}</output>; }
  render(<MemoryRouter initialEntries={['/?run=guide']}><Offline project="forma" group={group} /><Search /></MemoryRouter>);
  const toggle = await screen.findByRole('checkbox');
  expect(toggle).not.toBeChecked();
  expect(screen.getByText(/no AI calls/)).toBeInTheDocument();
  expect(screen.getByText('Needs review')).toBeInTheDocument();
  expect(screen.getByText(/expected text changed/)).toBeInTheDocument();
  expect(screen.getByText(/Remote Chrome/)).toBeInTheDocument();
  toggle.focus();
  await user.keyboard(' ');
  expect(toggle).toBeChecked();
  expect(screen.getByText(/Local model +\/ +Disconnected/)).toBeInTheDocument();
  expect(request.mock.calls.every(([, options]) => !options?.method)).toBe(true);
  await user.click(screen.getByRole('button', { name: /Decision/ }));
  expect(screen.getByText(/Local model +\/ +Required/)).toBeInTheDocument();
  expect(screen.queryByText(/disconnected/i)).not.toBeInTheDocument();
  expect(screen.queryByText('Start replay')).not.toBeInTheDocument();
  await user.click(screen.getByText('Inspect finding'));
  const search = new URLSearchParams(screen.getByRole('status').textContent!);
  expect(Object.fromEntries(search)).toMatchObject({ view: 'findings', finding: 'warning', branch: 'short', revision: '4', run: 'changed', guided: 'guide' });
});
