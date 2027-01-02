import { memo } from 'react';
import { Button, ChatMessage, Icon, Notice } from 'arc-frontend/react';
import {
  aiName,
  askedWords,
  stepWords,
  visible,
  type Asked,
  type Message,
  type Step,
  type Turn,
} from '../../lib/computerChats/transcript';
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

const count = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

interface WorkLineProps {
  steps: Step[];
  asked?: Asked[];
  pcName?: string;
  working: boolean;
  waiting?: string;
}

/** The one line about what the AI does: replaced while it works, never added to. */
export function WorkLine({ steps, asked = [], pcName = '', working, waiting }: WorkLineProps) {
  const over = asked.filter((item) => item.outcome);
  // A step that failed only because it was not allowed is already told by its question.
  const denied = new Set(over.filter((item) => item.outcome !== 'allowed').map((item) => item.stepId));
  const finished = steps.filter((step) => step.state !== 'running' && !(step.state === 'failed' && denied.has(step.id)));
  const running = working && !waiting ? steps.filter((step) => step.state === 'running').pop() : undefined;
  const folds = finished.length > 0 || over.length > 0;
  if (!working && !folds) return null;

  const words = waiting ?? (running ? stepWords(running, true) : 'Working');
  const head = working ? (
    <>
      {waiting ? <span className="arc-dot" aria-hidden="true" /> : <Icon name="spinner" className="arc-spinner" />}
      <span key={words} className="chat-work-now" title={running?.title}>
        {words}
      </span>
      {finished.length ? <span className="chat-work-done">· {finished.length} done</span> : null}
    </>
  ) : (
    <span>{finished.length ? count(finished.length, 'step') : count(over.length, 'question')}</span>
  );

  if (!folds) return <p className="chat-work">{head}</p>;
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
        {over.map((item) => {
          const line = `${askedWords(item, pcName)}: ${visible(item.title)}`;
          return (
            <li key={item.requestId} title={line}>
              {line}
            </li>
          );
        })}
      </ul>
    </details>
  );
}

interface TurnViewProps {
  turn: Turn;
  ai: string;
  pcName: string;
  working: boolean;
  /** Said in place of the step while the AI cannot go on without the person. */
  waiting?: string;
  /** Present on the failed turn that can be sent again. */
  onAgain?: () => void;
  againBusy?: boolean;
}

export function TurnView({ turn, ai, pcName, working, waiting, onAgain, againBusy }: TurnViewProps) {
  const end = working ? undefined : turn.end;
  return (
    <>
      {turn.user ? <Own message={turn.user} /> : null}
      {turn.answers.map((answer) => (
        <Answer key={answer.id} message={answer} ai={ai} />
      ))}
      <WorkLine steps={turn.steps} asked={turn.asked} pcName={pcName} working={working} waiting={waiting} />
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
          {/not signed in/i.test(end.reason) ? `On ${pcName}, sign in on the Computer chats page of Arc Windows, then send again.` : null}
        </Notice>
      ) : null}
    </>
  );
}
