/** Computer chats: the owner talks to the AI on their own PC. The PC owns every chat, the API only passes them on. */
import type { ConnectedMachine } from './machines';
import { apiRequest, streamSse } from './client';

export interface Chat {
  id: string;
  /** Project acronym. */
  project: string;
  ai: string;
  name: string;
  state: string;
  reason?: string;
  mode: string;
  origin: string;
  canSend: boolean;
  /** True when the owner may turn on full mode here. */
  canFull?: boolean;
  /** Milliseconds since 1970. */
  createdAt: number;
  lastActivityAt: number;
  lastSeq: number;
}

/** One numbered thing that happened in a chat. Which fields are set depends on `type`. */
export interface ChatEvent {
  seq: number;
  at: number;
  type: string;
  messageId?: string;
  text?: string;
  stepId?: string;
  kind?: string;
  title?: string;
  state?: string;
  reason?: string;
  name?: string;
  mode?: string;
  requestId?: string;
  detail?: string;
  /** Part of the question did not fit. */
  cut?: boolean;
  options?: ChatOption[];
  outcome?: string;
  by?: string;
}

export interface ChatOption {
  id: string;
  name: string;
  kind: string;
}

export interface ChatList {
  projects: string[];
  /** A chat may be without a project. Missing from an older Arc Windows. */
  noProject?: boolean;
  ais: string[];
  /** Installed AIs known to be signed out, all of them also in `ais`. Missing when nothing is known. */
  signedOut?: string[];
  chats: Chat[];
}

export interface PcLine {
  online: boolean;
  /** The switch; null when the PC cannot hold chats. */
  chats: boolean | null;
}

const NO_STORE = { cache: 'no-store' } as const;
const chatsPath = (machineId: string) => `/machines/${encodeURIComponent(machineId)}/chats`;
const chatPath = (machineId: string, chatId: string) => `${chatsPath(machineId)}/${encodeURIComponent(chatId)}`;

export const readMachines = () => apiRequest<ConnectedMachine[]>('/machines', NO_STORE);

export const listChats = (machineId: string) => apiRequest<ChatList>(chatsPath(machineId), NO_STORE);

export const openChat = (machineId: string, body: { chatId: string; project?: string; ai: string }) =>
  apiRequest<{ chat: Chat }>(chatsPath(machineId), { method: 'POST', body });

export const sendMessage = (machineId: string, chatId: string, body: { messageId: string; text: string }) =>
  apiRequest<{ seq: number; duplicate: boolean }>(`${chatPath(machineId, chatId)}/messages`, { method: 'POST', body });

export const stopChat = (machineId: string, chatId: string) =>
  apiRequest<{ chat: Chat }>(`${chatPath(machineId, chatId)}/stop`, { method: 'POST', body: {} });

export const answerQuestion = (machineId: string, chatId: string, body: { requestId: string; optionId: string }) =>
  apiRequest<unknown>(`${chatPath(machineId, chatId)}/answer`, { method: 'POST', body });

export const setChatMode = (machineId: string, chatId: string, mode: 'normal' | 'full') =>
  apiRequest<{ chat?: Chat }>(`${chatPath(machineId, chatId)}/mode`, { method: 'POST', body: { mode } });

/** `onFrame` also runs for heartbeats, with whatever they carry. */
export function streamChats(
  machineId: string,
  open: { chatId: string; after: number } | null,
  onFrame: (event: string, data: unknown) => void,
  onEnd: () => void,
): () => void {
  const query = open ? `?chat=${encodeURIComponent(open.chatId)}&after=${open.after}` : '';
  return streamSse(
    `${chatsPath(machineId)}/stream${query}`,
    (event, lines) => {
      let data: unknown;
      try {
        data = JSON.parse(lines.join('\n'));
      } catch {
        // A frame with no JSON still shows the stream is alive. Its text is never logged.
        data = undefined;
      }
      onFrame(event, data);
    },
    onEnd,
  );
}
