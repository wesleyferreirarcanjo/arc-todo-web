import { cleanup, render, screen, fireEvent } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { apiRequest } from '../../lib/api/client';
import { Impact, changeFor } from './Impact';
import { MemoryRouter, useSearchParams } from 'react-router-dom';
import type { WorkflowRevision } from '../../lib/workflows/library';
import { Workflow } from './Workflow';

vi.mock('./Branch', () => ({ Branch: () => null }));
vi.mock('../../lib/api/client', () => ({ apiRequest: vi.fn() }));
afterEach(cleanup);

it('isolates ZIP changes and requests advice without saving the draft', async () => {
  const zip = { id: 'zip', screenId: 'delivery', expected: ['Invalid ZIP code'] };
  const change = { impactId: 'pending', stage: 'development' as const, sourceRevision: 'abc',
    buildRef: null, ref: 'ZIP validation', before: 'old', after: 'new', steps: [zip] };
  const impact = { environmentRef: 'staging', deployedBuild: 'v2', uncoveredScreens: ['delivery'],
    changes: [change, { ...change, impactId: 'release', stage: 'deployment' as const, buildRef: 'v2' }] };
  expect(changeFor(impact, { screenId: 'delivery', stepIds: ['address'] })).toBeUndefined();
  expect(changeFor(impact, { screenId: 'delivery', stepIds: ['address','zip'] })?.step.id).toBe('zip');
  const advice = 'Verify the warning';
  vi.mocked(apiRequest).mockResolvedValue({ draft: advice });
  const { unmount } = render(<Impact projectId="forma" impact={impact} stepId="zip" />);
  screen.getByText(/In development.*abc/);
  screen.getByText(/Deployed.*v2/);
  expect(apiRequest).not.toHaveBeenCalled();
  fireEvent.click(screen.getAllByText('Request recommendation')[0]);
  await screen.findByText(advice);
  unmount();
  expect(apiRequest).toHaveBeenCalledTimes(1);
  expect(vi.mocked(apiRequest).mock.calls[0][0]).toBe('/projects/forma/workflows/impact/pending/recommend');
  expect(zip.expected).toEqual(['Invalid ZIP code']);
});

it('keeps the branch visible and returns to the original action after inspection', () => {
  const group = { workflowId: 'guest', revision: 4, entryId: 'delivery', title: 'Checkout', module: 'Bag' };
  const steps = ['Delivery', 'ZIP warning'].map(target => ({
    target, id: target.toLowerCase(), screenId: target, action: 'click', preconditions: [],
    outcome: { expected: [target], forbidden: [], deadlineMs: 5000 },
  }));
  const revision = { draft: { steps, edges: [], journey: group.title, screens: [] } } as unknown as WorkflowRevision;
  const states = steps.map(s => ({ id: s.id, title: s.target, stepIds: [s.id], screenId: s.screenId, coverage: 'fresh' as const }));
  const edges = [{ from: 'delivery', to: 'zip warning', count: 0, authored: true, label: 'Short ZIP' }];
  const report = { environmentRef: 'test', deployedBuild: null, uncoveredScreens: [], changes: [{
    impactId: 'zip', stage: 'development' as const, sourceRevision: 'abc', ref: 'ZIP', before: 'a', after: 'b',
    buildRef: null, steps: [{ id: 'zip warning', screenId: 'ZIP warning', expected: ['a'] }],
  }] };
  vi.mocked(apiRequest).mockClear().mockReturnValue(new Promise(() => {}));
  function Preview() {
    const [, setParams] = useSearchParams();
    return <Workflow mobile group={group} map={{ groups: [group], states, edges }} revision={revision}
      projectId="p" projectName="Forma" impact={{ report, status: false, revision }}
      navigate={(view, step) => setParams({ view, step: step! })} />;
  }
  render(<MemoryRouter initialEntries={['/?view=workflow&step=delivery']}><Preview /></MemoryRouter>);
  fireEvent.click(screen.getAllByText('Inspect change')[0]);
  screen.getByText('Short ZIP');
  screen.getByRole('heading', { name: 'ZIP warning' });
  fireEvent.click(screen.getAllByText('View workflow')[0]);
  screen.getByRole('heading', { name: 'Delivery' });
  expect(apiRequest).toHaveBeenCalledTimes(1);
});
