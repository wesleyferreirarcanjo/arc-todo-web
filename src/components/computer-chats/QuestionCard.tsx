/** One permission question of the AI (#arc-1435). Keyed by its id: a yes never moves to another question. */
import { useState } from 'react';
import { Button, Notice } from 'arc-frontend/react';
import type { Answering } from '../../hooks/useComputerChats';
import { askWords, chatPlace, visible, type Question } from '../../lib/computerChats/transcript';

/** A card may slide in under a finger that is already coming down. */
export const ARM_MS = 500;

interface QuestionCardProps {
  question: Question;
  /** How many questions wait, this one included. */
  waiting: number;
  who: string;
  pcName: string;
  project: string;
  /** Of this question only. */
  answer?: Answering;
  onAnswer: (requestId: string, optionId: string) => void;
}

export function QuestionCard({ question, waiting, who, pcName, project, answer, onAnswer }: QuestionCardProps) {
  const [shownAt] = useState(() => Date.now());
  const words = askWords(question, who);
  const option = (kind: string) => question.options.find((item) => item.kind === kind);
  const refuse = option('reject_once');
  const allow = question.cut ? undefined : option('allow_once');
  const sending = answer?.sending === true;
  const press = (optionId: string) => {
    if (Date.now() - shownAt >= ARM_MS) onAnswer(question.requestId, optionId);
  };
  const button = (id: string, label: string, primary?: boolean) => (
    <Button
      variant={primary ? 'primary' : undefined}
      busy={sending && answer.optionId === id}
      disabled={sending && answer.optionId !== id}
      onClick={() => press(id)}
    >
      {label}
    </Button>
  );

  return (
    <Notice
      className="chats-notice chat-ask"
      tone="attention"
      // Not an alert: the chat already says politely that the AI needs the person.
      role="group"
      aria-label={words}
      eyebrow={waiting > 1 ? `1 of ${waiting}` : undefined}
      title={words}
      actions={
        <>
          {refuse ? button(refuse.id, 'Refuse') : null}
          {allow ? button(allow.id, 'Allow', true) : null}
        </>
      }
    >
      <pre className="chat-ask-exact" role="group" aria-label="Exact action" tabIndex={0}>
        {visible(question.title)}
      </pre>
      {question.detail ? (
        <pre className="chat-ask-exact" role="group" aria-label="Details" tabIndex={0}>
          {visible(question.detail)}
        </pre>
      ) : null}
      <p className="chat-ask-where">
        {chatPlace(pcName, project)}
      </p>
      {question.cut ? <p className="chat-ask-warning">Part of this is missing, so you can only refuse it here.</p> : null}
      {answer?.problem ? (
        <p className="chat-ask-warning" role="alert">
          {answer.problem.noAnswer ? `No answer from ${pcName} yet` : answer.problem.message}
        </p>
      ) : null}
    </Notice>
  );
}
