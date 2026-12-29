import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';
import { ProjectDesignAuditPage } from './ProjectDesignAuditPage';
import { apiDownload, apiRequest } from '../lib/api/client';

vi.mock('../lib/api/client', () => ({ apiRequest: vi.fn(), apiDownload: vi.fn() }));
afterEach(cleanup);

it('keeps state gaps and evidence distinct across widths', async () => {
  const base = { origin: 'https://example.test', persona: 'editor', theme: 'light', path: '/outside', state: 'dialog', gaps: [] };
  vi.mocked(apiRequest).mockResolvedValueOnce({ auditId: 'a', next: '1', coverage: [
    { ...base, unitId: 'narrow', width: 375, status: 'visited', sourceRef: 'asset:x' },
  ], findings: [{ id: 'f', unitId: 'narrow', kind: 'measured', category: 'clipped', confidence: 1,
    bounds: { x: 0.2, y: 0.3, width: 0.1, height: 0.1 }, expected: '44px', observed: '22px' }] })
    .mockResolvedValueOnce({ auditId: 'a', coverage: [
      { ...base, unitId: 'wide', width: 1366, status: 'blocked', gaps: ['denied'] },
    ], findings: [], next: null });
  vi.mocked(apiDownload).mockRejectedValue(new Error('expired'));
  render(<MemoryRouter initialEntries={['/p']}><Routes>
    <Route path="/:projectId" element={<ProjectDesignAuditPage />} />
  </Routes></MemoryRouter>);
  expect(await screen.findByText('44px')).toBeInTheDocument();
  await waitFor(() => expect(screen.getAllByText(/^Image unavailable/)).toHaveLength(2));
  expect(apiDownload).toHaveBeenCalledWith('/projects/p/generation/design-audit/evidence/a/f/crop', expect.anything());
  fireEvent.click(screen.getByRole('button', { name: /1366 px, blocked/ }));
  expect(screen.getByText(/denied/)).toBeInTheDocument();
  expect(screen.queryByText('44px')).not.toBeInTheDocument();
});
