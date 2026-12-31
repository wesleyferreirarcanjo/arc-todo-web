import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Discussion, DiscussionBlock } from '../lib/api/discussions';
import { DiscussionPage } from './DiscussionPage';

const api = vi.hoisted(() => ({ fetchDiscussion: vi.fn(), saveDiscussionAnswers: vi.fn(), fetchDiscussionById: vi.fn() }));
vi.mock('../lib/api/discussions', () => api);
vi.mock('../lib/api/projects', () => ({ fetchProject: vi.fn().mockResolvedValue({ id: 'p', color: '#123456' }) }));
vi.mock('../lib/api/design', () => ({
  fetchDesign: vi.fn().mockResolvedValue(null), fetchDesignPage: vi.fn(), fetchDesignAssetUrl: vi.fn(),
}));
vi.mock('../lib/api/todos', () => ({ downloadTaskEvidence: vi.fn() }));

const lanes: DiscussionBlock = {
  id: 'lanes', kind: 'lanes',
  lanes: Array.from({ length: 6 }, (_, i) => ({
    id: `a${i + 1}`, label: `Agent ${i + 1}`,
    items: [
      { id: `g${i}`, label: `Goal ${i + 1}` },
      // The same goal moves to the second lane when the batch stops for a question.
      ...(i < 2 ? [{ id: 'moving', label: 'Moving goal', state: 'waits' as const, when: { stop: [i ? 'stop' : 'carry'] } }] : []),
    ],
    ...(i < 3 ? {} : { when: { agents: ['six'] } }),
  })),
  summary: [
    { text: '3 agents carry on.', when: { agents: ['three'], stop: ['carry'] } },
    { text: '6 agents carry on.', when: { agents: ['six'], stop: ['carry'] } },
    { text: '6 agents wait.', when: { agents: ['six'], stop: ['stop'] } },
  ],
};

const blocks: DiscussionBlock[] = [
  { id: 'intro', kind: 'text', text: 'Look at **the plan**. ![x](http://bad/x.png)' },
  { id: 'plan', kind: 'steps', title: 'The plan', steps: [{ id: 's1', title: 'Run goals' }, { id: 's2', title: 'Test kit', what: 'AI tests itself', gets: 'Test users' }] },
  { id: 'agents', kind: 'choice', question: 'How many agents?', options: [{ id: 'three', label: '3', recommended: true }, { id: 'six', label: '6' }] },
  { id: 'stop', kind: 'choice', question: 'When one needs you?', options: [{ id: 'carry', label: 'Carry on', recommended: true }, { id: 'stop', label: 'Stop' }] },
  lanes,
  { id: 'cmp', kind: 'compare', question: 'One plan or many?', options: [{ id: 'all', label: 'One', good: ['Shared'], bad: [], recommended: true }, { id: 'each', label: 'Each', good: [], bad: ['Slow'] }] },
  { id: 'flow', kind: 'flow', nodes: [{ id: 'p', label: 'Plan', when: { cmp: ['all'] } }, { id: 'f', label: 'Feature' }], edges: [{ from: 'p', to: 'f' }] },
  { id: 'tbl', kind: 'table', columns: ['Name'], rows: [['Ana']] },
  { id: 'sk', kind: 'sketch', title: 'Mock', html: '<b>hi</b>' },
  { id: 'next', kind: 'hologram', title: 'From the future' } as unknown as DiscussionBlock,
  { id: 'other', kind: 'note', title: 'Anything else?' },
];

let server: Discussion;
const sent = () => api.saveDiscussionAnswers.mock.calls.map((call) => call[2]);
const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

async function open(url = '/discuss/d1?org=o&project=p') {
  const view = render(
    <MemoryRouter initialEntries={[url]}>
      <Routes><Route path="/discuss/:id" element={<DiscussionPage />} /></Routes>
    </MemoryRouter>,
  );
  await wait(0);
  return view;
}

const radio = (group: string, name: RegExp) =>
  within(screen.getByRole('group', { name: group })).getByRole('radio', { name });

