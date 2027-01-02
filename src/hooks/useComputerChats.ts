/** The owner's PCs with their chats, the one open chat and what is being sent. One stream per PC. */
import { useEffect, useState, useSyncExternalStore } from 'react';
import {
  answerQuestion,
  listChats,
  readMachines,
  sendMessage,
  setChatMode,
  stopChat,
  streamChats,
  type Chat,
  type ChatEvent,
  type PcLine,
} from '../lib/api/computerChats';
import { ApiError } from '../lib/api/client';
import { applyEvent, EMPTY_TRANSCRIPT, pcState, type PcState, type Transcript } from '../lib/computerChats/transcript';

export const RECONNECT_MS = 5_000;
/** The API sends a heartbeat every 15 s: this much silence means the connection is dead. */
const SILENT_MS = 45_000;
const NO_ANSWER = 'ERR-ARC-CTRL-18';

export interface Pc {
  id: string;
  name: string;
  state: PcState;
  projects: string[];
  noProject: boolean;
  ais: string[];
  signedOut: string[];
  chats: Chat[];
  /** True once the PC's list came in. */
  listRead: boolean;
}

export interface Problem {
  /** True: it is unknown whether the PC got it. */
  noAnswer: boolean;
  message: string;
  of: 'send' | 'stop' | 'mode';
  /** The mode that was asked for. */
  mode?: 'normal' | 'full';
}

/** The answer to one question. It stays `sending` once taken, until the question ends. */
export interface Answering {
  requestId: string;
  optionId: string;
  sending: boolean;
  problem?: Pick<Problem, 'noAnswer' | 'message'>;
}

export interface Box {
  draft: string;
  /** The message that was not accepted yet. The same text goes again with the same id. */
  pending?: { id: string; text: string };
  sending: boolean;
  stopping: boolean;
  changingMode?: boolean;
  answer?: Answering;
  problem?: Problem;
}

const EMPTY_BOX: Box = { draft: '', sending: false, stopping: false };

export interface OpenChat {
  machineId: string;
  chatId: string;
}

export interface ComputerChats {
  /** Null until read. */
  pcs: Pc[] | null;
  failed: boolean;
  openId: string | null;
  transcript: Transcript;
  /** The history of the open chat is in. */
  loaded: boolean;
  boxes: Map<string, Box>;
}

/** What survives moving around in the app. In memory only: no name or text of a chat is ever stored. */
export interface Visit {
  userId: string;
  last?: OpenChat;
  /** Per chat, the last number seen on screen. */
  seen: Map<string, number>;
}

let visit: Visit | null = null;

export function visitOf(userId: string): Visit {
  if (visit?.userId !== userId) visit = { userId, seen: new Map() };
  return visit;
}

const isBusy = (chat: Chat) => chat.state === 'working' || chat.state === 'waiting';

interface Conn {
  id: string;
  name: string;
  line: PcLine | null;
  projects: string[];
  noProject: boolean;
  ais: string[];
  signedOut: string[];
  chats: Map<string, Chat>;
  listRead: boolean;
  /** A list that is already in is being read once more. */
  rereading?: boolean;
  /** Chats the stream changed while the list was being read. */
  touched: Set<string>;
  stream: number;
  read: number;
  lastFrame: number;
  dead: boolean;
  close: () => void;
  retry?: ReturnType<typeof setTimeout>;
}

