import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useNavigate } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../lib/api/client';
import type { ProductBody, ProductIndexItem } from '../types/product';

const fetchProductIndex = vi.hoisted(() => vi.fn());
const searchProduct = vi.hoisted(() => vi.fn());
const fetchProductBodies = vi.hoisted(() => vi.fn());

vi.mock('../lib/api/product', () => ({ fetchProductIndex, searchProduct, fetchProductBodies }));

vi.mock('../context/WorkspaceContext', () => ({
  useWorkspace: () => ({
    currentProject: { id: 'proj-1', name: 'Arc Todo', acronym: 'arc', organizationId: 'org-1' },
    currentOrganization: { id: 'org-1', name: 'Acme' },
    organizations: [],
    projects: [],
    currentOrgId: 'org-1',
    currentProjectId: 'proj-1',
  }),
}));

import { ProjectProductPage } from './ProjectProductPage';

const item = (
  id: string,
  kind: ProductIndexItem['kind'],
  title: string,
  parentId: string | null = null,
  links: ProductIndexItem['links'] = [],
): ProductIndexItem => ({ id, kind, title, parentId, links, summary: '', hash: `h-${id}` });

const RECORDS: ProductIndexItem[] = [
  item('names', 'module', 'Names'),
  item('domain-availability', 'feature', 'Domain availability', 'names', [
    { to: 'rdap', type: 'glossary', reason: 'term used in the cases' },
    { to: 'br-name-dns', type: 'rule', reason: 'decides the result' },
  ]),
  item('signal-precedence', 'technical_concept', 'Signal precedence', 'domain-availability'),
  item('combine-availability', 'implementation', 'combineAvailability', 'signal-precedence'),
  item('br-name-dns', 'rule', 'BR-NAME DNS and RDAP'),
  item('rdap', 'glossary', 'RDAP'),
  item('name-br-021', 'rule', 'BR-NAME-021: Decoy'),
  item('name-br-02', 'rule', 'BR-NAME-02: RDAP wins'),
];

const BODIES: Record<string, ProductBody> = {
  'domain-availability': {
    evidence: 'illustrative',
    how: 'DNS and RDAP are checked for each candidate.',
    limitations: ['An available result does not guarantee a purchase.'],
    cases: [
      { id: 'normal', label: 'Original case', normal: true, conditions: { dns: 'available', rdap: 'available' }, decision: 'Both signals agree.', outcome: 'available' },
      { id: 'rdap-unknown', label: 'RDAP unknown', conditions: { dns: 'available', rdap: 'unknown' }, decision: 'RDAP wins when it is not available.', outcome: 'unknown', rule_id: 'br-name-dns' },
      { id: 'by-br-id', label: 'By rule id', conditions: { dns: 'available', rdap: 'unknown' }, decision: 'd', outcome: 'unknown', rule_id: 'BR-NAME-02' },
      { id: 'no-rule', label: 'Missing rule', conditions: { dns: 'available', rdap: 'unknown' }, decision: 'd', outcome: 'unknown', rule_id: 'BR-NOPE-01' },
    ],
  },
  'signal-precedence': { evidence: 'verified', explanation: 'RDAP outranks DNS.' },
  'combine-availability': {
    evidence: 'verified',
    source_revision: 'abc1234',
    source: { path: 'arc-todo-api/src/name-sessions/name-check.util.ts', start_line: 40, lines: ['if (rdap !== "available") {', '  return rdap;', '}'], highlight: [41] },
  },
  'br-name-dns': { text: 'RDAP decides when it is not available.', evidence: 'verified' },
  rdap: { term: 'RDAP', definition: 'Registration data lookup.' },
};

function Back() {
  const navigate = useNavigate();
  return (
    <button type="button" onClick={() => navigate(-1)}>
      History back
    </button>
  );
}

function renderPage(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Back />
      <Routes>
        <Route path="/organizations/:orgId/projects/:projectId/product/:mapId" element={<ProjectProductPage />} />
      </Routes>
    </MemoryRouter>,
  );
}

function mockApi() {
  fetchProductIndex.mockResolvedValue({ revision: 3, items: RECORDS });
  searchProduct.mockResolvedValue(['domain-availability']);
  fetchProductBodies.mockImplementation(async (_o: string, _p: string, _m: string, ids: string[]) =>
    Object.fromEntries(ids.filter((id) => BODIES[id]).map((id) => [id, BODIES[id]])),
  );
}

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  sessionStorage.clear();
});

