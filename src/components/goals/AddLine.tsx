import { useState, type ClipboardEvent, type FormEvent } from 'react';
import { Button, Field, Select } from 'arc-frontend/react';
import type { GoalProjectSummary } from '../../lib/api/goals';
import { titlesOf } from '../../lib/goals/backlog';

interface AddLineProps {
  /** Every project at all projects, to choose one; empty inside a project. */
  projects: GoalProjectSummary[];
  project: string;
  onProject: (projectId: string) => void;
  /** Resolves to false when nothing was added. */
  onAdd: (titles: string[]) => Promise<boolean>;
  /** Inside a project only. */
  onSort?: () => void;
}

/** The one field that is always there. Several pasted lines are several items. */
export function AddLine({ projects, project, onProject, onAdd, onSort }: AddLineProps) {
  const [text, setText] = useState('');

  async function add(value: string) {
    const titles = titlesOf(value);
    if (!titles.length) return;
    setText('');
    // What was typed comes back when the API refuses, unless something new is there.
    if (!(await onAdd(titles))) setText((now) => now || titles.join('; '));
  }
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void add(text);
  };
  const paste = (event: ClipboardEvent<HTMLInputElement>) => {
    const pasted = event.clipboardData.getData('text');
    if (!pasted.trim().includes('\n')) return;
    event.preventDefault();
    void add(text + pasted);
  };

  return (
    <form className="backlog-add" onSubmit={submit}>
      {projects.length ? (
        <Select
          className="backlog-add-project"
          aria-label="Project"
          options={projects.map((row) => ({ value: row.projectId, label: row.name }))}
          value={project}
          onSelect={onProject}
        />
      ) : null}
      <Field
        className="backlog-add-field"
        label="Add to the backlog"
        hideLabel
        placeholder="Add to the backlog"
        autoComplete="off"
        enterKeyHint="send"
        value={text}
        onChange={(event) => setText(event.currentTarget.value)}
        onPaste={paste}
      />
      {onSort ? (
        <Button icon="sparkles" onClick={onSort}>
          Sort with AI
        </Button>
      ) : null}
    </form>
  );
}
