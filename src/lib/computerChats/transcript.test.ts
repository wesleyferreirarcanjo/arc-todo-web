import { describe, expect, it } from 'vitest';
import { applyEvent, chatStatus, EMPTY_TRANSCRIPT, pcState, stepWords } from './transcript';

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
