import { useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { Link } from 'react-router-dom';
import { Button, Composer, EmptyState, IconButton, Notice, Skeleton } from 'arc-frontend/react';
import type { ChatsStore, ComputerChats, Pc, Visit } from '../../hooks/useComputerChats';
import type { Chat } from '../../lib/api/computerChats';
import { aiName, chatPlace } from '../../lib/computerChats/transcript';
import { ModeChoice } from './ModeChoice';
import { OpenedAtPc, PcNotice } from './parts';
import { QuestionCard } from './QuestionCard';
import { TurnView, WorkLine } from './Turns';

/** This close to the end still counts as the end. */
const END_SLACK = 32;

/** A button that goes away while it has the focus hands it to the message box. */
function KeepFocus({ to, children }: { to: RefObject<HTMLTextAreaElement | null>; children: ReactNode }) {
  const holder = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const element = holder.current;
    return () => {
      if (element?.contains(document.activeElement)) to.current?.focus();
    };
  }, [to]);
  return (
    <span ref={holder} className="chat-keep">
      {children}
    </span>
  );
}

/** Says a change of state once, never the answer piece by piece. */
function useAnnouncement(state: string | null, words: Record<string, string>) {
  const [said, setSaid] = useState('');
  const before = useRef<string | null>(null);
  useEffect(() => {
    if (!state || state === 'connecting') return;
    const last = before.current;
    before.current = state;
    if (!last || last === state) return;
    setSaid(state === 'idle' ? (last === 'working' ? words.idle : '') : (words[state] ?? ''));
  });
  // Nothing may sound at work while the connection is gone.
  return state === 'connecting' ? '' : said;
}

/** Said when a question that was on screen is answered at the PC. */
function useAnsweredAtPc(data: ComputerChats, loaded: boolean, pcName: string) {
  const [said, setSaid] = useState('');
  const waiting = useRef(new Set<string>());
  useEffect(() => {
    if (!loaded) return;
    const { turns, open } = data.transcript;
    const atPc = turns.some((turn) => turn.asked.some((item) => item.by === 'pc' && waiting.current.has(item.requestId)));
    const another = open.some((item) => !waiting.current.has(item.requestId));
    waiting.current = new Set(open.map((item) => item.requestId));
    if (atPc) setSaid(`Answered on ${pcName}`);
    else if (another) setSaid('');
  }, [data.transcript, loaded, pcName]);
  return said;
}

interface ConversationProps {
  store: ChatsStore;
  data: ComputerChats;
  /** Null while the PCs are read, undefined for a PC that is not the person's. */
  pc: Pc | null | undefined;
  chatId: string;
  projectName: (acronym: string) => string;
  visit: Visit;
  /** A phone: the conversation is the whole screen. */
  full: boolean;
  /** A chat that was just made starts in the message box. */
  startWriting: boolean;
  onBack: () => void;
}