beforeEach(() => {
  vi.useFakeTimers();
  localStorage.clear();
  server = { id: 'd1', organization_id: 'o', project_id: 'p', title: 'The new Arc Todo', blocks, revision: 1, answers: {}, state: 'open', copy_text: 'The answers' };
  api.fetchDiscussion.mockImplementation(async () => structuredClone(server));
  api.saveDiscussionAnswers.mockReset().mockImplementation(async (_place, _id, patch) => {
    for (const [key, value] of Object.entries(patch)) {
      if (value) server.answers[key] = value as never;
      else delete server.answers[key];
    }
  });
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('discussion page', () => {
  it('finds the project of a bare address by the discussion id', async () => {
    api.fetchDiscussion.mockClear();
    api.fetchDiscussionById.mockImplementation(async () => structuredClone(server));
    await open('/discuss/d1');
    expect(api.fetchDiscussionById).toHaveBeenCalledExactlyOnceWith('d1');
    expect(api.fetchDiscussion).not.toHaveBeenCalled();
    fireEvent.click(radio('How many agents?', /^6/));
    await wait(1000);
    expect(api.saveDiscussionAnswers.mock.calls[0][0]).toEqual({ orgId: 'o', projectId: 'p' });
  });

  it('shows every block, keeps unknown ones harmless and isolates the sketch', async () => {
    await open();
    expect(screen.getByRole('heading', { level: 1, name: 'The new Arc Todo' })).toBeInTheDocument();
    expect(screen.getByText('the plan').tagName).toBe('STRONG');
    expect(document.querySelector('.discussion-text img')).toBeNull();
    expect(screen.getByRole('table')).toHaveTextContent('Ana');
    const sketch = screen.getByTitle('Mock');
    expect(sketch.getAttribute('srcdoc')).toContain("frame-src 'none'");
    expect(sketch).toHaveAttribute('sandbox', 'allow-scripts');
    expect(sketch.getAttribute('srcdoc')).toContain("default-src 'none'");
    expect(screen.getByRole('heading', { name: 'From the future' })).toBeInTheDocument();
    expect(screen.getByText('This part needs a newer version')).toBeInTheDocument();
    expect(screen.getByText('0 of 3', { exact: false })).toBeInTheDocument();
  });

  it('stores each answer 600 ms after the last change, in the contract shapes', async () => {
    await open();
    fireEvent.click(radio('How many agents?', /^6/));
    fireEvent.click(radio('One plan or many?', /^Each/));
    expect(screen.getByRole('button', { name: 'Run goals' })).toHaveAttribute('aria-expanded', 'true');
    fireEvent.click(screen.getByRole('button', { name: 'Run goals' }));
    fireEvent.click(screen.getByRole('button', { name: 'Test kit' }));
    fireEvent.click(screen.getByRole('radio', { name: 'Not now' }));
    fireEvent.change(screen.getByRole('textbox', { name: 'Comment' }), { target: { value: 'later' } });
    fireEvent.click(screen.getByRole('button', { name: 'Move earlier: Test kit' }));
    expect(screen.getByText('Test kit is now step 1 of 2')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Move earlier: Test kit' })).toHaveFocus();
    fireEvent.change(screen.getByRole('textbox', { name: 'Anything else?' }), { target: { value: 'ok' } });
    await wait(599);
    expect(sent()).toEqual([]);
    await wait(1);
    expect(sent()).toEqual([{
      agents: { value: 'six' },
      cmp: { value: 'each' },
      plan: { value: { order: ['s2', 's1'], reactions: { s2: 'later' }, comments: { s2: 'later' } } },
      other: { value: 'ok' },
    }]);
  });

  it('sends once more when the page closes', async () => {
    const view = await open();
    fireEvent.click(radio('How many agents?', /^6/));
    view.unmount();
    await wait(0);
    expect(sent()).toEqual([{ agents: { value: 'six' } }]);
    expect(api.saveDiscussionAnswers.mock.calls[0][3]).toBe(true);
  });

  it('keeps offline answers and sends them later', async () => {
    api.saveDiscussionAnswers.mockRejectedValueOnce(new TypeError('offline'));
    await open();
    fireEvent.click(radio('How many agents?', /^6/));
    await wait(600);
    expect(screen.getByText(/You are offline/)).toBeInTheDocument();
    expect(localStorage.getItem('arc-todo-discussion:d1')).toContain('six');
    act(() => void window.dispatchEvent(new Event('online')));
    await wait(0);
    expect(server.answers.agents).toEqual({ value: 'six' });
    expect(localStorage.getItem('arc-todo-discussion:d1')).toBeNull();
    expect(screen.queryByText(/You are offline/)).toBeNull();
  });

  it('shows an answer from another device and keeps the field being typed in', async () => {
    await open();
    const note = screen.getByRole('textbox', { name: 'Anything else?' });
    note.focus();
    server.answers.agents = { value: 'six' };
    await wait(5000);
    expect(radio('How many agents?', /^6/)).toBeChecked();
    fireEvent.change(note, { target: { value: 'typing' } });
    await wait(300);
    server.answers.other = { value: 'from the phone' };
    await act(async () => void document.dispatchEvent(new Event('visibilitychange')));
    expect(note).toHaveValue('typing');
    expect(note).toHaveFocus();
    expect(screen.getByRole('textbox', { name: 'Anything else?' })).toBe(note);
  });

  it('draws the recommended choice first and keeps unchanged lanes in place', async () => {
    await open();
    expect(screen.getAllByText('Showing the recommended choice')).toHaveLength(2);
    expect(screen.getByText('3 agents carry on.')).toBeInTheDocument();
    const lane = (n: number) => screen.queryByText(`Agent ${n}`)?.closest('li') ?? null;
    const before = [1, 2, 3].map(lane);
    expect(lane(4)).toBeNull();
    fireEvent.click(radio('How many agents?', /^6/));
    expect(lane(6)).not.toBeNull();
    [1, 2, 3].forEach((n) => expect(lane(n)).toBe(before[n - 1]));
    expect(screen.getByText('6 agents carry on.')).toBeInTheDocument();
    expect(lane(1)).toHaveTextContent('Moving goal');
    fireEvent.click(radio('When one needs you?', /^Stop/));
    expect(screen.getByText('6 agents wait.')).toBeInTheDocument();
    expect(lane(1)).not.toHaveTextContent('Moving goal');
    expect(lane(2)).toHaveTextContent('Moving goal');
    [1, 2, 3].forEach((n) => expect(lane(n)).toBe(before[n - 1]));
    expect(screen.getByRole('img', { name: 'Plan, Feature. Plan to Feature' })).toBeInTheDocument();
    fireEvent.click(radio('One plan or many?', /^Each/));
    expect(screen.getByRole('img', { name: 'Feature' })).toBeInTheDocument();
    expect(screen.queryByText('Showing the recommended choice')).toBeNull();
  });

  it('accepts all recommendations and undoes only those', async () => {
    await open();
    fireEvent.click(radio('How many agents?', /^6/));
    fireEvent.click(screen.getByRole('button', { name: 'Accept all recommendations' }));
    expect(radio('One plan or many?', /^One/)).toBeChecked();
    expect(radio('How many agents?', /^6/)).toBeChecked();
    fireEvent.click(screen.getByRole('button', { name: 'Undo accept all' }));
    expect(radio('One plan or many?', /^One/)).not.toBeChecked();
    expect(radio('How many agents?', /^6/)).toBeChecked();
  });

  it('marks a changed question and shows the copy text selected when copying is refused', async () => {
    server.answers.agents = { value: 'three', stale: true };
    Object.assign(navigator, { clipboard: { writeText: vi.fn().mockRejectedValue(new Error('no')) } });
    await open();
    expect(screen.getByText('Changed, look again')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Copy for the AI' }));
    await wait(0);
    const text = screen.getByRole('textbox', { name: 'What will be copied' }) as HTMLTextAreaElement;
    expect(text.value).toBe('The answers');
    expect(text.selectionEnd - text.selectionStart).toBe(text.value.length);
    expect(screen.getByText('Text selected. Press Ctrl+C to copy.')).toBeInTheDocument();
  });
});
