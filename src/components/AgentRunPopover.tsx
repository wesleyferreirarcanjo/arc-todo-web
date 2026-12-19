import { useEffect, useId, useRef, useState, type FormEvent, type SyntheticEvent } from 'react';
import { sendAgentRunMessage, type AgentRun, type AgentRunMessageKind } from '../lib/api/agentRuns';
import { Button } from './Button';

type SendState =
  | { phase: 'idle' }
  | { phase: 'sending' }
  | { phase: 'sent'; deliveredBefore: string | null }
  | { phase: 'error'; message: string };

const REDIRECT_MAX = 500;
const REDIRECT_EMPTY = 'Write what the agent should do instead.';

function ago(iso: string, now: number): string {
  const seconds = Math.max(0, Math.round((now - Date.parse(iso)) / 1000));
  return seconds < 60 ? `${seconds}s ago` : `${Math.floor(seconds / 60)}m ago`;
}

/** Stops clicks inside the popover from reaching a draggable/clickable task card. */
const stop = (event: SyntheticEvent) => event.stopPropagation();

/**
 * "AI working" trigger plus its panel: agent, last tool, and (owner only) Stop and Redirect,
 * delivered with the agent's next Arc Todo MCP call (BR-AGENT-02, BR-AGENT-03).
 * Escape and outside click close it; focus returns to the trigger.
 */
export function AgentRunPopover({
  run,
  orgId,
  projectId,
  label,
  className = '',
}: {
  run: AgentRun;
  orgId: string;
  projectId: string;
  label: string;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const [text, setText] = useState('');
  const [invalid, setInvalid] = useState(false);
  const [send, setSend] = useState<SendState>({ phase: 'idle' });
  const rootRef = useRef<HTMLSpanElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelId = useId();
  const inputId = useId();
  const errorId = useId();

  useEffect(() => {
    if (!open) return;
    const tick = setInterval(() => setNow(Date.now()), 1000);
    function onPointer(event: MouseEvent) {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    }
    function onKey(event: KeyboardEvent) {
      if (event.key !== 'Escape') return;
      setOpen(false);
      triggerRef.current?.focus();
    }
    document.addEventListener('mousedown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      clearInterval(tick);
      document.removeEventListener('mousedown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  async function deliver(kind: AgentRunMessageKind, body?: string) {
    const deliveredBefore = run.last_delivered_at;
    setSend({ phase: 'sending' });
    try {
      await sendAgentRunMessage(orgId, projectId, run.id, kind, body);
      setSend({ phase: 'sent', deliveredBefore });
      if (kind === 'redirect') setText('');
    } catch (error) {
      setSend({
        phase: 'error',
        message: error instanceof Error && error.message ? error.message : 'Could not send. Try again.',
      });
    }
  }

  function onRedirect(event: FormEvent) {
    event.preventDefault();
    if (!text.trim()) {
      setInvalid(true);
      return;
    }
    setInvalid(false);
    void deliver('redirect', text.trim());
  }

  const status =
    send.phase === 'sending'
      ? 'Sending…'
      : send.phase === 'sent'
        ? run.last_delivered_at !== send.deliveredBefore
          ? 'Delivered'
          : 'Sent'
        : send.phase === 'error'
          ? send.message
          : '';

  return (
    <span className="agent-run" ref={rootRef} onPointerDown={stop} onClick={stop}>
      <button
        ref={triggerRef}
        type="button"
        className={`badge badge-warning agent-run-trigger ${className}`.trim()}
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => {
          setNow(Date.now());
          setOpen((current) => !current);
        }}
      >
        {label}
      </button>
      {open ? (
        <div className="agent-run-pop" id={panelId} role="group" aria-label={`${run.agent_name} is working`}>
          <p className="agent-run-name">{run.agent_name}</p>
          <p className="agent-run-meta">
            Last: {run.last_tool} · {ago(run.last_seen_at, now)}
          </p>
          {run.is_mine ? (
            <>
              <form className="agent-run-redirect" onSubmit={onRedirect} noValidate>
                <label htmlFor={inputId}>Redirect</label>
                <span className="agent-run-row">
                  <input
                    id={inputId}
                    value={text}
                    maxLength={REDIRECT_MAX}
                    autoComplete="off"
                    aria-invalid={invalid || undefined}
                    aria-describedby={invalid ? errorId : undefined}
                    onChange={(event) => setText(event.target.value)}
                  />
                  <Button size="sm" type="submit" disabled={send.phase === 'sending'}>
                    Send
                  </Button>
                </span>
                {invalid ? (
                  <span className="agent-run-error" id={errorId}>
                    {REDIRECT_EMPTY}
                  </span>
                ) : null}
              </form>
              <Button
                size="sm"
                variant="secondary"
                disabled={send.phase === 'sending'}
                onClick={() => void deliver('stop')}
              >
                Stop
              </Button>
            </>
          ) : (
            <p className="agent-run-meta">Running as {run.owner_name}</p>
          )}
          <p className="agent-run-status" role="status">
            {status}
          </p>
        </div>
      ) : null}
    </span>
  );
}
