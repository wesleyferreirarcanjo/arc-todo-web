import { useState, type FormEvent } from 'react';
import { Button, ConfirmDialog, Field, Icon, IconButton } from 'arc-frontend/react';
import { patchGoal, type Goal, type Line } from '../../lib/api/goals';
import { removeGoalLine, updateGoalLine } from '../../lib/api/goalWindow';

function Proof({ line }: { line: Line }) {
  if (!line.done || !line.proof) return <small>Not yet</small>;
  return (
    <small>
      Proof:{' '}
      {line.proof.url ? (
        <a href={line.proof.url} target="_blank" rel="noreferrer">
          {line.proof.text}
        </a>
      ) : (
        line.proof.text
      )}
    </small>
  );
}

/** The draft is the person's own until it is saved: a live event never replaces it. */
function LineEditor({
  line,
  number,
  onSave,
  onRemove,
}: {
  line: Line;
  number: number;
  onSave: (text: string) => Promise<boolean>;
  onRemove: () => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  async function submit(event?: FormEvent) {
    event?.preventDefault();
    const text = draft?.trim();
    if (!text || text === line.text) setDraft(null);
    else if (await onSave(text)) setDraft(null);
  }
  return (
    <li>
      <form className="goal-line-edit" onSubmit={submit} noValidate>
        <Field
          label={`Line ${number}`}
          value={draft ?? line.text}
          onChange={(event) => setDraft(event.currentTarget.value)}
          onBlur={() => void submit()}
        />
        <IconButton icon="trash" label={`Remove line ${number}`} variant="quiet" onClick={onRemove} />
      </form>
    </li>
  );
}

export function DoneWhen({
  goal,
  orgId,
  change,
}: {
  goal: Goal;
  orgId: string;
  /** Runs a call, reads the goal again and says why when it failed. */
  change: (call: () => Promise<unknown>) => Promise<boolean>;
}) {
  const [editing, setEditing] = useState(false);
  const [added, setAdded] = useState('');
  const [doomed, setDoomed] = useState<Line | null>(null);
  const lines = [...goal.lines].sort((a, b) => a.position - b.position);

  const remove = (line: Line) => change(() => removeGoalLine(orgId, goal.projectId, goal.id, line.id));

  async function add(event: FormEvent) {
    event.preventDefault();
    const text = added.trim();
    if (text && (await change(() => patchGoal(orgId, goal.projectId, goal.id, { lines: [text] })))) setAdded('');
  }

  return (
    <section className="goal-part">
      <div className="goal-part-head">
        <h3>Done when</h3>
        <Button variant="link" size="sm" onClick={() => setEditing((current) => !current)}>
          {editing ? 'Stop editing' : lines.length ? 'Edit' : 'Add a line'}
        </Button>
      </div>
      {editing ? (
        <>
          <ul className="goal-rows">
            {lines.map((line, i) => (
              <LineEditor
                key={line.id}
                line={line}
                number={i + 1}
                onSave={(text) => change(() => updateGoalLine(orgId, goal.projectId, goal.id, line.id, text))}
                onRemove={() => (line.proof ? setDoomed(line) : void remove(line))}
              />
            ))}
          </ul>
          <form className="goal-line-edit" onSubmit={add} noValidate>
            <Field label="New line" value={added} onChange={(event) => setAdded(event.currentTarget.value)} />
            <IconButton type="submit" icon="plus" label="Add the line" variant="secondary" />
          </form>
        </>
      ) : lines.length ? (
        <ul className="goal-rows">
          {lines.map((line) => (
            <li key={line.id} data-done={line.done || undefined}>
              <Icon name={line.done ? 'task-check' : 'clock'} />
              <span>
                {line.text}
                <Proof line={line} />
              </span>
            </li>
          ))}
        </ul>
      ) : null}
      <ConfirmDialog
        open={Boolean(doomed)}
        title="Remove this line and its proof?"
        description={doomed ? `"${doomed.text}" and what proved it are deleted.` : undefined}
        confirmLabel="Remove line"
        danger
        onCancel={() => setDoomed(null)}
        onConfirm={() => {
          if (doomed) void remove(doomed);
          setDoomed(null);
        }}
      />
    </section>
  );
}
