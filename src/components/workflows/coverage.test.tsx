import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { apiRequest } from '../../lib/api/client';
import type { CoverageFlow, CoverageModule, FlowState, MapCoverage } from '../../lib/workflows/coverage';
import ProjectWorkflowsPage from '../../pages/ProjectWorkflowsPage';

vi.mock('../../lib/api/client', async original => ({ ...await original<object>(), apiRequest: vi.fn() }));
vi.mock('../../context/WorkspaceContext', () => ({
  useWorkspace: () => ({ projects: [{ id: 'forma', name: 'Forma' }], projectsError: null }),
}));
vi.mock('../../hooks/useMediaQuery', () => ({ SHELL_MOBILE_QUERY: '', useMediaQuery: () => false }));

const workflow = (id: string, name: string) => ({ workflowId: id, revision: 4, name, lastResult: 'passed' as const });
const flow = (label: string, state: FlowState, extra: Partial<CoverageFlow> = {}): CoverageFlow =>
  ({ caseId: label, label, state, workflows: [], ...extra });
const module = (title: string, covered: number, total: number, flows: CoverageFlow[] = []): CoverageModule =>
  ({ id: title, title, covered, total, skipped: 0, features: [{ id: title, title: title + ' feature', flows }] });
const app = (mapId: string, name: string, percent: number | null, modules: CoverageModule[] = []): MapCoverage => ({
  mapId, name, percent, total: percent === null ? 0 : 100, covered: percent ?? 0, skipped: 0, modules, unlinked: [], stale: [],
});
const shop = app('shop', 'Shop', 90, [
  module('Sign-in', 90, 90),
  module('Videos', 0, 4, [
    flow('Upload a video', 'missing'),
    flow('Play a video', 'passed', { workflows: [workflow('guest', 'Guest checkout')] }),
    flow('Share a video', 'passed', { workflows: [workflow('a', 'Share by link'), workflow('b', 'Share by mail')] }),
    flow('Print a video', 'skipped', { reason: 'Needs a printer' }),
    flow('Trim a video', 'blocked', { workflows: [workflow('c', 'Trim')] }),
  ]),
]);

let apps: MapCoverage[];
let down: boolean;
const answer = async (path: string) => {
  if (path.includes('/workflows/coverage')) {
    if (down) throw new Error('down');
    const id = new URLSearchParams(path.split('?')[1]).get('mapId');
    return id ? apps.find(a => a.mapId === id) : { apps };
  }
  if (path.includes('/workflows/map')) return {
    groups: [{ workflowId: 'guest', revision: 4, title: 'Guest checkout', module: 'Checkout', entryId: 'bag' }],
    states: [{ id: 'bag', screenId: 'bag', title: 'Shopping bag', coverage: 'fresh', stepIds: ['s1'] }],
    edges: [],
  };
  if (path.includes('/links?')) return { items: [] };
  if (path.includes('/revisions/'))
    return { workflowId: 'guest', revision: 4, draft: { journey: 'Guest checkout', screens: [], steps: [], edges: [] } };
  return { summaries: [], moduleCounts: [], nextCursor: null };
};
beforeEach(() => {
  apps = [shop];
  down = false;
  vi.mocked(apiRequest).mockImplementation(answer as typeof apiRequest);
});
afterEach(cleanup);

let address = new URLSearchParams();
let back = () => {};
function Probe() {
  address = new URLSearchParams(useLocation().search);
  const navigate = useNavigate();
  back = () => navigate(-1);
  return null;
}
const open = (search = '?view=coverage') => render(
  <MemoryRouter initialEntries={['/organizations/o1/projects/forma/workflows' + search]}>
    <Routes><Route path="/organizations/:orgId/projects/:projectId/workflows" element={<><ProjectWorkflowsPage /><Probe /></>} /></Routes>
  </MemoryRouter>);

const percent = (value: number) => screen.findByRole('heading', { level: 2, name: value + '% covered' });
const openModule = async (title: string) => userEvent.click(await screen.findByRole('button', { name: new RegExp('^' + title) }));

it('lists a module at 0 first, in view beside a 90% total', async () => {
  open();
  await percent(90);
  const first = screen.getAllByRole('button', { expanded: false }).filter(b => b.className.includes('cov-module-head'))[0];
  expect(first).toHaveTextContent(/^Videos.*0 of 4$/);
  expect(first).toBeVisible();
});

it('lists a module without features first, in words, even when every counted flow passed', async () => {
  apps = [app('shop', 'Shop', 100, [module('Sign-in', 100, 100), { ...module('Billing', 0, 0), features: [] }])];
  open();
  await percent(100);
  const first = screen.getAllByRole('heading', { level: 3 })[0];
  expect(first).toHaveTextContent(/^Billing.*No features$/);
  expect(within(first).queryByRole('button')).toBeNull();
});

