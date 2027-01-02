/** "Talk about an idea" and "Ask a second AI": copies the text the person pastes into their AI (#arc-1447). */
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Button, Dialog, Field, Segmented, Select } from 'arc-frontend/react';
import { loadProjectStates, useProjectStates } from '../../hooks/useProjectStates';
import type { StartTool } from '../../lib/api/goals';
import { fetchTalkText } from '../../lib/api/ideas';
import { userMessage, WEB_ERROR } from '../../lib/errors/messages';
import { copyStartText, useStartChoice } from '../../lib/goals/start';
import { StartTextByHand } from '../goals/now/ReadyStart';

const TOOLS: { value: StartTool; label: string; paste: string }[] = [
  { value: 'claude_code', label: 'Claude Code', paste: 'Claude Code' },
  { value: 'codex', label: 'Codex', paste: 'Codex' },
  { value: 'other', label: 'Other AI', paste: 'your AI' },
];
/** The most the API takes. */
const THEME_MAX = 1000;

const words = (error: unknown, thing: string) => userMessage(error, WEB_ERROR.LOAD, { thing });

interface Props {
  open: boolean;
  onClose: () => void;
  projectId?: string;
  idea?: { id: string; title: string; orgId: string; projectId: string };
  /** With `idea`: for the AI that answers what the person wrote, not for one that doubts. */
  answer?: boolean;
}

export function TalkWindow({ open, onClose, projectId, idea, answer }: Props) {
  const projects = useProjectStates();
  const [chosen, setChosen] = useState('');
  const [theme, setTheme] = useState('');
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState('');
  /** What was copied, or not, for these fields. A changed field no longer matches. */
  const [result, setResult] = useState<{ key: string; text: string; copied: boolean } | null>(null);
  const sending = useRef(false);
  /** Goes up when the window opens or closes: an answer for an earlier window is dropped. */
  const opening = useRef(0);

  const project = idea
    ? undefined
    : (projects?.find((row) => row.projectId === (chosen || projectId)) ?? projects?.[0]);
  const place = idea
    ? { orgId: idea.orgId, projectId: idea.projectId }
    : project && { orgId: project.organizationId, projectId: project.projectId };
  const [choice, setChoice] = useStartChoice(place?.projectId ?? '');
  const tool = TOOLS.find((row) => row.value === choice.tool) ?? TOOLS[0];
  const key = JSON.stringify([place?.projectId, idea?.id, answer, theme, tool.value]);
  const shown = result?.key === key ? result : null;

  // A new window starts empty; a closing one keeps its words while it fades out.
  useEffect(() => {
    if (!open) return undefined;
    setChosen('');
    setTheme('');
    setFailure('');
    setResult(null);
    setBusy(false);
    sending.current = false;
    return () => void (opening.current += 1);
  }, [open, idea?.id]);

  useEffect(() => {
    if (!open || idea) return;
    loadProjectStates().catch((error: unknown) => {
      console.error('Could not read the projects', error);
      setFailure(words(error, 'the projects'));
    });
  }, [open, idea]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (sending.current || !place) return;
    sending.current = true;
    const mine = opening.current;
    setBusy(true);
    setFailure('');
    setResult(null);
    try {
      const about = idea ? { idea_id: idea.id, ...(answer && { go_on: true }) } : theme.trim() ? { theme: theme.trim() } : {};
      const { text } = await fetchTalkText(place, { tool: tool.value, ...about });
      if (mine !== opening.current) return;
      const copied = await copyStartText(text);
      if (mine === opening.current) setResult({ key, text, copied });
    } catch (error) {
      console.error('Could not get the text to talk', error);
      if (mine === opening.current) setFailure(words(error, 'the text'));
    } finally {
      if (mine === opening.current) {
        sending.current = false;
        setBusy(false);
      }
    }
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      size="sm"
      className="idea-talk"
      title={!idea ? 'Talk about an idea' : answer ? 'Ask the AI to answer' : 'Ask a second AI'}
      description={idea && (answer ? `It reads what you wrote on “${idea.title}” and answers.` : `It looks for what is wrong with “${idea.title}”.`)}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button
            type="submit"
            form="idea-talk"
            variant="primary"
            icon="copy"
            busy={busy}
            disabled={!place}
            data-autofocus={idea ? '' : undefined}
          >
            Copy the text
          </Button>
        </>
      }
    >
      <form id="idea-talk" className="idea-talk-form" onSubmit={submit} noValidate>
        {idea ? null : (
          <>
            <Select
              label="Project"
              options={(projects ?? []).map((row) => ({ value: row.projectId, label: row.name }))}
              value={project?.projectId ?? ''}
              onSelect={(value) => {
                setChosen(value);
                setFailure('');
              }}
            />
            <Field
              as="textarea"
              rows={4}
              maxLength={THEME_MAX}
              label="What is it about?"
              placeholder="Leave it empty and the AI suggests ideas"
              value={theme}
              data-autofocus=""
              onChange={(event) => {
                setTheme(event.currentTarget.value);
                setFailure('');
              }}
            />
          </>
        )}
        <div className="idea-talk-tool">
          <span className="arc-field-label" aria-hidden="true">
            Talk in
          </span>
          <Segmented
            label="Talk in"
            options={TOOLS}
            value={tool.value}
            onSelect={(value) => {
              setChoice({ tool: value as StartTool });
              setFailure('');
            }}
          />
          {/* Always here, so that a screen reader hears what appears in it. */}
          <div role="status">
            {shown?.copied ? <p className="idea-talk-done">Copied. Paste it into {tool.paste}.</p> : null}
          </div>
        </div>
      </form>
      {shown && !shown.copied ? <StartTextByHand text={shown.text} /> : null}
      {failure ? (
        <p className="idea-talk-failed" role="alert">
          {failure}
        </p>
      ) : null}
    </Dialog>
  );
}