export function Conversation({ store, data, pc, chatId, projectName, visit, full, startWriting, onBack }: ConversationProps) {
  const chat: Chat | undefined = pc?.chats.find((item) => item.id === chatId);
  const box = data.boxes.get(chatId) ?? { draft: '', sending: false, stopping: false };
  const ready = pc?.state === 'ready';
  const working = ready && (chat?.state === 'working' || chat?.state === 'waiting');
  const current = data.openId === chatId;
  const turns = current ? data.transcript.turns : [];
  const loaded = current && data.loaded;
  const missing = pc === undefined || Boolean(pc && ready && pc.listRead && !chat);
  const ai = chat?.ai ?? '';

  const scroller = useRef<HTMLDivElement>(null);
  const composer = useRef<HTMLTextAreaElement>(null);
  const back = useRef<HTMLButtonElement>(null);
  const atEnd = useRef(true);
  const placed = useRef(false);
  const seenBefore = useRef(visit.seen.get(chatId));
  const [away, setAway] = useState(false);

  const measure = () => {
    const view = scroller.current;
    if (!view || !placed.current) return;
    atEnd.current = view.scrollHeight - view.scrollTop - view.clientHeight <= END_SLACK;
    setAway(!atEnd.current);
    if (atEnd.current && document.visibilityState === 'visible') visit.seen.set(chatId, data.transcript.lastSeq);
  };
  const toEnd = () => {
    const view = scroller.current;
    if (view) view.scrollTop = view.scrollHeight;
  };

  useLayoutEffect(() => {
    const view = scroller.current;
    if (!view || !loaded) return;
    if (!placed.current) {
      placed.current = true;
      const seen = seenBefore.current;
      const news =
        seen === undefined
          ? undefined
          : [...view.querySelectorAll<HTMLElement>('[data-seq]')].find((element) => Number(element.dataset.seq) > seen);
      if (news) view.scrollTop += news.getBoundingClientRect().top - view.getBoundingClientRect().top;
      else toEnd();
    } else if (atEnd.current) toEnd();
    measure();
  });

  // The steps open, or the message box grows: whoever was at the end stays there.
  useEffect(() => {
    const view = scroller.current;
    if (!view || typeof ResizeObserver === 'undefined') return;
    const sizes = new ResizeObserver(() => {
      if (placed.current && atEnd.current) toEnd();
    });
    sizes.observe(view);
    if (view.firstElementChild) sizes.observe(view.firstElementChild);
    return () => sizes.disconnect();
  }, [missing]);

  useEffect(() => {
    if (startWriting) composer.current?.focus();
    else if (full) back.current?.focus();
  }, [startWriting, full]);

  const who = aiName(ai) || 'The AI';
  const said = useAnnouncement(ready ? (chat?.state ?? null) : (pc?.state ?? null), {
    working: `${who} is working`,
    waiting: `${who} needs you`,
    idle: `${who} finished`,
    failed: `${who} failed`,
    stopped: `${who} stopped`,
    offline: `${pc?.name} is offline`,
    off: `Computer chats is off on ${pc?.name}`,
    outdated: `Update Arc Windows on ${pc?.name}`,
  });

  const atPc = chat?.origin === 'pc';
  const readOnly = atPc && !chat.canSend;
  const closed = atPc && chat.reason === 'Closed at the PC.';
  /** What only the PC can do with a chat that was opened there. */
  const onlyThere = ready && (readOnly || (atPc && chat.state === 'waiting')) ? (closed ? 'Closed at the PC' : 'Answer at the PC') : null;

  const answered = useAnsweredAtPc(data, loaded, pc?.name ?? '');
  const open = loaded && ready ? data.transcript.open : [];
  /** The oldest first: the next one shows when this one is over. */
  const question = open[0];
  const answer = box.answer;
  const over = answer && !data.transcript.open.some((item) => item.requestId === answer.requestId);

  const canSend = Boolean(
    ready && chat && chat.canSend !== false && !working && !box.sending && box.draft.trim(),
  );
  const send = (again?: string) => {
    if (!pc) return;
    atEnd.current = true;
    void store.send(pc.id, chatId, again);
  };
  const lastOwn = [...turns].reverse().find((turn) => turn.user)?.user;
  const Title = full ? 'h1' : 'h2';
  const loading = !missing && !loaded && (!pc || ready || pc.state === 'connecting');

  return (
    <section className={full ? 'chat-view is-full' : 'chat-view'} aria-label="Conversation">
      <header className="chat-head">
        {full ? <IconButton ref={back} icon="chevron-left" label="Back to chats" variant="quiet" onClick={onBack} /> : null}
        <div>
          <Title>{chat ? chat.name || 'New chat' : 'Chat'}</Title>
          {pc ? <p>{chat ? chatPlace(pc.name, projectName(chat.project), aiName(chat.ai)) : pc.name}</p> : null}
        </div>
        {atPc ? <OpenedAtPc /> : null}
        {working && pc && !atPc ? (
          <KeepFocus to={composer}>
            <Button
              icon="stop"
              busy={box.stopping}
              onClick={() => {
                composer.current?.focus();
                void store.stopAnswer(pc.id, chatId);
              }}
            >
              Stop
            </Button>
          </KeepFocus>
        ) : null}
        {pc && chat?.canFull === true && chat.canSend ? (
          <ModeChoice
            mode={chat.mode}
            who={who}
            disabled={!ready || Boolean(box.changingMode)}
            onMode={(mode) => void store.setMode(pc.id, chatId, mode)}
          />
        ) : null}
      </header>

      {missing ? (
        <div className="chat-scroll">
          <EmptyState
            icon="chat"
            title={pc ? `This chat is not on ${pc.name}` : 'This PC is not connected to your account'}
            action={
              <Link className="arc-btn" to="/computer-chats">
                See all chats
              </Link>
            }
          />
        </div>
      ) : (
        <>
          <div className="chat-middle">
            <div
              ref={scroller}
              className="chat-scroll"
              role="log"
              aria-live="off"
              aria-label="Messages"
              aria-busy={loading}
              tabIndex={0}
              onScroll={measure}
            >
              <div className="chat-column">
                {loading ? (
                  <div className="chats-skeleton">
                    <Skeleton height="2.5rem" width="60%" />
                    <Skeleton height="6rem" />
                  </div>
                ) : (
                  <>
                    {turns.map((turn, index) => {
                      const last = index === turns.length - 1;
                      return (
                        <TurnView
                          key={turn.key}
                          turn={turn}
                          ai={ai}
                          pcName={pc?.name ?? ''}
                          working={last && working}
                          waiting={chat?.state === 'waiting' ? `${who} needs you` : undefined}
                          onAgain={last && ready && lastOwn && !readOnly ? () => send(lastOwn.text) : undefined}
                          againBusy={box.sending}
                        />
                      );
                    })}
                    {working && !turns.length ? <WorkLine steps={[]} working /> : null}
                    {ready && chat && !readOnly && loaded && !turns.length && !working ? (
                      <p className="chat-start">
                        What should {aiName(chat.ai)} do{chat.project ? ` in ${projectName(chat.project)}` : ''}?
                      </p>
                    ) : null}
                  </>
                )}
              </div>
            </div>
            {away ? (
              <KeepFocus to={composer}>
                <IconButton
                  className="chat-jump"
                  icon="arrow-down"
                  label="Jump to latest"
                  onClick={() => {
                    atEnd.current = true;
                    toEnd();
                    composer.current?.focus();
                    measure();
                  }}
                />
              </KeepFocus>
            ) : null}
          </div>

          <div className="chat-foot">
            <div className="chat-column">
              {question && pc && chat ? (
                <KeepFocus key={question.requestId} to={composer}>
                  <QuestionCard
                    question={question}
                    waiting={open.length}
                    who={who}
                    pcName={pc.name}
                    project={projectName(chat.project)}
                    answer={answer?.requestId === question.requestId ? answer : undefined}
                    onAnswer={(requestId, optionId) => void store.answer(pc.id, chatId, requestId, optionId)}
                  />
                </KeepFocus>
              ) : null}
              {pc && !ready ? <PcNotice pc={pc} inChat /> : null}
              {/* The question ended before the answer got there. */}
              {loaded && over && answer.problem && !answer.problem.noAnswer && pc && (ready || pc.state === 'connecting') ? (
                <Notice className="chats-notice" tone="danger" title={answer.problem.message} />
              ) : null}
              {box.problem && pc && (ready || pc.state === 'connecting') ? (
                <KeepFocus to={composer}>
                  <Notice
                    className="chats-notice"
                    tone="danger"
                    title={box.problem.noAnswer ? `No answer from ${pc.name} yet` : box.problem.message}
                    actions={
                      box.problem.noAnswer ? (
                        <Button
                          onClick={() => {
                            composer.current?.focus();
                            if (box.problem?.of === 'stop') void store.stopAnswer(pc.id, chatId);
                            else if (box.problem?.mode) void store.setMode(pc.id, chatId, box.problem.mode);
                            else send(box.pending?.text);
                          }}
                        >
                          Try again
                        </Button>
                      ) : undefined
                    }
                  />
                </KeepFocus>
              ) : null}
              {onlyThere && !box.problem ? <p className="chat-there">{onlyThere}</p> : null}
              {/* A text that was not sent stays, to be copied. */}
              {readOnly && !box.draft ? null : (
                <Composer
                  ref={composer}
                  label="Message"
                  placeholder={ai ? `Message ${aiName(ai)}` : 'Message'}
                  value={box.draft}
                  onValue={(text) => store.setDraft(chatId, text)}
                  onSend={() => send()}
                  canSend={canSend}
                  readOnly={box.sending || readOnly}
                  send={box.sending ? <IconButton icon="send" label="Send" variant="primary" busy /> : undefined}
                />
              )}
            </div>
          </div>
        </>
      )}
      <p className="arc-visually-hidden" role="status">
        {said}
      </p>
      <p className="arc-visually-hidden" role="status">
        {answered}
      </p>
    </section>
  );
}
