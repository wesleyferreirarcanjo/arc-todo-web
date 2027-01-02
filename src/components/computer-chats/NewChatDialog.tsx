import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Button, Dialog, Notice, Segmented, Select } from 'arc-frontend/react';
import type { Pc } from '../../hooks/useComputerChats';
import { openChat, type Chat } from '../../lib/api/computerChats';
import { aiName, chatStatus } from '../../lib/computerChats/transcript';
import { userMessage, WEB_ERROR } from '../../lib/errors/messages';
import { PcNotice } from './parts';

export interface Choice {
  pcId?: string;
  project?: string;
  ai?: string;
}

interface NewChatDialogProps {
  open: boolean;
  pcs: Pc[];
  /** The choice of the newest chat. */
  last: Choice;
  projectName: (acronym: string) => string;
  onClose: () => void;
  /** Reads the list of one PC once more. */
  onRead: (machineId: string) => void;
  onOpened: (machineId: string, chat: Chat) => void;
}

const usable = (pc: Pc) => pc.state === 'ready' && pc.listRead;
/** The value of the choice without a project: no acronym is empty. */
const NO_PROJECT = '';
const pick = (all: string[], wanted?: string) => (wanted && all.includes(wanted) ? wanted : (all[0] ?? ''));

export function NewChatDialog({ open, pcs, last, projectName, onClose, onRead, onOpened }: NewChatDialogProps) {
  const [chosen, setChosen] = useState<Choice>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** A retry of the same choice opens the same chat. */
  const attempt = useRef({ choice: '', id: '' });

  const wanted = { ...last, ...chosen };
  const pc = pcs.find((item) => item.id === wanted.pcId && (usable(item) || chosen.pcId)) ?? pcs.find(usable) ?? pcs[0];
  const projects = pc && usable(pc) ? [...pc.projects, ...(pc.noProject ? [NO_PROJECT] : [])] : [];
  const project = projects.find((value) => value === wanted.project) ?? projects[0];
  const ready = pc && usable(pc) ? pc.ais.filter((value) => !pc.signedOut.includes(value)) : [];
  const signedOut = pc && usable(pc) ? pc.ais.filter((value) => pc.signedOut.includes(value)) : [];
  const ai = pick(ready, wanted.ai);
  /** The PC whose AIs are on screen. */
  const shown = open && pc && usable(pc) ? pc.id : undefined;
  const missing = signedOut.length > 0;

  useEffect(() => {
    if (shown) onRead(shown);
  }, [shown, onRead]);

  // The person may be back from signing in.
  useEffect(() => {
    if (!shown || !missing) return;
    const back = () => {
      if (document.visibilityState === 'visible') onRead(shown);
    };
    window.addEventListener('focus', back);
    document.addEventListener('visibilitychange', back);
    return () => {
      window.removeEventListener('focus', back);
      document.removeEventListener('visibilitychange', back);
    };
  }, [shown, missing, onRead]);

  const choose = (part: Choice) => {
    setError(null);
    setChosen((before) => ({ ...before, ...part }));
  };

  async function start(event: FormEvent) {
    event.preventDefault();
    if (busy || !pc || project === undefined || !ai) return;
    const choice = `${pc.id} ${project} ${ai}`;
    if (attempt.current.choice !== choice) attempt.current = { choice, id: crypto.randomUUID() };
    setBusy(true);
    setError(null);
    try {
      const { chat } = await openChat(pc.id, { chatId: attempt.current.id, ...(project && { project }), ai });
      onOpened(pc.id, chat);
    } catch (failure) {
      setError(userMessage(failure, WEB_ERROR.SAVE, { thing: 'the new chat' }));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      dismissible={!busy}
      // On a phone the button that opened this is gone once the chat shows.
      returnFocus={() => document.querySelector<HTMLElement>('.chat-foot textarea')}
      title="New chat"
      size="sm"
      footer={
        <Button type="submit" form="new-chat" variant="primary" busy={busy} disabled={project === undefined || !ai}>
          Start chat
        </Button>
      }
    >
      <form id="new-chat" className="chats-new" onSubmit={(event) => void start(event)}>
        <Select
          label="PC"
          data-autofocus
          options={pcs.map((item) => ({
            value: item.id,
            label: item.name,
            disabled: !usable(item),
            detail: usable(item) ? undefined : chatStatus('', item.state === 'ready' ? 'connecting' : item.state)?.label,
          }))}
          value={pc?.id ?? ''}
          onSelect={(pcId) => choose({ pcId })}
        />
        {pc ? <PcNotice pc={pc} /> : null}
        {pc && usable(pc) ? (
          <>
            {project !== undefined ? (
              <Select
                label="Project"
                options={projects.map((value) => ({ value, label: value ? projectName(value) : 'No project' }))}
                value={project}
                onSelect={(value) => choose({ project: value })}
              />
            ) : (
              <Notice
                className="chats-notice"
                title={`No project is allowed on ${pc.name}. Allow one on the Goals page of Arc Windows.`}
              />
            )}
            {ready.length ? (
              <Segmented
                label="AI"
                options={ready.map((value) => ({ value, label: aiName(value) }))}
                value={ai}
                onSelect={(value) => choose({ ai: value })}
              />
            ) : pc.ais.length ? null : (
              <Notice className="chats-notice" title={`Install Claude or Codex on ${pc.name}.`} />
            )}
            {signedOut.map((value) => (
              <Notice
                key={value}
                className="chats-notice"
                title={`${aiName(value)} is not signed in on ${pc.name}. Sign in on the Computer chats page of Arc Windows.`}
              />
            ))}
          </>
        ) : null}
        {error ? <Notice className="chats-notice" tone="danger" title={error} /> : null}
      </form>
    </Dialog>
  );
}
