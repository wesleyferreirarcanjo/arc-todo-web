import { cleanup, render, screen, fireEvent } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { apiRequest } from '../../lib/api/client';
import { Impact, changeFor } from './Impact';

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
