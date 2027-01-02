import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Button, EmptyState, Notice } from 'arc-frontend/react';
import { allChats, allListed, chatHref, ChatList } from '../components/computer-chats/ChatList';
import { Conversation } from '../components/computer-chats/Conversation';
import { NewChatDialog } from '../components/computer-chats/NewChatDialog';
import { useAuth } from '../context/AuthContext';
import { useComputerChats, visitOf } from '../hooks/useComputerChats';
import { SHELL_MOBILE_QUERY, useMediaQuery } from '../hooks/useMediaQuery';
import { useProjectStates } from '../hooks/useProjectStates';

export function ComputerChatsPage() {
  const { user } = useAuth();
  return user ? <Chats key={user.id} userId={user.id} /> : null;
}

function Chats({ userId }: { userId: string }) {
  const [data, store] = useComputerChats(userId);
  const { machineId, chatId } = useParams();
  const navigate = useNavigate();
  const narrow = useMediaQuery(SHELL_MOBILE_QUERY);
  const projects = useProjectStates();
  const visit = visitOf(userId);
  const [dialog, setDialog] = useState({ open: false, turn: 0 });
  /** The chat the phone came back from. */
  const from = useRef<string | undefined>(undefined);
  /** A chat made just now starts in the message box. Opened again later, it does not. */
  const made = useRef<string | undefined>(undefined);
  const { pcs } = data;

  const projectName = (acronym: string) =>
    projects?.find((project) => project.acronym.toLowerCase() === acronym.toLowerCase())?.name ?? acronym.toUpperCase();
  const openPc = pcs?.find((pc) => pc.id === machineId);
  const newest = pcs ? allChats(pcs)[0] : undefined;

  useEffect(() => {
    store.setOpen(machineId && chatId ? { machineId, chatId } : null);
  }, [store, machineId, chatId]);

  useEffect(() => {
    // It was shown and left.
    if (made.current === from.current && chatId !== made.current) made.current = undefined;
    if (chatId) from.current = chatId;
    if (machineId && chatId && openPc?.chats.some((chat) => chat.id === chatId)) visit.last = { machineId, chatId };
    if (narrow || chatId || !pcs) return;
    // The last chat of this visit, else the newest one.
    const last = visit.last && pcs.some((pc) => pc.id === visit.last?.machineId) ? visit.last : undefined;
    if (last) navigate(chatHref(last.machineId, last.chatId), { replace: true });
    else if (newest && allListed(pcs)) navigate(chatHref(newest.pc.id, newest.chat.id), { replace: true });
  });

  const openNew = () => setDialog((before) => ({ open: true, turn: before.turn + 1 }));
  const closeNew = () => setDialog((before) => ({ ...before, open: false }));

  if (pcs && !pcs.length) {
    return (
      <div className="computer-chats is-empty">
        <EmptyState
          level={1}
          icon="connected-pcs"
          title="No PC connected"
          body="Install Arc Windows on your PC and sign in."
          action={
            <Link className="arc-btn" data-variant="primary" to="/download">
              Get Arc Windows
            </Link>
          }
        />
      </div>
    );
  }

  const conversation =
    machineId && chatId ? (
      <Conversation
        key={chatId}
        store={store}
        data={data}
        pc={pcs ? openPc : null}
        chatId={chatId}
        projectName={projectName}
        visit={visit}
        full={narrow}
        startWriting={made.current === chatId}
        onBack={() => navigate('/computer-chats')}
      />
    ) : null;

  const noChats = pcs && !newest && allListed(pcs) && pcs.every((pc) => pc.state === 'ready');

  return (
    <div className="computer-chats">
      {narrow && conversation ? (
        conversation
      ) : (
        <>
          <ChatList
            pcs={pcs}
            openId={chatId}
            focusId={narrow ? from.current : undefined}
            showEmpty={narrow}
            onNew={openNew}
          />
          {!narrow
            ? (conversation ?? (
                <div className="chats-none">
                  {noChats ? (
                    <EmptyState icon="chat" title="No chats yet" action={<Button onClick={openNew}>New chat</Button>} />
                  ) : null}
                </div>
              ))
            : null}
        </>
      )}
      {!pcs && data.failed ? (
        <Notice
          className="chats-notice"
          tone="danger"
          title="Your PCs could not be loaded"
          actions={<Button onClick={store.retryMachines}>Try again</Button>}
        />
      ) : null}
      {dialog.turn ? (
        <NewChatDialog
          key={dialog.turn}
          open={dialog.open}
          pcs={pcs ?? []}
          last={newest ? { pcId: newest.pc.id, project: newest.chat.project, ai: newest.chat.ai } : {}}
          projectName={projectName}
          onClose={closeNew}
          onRead={store.readAgain}
          onOpened={(id, chat) => {
            // Before the list changes: the redirect below may run ahead of the navigation.
            made.current = chat.id;
            visit.last = { machineId: id, chatId: chat.id };
            closeNew();
            store.putChat(id, chat);
            navigate(chatHref(id, chat.id));
          }}
        />
      ) : null}
    </div>
  );
}
