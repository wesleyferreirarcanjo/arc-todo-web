/** What a chat shows, made from its numbered events. Pure: no React, no network. */
import type { ChatEvent, PcLine } from '../api/computerChats';

export interface Step {
  id: string;
  kind: string;
  title: string;
  state: string;
}

export interface Message {
  id: string;
  /** Of the newest piece. */
  seq: number;
  text: string;
}

/** One message of the owner and everything the AI did and said for it. */
export interface Turn {
  key: number;
  user?: Message;
  answers: Message[];
  steps: Step[];
  end?: { state: 'stopped' | 'failed'; reason: string };
}

export interface Transcript {
  lastSeq: number;
  turns: Turn[];
}

export const EMPTY_TRANSCRIPT: Transcript = { lastSeq: 0, turns: [] };

/** An unknown type only moves the number. Only the changed turn and message become new objects. */
export function applyEvent(before: Transcript, event: ChatEvent): Transcript {
  if (!(event.seq > before.lastSeq)) return before;
  const next = { lastSeq: event.seq, turns: before.turns };
  const last = before.turns[before.turns.length - 1];
  const turn: Turn = last ?? { key: event.seq, answers: [], steps: [] };
  const put = (changed: Turn) => {
    next.turns = last ? [...before.turns.slice(0, -1), changed] : [changed];
    return next;
  };

  if (event.type === 'message' && event.messageId) {
    const user = { id: event.messageId, seq: event.seq, text: event.text ?? '' };
    // The AI may have spoken before the first message, as in a chat opened at the PC.
    next.turns = [...before.turns, { key: event.seq, user, answers: [], steps: [] }];
    return next;
  }
  if (event.type === 'text' && event.messageId) {
    const found = turn.answers.some((answer) => answer.id === event.messageId);
    const answers = found
      ? turn.answers.map((answer) =>
          answer.id === event.messageId ? { ...answer, seq: event.seq, text: answer.text + (event.text ?? '') } : answer,
        )
      : [...turn.answers, { id: event.messageId, seq: event.seq, text: event.text ?? '' }];
    return put({ ...turn, answers });
  }
  if (event.type === 'step' && event.stepId) {
    const step = { id: event.stepId, kind: event.kind ?? '', title: event.title ?? '', state: event.state ?? 'running' };
    const found = turn.steps.some((item) => item.id === step.id);
    const steps = found ? turn.steps.map((item) => (item.id === step.id ? step : item)) : [...turn.steps, step];
    return put({ ...turn, steps });
  }
  if (event.type === 'state') {
    if (event.state === 'stopped' || event.state === 'failed') {
      return put({ ...turn, end: { state: event.state, reason: event.reason ?? '' } });
    }
    if (event.state === 'working' && turn.end) return put({ ...turn, end: undefined });
  }
  // #arc-1435 draws `permission` and `permissionEnd`.
  return next;
}

export type PcState = 'connecting' | 'offline' | 'outdated' | 'off' | 'ready';

export function pcState(line: PcLine | null): PcState {
  if (!line) return 'connecting';
  if (!line.online) return 'offline';
  if (line.chats === true) return 'ready';
  return line.chats === false ? 'off' : 'outdated';
}

export interface Status {
  kind: PcState | 'working' | 'waiting' | 'failed' | 'stopped';
  label: string;
}

const PC_LABELS = { connecting: 'Connecting...', offline: 'PC offline', off: 'Chats off', outdated: 'Update needed' };
const CHAT_LABELS: Record<string, string> = { working: 'Working', waiting: 'Needs you', failed: 'Failed', stopped: 'Stopped' };

/** The PC comes first: nothing may look at work on a PC that cannot be read. */
export function chatStatus(chatState: string, pc: PcState): Status | null {
  if (pc !== 'ready') return { kind: pc, label: PC_LABELS[pc] };
  const label = CHAT_LABELS[chatState];
  return label ? { kind: chatState as Status['kind'], label } : null;
}

const VERBS: Record<string, [running: string, done: string]> = {
  read: ['Reading', 'Read'],
  edit: ['Editing', 'Edited'],
  delete: ['Deleting', 'Deleted'],
  move: ['Moving', 'Moved'],
  search: ['Searching', 'Searched'],
  execute: ['Running', 'Ran'],
  fetch: ['Fetching', 'Fetched'],
  think: ['Thinking', 'Thought'],
};
const PATH_KINDS = new Set(['read', 'edit', 'delete', 'move']);

export function stepWords(step: Step, running: boolean): string {
  const verbs = VERBS[step.kind];
  if (!verbs) return step.title;
  const name = PATH_KINDS.has(step.kind) ? (step.title.split(/[\\/]/).filter(Boolean).pop() ?? step.title) : step.title;
  return `${verbs[running ? 0 : 1]} ${name}`.trim();
}

const AI_NAMES: Record<string, string> = { claude: 'Claude', codex: 'Codex' };
export const aiName = (ai: string) => AI_NAMES[ai] ?? ai;
