import { expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { Thumbnail, VisitInspector } from './VisitInspector';
import { openPreview, branches, type InspectionState } from '../../lib/workflows/openPreview';

const delivery: InspectionState = {
  id: 'address', screenId: 'Delivery', title: 'Delivery', coverage: 'changed',
  visits: [{ runId: 'checkout', order: 12, outcome: 'passed', before: 'masked' }],
};
it('shows the selected step as it arrives without a manual refresh', async () => {
  const state = { runId: 'checkout', revisionId: 'rev', active: true, branches: [{ status: 'running' }] };
  const visit = { runId: 'checkout', stepId: 'pay', order: 0, outcome: '' };
  const result = { lastSeq: 1, events: [{ ...visit, seq: 1, outcome: 'passed' }],
    state: { ...state, active: false, branches: [{ status: 'passed' }] } };
  vi.stubGlobal('fetch', vi.fn(async (url: string) => url.endsWith('/snapshot')
    ? Response.json({ lastSeq: 0, state, events: [] })
    : new Response('data: ' + JSON.stringify(result) + '\n\n')));
  try {
    render(<VisitInspector project="p" revisionId="rev" visit={visit} live close={() => {}} />);
    await screen.findByText('passed');
  } finally {
    vi.unstubAllGlobals();
  }
});
it('keeps the original frame, approved page and live inspection distinct', () => {
  const resolve = (state: InspectionState) => openPreview(state.screenId, state.id, state);
  expect(resolve({...delivery, approvedPage: 'https://forma.test/delivery'})).toEqual({kind:'page', href:'https://forma.test/delivery'});
  expect(resolve(delivery)).toMatchObject({kind:'checkpoint', visit:delivery.visits![0]});
  expect(resolve({...delivery, liveRunId:'checkout'})).toEqual({kind:'live',runId:'checkout'});
  expect(resolve({...delivery, visits:[], approvedPage:'javascript:void(0)'}).kind).toBe('unavailable');
  expect(openPreview('Delivery','other',delivery).kind).toBe('unavailable');
});
it('renders the Short ZIP state once even when the run recorded the authored branch', () => {
  const edge = {from:'address',to:'warning',label:'Short ZIP',count:0,authored:true};
  expect(branches('address', [ {...edge, authored:false, label:'click'}, edge, {...edge,to:'payment',label:'Valid ZIP'} ])).toEqual([edge, {...edge,to:'payment',label:'Valid ZIP'}]);
});
it('opens a result-only checkpoint and rejects links carrying credentials or query data', () => {
  const resultVisit = {runId: 'r', order: 1, outcome: 'retry', after: 'warning'};
  const state = {...delivery, visits: [], resultVisit};
  expect(openPreview('Delivery', 'address', state)).toEqual({kind: 'checkpoint', visit: resultVisit});
  for (const approvedPage of ['https://user@forma.test/', 'https://forma.test/?secret=value', 'https://forma.test/#token']) {
    expect(openPreview('Delivery', 'address', {...delivery, visits: [], approvedPage}).kind).toBe('unavailable');
  }
});
it.each([
  ['the page a step reached', { visits: [{ ...delivery.visits![0], action: 'click', before: 'previous', after: 'reached' }] }, 'reached'],
  ['the page a recorded state started on', { visits: [{ ...delivery.visits![0], action: 'click', sourceState: 'digest', before: 'source', after: 'next' }] }, 'source'],
  ['the page an earlier step left behind', { visits: [], resultVisit: { runId: 'r', order: 1, outcome: 'passed', after: 'result' } }, 'result'],
])('pictures %s', async (_name, state, ref) => {
  const fetch = vi.fn(async (_url: string) => new Response(null, { status: 404 }));
  vi.stubGlobal('fetch', fetch);
  try {
    render(<Thumbnail project="p" states={[{ ...delivery, ...state }]} />);
    await vi.waitFor(() => expect(fetch).toHaveBeenCalled());
    expect(fetch.mock.calls[0][0]).toMatch(new RegExp('/artifacts/' + ref + '$'));
  } finally {
    vi.unstubAllGlobals();
  }
});
