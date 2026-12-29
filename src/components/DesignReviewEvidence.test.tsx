import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { apiDownload, apiRequest } from '../lib/api/client';
import { DesignReviewEvidence } from './DesignReviewEvidence';

vi.mock('../lib/api/client', () => ({ apiRequest: vi.fn(), apiDownload: vi.fn() }));
const review = {
  findingId:'f', auditId:'a', revision:3, reviewOnly:true, componentScope:true,
  occurrences:[{findingId:'f',auditId:'a',path:'/cart',width:375,height:700,state:'open'}],
  reviewFacts:{elementKey:'Buy',observed:'grey',expected:'black',rationale:'Hard to read',kind:'measured'},
  evidenceRefs:{overview:'a',crop:'b',reference:'c'},
};
afterEach(() => { cleanup(); vi.resetAllMocks(); vi.unstubAllGlobals(); });

it('puts evidence before decisions and records only an explicit scoped choice', async () => {
  vi.mocked(apiRequest).mockResolvedValue(review);
  vi.mocked(apiDownload).mockResolvedValue({blob:new Blob(),filename:'x'});
  vi.stubGlobal('URL',{createObjectURL:()=> 'blob:image',revokeObjectURL:vi.fn()});
  render(<DesignReviewEvidence projectId="p" organizationId="o" taskId="t" />);
  expect(screen.getByText('Review only')).toBeTruthy();
  const images = await screen.findAllByRole('img');
  expect(images.map(image => image.getAttribute('alt'))).toEqual(['Marked page for Buy','Selected crop for Buy','Reference for Buy']);
  expect(apiRequest).toHaveBeenCalledTimes(1);
  fireEvent.click(screen.getByText('Ignore here'));
  expect(apiRequest).toHaveBeenCalledWith('/projects/p/generation/design-audit/review',expect.objectContaining({
    body: expect.objectContaining({decision:'ignore_occurrence',scope:'occurrence',findingId:'f',expectedRevision:3}),
  }));
});

it('offers recapture without decision actions when evidence expires', async () => {
  vi.mocked(apiRequest).mockResolvedValue(review);
  vi.mocked(apiDownload).mockRejectedValue(new Error('expired'));
  render(<DesignReviewEvidence projectId="p" organizationId="o" taskId="t" />);
  expect(await screen.findByText(/approved recapture/i)).toBeTruthy();
  expect(screen.queryByText('Approve correction')).toBeNull();
});
