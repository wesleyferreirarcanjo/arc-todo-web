import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';
import { orderModules, type CoverageModule, type MapCoverage } from '../../lib/workflows/coverage';
import { Coverage } from './Coverage';

const read = vi.hoisted(() => vi.fn());
vi.mock('../../lib/workflows/coverage', async original => ({ ...await original<object>(), readCoverage: read }));
afterEach(cleanup);

const module = (title: string, covered: number, total: number): CoverageModule =>
  ({ id: title, title, covered, total, skipped: 0, features: [] });
const modules = [module('Empty', 0, 0), module('Sign-in', 90, 90), module('Videos', 0, 2), module('Bugs', 1, 2), module('Analytics', 0, 5)];

it('orders modules by share, then title, with nothing to test last', () => {
  expect(orderModules(modules).map(m => m.title)).toEqual(['Analytics', 'Videos', 'Bugs', 'Sign-in', 'Empty']);
});

it('lists a module at 0 first beside a high total', async () => {
  const app = { mapId: 'm', name: 'App', total: 92, covered: 90, skipped: 0, percent: 97 };
  const data: MapCoverage = { ...app, modules: [module('Sign-in', 90, 90), module('Videos', 0, 2)], unlinked: [], stale: [] };
  read.mockResolvedValue(data);
  render(<MemoryRouter><Coverage projectId="p" orgId="o" app={app} apps={{ apps: [app], failed: false, retry: () => {} }}
    summaries={new Map()} onOpen={() => {}} /></MemoryRouter>);
  expect(await screen.findByRole('heading', { level: 2, name: '97% covered' })).toBeInTheDocument();
  expect(screen.getAllByRole('button', { expanded: false })[0]).toHaveTextContent('Videos0 of 2');
});
