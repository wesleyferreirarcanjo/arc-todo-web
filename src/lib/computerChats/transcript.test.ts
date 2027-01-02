import { describe, expect, it } from 'vitest';
import { applyEvent, askWords, chatPlace, chatStatus, EMPTY_TRANSCRIPT, pcState, stepWords, visible } from './transcript';

const build = (events: Record<string, unknown>[]) =>
  events.reduce((all, event) => applyEvent(all, { at: 0, ...event } as never), EMPTY_TRANSCRIPT);

describe('applyEvent', () => {
  it('joins the pieces of an answer and takes no event twice', () => {
    const transcript = build([
      { seq: 1, type: 'message', messageId: 'm', text: 'Hi' },
      { seq: 2, type: 'text', messageId: 'a', text: 'Hel' },
      { seq: 3, type: 'text', messageId: 'a', text: 'lo' },
      { seq: 3, type: 'text', messageId: 'a', text: 'lo' },
      { seq: 2, type: 'text', messageId: 'a', text: 'Hel' },
    ]);
    expect(transcript.turns).toHaveLength(1);
    expect(transcript.turns[0].answers).toEqual([{ id: 'a', seq: 3, text: 'Hello' }]);
  });

  it('replaces a step, notes the end and lets an unknown event move the number only', () => {
    const transcript = build([
      { seq: 1, type: 'message', messageId: 'm', text: 'Hi' },
      { seq: 2, type: 'step', stepId: 's', kind: 'read', title: 'a/App.tsx', state: 'running' },
      { seq: 3, type: 'step', stepId: 's', kind: 'read', title: 'a/App.tsx', state: 'done' },
      { seq: 4, type: 'state', state: 'failed', reason: 'No' },
      { seq: 5, type: 'somethingNew' },
      { seq: 6, type: 'permission', requestId: 'r' },
    ]);
    expect(transcript.lastSeq).toBe(6);
    expect(transcript.turns[0].steps).toHaveLength(1);
    expect(transcript.turns[0].end).toEqual({ state: 'failed', reason: 'No' });
  });
});

describe('words', () => {
  it('puts the PC before the chat', () => {
    expect(chatStatus('working', pcState(null))?.label).toBe('Connecting...');
    expect(chatStatus('working', pcState({ online: false, chats: true }))?.label).toBe('PC offline');
    expect(chatStatus('working', pcState({ online: true, chats: false }))?.label).toBe('Chats off');
    expect(chatStatus('working', pcState({ online: true, chats: null }))?.label).toBe('Update needed');
    expect(chatStatus('working', 'ready')?.label).toBe('Working');
    expect(chatStatus('paused', 'ready')).toBeNull();
  });

  it('names a step by its file, or by its title', () => {
    const step = { id: 's', state: 'done' };
    expect(stepWords({ ...step, kind: 'edit', title: 'C:\\work\\App.tsx' }, true)).toBe('Editing App.tsx');
    expect(stepWords({ ...step, kind: 'execute', title: 'git status' }, false)).toBe('Ran git status');
    expect(stepWords({ ...step, kind: 'switch_mode', title: 'Plan ready' }, false)).toBe('Plan ready');
  });
});

describe('questions', () => {
  const ask = (seq: number, requestId: string, extra = {}) => ({ seq, type: 'permission', requestId, stepId: 's', kind: 'execute', title: 'ls', options: [], ...extra });

  it('keeps them in order of asking and removes only the one that ended', () => {
    const asked = build([{ seq: 1, type: 'message', messageId: 'm', text: 'Go' }, ask(2, 'a'), ask(3, 'b'), ask(4, 'c')]);
    expect(asked.open.map((item) => item.requestId)).toEqual(['a', 'b', 'c']);
    const after = applyEvent(asked, { at: 0, seq: 5, type: 'permissionEnd', requestId: 'b', outcome: 'refused', by: 'pc' });
    expect(after.open.map((item) => item.requestId)).toEqual(['a', 'c']);
    expect(after.turns[0].asked[1]).toMatchObject({ requestId: 'b', outcome: 'refused', by: 'pc' });
    expect(after.turns[0].asked[0].outcome).toBeUndefined();
  });

  it.each([
    { type: 'message', messageId: 'n', text: 'Next' },
    { type: 'state', state: 'idle' },
    { type: 'state', state: 'stopped' },
    { type: 'state', state: 'failed' },
  ])('leaves none open after %o', (event) => {
    expect(build([ask(1, 'a'), { seq: 2, ...event }]).open).toEqual([]);
  });

  it('keeps them through waiting and an unknown event', () => {
    expect(build([ask(1, 'a'), { seq: 2, type: 'state', state: 'waiting' }, { seq: 3, type: 'new' }]).open).toHaveLength(1);
  });

  it('writes out characters that hide or turn text around, and keeps lines and tabs', () => {
    expect(visible('a\u202Eb\u200Bc\u2066\uFEFF\u0007\rd\r\n\te')).toBe('a\\u202Eb\\u200Bc\\u2066\\uFEFF\\u0007\\u000Dd\n\te');
    expect(visible('x\u{E0072}\u00AD\u3164\u115F\u00A0\u2800 ção 😀')).toBe('x\\u{E0072}\\u00AD\\u3164\\u115F\\u00A0\\u2800 ção 😀');
  });

  it('names what the AI wants to do', () => {
    const words = (kind: string, title = 'x') => askWords({ kind, title } as never, 'Codex');
    expect(words('execute', 'a\nb')).toBe('Codex wants to run a command');
    expect(words('edit')).toBe('Codex wants to change a file');
    expect(words('edit', 'a\nb\nc\n')).toBe('Codex wants to change 3 files');
    expect(words('delete', 'a\nb')).toBe('Codex wants to delete 2 files');
    expect(words('other')).toBe('Codex wants to use a tool');
  });
});

describe('chatPlace', () => {
  it('leaves out the project of a chat without one', () => {
    expect(chatPlace('Notebook', 'Shop', 'Claude')).toBe('Notebook · Shop · Claude');
    expect(chatPlace('Notebook', '', 'Claude')).toBe('Notebook · Claude');
  });
});
