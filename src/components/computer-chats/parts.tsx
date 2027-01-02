import { useEffect, useState } from 'react';
import { Badge, Icon, Notice } from 'arc-frontend/react';
import type { Pc } from '../../hooks/useComputerChats';
import type { Status } from '../../lib/computerChats/transcript';

/** "Connecting..." waits a moment, so a quick connection shows nothing. */
function Connecting() {
  const [late, setLate] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setLate(true), 1_000);
    return () => clearTimeout(timer);
  }, []);
  return late ? <p className="chats-quiet">Connecting...</p> : null;
}

/** Why a PC cannot be read, in the list or above the composer of an open chat. */
export function PcNotice({ pc, inChat }: { pc: Pc; inChat?: boolean }) {
  if (pc.state === 'ready') return null;
  if (pc.state === 'connecting') return <Connecting />;
  const title = {
    offline: `${pc.name} is offline`,
    off: `Computer chats is off on ${pc.name}`,
    outdated: `Update Arc Windows on ${pc.name}`,
  }[pc.state];
  const body = {
    offline: inChat ? 'Turn it on to continue. Your text stays here.' : 'Turn it on to see its chats.',
    off: 'Turn it on in Arc Windows, under Computer chats.',
    outdated: null,
  }[pc.state];
  return (
    <Notice className="chats-notice" tone="warning" title={title}>
      {body}
    </Notice>
  );
}

/** On a chat the person started at the PC itself. */
export const OpenedAtPc = () => <Badge>Opened at the PC</Badge>;

export function StatusMark({ status }: { status: Status | null }) {
  if (!status) return null;
  if (status.kind === 'failed') return <Badge className="chats-failed" tone="danger">{status.label}</Badge>;
  return (
    <span className="chats-status">
      {status.kind === 'working' ? <Icon name="spinner" className="arc-spinner" /> : null}
      {status.kind === 'waiting' ? <span className="arc-dot" aria-hidden="true" /> : null}
      {status.label}
    </span>
  );
}
