import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';
import { ApiError } from '../lib/api/client';
import { ProjectDocumentationPage } from './ProjectDocumentationPage';

const api = vi.hoisted(() => ({
  contents: vi.fn(), readChapter: vi.fn(), updateChapter: vi.fn(), exportPdf: vi.fn(),
}));
vi.mock('../lib/api/documentation', () => api);
vi.mock('../lib/api/product', () => ({ fetchProductMaps: async () => [{ id: 'arc', name: 'Arc Todo' }] }));
vi.mock('../context/WorkspaceContext', () => ({
  useWorkspace: () => ({
    currentProject: { id:'p', name:'Project', acronym:'arc', organizationId:'o' },
    currentOrganization: {id:'o', name:'Acme'}, projects:[], organizations:[],
  }),
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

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
  fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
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
  expect(screen.getByText(/Approve at least one chapter/)).toBeVisible();
});

function openManual(query = '') {
  const items = Array.from({ length: 22 }, (_, i) => ({
    id: String(i), title: 'Chapter ' + (i + 1), locale: 'en', audience: i < 8 ? 'user' : i < 10 ? 'owner' : 'developer',
    status: i === 5 ? 'needs-review' : 'approved', gaps: i === 5 ? ['Recorded steps'] : [],
  }));
  api.contents.mockResolvedValue({ revision: 15, chapters: items });
  api.readChapter.mockImplementation(async (_project, _product, _revision, id) => {
    const item = items[Number(id)];
    return { ...item, body: {
      title: item.title, text: 'Same paragraph\n\nNew text', example: 'An example', figures: [],
      steps: id === '5' ? [{ action: 'Start a task', result: 'Task created', x: 0, y: 34, image: '/step.png' }] : [],
      sources: ['product:project-roles'], verifiedAt: '2026-01-01',
    }, original: { title: item.title, text: 'Same paragraph\n\nOld text', example: 'An example' } };
  });
  render(<MemoryRouter initialEntries={['/o/p/arc' + query]}><Routes>
    <Route path="/:orgId/:projectId/:mapId" element={<ProjectDocumentationPage />} />
  </Routes></MemoryRouter>);
}

it('groups chapters and exports the approved subset even while filtering for review', async () => {
  openManual();
  await screen.findByRole('heading', { name: 'Arc Todo Manual' });
  const nav = within(screen.getByRole('navigation', { name: 'Chapters' }));
  for (const label of ['End users', 'Business owners', 'Developers']) expect(nav.getByText(label)).toBeVisible();
  expect(screen.getByText(/21 approved.*1 omitted/)).toBeVisible();
  fireEvent.click(nav.getByText('Needs review (1)'));
  expect(await screen.findByRole('heading', { name: 'Chapter 6' })).toBeVisible();
  expect(nav.queryByText('Chapter 1')).toBeNull();
  fireEvent.click(screen.getByText('Export PDF'));
  await waitFor(() => expect(api.exportPdf).toHaveBeenCalledWith('p', 'arc', 15, 'en', ['user', 'owner', 'developer']));
});

it('opens missing proof directly with a workflow action and marks captures', async () => {
  openManual('?filter=needs-review');
  expect(await screen.findByRole('heading', { name: 'Chapter 6' })).toBeVisible();
  expect(screen.getByText(/Recorded steps are missing/)).toBeVisible();
  expect(screen.getByRole('link', { name: /Open Workflows/ })).toHaveAttribute('href', '/organizations/o/projects/p/workflows');
  expect(screen.getByRole('button', { name: 'Approve' })).toBeDisabled();
  expect(screen.getByText(/Missing capture/)).toBeVisible();
  expect(screen.getByAltText('Start a task').parentElement).toHaveTextContent('1');
});

it('compares changed text in a dialog and links readable sources to Product records', async () => {
  openManual();
  fireEvent.click(await screen.findByText(/Verified sources/));
  expect(screen.getByText('Project roles')).toHaveAttribute('href', '/organizations/o/projects/p/product/arc?id=project-roles');
  expect(screen.queryByText('Old text')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Compare changes' }));
  const diff = within(await screen.findByRole('dialog', { name: 'Compare changes' }));
  expect(diff.getByText('Old text')).toBeVisible();
  expect(diff.getByText('New text')).toBeVisible();
  expect(diff.getByText(/1 identical paragraph hidden/)).toBeVisible();
  expect(diff.queryByText('Same paragraph')).toBeNull();
  fireEvent.click(diff.getByText('Back to reader'));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
});

it('opens the Chapters sheet on phones and reads the selected chapter', async () => {
  vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
  openManual();
  fireEvent.click(await screen.findByRole('button', { name: 'Chapters (1/22)' }));
  const sheet = within(await screen.findByRole('dialog', { name: 'Chapters' }));
  fireEvent.click(sheet.getByText('Chapter 6'));
  expect(await screen.findByRole('heading', { name: 'Chapter 6' })).toBeVisible();
  expect(screen.getByRole('button', { name: 'Chapters (6/22)' })).toBeVisible();
  expect(screen.getByText('PDF · 21 approved · 1 omitted')).toBeVisible();
});

it('lands on the language needing review and shows missing proof even with no recorded steps', async () => {
  const item = { id: 'pt', locale: 'pt-BR', title: 'Início', audience: 'user', status: 'needs-review', gaps: ['Recorded steps'] };
  api.contents.mockResolvedValue({ revision: 1, chapters: [{ ...item, id: 'en', status: 'approved', gaps: [], locale: 'en' }, item] });
  api.readChapter.mockResolvedValue({ ...item, body: {
    title: item.title, text: 'First', example: 'Example text', figures: [], steps: [], sources: [], verifiedAt: '2026-01-01',
  } });
  render(<MemoryRouter initialEntries={['/o/p/arc?filter=needs-review']}><Routes>
    <Route path="/:orgId/:projectId/:mapId" element={<ProjectDocumentationPage />} />
  </Routes></MemoryRouter>);
  expect(await screen.findByText('Missing capture')).toBeVisible();
  expect(api.readChapter).toHaveBeenCalledWith('p', 'arc', 1, 'pt');
  expect(screen.getByRole('button', { name: 'Export PDF' })).toBeDisabled();
});
