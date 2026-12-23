import { userMessage, WEB_ERROR } from '../lib/errors/messages';
import { FormEvent, useEffect, useState } from 'react';
import { Button, Field, Notice, Select } from 'arc-frontend/react';
import { DEFAULT_PROJECT_COLOR } from '../lib/color/entityColor';
import { fetchUsers } from '../lib/api/users';
import {
  UNASSIGNED_LABEL,
  UNASSIGNED_VALUE,
  type AssigneeRef,
} from '../lib/users/assigneeDisplay';
import type { CreateProjectInput } from '../types/project';
import { ColorField } from './ColorField';

export function assigneeOptions(users: AssigneeRef[]) {
  return [
    { value: UNASSIGNED_VALUE, label: UNASSIGNED_LABEL },
    ...users.map((user) => ({ value: user.id, label: user.username })),
  ];
}

interface ProjectFormProps {
  onSubmit: (input: CreateProjectInput) => Promise<void>;
}

export function ProjectForm({ onSubmit }: ProjectFormProps) {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [color, setColor] = useState(DEFAULT_PROJECT_COLOR);
  const [defaultAssigneeId, setDefaultAssigneeId] = useState(UNASSIGNED_VALUE);
  const [users, setUsers] = useState<AssigneeRef[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void fetchUsers()
      .then((data) => {
        if (!cancelled) {
          setUsers(data.map((user) => ({ id: user.id, username: user.username })));
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setUsers([]);
          setError(userMessage(err, WEB_ERROR.LOAD, { thing: 'users' }));
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (!name.trim()) return;

    setLoading(true);
    setError(null);

    try {
      await onSubmit({
        name: name.trim(),
        description: description.trim() || undefined,
        color,
        defaultAssigneeId: defaultAssigneeId || null,
      });
      setName('');
      setDescription('');
      setColor(DEFAULT_PROJECT_COLOR);
      setDefaultAssigneeId(UNASSIGNED_VALUE);
    } catch (err) {
      setError(userMessage(err, WEB_ERROR.CREATE, { thing: 'this project' }));
    } finally {
      setLoading(false);
    }
  }

  return (
    <form className="entity-form" onSubmit={handleSubmit}>
      <h2>New project</h2>
      {error && <Notice tone="danger" title={error} />}

      <Field
        label="Name"
        value={name}
        onChange={(event) => setName(event.target.value)}
        placeholder="Website redesign"
        required
      />

      <Field
        label="Description"
        as="textarea"
        value={description}
        onChange={(event) => setDescription(event.target.value)}
        placeholder="Optional project details"
        rows={3}
      />

      <ColorField label="Color" name="Project color" value={color} onChange={setColor} />

      <Select
        label="Default assignee"
        value={defaultAssigneeId}
        onSelect={setDefaultAssigneeId}
        options={assigneeOptions(users)}
      />

      <Button type="submit" variant="primary" disabled={loading}>
        {loading ? 'Creating...' : 'Create project'}
      </Button>
    </form>
  );
}