describe('ProjectProductPage (#arc-975)', () => {
  it('walks search → feature → technical concept → code and Back restores the case', async () => {
    mockApi();
    renderPage('/organizations/org-1/projects/proj-1/product/names?view=list');

    fireEvent.change(await screen.findByLabelText('Search'), { target: { value: 'rdap' } });
    fireEvent.click(await screen.findByRole('button', { name: 'Domain availability' }));

    expect(await screen.findByRole('heading', { level: 2, name: 'Domain availability' })).toBeTruthy();
    // Search state leaves with the record; the reader is on the feature now.
    const pick = await screen.findByRole('button', { name: 'RDAP unknown' });
    fireEvent.click(pick);
    const result = screen.getByText('Changed').closest('.product-case-result') as HTMLElement;
    expect(within(result).getByText('unknown', { selector: 'dd' })).toBeTruthy();
    expect(pick.getAttribute('aria-pressed')).toBe('true');

    // Glossary term opens its definition on focus.
    fireEvent.focus(screen.getAllByRole('button', { name: 'RDAP' })[0]);
    expect(screen.getByRole('tooltip').textContent).toContain('Registration data lookup.');

    fireEvent.click(screen.getByRole('button', { name: 'Signal precedence' }));
    expect(await screen.findByRole('heading', { level: 2, name: 'Signal precedence' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Inspect code: combineAvailability' }));
    expect(await screen.findByText('arc-todo-api/src/name-sessions/name-check.util.ts')).toBeTruthy();
    expect(await screen.findByText('(key line 41)', { exact: false })).toBeTruthy();
    expect(screen.getByText('Revision abc1234')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'History back' }));
    fireEvent.click(screen.getByRole('button', { name: 'History back' }));
    expect(await screen.findByRole('heading', { level: 2, name: 'Domain availability' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'RDAP unknown' }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByRole('button', { name: 'Signal precedence' })).toBe(document.activeElement);
  });

  it('opens the written rule in a dialog from the selected case', async () => {
    mockApi();
    renderPage('/organizations/org-1/projects/proj-1/product/names?id=domain-availability&case=rdap-unknown');
    fireEvent.click(await screen.findByRole('button', { name: 'Read BR-NAME DNS and RDAP' }));
    const dialog = await screen.findByRole('dialog');
    expect(await within(dialog).findByText('RDAP decides when it is not available.')).toBeTruthy();
  });

  it('resolves a case rule named by its business-rule id and keeps the missing notice', async () => {
    mockApi();
    renderPage('/organizations/org-1/projects/proj-1/product/names?id=domain-availability&case=by-br-id');
    expect(await screen.findByRole('button', { name: 'Read BR-NAME-02: RDAP wins' })).toBeTruthy();
    cleanup();
    renderPage('/organizations/org-1/projects/proj-1/product/names?id=domain-availability&case=no-rule');
    expect(await screen.findByText('Rule BR-NOPE-01 is not in this Product yet.')).toBeTruthy();
  });

  it('shows the empty map with an Extend map prompt and no body requests', async () => {
    fetchProductIndex.mockResolvedValue({ revision: 0, items: [] });
    renderPage('/organizations/org-1/projects/proj-1/product/names');
    expect(await screen.findByRole('heading', { name: 'No Product map yet' })).toBeTruthy();
    fireEvent.click(screen.getAllByRole('button', { name: 'Extend map' })[1]);
    const dialog = await screen.findByRole('dialog');
    fireEvent.change(within(dialog).getByLabelText('What should readers understand?'), {
      target: { value: 'How Names checks domains' },
    });
    const prompt = within(dialog).getByLabelText('Prompt for your agent') as HTMLTextAreaElement;
    expect(prompt.value).toContain('arc-todo-product');
    expect(prompt.value).toContain('map "names" of project arc');
    expect(prompt.value).toContain('How Names checks domains');
    expect(fetchProductBodies).not.toHaveBeenCalled();
  });

  it('shows access denied without content', async () => {
    fetchProductIndex.mockRejectedValue(new ApiError('denied', 403, 'ERR-ARC-ACL-02'));
    renderPage('/organizations/org-1/projects/proj-1/product/names');
    await waitFor(() => expect(screen.getByRole('heading', { level: 1, name: 'Product' })).toBeTruthy());
    expect(screen.queryByText('Names')).toBeNull();
  });

  it('drops a late index response after switching projects', async () => {
    let resolveFirst: (value: unknown) => void = () => {};
    fetchProductIndex
      .mockImplementationOnce(() => new Promise((resolve) => (resolveFirst = resolve)))
      .mockResolvedValueOnce({ revision: 1, items: [item('other', 'concept', 'Other vocabulary')] });
    function Switch() {
      const navigate = useNavigate();
      return (
        <button type="button" onClick={() => navigate('/organizations/org-1/projects/proj-2/product/names')}>
          Switch project
        </button>
      );
    }
    render(
      <MemoryRouter initialEntries={['/organizations/org-1/projects/proj-1/product/names']}>
        <Switch />
        <Routes>
          <Route path="/organizations/:orgId/projects/:projectId/product/:mapId" element={<ProjectProductPage />} />
        </Routes>
      </MemoryRouter>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Switch project' }));
    expect(await screen.findByRole('button', { name: 'Other vocabulary' })).toBeTruthy();
    await act(async () => resolveFirst({ revision: 3, items: RECORDS }));
    expect(screen.queryByText('Names')).toBeNull();
  });
});