it('lists a module without a workflow before one that only failed, at the same share', async () => {
  apps = [app('shop', 'Shop', 99, [module('Ads', 0, 1, [flow('Show an ad', 'failed')]), module('Zones', 0, 1, [flow('Add a zone', 'missing')])])];
  open();
  await percent(99);
  expect(screen.getAllByRole('heading', { level: 3 })[0]).toHaveTextContent(/^Zones/);
});

it('says "No workflow" in text on a flow without one, which is not a button', async () => {
  open();
  await openModule('Videos');
  const row = screen.getByText('Upload a video').closest('li')!;
  expect(within(row).getByText('No workflow')).toBeVisible();
  expect(within(row).queryByRole('button')).toBeNull();
});

it('opens the workflow of a covered flow, and Back returns to the same app', async () => {
  apps = [app('first', 'First', 10), shop];
  open('?view=coverage&app=shop');
  await openModule('Videos');
  await userEvent.click(screen.getByRole('button', { name: /^Play a video/ }));
  expect(await screen.findByRole('heading', { level: 2, name: 'Guest checkout' })).toBeInTheDocument();
  expect(Object.fromEntries(address)).toMatchObject({ view: 'map', workflow: 'guest', revision: '4' });
  back();
  await percent(90);
  expect(Object.fromEntries(address)).toEqual({ view: 'coverage', app: 'shop' });
});

it('lists both workflows of a flow as buttons', async () => {
  open();
  await openModule('Videos');
  const row = within(screen.getByText('Share a video').closest('li')!);
  expect(row.getAllByRole('button').map(b => b.textContent)).toEqual(['Share by link', 'Share by mail']);
});

it('says the flows are not known yet, and never 0% or 100%, without a Product map', async () => {
  const unknown = async (href: string) => {
    expect(await screen.findByRole('heading', { name: 'Flows not known yet' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Open Product' })).toHaveAttribute('href', href);
    expect(document.body.textContent).not.toMatch(/(^|\D)(0|100)%/);
  };
  apps = [];
  open();
  await unknown('/organizations/o1/projects/forma/product');
  cleanup();
  apps = [shop, app('bare', 'Bare', null)];
  open('?view=coverage&app=bare');
  await unknown('/organizations/o1/projects/forma/product/bare');
});

it('offers Retry on a load error and loads with it, keeping the focus', async () => {
  down = true;
  open();
  const retry = await screen.findByRole('button', { name: 'Retry' });
  down = false;
  await userEvent.click(retry);
  await percent(90);
  expect(screen.getByRole('region', { name: 'Coverage' })).toHaveFocus();
});

it('opens the first app with a percentage, or the one in the address, and switches', async () => {
  apps = [app('bare', 'Bare', null), shop, app('ext', 'Extension', 20)];
  open();
  await percent(90);
  await waitFor(() => expect(address.get('app')).toBe('shop'));
  await userEvent.click(screen.getByRole('option', { name: 'Extension', hidden: true }));
  await percent(20);
  await waitFor(() => expect(address.get('app')).toBe('ext'));
  cleanup();
  open('?view=coverage&app=ext');
  await percent(20);
});

it('switches between the map and coverage, keeping focus on the checked radio', async () => {
  open('?view=map');
  expect(await screen.findByRole('button', { name: /Shopping bag/ })).toBeInTheDocument();
  await userEvent.click(screen.getByRole('radio', { name: 'Coverage' }));
  await percent(90);
  await waitFor(() => expect(screen.getByRole('radio', { name: 'Coverage' })).toHaveFocus());
  expect(screen.getByRole('radio', { name: 'Coverage' })).toBeChecked();
  await userEvent.click(screen.getByRole('radio', { name: 'Map' }));
  await waitFor(() => expect(screen.getByRole('radio', { name: 'Map' })).toHaveFocus());
  expect(screen.getByRole('radio', { name: 'Map' })).toBeChecked();
  expect(await screen.findByRole('button', { name: /Shopping bag/ })).toBeInTheDocument();
  cleanup();
  open('?view=coverage&workflow=guest');
  expect(screen.getByRole('radio', { name: 'Coverage' })).toBeChecked();
});

it('shows why a flow is not testable, and "Stopped" for a blocked one', async () => {
  open();
  await openModule('Videos');
  const skipped = within(screen.getByText('Print a video').closest('li')!);
  expect(skipped.getByText('Needs a printer')).toBeInTheDocument();
  expect(skipped.getByText('Not testable')).toBeInTheDocument();
  expect(within(screen.getByText('Trim a video').closest('li')!).getByText('Stopped')).toBeInTheDocument();
});
