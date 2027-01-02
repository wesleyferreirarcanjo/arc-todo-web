import { useEffect, useRef } from 'react';
import { useHref, useLinkClickHandler } from 'react-router-dom';
import { Button, EmptyState, ListRow, Skeleton } from 'arc-frontend/react';
import type { Pc } from '../../hooks/useComputerChats';
import { formatAnalyticsRelativeTime } from '../../lib/analytics/formatRelative';
import type { Chat } from '../../lib/api/computerChats';
import { aiName, chatPlace, chatStatus } from '../../lib/computerChats/transcript';
import { OpenedAtPc, PcNotice, StatusMark } from './parts';

export const chatHref = (machineId: string, chatId: string) =>
  `/computer-chats/${encodeURIComponent(machineId)}/${encodeURIComponent(chatId)}`;

/** Newest first, over all PCs. */
export const allChats = (pcs: Pc[]) =>
  pcs
    .flatMap((pc) => pc.chats.map((chat) => ({ pc, chat })))
    .sort((a, b) => b.chat.lastActivityAt - a.chat.lastActivityAt);

/** Every ready PC has sent its list, and the others cannot. */
export const allListed = (pcs: Pc[]) => pcs.every((pc) => pc.state !== 'connecting' && (pc.state !== 'ready' || pc.listRead));

function ChatRow({ pc, chat, selected }: { pc: Pc; chat: Chat; selected: boolean }) {
  const to = chatHref(pc.id, chat.id);
  const href = useHref(to);
  const open = useLinkClickHandler<HTMLElement>(to);
  return (
    <li>
      <ListRow
        className="chats-row"
        data-chat={chat.id}
        href={href}
        onClick={open}
        selected={selected}
        title={chat.name || 'New chat'}
        detail={chatPlace(pc.name, chat.project.toUpperCase(), aiName(chat.ai))}
        meta={formatAnalyticsRelativeTime(new Date(chat.lastActivityAt).toISOString())}
        end={
          <>
            {chat.origin === 'pc' ? <OpenedAtPc /> : null}
            <StatusMark status={chatStatus(chat.state, pc.state)} />
          </>
        }
      />
    </li>
  );
}

interface ChatListProps {
  /** Null until read. */
  pcs: Pc[] | null;
  openId?: string;
  /** The row that takes the focus when the list comes back. */
  focusId?: string;
  /** On a phone the empty state is here, as there is no second pane. */
  showEmpty: boolean;
  onNew: () => void;
}

export function ChatList({ pcs, openId, focusId, showEmpty, onNew }: ChatListProps) {
  const pane = useRef<HTMLDivElement>(null);
  const focused = useRef(false);
  const rows = pcs ? allChats(pcs) : [];
  const listed = pcs !== null && allListed(pcs);

  useEffect(() => {
    if (!focusId || focused.current) return;
    const row = [...(pane.current?.querySelectorAll<HTMLElement>('[data-chat]') ?? [])].find(
      (element) => element.dataset.chat === focusId,
    );
    row?.focus();
    focused.current = Boolean(row);
  });

  return (
    <div className="chats-list" ref={pane}>
      <header className="page-header">
        <h1>Computer chats</h1>
      </header>
      <div>
        <Button variant="primary" icon="plus" onClick={onNew}>
          New chat
        </Button>
      </div>
      {/* Rows that are still here say it themselves. */}
      {pcs?.map((pc) => (pc.chats.length ? null : <PcNotice key={pc.id} pc={pc} />))}
      {rows.length ? (
        <ul>
          {rows.map(({ pc, chat }) => (
            <ChatRow key={chat.id} pc={pc} chat={chat} selected={chat.id === openId} />
          ))}
        </ul>
      ) : null}
      {!rows.length && !listed && (!pcs || pcs.some((pc) => pc.state === 'connecting' || pc.state === 'ready')) ? (
        <div className="chats-skeleton" aria-busy="true">
          <Skeleton height="3.5rem" />
          <Skeleton height="3.5rem" />
          <Skeleton height="3.5rem" />
        </div>
      ) : null}
      {showEmpty && !rows.length && listed && pcs.every((pc) => pc.state === 'ready') ? (
        <EmptyState icon="chat" title="No chats yet" action={<Button onClick={onNew}>New chat</Button>} />
      ) : null}
    </div>
  );
}
