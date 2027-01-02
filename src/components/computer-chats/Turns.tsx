import { memo } from 'react';
import { Button, ChatMessage, Icon, Notice } from 'arc-frontend/react';
import { aiName, stepWords, type Message, type Step, type Turn } from '../../lib/computerChats/transcript';
import { MarkdownContent } from '../MarkdownContent';

const Own = memo(function Own({ message }: { message: Message }) {
  return (
    <ChatMessage from="user" label="Your message" className="chat-own" data-seq={message.seq}>
      {message.text}
    </ChatMessage>
  );
});

const Answer = memo(function Answer({ message, ai }: { message: Message; ai: string }) {
  return (
    <ChatMessage from="agent" label={`Answer of ${aiName(ai)}`} className="chat-answer" data-seq={message.seq}>
      <MarkdownContent variant="manual" content={message.text} />
    </ChatMessage>
  );
});

/** The one line about what the AI does: replaced while it works, never added to. */
export function WorkLine({ steps, working }: { steps: Step[]; working: boolean }) {
  const finished = steps.filter((step) => step.state !== 'running');
  const running = working ? steps.filter((step) => step.state === 'running').pop() : undefined;
  if (!working && !finished.length) return null;

  const words = running ? stepWords(running, true) : 'Working';
  const head = working ? (
    <>
      <Icon name="spinner" className="arc-spinner" />
      <span key={words} className="chat-work-now" title={running?.title}>
        {words}
      </span>
      {finished.length ? <span className="chat-work-done">· {finished.length} done</span> : null}
    </>
  ) : (
    <span>{finished.length === 1 ? '1 step' : `${finished.length} steps`}</span>
  );

  if (!finished.length) return <p className="chat-work">{head}</p>;
  return (
    <details className="chat-work">
      <summary>
        {working ? null : <Icon name="chevron-right" className="chat-work-arrow" />}
        {head}
      </summary>
      <ul>
        {finished.map((step) => (
          <li key={step.id} title={step.title} data-failed={step.state === 'failed' ? '' : undefined}>
            {step.state === 'failed' ? (
              <>
                <Icon name="warning" />
                Failed:{' '}
              </>
            ) : null}
            {stepWords(step, false)}
          </li>
        ))}
      </ul>
    </details>
  );
}

interface TurnViewProps {
  turn: Turn;
  ai: string;
  pcName: string;
  working: boolean;
  /** Present on the failed turn that can be sent again. */
  onAgain?: () => void;
  againBusy?: boolean;
}

export function TurnView({ turn, ai, pcName, working, onAgain, againBusy }: TurnViewProps) {
  const end = working ? undefined : turn.end;
  return (
    <>
      {turn.user ? <Own message={turn.user} /> : null}
      {turn.answers.map((answer) => (
        <Answer key={answer.id} message={answer} ai={ai} />
      ))}
      <WorkLine steps={turn.steps} working={working} />
      {end?.state === 'stopped' ? <p className="chats-quiet">Stopped. {end.reason}</p> : null}
      {end?.state === 'failed' ? (
        <Notice
          className="chats-notice"
          tone="danger"
          title={end.reason || 'Failed'}
          actions={
            onAgain ? (
              <Button busy={againBusy} onClick={onAgain}>
                Send again
              </Button>
            ) : undefined
          }
        >
          {/not signed in/i.test(end.reason) ? `Sign in to ${aiName(ai)} on ${pcName}, then send again.` : null}
        </Notice>
      ) : null}
    </>
  );
}
