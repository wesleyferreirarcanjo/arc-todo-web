/** "Ready" in the goal window: the AI and "Copy to start" for this one goal (#arc-1330). */
import { useState } from 'react';
import { Button, Segmented, Textarea } from 'arc-frontend/react';
import { useGoalsLive } from '../../../hooks/useGoalsLive';
import type { StartTool } from '../../../lib/api/goals';
import { userMessage, WEB_ERROR } from '../../../lib/errors/messages';
import {
  copyStartText,
  dropBatch,
  startBatch,
  useStartChoice,
  useWaitingBatches,
} from '../../../lib/goals/start';
import { NowPiece, registerNow, type NowProps } from '../NowPiece';

const TOOLS: { value: StartTool; label: string }[] = [
  { value: 'claude_code', label: 'Claude Code' },
  { value: 'codex', label: 'Codex' },
  { value: 'other', label: 'Other' },
];

export function AiChoice({ tool, onSelect }: { tool: StartTool; onSelect: (tool: StartTool) => void }) {
  return <Segmented label="AI" options={TOOLS} value={tool} onSelect={(value) => onSelect(value as StartTool)} />;
}

/** The text to copy by hand, when the browser refused. */
export function StartTextByHand({ text }: { text: string }) {
  return (
    <div className="goals-start-hand">
      <p role="alert">Could not copy. Copy this text.</p>
      <Textarea
        aria-label="Text to start"
        readOnly
        rows={5}
        value={text}
        onFocus={(event) => event.currentTarget.select()}
      />
    </div>
  );
}

export function ReadyStart({ goal, orgId }: NowProps) {
  const project = useGoalsLive().projects.get(goal.projectId);
  const batch = useWaitingBatches().find((row) => row.goalIds.includes(goal.id));
  const [choice, setChoice] = useStartChoice(goal.projectId);
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const place = project?.name ?? 'the project';

  const copy = async () => {
    setFailure(null);
    setBusy(true);
    try {
      if (batch) {
        setRefused((await copyStartText(batch.text)) ? null : batch.id);
      } else {
        const made = await startBatch(orgId, goal.projectId, [goal.id], choice);
        setRefused(made.copied ? null : made.batch.id);
      }
    } catch (error) {
      console.error('Could not start the goal', error);
      setFailure(userMessage(error, WEB_ERROR.SAVE, { thing: 'the start text' }));
    } finally {
      setBusy(false);
    }
  };

  return (
    <NowPiece
      eyebrow="Ready"
      title={
        batch
          ? `Waiting for the AI in ${place}`
          : goal.waitsFor.length
            ? `Starts after ${goal.waitsFor.join(', ')}`
            : 'Ready to start'
      }
      actions={
        <>
          {batch ? (
            <Button variant="quiet" onClick={() => dropBatch(batch.id)}>
              Clear
            </Button>
          ) : null}
          <Button variant={batch ? 'secondary' : 'primary'} icon="copy" disabled={busy} onClick={() => void copy()}>
            {batch ? 'Copy again' : 'Copy to start'}
          </Button>
        </>
      }
    >
      <p className="goal-soft">Paste it in the AI opened in {place}</p>
      {batch ? null : <AiChoice tool={choice.tool} onSelect={(tool) => setChoice({ tool })} />}
      {batch && refused === batch.id ? <StartTextByHand text={batch.text} /> : null}
      {failure ? <p className="goals-start-error" role="alert">{failure}</p> : null}
    </NowPiece>
  );
}

registerNow('ready', ReadyStart);
