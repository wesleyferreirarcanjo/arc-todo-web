import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../lib/api/client';
import type { Chat } from '../lib/api/computerChats';
import { ComputerChatsPage } from './ComputerChatsPage';

const api = vi.hoisted(() => ({ apiRequest: vi.fn(), streamSse: vi.fn() }));
const auth = vi.hoisted(() => ({ id: 'me' }));
const media = vi.hoisted(() => ({ narrow: false }));

vi.mock('../lib/api/client', async () => ({
  ...(await vi.importActual<typeof import('../lib/api/client')>('../lib/api/client')),
  ...api,
}));
vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ user: { id: auth.id } }) }));
vi.mock('../hooks/useProjectStates', () => ({ useProjectStates: () => [{ acronym: 'ARC', name: 'Arc Todo' }] }));
vi.mock('../hooks/useMediaQuery', () => ({ SHELL_MOBILE_QUERY: '', useMediaQuery: () => media.narrow }));

interface Stream {
  path: string;
  frame: (event: string, data: unknown) => void;
  end: () => void;
  closed: boolean;
}
let streams: Stream[] = [];
let machines: Record<string, unknown>[] = [];
let lists: Record<string, { projects: string[]; ais: string[]; signedOut?: string[]; chats: Chat[] }> = {};
/** What the next POST does. */
let post: (path: string, body: Record<string, string>) => unknown;
let users = 0;

const pc = (id: string, name: string, extra = {}) => ({ id, name, ownerUserId: auth.id, revokedAt: null, ...extra });
const chat = (id: string, extra: Partial<Chat> = {}): Chat => ({
  id,
  project: 'arc',
  ai: 'claude',
  name: `Chat ${id}`,
  state: 'idle',
  mode: 'normal',
  origin: 'arc',
  canSend: true,
  createdAt: 1,
  lastActivityAt: 1,
  lastSeq: 0,
  ...extra,
});

const posts = (suffix: string) =>
  api.apiRequest.mock.calls.filter(([path, options]) => options?.method === 'POST' && String(path).endsWith(suffix));
const streamOf = (machine: string) => streams.filter((s) => s.path.startsWith(`/machines/${machine}/`) && !s.closed).pop()!;
const flush = () => act(async () => {
  await Promise.resolve();
});
async function push(machine: string, event: string, data: unknown) {
  await act(async () => streamOf(machine).frame(event, data));
}
const online = (machine: string, chats: boolean | null = true) => push(machine, 'pc', { online: true, chats });
const events = async (...list: Record<string, unknown>[]) => {
  for (const event of list) await push('p1', 'event', { at: 1, ...event });
};

async function show(path = '/computer-chats') {
  const view = render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/computer-chats/:machineId?/:chatId?" element={<ComputerChatsPage />} />
      </Routes>
    </MemoryRouter>,
  );
  await flush();
  return view;
}

/** One PC with one chat, open, with its history in. */
async function openChat(extra: Partial<Chat> = {}) {
  lists.p1 = { projects: ['arc'], ais: ['claude'], chats: [chat('c1', extra)] };
  const view = await show('/computer-chats/p1/c1');
  await online('p1');
  return view;
}
const box = () => screen.getByRole<HTMLTextAreaElement>('textbox', { name: 'Message' });

beforeEach(() => {
  vi.stubGlobal('CSS', { supports: () => true });
  auth.id = `user-${++users}`;
  media.narrow = false;
  streams = [];
  machines = [pc('p1', 'Desk PC')];
  lists = { p1: { projects: ['arc'], ais: ['claude'], chats: [] } };
  post = () => ({ seq: 1, duplicate: false });
  api.streamSse.mockImplementation((path: string, onFrame: (e: string, d: string[]) => void, onEnd: () => void) => {
    const stream: Stream = { path, frame: (e, d) => onFrame(e, [JSON.stringify(d)]), end: onEnd, closed: false };
    streams.push(stream);
    return () => {
      stream.closed = true;
    };
  });
  api.apiRequest.mockImplementation(async (path: string, options: { method?: string; body?: Record<string, string> } = {}) => {
    if (options.method === 'POST') return post(path, options.body!);
    if (path === '/machines') return machines;
    return lists[path.split('/')[2]];
  });
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.clearAllMocks();
});

