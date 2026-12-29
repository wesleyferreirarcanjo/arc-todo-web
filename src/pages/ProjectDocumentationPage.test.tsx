import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';
import { ApiError } from '../lib/api/client';
import { ProjectDocumentationPage } from './ProjectDocumentationPage';

const api = vi.hoisted(() => ({
  contents: vi.fn(), readChapter: vi.fn(), updateChapter: vi.fn(), exportPdf: vi.fn(),
}));
vi.mock('../lib/api/documentation', () => api);
vi.mock('../context/WorkspaceContext', () => ({
  useWorkspace: () => ({
    currentProject: { id:'p', name:'Project', acronym:'arc', organizationId:'o' },
    currentOrganization: {id:'o', name:'Acme'}, projects:[], organizations:[],
  }),
}));

afterEach(cleanup);

function open(gaps: string[]) {
  const item = { id:'one', title:'Início', locale:'pt-BR', audience:'user', status:gaps.length ? 'needs-review' : 'approved', gaps };
  api.contents.mockResolvedValue({ revision:3, chapters:[item] });
  api.readChapter.mockResolvedValue({ ...item, body:{ title:item.title, text:'First', example:'Example text',
    figures:[], steps:[], sources:['product:one'], verifiedAt:'2026-01-01' }, original:{title:'Old', text:'Before', example:'Test'} });
  render(<MemoryRouter initialEntries={['/o/p/arc']}><Routes>
    <Route path="/:orgId/:projectId/:mapId" element={<ProjectDocumentationPage />} />
  </Routes></MemoryRouter>);
}

it('preserves a conflicting edit and exports only the selected approved revision', async () => {
  open([]);
  await screen.findByText('First');
  fireEvent.click(screen.getByText('Export PDF'));
  await waitFor(() => expect(api.exportPdf).toHaveBeenCalledWith('p','arc',3,'pt-BR',['user']));
  await screen.findByText('PDF downloaded');
  fireEvent.click(screen.getByText('Edit chapter'));
  fireEvent.change(screen.getByLabelText('Chapter'), { target:{ value:'My work' } });
  api.updateChapter.mockRejectedValueOnce(new ApiError('Conflict',409));
  fireEvent.click(screen.getByText('Save draft'));
  await screen.findByText(/Copy any edits/);
  expect(screen.getByLabelText('Chapter')).toHaveValue('My work');
});

it('shows missing assets and prevents approval and export', async () => {
  open(['asset:missing']);
  await screen.findByText('asset:missing');
  expect(screen.getByText('Export PDF').closest('button')).toBeDisabled();
  expect(screen.getByText('Approve').closest('button')).toBeDisabled();
});
