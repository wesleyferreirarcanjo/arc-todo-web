import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Discussion, DiscussionBlock } from '../lib/api/discussions';
import { DiscussionPage } from './DiscussionPage';

const api = vi.hoisted(() => ({ PAGE_KEY: '$page', fetchDiscussion: vi.fn(), saveDiscussionAnswers: vi.fn(), fetchDiscussionById: vi.fn() }));
vi.mock('../lib/api/discussions', () => api);
vi.mock('../lib/api/projects', () => ({ fetchProject: vi.fn().mockResolvedValue({ id: 'p', name: 'Post Infinito', color: '#123456' }) }));
const design = vi.hoisted(() => ({
  fetchDesign: vi.fn().mockResolvedValue(null), fetchDesignLook: vi.fn().mockResolvedValue(null), fetchDesignPage: vi.fn(), fetchDesignAssetUrl: vi.fn(),
  fetchDesignBoards: vi.fn(), fetchDesignPageName: vi.fn(), fetchDesignBoardImage: vi.fn(),
}));
vi.mock('../lib/api/design', () => design);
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
    expect(screen.queryByRole('button', { name: /Play again/ })).toBeNull();
    expect(screen.getByRole('heading', { name: 'From the future' })).toBeInTheDocument();
    expect(screen.getByText('This part needs a newer version')).toBeInTheDocument();
    expect(screen.getByText('0 of 3', { exact: false })).toBeInTheDocument();
  });

  it('stores each answer 600 ms after the last change, in the contract shapes', async () => {
    await open();
    fireEvent.click(radio('How many agents?', /^6/));
    fireEvent.click(radio('One plan or many?', /^Each/));
    fireEvent.click(radio('Your reaction: Test kit', /^Not now/));
    expect(screen.queryByRole('textbox', { name: 'Comment' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Add comment: Test kit' }));
    expect(screen.getByRole('textbox', { name: 'Comment' })).toHaveFocus();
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
    expect(screen.getByText(/^0 of \d+/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Copy for the AI' }));
    await wait(0);
    const text = screen.getByRole('textbox', { name: 'What will be copied' }) as HTMLTextAreaElement;
    expect(text.value).toBe('The answers');
    expect(text.selectionEnd - text.selectionStart).toBe(text.value.length);
    expect(screen.getByText('Text selected. Press Ctrl+C to copy.')).toBeInTheDocument();
  });

  it('wears the look of the project and shows its drawn designs', async () => {
    design.fetchDesignLook.mockResolvedValueOnce({ background: '#FFFFFF', surface: '#F5F7FA', text: '#06111F', accent: '#0866D6', radius: 10 });
    design.fetchDesignPageName.mockResolvedValue('Checkout');
    design.fetchDesignBoards.mockResolvedValue([{ id: 'w', name: 'Wide', width: 1280, height: 800 }, { id: 'n', name: 'Phone', width: 390, height: 800 }]);
    design.fetchDesignBoardImage.mockImplementation(async (_o: string, _p: string, _d: string, board: string) => `data:image/png;base64,${board}`);
    server.blocks = [{ id: 'pic', kind: 'picture', title: 'New checkout', design_page_id: 'd1', design_board_id: 'n' }];
    await open();
    await wait(0);
    const root = document.querySelector<HTMLElement>('[data-theme]')!;
    expect(root.style.getPropertyValue('--bg-page')).toBe('#FFFFFF');
    expect(root.style.getPropertyValue('--radius-control')).toBe('10px');
    expect(screen.getByRole('img', { name: 'Checkout: Phone' })).toHaveAttribute('src', 'data:image/png;base64,n');
    expect(screen.getByRole('link', { name: /Open in Design/ })).toHaveAttribute('href', '/organizations/o/projects/p/design?page=d1&board=n');
  });

  it('draws each option and keeps the choice on the whole option', async () => {
    design.fetchDesignBoards.mockResolvedValue([{ id: 'w', name: 'Wide', width: 1280, height: 800 }, { id: 'n', name: 'Phone', width: 390, height: 800 }]);
    design.fetchDesignBoardImage.mockImplementation(async (_o: string, _p: string, _d: string, board: string) => `data:image/png;base64,${board}`);
    server.blocks = [{ id: 'q', kind: 'choice', question: 'Which page?', options: [
      { id: 'a', label: 'Steps', html: '<h2>Your order</h2>' }, { id: 'b', label: 'Message', design_page_id: 'd1' },
    ] }];
    await open();
    await wait(50);
    const frame = screen.getByTitle('Steps') as HTMLIFrameElement;
    expect(frame.getAttribute('sandbox')).toBe('allow-scripts');
    expect(frame.srcdoc).toContain('Your order');
    expect(document.querySelector('.option-picture img')).toHaveAttribute('src', 'data:image/png;base64,n');
    fireEvent.click(screen.getByRole('button', { name: 'See larger: Message' }));
    expect(screen.getByRole('dialog', { name: 'Message' })).toBeInTheDocument();
    expect(radio('Which page?', /^Message/)).not.toBeChecked();
    fireEvent.click(radio('Which page?', /^Message/));
    expect(radio('Which page?', /^Message/)).toBeChecked();
  });

  it('says above each question whether it is answered, in step with the counter', async () => {
    await open();
    const stateOf = (question: string) => screen.getByRole('group', { name: question }).closest('section')!.querySelector('.question-state')!.textContent;
    expect(stateOf('How many agents?')).toBe('To answer');
    fireEvent.click(radio('How many agents?', /^6/));
    expect(stateOf('How many agents?')).toBe('Answered');
    expect(stateOf('When one needs you?')).toBe('To answer');
    expect(screen.getByText(/^1 of 3/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Not clear: How many agents?' }));
    expect(stateOf('How many agents?')).toBe('Not clear');
    expect(screen.getByText(/^0 of 3/)).toBeInTheDocument();
  });

  it('keeps what is not clear, without deciding it', async () => {
    await open();
    fireEvent.click(screen.getByRole('button', { name: 'Not clear: Mock' }));
    fireEvent.change(screen.getByLabelText('What is not clear? (optional)'), { target: { value: 'Who is hi?' } });
    await wait(600);
    expect(sent().at(-1)).toEqual({ sk: { comment: 'Who is hi?', unclear: true } });
    fireEvent.click(screen.getByRole('button', { name: 'Not clear: Mock' }));
    await wait(600);
    expect(sent().at(-1)).toEqual({ sk: null });

    const question = 'How many agents?';
    const id = blocks.find((b) => 'question' in b && b.question === question)!.id;
    fireEvent.click(screen.getByRole('button', { name: `Not clear: ${question}` }));
    fireEvent.click(screen.getByRole('button', { name: /^Accept all/ }));
    await wait(600);
    expect(server.answers[id]).toEqual({ unclear: true });
    fireEvent.click(radio(question, /^6/));
    await wait(600);
    expect(server.answers[id]).toMatchObject({ value: expect.any(String), unclear: true });

    fireEvent.click(screen.getByRole('button', { name: 'Improve this page' }));
    fireEvent.change(screen.getByLabelText('What would make it better?'), { target: { value: 'Show a real day' } });
    await wait(600);
    expect(sent().at(-1)).toEqual({ $page: { comment: 'Show a real day' } });
  });

  it('plays a scene when it comes into view, and again on request', async () => {
    let arrive = () => {};
    vi.stubGlobal('IntersectionObserver', class {
      constructor(tell: (entries: { isIntersecting: boolean }[]) => void) { arrive = () => tell([{ isIntersecting: true }]); }
      observe() {}
      disconnect() {}
    });
    try {
      server.blocks = [{ id: 'sk', kind: 'sketch', title: 'Ready', html: '<style>@keyframes in{from{opacity:0}}</style><p>Your bread</p>' }];
      await open();
      await wait(50);
      const frame = () => screen.getByTitle('Ready') as HTMLIFrameElement;
      expect(frame().srcdoc).toBe('');
      act(() => arrive());
      expect(frame().srcdoc).toContain('Your bread');
      expect(frame().srcdoc).toContain('prefers-reduced-motion');
      const first = frame();
      fireEvent.click(screen.getByRole('button', { name: 'Play again: Ready' }));
      expect(frame()).not.toBe(first);
      expect(frame().srcdoc).toContain('Your bread');
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('takes the height a drawing asks for, within limits, and only from that drawing', async () => {
    await open();
    const frame = screen.getByTitle('Mock') as HTMLIFrameElement;
    const say = (sketchHeight: unknown, source: Window | null) =>
      act(() => { window.dispatchEvent(new MessageEvent('message', { data: { sketchHeight }, source })); });
    say(300, window);
    say('300', frame.contentWindow);
    expect(frame.style.height).toBe('');
    say(300, frame.contentWindow);
    expect(frame.style.height).toBe('302px');
    say(99999, frame.contentWindow);
    expect(frame.style.height).toBe('960px');
  });

  it('goes back and forward between pages and keeps each one\'s answers', async () => {
    vi.stubGlobal('scrollTo', vi.fn());
    const pages = [{ id: 'd1', title: 'The new Arc Todo' }];
    const second: Discussion = { ...server, id: 'd2', title: 'Details', answers: {}, pages };
    server.pages = pages;
    api.fetchDiscussion.mockImplementation(async (_place, id) => structuredClone(id === 'd2' ? second : server));
    await open();
    expect(screen.queryByText(/Page 1 of/)).toBeNull();
    fireEvent.click(radio('How many agents?', /^6/));
    await wait(600);

    // The AI writes the next page while this one is open.
    pages.push({ id: 'd2', title: 'Details' });
    await wait(5000);
    fireEvent.click(screen.getByRole('link', { name: 'Open it' }));
    await wait(0);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Details');
    expect(screen.getAllByText('Page 2 of 2')).toHaveLength(2);
    expect(document.activeElement).toBe(screen.getByRole('main'));
    expect((radio('How many agents?', /^6/) as HTMLInputElement).checked).toBe(false);

    fireEvent.click(screen.getAllByRole('link', { name: 'Back to The new Arc Todo' })[0]);
    await wait(0);
    expect((radio('How many agents?', /^6/) as HTMLInputElement).checked).toBe(true);
    expect(api.fetchDiscussion.mock.lastCall?.[0]).toEqual({ orgId: 'o', projectId: 'p' });
    vi.unstubAllGlobals();
  });
});

const follow: DiscussionBlock[] = [
  { id: 'late', kind: 'choice', question: 'Late posts?', options: [{ id: 'send', label: 'Send late posts', recommended: true }, { id: 'skip', label: 'Skip them' }] },
  { id: 'how', kind: 'choice', question: 'How late is still OK?', when: { late: ['send'] }, options: [{ id: 'hour', label: 'An hour', recommended: true }, { id: 'day', label: 'A day' }] },
  {
    id: 'tell', kind: 'several', question: 'Tell who?',
    options: [{ id: 'me', label: 'Me', recommended: true }, { id: 'team', label: 'Team', recommended: true }, { id: 'boss', label: 'Boss' }],
  },
  {
    id: 'posts', kind: 'amount', question: 'How many posts?', min: 0, max: 100, step: 1, suggested: 30, unit: 'posts',
    results: [{ id: 'cost', label: 'Monthly cost', per: 2, unit: 'R$' }, { id: 'fee', label: 'Late fee', per: 1, plus: 5, when: { late: ['send'] } }],
  },
];

describe('questions that follow, several picks and amounts', () => {
  beforeEach(() => { server.blocks = follow; });

  const box = (name: string) => within(screen.getByRole('group', { name: 'Tell who?' })).getByRole('checkbox', { name: new RegExp(`^${name}`) });
  const slider = () => screen.getByRole('slider', { name: 'How many posts?' });
  const field = () => screen.getByRole('spinbutton', { name: 'How many posts?' });
  const result = () => document.querySelector('output')!;
  const how = () => screen.queryByRole('group', { name: 'How late is still OK?' });
  const said = () => document.querySelector('[aria-live="polite"]')!.textContent;

  it('shows and hides the follow-up, brings its answer back and does not count it while hidden', async () => {
    await open();
    expect(how()).toBeNull();
    expect(said()).toBe('');
    expect(screen.getByText('0 of 3', { exact: false })).toBeInTheDocument();
    const late = screen.getByRole('group', { name: 'Late posts?' });
    fireEvent.click(radio('Late posts?', /^Send late/));
    expect(said()).toBe('1 more question');
    expect(screen.getByRole('group', { name: 'Late posts?' })).toBe(late);
    fireEvent.click(radio('How late is still OK?', /^A day/));
    expect(screen.getByText('2 of 4', { exact: false })).toBeInTheDocument();
    await wait(5000);
    expect(said()).toBe('1 more question');
    fireEvent.click(radio('Late posts?', /^Skip/));
    expect(how()).toBeNull();
    expect(said()).toBe('');
    expect(screen.getByText('1 of 3', { exact: false })).toBeInTheDocument();
    fireEvent.click(radio('Late posts?', /^Send late/));
    expect(radio('How late is still OK?', /^A day/)).toBeChecked();
  });

  it('accepts all recommendations, the follow-up too, and takes all of them back', async () => {
    await open();
    fireEvent.click(screen.getByRole('button', { name: 'Accept all recommendations' }));
    expect(radio('How late is still OK?', /^An hour/)).toBeChecked();
    expect(box('Me')).toBeChecked();
    expect(box('Team')).toBeChecked();
    expect(screen.getByText('4 of 4', { exact: false })).toBeInTheDocument();
    await wait(600);
    expect(sent().at(-1)).toEqual({
      late: { value: 'send' }, how: { value: 'hour' }, tell: { value: ['me', 'team'] }, posts: { value: 30 },
    });
    fireEvent.click(radio('Late posts?', /^Skip/));
    fireEvent.click(screen.getByRole('button', { name: 'Undo accept all' }));
    await wait(600);
    expect(server.answers).toEqual({ late: { value: 'skip' } });
  });

  it('takes several picks in page order, and "None of these" on purpose only', async () => {
    const view = await open();
    fireEvent.click(box('Boss'));
    fireEvent.click(box('Me'));
    await wait(600);
    expect(server.answers.tell).toEqual({ value: ['me', 'boss'] });
    fireEvent.click(box('None of these'));
    expect(box('Me')).not.toBeChecked();
    fireEvent.click(box('Team'));
    expect(box('None of these')).not.toBeChecked();
    fireEvent.click(box('Team'));
    await wait(600);
    expect(server.answers.tell).toBeUndefined();
    fireEvent.click(box('None of these'));
    fireEvent.click(box('None of these'));
    await wait(600);
    expect(server.answers.tell).toBeUndefined();
    fireEvent.click(box('None of these'));
    await wait(600);
    view.unmount();
    await open();
    expect(box('None of these')).toBeChecked();
    expect(screen.getByText('1 of 3', { exact: false })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Add comment: Tell who?' }));
    fireEvent.change(screen.getByRole('textbox', { name: 'Comment' }), { target: { value: 'nobody' } });
    await wait(600);
    expect(server.answers.tell).toEqual({ value: [], comment: 'nobody' });
  });

  it('shows what an amount leads to at once, and keeps 0 as an answer', async () => {
    await open();
    expect(result()).toHaveTextContent('Monthly cost60 R$');
    expect(result()).not.toHaveTextContent('Late fee');
    expect(slider()).toHaveAttribute('aria-valuetext', '30 posts');
    fireEvent.change(slider(), { target: { value: '40' } });
    expect(result()).toHaveTextContent('Monthly cost80 R$');
    expect(sent()).toEqual([]);
    expect(screen.queryByRole('button', { name: 'Use this amount' })).toBeNull();
    fireEvent.change(field(), { target: { value: '0' } });
    await wait(600);
    expect(server.answers.posts).toEqual({ value: 0 });
    expect(screen.getByText('1 of 3', { exact: false })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Add comment: How many posts?' }));
    fireEvent.change(screen.getByRole('textbox', { name: 'Comment' }), { target: { value: 'none yet' } });
    fireEvent.click(screen.getByRole('button', { name: 'Not clear: How many posts?' }));
    await wait(600);
    expect(server.answers.posts).toEqual({ value: 0, comment: 'none yet', unclear: true });
    fireEvent.click(radio('Late posts?', /^Send late/));
    expect(result()).toHaveTextContent('Late fee5');
  });

  it('does not save a number outside the limits', async () => {
    await open();
    fireEvent.change(field(), { target: { value: '101' } });
    expect(screen.getByText('From 0 to 100 posts')).toBeInTheDocument();
    await wait(600);
    expect(sent()).toEqual([]);
    fireEvent.blur(field());
    expect(field()).toHaveValue(30);
    expect(screen.queryByText('From 0 to 100 posts')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Use this amount' }));
    expect(slider()).toHaveFocus();
    await wait(600);
    expect(server.answers.posts).toEqual({ value: 30 });
  });

  it('keeps the earlier answer when the typed number ends outside the limits', async () => {
    await open();
    fireEvent.change(slider(), { target: { value: '40' } });
    for (const value of ['9', '99', '999']) fireEvent.change(field(), { target: { value } });
    expect(result()).toHaveTextContent('Monthly cost80 R$');
    fireEvent.blur(field());
    expect(field()).toHaveValue(40);
    await wait(600);
    expect(server.answers.posts).toEqual({ value: 40 });
  });

  it('never sends back a value the block no longer takes', async () => {
    server.answers = { posts: { value: 500, stale: true }, tell: { value: 'me', stale: true } };
    await open();
    expect(field()).toHaveValue(100);
    expect(box('Me')).not.toBeChecked();
    fireEvent.click(screen.getByRole('button', { name: 'Not clear: How many posts?' }));
    await wait(600);
    expect(sent().at(-1)).toEqual({ posts: { unclear: true } });
  });
});