describe('Computer chats', () => {
  it('asks for a PC when there is none', async () => {
    machines = [];
    await show();
    expect(screen.getByRole('heading', { name: 'No PC connected' })).toBeInTheDocument();
    expect(screen.getByText('Install Arc Windows on your PC and sign in.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Get Arc Windows' })).toHaveAttribute('href', '/download');
  });

  it("leaves out other people's and revoked PCs", async () => {
    machines = [pc('p1', 'Desk PC'), pc('p2', 'Their PC', { ownerUserId: 'other' }), pc('p3', 'Old PC', { revokedAt: 'x' })];
    await show();
    expect(streams.map((s) => s.path)).toEqual(['/machines/p1/chats/stream']);
  });

  it.each([
    [{ online: false, chats: null }, 'Desk PC is offline', 'Turn it on to see its chats.'],
    [{ online: true, chats: false }, 'Computer chats is off on Desk PC', 'Turn it on in Arc Windows, under Computer chats.'],
    [{ online: true, chats: null }, 'Update Arc Windows on Desk PC', null],
  ])('says why a PC cannot be read: %o', async (line, title, body) => {
    await show();
    await push('p1', 'pc', line);
    expect(screen.getByText(title)).toBeInTheDocument();
    if (body) expect(screen.getByText(body)).toBeInTheDocument();
  });

  it('says Connecting after a second', async () => {
    vi.useFakeTimers();
    await show();
    expect(screen.queryByText('Connecting...')).not.toBeInTheDocument();
    await act(async () => void vi.advanceTimersByTime(1_100));
    expect(screen.getByText('Connecting...')).toBeInTheDocument();
  });

  it('shows the empty list', async () => {
    await show();
    await online('p1');
    expect(screen.getByText('No chats yet')).toBeInTheDocument();
  });

  it('says when a chat or a PC is not there', async () => {
    await show('/computer-chats/p1/nope');
    await online('p1');
    expect(screen.getByText('This chat is not on Desk PC')).toBeInTheDocument();
    cleanup();
    await show('/computer-chats/zz/nope');
    expect(screen.getByText('This PC is not connected to your account')).toBeInTheDocument();
  });

  it('lists two PCs newest first and reads again when a PC comes back', async () => {
    media.narrow = true;
    machines = [pc('p1', 'Desk PC'), pc('p2', 'Laptop')];
    lists.p1.chats = [chat('a', { lastActivityAt: 10 }), chat('c', { lastActivityAt: 30 })];
    lists.p2 = { projects: [], ais: [], chats: [chat('b', { lastActivityAt: 20 })] };
    await show();
    await online('p1');
    await online('p2');
    const names = () => screen.getAllByRole('link').map((row) => /Chat \w/.exec(row.textContent!)![0]);
    expect(names()).toEqual(['Chat c', 'Chat b', 'Chat a']);
    expect(screen.getByRole('link', { name: /Chat b/ })).toHaveTextContent('Laptop · ARC · Claude');
    await push('p1', 'pc', { online: false, chats: null });
    lists.p1.chats = [chat('d', { lastActivityAt: 40 })];
    await online('p1');
    expect(names()).toEqual(['Chat d', 'Chat b']);
    expect(api.apiRequest).toHaveBeenCalledWith('/machines/p1/chats', { cache: 'no-store' });
  });

  it('replaces the working line and folds finished steps', async () => {
    await openChat({ state: 'working' });
    await events(
      { seq: 1, type: 'message', messageId: 'm', text: 'Go' },
      { seq: 2, type: 'step', stepId: 's1', kind: 'read', title: 'C:/x/App.tsx', state: 'running' },
    );
    expect(screen.getByText('Reading App.tsx')).toHaveAttribute('title', 'C:/x/App.tsx');
    await events(
      { seq: 3, type: 'step', stepId: 's1', kind: 'read', title: 'C:/x/App.tsx', state: 'done' },
      { seq: 4, type: 'step', stepId: 's2', kind: 'execute', title: 'git status', state: 'running' },
      { seq: 5, type: 'mystery' },
    );
    expect(screen.queryByText('Reading App.tsx')).not.toBeInTheDocument();
    expect(screen.getByText('Running git status')).toBeInTheDocument();
    expect(screen.getByText('· 1 done')).toBeInTheDocument();
    await events(
      { seq: 6, type: 'step', stepId: 's2', kind: 'execute', title: 'git status', state: 'failed' },
      { seq: 7, type: 'state', state: 'idle' },
    );
    const fold = screen.getByText('2 steps').closest('details')!;
    expect(fold.open).toBe(false);
    expect(within(fold).getByText('Read App.tsx')).toBeInTheDocument();
    expect(within(fold).getByText(/Failed:/).closest('li')).toHaveTextContent('Failed: Ran git status');
    expect(screen.queryByRole('button', { name: 'Stop' })).not.toBeInTheDocument();
  });

  it('shows a waiting chat and a state it does not know', async () => {
    media.narrow = true;
    lists.p1.chats = [chat('w', { state: 'waiting' }), chat('u', { state: 'dreaming', ai: 'other' })];
    await show();
    await online('p1');
    expect(screen.getByRole('link', { name: /Chat w/ })).toHaveTextContent('Needs you');
    expect(screen.getByRole('link', { name: /Chat u/ })).toHaveTextContent('Desk PC · ARC · other');
  });

  it('shows in the chat that the AI waits, without a working look', async () => {
    await openChat({ state: 'waiting', lastSeq: 1 });
    await events({ seq: 1, type: 'message', messageId: 'm', text: 'Go' });
    expect(within(screen.getByRole('log')).getByText('Claude needs you')).toBeInTheDocument();
    expect(document.querySelector('.arc-spinner')).toBeNull();
  });

  it('does not open the keyboard of a phone when a new chat is opened again', async () => {
    const user = userEvent.setup();
    media.narrow = true;
    post = (_, body) => ({ chat: chat(body.chatId, { name: 'Made' }) });
    await show();
    await online('p1');
    await user.click(screen.getAllByRole('button', { name: 'New chat' })[0]);
    await user.click(screen.getByRole('button', { name: 'Start chat' }));
    await waitFor(() => expect(box()).toHaveFocus());
    await user.click(screen.getByRole('button', { name: 'Back to chats' }));
    await user.click(screen.getByRole('link', { name: /Made/ }));
    expect(box()).not.toHaveFocus();
  });

  it('shows why an answer stopped', async () => {
    await openChat({ state: 'stopped' });
    await events({ seq: 1, type: 'state', state: 'stopped', reason: 'You stopped it.' });
    expect(screen.getByText('Stopped. You stopped it.')).toBeInTheDocument();
  });

  it('offers to send a failed message again, with a new id', async () => {
    const user = userEvent.setup();
    await openChat({ state: 'failed' });
    await events(
      { seq: 1, type: 'message', messageId: 'old', text: 'Do it' },
      { seq: 2, type: 'state', state: 'failed', reason: 'Claude is not signed in.' },
    );
    expect(screen.getByText('On Desk PC, sign in on the Computer chats page of Arc Windows, then send again.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Send again' }));
    const body = posts('/messages')[0][1].body;
    expect(body.text).toBe('Do it');
    expect(body.messageId).not.toBe('old');
  });

  it('shows no working look when the PC goes away, and keeps the text', async () => {
    const user = userEvent.setup();
    await openChat({ state: 'working' });
    await events(
      { seq: 1, type: 'message', messageId: 'm', text: 'Go' },
      { seq: 2, type: 'text', messageId: 'a', text: 'Half an' },
      { seq: 3, type: 'step', stepId: 's', kind: 'read', title: 'App.tsx', state: 'running' },
    );
    await user.type(box(), 'next');
    await user.keyboard('{Enter}');
    expect(posts('/messages')).toHaveLength(0);
    await push('p1', 'pc', { online: false, chats: null });
    expect(screen.getByText('Half an')).toBeInTheDocument();
    expect(screen.getByText('Turn it on to continue. Your text stays here.')).toBeInTheDocument();
    expect(screen.queryByText('Reading App.tsx')).not.toBeInTheDocument();
    expect(screen.queryByText('Working')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Stop' })).not.toBeInTheDocument();
    expect(box()).toHaveValue('next');
  });

  it('is connecting at once when the stream is lost, and resumes after what it has', async () => {
    vi.useFakeTimers();
    await openChat({ state: 'working' });
    await events({ seq: 1, type: 'message', messageId: 'm', text: 'Go' });
    await act(async () => streamOf('p1').end());
    expect(screen.queryByRole('button', { name: 'Stop' })).not.toBeInTheDocument();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(5_000);
    });
    expect(streamOf('p1').path).toBe('/machines/p1/chats/stream?chat=c1&after=1');
    await online('p1');
    await act(async () => {
      await vi.advanceTimersByTimeAsync(46_000);
    });
    expect(screen.queryByRole('button', { name: 'Stop' })).not.toBeInTheDocument();
  });

  it('retries an unanswered message with the same id and keeps the text', async () => {
    const user = userEvent.setup();
    post = () => {
      throw new ApiError('no answer', 504, 'ERR-ARC-CTRL-18');
    };
    await openChat();
    await user.type(box(), 'Hello{Enter}');
    expect(screen.getByText('No answer from Desk PC yet')).toBeInTheDocument();
    expect(box()).toHaveValue('Hello');
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    await user.type(box(), '{Enter}');
    const ids = posts('/messages').map(([, options]) => options.body.messageId);
    expect(ids).toHaveLength(3);
    expect(new Set(ids).size).toBe(1);
    await user.type(box(), '!{Enter}');
    expect(posts('/messages')[3][1].body.messageId).not.toBe(ids[0]);
    // The chat shows the message: the box is cleared.
    await events({ seq: 1, type: 'message', messageId: posts('/messages')[3][1].body.messageId, text: 'Hello!' });
    expect(box()).toHaveValue('');
    expect(screen.queryByText('No answer from Desk PC yet')).not.toBeInTheDocument();
  });

  it('sends once for two fast Enters and shows a refusal', async () => {
    const user = userEvent.setup();
    let refuse: (error: Error) => void = () => undefined;
    post = () => new Promise((_, reject) => (refuse = reject));
    await openChat();
    await user.type(box(), 'Hello{Enter}{Enter}');
    expect(posts('/messages')).toHaveLength(1);
    expect(box()).toHaveAttribute('readonly');
    await act(async () => refuse(new ApiError('Paused on this PC.', 409, 'ERR-ARC-CTRL-21')));
    expect(screen.getByText('Paused on this PC.')).toBeInTheDocument();
    expect(box()).toHaveValue('Hello');
  });

  it('marks a chat opened at the PC and only shows one that the AI lets nobody answer', async () => {
    const { container } = await openChat({ origin: 'pc', canSend: false, state: 'working' });
    const row = container.querySelector<HTMLElement>('[data-chat="c1"]')!;
    expect(within(row).getByText('Opened at the PC')).toBeInTheDocument();
    expect(within(row).getByText('Working')).toBeInTheDocument();
    await events({ seq: 1, type: 'message', messageId: 'm', text: 'Go' }, { seq: 2, type: 'state', state: 'failed', reason: 'Claude could not answer.' });
    expect(screen.getByText('Answer at the PC')).toBeInTheDocument();
    expect(screen.queryByRole('textbox', { name: 'Message' })).toBeNull();
    expect(screen.queryByRole('button', { name: /Stop|Send/ })).toBeNull();
  });

  it('answers a Codex chat opened at the PC, and keeps the text when it was closed there', async () => {
    const user = userEvent.setup();
    const at = { ai: 'codex', origin: 'pc' } as const;
    await openChat({ ...at, state: 'waiting' });
    expect(screen.getByText('Answer at the PC')).toBeInTheDocument();
    await push('p1', 'chat', chat('c1', { ...at, lastSeq: 0 }));
    expect(screen.queryByText('Answer at the PC')).toBeNull();
    const said = 'This chat was closed at the PC. Your message was not sent.';
    post = () => Promise.reject(new ApiError(said, 409, 'ERR-ARC-CTRL-34'));
    await user.type(box(), 'Go on{Enter}');
    await push('p1', 'chat', chat('c1', { ...at, canSend: false, reason: 'Closed at the PC.' }));
    expect(screen.getByText(said)).toBeInTheDocument();
    expect(box()).toHaveValue('Go on');
    expect(box()).toHaveAttribute('readonly');
    expect(posts('/messages')).toHaveLength(1);
  });

  it('has no message box for a chat that was closed at the PC', async () => {
    await openChat({ ai: 'codex', origin: 'pc', canSend: false, reason: 'Closed at the PC.' });
    expect(screen.getByText('Closed at the PC')).toBeInTheDocument();
    expect(screen.queryByRole('textbox', { name: 'Message' })).toBeNull();
  });

  it('draws no raw HTML and no picture from an answer', async () => {
    const { container } = await openChat();
    await events({ seq: 1, type: 'text', messageId: 'a', text: '<b id="raw">x</b> ![pic](https://example.com/a.png)' });
    expect(container.querySelector('#raw')).toBeNull();
    expect(container.querySelector('img')).toBeNull();
  });

  it('opens a new chat with an allowed project, the same id on a retry, and stores nothing', async () => {
    const user = userEvent.setup();
    const stored = vi.spyOn(Storage.prototype, 'setItem');
    let fail = true;
    post = (_, body) => {
      if (fail) {
        fail = false;
        throw new ApiError('no answer', 504, 'ERR-ARC-CTRL-18');
      }
      return { chat: chat(body.chatId, { name: '' }) };
    };
    await show();
    await online('p1');
    await user.click(screen.getAllByRole('button', { name: 'New chat' })[0]);
    const dialog = screen.getByRole('dialog');
    expect([...dialog.querySelectorAll('[role="option"]')].map((option) => option.textContent)).toEqual([
      'Desk PC',
      'Arc Todo',
    ]);
    await user.click(within(dialog).getByRole('button', { name: 'Start chat' }));
    await user.click(within(dialog).getByRole('button', { name: 'Start chat' }));
    const sent = posts('/chats').map(([, options]) => options.body);
    expect(sent[1]).toEqual(sent[0]);
    expect(sent[0]).toMatchObject({ project: 'arc', ai: 'claude' });
    expect(await screen.findByText('What should Claude do in Arc Todo?')).toBeInTheDocument();
    await waitFor(() => expect(box()).toHaveFocus());
    expect(stored).not.toHaveBeenCalled();
    stored.mockRestore();
  });

  it('goes back to the row it came from on a phone', async () => {
    const user = userEvent.setup();
    media.narrow = true;
    lists.p1.chats = [chat('a'), chat('b')];
    await show();
    await online('p1');
    await user.click(screen.getByRole('link', { name: /Chat b/ }));
    expect(screen.getByRole('heading', { level: 1, name: 'Chat b' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Back to chats' }));
    expect(screen.getByRole('link', { name: /Chat b/ })).toHaveFocus();
  });
});

describe('New chat with a signed out AI', () => {
  const both = ['claude', 'codex'];
  const line = (ai: string, name = 'Desk PC') =>
    `${ai} is not signed in on ${name}. Sign in on the Computer chats page of Arc Windows.`;
  const offered = () => {
    const group = within(screen.getByRole('dialog')).queryByRole('group', { name: 'AI' });
    return group ? within(group).getAllByRole<HTMLInputElement>('radio').map((radio) => radio.parentElement!.textContent) : [];
  };
  const chosen = (name: string) => within(screen.getByRole('dialog')).getByRole('radio', { name });
  const start = () => screen.getByRole('button', { name: 'Start chat' });
  const reads = (machine = 'p1') => api.apiRequest.mock.calls.filter(([path]) => path === `/machines/${machine}/chats`).length;

  async function openNew(signedOut?: string[], chats: Chat[] = []) {
    const user = userEvent.setup();
    lists.p1 = { projects: ['arc'], ais: both, signedOut, chats };
    await show();
    await online('p1');
    await user.click(screen.getAllByRole('button', { name: 'New chat' })[0]);
    return user;
  }

  it('offers only the other AI and says how to sign in', async () => {
    const user = await openNew(['claude']);
    expect(offered()).toEqual(['Codex']);
    expect(chosen('Codex')).toBeChecked();
    expect(screen.getByText(line('Claude'))).toBeInTheDocument();
    post = (_, body) => ({ chat: chat(body.chatId, { ai: 'codex' }) });
    await user.click(start());
    expect(posts('/chats')[0][1].body.ai).toBe('codex');
  });

  it('cannot start when both are signed out', async () => {
    await openNew(both);
    expect(offered()).toEqual([]);
    expect(screen.getByText(line('Claude'))).toBeInTheDocument();
    expect(screen.getByText(line('Codex'))).toBeInTheDocument();
    expect(screen.queryByText(/Install Claude or Codex/)).toBeNull();
    expect(start()).toBeDisabled();
  });

  it.each([[[]], [undefined]])('offers both when none is known to be signed out: %o', async (signedOut) => {
    await openNew(signedOut);
    expect(offered()).toEqual(['Claude', 'Codex']);
    expect(screen.queryByText(/is not signed in/)).toBeNull();
    expect(start()).toBeEnabled();
  });

  it('selects the ready AI when the last used one is signed out', async () => {
    media.narrow = true;
    await openNew(['codex'], [chat('a', { ai: 'codex' })]);
    expect(chosen('Claude')).toBeChecked();
  });

  it('reads the list again on opening and on coming back, and keeps the choice', async () => {
    media.narrow = true;
    const user = userEvent.setup();
    lists.p1 = { projects: ['arc', 'web'], ais: both, signedOut: ['claude'], chats: [] };
    await show();
    await online('p1');
    const before = reads();
    await user.click(screen.getAllByRole('button', { name: 'New chat' })[0]);
    expect(reads()).toBe(before + 1);
    await user.click(screen.getByRole('combobox', { name: /Project/ }));
    await user.click(screen.getByRole('option', { name: 'WEB' }));

    // A failed read keeps what was there.
    api.apiRequest.mockImplementationOnce(() => Promise.reject(new Error('down')));
    await act(async () => void window.dispatchEvent(new Event('focus')));
    expect(screen.getByText(line('Claude'))).toBeInTheDocument();
    expect(offered()).toEqual(['Codex']);

    lists.p1 = { ...lists.p1, signedOut: [] };
    await act(async () => void document.dispatchEvent(new Event('visibilitychange')));
    expect(offered()).toEqual(['Claude', 'Codex']);
    expect(screen.queryByText(/is not signed in/)).toBeNull();
    expect(screen.getByRole('combobox', { name: /Project/ })).toHaveTextContent('WEB');
    // Signed out since: coming back sees that too.
    lists.p1 = { ...lists.p1, signedOut: ['codex'] };
    await act(async () => void window.dispatchEvent(new Event('focus')));
    expect(offered()).toEqual(['Claude']);
    expect(screen.getByText(line('Codex'))).toBeInTheDocument();
  });

  it('reads the list of another PC when it is chosen', async () => {
    machines = [pc('p1', 'Desk PC'), pc('p2', 'Laptop')];
    lists.p2 = { projects: ['arc'], ais: both, signedOut: ['claude'], chats: [] };
    const user = userEvent.setup();
    await show();
    await online('p1');
    await online('p2');
    await user.click(screen.getAllByRole('button', { name: 'New chat' })[0]);
    const before = reads('p2');
    lists.p2 = { ...lists.p2, signedOut: ['codex'] };
    await user.click(screen.getByRole('combobox', { name: /PC/ }));
    await user.click(screen.getByRole('option', { name: 'Laptop' }));
    expect(reads('p2')).toBe(before + 1);
    expect(screen.getByText(line('Codex', 'Laptop'))).toBeInTheDocument();
    expect(offered()).toEqual(['Claude']);
  });
});

const OPTIONS = [
  { id: 'yes', name: 'Allow', kind: 'allow_once' },
  { id: 'no', name: 'Reject', kind: 'reject_once' },
];
const ask = (seq: number, requestId: string, extra = {}) => ({
  seq,
  type: 'permission',
  requestId,
  stepId: `step-${requestId}`,
  kind: 'execute',
  title: `run ${requestId}`,
  options: OPTIONS,
  ...extra,
});
const ended = (seq: number, requestId: string, outcome: string, by: string) => ({ seq, type: 'permissionEnd', requestId, outcome, by });
const card = () => screen.queryByRole('group', { name: 'Claude wants to run a command' });
const allow = () => screen.getByRole('button', { name: 'Allow' });
const refuse = () => screen.getByRole('button', { name: 'Refuse' });
const answers = () => posts('/answer').map(([, options]) => options.body);

describe('permission questions', () => {
  beforeEach(() => vi.useFakeTimers({ toFake: ['Date'] }));
  /** Past the moment a new card ignores presses. */
  const arm = () => vi.setSystemTime(Date.now() + 600);
  const waiting = () => openChat({ state: 'waiting' });

  it('shows the exact command and answers from here', async () => {
    const user = userEvent.setup();
    await waiting();
    const title = `git commit -m "first line\nsecond line"\n${'x'.repeat(900)}\u202Etxt`;
    await events(ask(1, 'r', { title, detail: 'in C:/work' }));
    const exact = screen.getByRole('group', { name: 'Exact action' });
    expect(exact.textContent).toBe(title.replace('\u202E', '\\u202E'));
    expect(screen.getByRole('group', { name: 'Details' })).toHaveTextContent('in C:/work');
    expect(card()).toHaveTextContent('Desk PC · Arc Todo');
    expect(card()).not.toHaveFocus();
    expect(document.activeElement?.closest('.chat-ask')).toBeNull();

    await user.click(allow());
    expect(answers()).toEqual([]);
    arm();
    await user.click(allow());
    await user.click(allow());
    expect(answers()).toEqual([{ requestId: 'r', optionId: 'yes' }]);
    expect(posts('/answer')[0][0]).toBe('/machines/p1/chats/c1/answer');
    expect(refuse()).toBeDisabled();

    await events(ended(2, 'r', 'allowed', 'arc'));
    expect(card()).toBeNull();
    expect(box()).toHaveFocus();
    expect(screen.getByText(/^You allowed: git commit/)).toBeInTheDocument();
    expect(screen.queryByText('Answered on Desk PC')).toBeNull();
  });

  it('refuses, and does not show the refused step as failed too', async () => {
    const user = userEvent.setup();
    await waiting();
    await events(ask(1, 'r'));
    arm();
    await user.click(refuse());
    expect(answers()).toEqual([{ requestId: 'r', optionId: 'no' }]);
    await events(
      ended(2, 'r', 'refused', 'arc'),
      { seq: 3, type: 'step', stepId: 'step-r', kind: 'execute', title: 'run r', state: 'failed' },
      { seq: 4, type: 'state', state: 'idle' },
    );
    expect(screen.getByText('You refused: run r')).toBeInTheDocument();
    expect(screen.getByText('1 question')).toBeInTheDocument();
    expect(screen.queryByText(/Failed:/)).toBeNull();
  });

  it('goes when the PC answers, and says so', async () => {
    await waiting();
    await events(ask(1, 'r'));
    await events(ended(2, 'r', 'allowed', 'pc'));
    expect(card()).toBeNull();
    expect(screen.getByText('Allowed on Desk PC: run r')).toBeInTheDocument();
    expect(screen.getByText('Answered on Desk PC')).toHaveAttribute('role', 'status');
    await events(ask(3, 's'), ended(4, 's', 'cancelled', 'nobody'), ask(5, 't'), ended(6, 't', 'refused', 'nobody'));
    expect(screen.getByText('Not answered: run s')).toBeInTheDocument();
    expect(screen.getByText('Not allowed: run t')).toBeInTheDocument();
  });

  it('says when the answer is too late', async () => {
    const user = userEvent.setup();
    post = () => {
      throw new ApiError('This question is already answered or over.', 409, 'ERR-ARC-CTRL-32');
    };
    await waiting();
    await events(ask(1, 'r'));
    arm();
    await user.click(allow());
    expect(within(card()!).getByRole('alert')).toHaveTextContent('This question is already answered or over.');
    await events(ended(2, 'r', 'refused', 'pc'));
    expect(card()).toBeNull();
    expect(screen.getByText('This question is already answered or over.')).toBeInTheDocument();
    expect(answers()).toHaveLength(1);
  });

  it('keeps the card when no answer came, and sends again only on a press', async () => {
    const user = userEvent.setup();
    post = () => {
      throw new ApiError('no answer', 504, 'ERR-ARC-CTRL-18');
    };
    await waiting();
    await events(ask(1, 'r'));
    arm();
    await user.click(allow());
    expect(within(card()!).getByRole('alert')).toHaveTextContent('No answer from Desk PC yet');
    expect(answers()).toHaveLength(1);
    await user.click(refuse());
    expect(answers()[1]).toEqual({ requestId: 'r', optionId: 'no' });
  });

  it('only lets a cut question be refused', async () => {
    await waiting();
    await events(ask(1, 'r', { cut: true }));
    expect(card()).toHaveTextContent('Part of this is missing, so you can only refuse it here.');
    expect(screen.queryByRole('button', { name: 'Allow' })).toBeNull();
    expect(refuse()).toBeInTheDocument();
  });

  it('answers only the first of two questions on a fast double click', async () => {
    const user = userEvent.setup();
    post = () => ({});
    await waiting();
    await events(ask(1, 'a'), ask(2, 'b'));
    expect(card()).toHaveTextContent('1 of 2');
    expect(screen.getByRole('group', { name: 'Exact action' })).toHaveTextContent('run a');
    arm();
    await user.click(allow());
    // The next card slides in under the second click.
    await events(ended(3, 'a', 'allowed', 'arc'));
    expect(screen.getByRole('group', { name: 'Exact action' })).toHaveTextContent('run b');
    await user.click(allow());
    expect(answers()).toEqual([{ requestId: 'a', optionId: 'yes' }]);
    expect(allow()).not.toBeDisabled();
    arm();
    await user.click(allow());
    expect(answers()[1]).toEqual({ requestId: 'b', optionId: 'yes' });
  });

  it('shows no card while the PC is away', async () => {
    await waiting();
    await events(ask(1, 'r'));
    await push('p1', 'pc', { online: false, chats: null });
    expect(card()).toBeNull();
    expect(screen.getByText('Turn it on to continue. Your text stays here.')).toBeInTheDocument();
    await online('p1');
    expect(card()).toBeInTheDocument();
  });
});

describe('full mode', () => {
  const modes = () => posts('/mode').map(([, options]) => options.body);
  const full = () => screen.getByRole<HTMLInputElement>('radio', { name: 'Full mode' });
  const normal = () => screen.getByRole<HTMLInputElement>('radio', { name: 'Asks first' });

  it('is not offered without the right to it', async () => {
    await openChat();
    expect(screen.queryByRole('radio', { name: 'Full mode' })).toBeNull();
    cleanup();
    await openChat({ canFull: true, canSend: false });
    expect(screen.queryByRole('radio', { name: 'Full mode' })).toBeNull();
  });

  it('asks before it is turned on, and shows what the PC says', async () => {
    const user = userEvent.setup();
    post = () => ({});
    await openChat({ canFull: true });
    await user.click(full());
    const dialog = screen.getByRole('dialog');
    expect(dialog).toHaveTextContent('Claude can then delete, send and publish without asking.');
    expect(within(dialog).getByRole('button', { name: 'Cancel' })).toHaveFocus();
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(modes()).toEqual([]);
    expect(normal()).toBeChecked();

    await user.click(full());
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Turn on full mode' }));
    expect(modes()).toEqual([{ mode: 'full' }]);
    expect(normal()).toBeChecked();
    await events({ seq: 1, type: 'mode', mode: 'full' });
    expect(full()).toBeChecked();

    await user.click(normal());
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(modes()[1]).toEqual({ mode: 'normal' });
    expect(full()).toBeChecked();
  });

  it('shows a refusal and does nothing while the PC is away', async () => {
    const user = userEvent.setup();
    post = () => {
      throw new ApiError('The AI could not change the mode. It stays as it was.', 409, 'ERR-ARC-CTRL-33');
    };
    await openChat({ canFull: true, mode: 'full' });
    await user.click(normal());
    expect(screen.getByText('The AI could not change the mode. It stays as it was.')).toBeInTheDocument();
    expect(full()).toBeChecked();
    await push('p1', 'pc', { online: false, chats: null });
    expect(screen.getByRole('group', { name: 'Mode' })).toHaveAttribute('aria-disabled', 'true');
    await user.click(normal());
    expect(modes()).toHaveLength(1);
  });
});