export function createChatsStore(userId: string) {
  const listeners = new Set<() => void>();
  const conns = new Map<string, Conn>();
  const boxes = new Map<string, Box>();
  let pcs: Conn[] | null = null;
  let failed = false;
  let stopped = true;
  let reading = false;
  let open: OpenChat | null = null;
  let transcript = EMPTY_TRANSCRIPT;
  /** The number the open chat had when it was opened: its history is in from there on. */
  let target: number | null = null;
  let loaded = false;
  let retry: ReturnType<typeof setTimeout> | undefined;
  let tick: ReturnType<typeof setInterval> | undefined;
  let snapshot: ComputerChats = { pcs: null, failed: false, openId: null, transcript, loaded, boxes };

  const emit = () => {
    if (open && !loaded) {
      const chat = conns.get(open.machineId)?.chats.get(open.chatId);
      if (chat) target ??= chat.lastSeq;
      loaded = target !== null && transcript.lastSeq >= target;
    }
    snapshot = {
      pcs:
        pcs &&
        pcs.map((conn) => ({
          id: conn.id,
          name: conn.name,
          state: pcState(conn.line),
          projects: conn.projects,
          noProject: conn.noProject,
          ais: conn.ais,
          signedOut: conn.signedOut,
          chats: [...conn.chats.values()],
          listRead: conn.listRead,
        })),
      failed,
      openId: open?.chatId ?? null,
      transcript,
      loaded,
      boxes: new Map(boxes),
    };
    listeners.forEach((listener) => listener());
  };

  const box = (chatId: string) => boxes.get(chatId) ?? EMPTY_BOX;
  const patch = (chatId: string, part: Partial<Box>) => {
    boxes.set(chatId, { ...box(chatId), ...part });
    emit();
  };

  /** The API took the message, or the chat shows it. */
  const accepted = (chatId: string, messageId: string) => {
    const { pending, draft, problem } = box(chatId);
    if (pending?.id !== messageId) return;
    boxes.set(chatId, {
      ...box(chatId),
      draft: draft === pending.text ? '' : draft,
      pending: undefined,
      problem: problem?.of === 'send' ? undefined : problem,
    });
  };

  const put = (conn: Conn, chat: Chat) => {
    const known = conn.chats.get(chat.id);
    if (known && known.lastSeq > chat.lastSeq) return;
    conn.chats.set(chat.id, chat);
    conn.touched.add(chat.id);
  };

  const onEvent = (conn: Conn, chatId: string, event: ChatEvent) => {
    if (open?.chatId !== chatId) return;
    transcript = applyEvent(transcript, event);
    if (event.type === 'message' && event.messageId) accepted(chatId, event.messageId);
    // `chat` lines get lost when a reader lags, so the events of the open chat update it too.
    const chat = conn.chats.get(chatId);
    if (chat && event.seq > chat.lastSeq) {
      const changed = { ...chat, lastSeq: event.seq, lastActivityAt: event.at };
      if (event.type === 'state' && event.state) Object.assign(changed, { state: event.state, reason: event.reason });
      if (event.type === 'name' && event.name !== undefined) changed.name = event.name;
      if (event.type === 'mode' && event.mode) changed.mode = event.mode;
      put(conn, changed);
    }
    if (event.type === 'mode' && box(chatId).problem?.of === 'mode') {
      boxes.set(chatId, { ...box(chatId), problem: undefined });
    }
    emit();
  };

  /** `again`: a list is already in, so a failure keeps it and asks no more. */
  const readList = async (conn: Conn, again = false) => {
    const mine = ++conn.read;
    const stream = conn.stream;
    const stale = () => stopped || mine !== conn.read || stream !== conn.stream;
    conn.touched = new Set();
    try {
      const list = await listChats(conn.id);
      if (stale()) return;
      const chats = new Map(list.chats.map((chat) => [chat.id, chat]));
      for (const id of conn.touched) {
        const changed = conn.chats.get(id);
        if (changed && changed.lastSeq >= (chats.get(id)?.lastSeq ?? 0)) chats.set(id, changed);
      }
      const { projects, ais, signedOut = [] } = list;
      Object.assign(conn, { chats, projects, noProject: list.noProject === true, ais, signedOut, listRead: true });
      emit();
    } catch {
      if (again) return;
      // The page keeps showing that it is loading, and the list is asked again.
      setTimeout(() => {
        if (!stale()) void readList(conn);
      }, RECONNECT_MS);
    }
  };

  const connect = (conn: Conn) => {
    if (stopped) return;
    clearTimeout(conn.retry);
    conn.close();
    const mine = ++conn.stream;
    const chatId = open?.machineId === conn.id ? open.chatId : null;
    conn.dead = false;
    conn.lastFrame = Date.now();
    conn.close = streamChats(
      conn.id,
      chatId ? { chatId, after: transcript.lastSeq } : null,
      (event, data) => {
        if (mine !== conn.stream) return;
        conn.lastFrame = Date.now();
        if (!data) return;
        if (event === 'pc') {
          conn.line = data as PcLine;
          if (pcState(conn.line) === 'ready') void readList(conn);
          emit();
        } else if (event === 'chat') {
          put(conn, data as Chat);
          emit();
        } else if (event === 'event' && chatId) {
          onEvent(conn, chatId, data as ChatEvent);
        }
      },
      () => {
        if (mine === conn.stream) lose(conn);
      },
    );
  };

  /** The PC counts as not reached at once, and is asked again a moment later. */
  function lose(conn: Conn) {
    conn.stream += 1;
    conn.close();
    conn.dead = true;
    conn.line = null;
    clearTimeout(conn.retry);
    conn.retry = setTimeout(() => connect(conn), RECONNECT_MS);
    emit();
    void refresh();
  }

  const drop = (conn: Conn) => {
    conn.stream += 1;
    conn.close();
    clearTimeout(conn.retry);
    conns.delete(conn.id);
  };

  async function refresh() {
    if (reading || stopped) return;
    reading = true;
    clearTimeout(retry);
    try {
      const mine = (await readMachines()).filter((machine) => machine.ownerUserId === userId && !machine.revokedAt);
      if (stopped) return;
      for (const conn of [...conns.values()]) if (!mine.some((machine) => machine.id === conn.id)) drop(conn);
      pcs = mine.map((machine) => {
        let conn = conns.get(machine.id);
        if (conn) conn.name = machine.name;
        else {
          conn = {
            id: machine.id,
            name: machine.name,
            line: null,
            projects: [],
            noProject: false,
            ais: [],
            signedOut: [],
            chats: new Map(),
            listRead: false,
            touched: new Set(),
            stream: 0,
            read: 0,
            lastFrame: 0,
            dead: false,
            close: () => undefined,
          };
          conns.set(machine.id, conn);
          connect(conn);
        }
        return conn;
      });
      failed = false;
      emit();
    } catch {
      if (stopped) return;
      failed = true;
      // With PCs known, the next lost stream reads them again.
      if (!pcs) retry = setTimeout(() => void refresh(), RECONNECT_MS);
      emit();
    } finally {
      reading = false;
    }
  }

  const silent = (conn: Conn) => Date.now() - conn.lastFrame > SILENT_MS;
  const onOffline = () => conns.forEach((conn) => lose(conn));
  const onOnline = () => {
    conns.forEach((conn) => conn.dead && connect(conn));
    void refresh();
  };
  const onVisible = () => {
    if (document.visibilityState !== 'visible') return;
    conns.forEach((conn) => {
      if (!conn.dead && silent(conn)) lose(conn);
      if (conn.dead) connect(conn);
    });
  };

  return {
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    get: () => snapshot,
    start() {
      stopped = false;
      reading = false;
      window.addEventListener('offline', onOffline);
      window.addEventListener('online', onOnline);
      document.addEventListener('visibilitychange', onVisible);
      tick = setInterval(() => conns.forEach((conn) => !conn.dead && silent(conn) && lose(conn)), 1_000);
      void refresh();
    },
    stop() {
      stopped = true;
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('online', onOnline);
      document.removeEventListener('visibilitychange', onVisible);
      clearInterval(tick);
      clearTimeout(retry);
      [...conns.values()].forEach(drop);
    },
    retryMachines: () => void refresh(),
    /** Reads the list of a PC once more, quietly: a sign-in made a moment ago counts. */
    readAgain(machineId: string) {
      const conn = conns.get(machineId);
      if (!conn?.listRead || conn.rereading || pcState(conn.line) !== 'ready') return;
      conn.rereading = true;
      void readList(conn, true).finally(() => (conn.rereading = false));
    },
    setOpen(next: OpenChat | null) {
      if (next?.chatId === open?.chatId && next?.machineId === open?.machineId) return;
      const before = open;
      open = next;
      transcript = EMPTY_TRANSCRIPT;
      target = null;
      loaded = false;
      for (const id of new Set([before?.machineId, next?.machineId])) {
        const conn = id ? conns.get(id) : undefined;
        // Reopened, not lost: what is known about the PC stays.
        if (conn) connect(conn);
      }
      emit();
    },
    putChat(machineId: string, chat: Chat) {
      const conn = conns.get(machineId);
      if (conn) put(conn, chat);
      emit();
    },
    setDraft: (chatId: string, draft: string) => patch(chatId, { draft }),
    /** Without `again`, sends the text in the box. */
    async send(machineId: string, chatId: string, again?: string) {
      const { draft, pending, sending } = box(chatId);
      const text = again ?? draft;
      const conn = conns.get(machineId);
      const chat = conn?.chats.get(chatId);
      if (sending || !text.trim() || !conn || !chat || chat.canSend === false || pcState(conn.line) !== 'ready') return;
      const same = pending?.text === text;
      // A retry of the same message is safe while the chat works; a new one is not taken.
      if (!same && isBusy(chat)) return;
      const message = same ? pending : { id: crypto.randomUUID(), text };
      patch(chatId, { pending: message, sending: true, problem: undefined, answer: undefined });
      try {
        await sendMessage(machineId, chatId, { messageId: message.id, text });
        accepted(chatId, message.id);
        patch(chatId, { sending: false });
      } catch (error) {
        // The chat may have shown the message although the call failed.
        const waiting = box(chatId).pending?.id === message.id;
        patch(chatId, { sending: false, problem: waiting ? problemOf(error, 'send') : undefined });
      }
    },
    /** One press, one request: nothing here sends an answer again by itself. */
    async answer(machineId: string, chatId: string, requestId: string, optionId: string) {
      const conn = conns.get(machineId);
      const current = box(chatId).answer;
      const asked = transcript.open.find((question) => question.requestId === requestId);
      if (current?.sending && current.requestId === requestId) return;
      if (!conn || pcState(conn.line) !== 'ready' || open?.chatId !== chatId) return;
      if (!asked?.options.some((option) => option.id === optionId)) return;
      const answer = { requestId, optionId, sending: true };
      patch(chatId, { answer });
      try {
        await answerQuestion(machineId, chatId, { requestId, optionId });
      } catch (error) {
        if (box(chatId).answer?.requestId !== requestId) return;
        const { noAnswer, message } = problemOf(error, 'send');
        patch(chatId, { answer: { ...answer, sending: false, problem: { noAnswer, message } } });
      }
    },
    async setMode(machineId: string, chatId: string, mode: 'normal' | 'full') {
      const conn = conns.get(machineId);
      if (box(chatId).changingMode || !conn || pcState(conn.line) !== 'ready') return;
      patch(chatId, { changingMode: true, problem: undefined });
      try {
        const { chat } = await setChatMode(machineId, chatId, mode);
        if (chat) put(conn, chat);
        patch(chatId, { changingMode: false });
      } catch (error) {
        patch(chatId, { changingMode: false, problem: { ...problemOf(error, 'mode'), mode } });
      }
    },
    async stopAnswer(machineId: string, chatId: string) {
      if (box(chatId).stopping) return;
      patch(chatId, { stopping: true, problem: undefined });
      try {
        const { chat } = await stopChat(machineId, chatId);
        const conn = conns.get(machineId);
        if (conn) put(conn, chat);
        patch(chatId, { stopping: false });
      } catch (error) {
        patch(chatId, { stopping: false, problem: problemOf(error, 'stop') });
      }
    },
  };
}

function problemOf(error: unknown, of: Problem['of']): Problem {
  // Anything that is not a plain refusal leaves open whether the PC got it.
  const noAnswer = !(error instanceof ApiError) || error.code === NO_ANSWER || error.status >= 500;
  return { noAnswer, message: noAnswer ? '' : (error as ApiError).message, of };
}

export type ChatsStore = ReturnType<typeof createChatsStore>;

export function useComputerChats(userId: string): [ComputerChats, ChatsStore] {
  const [store] = useState(() => createChatsStore(userId));
  useEffect(() => {
    store.start();
    return () => store.stop();
  }, [store]);
  return [useSyncExternalStore(store.subscribe, store.get), store];
}
